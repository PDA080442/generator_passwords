import { InvalidOptionsError } from './errors';
import { LIMITS } from './limits';
import type { SiteConstraints } from './password';

/**
 * Разбор требований сайта (ФТ-11): текст правил RU/EN и атрибут `passwordrules` (синтаксис Apple).
 * Только детерминированные правила, без сети. Нераспознанное возвращается дословно (ФТ-11.4, ФТ-11.6).
 */
export type RuleField =
  | 'minLength'
  | 'maxLength'
  | 'required'
  | 'allowedSpecials'
  | 'forbiddenChars'
  | 'maxConsecutive'
  | 'noSpaces'
  | 'asciiOnly';

export interface ParsedRules {
  readonly constraints: SiteConstraints;
  readonly recognized: readonly RuleField[];
  /** Фрагменты, из которых ничего не извлечено (показываются пользователю). */
  readonly unrecognized: readonly string[];
  /** Обнаружены противоречия (min > max и т. п.) — UI требует ручной проверки. */
  readonly conflicts: readonly string[];
}

type Cls = 'lower' | 'upper' | 'digit' | 'special';

class Builder {
  c: {
    minLength?: number;
    maxLength?: number;
    required: Set<Cls>;
    allowedSpecials?: string;
    forbiddenChars?: string;
    maxConsecutive?: number;
    noSpaces?: boolean;
    asciiOnly?: boolean;
  } = { required: new Set() };
  fields = new Set<RuleField>();
  unrecognized: string[] = [];
  conflicts: string[] = [];

  set<K extends Exclude<RuleField, 'required'>>(k: K, v: Builder['c'][K]): void {
    (this.c as Record<string, unknown>)[k] = v;
    this.fields.add(k);
  }

  require(cls: Cls): void {
    this.c.required.add(cls);
    this.fields.add('required');
  }

  result(): ParsedRules {
    const { required, ...rest } = this.c;
    const constraints: SiteConstraints = {
      ...rest,
      ...(required.size
        ? {
            required: (['lower', 'upper', 'digit', 'special'] as const).filter((r) =>
              required.has(r),
            ),
          }
        : {}),
    };
    if (
      constraints.minLength !== undefined &&
      constraints.maxLength !== undefined &&
      constraints.minLength > constraints.maxLength
    ) {
      this.conflicts.push('min-greater-than-max');
    }
    return {
      constraints,
      recognized: [...this.fields],
      unrecognized: this.unrecognized,
      conflicts: this.conflicts,
    };
  }
}

function checkInput(text: string): void {
  if (typeof text !== 'string') throw new InvalidOptionsError('bad-input', 'text is required');
  if (text.length > LIMITS.rulesText.maxLength) {
    throw new InvalidOptionsError('rules-too-long', 'rules text is too long', {
      max: LIMITS.rulesText.maxLength,
    });
  }
}

const int = (s: string | undefined): number | undefined => {
  if (s === undefined) return undefined;
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) && n >= 0 && n <= LIMITS.password.max * 4 ? n : undefined;
};

// --- passwordrules (https://developer.apple.com/password-rules/) -------------------------------

const PR_CLASSES: Record<string, Cls | 'ascii-printable' | 'unicode'> = {
  upper: 'upper',
  lower: 'lower',
  digit: 'digit',
  special: 'special',
  'ascii-printable': 'ascii-printable',
  unicode: 'unicode',
};

function prClasses(value: string): { classes: string[]; custom: string; ok: boolean } {
  const classes: string[] = [];
  let custom = '';
  let rest = value.replace(/\[([^\]]*)\]/g, (_, inner: string) => {
    custom += inner;
    return ',';
  });
  rest = rest.trim();
  let ok = true;
  for (const part of rest.split(',').map((p) => p.trim())) {
    if (!part) continue;
    if (PR_CLASSES[part.toLowerCase()]) classes.push(part.toLowerCase());
    else ok = false;
  }
  return { classes, custom, ok };
}

