import { useMemo } from 'react';
import { useClientStyle } from '../lib/hydration';
import { estimateScenarios, formatDuration } from '@gp/generator-core';
import { useI18n, type MessageKey } from '../i18n';
import { useEffects } from '../app/effects';
import { useResolvedTheme } from '../app/useTheme';
import { loadScenariosScene } from '../scenes/lazy';
import type { ScenariosSceneInput } from '../scenes/types';
import { Card } from './ui';
import { useLiveScene } from './useLiveScene';
import { SceneControls } from './SceneControls';

/** Шкала: 34 деления, 1 деление = ×10 секунд (ФТ-16.2, docs/design/scenes.md). */
export const SCALE_STEPS = 34;
const YEAR_LOG = Math.log10(365.25 * 86400); // ≈ 7.50
const UNIVERSE_LOG = Math.log10(13.8e9 * 365.25 * 86400); // ≈ 17.64

export function scalePercent(log10Seconds: number): number {
  const v = Number.isFinite(log10Seconds) ? log10Seconds + 1 : log10Seconds > 0 ? SCALE_STEPS : 0;
  return Math.max(0, Math.min(100, (v / SCALE_STEPS) * 100));
}

/** Сценарии перебора (ФТ-09.2–09.5, ФТ-16.2): числа из одной константы ядра, с оговоркой. */
export function Scenarios({ bits, pulse = 0 }: { bits: number | null; pulse?: number }) {
  const cs = useClientStyle();
  const { t, locale } = useI18n();
  const fx = useEffects();
  const theme = useResolvedTheme();
  const rows = useMemo(() => (bits === null ? [] : estimateScenarios(bits)), [bits]);
  const logs = rows.map((r) => r.log10Seconds);
  const input: ScenariosSceneInput = useMemo(
    () => ({ log10Seconds: rows.map((r) => r.log10Seconds), pulse, theme }),
    [rows, pulse, theme],
  );
  const { attach, ...scene } = useLiveScene(
    loadScenariosScene,
    input,
    `${logs.join(',')}|${pulse}|${theme}`,
    {
      enabled: fx.enabled && rows.length > 0,
      animate: fx.animate,
      graphics: fx.graphics,
    },
  );
  const live = scene.state === 'live';
  return (
    <Card title={t('scen.title')} sub={t('scen.sub')} className="scen">
      <div className="scene2d">
        <div
          className={`host bars${live ? ' live' : ''}`}
          role="img"
          aria-label={t('scen.aria')}
          data-testid="scen-scene"
          data-scene-reason={scene.reason ?? ''}
          data-scene-state={rows.length ? scene.state : 'static'}
          data-log10={logs.map((x) => x.toFixed(2)).join(',')}
        >
          {rows.map((r) => (
            <div className="bar" key={r.id}>
              <span>{t(`scen.short.${r.id}` as MessageKey)}</span>
              <i style={cs({ width: `${Math.max(1.5, scalePercent(r.log10Seconds))}%` })} />
            </div>
          ))}
          <div ref={attach} className="pixi" />
          <div className="bar-scale">
            <span style={cs({ left: `${(YEAR_LOG / SCALE_STEPS) * 100}%` })}>{t('scen.year')}</span>
            <span style={cs({ left: `${(UNIVERSE_LOG / SCALE_STEPS) * 100}%` })}>
              {t('scen.universe')}
            </span>
          </div>
          <p className="axis">{t('scen.axis')}</p>
        </div>
        {rows.length ? (
          <SceneControls
            state={scene.state}
            reason={scene.reason}
            quality={scene.quality}
            auto={scene.auto}
            retry={scene.retry}
            graphicsSelect={false}
            toggle={false}
          />
        ) : null}
      </div>
      <div className="scen-table">
        <table>
          <caption className="vh">{t('scen.caption')}</caption>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <th scope="row">
                  {t(`scen.${r.id}` as MessageKey)}
                  <small>{t(`scen.rate.${r.id}` as MessageKey)}</small>
                </th>
                <td data-testid={`scen-${r.id}`}>{formatDuration(r.log10Seconds, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">{t('scen.disclaimer')}</p>
    </Card>
  );
}
