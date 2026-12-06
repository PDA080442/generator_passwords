import { useClipboard } from '../app/clipboard';
import { useI18n, type MessageKey } from '../i18n';

/** Честные уведомления об автоочистке (ФТ-10.3, ФТ-10.4); галочки успеха при неудаче нет (ПР-10.4). */
export function ClipboardStatus() {
  const { t } = useI18n();
  const { status, remaining, clearNow, canClearNow } = useClipboard();
  if (status === 'idle') return null;
  return (
    <div className="clip" role="status" data-testid="clip-status" data-status={status}>
      <span>
        {status === 'copied' && remaining !== null
          ? t('clip.copiedTimer', { s: remaining })
          : t(`clip.${status}` as MessageKey)}
      </span>
      {canClearNow ? (
        <button type="button" className="btn small" onClick={() => void clearNow()}>
          {t('clip.clearNow')}
        </button>
      ) : null}
    </div>
  );
}
