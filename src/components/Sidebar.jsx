import React from 'react';
import {
  AudioLines,
  Clock,
  Compass,
  FileQuestion,
  Headphones,
  HelpCircle,
  History,
  LayoutDashboard,
  Library,
  LogOut,
  Mic,
  Mic2,
  Moon,
  Music,
  Music2,
  MessagesSquare,
  Palette,
  PhoneCall,
  Settings,
  Subtitles,
  Sun,
  UserRound,
  X,
  Zap,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard',       label: 'Dashboard',       icon: LayoutDashboard },
  { id: 'workspace',       label: 'Text to Speech',  icon: AudioLines },
  { id: 'dialogue',        label: 'Dialogue Studio', icon: MessagesSquare },
  { id: 'singing',         label: 'Singing Studio',  icon: Music2 },
  { id: 'transcribe',      label: 'Speech to Text',  icon: Subtitles },
  { id: 'voice-chat',      label: 'Live Voice Chat', icon: PhoneCall },
  { id: 'voice-cloning',   label: 'Voice Cloning',   icon: Mic2 },
  { id: 'voice-design',    label: 'Voice Design',    icon: Palette },
  { id: 'voices',          label: 'Voice Library',   icon: Library },
  { id: 'history',         label: 'Audio Library',   icon: Headphones },
  { id: 'settings',        label: 'Settings',        icon: Settings },
  { id: 'help',            label: 'Help & Support',  icon: HelpCircle },
];

