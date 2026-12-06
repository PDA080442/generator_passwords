import { useId } from 'react';
import { useNavigate } from 'react-router';
import { LIMITS, PRESETS } from '@gp/generator-core';
import { GeneratorScreen } from '../components/GeneratorScreen';
import { Toggle } from '../components/ui';
import { useApplyRules } from '../components/RulesCard';
import { useSettings } from '../app/state';
import { useI18n, type MessageKey } from '../i18n';
import { isStale } from '../lib/api';
import { contributionText } from './PasswordPage';
import { usePageMeta } from './meta';

function TemplatePanel() {
  const { t, href } = useI18n();
  const { settings, update } = useSettings();
  const apply = useApplyRules();
  const navigate = useNavigate();
  const tp = settings.template;
  const id = useId();
  return (
    <>
      <div className="field">
        <label htmlFor={id}>{t('tpl.pattern')}</label>
        <input
          id={id}
          className="mono"
          value={tp.pattern}
          maxLength={LIMITS.template.maxLength}
          spellCheck={false}
          onChange={(e) => update('template', { pattern: e.target.value })}
        />
        <p className="hint">{t('tpl.tokens')}</p>
      </div>
      <div className="opts col">
        <Toggle
          checked={tp.ambiguous}
          onChange={(ambiguous) => update('template', { ambiguous })}
          label={t('pw.ambiguous')}
        />
        <Toggle
          checked={tp.layoutSafe}
          onChange={(layoutSafe) => update('template', { layoutSafe })}
          label={t('pw.layoutSafe')}
        />
      </div>
      <fieldset>
        <legend>{t('tpl.presets')}</legend>
        <ul className="presets">
          {PRESETS.map((p) => (
            <li key={p.id}>
              <b>{t(`preset.${p.id}` as MessageKey)}</b>
              <span className="note">
                {p.notes}{' '}
                {p.source.url.startsWith('https://') ? (
                  <a href={p.source.url} target="_blank" rel="noreferrer noopener">
                    {t('rules.source')}
                  </a>
                ) : null}{' '}
                · {t('rules.verified', { date: p.verifiedOn })}
                {isStale(p.verifiedOn) ? ` · ${t('rules.stale')}` : ''}
              </span>
              <button
                type="button"
                className="btn small"
                onClick={() => {
                  if (p.mode === 'pin') {
                    update('pin', { length: p.length, excludeWeak: p.excludeWeak });
                    void navigate(href('/pin'));
                  } else {
                    apply(
                      {
                        constraints: p.constraints,
                        label: t(`preset.${p.id}` as MessageKey),
                        specials: p.specials,
                        source: { url: p.source.url, verifiedOn: p.verifiedOn },
                      },
                      p,
                    );
                    void navigate(href('/'));
                  }
                }}
              >
                {t('tpl.applyPreset')}
              </button>
            </li>
          ))}
        </ul>
      </fieldset>
    </>
  );
}

export default function TemplatePage() {
  const { t } = useI18n();
  usePageMeta('page.template', true);
  return (
    <GeneratorScreen
      mode="template"
      title={t('page.template')}
      panel={<TemplatePanel />}
      contributions={(codes) => contributionText(t, codes)}
    />
  );
}
