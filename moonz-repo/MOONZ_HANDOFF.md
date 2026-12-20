# MOONZ — Handoff
> ملف التسليم: أي حساب/جلسة جديدة تقرا الملف ده + ملفات المشروع وتكمل من آخر مرحلة متعلّمة ✅.
> **قاعدة الشغل:** مرحلة واحدة صغيرة في كل رد (عشان الـ limit)، وبعد كل مرحلة يتحدّث قسم "Progress" تحت.

---

## 1) فكرة المشروع
متجر أونلاين لكروشيه اسمه **Moonz** (جمهور بنات). Web App شيك وكيوت، كود نضيف في ملف واحد `index.html`، بعدين هتتعمل نسخة Android كاملة من نفس الملف (يُفضّل بنية تسهّل التغليف بـ Capacitor/WebView).

## 2) الـ Stack والروابط
| العنصر | التفاصيل |
|---|---|
| Frontend | `index.html` واحد (HTML+CSS+JS) |
| Backend / DB | Google Sheets + Google Apps Script (Web App) |
| Sheet الداتا | https://docs.google.com/spreadsheets/d/1A-Gp1eWc_2dZCA--qMneeKRFuRzsUqK0UhC0euwofB4/edit |
| Drive (الصور – public) | https://drive.google.com/drive/folders/13lDvS027p92lnXDm-XJCWDmagrhLOPtD |
| Sheet سياسة الخصوصية | https://docs.google.com/spreadsheets/d/1WfR0LtwUAkvDGQuI8WrKagkztQdFsklKpywrziFJMEw/edit — الخلية **A1 = عربي**، **B1 = إنجليزي** (نص فقط يتعرض داخل صفحة في التطبيق) |
| لاحقًا | ربط Apps Script بـ GitHub + clasp + Claude للتحكم في push/deploy |

## 3) الهوية البصرية
- **اللوجو:** كلمة "Moonz" بخط رفيع (line-art) بدرجات الذهبي على خلفية سوداء، حرف O/O متداخلين. (الصورة اتبعتت؛ تتحوّل لـ SVG/Base64 داخل الملف.)
- **اللايت (الافتراضي):** خلفيات كريمي/وردي فاتح جدًا + gradients ناعمة وردي → خوخي → ذهبي خفيف، accent ذهبي من اللوجو.
- **الدارك:** أسود/موف غامق أنيق + gradients ناعمة + لمسات ذهبي/وردي.
- **الخطوط:** مفيش Cairo. المقترح: `Baloo Bhaijaan 2` (عربي كيوت) + `Fredoka`/`Quicksand` (إنجليزي) — من Google Fonts.
- حركات رقيقة ودلوعة في كل حتة (hover/press/transition).
- **Intro الثيم:** أول فتح يبدأ **Light** → يقلب **Dark** → يرجع **Light** (مرة واحدة) عشان المستخدم يعرف إن في وضعين. (طريقة الملف المرجعي: class `th-anim` على `<html>` بتفعّل transition 0.5s على كل العناصر.)
- Toggle الثيم + أيقونة اللغة (🌐 + "ع/EN") فوق في الهيدر زي المرجع.

## 4) المرجع: `index.html` (مشروع ArabianSSS) — اللي لازم يتنسخ ستايله
خد **الستايل والحركات فقط** (مش المحتوى ولا الخط ولا الألوان الخضرا):
- **Header ثابت:** `#bar` ارتفاع 60px (68 ع الشاشات الكبيرة) + `backdrop-filter:blur`، اللوجو يتحرك بسلاسة من الشمال للنص في الصفحات الداخلية (`body.inner`)، زرار back بيظهر بـ fade.
- **Burger menu:** 3 خطوط بتتحول لـ X بـ `cubic-bezier(.6,-0.4,.3,1.4)`.
- **Drawer:** بتدخل من الجنب (`dIn2 .45s cubic-bezier(.2,.9,.25,1.08)`)، `border-radius:24px` على الجهة الداخلية، فوقها الأفاتار + الاسم، وعناصرها (`.tile`) بتدخل واحد ورا التاني بـ stagger (`animation-delay: calc(.12s + var(--i)*.045s)`)، وتسجيل الخروج آخر عنصر بلون أحمر.
- **Bottom nav (`#bnav`):** عائمة (floating pill) عرض max 420px، 3 تابات، **pill متحرك** (`.bpill`) بـ gradient ينزلق تحت التاب النشط، الأيقونة بتعمل bounce (`cubic-bezier(.3,1.6,.5,1)`) عند الاختيار وscale عند الضغط، وبتختفي لما الكيبورد يفتح (`body.kb`).
- **Cards:** radius 20px، border رفيع، ظل خفيف. **Inputs:** radius 12px مع focus بلون الـ accent.
- **Notification panel / dropdowns** بـ pop خفيف (`ddIn`)، badges للأعداد.
- يدعم `dir=rtl/ltr` و`prefers-reduced-motion` و `env(safe-area-inset-*)`.

### ⚠️ قاعدة ستايل ثابتة (تحديث بعد المرحلة 3)
**الأشكال والأحجام والحركات تتنسخ بالظبط من ArabianSSS، والمتغيّر بس الألوان والخطوط (Moonz).** الأرقام المعتمدة (متطبقة في `index.html`):
- **Header:** `direction:ltr` دايمًا (الرجوع/اللوجو شمال، الأدوات يمين في العربي والإنجليزي)، ارتفاع 60/68px، blur 10px، `border-bottom`. `.icon-btn` 40px radius 12 بدون خلفية (hover = card). زرار اللغة عرضه 62px. Toggle الثيم 46×26 والـ knob 20px بيتحرك 20px (42px/16px تحت 480px). Burger→X.
- **Drawer:** تدخل من **اليمين دايمًا** (أي لغة) تحت الهيدر، radius `24px 0 0 24px`، عرض `min(320px,86vw)`، خلفية `--card`، الـ overlay `#0007` + blur 8px وبيبدأ تحت الهيدر (`body.dopen`) عشان الـ X يفضل ظاهر. الـ header فيها أفاتار 96px (`.avatar.lg`) بحلقة، والـ tiles padding 13×14 radius 14 وبتدخل بـ stagger `translateX(40px)`.
- **Bottom nav:** glass (blur 18 + saturate 1.4)، 64px، radius 22، pill `cubic-bezier(.35,1.45,.45,1)`، bounce بالأيقونة.
- **Buttons:** `width:100%` + `margin-top:18px` + padding 13 + radius 12؛ `.sm` للصغير؛ `.ghost` و`.danger`. صفوف الأزرار: gap 10 والـ margin-top 14.
- **Inputs:** padding 12×14، radius 12، border 1px، focus = لون `--g`. **Cards:** radius 20، padding 24. **Popups:** radius 22، padding 28، أيقونة دايرية 54px بخلفية tint (+ bounce).
- ألوان: `--g/--g2` هما زوج الـ accent (وردي→ذهبي)، `--bg` للحقول والـ ghost، `--card` أبيض/بنفسجي غامق، `--bd` للحدود. **أي مكوّن جديد يستخدم نفس المتغيرات والأشكال دي.**
- لو حابة تراجعي أي تفصيلة، المرجع الأصلي: ملف ArabianSSS `index.html` (الـ CSS الكامل فيه).

