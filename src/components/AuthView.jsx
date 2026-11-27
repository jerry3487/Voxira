import React from 'react';
import { AudioLines } from 'lucide-react';
import { SignIn } from '@clerk/react';

export default function AuthView() {
  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center px-4"
      style={{ background: 'var(--color-bg)' }}
    >
      {/* Background ambient glows */}
      <div
        className="pointer-events-none fixed inset-0 overflow-hidden"
        aria-hidden="true"
      >
        <div
          className="absolute -top-40 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full blur-3xl opacity-30"
          style={{ background: 'radial-gradient(circle, var(--color-accent) 0%, transparent 70%)' }}
        />
        <div
          className="absolute bottom-0 right-1/4 h-80 w-80 rounded-full blur-3xl opacity-20"
          style={{ background: 'radial-gradient(circle, var(--color-accent-2) 0%, transparent 70%)' }}
        />
      </div>

      {/* Logo */}
      <div className="relative mb-10 flex flex-col items-center gap-4">
        <div
          className="flex h-16 w-16 items-center justify-center rounded-2xl vx-float"
          style={{
            background: 'linear-gradient(135deg, var(--color-laser-mint) 0%, var(--color-electric-amber) 100%)',
            boxShadow: '0 0 25px var(--color-accent-glow)',
          }}
        >
          <AudioLines className="h-8 w-8 text-[#071719]" aria-hidden="true" />
        </div>
        <div className="text-center">
          <div
            className="font-display text-3xl font-bold tracking-tight"
            style={{ color: 'var(--color-text-primary)' }}
          >
            VOXIRA
          </div>
          <div
            className="mt-1 text-sm"
            style={{ color: 'var(--color-text-muted)' }}
          >
            Next-Generation AI Audio Command Center
          </div>
        </div>
      </div>

      {/* Clerk Sign-In */}
      <div className="relative z-10 w-full max-w-sm">
        <SignIn
          appearance={{
            variables: {
              colorPrimary: '#00E5C3',
              borderRadius: '14px',
            },
          }}
        />
      </div>

      <p
        className="relative z-10 mt-6 text-center text-xs"
        style={{ color: 'var(--color-text-muted)' }}
      >
        Powered by open-source AI · Zero cloud fees · Your data stays private
      </p>
    </div>
  );
}
