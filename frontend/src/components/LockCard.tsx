import { useMemo } from 'react';
import { useClientStyle } from '../lib/hydration';
import { formatNumber, useI18n } from '../i18n';
import { useEffects } from '../app/effects';
import { useResolvedTheme } from '../app/useTheme';
import { loadLockScene } from '../scenes/lazy';
import { MAX_DISCS } from '../scenes/quality';
import type { LockSceneInput } from '../scenes/types';
import { useLiveScene } from './useLiveScene';
import { SceneControls } from './SceneControls';

/**
 * Сцена A «Вал замка» (ФТ-16.1): Three.js, лениво; до загрузки и при любой проблеме — CSS-схема
 * с теми же числами (ФТ-16.6). В сцену уходят только числа (ФТ-16.3): длина, размер алфавита,
 * биты, номер генерации, тема.
 */
export function LockCard({
  discs,
  teeth,
  bits,
  spin,
}: {
  discs: number;
  teeth: number | null;
  bits: number | null;
  spin: number;
}) {
  const cs = useClientStyle();
  const { t, locale } = useI18n();
  const fx = useEffects();
  const theme = useResolvedTheme();
  const b = bits ?? 0;
  // Нет единого алфавита (фраза, шаблон) → «эффективные» варианты на диск 2^(бит/дисков).
  const teethShown = teeth ?? Math.max(2, Math.round(2 ** (b / Math.max(1, discs))));
  const input: LockSceneInput = useMemo(
    () => ({ discs, teeth: teethShown, bits: b, spin, theme }),
    [discs, teethShown, b, spin, theme],
  );
  const key = `${discs}|${teethShown}|${b}|${spin}|${theme}`;
  const { attach, ...scene } = useLiveScene(loadLockScene, input, key, {
    enabled: fx.enabled,
    animate: fx.animate,
    graphics: fx.graphics,
  });
  const live = scene.state === 'live';
  const n = Math.max(1, Math.min(discs, MAX_DISCS));
  const bitsText = bits === null ? '—' : formatNumber(locale, bits, 1);
  const aria =
    teeth !== null
      ? t('lock.aria', { discs, teeth, bits: bitsText })
      : t('lock.ariaNoPool', { discs, bits: bitsText });
  return (
    <section className="card scene3d" aria-labelledby="lock-title">
      <div className="cap">
        <b id="lock-title">{t('lock.title')}</b>
        <span>{t('lock.sub')}</span>
      </div>
      <div
        className="scene-frame"
        role="img"
        aria-label={aria}
        data-testid="lock-scene"
        data-scene-reason={scene.reason ?? ''}
        data-scene-state={scene.state}
        data-quality={scene.quality}
        data-animate={fx.animate ? 'on' : 'off'}
        data-discs={discs}
        data-teeth={teeth ?? ''}
        data-bits={bits === null ? '' : bits.toFixed(1)}
      >
        {!live ? (
          <div className={`host cyl${fx.animate ? '' : ' still'}`}>
            <div className="cyl-body" style={cs({ ['--n' as string]: n })}>
              {Array.from({ length: n }, (_, i) => (
                <i key={i} style={cs({ ['--i' as string]: i })} />
              ))}
            </div>
          </div>
        ) : null}
        <div ref={attach} className={`host webgl${live ? ' on' : ''}`} />
      </div>
      <p className="legend3">
        {teeth !== null
          ? t('lock.legend', { discs, teeth, bits: bitsText })
          : t('lock.legendNoPool', { bits: bitsText })}{' '}
        {t('lock.scale')}
      </p>
      <div className="chip-row">
        <span className="tag" data-testid="lock-bits">
          {bits === null ? '—' : `${bitsText} ${t('lock.bitsShort')}`}
        </span>
        <SceneControls
          state={scene.state}
          reason={scene.reason}
          quality={scene.quality}
          auto={scene.auto}
          retry={scene.retry}
        />
      </div>
    </section>
  );
}