## 5) المتطلبات العامة (Cross-cutting) — تتطبّق على كل الشاشات
1. **صور:** أي إضافة صورة (أفاتار/سلايدر/منتج/كاتيجوري) فيها **crop** بـ Zoom in/out + تحريك + تحديد مكان العرض. بعدها ضغط client-side بحيث **≤ 500KB** قبل الرفع على Drive.
2. **Loading indicator:** لوجو/كلمة Moonz كـ overlay **بدون أي container**، والخلفية تحتها **blurred**. يتعمم على أي تحميل أو اتصال بالداتا بيز.
3. **Popups:** كلها بأنيميشن **bounce** كيوت (scale + overshoot). Component واحد مشترك.
4. **Caching:** القوائم (منتجات/كاتيجوريز/سلايدر…) تتبني local وتتحفظ (localStorage/IndexedDB) والجديد بس يتحمل (مثلاً بـ `updatedAt`/version من السيرفر).
5. **الهوية:** رقم الموبايل = الـ ID. يبدأ بـ `0` ولا يزيد عن **11 رقم** (يتخزن نص في الشيت). الاسم **unique** برضو. تسجيل الدخول بالاسم **أو** الرقم.
6. **كل حقل رقم موبايل:** validation (يبدأ بـ 0، أقصى 11 رقم، أرقام بس).
7. **كل حقل باسورد:** أيقونة إظهار/إخفاء (👁).
8. **حفظ محلي:** بيانات الدخول والعناوين وأرقام الموبايل تتحفظ على الجهاز فلا تتكتب كل مرة.
9. **Responsive:** Portrait للموبايل، وتصميم/layout مختلف لـ Landscape 16:9 (تابلت/كمبيوتر).
10. **لغتين (ar/en):** كل النصوص من قاموس i18n، تبديل من أيقونة اللغة، مع قلب الاتجاه RTL/LTR.
11. **كود نضيف ومقسّم:** (config / i18n / theme / api / store / ui components / pages) داخل الملف الواحد، بشكل يسهّل نقله لـ Android بعدين.

12. **Splash Screen (ثانيتين):** تظهر أول ما التطبيق يفتح، وفيها كلمة لوجو Moonz (الذهبي، خط رفيع) على خلفية أنيقة، وعليها **لمعة (shine sweep)** بتعدّي من **الركن السفلي الشمال (bottom-left) لحد الركن العلوي اليمين (top-right)** بشكل فخم وهادي.
    - التنفيذ المقترح: لوجو SVG + `mask`/`background-clip:text` بـ `linear-gradient(45deg, transparent 40%, rgba(255,255,255,.85) 50%, transparent 60%)` يتحرك بـ `background-position`/`transform` على مدى ~1.4–1.6s، مع fade-in خفيف للوجو وfade-out للـ splash في آخر 0.3s (إجمالي **2 ثانية**).
    - تشتغل فوق تحميل الداتا الأولي (بالتوازي)، وبعدها الـ intro بتاع الثيم (Light→Dark→Light) يبدأ.
    - احترام `prefers-reduced-motion` (تقليل الحركة، نفس المدة بدون لمعة).
    - نفس الشاشة تُستخدم كـ splash في نسخة Android (`theme-color` + خلفية متطابقة عشان ما يبقاش في وميض).
13. **PWA – تسطيب من المتصفح:** التطبيق يتثبّت على الموبايل/الكمبيوتر من المتصفح كأنه تطبيق.
    - `manifest.webmanifest` (name: Moonz، short_name، `display:standalone`، `start_url`، `theme_color`/`background_color`، أيقونات 192/512 + maskable، `lang`/`dir`).
    - **Service Worker:** cache للـ app shell (offline أساسي + تحميل أسرع)، واستراتيجية stale-while-revalidate للقوائم، وده بيخدم برضو الـ Push على الويب.
    - **زرار/Banner "ثبّت التطبيق"** بيظهر عند حدث `beforeinstallprompt` (Android/Chrome/Desktop) ويتحط كمان في الـ drawer، وعلى iOS (Safari) يظهر popup بيشرح "Share ← Add to Home Screen".
    - يختفي الزرار لو التطبيق متثبّت (`display-mode: standalone`).
    - ملاحظة: الـ manifest والـ Service Worker لازم يتخدموا كملفات من الـ hosting (مثلاً GitHub Pages)؛ لو عايزين يفضل **ملف واحد**، الـ manifest يتولّد ديناميكيًا بـ Blob URL، لكن الـ Service Worker يحتاج ملف `sw.js` منفصل (أو الاعتماد على الـ hosting).

## 6) الحسابات والصلاحيات
**أول أدمن (seed):** موبايل `01030764766` — باسورد مبدئي `12345678` ⚠️ (يتغيّر فورًا بعد أول دخول، وفي الشيت يتخزن **hash** مش plain text).
- مفيش أدمن يقدر يمسح أدمن.
- تسجيل دخول واحد للأدمن والعميل + تسجيل حساب جديد.
- **نسيت الباسورد:** العميل يطلب كود ← رسالة واتساب أوتوماتيك للأدمن بلغة التطبيق ← الأدمن يدوّر على العميل في صفحة العملاء ويدوس "توليد كود إعادة تعيين" + زرار نسخ (الكود **يُستخدم مرة واحدة**) ← العميل يدخله ويحط باسورد جديد.
- دعم **switch** بين أكتر من حساب من الـ drawer.

### Admin Hub
- Dashboard + أدوات التحكم في المنتجات، 🔔 إشعارات (الاستفسارات)، إجمالي الإيراد.
- **المنتجات:** إضافة / تعديل سعر / إلغاء.
- **الخامات:** صفحة بتبويبين:
  - *الخيوط:* النوع، سعر البكرة، اللون، الوزن.
  - *الإكسسوارات:* وحدات (اسم + سعر).
- **الكاتيجوريز:** إضافة/تعديل، مع اختيار cover photos تتعمل منها **collage** شيك. جوه كل كاتيجوري Grid مربعات فاضية بعلامة "+"; الضغط يفتح popup إضافة منتج: حتى **4 صور**، الاسم، الوصف، الأبعاد، الوزن، السعر، الألوان المتاحة، نوع بكرة الخيط المستخدمة (ويقدر يضيف عدة صفوف)، و dropdown multi-select للإكسسوارات المستخدمة (عشان تتخصم من الإيراد وتتحسب **صافي الربح**).
- **العملاء:** بحث بالاسم/الرقم، تعديل، حذف، توليد كود إعادة الباسورد.
- **إضافة أدمن:** اسم + رقم + باسورد.
- **رقم التواصل (واتساب):** زرار يتحكم فيه لكل التطبيق (كل رسايل الواتس الأوتوماتيك).
- **السلايدر:** إضافة/تعديل/حذف صور سلايدر الهوم.
- **شريط الإعلانات:** إضافة/تعديل/حذف + إرسال إعلان إشعار للعملاء.
- **الحسابات:** رقمين كبار (الإيراد الشهري، صافي الربح) + تفاصيل + رسم بياني لمقارنة كل أسبوع بالسابق والتالي، وكل شهر بالسابق والتالي.

### حساب العميل
بياناته، طلباته السابقة، 🔔 إشعارات (ردود الاستفسارات + إعلانات الأدمن).

## 7) شاشات العميل
**Home (واجهة متجر):**
1. Search bar قوي: اقتراحات لحظية مع الكتابة من المنتجات، ويحفظ عمليات البحث السابقة وتظهر عند الضغط.
2. شريط إعلانات (كل إعلان يفصله ★) — الضغط يفتح popup بكل الإعلانات.
3. سلايدر أفقي "الأكثر مبيعًا" بنسبة **16:9**، أوتوماتيك كل **ثانيتين**، يدعم swipe.
4. الأقسام (Categories) بشكل شيك + الاسم تحتها.
5. المنتجات Grid، تحت كل منتج **كور ألوان** المتاح، وزرار يغيّر عدد الأعمدة / list view.
6. **Long-press** على منتج: popup بصورته وتقليب صور تلقائي لحد ما يشيل صباعه. **Tap**: صفحة المنتج.

**صفحة المنتج:** صور كبيرة 16:9 بعرض الشاشة، ❤️ مفضلة، 🛒 سلة، "اشتري الآن"، ثم الاسم/الوصف/الأبعاد/الوزن/السعر، وتحتها منتجات ذات صلة من نفس الكاتيجوري.

**Drawer (ثابتة في كل التطبيق):** الأفاتار + تغييره، حسابي (تعديل الاسم/الصورة/الباسورد/حذف الحساب)، المفضلة، سياسة الخصوصية (من الشيت)، إرسال استفسار (يوصل للأدمن؛ الرد يوصل العميل كإشعار داخل التطبيق + Push على Android و Web)، (للأدمن: Admin Hub)، تسجيل الخروج في الآخر.

