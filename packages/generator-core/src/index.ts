/**
 * Публичный API `@gp/generator-core` (ТЗ §9). Внутренние модули потребителям недоступны.
 * Ядро не выполняет сетевых запросов, кроме `checkPwnedPassword` (внедряемый fetch), и ничего не логирует.
 */
export const CORE_API_VERSION = 1 as const;

export {
  CoreError,
  LimitError,
  InvalidOptionsError,
  ConstraintTooStrictError,
  UnsupportedEnvironmentError,
} from './errors';
export { LIMITS } from './limits';
export { Random, randomIndex, shuffle, systemRandomSource, type RandomSource } from './rng';
export {
  RitualPool,
  RitualStream,
  withRitual,
  RITUAL_MAX_SAMPLES,
  RITUAL_TARGET_SAMPLES,
} from './ritual';
export { sha256 } from './sha256';
export {
  STANDARD_SETS,
  AMBIGUOUS_CHARS,
  LEGACY_SPECIALS,
  parseCustomCharset,
  defineCharSet,
  toCodepoints,
  type CharSet,
  type StandardSetId,
  type CustomCharsetResult,
  type RejectedChar,
} from './charsets';
export { countAllowed, type CountInput, type CountResult } from './count';
export {
  log2BigInt,
  strengthLevel,
  LEVEL_THRESHOLDS,
  type StrengthLevel,
  type Generated,
  type Estimate,
} from './entropy';
export {
  generatePassword,
  generatePasswords,
  estimatePassword,
  MIN_ACCEPTANCE,
  type PasswordOptions,
  type SiteConstraints,
} from './password';
export { generatePin, estimatePin, weakPinSet, PIN_FEW_VARIANTS, type PinOptions } from './pin';
export {
  generatePassphrase,
  estimatePassphrase,
  PASSPHRASE_SYMBOLS,
  type PassphraseOptions,
  type Wordlist,
  type Capitalization,
} from './passphrase';
export {
  estimateScenarios,
  formatDuration,
  SCENARIOS,
  type Scenario,
  type ScenarioResult,
} from './scenarios';
export { toTxt, toCsv, hasFormulaLikeValues } from './export';
export {
  checkPwnedPassword,
  hibpHashParts,
  parseRangeResponse,
  HibpError,
  HIBP_RANGE_URL,
  type FetchLike,
  type SubtleLike,
  type HibpDeps,
} from './hibp';
export {
  convertLayout,
  convertLayoutChars,
  detectLayout,
  LAYOUT_SAFE_CHARS,
  type LayoutId,
  type ConvertedChar,
} from './layout';
export { WIN_RU_US, type KeyChars } from '../data/layouts/win-ru-us';
export { parseRulesText, parsePasswordRules, type ParsedRules, type RuleField } from './rules';
export {
  parseTemplate,
  estimateTemplate,
  generateFromTemplate,
  TemplateError,
  type TemplateOptions,
  type TemplateToken,
} from './template';
export {
  wifiQrString,
  escapeWifi,
  isValidWpaPassphrase,
  type WifiConfig,
  type WifiSecurity,
} from './wifi';
export { dictate, dictateChar, dictationTable, type DictationItem } from './dictation';
export {
  checkPassword,
  CHECK_ANALYZE_MAX,
  type CheckResult,
  type CheckMatch,
  type WeaknessReason,
} from './check';
export { PRESETS, type Preset, type PasswordPreset, type PinPreset } from '../data/presets';
