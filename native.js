// Native (iPhone app) helpers. Everything here also runs safely in a normal
// browser: each feature checks whether it is inside the Capacitor app first.
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { AppleSignIn, SignInScope } from '@capawesome/capacitor-apple-sign-in';

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform(); // 'ios' | 'android' | 'web'

// ---------------------------------------------------------------------------
// API base URL
// In the browser the app calls its own /api/gemini. Inside the iPhone app the
// page is served from the phone itself, so it has to call the live site.
// ---------------------------------------------------------------------------
const API_BASE = (import.meta.env.VITE_API_BASE_URL || (isNative ? 'https://lore-life-beta.vercel.app' : '')).replace(/\/$/, '');
export const apiUrl = (path) => `${API_BASE}${path}`;

// ---------------------------------------------------------------------------
// Haptic feedback: a light tap whenever a button is pressed.
// ---------------------------------------------------------------------------
let lastHaptic = 0;
export function hapticLight() {
  const now = Date.now();
  if (now - lastHaptic < 40) return;
  lastHaptic = now;
  if (isNative) {
    Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(8);
  }
}

const TAPPABLE = 'button, a[href], [role="button"], input[type="checkbox"], input[type="radio"], label, select, summary';
export function installHaptics() {
  document.addEventListener('pointerdown', (e) => {
    const el = e.target instanceof Element ? e.target.closest(TAPPABLE) : null;
    if (el && !el.disabled) hapticLight();
  }, { passive: true, capture: true });
}

// ---------------------------------------------------------------------------
// Local notifications: a daily reminder at the time of each schedule item.
// ---------------------------------------------------------------------------
// Firestore ids are strings; notification ids must be 32-bit integers.
function notificationId(key) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (Math.imul(31, h) + key.charCodeAt(i)) | 0;
  return Math.abs(h) % 2000000000 + 1;
}

const REMINDER_GROUP = 'lore-schedule';

export async function syncScheduleReminders(items, { title = 'Lore', askPermission = true } = {}) {
  if (!isNative) return { scheduled: 0, reason: 'web' };
  try {
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      if (!askPermission || !items.length) return { scheduled: 0, reason: 'no-permission' };
      perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') return { scheduled: 0, reason: 'denied' };
    }

    // Clear the reminders this app set before, then set them again from the list.
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter(n => n.extra && n.extra.group === REMINDER_GROUP);
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map(n => ({ id: n.id })) });

    const notifications = items
      .filter(it => typeof it.time === 'string' && /^\d{1,2}:\d{2}$/.test(it.time) && it.subject)
      .slice(0, 60) // iOS keeps at most 64 pending reminders per app
      .map(it => {
        const [hour, minute] = it.time.split(':').map(Number);
        return {
          id: notificationId(`sched_${it.id}`),
          title,
          body: it.subject,
          schedule: { on: { hour, minute }, allowWhileIdle: true },
          extra: { group: REMINDER_GROUP, itemId: it.id },
        };
      });
    if (notifications.length) await LocalNotifications.schedule({ notifications });
    return { scheduled: notifications.length };
  } catch (err) {
    console.error('[lore] reminders failed', err);
    return { scheduled: 0, reason: 'error' };
  }
}

export async function clearScheduleReminders() {
  if (!isNative) return;
  try {
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter(n => n.extra && n.extra.group === REMINDER_GROUP);
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map(n => ({ id: n.id })) });
  } catch (err) {
    console.error(err);
  }
}

// ---------------------------------------------------------------------------
// Sign in with Apple (native sheet on iPhone). Returns what Firebase needs.
// ---------------------------------------------------------------------------
function randomNonce(length = 32) {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVXYZabcdefghijklmnopqrstuvwxyz-._';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, b => chars[b % chars.length]).join('');
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export async function nativeAppleSignIn() {
  const rawNonce = randomNonce();
  const result = await AppleSignIn.signIn({
    scopes: [SignInScope.Email, SignInScope.FullName],
    nonce: await sha256Hex(rawNonce),
  });
  const fullName = [result.givenName, result.familyName].filter(Boolean).join(' ');
  return { idToken: result.idToken, rawNonce, fullName };
}