**Bottom nav (3 تابات):** Home في النص.
- عميل: السلة (تتجمع تلقائيًا) — Home — المفضلة.
- أدمن: Home — My Hub — (التالت بحسب الذوق، مقترح: الطلبات/الإشعارات).

**Checkout ("اشتري الآن"):** popup: الاسم (unique) + الموبايل (unique) + العنوان + كلمة مرور (≥ 6 حروف/أرقام، تجاهل حالة الأحرف) — الكل إجباري — واختيار الموقع من الخريطة بزرار "حدد موقعي" مع loading indicator لحد ما يتحدد. عند "تأكيد الطلب وإنشاء حساب": يتسجل كعميل جديد تلقائيًا ← يتحوّل على رسالة واتساب (الرقم من صفحة الأدمن) فيها بيانات العميل + الأوردر + السعر **+ مصاريف الشحن**.

## 8) هيكل Google Sheet المقترح (Tabs)
`Users` (id=phone, name, passHash, role, avatarUrl, address, lat, lng, createdAt) ·
`ResetCodes` (phone, code, used, createdAt) ·
`Categories` (id, nameAr, nameEn, covers, order) ·
`Products` (id, catId, nameAr/En, descAr/En, dims, weight, price, colors, images[≤4], threads[], accessories[], bestSeller, active, updatedAt) ·
`Materials_Threads` (type, spoolPrice, color, weight) · `Materials_Accessories` (name, price) ·
`Orders` (id, userId, items, subtotal, shipping, total, cost, profit, status, createdAt) ·
`Slider` · `Ads` · `Notifications` (toUser, title, body, read, createdAt) · `Inquiries` (id, userId, msg, reply, createdAt) · `Settings` (whatsapp, shipping fee, …)

## 9) قرارات/ملاحظات تقنية
- **الخريطة:** Leaflet + OpenStreetMap (من غير API key) + `navigator.geolocation`.
- **Push:** Web Push/FCM يحتاج Firebase project (للتأسيس في مرحلة لاحقة)، وداخل التطبيق polling خفيف على `Notifications` لحد ما يتفعل.
- **الأمان:** Apps Script هو الوسيط الوحيد للشيت (الشيت ما يتفتحش public). التحقق من الصلاحيات (role) على السيرفر مش بس في الـ UI. الباسوردات hash (SHA-256 + salt) في Apps Script.
- **الصور:** رفع base64 لـ Apps Script ← `DriveApp` في الفولدر العام ← تخزين `fileId`/رابط `https://drive.google.com/thumbnail?id=...&sz=w1000`.
- **Android:** نفس `index.html` يتغلّف (Capacitor) لاحقًا؛ فيتجنب استخدام ميزات متصفح بحتة بدون fallback.

---

## 10) خطة المراحل (مرحلة = ميزة صغيرة)
| # | المرحلة | الحالة |
|---|---|---|
| 0 | ملف الـ Handoff | ✅ تم |
| 1 | الهيكل + Design tokens + **Splash 2s (لمعة BL→TR)** + الثيم (Light→Dark→Light intro) + i18n ar/en + Header | ✅ |
| 2 | Drawer + Bottom Nav (الستايل المرجعي) + Router | ✅ |
| 3 | مكونات مشتركة: Loader (لوجو + blur) + Popup bounce + Toasts + حقل الباسورد 👁 + حقل الموبايل | ✅ |
| 4 | Apps Script: هيكل الشيت + API أساسي + seed الأدمن + Auth (login/register/unique) | ✅ |
| 5 | شاشات Login / Register / Forgot password + حفظ محلي | ✅ |
| 6 | Image Cropper (zoom/تحريك) + ضغط ≤500KB + رفع Drive | ✅ |
| 7 | Home: Search + شريط الإعلانات + سلايدر + الأقسام | ✅ |
| 8 | Home: Grid المنتجات + كور الألوان + list/columns + long-press preview | ✅ |
| 9 | صفحة المنتج + المنتجات ذات الصلة + المفضلة | ✅ |
| 10 | السلة + Checkout + الخريطة + واتساب | ✅ |
| 11a | Admin Hub: الهيكل + الخامات + الكاتيجوريز (collage) | ✅ |
| 11b | Admin Hub: المنتجات (grid جوه الكاتيجوري + popup إضافة/تعديل/إلغاء) | ✅ |
| 12 | Admin Hub: العملاء + أكواد الباسورد + إضافة أدمن + إعدادات واتساب | ✅ |
| 13 | Admin Hub: السلايدر + الإعلانات + الإشعارات/الاستفسارات | ✅ |
| 14 | الحسابات: الإيراد/الربح + الرسوم البيانية | ✅ |
| 15 | حسابي + سياسة الخصوصية (من الشيت) + إرسال استفسار + إشعارات | ✅ |
| 16 | Landscape/Desktop layout + Caching + تلميع | ✅ |
| 16.5 | **PWA:** manifest + Service Worker + زرار تثبيت التطبيق (Android/Desktop/iOS) | ✅ |
| 17 | GitHub + clasp + Deploy | ✅ |
| 18 | نسخة Android (Capacitor) + Push | ⬜ |

## 11) Progress Log
- **المرحلة 0:** اتعمل ملف الـ Handoff ده. لسه مفيش كود.
- تحديث على المرحلة 0: اتضاف Splash Screen (ثانيتين + لمعة) ومتطلب PWA (تسطيب من المتصفح).
- **المرحلة 1 ✅:** `index.html` فيه: tokens (CSS variables لايت/دارك)، Splash 2s بلمعة SVG (gradient متحرك BL→TR)، intro الثيم (CONFIG.INTRO_ONCE)، i18n (`I18N` + `t()` + `data-i18n`)، هيدر (لوجو SVG `#wordmark` + زرار اللغة + toggle الثيم)، وصفحة placeholder. اللوجو مرسوم SVG تقريبي من الصورة (استبداله بالـ SVG النهائي لاحقًا سهل: symbol `#wordmark`). الخطوط: Baloo Bhaijaan 2 + Fredoka.
- **ملاحظات للمراحل الجاية:** `main` فيه padding-bottom:110px لمساحة الـ bottom nav. الكود مقسّم بتعليقات (config/store/i18n/theme/boot). أضف نصوص جديدة في `I18N` للغتين دايمًا.
- **المرحلة 2 ✅:** في `index.html`: Hash router (`ROUTES` + `render()`؛ صفحات `inner:true` بتفعّل زرار الرجوع وتنقل اللوجو للنص، و`admin:true` للأدمن بس)، Bottom nav عائمة بـ pill متحرك (Home دايمًا في النص؛ عميل/زائر: السلة–الرئيسية–المفضلة، أدمن: لوحتي–الرئيسية–الطلبات)، Drawer بتتفتح من جهة الـ burger بـ bounce وstagger وبتقفل بـ overlay/Esc/تغيير الصفحة، وبتتبني حسب الـ session. الصفحات الحالية كلها placeholders (empty states).
- **مؤقت للحذف:** `session()` mock في localStorage + `moonzDev('admin'|'customer'|null)` من الـ console لتجربة الأدوار. يتشال في المرحلة 5 لما الـ Auth الحقيقي يتربط. زرار "تسجيل الدخول" في الـ drawer بيودي لصفحة `/login` (placeholder).
- **لسه ناقص من الـ drawer (مراحل لاحقة):** تغيير الأفاتار، switch بين الحسابات، زرار تثبيت التطبيق (PWA)، badge للسلة والإشعارات، أيقونة الإشعارات في الهيدر.
- **المرحلة 3 ✅:** مكونات مشتركة في `index.html` (قسم "Shared components"):
  - `Loader.show()/hide()/wrap(promiseOrFn)` — لوجو Moonz بيترسم (stroke trace) فوق خلفية blur بدون container؛ counter عشان النداءات المتداخلة، وتأخير 120ms عشان ما يلمعش مع العمليات السريعة. **لازم يتستخدم حوالين أي نداء للداتا بيز/الموقع/الرفع.**
  - `Popup.open({icon,title,html,actions:[{label,kind:'ghost'|'danger'|'',onClick,keep}],dismissible,onClose})` و `Popup.confirm({title,msg,danger,okLabel})` (Promise<bool>) — كل الـ dialogs بتعدي من هنا (bounce `bounceIn/bounceOut`). الـ onClick لو رجّع `false` الـ popup مش بيتقفل (للـ validation).
  - `toast(msg,'ok'|'err'|'info')`.
  - `Fields.phone(id)` / `Fields.pw(id,label,autocomplete)` / `Fields.text(...)` بيرجّعوا HTML؛ الموبايل بيتنضف أوتوماتيك (أرقام فقط، يحوّل الأرقام العربية، يضيف 0 في الأول، max 11) و`Fields.phoneOk()` (بالظبط 11 رقم)، الباسورد فيه 👁 و`Fields.pwOk()` (≥6) و`Fields.normPw()` = lowercase (**استخدمها قبل الـ hash في login/register عشان الحالة متتحسبش**)، و`Fields.err(id,msg)` لعرض الخطأ.
  - ثوابت جديدة في `CONFIG`: `PHONE_LEN`, `PW_MIN`, `DEV_DEMO`. `esc()` و`sleep()` helpers.