export function parsePasswordRules(text: string): ParsedRules {
  checkInput(text);
  const b = new Builder();
  let allowedCustom = '';
  let allowedAnySpecial = false;
  let allowedSeen = false;
  for (const raw of text.split(';')) {
    const item = raw.trim();
    if (!item) continue;
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(item);
    if (!m) {
      b.unrecognized.push(item);
      continue;
    }
    const name = (m[1] as string).toLowerCase();
    const value = (m[2] as string).trim();
    if (name === 'minlength' && int(value) !== undefined) b.set('minLength', int(value));
    else if (name === 'maxlength' && int(value) !== undefined) b.set('maxLength', int(value));
    else if (name === 'max-consecutive' && int(value)) b.set('maxConsecutive', int(value));
    else if (name === 'required' || name === 'allowed') {
      const { classes, custom, ok } = prClasses(value);
      if (!ok || (classes.length === 0 && custom === '')) {
        b.unrecognized.push(item);
        continue;
      }
      if (name === 'required') {
        // Несколько классов в одном `required` означают «хотя бы один из» — точно не выражается;
        // принимаем только одиночный класс, иначе — фрагмент в нераспознанное (ФТ-11.6).
        if (classes.length + (custom ? 1 : 0) === 1) {
          if (classes[0] && ['upper', 'lower', 'digit', 'special'].includes(classes[0])) {
            b.require(classes[0] as Cls);
          } else if (custom) {
            const specials = [...custom].filter((ch) => /[^\p{L}\p{N}]/u.test(ch)).join('');
            if (specials.length !== [...custom].length) {
              b.unrecognized.push(item);
              continue;
            }
            b.require('special');
            allowedCustom += specials;
          } else {
            b.unrecognized.push(item);
            continue;
          }
        } else {
          b.unrecognized.push(item);
          continue;
        }
      } else {
        allowedSeen = true;
        if (classes.includes('special') || classes.includes('unicode')) allowedAnySpecial = true;
        if (classes.includes('ascii-printable')) {
          allowedAnySpecial = true;
          b.set('asciiOnly', true);
        }
        allowedCustom += custom;
      }
    } else b.unrecognized.push(item);
  }
  if ((allowedSeen && !allowedAnySpecial) || (!allowedSeen && allowedCustom)) {
    const specials = [...new Set([...allowedCustom].filter((ch) => /[^\p{L}\p{N}\s]/u.test(ch)))];
    if (allowedSeen && !allowedAnySpecial) b.set('allowedSpecials', specials.join(''));
  }
  return b.result();
}

// --- текст правил RU/EN ------------------------------------------------------------------------

const CLASS_WORDS: ReadonlyArray<[Cls, RegExp]> = [
  ['upper', /(заглавн|прописн|верхн\S* регистр|uppercase|upper-case|upper case|capital)/iu],
  ['lower', /(строчн|нижн\S* регистр|lowercase|lower-case|lower case|small letter)/iu],
  ['digit', /(цифр|числ|digit|number|numeral)/iu],
  ['special', /(спец\S*|специальн\S* символ|знак\S* препинания|special|symbol|punctuation)/iu],
];
const NEED =
  /(долж|обязательн|нужн|необходим|содерж|включ|хотя бы|как минимум|минимум (одн|1)|не менее (одн|1)|по крайней мере|must|should|require|need|at least one|at least 1|include|contain|one or more)/iu;
const NUM = '(\\d{1,3})';
const CHARS = '(?:символ\\S*|знак\\S*|characters?|chars?|letters?|букв\\S*)?';

