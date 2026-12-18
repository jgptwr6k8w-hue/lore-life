// Native (iPhone app) helpers. Everything here also runs safely in a normal
// browser: each feature checks whether it is inside the Capacitor app first.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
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
        let schedule;
        if (it.date) {
          // A dated appointment: one reminder at that day and time.
          const [y, m, d] = it.date.split('-').map(Number);
          const at = new Date(y, m - 1, d, hour, minute);
          if (at <= new Date()) return null;
          schedule = { at, allowWhileIdle: true };
        } else {
          // Older appointments without a date repeat every day.
          schedule = { on: { hour, minute }, allowWhileIdle: true };
        }
        return {
          id: notificationId(`sched_${it.id}`),
          title,
          body: it.subject,
          schedule,
          extra: { group: REMINDER_GROUP, itemId: it.id },
        };
      })
      .filter(Boolean);
    if (notifications.length) await LocalNotifications.schedule({ notifications });
    return { scheduled: notifications.length };
  } catch (err) {
    console.error('[lore] reminders failed', err);
    return { scheduled: 0, reason: 'error' };
  }
}

// Goal reminders: a daily nudge at the time the user picked to work on each goal,
// until the goal is done or its deadline has passed.
const GOAL_GROUP = 'lore-goals';

export async function syncGoalReminders(goals, { title = 'Lore', bodyFor = (g) => g.title, askPermission = true } = {}) {
  if (!isNative) return { scheduled: 0, reason: 'web' };
  try {
    const active = goals.filter(g => {
      if (!g.workTime || !/^\d{1,2}:\d{2}$/.test(g.workTime) || !g.title) return false;
      if ((g.progress || 0) >= 100) return false;
      if (g.deadline) {
        const [y, m, d] = g.deadline.split('-').map(Number);
        if (new Date(y, m - 1, d, 23, 59) < new Date()) return false;
      }
      return true;
    });
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      if (!askPermission || !active.length) return { scheduled: 0, reason: 'no-permission' };
      perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') return { scheduled: 0, reason: 'denied' };
    }
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter(n => n.extra && n.extra.group === GOAL_GROUP);
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map(n => ({ id: n.id })) });
    const notifications = active.slice(0, 20).map(g => {
      const [hour, minute] = g.workTime.split(':').map(Number);
      return {
        id: notificationId(`goal_${g.id}`),
        title,
        body: bodyFor(g),
        schedule: { on: { hour, minute }, allowWhileIdle: true },
        extra: { group: GOAL_GROUP, goalId: g.id },
      };
    });
    if (notifications.length) await LocalNotifications.schedule({ notifications });
    return { scheduled: notifications.length };
  } catch (err) {
    console.error('[lore] goal reminders failed', err);
    return { scheduled: 0, reason: 'error' };
  }
}

// Home-screen widget: hand the goals to the iPhone widget (see ios/App/LoreWidget).
const LoreWidget = registerPlugin('LoreWidget');

export async function saveWidgetGoals(goals, lang = 'ar') {
  if (!isNative || platform !== 'ios') return;
  try {
    const data = {
      lang,
      goals: goals.map(g => ({
        id: String(g.id),
        title: String(g.title || ''),
        deadline: g.deadline || null,
        progress: Number(g.progress) || 0,
        workTime: g.workTime || null,
      })),
    };
    await LoreWidget.setGoals({ json: JSON.stringify(data) });
  } catch (err) {
    console.error('[lore] widget update failed', err);
  }
}

export async function clearScheduleReminders() {
  if (!isNative) return;
  try {
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter(n => n.extra && (n.extra.group === REMINDER_GROUP || n.extra.group === GOAL_GROUP));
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

// ---------------------------------------------------------------------------
// Push notifications for new private messages (iPhone app).
// The phone's push token is saved in Firestore; /api/notify sends the alert.
// ---------------------------------------------------------------------------
let pushListenersAdded = false;

export async function registerForPush({ onToken, onOpen }) {
  if (!isNative || platform !== 'ios') return;
  try {
    if (!pushListenersAdded) {
      pushListenersAdded = true;
      await PushNotifications.addListener('registration', (token) => onToken && onToken(token.value));
      await PushNotifications.addListener('registrationError', (err) => console.error('[lore] push registration', err));
      await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
        onOpen && onOpen(action.notification?.data || {});
      });
    }
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
      perm = await PushNotifications.requestPermissions();
    }
    if (perm.receive !== 'granted') return;
    await PushNotifications.register();
  } catch (err) {
    console.error('[lore] push setup failed', err);
  }
}
