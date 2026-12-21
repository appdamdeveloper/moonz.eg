# Moonz Android — Handoff

## الطلب (ثابت)
- نسخة أندرويد Native كاملة من الـ web app: Kotlin + Jetpack Compose. ممنوع WebView.
- نفس التصميم والتفاصيل والحركات، بدون أي تغيير.
- Push notifications زي الويب بالظبط.
- APK و AAB يتبنوا على GitHub Actions.
- شغل بخطوات صغيرة، وبعد كل خطوة تتسلم الملفات. صاحب المشروع بيرفع من الموبايل.

## قرارات
- package: `eg.moonz.app` | minSdk 24 | targetSdk 36 | المشروع في `android/`
- التسليم: `moonz-android.zip` (فيه فولدر `android/` كامل) يترفع في جذر الـ repo، والـ workflow يفكه ويمسح الـ zip ويبني.
- ملف الـ workflow `.github/workflows/android.yml` برا الـ zip.
- المرجع الوحيد للتصميم والسلوك: `web/index.html` و `web/sw.js`. السيرفر `apps-script/Code.gs` مش محتاج تعديل.

## Push
- السيرفر بيبعت data-only بأولوية HIGH: `title, body, url, tag, type, orderId`.
- التسجيل: action `savePushToken {token, fcm, platform:"android"}`، والخروج: `removePushToken`.
- لو التطبيق مفتوح قدام المستخدم: toast + تحديث. لو لأ: إشعار، ونفس `tag` يستبدل القديم، والضغط يفتح `url`.
- Firebase project `moonz-b57be`: محتاج تسجيل تطبيق أندرويد وملف `google-services.json`.

## الخطوات
- [x] 1. هيكل المشروع + CI + ألوان + CONFIG (لسه متبناش، أول build على GitHub)
- [ ] 2. توقيع ثابت (keystore) + الخطوط + الأيقونة + SVG icons + نصوص ar/en
- [ ] 3. المكونات المشتركة + header + drawer + bottom nav + splash + theme intro
- [ ] 4. API + session + login / register / forgot
- [ ] 5. Push notifications (FCM)
- [ ] 6. Home: search, ads ticker, slider, categories + كاش الصور
- [ ] 7. Products grid + product page + favourites
- [ ] 8. Cart + checkout + map (OSM) + location
- [ ] 9. Chat: list + نصوص + صور (ImageTool crop/compress)
- [ ] 10. Voice notes
- [ ] 11. My account + notifications + inquiries + privacy
- [ ] 12. Admin: materials + categories
- [ ] 13. Admin: products
- [ ] 14. Admin: customers, settings, slider, ads, inquiries
- [ ] 15. Admin: accounts + orders
- [ ] 16. مراجعة شاشة بشاشة مع الويب + release

## محتاجينه من صاحب المشروع (خطوة 2)
- `web/icon-512.png`
- ملفات TTF لخطي Baloo Bhaijaan 2 و Fredoka (من fonts.google.com)

## للشات الجديد
ارفع: `moonz-android.zip` + `index.html` + `sw.js` + `Code.gs`، واكتب: «اقرأ HANDOFF.md ونفذ الخطوة التالية».