- **مراجعة ستايل (بعد المرحلة 3):** اتعاد ضبط كل الـ CSS على ستايل ArabianSSS زي القاعدة اللي فوق (header LTR ثابت، drawer من اليمين، أزرار/حقول/popups بنفس الأبعاد).
- **مؤقت للحذف:** كارت "تجربة المكونات" في Home (`CONFIG.DEV_DEMO`, `demoCard`, `runDemo`) — يتشال في المرحلة 5 مع `moonzDev`.
- **الخطوة الجاية:** المرحلة 4 (Apps Script: هيكل الشيت + API + seed الأدمن + Auth).

- **المرحلة 4 ✅:** ملف `Code.gs` (Apps Script): دالة `setup()` بتتشغل مرة واحدة من المحرر وبتعمل كل التابات + الهيدرز (حسب القسم 8)، أعمدة الموبايل نص، seed للأدمن (`01030764766` / `12345678` مع `mustChange=true`)، `Settings` (whatsapp, shippingFee, version)، و`TOKEN_SECRET` في Script Properties.
  - **API:** `POST` لرابط الـ Web App، body = `JSON.stringify({action,...})` (من غير headers مخصوصة عشان ما يبقاش في preflight). الرد دايمًا `{ok:true,data}` أو `{ok:false,error:'code'}`.
  - **Actions:** `ping`, `register {name,phone,password,address?,lat?,lng?}`, `login {id (اسم أو موبايل),password}`, `me {token}`, `changePassword {token,oldPassword,newPassword}`.
  - **Errors:** `name_invalid, phone_invalid, password_short, phone_taken, name_taken, missing_fields, bad_credentials, unauthorized, token_expired, forbidden, unknown_action, bad_json, server_error` (المرحلة 5 تترجمهم في i18n).
  - **الأمان:** الباسورد بيتحوّل lowercase في السيرفر كمان، وبيتخزن `salt:SHA256(salt+pw)`. التوكن HMAC بصلاحية 30 يوم، والـ role بيتقرا من الشيت كل مرة. فيه `auth_(req,'admin')` جاهزة لأكشنز الأدمن.
  - **Helpers جاهزة للمراحل الجاية:** `readAll_/addRow_/updateRow_/findUser_` + `SCHEMA`.
  - **للنشر:** Deploy > New deployment > Web app (Execute as: Me، Access: Anyone). أي تعديل في الكود لازم New version. الرابط يتحط في `CONFIG.API_URL` في المرحلة 5.
- **الخطوة الجاية:** المرحلة 5 (Login / Register / Forgot password + حفظ محلي + شيل `moonzDev` والـ DEV_DEMO).

- **المرحلة 5 ✅:** في `index.html`:
  - `CONFIG.API_URL` (فاضي لحد ما رابط الـ Web App يتحط). `api(action,data,{silent})` بيبعت POST بدون headers ومتغلّف بالـ Loader، و`errMsg(e)` بيترجم أكواد الأخطاء من i18n (`e_<code>`).
  - الجلسة: `store 'session'` = `{token,id,name,role,avatarUrl,mustChange}`؛ `saveSession/clearSession/refreshSession` (بتنادي `me` وقت الفتح وتمسح الجلسة لو التوكن منتهي).
  - الصفحات: `#/login` (اسم أو موبايل + `lastId` محفوظ محليًا) · `#/register` (اسم + موبايل + باسورد) · `#/forgot` (طلب كود عبر واتساب للأدمن من `Settings.whatsapp` + إدخال الكود وباسورد جديد وتسجيل دخول تلقائي). الصفحات `guest:true` بتحوّل للهوم لو المستخدم داخل، والـ router بينادي `R.init()` بعد الرسم.
  - `forceChangePw()`: popup غير قابل للإغلاق لو `mustChange` (أدمن الـ seed).
  - اتشال: `moonzDev` و`DEV_DEMO` وكارت التجربة. الـ drawer بقى بيعمل escape للاسم.
  - **Code.gs:** اتضاف `settings` (عام) و`adminResetCode {token,phone}` (أدمن؛ كود 8 أرقام صالح 24 ساعة، بيتخزن hash ويتعرض مرة واحدة) و`resetPassword {phone,code,newPassword}` (5 محاولات غلط/ساعة). أخطاء جديدة: `user_not_found, bad_code, too_many_attempts`.
  - **ناقص:** `adminResetCode` مالهاش UI لسه (صفحة العملاء في المرحلة 12). تجربة الـ flow كاملة محتاجة `API_URL` حقيقي.
- **API_URL:** اتحط في `CONFIG.API_URL` (Web App منشور: `https://script.google.com/macros/s/AKfycbxiIeEyDoxNvH4elFwbXIAOogdb9GRT-CDFRm_JSMP2pL3pD9yivYgwK7N9GiGDgOz4yA/exec`).
- **إصلاح:** `#loader{display:grid}` كان بيلغي `hidden` فالـ overlay كان ظاهر دايمًا؛ اتضاف `[hidden]{display:none!important}` عام. وكمان `api()` فيه مهلة `CONFIG.API_TIMEOUT_MS` (25s) وتفاصيل الخطأ الشبكي في الـ toast.
- **الخطوة الجاية:** المرحلة 6 (Image Cropper + ضغط ≤500KB + رفع Drive).

- **المرحلة 6 ✅:** في `index.html` (قسم "Phase 6: ImageTool"):
  - `ImageTool.pick({kind|aspect,outW,round,title})` ← اختيار صورة ← popup قص (سحب + سلايدر/أزرار +/− + عجلة الماوس + pinch) ← تصدير بالأبعاد المطلوبة ← ضغط JPEG تلقائي (جودة .9→.5 ثم تصغير الأبعاد) لحد ما ≤ `CONFIG.IMG_MAX_BYTES` (500KB). بيرجّع `{blob,dataUrl,w,h}` أو `null`.
  - `ImageTool.upload(blob,kind)` و`ImageTool.pickAndUpload({kind,...})` ← بيبعتوا لـ action `uploadImage` ويرجّعوا `{id,url}` (url = `https://drive.google.com/thumbnail?id=...&sz=w1000`). **أي حقل صورة جديد (سلايدر/منتج/كاتيجوري/إعلان) لازم يعدّي من `ImageTool.pickAndUpload`.**
  - Presets في `PRESETS`: avatar 1:1 دايري 512 · product/slider/ad 16:9 عرض 1280 · category 1:1 عرض 800.
  - أول استخدام فعلي: **تغيير الأفاتار** من الـ drawer (دوسي على الصورة اللي عليها أيقونة الكاميرا). `changeAvatar()` بيحدّث `session.avatarUrl` والـ drawer بيعرض الصورة.
  - أيقونات جديدة: `camera/plus/minus`. نصوص i18n جديدة ar/en. `API_TIMEOUT_MS` اتزوّد لـ 60s.
  - **Code.gs:** `Code.gs` اتحدّث: action `uploadImage` جوه `ACTIONS` + ثوابت `IMG_*` في `CFG` + دالة `authorizeDrive()`. للنشر: الصقي الملف كله مكان القديم، شغّلي `authorizeDrive` مرة من المحرر وادّي إذن Drive، وبعدين Deploy > New version. الأفاتار مسموح لأي مستخدم داخل؛ باقي الأنواع أدمن بس.
  - **أخطاء جديدة:** `image_invalid, image_too_big` (السيرفر) و`upload_failed` (العميل).
