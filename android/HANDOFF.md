# Moonz Android — Handoff

## القرار الحالي
صاحب المشروع غيّر رأيه من Native إلى **WebView** (زي تطبيقه alyaa-clinic-app). الخطة القديمة (16 خطوة) اتلغت.

- applicationId `com.appdam.moonz` (كود Kotlin في `eg.moonz.app`) | minSdk 24 | targetSdk 36 | المشروع في `android/`
- بيفتح `https://appdamdeveloper.github.io/moonz.eg/`
- Kotlin: `MainActivity.kt` (WebView, back, رفع صور + كاميرا, ميكروفون, لوكيشن, bridge `window.MoonzApp`) و `PushService.kt` (FCM data-only).
- `web/index.html`: موديول Push بيستخدم الـ bridge جوه التطبيق بس، وبانر التثبيت مخفي. التصميم متغيرش. `sw.js` بقى v20.
- CI: `.github/workflows/android.yml` يفك `moonz-android.zip`، وينسخ `google-services.json` من جذر الـ repo.
- التوقيع: secrets `KEYSTORE_BASE64` و `KEYSTORE_PASSWORD` (alias `upload`). الملف نفسه مع صاحب المشروع.

## الحالة
- [x] الكود كله مكتوب. JS اتفحص syntax. الأندرويد لسه متبناش ولا اتجرب.
- [ ] أول build على GitHub + إضافة google-services.json
- [ ] تجربة على الموبايل: دخول، إشعارات (مفتوح/مقفول/الضغط)، صور وكاميرا، صوت، لوكيشن، واتساب، زرار الرجوع، الثيم
- [ ] رفع الـ AAB على Google Play

## تحديث 2026-12-21 — مرحلة 1
- الأنيميشن: تغيير الثيم بقى cross-fade واحد (View Transitions) بدل transition لكل عنصر، اتشال الـ blur، والحركات بقت أقصر. sw = v21.

## تحديث 2026-12-21 — مرحلة 2
- شريط الإشعارات بلون التطبيق: MainActivity.kt (applyTheme) + index.html. **محتاج build APK/AAB جديد**. لسه متجربش على موبايل. sw = v22.

## تحديث 2026-12-21 — مرحلة 3
- أول فتح: skeletons على السلايدر والأقسام والمنتجات بدل اللودر اللي بيغطي الشاشة، وزرار إعادة المحاولة لو التحميل فشل. sw = v23.

## تحديث 2026-12-21 — مرحلة 4
- الدرج: تسجيل الدخول بقى أول زرار للزائر. sw = v24.

## تحديث 2026-12-21 — مرحلة 5
- أسماء الأقسام بقت لحد سطرين. sw = v25.

## تحديث 2026-12-21 — مرحلة 6
- بوب اب المنتج: padding صغير والصورة أكبر. sw = v26.
