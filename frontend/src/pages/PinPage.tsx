import { LIMITS } from '@gp/generator-core';
import { GeneratorScreen } from '../components/GeneratorScreen';
import { LengthControl } from '../components/LengthControl';
import { Toggle } from '../components/ui';
import { useSettings } from '../app/state';
import { useI18n } from '../i18n';
import { contributionText } from './PasswordPage';
import { usePageMeta } from './meta';

function PinPanel() {
  const { t } = useI18n();
  const { settings, update } = useSettings();
  const p = settings.pin;
  const set = (patch: Partial<typeof p>) => update('pin', patch);
  return (
    <>
      <LengthControl
        label={t('pin.length')}
        value={p.length}
        min={LIMITS.pin.min}
        max={LIMITS.pin.max}
        sliderMax={LIMITS.pin.max}
        onChange={(length) => set({ length })}
      />
      <div className="opts col">
        <Toggle
          checked={p.excludeWeak}
          onChange={(excludeWeak) => set({ excludeWeak })}
          label={t('pin.weak')}
          hint={t('pin.weakHint')}
        />
        <Toggle
          checked={p.ambiguous}
          onChange={(ambiguous) => set({ ambiguous })}
          label={t('pin.ambiguous')}
        />
      </div>
    </>
  );
}

export default function PinPage() {
  const { t } = useI18n();
  usePageMeta('page.pin', true);
  return (
    <GeneratorScreen
      mode="pin"
      title={t('page.pin')}
      panel={<PinPanel />}
      contributions={(codes) => contributionText(t, codes)}
    />
  );
}
