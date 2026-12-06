import { useEffect, useId, useState } from 'react';
import { track } from '../app/analytics';
import {
  LIMITS,
  PRESETS,
  parseRulesText,
  type ParsedRules,
  type PasswordPreset,
  type SiteConstraints,
} from '@gp/generator-core';
import { useSession, useSettings, type AppliedRules } from '../app/state';
import { useI18n, type MessageKey } from '../i18n';
import { api, isStale, type SiteRuleDto } from '../lib/api';
import { Card, Notice } from './ui';

type Cls = 'lower' | 'upper' | 'digit' | 'special';
const CLASSES: Cls[] = ['lower', 'upper', 'digit', 'special'];

export function useSiteRules(): { rules: SiteRuleDto[] | null; failed: boolean } {
  const [rules, setRules] = useState<SiteRuleDto[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    api
      .siteRules()
      .then((r) => alive && setRules(Array.isArray(r) ? r : []))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);
  return { rules, failed };
}

/** Применение правил к настройкам пароля: длина в пределах, обязательные классы включены (ФТ-11.5). */
export function useApplyRules() {
  const { settings, update } = useSettings();
  const { setRules } = useSession();
  return (applied: AppliedRules, preset?: PasswordPreset) => {
    const c = applied.constraints;
    const p = settings.password;
    const min = c.minLength ?? LIMITS.password.min;
    const max = c.maxLength ?? LIMITS.password.max;
    const length = preset ? preset.length : Math.min(max, Math.max(min, p.length));
    const req = new Set(c.required ?? []);
    update('password', {
      length: Math.min(max, Math.max(min, length)),
      ...(preset
        ? preset.sets
        : {
            lower: p.lower || req.has('lower'),
            upper: p.upper || req.has('upper'),
            digits: p.digits || req.has('digit'),
            special: (p.special || req.has('special')) && c.allowedSpecials !== '',
          }),
      ...(preset ? { eachSet: preset.requireEachSet, custom: '' } : {}),
    });
    setRules(applied);
  };
}

/** Поле черновика правил: `undefined` удаляет ключ (exactOptionalPropertyTypes). */
function withField<K extends keyof SiteConstraints>(
  d: SiteConstraints,
  key: K,
  value: SiteConstraints[K] | undefined,
): SiteConstraints {
  const next = { ...d };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
}

export function serviceConstraints(r: SiteRuleDto['rule']): SiteConstraints {
  const { notes: _notes, ...c } = r;
  void _notes;
  return c;
}

