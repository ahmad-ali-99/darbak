# دربك

خرائط العراق والملاحة على الهاتف: تعمل دون اتصال بالإنترنت، مع بلاغات وحركة مرور لحظية.

| المجلد | المحتوى |
|---|---|
| `app/` | التطبيق (TypeScript + MapLibre)، يُفتح من رابط ويُثبَّت على آيفون وأندرويد |
| `engine/` | محرك حساب الطريق (Rust → WebAssembly)، يعمل على الهاتف نفسه |
| `data/` | بناء الخرائط من Overture. أمر واحد: `FETCH=1 data/build.sh <release> <out>` |
| `server/` | السيرفر اللحظي (Cloudflare Workers) |
| `android/` | غلاف الأندرويد: GPS بالخلفية، الصوت، وAndroid Auto |

## النشر
1. **الخرائط:** شغّل workflow `maps` مرة واحدة، وبعدها يتحدث شهريًا تلقائيًا ويشغّل `site`.
2. **السيرفر:** أضف الأسرار `CLOUDFLARE_API_TOKEN` و`CLOUDFLARE_ACCOUNT_ID`، شغّل `live-server`، وضع الرابط الناتج في المتغير `LIVE_URL`، ثم شغّل `site`.
3. **APK:** أضف `DARBAK_KEYSTORE_B64` و`DARBAK_KEY_PASS`. يظهر الملف في `darbak.apk` ضمن الموقع نفسه. احتفظ بنسخة من المفتاح: من دونه لا يمكن تحديث التطبيق المثبَّت.

## الاختبارات
`server`: `npx tsx --test logic.test.ts` و`node load.mjs URL 400` · `app/e2e`: سيناريوهات Playwright (تحتاج `vite preview` والسيرفر المحلي) · `engine/examples/closure.rs`

## المصادر
© OpenStreetMap contributors, Overture Maps Foundation. الارتفاعات: Terrain Tiles (AWS Open Data).
تُحسب حركة المرور من سرعات المستخدمين فقط، ولا تظهر إلا من أكثر من هاتف. ارتفاع معظم المباني تقديري.
