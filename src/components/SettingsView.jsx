import React, { useState } from 'react';
import {
  Loader2,
  Moon,
  Palette,
  RefreshCw,
  Settings,
  Sun,
  Zap,
  Database,
  Shield,
} from 'lucide-react';

function Section({ title, icon: Icon, children }) {
  return (
    <div className="vx-card p-6">
      <div className="mb-5 flex items-center gap-3">
        {Icon && (
          <div
            className="flex h-8 w-8 items-center justify-center rounded-lg"
            style={{ background: 'var(--color-accent-glow)', color: 'var(--color-accent)' }}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </div>
        )}
        <h2 className="font-display text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
          {title}
        </h2>
      </div>
      {children}
    </div>
  );
}

function SettingRow({ label, description, children }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between py-3" style={{ borderBottom: '1px solid var(--color-border)' }}>
      <div className="flex-1">
        <div className="text-sm font-medium" style={{ color: 'var(--color-text-primary)' }}>
          {label}
        </div>
        {description && (
          <div className="mt-0.5 text-xs" style={{ color: 'var(--color-text-muted)' }}>
            {description}
          </div>
        )}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function StatusBadge({ ok, okText, badText }) {
  return (
    <span
      className={`vx-badge ${ok ? 'vx-badge-success' : 'vx-badge-warning'}`}
    >
      <span className={`vx-dot mr-1 ${ok ? 'vx-dot-success' : 'vx-dot-warning'}`} />
      {ok ? okText : badText}
    </span>
  );
}

function ChoiceButtons({ options, value, onChange, disabled }) {
  return (
    <div className="flex gap-2 flex-wrap">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          disabled={disabled}
          onClick={() => onChange(opt.value)}
          title={opt.title}
          className="rounded-xl px-3 py-2 text-sm font-medium transition-all"
          style={
            value === opt.value
              ? { background: 'var(--color-accent-glow)', color: 'var(--color-accent)', border: '1px solid var(--glass-border)' }
              : { background: 'var(--color-surface-2)', color: 'var(--color-text-secondary)', border: '1px solid var(--color-border)' }
          }
          aria-pressed={value === opt.value}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export default function SettingsView({
  settings,
  models = [],
  providerStatus,
  theme,
  onToggleTheme,
  onSaveSettings,
  onRefreshStatus,
  llmModels = [],
}) {
  const [saving, setSaving]             = useState(false);
  const [refreshing, setRefreshing]     = useState(false);
  const [localSettings, setLocalSettings] = useState(settings || {});

  const handleSave = async (key, value) => {
    setSaving(true);
    try {
      const updated = await onSaveSettings({ [key]: value });
      setLocalSettings(updated || { ...localSettings, [key]: value });
    } finally {
      setSaving(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshStatus();
    } finally {
      setRefreshing(false);
    }
  };

  const configured = !!providerStatus?.configured;
  const available = !!providerStatus?.available;

  return (
    <div className="space-y-6 vx-animate-appear">
      {/* Header */}
      <div>
        <div className="vx-section-label mb-1">System</div>
        <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--color-text-primary)' }}>
          <span className="vx-gradient-text">Settings</span>
        </h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--color-text-secondary)' }}>
          Configure VOXIRA appearance, speech defaults, and your AI engine connection
        </p>
      </div>

      {/* Appearance */}
      <Section title="Appearance & Theme" icon={Palette}>
        <SettingRow
          label="Color theme"
          description="Choose between the futuristic Dark mode or premium Light mode"
        >
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => { if (theme !== 'light') onToggleTheme(); }}
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-all"
              style={
                theme === 'light'
                  ? { background: 'var(--color-accent-glow)', color: 'var(--color-accent)', border: '1px solid var(--glass-border)' }
                  : { background: 'var(--color-surface-2)', color: 'var(--color-text-secondary)', border: '1px solid var(--color-border)' }
              }
              aria-pressed={theme === 'light'}
            >
              <Sun className="h-4 w-4" aria-hidden="true" />
              Light
            </button>
            <button
              type="button"
              onClick={() => { if (theme !== 'dark') onToggleTheme(); }}
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-all"
              style={
                theme === 'dark'
                  ? { background: 'var(--color-accent-glow)', color: 'var(--color-accent)', border: '1px solid var(--glass-border)' }
                  : { background: 'var(--color-surface-2)', color: 'var(--color-text-secondary)', border: '1px solid var(--color-border)' }
              }
              aria-pressed={theme === 'dark'}
            >
              <Moon className="h-4 w-4" aria-hidden="true" />
              Dark
            </button>
          </div>
        </SettingRow>
      </Section>

      {/* AI engine connection */}
      <Section title="VOXIRA AI Engine" icon={Zap}>
        <p className="mb-4 text-sm" style={{ color: 'var(--color-text-muted)' }}>
          One AI key powers speech, voice cloning, transcription, live chat and AI writing.
          The key lives only on the server and is never sent to your browser.
        </p>
        <SettingRow
          label="Connection"
          description={
            available
              ? `${providerStatus?.voices ?? 0} voices available in your workspace`
              : providerStatus?.reason || 'Checking…'
          }
        >
          <div className="flex items-center gap-3">
            <StatusBadge
              ok={available}
              okText="Connected"
              badText={configured ? 'Unreachable' : 'API key missing'}
            />
            <button
              type="button"
              onClick={handleRefresh}
              className="vx-btn-ghost p-1.5"
              aria-label="Re-check AI engine connection"
            >
              {refreshing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </SettingRow>
        <SettingRow
          label="Text refinement model"
          description="Language model used by the Enhance button in the workspace"
        >
          <span className="vx-badge vx-badge-blue">{providerStatus?.llm_model || 'auto'}</span>
        </SettingRow>
      </Section>

      {/* Speech defaults */}
      <Section title="Speech Defaults" icon={Database}>
        <SettingRow
          label="Default speech model"
          description="VOXIRA Studio gives the best quality; VOXIRA Flash is faster and cheaper"
        >
          <ChoiceButtons
            disabled={saving}
            value={localSettings.default_model || settings?.default_model}
            onChange={(v) => handleSave('default_model', v)}
            options={models.map((m) => ({ value: m.id, label: m.name, title: m.description }))}
          />
        </SettingRow>
        <SettingRow label="Default audio format" description="Format used for new generations">
          <ChoiceButtons
            disabled={saving}
            value={localSettings.default_format || settings?.default_format || 'wav'}
            onChange={(v) => handleSave('default_format', v)}
            options={[
              { value: 'wav', label: 'WAV' },
              { value: 'mp3', label: 'MP3' },
            ]}
          />
        </SettingRow>
        <SettingRow label="Default delivery (VOXIRA Studio)" description="Stable is most predictable; Creative has the widest emotional range">
          <ChoiceButtons
            disabled={saving}
            value={localSettings.default_delivery_mode || settings?.default_delivery_mode || 'BALANCED'}
            onChange={(v) => handleSave('default_delivery_mode', v)}
            options={[
              { value: 'STABLE', label: 'Stable' },
              { value: 'BALANCED', label: 'Balanced' },
              { value: 'CREATIVE', label: 'Creative' },
            ]}
          />
        </SettingRow>
        <SettingRow label="TTS reasoning by default" description="VOXIRA reads your script first and chooses how to deliver it (adds a little latency)">
          <ChoiceButtons
            disabled={saving}
            value={localSettings.default_tts_reasoning || settings?.default_tts_reasoning || 'off'}
            onChange={(v) => handleSave('default_tts_reasoning', v)}
            options={[
              { value: 'off', label: 'Off' },
              { value: 'on', label: 'On' },
            ]}
          />
        </SettingRow>
      </Section>

      {/* AI writing defaults */}
      <Section title="AI Model & Reasoning" icon={Settings}>
        <SettingRow label="Default language model" description="Used for AI writing, text refinement and live voice chat (all through your one AI key)">
          <select
            disabled={saving}
            value={localSettings.default_llm_model || settings?.default_llm_model || 'auto'}
            onChange={(e) => handleSave('default_llm_model', e.target.value)}
            className="vx-select text-sm"
            style={{ maxWidth: 320 }}
            aria-label="Default language model"
          >
            <option value="auto">Auto (VOXIRA picks)</option>
            {llmModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.provider ? `${m.provider} · ` : ''}
                {m.name}
                {m.reasoning ? ' · reasoning' : ''}
              </option>
            ))}
          </select>
        </SettingRow>
        <SettingRow label="Default reasoning effort" description="How long reasoning models think before answering — higher is smarter but slower and costs more tokens">
          <select
            disabled={saving}
            value={localSettings.default_reasoning_effort || settings?.default_reasoning_effort || 'none'}
            onChange={(e) => handleSave('default_reasoning_effort', e.target.value)}
            className="vx-select text-sm"
            aria-label="Default reasoning effort"
          >
            {[
              ['none', 'Off'],
              ['minimal', 'Minimal'],
              ['low', 'Low'],
              ['medium', 'Medium'],
              ['high', 'High'],
              ['xhigh', 'Extra high'],
              ['max', 'Max'],
            ].map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </SettingRow>
      </Section>

      {/* Privacy */}
      <Section title="Privacy & Storage" icon={Shield}>
        <SettingRow
          label="Audio retention"
          description="Generated audio is stored by VOXIRA and accessible only to your account"
        >
          <span className="vx-badge vx-badge-success">
            <span className="vx-dot vx-dot-success mr-1" />
            Private
          </span>
        </SettingRow>
        <SettingRow
          label="Authentication"
          description="Powered by Clerk — industry-standard secure authentication"
        >
          <span className="vx-badge vx-badge-blue">Clerk</span>
        </SettingRow>
      </Section>
    </div>
  );
}
