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

## ملصق الخصوصية (App Privacy) في App Store Connect
جاوبي "نعم، التطبيق يجمع بيانات"، وبعدين اختاري هذي الأنواع. لكل نوع: **مربوط بهوية المستخدم: نعم**، **للتتبع: لا**، والغرض **App Functionality** إلا اللي مكتوب غيره.
- **Contact Info:** Email Address، Name (الاسم الظاهر).
- **User Content:** Photos or Videos، Other User Content (المنشورات والتعليقات واليوميات والمهام والملاحظات)، Emails or Text Messages (الرسائل الخاصة)، Customer Support (رسائل خدمة العملاء).
- **Identifiers:** User ID.
- **Health & Fitness:** Fitness (التمارين وشرب الماء).
- **Financial Info:** Other Financial Info (المصاريف اللي يكتبها المستخدم بنفسه).
- **Diagnostics:** Crash Data، الغرض **App Functionality** (أعطال التطبيق توصل للوحة المؤسِّسة).
- **ملاحظة سند:** كلام المستخدم مع سند ينرسل لـ Google Gemini عشان يرد. هذا داخل "Other User Content".

## التصنيف العمري (Age Rating)
جاوبي الاستبيان كذا، وآبل تحسب العمر لحالها (غالباً يطلع +13 أو +16):
- **User-Generated Content / Messaging and Chat:** نعم (منشورات عامة ورسائل بين الأصدقاء، مع بلوك وإبلاغ وفلتر كلام مسيء ولوحة المؤسِّسة للحذف).
- **Health or Wellness Topics:** نعم (سند يتكلم عن الراحة النفسية بشكل عام، ومو علاج).
- **Medical or Treatment Information:** لا.
- **عنف، محتوى جنسي، قمار، كحول ومخدرات، أسلحة:** لا (None).
- **Unrestricted Web Access:** لا.
- **Contests / Gambling:** لا.

## صور ومقاطع المنشورات
- مفعّلة (18 ديسمبر 2026): مخزن اسمه lore-life-media في دبي، والزر يظهر لما يكون VITE_MEDIA_ENABLED=true في Vercel.
- تنحفظ في **Vercel Blob** (مجاني ضمن حسابك في Vercel: 1 جيجا تخزين و10 جيجا تحميل بالشهر). لو انتهى الحد، Vercel يوقف التخزين لين يمر الشهر ولا يخصم فلوس.
- كل منشور: لين ٤ صور أو مقطع واحد ٣٠ ثانية وحجمه لين ٣٠ ميجا.
- لما ينحذف منشور أو حساب، صوره ومقاطعه تنحذف معه.

## فهرس التايم لاين (مرة وحدة)
التايم لاين العام يحمّل ٣٠ منشور كل مرة. عشان يشتغل كذا يحتاج فهرس في Firestore:
Firebase → Firestore → Indexes → Composite → Create index:
- Collection ID: `public_diaries`
- الحقول: `audience` Ascending، `createdAt` Descending
- Query scope: Collection
وبعدها Create. لين ما يجهز، التطبيق يحمّل التايم لاين بالطريقة القديمة عادي.

## النسخة الاحتياطية لقاعدة البيانات
النسخ الاحتياطي التلقائي في Firestore يحتاج خطة **Blaze** (الدفع حسب الاستخدام، يحتاج بطاقة). التكلفة على حجم البيانات، وتطبيق صغير تكلفته قليلة. لما تبين نفعّله:
Firebase → Firestore → Disaster recovery → Create schedule (يومي، يحتفظ ٧ أيام).
