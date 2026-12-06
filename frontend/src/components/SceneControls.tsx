import { useEffects } from '../app/effects';
import { useSettings } from '../app/state';
import type { Settings } from '../app/settings';
import { useI18n, type MessageKey } from '../i18n';
import type { SceneState } from './useLiveScene';
import type { FallbackReason, Quality } from '../scenes/types';

/** Статус сцены, кнопка «Отключить/Включить эффекты» и выбор качества (ФТ-16.6–16.8). */
export function SceneControls({
  state,
  reason,
  quality,
  auto,
  retry,
  graphicsSelect = true,
  toggle = true,
}: {
  state: SceneState;
  reason: FallbackReason | null;
  quality: Quality;
  auto: boolean;
  retry: () => void;
  graphicsSelect?: boolean;
  toggle?: boolean;
}) {
  const { t } = useI18n();
  const fx = useEffects();
  const { settings, update } = useSettings();
  const qLabel = (q: Quality) => t(`fx.q.${q}` as MessageKey);
  return (
    <div className="scene-ctl">
      {toggle ? (
        <button
          type="button"
          className="btn small ghost"
          data-testid="effects-toggle"
          onClick={() => fx.setEnabled(!fx.enabled)}
        >
          {fx.enabled ? t('fx.off') : t('fx.on')}
        </button>
      ) : null}
      {graphicsSelect && fx.enabled ? (
        <label className="sw">
          <span>{t('fx.graphics')}</span>
          <select
            value={settings.ui.graphics}
            data-testid="graphics"
            onChange={(e) =>
              update('ui', { graphics: e.target.value as Settings['ui']['graphics'] })
            }
          >
            <option value="auto">
              {auto && state === 'live' ? t('fx.q.autoIs', { q: qLabel(quality) }) : t('fx.q.auto')}
            </option>
            <option value="low">{qLabel('low')}</option>
            <option value="medium">{qLabel('medium')}</option>
            <option value="high">{qLabel('high')}</option>
          </select>
        </label>
      ) : null}
      <span className="note" role="status" data-testid="scene-status">
        {state === 'static'
          ? t('fx.static')
          : state === 'fallback' && reason
            ? t(`fx.fallback.${reason}` as MessageKey)
            : fx.reduced && fx.enabled
              ? t('fx.reduced')
              : ''}
      </span>
      {state === 'fallback' && reason && reason !== 'weak-device' ? (
        <button type="button" className="btn small ghost" onClick={retry}>
          {t('fx.retry')}
        </button>
      ) : null}
    </div>
  );
}
