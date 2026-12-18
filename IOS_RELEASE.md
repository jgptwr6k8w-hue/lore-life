# رفع لور على آب ستور من الجوال (بدون لابتوب)

التطبيق صار فيه مشروع آيفون أصلي داخل مجلد `ios`، وخدمة **Codemagic** تبنيه في السحابة وترفعه لآبل. كل الخطوات تقدرين تسوينها من متصفح الجوال (فعّلي "عرض موقع سطح المكتب" لو الصفحة ضاقت).

## 1. حساب مطوّر آبل (مرة وحدة)
- اشتركي في **Apple Developer Program** من developer.apple.com/programs (اشتراك سنوي مدفوع).

## 2. معرّف التطبيق في آبل
- developer.apple.com → Certificates, Identifiers & Profiles → **Identifiers** → (+) → App IDs → App.
- Bundle ID: `com.lorelife.app` (لو تبين اسم ثاني، قولي لي وأغيره في المشروع).
- من القائمة فعّلي **Sign in with Apple** واحفظي.

## 2.5 الويدجت والإشعارات (مرة وحدة)
- developer.apple.com → Identifiers → (+) → **App Groups** → سوّي مجموعة باسم `group.com.lorelife.app`.
- افتحي معرّف `com.lorelife.app` وفعّلي **App Groups** (اختاري المجموعة) و **Push Notifications**.
- سوّي معرّف ثاني للويدجت: `com.lorelife.app.widget` وفعّلي فيه **App Groups** (نفس المجموعة).
- Keys → (+) → فعّلي **Apple Push Notifications service (APNs)** → نزّلي ملف المفتاح (.p8) واحفظي Key ID.
- في Vercel → مشروع lore-life → Settings → Environment Variables أضيفي:
  `APNS_KEY_ID` (رقم المفتاح)، `APNS_TEAM_ID` (Team ID من أعلى صفحة حسابك في آبل)، `APNS_KEY` (افتحي ملف .p8 وانسخي كل اللي فيه).
  بعدها سوّي Redeploy.

## 3. التطبيق في App Store Connect
- appstoreconnect.apple.com → Apps → (+) New App → iOS، الاسم Lore، اللغة العربية، والـ Bundle ID اللي سويتيه.
- من Users and Access → Integrations → **App Store Connect API** → سوّي مفتاح بصلاحية App Manager ونزّلي ملف المفتاح (.p8). لا ترسلينه لأحد.

## 4. Firebase
- console.firebase.google.com → مشروع لور → Authentication → Sign-in method → فعّلي **Apple**.
- Project settings → Your apps → Add app → iOS، والـ Bundle ID: `com.lorelife.app`.

## 5. Codemagic
- سجّلي في codemagic.io بحساب GitHub، وأضيفي مستودع `lore-life`.
- Team settings → Integrations → Developer Portal → أضيفي مفتاح آبل (ملف .p8 مع Issuer ID و Key ID) وسمّيه بالضبط: `Lore App Store Key`.
- Team settings → Code signing identities:
  - iOS certificates → **Generate certificate** (نوع Apple Distribution).
  - iOS provisioning profiles → **Fetch profiles** (لو ما طلع شي، سوّي ملفين App Store من developer.apple.com → Profiles: واحد لـ `com.lorelife.app` وواحد لـ `com.lorelife.app.widget`، وبعدين Fetch).
- Environment variables → مجموعة اسمها `lore_web` فيها نفس قيم Firebase اللي في Vercel:
  `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`.
- اختاري workflow اسمه **Lore iOS to TestFlight** واضغطي Start build.

## 6. التجربة والإرسال للمراجعة
- بعد ما يخلص البناء، التطبيق يوصل **TestFlight**؛ نزّلي تطبيق TestFlight وجربيه على جوالك.
- إذا كل شي تمام: App Store Connect → التطبيق → أضيفي الصور والوصف ورابط سياسة الخصوصية → Submit for Review.

## اللي داخل التطبيق
- تذكير يومي على الجوال بوقت كل موعد في جدولك.
- يشتغل ويحفظ بدون إنترنت، ويتزامن أول ما يرجع الاتصال.
- تسجيل الدخول بحساب Apple (الدخول بـ Google موجود في الموقع بس، لأن Google يمنعه داخل التطبيقات).
- اهتزاز خفيف مع كل ضغطة.
- تنبيه يومي بوقت الشغل اللي تختارينه لكل هدف.
- ويدجت للشاشة الرئيسية وشاشة القفل: أهدافك والوقت الباقي عليها بالأيام والساعات (اضغطي مطوّل على الشاشة الرئيسية ← + ← Lore).
- إشعار لما يرسل لك صديق رسالة خاصة.
- بدون عناصر المتصفح، والتنقل من الشريط السفلي.

## اللي يطلبه آب ستور وتم تجهيزه
- **حذف الحساب من داخل التطبيق:** الإعدادات ← حذف الحساب (يحذف كل البيانات والحساب نفسه).
- **رابط سياسة الخصوصية:** https://lore-life-beta.vercel.app/privacy.html (حطيه في App Store Connect ← App Privacy).
- **الأيقونة وشاشة البداية:** موجودة في المشروع (حرف L بلون لور). تقدرين تغيرينها بعدين.
- **ميزات أصلية:** تذكيرات وإشعارات، دخول Apple، اهتزاز، شغل بدون إنترنت، عشان ما ينحسب "مجرد موقع".

## نص مقترح لصفحة التطبيق
- **الاسم:** Lore
- **العنوان الفرعي:** مساحتك الآمنة ويومك المرتب
- **الفئة:** Lifestyle (ثانوية: Productivity)
- **الوصف:**
  لور مساحتك الآمنة وقطعتك المرتبة من العالم. رتّبي يومك ومهامك ومواعيدك مع تذكيرات على جوالك، اكتبي يومياتك وارسمي فيها، تابعي مصاريفك وتمارينك وأهدافك، وسولفي مع أصدقائك في رسائل لطيفة. ومعك سند، رفيق ذكي يسمعك ويساعدك ترتبين أفكارك. كل شي يشتغل حتى بدون إنترنت ويتزامن أول ما يرجع الاتصال.
- **الكلمات المفتاحية:** يوميات,مهام,مواعيد,تذكير,ملاحظات,مصاريف,أهداف,تمارين,مخطط,planner,journal
- **صور الشاشة:** صوري من جوالك وأنتي فاتحة التطبيق (من TestFlight): الرئيسية، اليوميات، المحادثات، سند. آبل تطلب صور لمقاس آيفون 6.9 إنش.

## أسئلة App Privacy في App Store Connect (للمساعدة)
- البيانات المجموعة: معلومات التواصل (البريد)، محتوى المستخدم (صور، رسائل، نصوص)، معرّفات (معرف المستخدم).
- مربوطة بهوية المستخدم: نعم. للتتبع أو الإعلانات: لا.
