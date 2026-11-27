import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AudioLines, Loader2, Menu } from 'lucide-react';
import { useAuth } from '@clerk/react';
import {
  cancelTtsJob,
  deleteHistoryItem,
  downloadModel,
  fetchDashboard,
  fetchEnhancementModes,
  fetchHistory,
  fetchModelsStatus,
  fetchSettings,
  fetchTtsJob,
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
import SingingStudioView from './components/SingingStudioView.jsx';

const SAMPLE_SCRIPT =
  'Welcome to VOXIRA. Every voice in this workspace runs locally on your CPU using open-source models like Kokoro-82M and Piper TTS, with zero external cloud fees.';

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState('dark');

  const [dashboard, setDashboard] = useState(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);

  const [voices, setVoices] = useState([]);
  const [capabilities, setCapabilities] = useState({});
  const [modelsStatus, setModelsStatus] = useState(null);
  const [ollamaStatus, setOllamaStatus] = useState({ available: false, models: [] });
  const [settings, setSettings] = useState(null);

  const [historyItems, setHistoryItems] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');

  // Workspace state
  const [text, setText] = useState(SAMPLE_SCRIPT);
  const [selectedEngine, setSelectedEngine] = useState('kokoro');
  const [selectedVoiceId, setSelectedVoiceId] = useState('af_heart');
  const [selectedLanguage, setSelectedLanguage] = useState('auto');
  const [speed, setSpeed] = useState(1.0);
  const [paragraphPause, setParagraphPause] = useState(0.4);
  const [audioFormat, setAudioFormat] = useState('wav');
  const [mp3Quality, setMp3Quality] = useState('high');
  const [enhancementMode, setEnhancementMode] = useState('Original Text');

  const [activeJob, setActiveJob] = useState(null);
  const [currentTrack, setCurrentTrack] = useState(null);
  const [workspaceError, setWorkspaceError] = useState(null);
  const [bootError, setBootError] = useState(null);

  // Authentication state (user identity is provided by Clerk)
  const { isLoaded, isSignedIn, getToken, signOut } = useAuth();
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [syncNonce, setSyncNonce] = useState(0);

  const pollTimerRef = useRef(null);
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
      const [dashData, voiceData, modelData, enhanceData, settingsData] =
        await Promise.all([
          fetchDashboard(),
          fetchVoices(),
          fetchModelsStatus(),
          fetchEnhancementModes(),
          fetchSettings(),
        ]);

      setDashboard(dashData);
      setVoices(voiceData.voices || []);
      setCapabilities(voiceData.capabilities || {});
      setModelsStatus(modelData);
      setOllamaStatus(enhanceData.ollama || { available: false, models: [] });
      setSettings(settingsData);

      if (settingsData?.theme === 'dark') {
        setTheme('dark');
      }

      const loadedVoices = voiceData.voices || [];
      if (loadedVoices.length > 0) {
        setSelectedEngine((prev) => {
          const preferred = settingsData?.default_engine || prev;
          return loadedVoices.some((v) => v.engine === preferred)
            ? preferred
            : loadedVoices[0].engine;
        });
        setSelectedVoiceId((prev) =>
          loadedVoices.some((v) => v.id === prev) ? prev : loadedVoices[0].id
        );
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
        err.message ||
          'Unable to connect to local Python FastAPI backend. Ensure the server is running.'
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
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [isLoaded, isSignedIn, syncNonce, loadAllData, loadHistory]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadHistory(historySearch);
    }, 180);
    return () => clearTimeout(timer);
  }, [historySearch, loadHistory]);

  // Keep selectedVoiceId and selectedLanguage aligned when switching engine
  const handleEngineChange = (nextEngine) => {
    setSelectedEngine(nextEngine);
    const matching = voices.filter((v) => v.engine === nextEngine);
    if (selectedLanguage !== 'auto') {
      const langMatches = matching.filter((v) => v.language_code === selectedLanguage);
      if (langMatches.length > 0) {
        if (!langMatches.some((v) => v.id === selectedVoiceId)) {
          setSelectedVoiceId(langMatches[0].id);
        }
        return;
      } else {
        setSelectedLanguage('auto');
      }
    }
    if (matching.length > 0 && !matching.some((v) => v.id === selectedVoiceId)) {
      setSelectedVoiceId(matching[0].id);
    }
  };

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
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const handleGenerate = async (payload) => {
    stopPolling();
    setWorkspaceError(null);
    try {
      const job = await startTtsGeneration(payload);
      setActiveJob(job);

      pollTimerRef.current = setInterval(async () => {
        try {
          const updated = await fetchTtsJob(job.job_id);
          setActiveJob(updated);

          if (updated.status === 'completed') {
            stopPolling();
            if (updated.generation) {
              setCurrentTrack(updated.generation);
            }
            loadAllData();
            loadHistory(historySearch);
          } else if (updated.status === 'error') {
            stopPolling();
            setWorkspaceError(updated.error || 'Speech generation failed.');
          } else if (updated.status === 'cancelled') {
            stopPolling();
          }
        } catch (err) {
          stopPolling();
          if (err?.status === 401) {
            authRef.current = false;
            setUser(null);
            return;
          }
          setWorkspaceError(err.message || 'Lost connection while tracking generation.');
        }
      }, 400);
    } catch (err) {
      setWorkspaceError(err.message || 'Failed to start speech generation.');
    }
  };

  const handleStopGeneration = async () => {
    if (!activeJob?.job_id) return;
    try {
      const updated = await cancelTtsJob(activeJob.job_id);
      setActiveJob(updated);
      stopPolling();
    } catch {
      stopPolling();
    }
  };

  const handleSelectVoiceFromLibrary = (voice) => {
    setSelectedEngine(voice.engine);
    setSelectedVoiceId(voice.id);
    setSelectedLanguage(voice.language_code);
    setActiveTab('workspace');
  };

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
    await loadAllData();
  };

  const handleDownloadModel = async (engine, voiceId) => {
    const status = await downloadModel(engine, voiceId);
    setModelsStatus(status);
    await loadAllData();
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

  const engineSummary = modelsStatus?.kokoro?.installed
    ? `Kokoro-82M (${voices.filter((v) => v.engine === 'kokoro').length} voices)`
    : modelsStatus?.piper?.installed
      ? `Piper TTS (${voices.filter((v) => v.engine === 'piper').length} voices)`
      : 'No model downloaded';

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
              theme={theme}
              onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              user={user}
              voices={voices}
              historyItems={historyItems}
              activeJob={activeJob}
            />
          )}

          {activeTab === 'workspace' && (
            <WorkspaceView
              text={text}
              onChangeText={setText}
              voices={voices}
              capabilities={capabilities}
              selectedEngine={selectedEngine}
              onChangeEngine={handleEngineChange}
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
              ollamaStatus={ollamaStatus}
              activeJob={activeJob}
              onGenerate={handleGenerate}
              onStopGeneration={handleStopGeneration}
              currentTrack={currentTrack}
              workspaceError={workspaceError}
              onClearError={() => setWorkspaceError(null)}
            />
          )}

          {activeTab === 'voice-cloning' && (
            <VoiceCloningView />
          )}

          {activeTab === 'singing-studio' && (
            <SingingStudioView />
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
              modelsStatus={modelsStatus}
              ollamaStatus={ollamaStatus}
              theme={theme}
              onToggleTheme={handleToggleTheme}
              onSaveSettings={handleSaveSettings}
              onDownloadModel={handleDownloadModel}
              onRefreshStatus={loadAllData}
            />
          )}

          {activeTab === 'account' && (
            <AccountView user={user} onLogout={handleLogout} />
          )}
        </main>
      </div>
    </div>
  );
}
