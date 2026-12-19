import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { isNative, installHaptics } from './native.js';

// App feel: light haptic tap on every button press.
installHaptics();
if (isNative) document.documentElement.classList.add('lore-native');
if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
  document.documentElement.classList.add('lore-standalone');
}

// Website only: a service worker keeps the app's files on the phone so Lore
// opens with no internet (the iPhone app already carries its files inside).
if (!isNative && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.error('[lore] sw', err));
  });
}

// Netlify's free plan injects this script, which shows a "Powered by Netlify" badge.
// index.css leaves room for it under the mobile nav bar.
if (!isNative && document.querySelector('script[src*="/.netlify/scripts/hud"][data-nf-variant="public"]')) {
  document.documentElement.classList.add('has-netlify-badge');
}

const root = createRoot(document.getElementById('root'));

const requiredEnv = {
  VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY,
  VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID,
};
const missing = Object.keys(requiredEnv).filter((k) => !requiredEnv[k]);

if (missing.length) {
  // Firebase throws on startup without a config, so show setup help instead of a blank page.
  root.render(
    <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-100 p-6">
      <div className="max-w-lg space-y-3">
        <h1 className="text-xl font-bold">Lore isn't configured yet</h1>
        <p className="text-slate-300">These environment variables are missing:</p>
        <ul className="font-mono text-sm text-rose-300 list-disc pl-5">
          {missing.map((k) => <li key={k}>{k}</li>)}
        </ul>
        <p className="text-slate-300 text-sm">
          Locally: copy <code>.env.example</code> to <code>.env</code> and fill it in, then restart <code>npm run dev</code>.
          On Netlify: add them under Site configuration → Environment variables and redeploy.
        </p>
      </div>
    </div>
  );
} else {
  import('./errorLog.js').then((m) => m.installErrorLogging()).catch(() => {});
  // Motion (motion.dev) for small animations: only its light DOM features are loaded,
  // and phones set to "Reduce Motion" get no movement.
  Promise.all([import('./App.jsx'), import('motion/react')]).then(([{ default: App }, { LazyMotion, MotionConfig, domAnimation }]) => {
    root.render(
      <React.StrictMode>
        <LazyMotion features={domAnimation} strict>
          <MotionConfig reducedMotion="user">
            <App />
          </MotionConfig>
        </LazyMotion>
      </React.StrictMode>
    );
  });
}