- **الخطوة الجاية:** المرحلة 7 (Home: Search + شريط الإعلانات + سلايدر + الأقسام).

- **المرحلة 7 ✅:** Home في `index.html` (قسم "Phase 7: Home"):
  - **الداتا:** نداء عام واحد `api('catalog',{v})` بيرجّع `{v,ads,slider,categories,products}` (أو `{v,same:true}` لو الكاش لسه سليم). بيتخزن في `store 'catalog'` (متغيّر `catData`). لو في كاش: بيترسم فورًا وبيتحقق بالخلفية بدون Loader (مرة كل دقيقة بالكتير)؛ أول مرة من غير كاش: Loader. `refreshCatalog()` / `paintHome()`.
  - **البحث:** `initSearch()` — اقتراحات لحظية من `catData.products` (تطبيع عربي: همزات/ة/ى/تشكيل) بصورة + اسم + سعر، وعند الفوكس من غير كتابة بتظهر عمليات البحث السابقة (آخر 8، `store 'recent'`، حذف واحد/الكل). اختيار اقتراح ← `openProduct(id)` ← `#/product/<id>` (الراوتر بيدعم الـ prefix وصفحته placeholder لحد المرحلة 9). Enter ← بيحفظ `HomeState.q`.
  - **شريط الإعلانات:** marquee لا نهائي (النص من `textAr/textEn` حسب اللغة) بفاصل ★، والضغط يفتح popup بكل الإعلانات. بيتخفي لو مفيش إعلانات.
  - **السلايدر:** 16:9، تلقائي كل 2 ثانية، swipe طبيعي (scroll-snap)، بيقف 2.5s بعد لمس المستخدم، نقط مؤشر، بادج "الأكثر مبيعًا"، الضغط على صورة يفتح `link` (رابط http أو id منتج). بيتغذّى من تاب `Slider`.
  - **الأقسام:** صف أفقي، الغلاف collage من 1–4 صور (`covers`)، أو أيقونة لو مفيش، والضغط بيعمل toggle لـ `HomeState.cat`.
  - **للمرحلة 8:** `HomeState = {cat, q}` و`onHomeFilter()` (فاضية حاليًا) هي نقطة الربط لجريد المنتجات، و`#prodHost` موجود تحت الأقسام. `catData.products` فيه حاليًا حقول خفيفة (`id,catId,nameAr,nameEn,price,colors,image,bestSeller`) وتتوسّع حسب الحاجة (يا ريت أي أكشن أدمن يغيّر محتوى عام يناديها `bumpVersion_()` عشان الكاش يتحدّث).
  - **Code.gs:** اتضاف action `catalog` + helpers `list_` (خلية ← array: JSON أو مفصولة بفاصلة/`|`/سطر) و`getSetting_` و`bumpVersion_()`. دوال تتشغل من المحرر: `bumpVersion()` (بعد أي تعديل يدوي في الشيت، وإلا الكاش مش هيتحدّث) و`seedDemoHome()` (اختياري: إعلانين + 4 أقسام تجريبية).
  - **للنشر:** الصقي `Code.gs` كله مكان القديم ← (اختياري) شغّلي `seedDemoHome` مرة ← Deploy > Manage deployments > Edit > New version. مفيش صلاحيات جديدة.
  - **ملاحظة:** السلايدر محتاج صور؛ لحد ما صفحة الأدمن تتعمل (المرحلة 13) ممكن تحطي رابط صورة Drive في عمود `imageUrl` بتاب `Slider` (`https://drive.google.com/thumbnail?id=FILE_ID&sz=w1000`) وبعدين `bumpVersion()`.
- **الخطوة الجاية:** المرحلة 8 (Home: Grid المنتجات + كور الألوان + list/columns + long-press preview).

- **المرحلة 8 ✅:** جريد المنتجات في Home (`#prodHost`، قسم "Phase 8" في `index.html`):
  - `paintProducts()` بيرسم من `catData.products` بعد الفلاتر `HomeState.cat` و`HomeState.q` (`onHomeFilter()` بقت بتناديه). فوق الجريد chips للفلتر النشط (قسم/بحث) والضغط عليها يشيلها.
  - **زرار العرض** (`viewMode` محفوظ في `store 'viewMode'`): عمودين ← 3 أعمدة ← list. على الشاشات ≥768px: 4/6 أعمدة، وlist بعمودين.
  - **كور الألوان:** عمود `colors` في الشيت يقبل `#hex` أو `اسم=#hex` أو اسم لون CSS (مثلاً `pink`)، مفصولة بفاصلة/`|`/سطر. بيظهر 5 كور + `+n`.
  - **Long-press (450ms):** popup معاينة بصور المنتج بتتقلّب كل 0.9s ويتقفل أول ما الصباع يرفع (`previewProduct`)؛ **Tap** ← `openProduct(id)`. الحركة أكتر من 10px (سكرول) بتلغي الـ long-press.
  - بادج "الأكثر مبيعًا" على المنتجات `bestSeller=TRUE` (مخفي في عرض الـ 3 أعمدة).
  - **Code.gs:** منتجات `catalog` بقت فيها `images` (حتى 4). **محتاج Deploy New version + `bumpVersion()`** عشان الكاش القديم يتحدّث (لحد كده الكود بيشتغل بالصورة الأولى فقط).
- **الخطوة الجاية:** المرحلة 9 (صفحة المنتج + المنتجات ذات الصلة + المفضلة). نقطة الربط: route `/product/<id>` (placeholder حاليًا في `ROUTES['/product']`)، و`openProduct(id)`.

- **المرحلة 9 ✅:** (`index.html` قسم "Phase 9")
  - **صفحة المنتج** `#/product/<id>` (`productPage` + `initProduct`): صور 16:9 بعرض الشاشة (swipe + نقط)، ❤️ فوق الصورة بحركة bounce، اختيار اللون (شيبس، الأول متحدد افتراضيًا)، الاسم/السعر/الوصف/الأبعاد/الوزن (الوزن لو رقم بس بيتضاف له "جم/g")، زرارين "أضيفي للسلة" و"اشتري الآن"، وتحتها "منتجات ذات صلة" (نفس `catId`، حتى 8) بنفس الجريد والـ long-press. على الشاشات ≥900px: عمودين. لو الكاش فاضي (فتح لينك مباشر) بيحمّل الكتالوج وبعدين يعيد الرسم.
  - **المفضلة:** محلية على الجهاز (`store 'favs'` = قائمة ids؛ `isFav/toggleFav`) وتشتغل للزائر كمان. صفحة `#/favs` بتعرض منتجاتها بنفس الجريد (`favsPage`). **قرار:** مفيش تاب مفضلة في الشيت؛ لو عايزينها تتزامن مع الحساب نضيفها في مرحلة لاحقة.
  - **السلة (store فقط):** `Cart.add(id,color)` / `Cart.get()` / `Cart.count()` — `store 'cart'` = `[{id,color,qty}]`. زرار "اشتري الآن" بيضيف ويروح `#/cart` (لسه placeholder). **شاشة السلة والـ checkout في المرحلة 10.**
  - **Code.gs:** منتجات `catalog` اتضاف لها `descAr, descEn, dims, weight`. **محتاج Deploy New version + `bumpVersion()`** (الكاش القديم مالوش الوصف/الأبعاد).
  - لسه ناقص: زرار قلب ❤️ على كروت الجريد نفسها، badge عدد السلة على الأيقونة.
