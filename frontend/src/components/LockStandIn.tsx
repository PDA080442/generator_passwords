import { formatNumber, useI18n } from '../i18n';
import { useSettings } from '../app/state';

/**
 * «Вал замка» — не-WebGL заглушка визуального языка «Пульт» (CSS). Настоящая сцена Three.js — Э5
 * (ФТ-16, ADR-010). Получает только числа (ИНВ-07): длину, размер алфавита, биты.
 */
export function LockStandIn({
  discs,
  teeth,
  bits,
}: {
  discs: number;
  teeth: number | null;
  bits: number | null;
}) {
  const { t, locale } = useI18n();
  const { settings } = useSettings();
  const n = Math.max(1, Math.min(discs, 32));
  return (
    <section className="card scene3d" aria-labelledby="lock-title">
      <div className="cap">
        <b id="lock-title">{t('lock.title')}</b>
        <span>{t('lock.sub')}</span>
      </div>
      <div className={`host cyl${settings.ui.effects ? '' : ' still'}`} aria-hidden="true">
        <div className="cyl-body" style={{ ['--n' as string]: n }}>
          {Array.from({ length: n }, (_, i) => (
            <i key={i} style={{ ['--i' as string]: i }} />
          ))}
        </div>
      </div>
      <p className="legend3">
        {teeth !== null
          ? t('lock.legend', {
              discs,
              teeth,
              bits: bits === null ? '—' : formatNumber(locale, bits, 1),
            })
          : t('lock.legendNoPool', { bits: bits === null ? '—' : formatNumber(locale, bits, 1) })}
      </p>
      <div className="chip-row">
        <span className="tag">
          {bits === null ? '—' : `${formatNumber(locale, bits, 1)} ${t('lock.bitsShort')}`}
        </span>
        <span className="note">{t('lock.e5')}</span>
      </div>
    </section>
  );
}
