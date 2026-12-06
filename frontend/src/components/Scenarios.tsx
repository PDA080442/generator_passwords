import { estimateScenarios, formatDuration } from '@gp/generator-core';
import { useI18n, type MessageKey } from '../i18n';
import { Card } from './ui';

/** Сценарии перебора (ФТ-09.2–09.5): числа из одной константы ядра, с оговоркой. */
export function Scenarios({ bits }: { bits: number | null }) {
  const { t, locale } = useI18n();
  const rows = bits === null ? [] : estimateScenarios(bits);
  const yearLog = Math.log10(365.25 * 86400);
  return (
    <Card title={t('scen.title')} sub={t('scen.sub')} className="scen">
      <div className="scene2d">
        <div className="host bars" aria-hidden="true">
          {rows.map((r) => {
            // Логарифмическая шкала: 1 деление = ×10 секунд, от 1 с до 10^40 лет.
            const pct = Math.max(2, Math.min(100, (r.log10Seconds / (yearLog + 40)) * 100));
            return (
              <div className="bar" key={r.id}>
                <span>{t(`scen.short.${r.id}` as MessageKey)}</span>
                <i style={{ width: `${pct}%` }} />
              </div>
            );
          })}
          <div className="bar-scale">
            <span style={{ left: `${(yearLog / (yearLog + 40)) * 100}%` }}>{t('scen.year')}</span>
          </div>
        </div>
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
