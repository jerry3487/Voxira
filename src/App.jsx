import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Headphones,
  HelpCircle,
  LayoutDashboard,
  Library,
  Loader2,
  Menu,
  MessagesSquare,
  Mic2,
  Music2,
  Palette,
  PhoneCall,
  Settings,
  Sparkles,
  SunMoon,
  Subtitles,
} from 'lucide-react';
import { useAuth } from '@clerk/react';
import {
  deleteHistoryItem,
  fetchDashboard,
  fetchEnhancementModes,
  fetchHistory,
  fetchLlmModels,
  fetchProviderStatus,
  fetchSettings,
  fetchVoices,
  logoutUser,
  renameHistoryItem,
  setAuthTokenGetter,
  startTtsGeneration,
  syncUser,
  updateSettings,
} from './lib/api.js';
import Sidebar from './components/Sidebar.jsx';
import DashboardView from './components/DashboardView.jsx';
import WorkspaceView from './components/WorkspaceView.jsx';
import VoiceLibraryView from './components/VoiceLibraryView.jsx';
import HistoryView from './components/HistoryView.jsx';
import SettingsView from './components/SettingsView.jsx';
import AuthView from './components/AuthView.jsx';
import AccountView from './components/AccountView.jsx';
import VoiceCloningView from './components/VoiceCloningView.jsx';
import VoiceDesignView from './components/VoiceDesignView.jsx';
import TranscribeView from './components/TranscribeView.jsx';
import DialogueView from './components/DialogueView.jsx';
import SingingStudioView from './components/SingingStudioView.jsx';
import VoiceChatView from './components/VoiceChatView.jsx';
import HelpView from './components/HelpView.jsx';
import CommandPalette from './components/CommandPalette.jsx';