- **الخطوة الجاية:** المرحلة 10 (السلة + Checkout + الخريطة + واتساب). نقطة الربط: `Cart`، route `/cart`، و`api('settings')` فيه `whatsapp` و`shippingFee`؛ وجدول `Orders` جاهز في `SCHEMA` (محتاج action `createOrder` + تسجيل العميل تلقائيًا).

- **المرحلة 10 ✅:** (`index.html` قسم "Phase 10" + `Code.gs`)
  - **السلة** `#/cart` (`cartPage` + `initCart`): صورة/اسم/لون/سعر السطر، أزرار +/− (1–99) وحذف، ملخص (المجموع + مصاريف الشحن + الإجمالي). مصاريف الشحن بتتجاب من `api('settings').shippingFee` وتتخزن `store 'shipFee'`. المنتجات اللي اتشالت من الكتالوج بتتشال من السلة تلقائيًا. "اشتري الآن" بيضيف ويفتح الـ checkout مباشرة (`buyNowFlag`).
  - **Checkout** (`openCheckout`، popup): للزائر = الاسم + الموبايل + باسورد (≥6) + العنوان (الكل إجباري)؛ للمسجّلة = العنوان بس. زرار "حدّدي موقعي" بـ `Loader` لحد ما الموقع يتحدد، وبعدين خريطة Leaflet/OSM (بتتحمل عند الطلب من unpkg) والدبوس بيتسحب. العنوان والموقع بيتحفظوا محليًا (`store 'ckInfo'`).
  - **عند التأكيد:** `api('createOrder')` ← السيرفر بيحسب الأسعار من الشيت، بيسجّل العميل لو زائر (نفس قواعد unique)، بيكتب صف في `Orders` (status=`new`)، ويرجّع `{order, whatsapp, token?, user?}` ← الكلاينت بيحفظ الجلسة، يفضّي السلة، ويفتح واتساب برسالة (بلغة التطبيق) فيها بيانات العميل + المنتجات + المجموع + الشحن + الإجمالي + لينك الموقع.
  - **Code.gs:** action `createOrder` جديد. أخطاء جديدة: `cart_empty, product_missing`. `cost` = 0 و`profit` = المجموع لحد ما الخامات تتبني (المرحلة 11) والحسابات (14) تعيد حسابهم من عمود `items` (JSON فيه id/اسم/لون/كمية/سعر).
  - **للنشر:** الصقي `Code.gs` كله ← Deploy > Manage deployments > Edit > New version (مفيش صلاحيات جديدة). ضبطي `shippingFee` و`whatsapp` في تاب `Settings`.
  - **لسه ناقص:** badge عدد السلة، قلب ❤️ على كروت الجريد، شاشة "طلباتي" للعميل (المرحلة 15) وشاشة الطلبات للأدمن، وبرضو لو الموقع اتحدد من الخريطة مفيش reverse-geocoding للعنوان (بيكتبه العميل).
- **الخطوة الجاية:** المرحلة 11 (Admin Hub: المنتجات + الكاتيجوريز collage + الخامات).

- **المرحلة 11a ✅:** (`index.html` قسم "Phase 11a" + `Code.gs`)
  - **Admin Hub** `#/hub`: شبكة كروت (الأقسام، الخامات)؛ كروت المراحل الجاية تتضاف في `hubPage`. صفحات فرعية flat: `#/hub-materials` و`#/hub-categories` (admin + inner).
  - **الخامات:** تبويبين (خيوط: نوع/سعر البكرة/لون/وزن البكرة بالجم — إكسسوارات: اسم/سعر)، إضافة وتعديل وحذف عبر popup. بيانات في `matData`.
  - **الأقسام:** قائمة بالـ collage، popup فيه الاسم عربي/إنجليزي + الترتيب + حتى 4 صور غلاف (`ImageTool.pickAndUpload({kind:'category'})`، دوسي على الصورة تشيليها). بعد أي تعديل `reloadCat()` بيحدّث الكاش.
  - **مكوّن مشترك جديد:** `formPopup(title, fields, vals, onSave, onDelete, extraHtml, extraInit)` — يُستخدم في 11b وباقي الشاشات.
  - **Code.gs:** actions أدمن: `adminMaterials, saveThread, deleteThread, saveAccessory, deleteAccessory, saveCategory, deleteCategory` + helpers `upsert_/del_/clean_`. حذف قسم فيه منتجات → `cat_not_empty`. أي تعديل أقسام بيعمل `bumpVersion_()`.
  - **للنشر:** الصقي `Code.gs` ← New version. مفيش صلاحيات جديدة.
- **الخطوة الجاية:** 11b (المنتجات: صفحة القسم بجريد مربعات فاضية بعلامة "+"، popup حتى 4 صور/اسم/وصف/أبعاد/وزن/سعر/ألوان/خيوط (صفوف متعددة من `Materials_Threads`)/إكسسوارات multi-select → حساب التكلفة والربح، إلغاء/تعديل سعر).

- **المرحلة 11b ✅:** (`index.html` قسم "Phase 11b" + `Code.gs`)
  - **الأقسام:** الضغط على القسم بيفتح `#/hub-cat/<catId>` (الـ router بيدعم الـ prefix)، وأيقونة القلم بتفتح تعديل القسم.
  - **صفحة منتجات القسم:** grid مربعات (صورة + اسم + سعر، الملغي رمادي) + مربع فاضي بعلامة "+". الضغط يفتح `editProduct(id)`.
  - **Popup المنتج:** اسم/وصف عربي وإنجليزي، أبعاد، وزن (جم)، سعر، حتى 4 صور (`ImageTool` kind `product`)، ألوان (اسم + color picker، بتتخزن `اسم=#hex`)، خيوط (نوع من `Materials_Threads` + جرامات)، إكسسوارات (dropdown checkboxes)، "من الأكثر مبيعًا"، و"متاح للعملاء" (إلغاء المنتج = شيل العلامة؛ مفيش حذف نهائي). تحت: **التكلفة وصافي الربح لحظيًا** = السعر − (Σ سعر البكرة × جرامات ÷ وزن البكرة + Σ أسعار الإكسسوارات).
  - **Code.gs:** `adminProducts {catId}` (حتى الملغي) و`saveProduct` (يتحقق من القسم والخامات وصور Drive، و`bumpVersion_`) + `costOf_`.
  - **createOrder بقى بيحسب `cost` و`profit` الحقيقيين** من الخامات وقت الطلب (بيتجمّدوا في صف الطلب). الأوردرات القديمة تفضل cost=0.
  - **للنشر:** الصقي `Code.gs` ← New version.
  - خيط/إكسسوار محذوف من الخامات بيتتجاهل في التكلفة.
- **الخطوة الجاية:** المرحلة 12 (Admin Hub: العملاء + بحث + تعديل/حذف + توليد كود إعادة الباسورد + إضافة أدمن + رقم واتساب وشحن).

