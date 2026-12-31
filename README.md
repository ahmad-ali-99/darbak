# دربك

خرائط العراق وملاحة على الموبايل: تشتغل بدون إنترنت، ببلاغات وزحمة لحظية.

| المجلد | شنو بيه |
|---|---|
| `app/` | التطبيق (TypeScript + MapLibre)، ينفتح من رابط ويتثبت على الآيفون والأندرويد |
| `engine/` | محرك حساب الطريق (Rust → WebAssembly)، يشتغل على الموبايل نفسه |
| `data/` | بناء الخرائط من Overture. أمر واحد: `FETCH=1 data/build.sh <release> <out>` |
| `server/` | السيرفر اللحظي (Cloudflare Workers) |
| `android/` | غلاف الأندرويد: GPS بالخلفية، الصوت، وAndroid Auto |

## النشر
1. **الخرائط:** شغّل workflow `maps` مرة وحدة. بعدها يتحدث شهرياً وحده، ويشغّل `site`.
2. **السيرفر:** أضف الأسرار `CLOUDFLARE_API_TOKEN` و`CLOUDFLARE_ACCOUNT_ID`، شغّل `live-server`، وحط الرابط الناتج بمتغير `LIVE_URL`، وبعدها شغّل `site`.
3. **APK:** أضف `DARBAK_KEYSTORE_B64` و`DARBAK_KEY_PASS`. الملف يطلع على `darbak.apk` بنفس الموقع. احتفظ بنسخة من المفتاح: بدونه ما يتحدث التطبيق المثبت.

## الاختبارات
`server`: `npx tsx --test logic.test.ts` و`node load.mjs URL 400` · `app/e2e`: سيناريوهات Playwright (تحتاج `vite preview` والسيرفر المحلي) · `engine/examples/closure.rs`

## المصادر
© OpenStreetMap contributors, Overture Maps Foundation. الارتفاعات: Terrain Tiles (AWS Open Data).
الزحمة محسوبة من سرعة المستخدمين فقط، ولا تظهر إلا من أكثر من موبايل. ارتفاع أغلب البنايات تقديري.
