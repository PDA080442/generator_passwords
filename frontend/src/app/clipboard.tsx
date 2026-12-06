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
import { useSettings } from './state';

/**
 * Автоочистка буфера (ФТ-10, Р-10, ДТ-13): таймер по меткам времени (переживает троттлинг фоновых
 * вкладок), перед очисткой буфер читается и очищается только если там ровно наш секрет. Если прочитать
 * нельзя — вслепую не чистим, показываем кнопку «Очистить буфер сейчас». Значение — только в памяти.
 */
export type ClipStatus =
  | 'idle'
  | 'copied'
  | 'copy-failed'
  | 'cleared'
  | 'changed'
  | 'unverifiable'
  | 'cleared-manual'
  | 'clear-failed';

interface ClipCtx {
  status: ClipStatus;
  /** Секунд до автоочистки (null — таймер не идёт). */
  remaining: number | null;
  copySecret: (value: string) => Promise<boolean>;
  copyPlain: (value: string) => Promise<boolean>;
  clearNow: () => Promise<void>;
  canClearNow: boolean;
}

const Ctx = createContext<ClipCtx | null>(null);

type ClipboardLike = Pick<Clipboard, 'writeText'> & Partial<Pick<Clipboard, 'readText'>>;

function clipboard(): ClipboardLike | undefined {
  return typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
}

export function ClipboardProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const seconds = settings.ui.clipboardSeconds;
  const secret = useRef<string | null>(null);
  const deadline = useRef<number | null>(null);
  const [status, setStatus] = useState<ClipStatus>('idle');
  const [remaining, setRemaining] = useState<number | null>(null);
  const busy = useRef(false);

  const tryClear = useCallback(async () => {
    if (busy.current || secret.current === null) return;
    busy.current = true;
    deadline.current = null;
    setRemaining(null);
    const cb = clipboard();
    try {
      if (!cb?.readText) {
        setStatus('unverifiable');
        return;
      }
      let current: string;
      try {
        current = await cb.readText();
      } catch {
        setStatus('unverifiable');
        return;
      }
      if (current === secret.current) {
        try {
          await cb.writeText('');
          secret.current = null;
          setStatus('cleared');
        } catch {
          setStatus('unverifiable');
        }
      } else {
        secret.current = null;
        setStatus('changed');
      }
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    const tick = () => {
      if (deadline.current === null) return;
      const left = Math.ceil((deadline.current - Date.now()) / 1000);
      if (left <= 0) void tryClear();
      else setRemaining(left);
    };
    const id = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [tryClear]);

  const copySecret = useCallback(
    async (value: string) => {
      const cb = clipboard();
      try {
        if (!cb) throw new Error('no clipboard');
        await cb.writeText(value);
      } catch {
        setStatus('copy-failed');
        return false;
      }
      secret.current = value;
      setStatus('copied');
      if (seconds > 0) {
        deadline.current = Date.now() + seconds * 1000;
        setRemaining(seconds);
      } else {
        deadline.current = null;
        setRemaining(null);
      }
      return true;
    },
    [seconds],
  );

  const copyPlain = useCallback(async (value: string) => {
    try {
      await clipboard()?.writeText(value);
      return clipboard() !== undefined;
    } catch {
      return false;
    }
  }, []);

  const clearNow = useCallback(async () => {
    try {
      await clipboard()?.writeText('');
      secret.current = null;
      deadline.current = null;
      setRemaining(null);
      setStatus('cleared-manual');
    } catch {
      setStatus('clear-failed');
    }
  }, []);

  const value = useMemo(
    () => ({
      status,
      remaining,
      copySecret,
      copyPlain,
      clearNow,
      canClearNow: status === 'copied' || status === 'unverifiable' || status === 'clear-failed',
    }),
    [status, remaining, copySecret, copyPlain, clearNow],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useClipboard(): ClipCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('ClipboardProvider is missing');
  return ctx;
}
