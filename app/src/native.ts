/** Android shell: background GPS while navigating, and a real Arabic voice (WebView has none). */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';
import { setProvider } from './geo';
import { setSpeaker } from './say';
export const native = Capacitor.isNativePlatform();
export function initNative() {
  if (!native) return; const BG = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');
  setProvider((cb, err, mode) => {
    let id = '', off = false;
    BG.addWatcher({ requestPermissions: true, stale: false, distanceFilter: mode === 'share' ? 15 : 0, ...(mode === 'nav' ? { backgroundTitle: 'دربك: الملاحة قيد التشغيل', backgroundMessage: 'تستمر الملاحة حتى مع إقفال الشاشة' } : mode === 'share' ? { backgroundTitle: 'دربك: تشارك موقعك', backgroundMessage: 'يراه من اخترتهم فقط. أوقفه من «العائلة والأصدقاء»' } : {}) }, (p, e) => { if (e) return err(e.code === 'NOT_AUTHORIZED'); if (p && !off) cb({ x: p.longitude, y: p.latitude, acc: p.accuracy, h: p.bearing, v: p.speed }); }).then(i => { id = i; if (off) BG.removeWatcher({ id }); }).catch(() => err(false));
    return () => { off = true; if (id) BG.removeWatcher({ id }); };
  });
  setSpeaker(t => { TextToSpeech.stop().catch(() => {}).then(() => TextToSpeech.speak({ text: t, lang: 'ar', rate: 1, category: 'playback' })).catch(() => {}); });
}