export function RulesCard() {
  const { t, locale } = useI18n();
  const { rules: applied, setRules } = useSession();
  const apply = useApplyRules();
  const { rules: services, failed } = useSiteRules();
  const [text, setText] = useState('');
  const [parsed, setParsed] = useState<ParsedRules | null>(null);
  const [draft, setDraft] = useState<SiteConstraints>({});
  const [parseError, setParseError] = useState(false);
  const tid = useId();

  const parse = () => {
    try {
      const r = parseRulesText(text);
      setParsed(r);
      setDraft(r.constraints);
      setParseError(false);
    } catch {
      setParsed(null);
      setParseError(true);
    }
  };
  const numField = (k: 'minLength' | 'maxLength' | 'maxConsecutive', label: string) => (
    <label className="mini">
      <span>{label}</span>
      <input
        type="number"
        min={1}
        max={LIMITS.password.max}
        value={draft[k] ?? ''}
        onChange={(e) => {
          const n = e.target.value === '' ? undefined : Math.round(Number(e.target.value));
          setDraft((d) => {
            const next = { ...d };
            if (n === undefined || !Number.isFinite(n) || n < 1) delete next[k];
            else next[k] = Math.min(n, LIMITS.password.max);
            return next;
          });
        }}
      />
    </label>
  );
  const nothing = parsed !== null && parsed.recognized.length === 0;

  return (
    <Card title={t('rules.title')} className="reqs">
      <label htmlFor={tid} className="vh">
        {t('rules.textLabel')}
      </label>
      <textarea
        id={tid}
        className="ta"
        rows={4}
        maxLength={LIMITS.rulesText.maxLength}
        placeholder={t('rules.placeholder')}
        value={text}
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="chips">
        <button type="button" className="btn small" onClick={parse} disabled={!text.trim()}>
          {t('rules.parse')}
        </button>
        {applied ? (
          <button type="button" className="btn small" onClick={() => setRules(null)}>
            {t('rules.reset')}
          </button>
        ) : null}
      </div>
      {parseError ? (
        <Notice kind="error">{t('rules.tooLong', { max: LIMITS.rulesText.maxLength })}</Notice>
      ) : null}
      {parsed ? (
        <div className="parsed" data-testid="rules-parsed">
          {nothing ? <Notice kind="warn">{t('rules.nothing')}</Notice> : null}
          {parsed.conflicts.length ? <Notice kind="warn">{t('rules.conflict')}</Notice> : null}
          <fieldset>
            <legend>{t('rules.recognized')}</legend>
            <div className="mini-grid">
              {numField('minLength', t('rules.min'))}
              {numField('maxLength', t('rules.max'))}
              {numField('maxConsecutive', t('rules.consecutive'))}
            </div>
            <div className="opts">
              {CLASSES.map((c) => (
                <label key={c} className="opt">
                  <input
                    type="checkbox"
                    checked={draft.required?.includes(c) ?? false}
                    onChange={(e) =>
                      setDraft((d) => {
                        const set = new Set(d.required ?? []);
                        if (e.target.checked) set.add(c);
                        else set.delete(c);
                        const next = { ...d, required: CLASSES.filter((x) => set.has(x)) };
                        if (!next.required.length) delete (next as { required?: unknown }).required;
                        return next;
                      })
                    }
                  />
                  <span className="box" aria-hidden="true" />
                  <span>{t(`rules.req.${c}` as MessageKey)}</span>
                </label>
              ))}
              <label className="opt">
                <input
                  type="checkbox"
                  checked={!!draft.noSpaces}
                  onChange={(e) =>
                    setDraft((d) => withField(d, 'noSpaces', e.target.checked || undefined))
                  }
                />
                <span className="box" aria-hidden="true" />
                <span>{t('rules.noSpaces')}</span>
              </label>
              <label className="opt">
                <input
                  type="checkbox"
                  checked={!!draft.asciiOnly}
                  onChange={(e) =>
                    setDraft((d) => withField(d, 'asciiOnly', e.target.checked || undefined))
                  }
                />
                <span className="box" aria-hidden="true" />
                <span>{t('rules.asciiOnly')}</span>
              </label>
            </div>
            <div className="mini-grid">
              <label className="mini wide">
                <span>{t('rules.allowedSpecials')}</span>
                <input
                  value={draft.allowedSpecials ?? ''}
                  placeholder={t('rules.any')}
                  onChange={(e) =>
                    setDraft((d) => withField(d, 'allowedSpecials', e.target.value || undefined))
                  }
                />
              </label>
              <label className="mini wide">
                <span>{t('rules.forbidden')}</span>
                <input
                  value={draft.forbiddenChars ?? ''}
                  onChange={(e) =>
                    setDraft((d) => withField(d, 'forbiddenChars', e.target.value || undefined))
                  }
                />
              </label>
            </div>
          </fieldset>
          {parsed.unrecognized.length ? (
            <div>
              <p className="lbl">{t('rules.unrecognized')}</p>
              <ul className="unrec" data-testid="rules-unrecognized">
                {parsed.unrecognized.map((u, i) => (
                  <li key={i}>«{u}»</li>
                ))}
              </ul>
            </div>
          ) : null}
          <button
            type="button"
            className="btn small"
            onClick={() => {
              const clean = Object.fromEntries(
                Object.entries(draft).filter(([, v]) => v !== undefined),
              ) as SiteConstraints;
              apply({ constraints: clean, label: t('rules.fromText') });
            }}
          >
            {t('rules.apply')}
          </button>
        </div>
      ) : null}

      <div className="chips">
        <span className="lbl">{t('rules.presets')}</span>
        {PRESETS.filter((p): p is PasswordPreset => p.mode === 'password').map((p) => (
          <button
            type="button"
            key={p.id}
            className={`chip${applied?.label === t(`preset.${p.id}` as MessageKey) ? ' on' : ''}`}
            aria-pressed={applied?.label === t(`preset.${p.id}` as MessageKey)}
            onClick={() =>
              apply(
                {
                  constraints: p.constraints,
                  label: t(`preset.${p.id}` as MessageKey),
                  specials: p.specials,
                  source: { url: p.source.url, verifiedOn: p.verifiedOn },
                },
                p,
              )
            }
          >
            {t(`preset.${p.id}` as MessageKey)}
          </button>
        ))}
      </div>
      <div className="chips">
        <span className="lbl">{t('rules.services')}</span>
        {failed ? <span className="note">{t('rules.apiDown')}</span> : null}
        {services && services.length === 0 ? (
          <span className="note">{t('rules.empty')}</span>
        ) : null}
        {services?.map((s) => {
          const name = locale === 'ru' ? s.service_name_ru : s.service_name_en;
          return (
            <button
              type="button"
              key={s.slug}
              className={`chip${applied?.label === name ? ' on' : ''}`}
              onClick={() => {
                apply({
                  constraints: serviceConstraints(s.rule),
                  label: name,
                  source: { url: s.source_url, verifiedOn: s.verified_on },
                });
                track('site_rule_applied', { slug: s.slug });
              }}
            >
              {name}
            </button>
          );
        })}
      </div>
      {applied ? (
        <div className="ok" data-testid="rules-applied">
          <span>
            {t('rules.applied', { label: applied.label })}
            {applied.source ? (
              <>
                {' · '}
                <a
                  href={applied.source.url.startsWith('https://') ? applied.source.url : undefined}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {t('rules.source')}
                </a>
                {' · '}
                {t('rules.verified', { date: applied.source.verifiedOn })}
                {isStale(applied.source.verifiedOn) ? ` · ${t('rules.stale')}` : ''}
              </>
            ) : null}
          </span>
        </div>
      ) : null}
      <p className="note">{t('rules.privacy')}</p>
    </Card>
  );
}
