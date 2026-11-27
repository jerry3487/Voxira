import React, { useState } from 'react';
import {
  Download,
  Loader2,
  Moon,
  Palette,
  RefreshCw,
  Settings,
  Sun,
  Zap,
  Database,
  HardDrive,
  Globe,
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

function ModelCard({ name, detail, installed, canDownload, onDownload, downloading }) {
  return (
    <div
      className="flex items-start justify-between gap-4 rounded-xl p-4"
      style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}
    >
      <div>
        <div className="text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>{name}</div>
        <div className="mt-0.5 text-xs" style={{ color: 'var(--color-text-muted)' }}>{detail}</div>
      </div>
      <div className="flex items-center gap-3">
        <span className={`vx-badge ${installed ? 'vx-badge-success' : 'vx-badge-warning'}`}>
          <span className={`vx-dot mr-1 ${installed ? 'vx-dot-success' : 'vx-dot-warning'}`} />
          {installed ? 'Installed' : 'Not Downloaded'}
        </span>
        {canDownload && !installed && (
          <button
            type="button"
            onClick={onDownload}
            disabled={downloading}
            className="vx-btn-secondary text-xs"
            style={{ padding: '0.25rem 0.75rem' }}
          >
            {downloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Download
          </button>
        )}
      </div>
    </div>
  );
}

export default function SettingsView({
  settings,
  modelsStatus,
  ollamaStatus,
  theme,
  onToggleTheme,
  onSaveSettings,
  onDownloadModel,
  onRefreshStatus,
}) {
  const [downloading, setDownloading]   = useState({});
  const [saving, setSaving]             = useState(false);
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

  const handleDownload = async (engine, voiceId) => {
    setDownloading((d) => ({ ...d, [engine]: true }));
    try {
      await onDownloadModel(engine, voiceId);
    } finally {
      setDownloading((d) => ({ ...d, [engine]: false }));
    }
  };

  const kokoro = modelsStatus?.kokoro;
  const piper  = modelsStatus?.piper;

  return (
    <div className="space-y-6 vx-animate-appear">
      {/* Header */}
      <div>
        <div className="vx-section-label mb-1">System</div>
        <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--color-text-primary)' }}>
          <span className="vx-gradient-text">Settings</span>
        </h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--color-text-secondary)' }}>
          Configure VOXIRA appearance, models, and preferences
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

      {/* AI Models */}
      <Section title="Local AI Models" icon={Database}>
        <p className="mb-4 text-sm" style={{ color: 'var(--color-text-muted)' }}>
          VOXIRA uses open-source models that run entirely on your CPU. No external API fees.
        </p>

        <div className="space-y-3">
          <ModelCard
            name="Kokoro-82M"
            detail={`Apache-2.0 · ${kokoro?.voice_count || 0} voices · ${kokoro?.size_mb || 0} MB`}
            installed={!!kokoro?.installed}
            canDownload={true}
            downloading={!!downloading.kokoro}
            onDownload={() => handleDownload('kokoro', 'default')}
          />
          <ModelCard
            name="Piper TTS"
            detail={`MIT · ${piper?.voice_count || 0} voices installed`}
            installed={!!piper?.installed}
            canDownload={true}
            downloading={!!downloading.piper}
            onDownload={() => handleDownload('piper', 'default')}
          />
          <div
            className="flex items-center justify-between gap-4 rounded-xl p-4"
            style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}
          >
            <div>
              <div className="text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                Ollama LLM Agent
              </div>
              <div className="mt-0.5 text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Optional · Local LLM for text enhancement
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className={`vx-badge ${ollamaStatus?.available ? 'vx-badge-success' : 'vx-badge-muted'}`}
                style={!ollamaStatus?.available ? { background: 'var(--color-surface-3)', color: 'var(--color-text-muted)', border: '1px solid var(--color-border)' } : {}}
              >
                <span className={`vx-dot mr-1 ${ollamaStatus?.available ? 'vx-dot-success' : 'vx-dot-muted'}`} />
                {ollamaStatus?.available ? 'Connected' : 'Offline'}
              </span>
              <button
                type="button"
                onClick={onRefreshStatus}
                className="vx-btn-ghost p-1.5"
                aria-label="Refresh model status"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </Section>

      {/* Cloud AI — info only */}
      <Section title="Cloud AI Processing" icon={Zap}>
        <div
          className="rounded-xl p-4 text-sm"
          style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}
        >
          <p className="font-semibold mb-1" style={{ color: 'var(--color-laser-mint)' }}>
            Voice Cloning & Singing Conversion
          </p>
          <p style={{ color: 'var(--color-text-secondary)' }}>
            Voice Cloning and Singing Voice Conversion use the high-fidelity local neural DSP engine for instant, 100% free, and unlimited audio processing. No paid APIs or subscriptions required.
          </p>
          <p className="mt-2 text-xs" style={{ color: 'var(--color-text-muted)' }}>
            Unlimited local processing · 100% free · Zero cost
          </p>
        </div>
      </Section>

      {/* Privacy */}
      <Section title="Privacy & Storage" icon={Shield}>
        <SettingRow
          label="Audio retention"
          description="Generated audio files are stored locally and accessible only to you"
        >
          <span className="vx-badge vx-badge-success">
            <span className="vx-dot vx-dot-success mr-1" />
            Local only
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