const LENGTH_RANGE = [
  new RegExp(`от\\s+${NUM}\\s+до\\s+${NUM}`, 'iu'),
  new RegExp(`${NUM}\\s*(?:-|–|—|\\.\\.)\\s*${NUM}\\s*${CHARS}`, 'iu'),
  new RegExp(`between\\s+${NUM}\\s+and\\s+${NUM}`, 'iu'),
  new RegExp(`from\\s+${NUM}\\s+to\\s+${NUM}`, 'iu'),
];
const LENGTH_MIN = [
  new RegExp(
    `(?:не\\s+менее|не\\s+короче|минимум|минимальн\\S*(?:\\s+длин\\S*)?|от|at\\s+least|minimum(?:\\s+of)?|min\\.?|no\\s+fewer\\s+than|or\\s+more)\\s*[:—–-]?\\s*${NUM}\\s*${CHARS}`,
    'iu',
  ),
  new RegExp(`${NUM}\\s*${CHARS}\\s*(?:или\\s+более|и\\s+более|or\\s+more|minimum)`, 'iu'),
  new RegExp(`${NUM}\\+\\s*${CHARS}`, 'iu'),
];
const LENGTH_MAX = [
  new RegExp(
    `(?:не\\s+более|не\\s+длиннее|максимум|максимальн\\S*(?:\\s+длин\\S*)?|до|no\\s+more\\s+than|at\\s+most|maximum(?:\\s+of)?|max\\.?|up\\s+to|not\\s+exceed(?:ing)?)\\s*[:—–-]?\\s*${NUM}\\s*${CHARS}`,
    'iu',
  ),
];
const CONSECUTIVE = [
  new RegExp(
    `(?:не\\s+более|не\\s+больше|максимум|no\\s+more\\s+than|at\\s+most|max(?:imum)?)\\s+${NUM}\\s+(?:одинаков\\S*|повторяющ\\S*|identical|repeated|same|consecutive)[^.;\\n]*?(?:подряд|in\\s+a\\s+row|consecutive(?:ly)?)?`,
    'iu',
  ),
];
const NO_SPACES =
  /(без\s+пробел|пробел\S*\s+(?:не\s+допуска|запрещ|нельзя)|не\s+(?:должен\s+)?содерж\S*\s+пробел|no\s+spaces|without\s+spaces|spaces\s+(?:are\s+)?not\s+allowed|must\s+not\s+contain\s+spaces|cannot\s+contain\s+spaces)/iu;
const ASCII_ONLY =
  /(только\s+(?:латинск|английск)|латинск\S*\s+букв\S*\s+и\s+цифр|латиниц|english\s+letters\s+only|only\s+(?:latin|english|ascii)|latin\s+(?:letters|characters)\s+only|ascii)/iu;