const SAMPLE_SCRIPT =
  'Welcome to VOXIRA. Type or paste any script, pick a voice, and turn your words into natural, studio-quality speech in seconds.';

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState('dark');

  const [dashboard, setDashboard] = useState(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);

  const [voices, setVoices] = useState([]);
  const [models, setModels] = useState([]);
  const [providerStatus, setProviderStatus] = useState(null);
  const [llmAvailable, setLlmAvailable] = useState(false);
  const [settings, setSettings] = useState(null);

  const [historyItems, setHistoryItems] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');

  // Workspace state
  const [text, setText] = useState(SAMPLE_SCRIPT);
  const [selectedModel, setSelectedModel] = useState('inworld-tts-2');
  const [selectedVoiceId, setSelectedVoiceId] = useState('');
  const [selectedLanguage, setSelectedLanguage] = useState('auto');
  const [speed, setSpeed] = useState(1.0);
  const [paragraphPause, setParagraphPause] = useState(0.4);
  const [audioFormat, setAudioFormat] = useState('wav');
  const [mp3Quality, setMp3Quality] = useState('high');
  const [enhancementMode, setEnhancementMode] = useState('Original Text');
  const [ttsOptions, setTtsOptions] = useState({
    deliveryMode: 'BALANCED',
    reasoning: false,
    reasoningContext: '',
    captions: true,
    denoise: false,
    normalization: 'auto',
  });
  const [llmModels, setLlmModels] = useState([]);
  const [llmOptions, setLlmOptions] = useState({ model: 'auto', reasoningEffort: 'none' });
  const [singingLyrics, setSingingLyrics] = useState('');
  const [pendingBrief, setPendingBrief] = useState('');
  const [commandOpen, setCommandOpen] = useState(false);

  const [activeJob, setActiveJob] = useState(null);
  const [currentTrack, setCurrentTrack] = useState(null);
  const [workspaceError, setWorkspaceError] = useState(null);
  const [bootError, setBootError] = useState(null);

  // Authentication state (user identity is provided by Clerk)
  const { isLoaded, isSignedIn, getToken, signOut } = useAuth();
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [syncNonce, setSyncNonce] = useState(0);

  const generationRequestRef = useRef(null);
  const defaultsAppliedRef = useRef(false);
  const authRef = useRef(false);

  // Sync light/dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const loadAllData = useCallback(async () => {
    if (!authRef.current) return;
    setBootError(null);
    try {
      const [dashData, enhanceData, settingsData, statusData] = await Promise.all([
        fetchDashboard(),
        fetchEnhancementModes(),
        fetchSettings(),
        fetchProviderStatus(),
      ]);

      setDashboard(dashData);
      setLlmAvailable(!!enhanceData.available);
      setSettings(settingsData);
      setProviderStatus(statusData);
      setModels(statusData.tts_models || []);

      if (settingsData?.theme === 'dark') {
        setTheme('dark');
      }
      if (settingsData?.default_model && !defaultsAppliedRef.current) {
        setSelectedModel(settingsData.default_model);
      }
      if (settingsData?.default_format && !defaultsAppliedRef.current) {
        setAudioFormat(settingsData.default_format);
      }
      if (settingsData && !defaultsAppliedRef.current) {
        defaultsAppliedRef.current = true;
        setTtsOptions((o) => ({
          ...o,
          deliveryMode: settingsData.default_delivery_mode || o.deliveryMode,
          reasoning: settingsData.default_tts_reasoning === 'on',
        }));
        setLlmOptions({
          model: settingsData.default_llm_model || 'auto',
          reasoningEffort: settingsData.default_reasoning_effort || 'none',
        });
      }

      // The model catalogue is optional: the UI falls back to "Auto".
      fetchLlmModels()
        .then((res) => setLlmModels(res.models || []))
        .catch(() => setLlmModels([]));

      // Voices come from the AI engine; a missing/invalid key must not break the rest of the app.
      try {
        const voiceData = await fetchVoices();
        const loadedVoices = voiceData.voices || [];
        setVoices(loadedVoices);
        if (loadedVoices.length > 0) {
          setSelectedVoiceId((prev) =>
            loadedVoices.some((v) => v.id === prev) ? prev : loadedVoices[0].id
          );
        }
      } catch (voiceErr) {
        if (voiceErr?.status === 401) throw voiceErr;
        setVoices([]);
        setBootError(`Could not load voices: ${voiceErr.message}`);
      }
      if (!currentTrack && dashData?.recent_generations?.length > 0) {
        setCurrentTrack(dashData.recent_generations[0]);
      }
    } catch (err) {
      if (err?.status === 401) {
        authRef.current = false;
        setUser(null);
        return;
      }
      setBootError(
        err.message || 'Unable to connect to the VOXIRA backend. Ensure the server is running.'
      );
    } finally {
      setDashboardLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async (searchQuery = '') => {
    if (!authRef.current) return;
    setHistoryLoading(true);
    try {
      const res = await fetchHistory(searchQuery);
      setHistoryItems(res.items || []);
    } catch (err) {
      if (err?.status === 401) {
        authRef.current = false;
        setUser(null);
      }
      // Handled silently if backend is unreachable
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  // Give the API client access to Clerk's session token for every request.
  useEffect(() => {
    setAuthTokenGetter(isSignedIn ? getToken : null);
    return () => setAuthTokenGetter(null);
  }, [isSignedIn, getToken]);

  // Sync the Clerk identity with the backend, then load the workspace.
  useEffect(() => {
    if (!isLoaded) return undefined;
    if (!isSignedIn) {
      authRef.current = false;
      setUser(null);
      setDashboard(null);
      setHistoryItems([]);
      defaultsAppliedRef.current = false;
      setAuthLoading(false);
      return undefined;
    }

    let cancelled = false;
    setAuthLoading(true);
    (async () => {
      try {
        const data = await syncUser();
        if (cancelled) return;
        authRef.current = true;
        setUser(data.user);
        setBootError(null);
        loadAllData();
        loadHistory('');
      } catch (err) {
        if (cancelled) return;
        authRef.current = false;
        setBootError(
          err?.message || 'Unable to verify your session. Please refresh and try again.'
        );
      } finally {
        if (!cancelled) setAuthLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (generationRequestRef.current) generationRequestRef.current.abort();
    };
  }, [isLoaded, isSignedIn, syncNonce, loadAllData, loadHistory]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadHistory(historySearch);
    }, 180);
    return () => clearTimeout(timer);
  }, [historySearch, loadHistory]);

  const handleToggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      await updateSettings({ theme: next });
    } catch {
      // Keep local theme toggle responsive even if settings save fails
    }
  };

  const stopPolling = () => {
    // Abort an in-flight generation request (the "Cancel" button / logout).
    if (generationRequestRef.current) {
      generationRequestRef.current.abort();
      generationRequestRef.current = null;
    }
  };

  const handleGenerate = async (payload) => {
    stopPolling();
    setWorkspaceError(null);
    const controller = new AbortController();
    generationRequestRef.current = controller;
    setActiveJob({ status: 'processing' });
    try {
      const result = await startTtsGeneration(payload, controller.signal);
      setActiveJob({ status: 'completed', generation: result.generation });
      if (result.generation) setCurrentTrack(result.generation);
      loadAllData();
      loadHistory(historySearch);
    } catch (err) {
      if (err?.name === 'AbortError') {
        setActiveJob({ status: 'cancelled' });
        return;
      }
      if (err?.status === 401) {
        authRef.current = false;
        setUser(null);
        return;
      }
      setActiveJob({ status: 'error', error: err.message });
      setWorkspaceError(err.message || 'Speech generation failed.');
    } finally {
      if (generationRequestRef.current === controller) generationRequestRef.current = null;
    }
  };

  const handleStopGeneration = () => {
    stopPolling();
  };

  const handleSelectVoiceFromLibrary = (voice) => {
    setSelectedVoiceId(voice.id);
    setActiveTab('workspace');
  };

  // Called by the voice-cloning page after a clone is created or deleted.
  const refreshVoices = async () => {
    try {
      const voiceData = await fetchVoices();
      setVoices(voiceData.voices || []);
    } catch {
      // Voice list errors are surfaced by loadAllData.
    }
  };

  // Dialogue / singing studios save to history too.
  const handleStudioGenerated = (generation) => {
    if (generation) setCurrentTrack(generation);
    loadAllData();
    loadHistory(historySearch);
  };

  const handleSendToWorkspace = (value) => {
    setText(value);
    setEnhancementMode('Original Text');
    setActiveTab('workspace');
  };

  const handleSendToSinging = (value) => {
    setSingingLyrics(value);
    setActiveTab('singing');
  };

  const handleUseClonedVoice = (voiceId) => {
    setSelectedVoiceId(voiceId);
    setActiveTab('workspace');
  };

  // Prompt-first dashboard: hand the typed idea to the right studio.
  const handleQuickAction = (action, value) => {
    if (action === 'speak') {
      if (value) {
        setText(value);
        setEnhancementMode('Original Text');
      }
      setActiveTab('workspace');
    } else if (action === 'write') {
      setPendingBrief(value || '');
      setActiveTab('workspace');
    } else if (action === 'sing') {
      if (value) setSingingLyrics(value);
      setActiveTab('singing');
    } else if (action === 'dialogue') {
      setActiveTab('dialogue');
    }
  };

  // Global ⌘K / Ctrl+K opens the command palette.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The brief is consumed once the workspace has mounted with it.
  useEffect(() => {
    if (pendingBrief && activeTab !== 'workspace') setPendingBrief('');
  }, [activeTab, pendingBrief]);

  const go = (tab) => () => setActiveTab(tab);
  const commandItems = [
    { id: 'go-dashboard', label: 'Dashboard', group: 'Navigate', icon: LayoutDashboard, run: go('dashboard') },
    { id: 'go-workspace', label: 'Text to Speech', group: 'Navigate', icon: AudioLines, keywords: 'tts generate', run: go('workspace') },
    { id: 'go-dialogue', label: 'Dialogue Studio', group: 'Navigate', icon: MessagesSquare, keywords: 'script conversation podcast', run: go('dialogue') },
    { id: 'go-singing', label: 'Singing Studio', group: 'Navigate', icon: Music2, keywords: 'song lyrics music', run: go('singing') },
    { id: 'go-transcribe', label: 'Speech to Text', group: 'Navigate', icon: Subtitles, keywords: 'stt transcribe subtitles', run: go('transcribe') },
    { id: 'go-voice-chat', label: 'Live Voice Chat', group: 'Navigate', icon: PhoneCall, keywords: 'realtime call talk', run: go('voice-chat') },
    { id: 'go-voice-cloning', label: 'Voice Cloning', group: 'Navigate', icon: Mic2, keywords: 'clone record', run: go('voice-cloning') },
    { id: 'go-voice-design', label: 'Voice Design', group: 'Navigate', icon: Palette, keywords: 'design describe', run: go('voice-design') },
    { id: 'go-voices', label: 'Voice Library', group: 'Navigate', icon: Library, run: go('voices') },
    { id: 'go-history', label: 'Audio Library', group: 'Navigate', icon: Headphones, keywords: 'history generations', run: go('history') },
    { id: 'go-settings', label: 'Settings', group: 'Navigate', icon: Settings, run: go('settings') },
    { id: 'go-help', label: 'Help & Support', group: 'Navigate', icon: HelpCircle, keywords: 'faq docs', run: go('help') },
    { id: 'act-new', label: 'New speech from blank page', group: 'Actions', icon: AudioLines, run: () => { setText(''); setActiveTab('workspace'); } },
    { id: 'act-write', label: 'Write a script with AI', group: 'Actions', icon: Sparkles, keywords: 'llm generate brief', run: () => handleQuickAction('write', '') },
    { id: 'act-call', label: 'Start a live voice conversation', group: 'Actions', icon: PhoneCall, run: go('voice-chat') },
    { id: 'act-theme', label: theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode', group: 'Actions', icon: SunMoon, keywords: 'theme dark light', run: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')) },
  ];

  const handlePlayHistoryTrack = (item) => {
    setCurrentTrack(item);
    if (activeTab === 'dashboard') {
      setActiveTab('workspace');
    }
  };

  const handleRenameHistory = async (id, title) => {
    const updated = await renameHistoryItem(id, title);
    setHistoryItems((prev) => prev.map((it) => (it.id === id ? updated : it)));
    if (currentTrack?.id === id) setCurrentTrack(updated);
    loadAllData();
  };

  const handleDeleteHistory = async (id) => {
    await deleteHistoryItem(id);
    setHistoryItems((prev) => prev.filter((it) => it.id !== id));
    if (currentTrack?.id === id) setCurrentTrack(null);
    loadAllData();
  };

  const handleSaveSettings = async (updates) => {
    const saved = await updateSettings(updates);
    setSettings(saved);
    // A changed default applies to the current session straight away.
    if (updates.default_model) setSelectedModel(updates.default_model);
    if (updates.default_format) setAudioFormat(updates.default_format);
    if (updates.default_delivery_mode) setTtsOptions((o) => ({ ...o, deliveryMode: updates.default_delivery_mode }));
    if (updates.default_tts_reasoning) setTtsOptions((o) => ({ ...o, reasoning: updates.default_tts_reasoning === 'on' }));
    if (updates.default_llm_model) setLlmOptions((o) => ({ ...o, model: updates.default_llm_model }));
    if (updates.default_reasoning_effort) setLlmOptions((o) => ({ ...o, reasoningEffort: updates.default_reasoning_effort }));
    await loadAllData();
    return saved;
  };

  const handleLogout = async () => {
    stopPolling();
    try {
      await logoutUser();
    } catch {
      // Proceed with sign-out even if clearing the media cookie fails.
    }
    try {
      await signOut();
    } catch {
      // Clerk state clears on the next load regardless.
    }
    authRef.current = false;
    setUser(null);
    setActiveJob(null);
    setCurrentTrack(null);
    setWorkspaceError(null);
    setHistoryItems([]);
    setHistorySearch('');
    setDashboard(null);
    setActiveTab('workspace');
  };

  const handleRetrySync = () => {
    setBootError(null);
    setSyncNonce((n) => n + 1);
  };

  const engineSummary = providerStatus?.available
    ? `${models.find((m) => m.id === selectedModel)?.name || 'VOXIRA Studio'} · ${voices.length} voices`
    : providerStatus?.configured
      ? 'VOXIRA AI unreachable'
      : 'VOXIRA AI not configured';

  if (!isLoaded || authLoading) {
    return (
      <div
        className="flex min-h-screen items-center justify-center"
        style={{ background: 'var(--color-bg)' }}
      >
        <div className="flex flex-col items-center gap-4">
          <div
            className="flex h-14 w-14 items-center justify-center rounded-2xl vx-float"
            style={{
              background: 'linear-gradient(135deg, var(--color-laser-mint) 0%, var(--color-electric-amber) 100%)',
              boxShadow: '0 0 25px var(--color-accent-glow)',
            }}
          >
            <AudioLines className="h-7 w-7 text-[#071719]" aria-hidden="true" />
          </div>
          <span className="font-display text-2xl font-bold tracking-tight" style={{ color: 'var(--color-text-primary)' }}>
            VOXIRA
          </span>
          <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--color-text-muted)' }}>
            <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--color-laser-mint)' }} aria-hidden="true" />
            <span>Loading your AI studio…</span>
          </div>
        </div>
      </div>
    );
  }

  if (!isSignedIn) {
    return <AuthView />;
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <div className="w-full max-w-md rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm dark:border-red-900/50 dark:bg-slate-900">
          <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Could not start your session
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {bootError || 'We could not verify your VOXIRA account.'}
          </p>
          <button
            type="button"
            onClick={handleRetrySync}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen" style={{ background: 'var(--color-bg)', color: 'var(--color-text-primary)' }}>
      <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} items={commandItems} />
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        engineSummary={engineSummary}
        mobileOpen={mobileMenuOpen}
        user={user}
        onLogout={handleLogout}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Header */}
        <header
          className="flex items-center justify-between px-4 py-3 lg:hidden"
          style={{ borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface)' }}
        >
          <span className="font-display text-base font-bold" style={{ color: 'var(--color-text-primary)' }}>
            VOXIRA
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="rounded-xl p-2 transition-colors"
            style={{ border: '1px solid var(--color-border)', color: 'var(--color-text-secondary)' }}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {bootError && (
            <div
              role="alert"
              className="mb-6 rounded-xl px-4 py-3 text-sm"
              style={{
                background: 'rgba(239,68,68,0.08)',
                border: '1px solid rgba(239,68,68,0.3)',
                color: 'var(--color-danger)',
              }}
            >
              {bootError}
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              dashboard={dashboard}
              loading={dashboardLoading}
              onNavigate={setActiveTab}
              onPlayTrack={handlePlayHistoryTrack}
              user={user}
              voices={voices}
              activeJob={activeJob}
              providerStatus={providerStatus}
              llmModelsCount={llmModels.length}
              onQuickAction={handleQuickAction}
              onOpenCommand={() => setCommandOpen(true)}
              onUseVoice={handleUseClonedVoice}
            />
          )}

          {activeTab === 'workspace' && (
            <WorkspaceView
              text={text}
              onChangeText={setText}
              voices={voices}
              models={models}
              selectedModel={selectedModel}
              onChangeModel={setSelectedModel}
              selectedVoiceId={selectedVoiceId}
              onChangeVoiceId={setSelectedVoiceId}
              selectedLanguage={selectedLanguage}
              onChangeLanguage={setSelectedLanguage}
              speed={speed}
              onChangeSpeed={setSpeed}
              paragraphPause={paragraphPause}
              onChangeParagraphPause={setParagraphPause}
              audioFormat={audioFormat}
              onChangeAudioFormat={setAudioFormat}
              mp3Quality={mp3Quality}
              onChangeMp3Quality={setMp3Quality}
              enhancementMode={enhancementMode}
              onChangeEnhancementMode={setEnhancementMode}
              llmAvailable={llmAvailable}
              activeJob={activeJob}
              onGenerate={handleGenerate}
              onStopGeneration={handleStopGeneration}
              currentTrack={currentTrack}
              workspaceError={workspaceError}
              onClearError={() => setWorkspaceError(null)}
              ttsOptions={ttsOptions}
              onChangeTtsOptions={setTtsOptions}
              llmModels={llmModels}
              llmOptions={llmOptions}
              onChangeLlmOptions={setLlmOptions}
              initialBrief={pendingBrief}
            />
          )}

          {activeTab === 'dialogue' && (
            <DialogueView
              voices={voices}
              llmAvailable={llmAvailable}
              llmModels={llmModels}
              llmOptions={llmOptions}
              onChangeLlmOptions={setLlmOptions}
              onGenerated={handleStudioGenerated}
            />
          )}

          {activeTab === 'singing' && (
            <SingingStudioView
              voices={voices}
              singingStyles={providerStatus?.singing_styles}
              initialLyrics={singingLyrics}
              llmAvailable={llmAvailable}
              llmModels={llmModels}
              llmOptions={llmOptions}
              onChangeLlmOptions={setLlmOptions}
              onGenerated={handleStudioGenerated}
            />
          )}

          {activeTab === 'transcribe' && (
            <TranscribeView
              sttLanguages={providerStatus?.stt_languages}
              onSendToWorkspace={handleSendToWorkspace}
              onSendToSinging={handleSendToSinging}
            />
          )}

          {activeTab === 'voice-chat' && (
            <VoiceChatView voices={voices} llmModels={llmModels} llmOptions={llmOptions} onChangeLlmOptions={setLlmOptions} />
          )}

          {activeTab === 'voice-design' && (
            <VoiceDesignView
              inworldReady={!!providerStatus?.configured}
              onVoicesChanged={refreshVoices}
              onUseVoice={handleUseClonedVoice}
            />
          )}

          {activeTab === 'voice-cloning' && (
            <VoiceCloningView
              inworldReady={!!providerStatus?.configured}
              onVoicesChanged={refreshVoices}
              onUseVoice={handleUseClonedVoice}
            />
          )}

          {activeTab === 'voices' && (
            <VoiceLibraryView
              voices={voices}
              selectedVoiceId={selectedVoiceId}
              onSelectVoice={handleSelectVoiceFromLibrary}
            />
          )}

          {activeTab === 'history' && (
            <HistoryView
              items={historyItems}
              loading={historyLoading}
              search={historySearch}
              onSearchChange={setHistorySearch}
              activeTrack={currentTrack}
              onPlayTrack={(item) => setCurrentTrack(item)}
              onRenameItem={handleRenameHistory}
              onDeleteItem={handleDeleteHistory}
              onOpenWorkspace={() => setActiveTab('workspace')}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              models={models}
              providerStatus={providerStatus}
              theme={theme}
              onToggleTheme={handleToggleTheme}
              onSaveSettings={handleSaveSettings}
              llmModels={llmModels}
              onRefreshStatus={loadAllData}
            />
          )}

          {activeTab === 'help' && <HelpView onNavigate={setActiveTab} />}

          {activeTab === 'account' && (
            <AccountView user={user} onLogout={handleLogout} />
          )}
        </main>
      </div>
    </div>
  );
}
