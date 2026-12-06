import { useNavigate } from 'react-router';
import { track } from '../app/analytics';
import { Card, Notice } from '../components/ui';
import { serviceConstraints, useApplyRules, useSiteRules } from '../components/RulesCard';
import { useI18n } from '../i18n';
import { isStale } from '../lib/api';
import { usePageMeta } from './meta';

/** Каталог правил сервисов (ФТ-19). Карточки — только из API (проверенные источники, ДТ-05). */
export default function SiteRulesPage() {
  const { t, locale, href } = useI18n();
  usePageMeta('page.siteRules', true);
  const { rules, failed } = useSiteRules();
  const apply = useApplyRules();
  const navigate = useNavigate();
  return (
    <>
      <h1 className="pagetitle">{t('page.siteRules')}</h1>
      <p className="intro">{t('siteRules.intro')}</p>
      <div className="grid">
        <Card title={t('siteRules.catalog')} className="catalog">
          {failed ? <Notice kind="warn">{t('rules.dbUnavailable')}</Notice> : null}
          {rules === null && !failed ? <p role="status">{t('open.loading')}</p> : null}
          {rules && rules.length === 0 ? (
            <p data-testid="site-rules-empty">{t('siteRules.empty')}</p>
          ) : null}
          {rules && rules.length > 0 ? (
            <ul className="presets" data-testid="site-rules-list">
              {rules.map((r) => {
                const name = locale === 'en' ? r.service_name_en : r.service_name_ru;
                return (
                  <li key={r.slug}>
                    <b>{name}</b>
                    <span className="note">
                      {r.rule.minLength ? `${t('rules.min')} ${r.rule.minLength}` : ''}
                      {r.rule.maxLength ? ` · ${t('rules.max')} ${r.rule.maxLength}` : ''} ·{' '}
                      {r.source_url.startsWith('https://') ? (
                        <a href={r.source_url} target="_blank" rel="noreferrer noopener">
                          {t('rules.source')}
                        </a>
                      ) : null}{' '}
                      · {t('rules.verified', { date: r.verified_on })}
                      {isStale(r.verified_on) ? ` · ${t('rules.stale')}` : ''}
                    </span>
                    <button
                      type="button"
                      className="btn small"
                      onClick={() => {
                        apply({
                          constraints: serviceConstraints(r.rule),
                          label: name,
                          source: { url: r.source_url, verifiedOn: r.verified_on },
                        });
                        track('site_rule_applied', { slug: r.slug });
                        void navigate(href('/'));
                      }}
                    >
                      {t('rules.apply')}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </Card>
      </div>
    </>
  );
}
