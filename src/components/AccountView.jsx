import React from 'react';
import { LogOut, Mail, Shield, UserRound } from 'lucide-react';

export default function AccountView({ user, onLogout }) {
  return (
    <div className="space-y-6 vx-animate-appear">
      {/* Header */}
      <div>
        <div className="vx-section-label mb-1">System</div>
        <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--color-text-primary)' }}>
          Your <span className="vx-gradient-text">Account</span>
        </h1>
      </div>

      {/* Profile card */}
      <div className="vx-card p-6">
        <div className="flex items-center gap-5">
          <div
            className="flex h-16 w-16 items-center justify-center rounded-2xl text-xl font-bold"
            style={{
              background: 'linear-gradient(135deg, var(--color-laser-mint) 0%, var(--color-electric-amber) 100%)',
              color: '#071719',
              boxShadow: '0 0 16px var(--color-accent-glow)',
            }}
          >
            {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
          </div>
          <div>
            <div className="font-display text-xl font-bold" style={{ color: 'var(--color-text-primary)' }}>
              {user?.name || 'VOXIRA User'}
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-sm" style={{ color: 'var(--color-text-muted)' }}>
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              {user?.email || 'No email on record'}
            </div>
          </div>
        </div>
      </div>

      {/* Auth info */}
      <div className="vx-card p-6">
        <h2 className="font-display text-sm font-semibold mb-4" style={{ color: 'var(--color-text-primary)' }}>
          Authentication
        </h2>
        <div className="flex items-center gap-3 rounded-xl p-4" style={{ background: 'var(--color-surface-2)' }}>
          <div
            className="flex h-9 w-9 items-center justify-center rounded-lg"
            style={{ background: 'var(--color-accent-glow)', color: 'var(--color-laser-mint)' }}
          >
            <Shield className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <div className="text-sm font-medium" style={{ color: 'var(--color-text-primary)' }}>
              Signed in via Clerk
            </div>
            <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              Industry-standard secure authentication
            </div>
          </div>
        </div>
      </div>

      {/* Sign out */}
      <div className="vx-card p-6">
        <h2 className="font-display text-sm font-semibold mb-3" style={{ color: 'var(--color-text-primary)' }}>
          Session
        </h2>
        <button
          type="button"
          onClick={onLogout}
          className="vx-btn-danger"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign out of VOXIRA
        </button>
      </div>
    </div>
  );
}
