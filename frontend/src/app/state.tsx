import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { SiteConstraints } from '@gp/generator-core';
import { DEFAULTS, loadSettings, saveSettings, type Settings } from './settings';
import { useHydrated } from '../lib/hydration';

/** Настройки (persist) + состояние вкладки (только память: история, правила сайта, передача значения). */
interface SettingsCtx {
  settings: Settings;
  update: <S extends keyof Settings>(section: S, patch: Partial<Settings[S]>) => void;
  replace: (s: Settings) => void;
}

export interface HistoryEntry {
  readonly id: number;
  readonly value: string;
  readonly mode: string;
}

/** Предел истории (ФТ-23.3, рекомендация 50). */
export const HISTORY_LIMIT = 50;

export interface AppliedRules {
  readonly constraints: SiteConstraints;
  /** Откуда правила: вставленный текст, пресет или карточка сервиса (название — не секрет). */
  readonly label: string;
  /** Алфавит спецсимволов пресета (заменяет стандартный набор). */
  readonly specials?: string;
  readonly source?: { url: string; verifiedOn: string };
}

interface SessionCtx {
  historyEnabled: boolean;
  setHistoryEnabled: (on: boolean) => void;
  history: readonly HistoryEntry[];
  addHistory: (value: string, mode: string) => void;
  clearHistory: () => void;
  rules: AppliedRules | null;
  setRules: (r: AppliedRules | null) => void;
  /** Значение, переданное на /wifi или /share внутри вкладки (не в URL, не в хранилище). */
  handoff: string | null;
  setHandoff: (v: string | null) => void;
}

const SettingsContext = createContext<SettingsCtx | null>(null);
const SessionContext = createContext<SessionCtx | null>(null);

export function AppStateProvider({
  children,
  initial,
}: {
  children: ReactNode;
  initial?: Settings;
}) {
  // Пререндер и гидратация — с настройками по умолчанию (как в статическом HTML), сохранённые
  // настройки читаются сразу после гидратации.
  const hydrated = useHydrated();
  const [settings, setSettings] = useState<Settings>(
    () => initial ?? (hydrated ? loadSettings() : DEFAULTS),
  );
  const [loaded, setLoaded] = useState(hydrated || !!initial);
  // Настройки, прочитанные из хранилища (или стартовые), заново не записываются.
  const [pristine, setPristine] = useState(settings);
  if (hydrated && !loaded) {
    const stored = loadSettings();
    setLoaded(true);
    setPristine(stored);
    setSettings(stored);
  }
  useEffect(() => {
    if (settings === pristine) return;
    saveSettings(settings);
  }, [settings, pristine]);

  const update = useCallback<SettingsCtx['update']>((section, patch) => {
    setSettings((s) => ({ ...s, [section]: { ...s[section], ...patch } }));
  }, []);

  // История выключена при каждом открытии страницы (ДТ-09) — флаг не сохраняется.
  const [historyEnabled, setHistoryEnabledRaw] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const seq = useRef(0);
  const setHistoryEnabled = useCallback((on: boolean) => {
    setHistoryEnabledRaw(on);
    if (!on) setHistory([]);
  }, []);
  const addHistory = useCallback((value: string, mode: string) => {
    setHistory((h) => [{ id: ++seq.current, value, mode }, ...h].slice(0, HISTORY_LIMIT));
  }, []);
  const clearHistory = useCallback(() => setHistory([]), []);
  const [rules, setRules] = useState<AppliedRules | null>(null);
  const [handoff, setHandoff] = useState<string | null>(null);

  const settingsValue = useMemo(
    () => ({ settings, update, replace: setSettings }),
    [settings, update],
  );
  const sessionValue = useMemo(
    () => ({
      historyEnabled,
      setHistoryEnabled,
      history,
      addHistory,
      clearHistory,
      rules,
      setRules,
      handoff,
      setHandoff,
    }),
    [historyEnabled, setHistoryEnabled, history, addHistory, clearHistory, rules, handoff],
  );
  return (
    <SettingsContext.Provider value={settingsValue}>
      <SessionContext.Provider value={sessionValue}>{children}</SessionContext.Provider>
    </SettingsContext.Provider>
  );
}

export function useSettings(): SettingsCtx {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('AppStateProvider is missing');
  return ctx;
}

export function useSession(): SessionCtx {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('AppStateProvider is missing');
  return ctx;
}
