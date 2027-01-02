/** Android shell: background GPS while navigating, and a real Arabic voice (WebView has none). */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';
import { setProvider } from './geo';
import { setSpeaker } from './say';
import { SITE } from './data';
export const native = Capacitor.isNativePlatform();
interface Shell {
  /** unit: a screen built into a car. arabic: null = not known yet */
  info(): Promise<{ unit: boolean; arabic: boolean | null; /** may use the microphone */ mic?: boolean; calls?: boolean }>; duck(o: { on: boolean }): Promise<void>; /** state: '' none, 'ring' somebody calls while we are out of sight, 'live' talking */ call?(o: { state: '' | 'ring' | 'live'; name?: string }): Promise<void>; up(): Promise<void>; say(o: { text: string }): Promise<void>; hush(): Promise<void>; voices(): Promise<void>; hear(): Promise<{ text: string }>;
  awake(o: { on: boolean }): Promise<void>; tick(o: object): Promise<void>; allow(): Promise<void>; trip(o: { on: boolean; title?: string; text?: string; icon?: string; short?: string; at?: number }): Promise<void>; addListener(e: 'act', f: (o: { a: string }) => void): Promise<unknown>;
}
/** what newer APKs can do beyond a web page; older ones get the same pages without it */
export const phone = native && Capacitor.isPluginAvailable('Phone') ? registerPlugin<Shell>('Phone') : null;
/** the phone's own page for this app's permissions */
export const openSettings = () => registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation').openSettings().catch(() => {});
export function initNative() {
  if (!native) return; const BG = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');
  setProvider((cb, err, mode) => {
    let id = '', off = false;
    BG.addWatcher({ requestPermissions: true, stale: false, distanceFilter: mode === 'share' ? 15 : 0, ...(mode === 'nav' ? { backgroundTitle: 'دربك: الملاحة قيد التشغيل', backgroundMessage: 'تستمر الملاحة حتى مع إقفال الشاشة' } : mode === 'share' ? { backgroundTitle: 'دربك: تشارك موقعك', backgroundMessage: 'يراه من اخترتهم فقط. أوقفه من «العائلة والأصدقاء»' } : {}) }, (p, e) => { if (e) return err(e.code === 'NOT_AUTHORIZED'); if (p && !off) cb({ x: p.longitude, y: p.latitude, acc: p.accuracy, h: p.bearing, v: p.speed, t: p.time }); }).then(i => { id = i; if (off) BG.removeWatcher({ id }); }).catch(() => err(false));
    return () => { off = true; if (id) BG.removeWatcher({ id }); };
  });
  if (phone) setSpeaker(t => { phone.say({ text: t }).catch(() => {}); }); else setSpeaker(t => { TextToSpeech.stop().catch(() => {}).then(() => TextToSpeech.speak({ text: t, lang: 'ar', rate: 1, category: 'playback' })).catch(() => {}); });
}
interface App { v: string; t: number; level: number; files: [string, string, number][] }
interface Up { info(): Promise<{ level: number; bad: string }>; ok(): Promise<void>; fetch(o: { base: string; v: string; files: App['files']; app: string }): Promise<void>; /** level 2 and up: the shell reads the list itself and installs it only with our seal */ sync(o: { base: string }): Promise<{ state: 'same' | 'shell' | 'ready'; v: string }>; apply(): Promise<void> }
/** The Android app follows the website by itself. free(): nothing would be interrupted right now. */
export function follow(free: () => boolean, tell: (m: string, act: string, f: () => void) => void) {
  if (!native) return; const U = registerPlugin<Up>('Update'), born = Date.now(); let ready = '', busy = false, told = false, tries = 0, again = 0;
  const look = async () => {
    if (busy || ready || !navigator.onLine) return; busy = true; clearTimeout(again);
    try {
      const shell = await U.info(); if (shell.level >= 2) { const r = await U.sync({ base: SITE }); if (r.state === 'same') return; if (r.state === 'shell') { if (!told) { told = true; tell('تتوفر نسخة جديدة من التطبيق', 'تنزيلها', () => window.open(SITE, '_system')); } return; } ready = r.v; if (free() && (document.hidden || Date.now() - born < 25000)) await U.apply(); else if (!told) { told = true; tell('تتوفر نسخة أحدث', 'فتحها', () => U.apply()); } return; }
      const [mine, site, me]: [App, App, { level: number; bad: string }] = await Promise.all([fetch('app.json').then(r => r.json()), fetch(`${SITE}app.json?t=${Date.now()}`, { cache: 'no-store' }).then(r => r.json()), U.info()]);
      if (site.v === mine.v || site.t <= mine.t || site.v === me.bad) return;
      if (site.level > me.level) { if (!told) { told = true; tell('تتوفر نسخة جديدة من التطبيق', 'تنزيلها', () => window.open(SITE, '_system')); } return; }
      await U.fetch({ base: SITE, v: site.v, files: site.files, app: JSON.stringify(site) }); ready = site.v;
      if (free() && (document.hidden || Date.now() - born < 25000)) await U.apply(); else if (!told) { told = true; tell('تتوفر نسخة أحدث', 'فتحها', () => U.apply()); }
    } catch (e: any) { // offline, or the site is being published right now and its parts do not match yet: soon again, then less often
      (window as any).__update = String(e?.message ?? e); clearTimeout(again); if (navigator.onLine && tries < 8) again = window.setTimeout(look, [15, 30, 60, 120, 180, 240, 300, 600][tries++] * 1000);
    } finally { busy = false; }
  };
  U.ok().catch(() => {}); setTimeout(look, 2500); setInterval(look, 1800000);
  // leaving the app is the quietest moment to switch; coming back is the moment to look
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (ready && free()) U.apply().catch(() => {}); } else look(); });
}
/** only APKs that can open map links have this */
export const canLinks = native && Capacitor.isPluginAvailable('Incoming'), openLinks = () => registerPlugin<{ links(): Promise<void> }>('Incoming').links();
/** places other apps open with us, now and while we are running */
export function handed(f: (text: string) => void) {
  if (!native) return; const I = registerPlugin<{ take(): Promise<{ text: string }>; addListener(e: 'place', f: () => void): Promise<unknown> }>('Incoming'), take = () => I.take().then(r => { if (r.text) f(r.text); }).catch(() => { /* an older APK */ }); I.addListener('place', take).catch(() => {}); take();
}
