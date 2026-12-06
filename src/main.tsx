import { createRoot } from 'react-dom/client';
import { ClerkProvider } from '@clerk/react';
import App from './App.jsx';
import './index.css';

const PUBLISHABLE_KEY =
  (window as any).__VOXIRA_CLERK_KEY__ || import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

const rootEl = document.getElementById('root')!;

if (!PUBLISHABLE_KEY) {
  createRoot(rootEl).render(
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#071719',
        color: '#E6F4F1',
        fontFamily: 'system-ui, sans-serif',
        padding: '24px',
      }}
    >
      <div
        style={{
          maxWidth: '480px',
          background: '#0D2629',
          border: '1px solid #1C5458',
          borderRadius: '16px',
          padding: '28px',
        }}
      >
        <h1 style={{ margin: '0 0 8px', fontSize: '20px', color: '#00E5C3' }}>
          VOXIRA Configuration Required
        </h1>
        <p style={{ margin: '0 0 12px', fontSize: '14px', lineHeight: 1.6, color: '#B0CECA' }}>
          Missing <code style={{ color: '#C5F36A' }}>VITE_CLERK_PUBLISHABLE_KEY</code>.
          Add your Clerk Publishable Key in your Vercel project's Environment Variables (or
          local <code>.env</code>), then redeploy.
        </p>
      </div>
    </div>
  );
} else {
  createRoot(rootEl).render(
    <ClerkProvider
      publishableKey={PUBLISHABLE_KEY}
      signInFallbackRedirectUrl="/"
      signUpFallbackRedirectUrl="/"
    >
      <App />
    </ClerkProvider>
  );
}