const SPECIAL_LIST =
  /(?:из\s+(?:спец)?символов\s+только|допустим\S*\s+(?:спец)?символ\S*|разрешен\S*\s+(?:спец)?символ\S*|спецсимвол\S*\s*[:(]|только\s+(?:спец)?символ\S*|allowed\s+(?:special\s+)?(?:characters|symbols)|special\s+characters?\s*(?:allowed)?\s*[:(]|only\s+(?:these\s+)?(?:special\s+)?(?:characters|symbols))\s*:?\s*([^\p{L}\p{N}\s]+(?:[\s,]+[^\p{L}\p{N}\s]+)*)/iu;
const FORBIDDEN_LIST =
  /(?:запрещен\S*\s+(?:символ\S*)?|нельзя\s+использовать|не\s+допускаются\s+(?:символ\S*)?|forbidden\s+(?:characters)?|not\s+allowed\s*:|must\s+not\s+contain|cannot\s+contain|do\s+not\s+use)\s*:?\s*([^\p{L}\p{N}\s]+(?:[\s,]+[^\p{L}\p{N}\s]+)*)/iu;

function splitSegments(text: string): string[] {
  return text
    .split(/\r?\n|;|•|(?<=[^\s.])\.\s+(?=[\p{Lu}\d])/u)
    .map((s) => s.trim().replace(/[.\s]+$/u, ''))
    .filter((s) => s.length > 0);
}

function chars(list: string): string {
  return (
    [...new Set([...list].filter((ch) => /[^\p{L}\p{N}\s,]/u.test(ch)))].join('') +
    (/(^|[\s])[,](?=$|[\s])/u.test(list) ? ',' : '')
  );
}

export function parseRulesText(text: string): ParsedRules {
  checkInput(text);
  const trimmed = text.trim();
  if (/^\s*(minlength|maxlength|required|allowed|max-consecutive)\s*:/i.test(trimmed)) {
    return parsePasswordRules(trimmed);
  }
  const b = new Builder();
  for (const seg of splitSegments(trimmed)) {
    let hit = false;
    let lengthHit = false;
    let range: RegExpExecArray | null = null;
    for (const re of LENGTH_RANGE) {
      range = re.exec(seg);
      if (range) break;
    }
    if (range && int(range[1]) !== undefined && int(range[2]) !== undefined) {
      b.set('minLength', int(range[1]));
      b.set('maxLength', int(range[2]));
      hit = true;
      lengthHit = true;
    } else {
      const isClassCount = (m: RegExpExecArray): boolean =>
        CLASS_WORDS.some(([, re]) =>
          re.test(seg.slice(m.index + m[0].length, m.index + m[0].length + 30)),
        ) && !/символ|знак|character|char/iu.test(m[0]);
      for (const re of LENGTH_MIN) {
        const m = re.exec(seg);
        if (m && int(m[1]) !== undefined && !isClassCount(m) && !CONSECUTIVE[0]?.test(seg)) {
          b.set('minLength', int(m[1]));
          hit = true;
          lengthHit = true;
          break;
        }
      }
      for (const re of LENGTH_MAX) {
        const m = re.exec(seg);
        if (m && int(m[1]) !== undefined && !isClassCount(m) && !CONSECUTIVE[0]?.test(seg)) {
          b.set('maxLength', int(m[1]));
          hit = true;
          lengthHit = true;
          break;
        }
      }
    }
    for (const re of CONSECUTIVE) {
      const m = re.exec(seg);
      if (m && int(m[1])) {
        b.set('maxConsecutive', int(m[1]));
        hit = true;
      }
    }
    if (NO_SPACES.test(seg)) {
      b.set('noSpaces', true);
      hit = true;
    }
    if (ASCII_ONLY.test(seg)) {
      b.set('asciiOnly', true);
      hit = true;
    }
    const sl = SPECIAL_LIST.exec(seg);
    if (sl && sl[1]) {
      const list = chars(sl[1]);
      if (list) {
        b.set('allowedSpecials', list);
        hit = true;
      }
    }
    const fl = FORBIDDEN_LIST.exec(seg);
    if (fl && fl[1]) {
      const list = chars(fl[1]);
      if (list) {
        b.set('forbiddenChars', (b.c.forbiddenChars ?? '') + list);
        hit = true;
      }
    }
    const negated = /(не\s+должен|не\s+долж|без\s+|must\s+not|cannot|no\s+)/iu;
    const mentions = CLASS_WORDS.filter(([, re]) => re.test(seg));
    const listLine = lengthHit || /^[\p{L}\s,]+$/u.test(seg);
    if (
      mentions.length &&
      (NEED.test(seg) || listLine) &&
      !(ASCII_ONLY.test(seg) && !NEED.test(seg))
    ) {
      for (const [cls, re] of mentions) {
        const m = re.exec(seg);
        const before = m ? seg.slice(Math.max(0, m.index - 12), m.index) : '';
        if (negated.test(before)) continue;
        // «из символов только . _ ?» — это список разрешённых, а не требование спецсимвола.
        if (cls === 'special' && sl && !NEED.test(seg.replace(sl[0], ''))) continue;
        b.require(cls);
      }
      hit = true;
    }
    if (!hit) b.unrecognized.push(seg);
  }
  return b.result();
}