export default function Sidebar({
  activeTab,
  onSelectTab,
  theme,
  onToggleTheme,
  engineSummary,
  mobileOpen,
  onCloseMobile,
  user,
  onLogout,
}) {
  const handleNavClick = (id) => {
    onSelectTab(id);
    if (mobileOpen) onCloseMobile();
  };

  const navContent = (
    <div
      className="flex min-h-full flex-col justify-between gap-4 p-4"
      style={{
        background: 'var(--sidebar-bg)',
        borderRight: '1px solid var(--sidebar-border)',
      }}
    >
      {/* Brand Header */}
      <div>
        <div className="flex items-center justify-between px-2 pt-2 pb-4">
          <div className="flex items-center gap-3">
            <div
              className="relative flex h-10 w-10 items-center justify-center rounded-xl"
              style={{
                background: 'linear-gradient(135deg, var(--color-laser-mint) 0%, #103638 100%)',
                boxShadow: '0 0 20px var(--color-accent-glow)',
              }}
            >
              <AudioLines className="h-5 w-5 text-black dark:text-[#071719]" aria-hidden="true" />
              {/* Cyan indicator ring */}
              <span
                className="absolute -top-1 -right-1 h-3 w-3 rounded-full border-2"
                style={{
                  background: 'var(--color-acid-lime)',
                  borderColor: 'var(--sidebar-bg)',
                  boxShadow: '0 0 8px var(--color-acid-lime)',
                }}
              />
            </div>
            <div>
              <div
                className="font-display text-lg font-bold tracking-tight leading-none"
                style={{ color: 'var(--color-text-primary)' }}
              >
                VOXIRA
              </div>
              <div
                className="mt-1 text-[10px] tracking-wide"
                style={{ color: 'var(--color-text-muted)' }}
              >
                Give Your Words a Voice.
              </div>
            </div>
          </div>

          {mobileOpen && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="vx-btn-ghost p-1 lg:hidden"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Navigation Items */}
        <nav aria-label="Main Navigation" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isSelected = activeTab === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                aria-current={isSelected ? 'page' : undefined}
                className="relative flex w-full items-center gap-3.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-all duration-200"
                style={
                  isSelected
                    ? theme === 'dark'
                      ? {
                          background: 'linear-gradient(135deg, rgba(0, 229, 195, 0.20) 0%, rgba(16, 54, 56, 0.6) 100%)',
                          color: '#00E5C3',
                          border: '1px solid rgba(0, 229, 195, 0.5)',
                          boxShadow: '0 0 16px rgba(0, 229, 195, 0.25)',
                        }
                      : {
                          background: 'linear-gradient(135deg, #00E5C3 0%, #00BFA2 100%)',
                          color: '#071719',
                          border: '1px solid rgba(0, 229, 195, 0.4)',
                          boxShadow: '0 4px 14px rgba(0, 229, 195, 0.35)',
                        }
                    : {
                        color: 'var(--color-text-secondary)',
                        border: '1px solid transparent',
                      }
                }
                onMouseEnter={(e) => {
                  if (!isSelected) {
                    e.currentTarget.style.background = 'var(--color-surface-2)';
                    e.currentTarget.style.color = 'var(--color-text-primary)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) {
                    e.currentTarget.style.background = 'transparent';
                    e.currentTarget.style.color = 'var(--color-text-secondary)';
                  }
                }}
              >
                {isSelected && (
                  <span
                    className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full"
                    style={{
                      background: 'var(--color-laser-mint)',
                      boxShadow: '0 0 10px var(--color-laser-mint)',
                    }}
                  />
                )}
                <Icon
                  className="h-4 w-4 shrink-0"
                  style={{ color: isSelected ? 'var(--color-laser-mint)' : 'inherit' }}
                  aria-hidden="true"
                />
                <span className="flex-1 text-left">{item.label}</span>
                {item.badge && (
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                    style={{
                      background: 'var(--color-amber-glow)',
                      color: 'var(--color-electric-amber)',
                      border: '1px solid rgba(255, 138, 61, 0.3)',
                    }}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer Profile & Theme Switcher */}
      <div className="space-y-3 pt-4" style={{ borderTop: '1px solid var(--sidebar-border)' }}>
        {/* User Card */}
        <div
          className="flex items-center gap-3 rounded-2xl p-2.5"
          style={{
            background: 'var(--color-surface-2)',
            border: '1px solid var(--color-border)',
          }}
        >
          <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-[var(--color-border)]">
            <img
              src="/src/assets/images/voxira-3d-avatar.jpg"
              alt="VOXIRA 3D Avatar"
              className="h-full w-full object-cover"
              onError={(e) => {
                // Fallback to stylized initials if image fails
                e.currentTarget.style.display = 'none';
                if (e.currentTarget.nextSibling) {
                  e.currentTarget.nextSibling.style.display = 'flex';
                }
              }}
            />
            <div
              className="hidden h-full w-full items-center justify-center font-bold text-xs"
              style={{
                background: 'linear-gradient(135deg, var(--color-laser-mint) 0%, var(--color-electric-amber) 100%)',
                color: '#071719',
              }}
            >
              {user?.name ? user.name.charAt(0).toUpperCase() : 'C'}
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <div
              className="truncate text-xs font-semibold leading-tight"
              style={{ color: 'var(--color-text-primary)' }}
            >
              {user?.name || 'Creator'}
            </div>
            <div
              className="truncate text-[10px] font-medium"
              style={{ color: 'var(--color-text-muted)' }}
            >
              Pro Explorer
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            className="vx-btn-ghost p-1.5"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Theme Toggle Pill */}
        <button
          type="button"
          onClick={onToggleTheme}
          className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition-all duration-200"
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            color: 'var(--color-text-secondary)',
          }}
        >
          <div className="flex items-center gap-2">
            {theme === 'dark' ? (
              <Sun className="h-3.5 w-3.5 text-[#FF8A3D]" aria-hidden="true" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-[#00E5C3]" aria-hidden="true" />
            )}
            <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
          </div>
          <span
            className="rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wider font-bold"
            style={{
              background: 'var(--color-surface-2)',
              color: 'var(--color-laser-mint)',
            }}
          >
            Switch
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className="hidden w-64 shrink-0 lg:block sticky top-0 h-screen overflow-y-auto z-30"
        style={{ scrollbarWidth: 'none' }}
      >
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0"
            style={{ background: 'rgba(7, 23, 25, 0.8)', backdropFilter: 'blur(6px)' }}
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-64 overflow-y-auto" style={{ minHeight: '100vh' }}>
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