- **المرحلة 12 ✅:** (`index.html` قسم "Phase 12" + `Code.gs`)
  - **Admin Hub:** اتضاف كارتين: **العملاء** `#/hub-customers` و**إعدادات المتجر** `#/hub-settings`.
  - **العملاء:** بحث لحظي (اسم أو رقم، بتطبيع عربي)، القائمة فيها الأدمنز أولًا بباج "أدمن". الضغط على حساب يفتح popup بالبيانات (الموبايل/العنوان/تاريخ التسجيل) وأزرار: **تعديل** (اسم/موبايل/عنوان) · **توليد كود إعادة الباسورد** · **حذف** (للعملاء بس؛ مفيش أدمن يمسح أدمن).
  - **كود إعادة الباسورد:** بيستخدم `adminResetCode` (8 أرقام، 24 ساعة، مرة واحدة، بيلغي القديم) ويتعرض في popup غير قابل للإغلاق بالضغط بره، فيه زرار **نسخ** وزرار **إرسال على واتساب** للعميل (`waLink` + رسالة `waResetMsg`).
  - **تعديل الموبايل (الـ ID):** السيرفر بينقل الربط في `Orders.userId` و`Notifications.toUser` و`Inquiries.userId` و`ResetCodes.phone`. الأدمن **مش** بيقدر يغيّر موبايله هو (التوكن مربوط بيه) → الحقل بيتقفل. العميل اللي اتغيّر موبايله لازم يسجّل دخول تاني.
  - **حذف عميل:** بيتشال من `Users` + أكواد الريسيت بتاعته؛ الأوردرات القديمة بتفضل محفوظة.
  - **إضافة أدمن:** زرار فوق قائمة العملاء (اسم + موبايل + باسورد، نفس قواعد الـ unique). الأدمن الجديد `mustChange=true` فبيتطلب منه تغيير الباسورد أول دخول.
  - **إعدادات المتجر:** رقم الواتساب (نفس validation الموبايل؛ مسموح فاضي) + مصاريف الشحن. بيتخزنوا في `Settings` كنص (عشان الصفر في أول الرقم) ويحدّثوا `shipFee` المحلي فورًا.
  - **Code.gs:** actions أدمن جديدة: `adminUsers, adminSaveUser, adminDeleteUser, adminAddAdmin, adminSaveSettings` + helper `setSetting_`. خطأ جديد: `whatsapp_invalid`. (`adminResetCode` كانت جاهزة من المرحلة 5.)
  - **للنشر:** الصقي `Code.gs` كله ← Deploy > Manage deployments > Edit > New version. مفيش صلاحيات جديدة. لو رقم الواتساب في تاب `Settings` متخزن قبل كده كرقم، اكتبيه تاني من صفحة الإعدادات عشان يتحفظ كنص.
- **الخطوة الجاية:** المرحلة 13 (Admin Hub: السلايدر + الإعلانات + الإشعارات/الاستفسارات). نقاط الربط: تابات `Slider` و`Ads` و`Notifications` و`Inquiries` جاهزة في `SCHEMA`؛ كل تعديل محتوى عام لازم يناديه `bumpVersion_()`؛ الصور من `ImageTool.pickAndUpload({kind:'slider'|'ad'})`؛ والـ `formPopup` جاهز.

- **المرحلة 13 ✅:** (`index.html` قسم "Phase 13" + `Code.gs`)
  - **Admin Hub:** 3 كروت جديدة: **السلايدر** `#/hub-slider` · **الإعلانات** `#/hub-ads` · **الاستفسارات** `#/hub-inquiries`.
  - **السلايدر:** قائمة بصور مصغّرة؛ إضافة/تعديل/حذف بـ popup (صورة 16:9 عبر `ImageTool.pickAndUpload({kind:'slider'})` + رابط أو id منتج اختياري + ترتيب).
  - **الإعلانات:** إضافة/تعديل/حذف (نص عربي/إنجليزي + checkbox "ظاهر للعملاء"، المخفي بيظهر باهت). زرار **إرسال إشعار لكل العملاء** (عنوان + نص).
  - **الاستفسارات:** قائمة (الأحدث أولًا، باج "جديد" لو مفيش رد)؛ الضغط يفتح الاستفسار + textarea للرد. الرد بيتحفظ في `Inquiries.reply` **وبيتعمل Notification خاص للعميلة**.
  - **قرار مهم (للمرحلة 15):** الإعلان العام = صف واحد في `Notifications` بـ `toUser='*'`؛ حالة "مقروء" بتاعته **محلية** على جهاز العميلة. الإشعارات الخاصة (ردود الاستفسارات) `toUser=<موبايل العميلة>` ومقروءها في الشيت. شاشة العميلة لازم تقرا الاتنين.
  - **Code.gs:** `adminSlider, saveSlider, deleteSlider, adminAds, saveAd, deleteAd, sendAnnouncement, adminInquiries, replyInquiry`. أي تعديل سلايدر/إعلانات بيعمل `bumpVersion_()` والأدمن بيحدّث كاشه بـ `reloadCat()`.
  - **للنشر:** الصقي `Code.gs` ← New version (مفيش صلاحيات جديدة).
  - **ناقص:** إرسال الاستفسار من العميلة (المرحلة 15)، و🔔 في الهيدر + Push.
- **الخطوة الجاية:** المرحلة 14 (الحسابات: الإيراد الشهري + صافي الربح + تفاصيل + رسم بياني أسبوع/شهر مقابل السابق والتالي). المصدر: تاب `Orders` (`total, cost, profit, status, createdAt`)؛ الأوردرات القديمة cost=0. لسه مفيش شاشة تغيّر `status` للطلبات (`/orders` placeholder) — يتقرّر في 14 أي status يتحسب في الإيراد.

- **المرحلة 14 ✅:** (`index.html` قسم "Phase 14" + `Code.gs`)
  - **Admin Hub:** كارت جديد **الحسابات** `#/hub-accounts` (أول كارت في الهب).
  - **الشاشة:** تبويب **شهري / أسبوعي** (الأسبوع بيبدأ **السبت**) + أسهم للتنقل بين الفترات (مفيش مستقبل) · رقمين كبار: **الإيراد** و**صافي الربح** · رسم بياني أعمدة (إيراد + ربح) لـ 7 فترات والفترة المختارة في النص (الضغط على أي مجموعة أو الأسهم بيحرّكها) · مقارنة **الحالية عن السابقة** و**التالية عن الحالية** (نسب ▲▼) · تفاصيل: عدد الطلبات، متوسط الطلب، الشحن المحصّل، تكلفة الخامات، هامش الربح.
  - **قرارات:** الإيراد = `subtotal` (مبيعات المنتجات **من غير الشحن**) والشحن بيتعرض لوحده؛ الربح = `subtotal − cost`؛ الطلبات اللي `status='cancelled'` مش بتتحسب (باقي الحالات بتتحسب لحد ما شاشة الطلبات تتعمل). التجميع على الكلاينت بتوقيت الجهاز.
  - **الأوردرات القديمة (cost=0):** السيرفر بيحسب لها تكلفة **تقديرية** من أسعار الخامات الحالية (`est=1`) وبتظهر ملاحظة تحت الشاشة لو في أي واحد منهم في الفترة.
  - **Code.gs:** action أدمن جديد `adminAccounts` (بيرجّع الطلبات مختصرة `{id,t,sub,ship,cost,profit,st,est}`). **للنشر:** الصقي `Code.gs` كله ← Deploy > Manage deployments > Edit > New version (مفيش صلاحيات جديدة).
  - أيقونات جديدة: `chart, chevl, chevr`. نصوص i18n ar/en جديدة (`hubAcc, acc*`).
- **الخطوة الجاية:** المرحلة 15 (حسابي + سياسة الخصوصية من الشيت + إرسال استفسار + إشعارات العميلة 🔔). تذكير: الإعلان العام `toUser='*'` ومقروءه محلي، والخاص (ردود الاستفسارات) مقروءه في الشيت؛ الشاشة لازم تقرا الاتنين. ولسه شاشة "الطلبات" (تغيير `status`) ما اتعملتش.

