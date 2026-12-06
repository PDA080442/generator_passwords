import { useState } from 'react';
import { HISTORY_LIMIT, useSession } from '../app/state';
import { useI18n } from '../i18n';
import { Card, Colorized } from './ui';

/** История вкладки (Р-08, ДТ-09): только если включена; значения скрыты по умолчанию. */
export function HistoryCard() {
  const { t } = useI18n();
  const { historyEnabled, history, clearHistory } = useSession();
  const [shown, setShown] = useState<Set<number>>(new Set());
  if (!historyEnabled) return null;
  return (
    <Card
      title={t('history.title')}
      sub={t('history.sub', { n: HISTORY_LIMIT })}
      className="history"
    >
      {history.length === 0 ? (
        <p className="note">{t('history.empty')}</p>
      ) : (
        <ul className="hist" data-testid="history">
          {history.map((h) => (
            <li key={h.id}>
              <code className="mono-sm">
                <Colorized value={h.value} hidden={!shown.has(h.id)} />
              </code>
              <button
                type="button"
                className="btn small"
                aria-pressed={shown.has(h.id)}
                onClick={() =>
                  setShown((s) => {
                    const n = new Set(s);
                    if (n.has(h.id)) n.delete(h.id);
                    else n.add(h.id);
                    return n;
                  })
                }
              >
                {shown.has(h.id) ? t('result.hide') : t('result.show')}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="btn small"
        onClick={clearHistory}
        disabled={history.length === 0}
      >
        {t('history.clear')}
      </button>
    </Card>
  );
}
