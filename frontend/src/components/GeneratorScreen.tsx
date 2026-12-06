import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CoreError, type Wordlist } from '@gp/generator-core';
import { useSession, useSettings } from '../app/state';
import { decodeSettingsLink, SettingsLinkError, type Settings } from '../app/settings';
import { useI18n, type MessageKey } from '../i18n';
import { buildEngine, cachedWordlist, loadWordlist, type Mode } from '../lib/engine';
import { environmentProblem } from '../lib/env';
import { track } from '../app/analytics';
import { useHydrated } from '../lib/hydration';
import { useGenerated } from '../lib/useGenerated';
import { BulkCard } from './BulkCard';
import { HistoryCard } from './HistoryCard';
import { LayoutCard } from './LayoutCard';
import { LockCard } from './LockCard';
import { RitualCard } from './RitualCard';
import { ResultPanel, type Shown } from './ResultPanel';
import { RulesCard } from './RulesCard';
import { Scenarios } from './Scenarios';
import { ShareCard } from './ShareCard';
import { Card, Notice } from './ui';

type LinkRead =
  { ok: true; mode: Mode; options: Settings[Mode] } | { ok: false; code: string } | null;

function readSettingsLink(): LinkRead {
  const hash = typeof window === 'undefined' ? '' : window.location.hash;
  if (!hash.startsWith('#s=')) return null;
  try {
    const { mode, options } = decodeSettingsLink(hash);
    return { ok: true, mode, options };
  } catch (e) {
    return { ok: false, code: e instanceof SettingsLinkError ? e.code : 'format' };
  }
}

/**
 * Восстановление настроек из `#s=` (ФТ-13.4): без автокопирования, без истории, хеш убирается.
 * Срабатывает и при открытии, и при вставке ссылки в той же вкладке (`hashchange`).
 */
function useSettingsLink(mode: Mode): string | null {
  const { replace, settings } = useSettings();
  const { t } = useI18n();
  // `#s=` читается только после гидратации (в пререндере фрагмента нет).
  const hydrated = useHydrated();
  const [link, setLink] = useState<LinkRead>(() => (hydrated ? readSettingsLink() : null));
  const [linkChecked, setLinkChecked] = useState(hydrated);
  if (hydrated && !linkChecked) {
    setLinkChecked(true);
    setLink(readSettingsLink());
  }
  useEffect(() => {
    const onHash = () => {
      const next = readSettingsLink();
      if (next) setLink(next);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    if (!link) return;
    if (link.ok) replace({ ...settings, [link.mode]: link.options });
    history.replaceState(history.state, '', window.location.pathname);
    // Применяется один раз на каждую прочитанную ссылку.
  }, [link]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!link) return null;
  if (!link.ok) return t(`link.error.${link.code}` as MessageKey);
  return link.mode === mode ? t('link.restored') : t('link.otherMode');
}

export function GeneratorScreen({
  mode,
  title,
  intro,
  panel,
  contributions,
}: {
  mode: Mode;
  title: string;
  intro?: string;
  panel: ReactNode;
  contributions?: (codes: readonly string[]) => string | null;
}) {
  const { t } = useI18n();
  const { settings } = useSettings();
  const { rules } = useSession();
  const linkMsg = useSettingsLink(mode);
  const env = environmentProblem();
  const lang = mode === 'passphrase' ? settings.passphrase.lang : 'en';
  // При гидратации — как в пререндере (словаря там нет), иначе расхождение HTML (React #418);
  // уже загруженный словарь эффект ниже подставит сразу после гидратации.
  const hydrated = useHydrated();
  const [wordlist, setWordlist] = useState<Wordlist | null>(() =>
    hydrated ? cachedWordlist(lang) : null,
  );
  const [wlError, setWlError] = useState<CoreError | null>(null);

  const appliedRules = mode === 'password' ? rules : null;
  const engine = useMemo(
    () =>
      buildEngine(mode, settings, {
        ...(appliedRules ? { constraints: appliedRules.constraints } : {}),
        ...(appliedRules?.specials ? { specials: appliedRules.specials } : {}),
        wordlist,
      }),
    [mode, settings, appliedRules, wordlist],
  );
  useEffect(() => {
    if (!engine.needsWordlist) return;
    let alive = true;
    loadWordlist(lang)
      .then((w) => alive && setWordlist(w))
      .catch(
        (e: unknown) =>
          alive && setWlError(e instanceof CoreError ? e : new CoreError('unknown', 'load')),
      );
    return () => {
      alive = false;
    };
  }, [engine.needsWordlist, lang]);

  const key = JSON.stringify([mode, settings[mode], appliedRules, wordlist?.id ?? null]);
  const { result, error, regenerate, seq } = useGenerated(engine, mode, key);
  const [shown, setShown] = useState<Shown | null>(null);
  const [value, setValue] = useState<string | null>(null);

  const poolCode = engine.estimate?.contributions.find((c) => c.startsWith('pool:'));
  const teeth = poolCode ? Number(poolCode.slice(5)) : null;
  const discs =
    mode === 'password'
      ? settings.password.length
      : mode === 'pin'
        ? settings.pin.length
        : mode === 'passphrase'
          ? settings.passphrase.words
          : 8;
  const contrib =
    engine.estimate && contributions ? contributions(engine.estimate.contributions) : null;

  return (
    <>
      <h1 className="pagetitle">{title}</h1>
      {intro ? <p className="intro">{intro}</p> : null}
      {env ? <Notice kind="error">{t(`env.${env}` as MessageKey)}</Notice> : null}
      {linkMsg ? <Notice kind="info">{linkMsg}</Notice> : null}
      <div className={mode === 'password' ? 'grid' : 'grid no-rules'}>
        <ResultPanel
          result={env ? null : result}
          error={wlError ?? error ?? engine.error}
          estimate={engine.estimate}
          onRegenerate={() => {
            regenerate();
            track('generate', { mode });
          }}
          onCopy={() => track('copy', { mode })}
          {...(contrib ? { caption: contrib } : {})}
          onShown={setShown}
          onValue={setValue}
        />
        <Card title={t('settings.title')} className="settings">
          {panel}
        </Card>
        <LockCard
          discs={discs}
          teeth={mode === 'password' ? teeth : null}
          bits={shown?.bits ?? null}
          spin={seq}
        />
        <Scenarios bits={shown?.bits ?? null} pulse={seq} />
        {env ? null : (
          <RitualCard
            onApply={(source) => {
              regenerate(source);
              track('generate', { mode });
            }}
          />
        )}
        {mode === 'password' ? <RulesCard /> : null}
        <LayoutCard value={value} />
        <HistoryCard />
        <BulkCard
          generateOne={() => engine.generate().value}
          disabled={!!engine.error || engine.needsWordlist || !!env}
        />
        <ShareCard mode={mode} value={value} />
      </div>
    </>
  );
}