- **المرحلة 15 ✅:** (`index.html` قسم "Phase 15" + `Code.gs`)
  - **🔔 الإشعارات:** أيقونة جرس في الهيدر (للمسجّلين بس) فيها badge بعدد غير المقروء، بتتحدّث كل دقيقة وعند تغيير الجلسة. صفحة `#/notifications` (تحتاج دخول؛ الراوت فيه `user:true` والـ router بيحوّل للـ login) بتعرض الإعلانات العامة (`toUser='*'`، مقروءها محلي `store 'annRead'`) + الإشعارات الخاصة (ردود الاستفسارات، مقروءها في الشيت). الجديد بيتعلّم بباج، وبعد فتح الصفحة كله بيتعلّم مقروء.
  - **حسابي** `#/account`: تعديل الاسم (unique) والعنوان · تغيير الباسورد (popup) · **طلباتي** (قائمة، والضغط يفتح تفاصيل المنتجات والشحن والإجمالي) · **حذف حسابي** للعملاء بس (يطلب الباسورد؛ الطلبات بتفضل، وبيتمسح الريسيت كودز والإشعارات والاستفسارات بتاعته).
  - **سياسة الخصوصية** `#/privacy`: النص من شيت الخصوصية (A1 عربي / B1 إنجليزي) عبر action عام `privacy`، بيتخزن محليًا ويتحدّث بالخلفية.
  - **إرسال استفسار** `#/inquiry`: textarea → `sendInquiry` (حد أقصى 10 في 24 ساعة)، والرد بيوصل إشعار خاص. الزائر بيشوف رسالة تسجيل الدخول.
  - **Code.gs:** actions جديدة `updateProfile, deleteMyAccount, privacy, sendInquiry, myNotifications, readNotifications, myOrders` + helper `deleteRows_` + `CFG.PRIVACY_SHEET_ID`. **للنشر:** الصقي `Code.gs` كله ← Deploy > Manage deployments > Edit > **New version**. لو شيت الخصوصية مش في نفس حساب جوجل بتاع الـ Script لازم يكون متاح له.
  - **لسه ناقص:** Push حقيقي (مرحلة 18)، switch بين الحسابات، شاشة "الطلبات" للأدمن وتغيير `status`، badge السلة، قلب ❤️ على كروت الجريد.
- **الخطوة الجاية:** المرحلة 16 (Landscape/Desktop layout + Caching + تلميع).

- **المرحلة 16 ✅:** (`index.html` قسم CSS "6. Phase 16" + سطرين JS في `boot()`؛ `Code.gs` ما اتغيّرش)
  - **Desktop/Tablet (≥1024px):** `main` عرضه 1240px (1360 عند ≥1440). الهوم بقى عمودين: السلايدر (16:9) يمين/شمال حسب اللغة + الأقسام بجانبه (wrap)، والبحث والإعلانات والمنتجات بعرض كامل؛ لو السلايدر أو الأقسام فاضيين التاني بياخد العرض كله (`:has`). جريد المنتجات 5 أعمدة (6 عند ≥1440)، `.pgA` 6، الـ hub 4 كروت في الصف، كروت الـ auth متوسّطة بعرض 480px، والـ popup 440px.
  - **تابلت متوسط (768–1023):** كروت auth متوسّطة والـ hub 3 كروت.
  - **موبايل Landscape (`orientation:landscape` + ارتفاع ≤500px):** هيدر 52px، bottom nav أنحف (50px، أيقونة + نص جنب بعض)، popups/أفاتار/لودر أصغر، الهوم عمودين، صفحة المنتج والسلة عمودين.
  - **تلميع:** hover (رفع الكروت/الأقسام/الـ hub + zoom خفيف للسلايدر) على أجهزة الـ hover بس · `:focus-visible` للكيبورد · scrollbar رفيع · لون التحديد · `@media print` يخفي الـ chrome.
  - **Caching:** الكتالوج كان بالفعل بالـ version (`catalog` + `store`)؛ الجديد: `visibilitychange` و`online` بيعملوا re-check صامت (من غير Loader) لو عدّى أكتر من دقيقتين. وbottom nav بقى بيختفي مع الكيبورد على أجهزة اللمس بس (`pointer:coarse`) فمش بيختفي على الكمبيوتر وانت بتكتب في البحث.
  - **للنشر:** استبدلي `index.html` بس. `Code.gs` مفيش فيه تغيير.
  - **ملاحظة:** الـ layout الجديد محتاج تجربة بصرية على جهاز حقيقي/DevTools (1280×800 وموبايل مقلوب)؛ لو في صفحة بتبان مش مظبوطة قولي اسمها.
- **الخطوة الجاية:** المرحلة 16.5 (PWA: manifest بـ Blob + `sw.js` + زرار/Banner تثبيت التطبيق + popup iOS).

- **المرحلة 16.5 ✅:** (`index.html` قسم "Phase 16.5" + ملف جديد `sw.js`؛ `Code.gs` ما اتغيّرش)
  - **`PWA` module:** manifest بيتولّد بـ Blob وقت الفتح (name/short_name Moonz، `standalone`، `lang/dir` حسب اللغة، theme/background) وأيقونات 192/512 (any + maskable) + `apple-touch-icon` بيترسموا بـ canvas (حرف M ذهبي على بنفسجي غامق — **مؤقتة**، تتبدل بأيقونة اللوجو النهائية لو اتوفرت)، وميتاتاجات iOS.
  - **التثبيت:** `beforeinstallprompt` (Android/Chrome/Desktop) ← Banner بعد 4 ثواني (تأجيل أسبوع لو دوست ✕) + زرار **"ثبّتي التطبيق"** في الـ drawer. على iOS (Safari) نفس الزرار/Banner بيفتح popup خطوات Share ← Add to Home Screen. بيختفي كله لو التطبيق متثبّت (`display-mode: standalone`) أو لو الصفحة مش http(s).
  - **`sw.js`:** لازم يتحط جنب `index.html` على الـ hosting. shell offline (navigation network-first مع fallback للكاش) + stale-while-revalidate للخطوط/صور Drive/Leaflet/same-origin. الـ API (POST) مش بيتلمس. غيّري `VERSION` جوه الملف لما تحبي تجبري تحديث.
  - **ملاحظة:** من غير hosting على HTTPS (مثلاً GitHub Pages) الـ SW والتثبيت مش هيشتغلوا؛ فتح الملف محليًا (`file://`) بيتجاهلهم بدون أخطاء.
  - **للنشر:** ارفعي `index.html` + `sw.js` في نفس الفولدر.
- **الخطوة الجاية:** المرحلة 17 (GitHub + clasp + Deploy).

- **المرحلة 17 ✅:** فولدر `moonz-repo/` جاهز للرفع على GitHub (ملفات بس، الرفع والـ secrets بتتعمل من حسابك):
  - `web/` (`index.html` + `sw.js` + `.nojekyll`) ← بيتنشر على **GitHub Pages** عبر `.github/workflows/pages.yml` (Settings → Pages → Source = GitHub Actions).
  - `apps-script/` (`Code.gs` + `appsscript.json` بـ scopes: spreadsheets + drive وWeb App: Execute as Me / Anyone) ← `.github/workflows/clasp.yml` بيعمل `clasp push` ثم `clasp deploy -i <DEPLOYMENT_ID>` عشان **رابط الـ /exec ما يتغيّرش**. الـ secrets: `CLASPRC_JSON`, `SCRIPT_ID`, `DEPLOYMENT_ID`.
  - `package.json` (clasp 2.4.2 + scripts `gs:push/gs:deploy/web:serve`) و`.gitignore` (بيستبعد `.clasp.json` و`.clasprc.json`) و`README.md` بخطوات الإعداد.
  - **تحذير:** `~/.clasprc.json` فيه refresh token — يتحط في Secrets بس، مش في الـ repo. وبعد أول رفع لازم تفعّلي Apps Script API من https://script.google.com/home/usersettings.
  - لازم تتأكدي إن `CONFIG.API_URL` في `index.html` لسه نفس رابط الـ Web App (الـ deployment بيتحدّث في مكانه).
- **الخطوة الجاية:** المرحلة 18 (Android بـ Capacitor + Push).

## 12) تعليمات للحساب/الجلسة الجديدة
1. اقرا الملف ده كامل + `index.html` الحالي (لو موجود) + ارجع للمرجع ArabianSSS لو محتاج تفاصيل ستايل.
2. نفّذ **مرحلة واحدة بس** من الجدول، واتأكد إنها شغالة.
3. حدّث الجدول وقسم "Progress Log" و"المتبقي" وسلّمه تاني في آخر الرد.
4. متغيّرش القرارات اللي فوق من غير ما تسأل.
