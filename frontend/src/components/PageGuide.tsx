import { useId } from 'react';
import { useLocation } from 'react-router';
import { useI18n, type MessageKey } from '../i18n';
import { RichText } from './RichText';

/** Посадочные страницы ФТ-25.2: краткая инструкция и FAQ. Число вопросов — по словарю i18n. */
export const GUIDES: Record<string, readonly [string, number]> = {
  '/': ['home', 3],
  '/passphrase': ['passphrase', 3],
  '/pin': ['pin', 2],
  '/template': ['template', 2],
  '/check': ['check', 2],
  '/wifi': ['wifi', 2],
  '/share': ['share', 2],
  '/site-rules': ['siteRules', 2],
};

export function guideFor(pathname: string): readonly [string, number] | undefined {
  const bare = pathname.replace(/^\/en(?=\/|$)/, '') || '/';
  return GUIDES[bare === '' ? '/' : bare];
}

export function PageGuide() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const howId = useId();
  const faqId = useId();
  const guide = guideFor(pathname);
  if (!guide) return null;
  const [id, count] = guide;
  const qs = Array.from({ length: count }, (_, i) => i + 1);
  return (
    <div className="guide" data-testid="page-guide">
      <section className="card info" aria-labelledby={howId}>
        <h2 id={howId}>{t('guide.how')}</h2>
        <RichText text={t(`guide.${id}.how` as MessageKey)} />
      </section>
      <section className="card info faq" aria-labelledby={faqId}>
        <h2 id={faqId}>{t('guide.faq')}</h2>
        {qs.map((n) => (
          <div key={n} className="qa">
            <h3>{t(`guide.${id}.q${n}` as MessageKey)}</h3>
            <RichText text={t(`guide.${id}.a${n}` as MessageKey)} />
          </div>
        ))}
      </section>
    </div>
  );
}
