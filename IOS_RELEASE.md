# رفع لور على آب ستور من الجوال (بدون لابتوب)

التطبيق صار فيه مشروع آيفون أصلي داخل مجلد `ios`، وخدمة **Codemagic** تبنيه في السحابة وترفعه لآبل. كل الخطوات تقدرين تسوينها من متصفح الجوال (فعّلي "عرض موقع سطح المكتب" لو الصفحة ضاقت).

## 1. حساب مطوّر آبل (مرة وحدة)
- اشتركي في **Apple Developer Program** من developer.apple.com/programs (اشتراك سنوي مدفوع).

## 2. معرّف التطبيق في آبل
- developer.apple.com → Certificates, Identifiers & Profiles → **Identifiers** → (+) → App IDs → App.
- Bundle ID: `com.lorelife.app` (لو تبين اسم ثاني، قولي لي وأغيره في المشروع).
- من القائمة فعّلي **Sign in with Apple** واحفظي.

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
  - iOS provisioning profiles → **Fetch profiles** (لو ما طلع شي، سوّي ملف App Store لـ `com.lorelife.app` من developer.apple.com → Profiles، وبعدين Fetch).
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
- بدون عناصر المتصفح، والتنقل من الشريط السفلي.
