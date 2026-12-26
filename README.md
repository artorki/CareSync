<div align="center">

# CareSync Pro (همیار سلامت خانواده)

**پلتفرم دوزبانه مدیریت، هماهنگی و پایش مراقبت از بیمار در منزل**

*A bilingual (Persian/English) dual-mode PWA for coordinating home patient care — powered by Google Apps Script, Google Sheets, and Google Drive.*

**[مشاهده نسخه زنده (حالت مستقل)](https://artorki.github.io/CareSync/)**

![Version](https://img.shields.io/badge/Backend-v3.1.0-0d9488)
![PWA Cache](https://img.shields.io/badge/PWA_Cache-v3.2-6366f1)
![Runtime](https://img.shields.io/badge/Runtime-Google_Apps_Script_V8-4285f4)
![Database](https://img.shields.io/badge/Storage-Google_Sheets_%2B_Drive-34a853)
![Languages](https://img.shields.io/badge/UI-FA_(RTL)_%7C_EN_(LTR)-f59e0b)
![Tests](https://img.shields.io/badge/Tests-11_Passing_(Node_22%2B)-10b981)

</div>

---

## معرفی

**CareSync Pro** یک وب‌اپلیکیشن پیش‌رونده (**PWA**) است که برای هماهنگی روزمره اعضای خانواده، پرستاران و پزشکان حول پرونده یک یا چند بیمار طراحی شده است. این پروژه بدون نیاز به سرور اختصاصی یا پایگاه داده پولی، به‌صورت **دوحالته (Dual-Mode)** کار می‌کند:

- **حالت مستقل (Standalone / محلی):** اجرا فقط با فایل‌های استاتیک روی هر میزبان HTTPS (مانند GitHub Pages) با ذخیره‌سازی محلی در `localStorage` مرورگر؛ مناسب برای بررسی قابلیت‌ها یا استفاده محلی.
- **حالت متصل (Connected):** اتصال به Web App مستقرشده در **Google Apps Script** (`Code.gs`) برای ذخیره‌سازی اتمیک در **Google Sheets** (۱۸ شیت شامل ۱۶ جدول دامنه به‌همراه `operations` و `audit_logs`) و نگهداری امن اسناد پزشکی در **Google Drive**، با احراز هویت پیامکی (OTP) و هشدارهای اضطراری چندکاناله (SMS و Telegram).

> **نکته:** پرونده و داده‌های حالت مستقل به‌صورت خودکار به حساب سرور منتقل نمی‌شوند.

---

## معماری سیستم

```mermaid
flowchart LR
    U["مرورگر / PWA<br/>index.html + manifest.json + sw.js"] -->|Standalone| LS["localStorage<br/>(داده محلی)"]
    U -->|Connected: POST /exec| Q["صف آفلاین متصل<br/>(وابسته به سرور و کاربر + operationId)"]
    Q --> GAS["Google Apps Script (V8)<br/>Code.gs"]
    GAS --> LOCK["LockService + Atomic batchUpdate"]
    LOCK --> GS["Google Sheets v4<br/>(۱۸ شیت)"]
    GAS --> GD["Google Drive<br/>CareSync_Vault_{patientId}"]
    GAS --> KAV["کاوه‌نگار (SMS OTP / SOS اصلی)"]
    GAS --> MP["ملی‌پیامک (SMS SOS پشتیبان)"]
    GAS <-->|sendMessage / callback_query| TG["Telegram Bot API"]
    TRG["Trigger ساعتی<br/>runHourlyInventoryAndShiftWorker"] --> GAS
```

---

## قابلیت‌های فعلی

### ماژول‌های اصلی برنامه (۸ بخش)

| بخش | شناسه نما | امکانات کلیدی |
| :--- | :--- | :--- |
| **خلاصه وضعیت امروز** | `dashboard` | نمایش وضعیت و امتیاز سلامت بیمار، آخرین علائم حیاتی، بنر فعال اورژانس، دسترسی سریع به ثبت علائم و گزارش پزشک، و مرور داروهای کم‌موجود، شیفت‌ها و نوبت‌های پیش‌رو |
| **داروها و موجودی** | `medications-inventory` | ثبت دارو و تجهیزات مصرفی، ثبت نوبت مصرف (`TAKEN`, `DELAYED`, `REFUSED_BY_PATIENT`, `MISSED`, `SKIPPED`, `REFUSED`)، محاسبه خودکار روزهای باقی‌مانده و تاریخ اتمام، تغییر نرخ مصرف روزانه در میانه دوره، صدور خودکار و غیرتکراری (Idempotent) سفارش خرید هنگام کمبود/اتمام موجودی، و شارژ موجودی با ثبت خودکار فاکتور مالی |
| **علائم حیاتی** | `vitals` | ثبت فشار سیستولیک/دیاستولیک، ضربان قلب، اکسیژن خون (`SpO₂`)، قند خون (با زمینه مانند ناشتا)، دمای بدن، تعداد تنفس، سطح درد (`0–10`) و یادداشت بالینی؛ ارزیابی آستانه‌های اختصاصی بیمار (`NORMAL` / `WARNING` / `CRITICAL`)، پیشنهاد ارسال SOS در شرایط بحرانی، و نمودار خطی روند زمانی با `Chart.js` |
| **نوبت شیفت مراقبت** | `shifts` | تولید برنامه شیفت، اعلام معذوریت و تبدیل به شیفت باز (`OPEN_NEEDS_REPLACEMENT`) بدون حذف شیفت، پذیرش رقابتی ایمن با قفل اسکریپت (`409 Conflict`)، پیشنهاد و جابه‌جایی اتمیک دوطرفه شیفت‌ها، ثبت شروع/پایان شیفت و چک‌لیست و یادداشت تحویل، و نمودار میله‌ای عدالت توزیع شیفت با `Chart.js` |
| **نوبت دکتر و ویزیت** | `appointments` | زمان‌بندی نوبت پزشک با اعتبارسنجی اجباری لجستیک (`422`) در صورت نیاز به حضور فیزیکی بیمار (روش حمل‌ونقل، ساعت حرکت و حداقل یک همراه)، تأیید همراهان، چک‌لیست تجهیزات موردنیاز، و ثبت معاینه بالینی (`clinical_assessments`) با همگام‌سازی خودکار وضعیت، امتیاز سلامت، تحرک، سطح هوشیاری و تکمیل نوبت |
| **نسخه‌ها و آزمایش‌ها** | `medical-orders` | ثبت دستورات پزشکی و آزمایش‌های مرتبط با معاینه، مدیریت اولویت و چرخه وضعیت، تعیین محل/نیاز به حضور و نکات حمل‌ونقل، و ثبت خلاصه نتایج |
| **مدارک پزشکی و هزینه‌ها** | `finance-documents` | آپلود اسناد پزشکی در پوشه اختصاصی بیمار در Google Drive (`CareSync_Vault_<patientId>`) با نام‌گذاری بدون تکرار، ثبت فاکتورهای مالی و پیگیری وضعیت بازپرداخت بیمه، محاسبه خودکار سهم مساوی و تراز اعضای خانواده (`CREDITOR` / `DEBTOR` / `SETTLED`)، و نمودار حلقه‌ای هزینه‌ها بر اساس دسته‌بندی با `Chart.js` |
| **اعضای خانواده و دسترسی** | `care-circle` | افزودن عضو با شماره موبایل (`09xxxxxxxxx`)، تنظیم دریافت هشدار SMS و Telegram برای هر عضو، مدیریت نقش و مجوزهای جزئی (RBAC)، مشاهده گزارش حسابرسی (`audit_logs` برای `CARE_ADMIN` در حالت متصل)، و پنل شبیه‌ساز دستورات ربات تلگرام محلی (`/status`, `/shift`, `/vitals`) |

### امکانات عمومی و تجربه کاربری

- **دوزبانه واقعی (`FA` / `EN`):** جابه‌جایی بین فارسی (`RTL`، تقویم شمسی و ارقام فارسی) و انگلیسی (`LTR`، تقویم میلادی و ارقام لاتین)؛ متن‌های ثبت‌شده برای بیمار بدون دستکاری حفظ می‌شوند. خطاهای API سرور نیز بر اساس پارامتر `language` بومی‌سازی می‌شوند.
- **حالت سالمندان (Senior Mode):** بزرگ‌نمایی اندازه نوشته‌ها، اعداد و کنترل‌های لمسی برای خوانایی و استفاده ساده‌تر.
- **حالت تاریک/روشن (Dark Mode):** پشتیبانی کامل از تم شب و روز.
- **گزارش رسمی خلاصه بالینی (PDF چاپی):** تولید نمای آماده چاپ/ذخیره PDF برای ارائه در مطب پزشک شامل مشخصات، بیماری‌های زمینه‌ای، حساسیت‌ها، میانگین فشار و قند، داروهای فعال و آزمایش‌ها.
- **هشدار اورژانسی SOS چندکاناله:** بنر سراسری وضعیت بحرانی، ذخیره عکس لحظه‌ای از علائم حیاتی، ارسال پیامک با مکانیزم Failover (**کاوه‌نگار ← ملی‌پیامک**)، ارسال پیام تلگرام با دکمه اینلاین تأیید رویت (`ACK_SOS`)، ثبت گزارش پذیرش به تفکیک هر گیرنده و پایان وضعیت اضطراری.
- **مدیریت چند پرونده بیمار:** ساخت و جابه‌جایی بین چند پرونده بیمار با جداسازی کامل داده‌ها در بک‌اند.
- **دانلود مستقیم فایل‌های استقرار:** دریافت `Code.gs`، `appsscript.json`، `manifest.json` و `sw.js` مستقیماً از داخل مودال «تنظیمات اتصال».
- **پشتیبانی از PWA و آفلاین:** کش کردن فایل‌های اصلی (`./`, `./index.html`, `./manifest.json`) با استراتژی *network-first* و fallback از کش، به‌همراه صف آفلاین پایدار در `localStorage` و دکمه شبیه‌سازی قطعی اینترنت و نمایش Skeleton Loading.

---

## نقش‌ها و ماتریس دسترسی پیش‌فرض (RBAC)

مقادیر زیر مطابق `DEFAULT_ROLE_PERMISSIONS` در [`Code.gs`](./Code.gs) است. نقش `CARE_ADMIN` می‌تواند مجوزهای جزئی هر عضو را در پرونده تغییر دهد.

| نقش | نوبت‌دهی (`Appointments`) | مدیریت دارو (`Meds`) | ثبت علائم (`Vitals`) | مدیریت شیفت (`Shifts`) | دسترسی مالی (`Finance`) | آپلود مدارک (`Docs`) | مسئول خرید پیش‌فرض |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `CARE_ADMIN` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `FAMILY_MEMBER` | ✅ | ✅ | ✅ | ❌ | ✅ | ✅ | ❌ |
| `NURSE` | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `PROCUREMENT_AGENT` | ❌ | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ |
| `VIEWER_DOCTOR` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |

- دسترسی به `financial_invoices`، خلاصه مالی (`invoicesSummary`) و فیلدهای هزینه در `procurement_orders` بر اساس `mayReadFinance` محدود می‌شود.
- خواندن `audit_logs` در خروجی `bootstrap` فقط برای `CARE_ADMIN` مجاز است.
- علاوه بر این ماتریس، برخی عملیات در `routeMutation` به نقش‌های مشخصی اجازه اجرا می‌دهند (مثلاً `VIEWER_DOCTOR` می‌تواند معاینه بالینی، دستور پزشکی/تغییر وضعیت آن، تغییر دوز مصرفی روزانه و تأیید SOS را انجام دهد).

---

## امنیت، هم‌زمانی و قابلیت اطمینان

- **احراز هویت OTP پیامکی:** کد ۶ رقمی یک‌بارمصرف با اعتبار ۱۲۰ ثانیه و محدودیت نرخ درخواست (`429`)، ابطال چالش پس از ۵ تلاش ناموفق، ذخیره توکن نشست به‌صورت هش‌شده (`SHA-256`) در `CacheService` با اعتبار ۴ ساعت (`14400` ثانیه)، قابلیت خروج و ابطال نشست (`logout`) و بررسی فعال‌بودن کاربر در هر درخواست.
- **حفاظت از دسترسی بین پرونده‌ها (IDOR Protection):** تمام درخواست‌های خواندن و نوشتن متصل به پرونده، عضویت کاربر احرازهویت‌شده در `care_circle_members` همان بیمار را بررسی می‌کنند.
- **تراکنش‌های اتمیک و Idempotency:** همه عملیات نوشتن با قفل سراسری `LockService.getScriptLock()` و یک فراخوانی واحد `Sheets.Spreadsheets.batchUpdate` (شامل تغییرات دامنه و رسید جدول `operations`) ثبت می‌شوند. ارسال مجدد یک `operationId` با همان داده (`digest`) بدون ثبت دوباره یا ارسال مجدد SOS پاسخ `replayed: true` برمی‌گرداند؛ ارسال همان شناسه با داده متفاوت خطای `409 Conflict` می‌دهد.
- **صف آفلاین ایمن:** صف به نشانی سرور (`/exec`) و شناسه کاربر فعال متصل است و عملیات با نتیجه نامشخص را نگه می‌دارد تا در همان نشست پس از اتصال یا پس از ورود دوباره ارسال شوند.
- **ایمنی Webhook تلگرام:** درخواست‌های `callback_query` تلگرام تنها در صورت تطابق پارامتر `secret` با `TELEGRAM_WEBHOOK_SECRET` و فعال‌بودن کاربر دارای `telegram_chat_id` پردازش می‌شوند.
- **ایمنی نمایش (XSS):** رندر داده‌های بیمار با `escapeHtml` و رنگ‌ها با `safeColor` محافظت می‌شود و فیلد `password_hash` در خروجی `publicUser` حذف می‌گردد.
- **ملاحظه مهم استقرار (`appsscript.json`):** مقدار `webapp.access` در فایل پیش‌فرض برابر `ANYONE_ANONYMOUS` است تا کلاینت مستقل بتواند درخواست‌های POST را با احراز هویت OTP/توکن اپلیکیشن ارسال کند؛ در محیط واقعی، دسترسی deployment را مطابق سیاست امنیتی خود تنظیم کنید و انتشارهای قدیمی عمومی را از سرویس خارج نمایید.

---

## ساختار مخزن

| فایل | توضیح |
| :--- | :--- |
| [`Code.gs`](./Code.gs) | بک‌اند کامل Google Apps Script (نسخه `3.1.0`): احراز هویت OTP، RBAC، ۱۸ جدول شیت، تراکنش اتمیک، Google Drive، Failover پیامک، Webhook تلگرام و Worker ساعتی |
| [`appsscript.json`](./appsscript.json) | مانیفست Apps Script (`Asia/Tehran`، `V8`، سرویس پیشرفته `Sheets v4` و scopeهای OAuth) |
| [`index.html`](./index.html) | فرانت‌اند تک‌فایلی شامل CSS تعبیه‌شده `Tailwind CSS v3.4.17`، منطق کلاینت، دوزبانه `fa/en` و کپی توکار فایل‌های استقرار (`EMBEDDED_PROJECT_FILES`) |
| [`manifest.json`](./manifest.json) | مانیفست PWA با تنظیمات `fa-IR`، `dir: rtl` و آیکون‌های SVG توکار |
| [`sw.js`](./sw.js) | Service Worker (کش نسخه `caresync-pro-pwa-v3.2`) با استراتژی *network-first* برای فایل‌های اصلی |
| [`release.test.cjs`](./release.test.cjs) | مجموعه ۱۱ آزمون خودکار ایزوله با ماژول بومی `node:test` |
| [`README.md`](./README.md) | مستندات پروژه |

**وابستگی‌های بیرونی فرانت‌اند:**
- `Chart.js 4.4.1` (از jsDelivr CDN) برای نمودارهای علائم حیاتی، عدالت شیفت و هزینه‌ها
- فونت `Vazirmatn` (از Google Fonts با fallback به `Tahoma, sans-serif`)

> **نکته برای توسعه‌دهندگان:** تست `release.test.cjs` بررسی می‌کند که محتوای `EMBEDDED_PROJECT_FILES` درون `index.html` با فایل‌های واقعی `Code.gs`، `appsscript.json`، `manifest.json` و `sw.js` روی دیسک دقیقاً همخوان باشد. پس از تغییر هر یک از این چهار فایل، نسخه توکار آن در `index.html` را نیز به‌روزرسانی کنید.

---

## نصب، استقرار و ارتقا

1. **پشتیبان‌گیری و انتقال کد بک‌اند:** از فایل Google Sheets فعلی یک نسخه پشتیبان بگیرید. فایل‌های `Code.gs` و `appsscript.json` این نسخه را در پروژه Apps Script قرار دهید. اگر پروژه به یک پروژه استاندارد Google Cloud متصل است، **Google Sheets API** را نیز در همان پروژه فعال کنید.
2. **تنظیم شناسه دیتابیس و مدیر اولیه:** در `Script Properties` مقدار `SPREADSHEET_ID` را برابر شناسه فایل Sheets قرار دهید. برای نصب تازه، `INITIAL_ADMIN_PHONE` را با قالب `09xxxxxxxxx` وارد کنید. هنگام ارتقا، شماره موبایل هر کاربر فعال باید یکتا و متعلق به خودش باشد؛ پیش از ورود، شماره‌های تکراری دعوتنامه‌ها را اصلاح کنید.
3. **پیکربندی ورود پیامکی و راه‌اندازی شمای دیتابیس:** مقادیر `KAVENEGAR_API_KEY` و `CARESYNC_OTP_TEMPLATE` (الگوی تأییدشده با یک `token` برای کد ورود) را تنظیم کنید. سپس از ویرایشگر اسکریپت تابع `setupDatabase` را اجرا کرده و مجوزها را بدهید. این تابع شیت‌های مفقود و ستون‌های تکمیلی را بدون پاک‌کردن جدول `users` موجود اضافه می‌کند (ترتیب ستون‌های موجود باید با `DB_SCHEMA` همخوان باشد).
4. **پیکربندی پیامک SOS و خط پشتیبان:** مقدار `CARESYNC_SOS_TEMPLATE` (الگوی تأییدشده با یک `token` برای شناسه هشدار) را تنظیم کنید. برای فعال‌سازی خط پشتیبان ملی‌پیامک، `MELIPAYAMAK_USERNAME`، `MELIPAYAMAK_API_KEY` (رمز وب‌سرویس) و `MELIPAYAMAK_BODY_ID` را وارد کرده و شماره موبایل و تنظیمات هشدار هر عضو را بررسی نمایید.
5. **پیکربندی ربات تلگرام (اختیاری):** `TELEGRAM_BOT_TOKEN` را تنظیم کنید و `telegram_chat_id` خصوصی تأییدشده را در ردیف کاربر ثبت کنید. برای فعال‌سازی دکمه اینلاین تأیید هشدار، مقدار تصادفی محرمانه در `TELEGRAM_WEBHOOK_SECRET` بگذارید و Webhook ربات را به نشانی انتشار با پارامتر `?secret=<TELEGRAM_WEBHOOK_SECRET>` تنظیم کنید (این نشانی محرمانه است).
6. **انتشار Web App و Trigger ساعتی:** وب‌اپ را با هویت مالک (`Execute as: Me`) منتشر کنید، سطح دسترسی deployment را متناسب با کاربران موردنظر تنظیم نمایید و انتشارهای قدیمی عمومی را از سرویس خارج کنید. همچنین یک Trigger زمان‌دار ساعتی برای تابع `runHourlyInventoryAndShiftWorker` بسازید.
7. **انتشار فرانت‌اند PWA:** فایل‌های `index.html`، `manifest.json` و `sw.js` را کنار هم روی یک میزبان HTTPS منتشر کنید. در پنجره «تنظیمات اتصال»، نشانی `/exec` را ذخیره کرده و با OTP پیامکی وارد شوید.

---

## پیکربندی `Script Properties`

| کلید | الزامی | کاربرد |
| :--- | :---: | :--- |
| `SPREADSHEET_ID` | ✅ | شناسه فایل Google Sheets پایگاه داده |
| `INITIAL_ADMIN_PHONE` | نصب تازه | شماره موبایل مدیر اولیه (`09xxxxxxxxx`) برای ایجاد/تکمیل `user-admin` |
| `KAVENEGAR_API_KEY` | ✅ (برای OTP/SMS) | کلید API سرویس کاوه‌نگار |
| `CARESYNC_OTP_TEMPLATE` | ✅ (برای OTP) | نام الگوی تأییدشده کاوه‌نگار با یک `token` برای کد ورود |
| `CARESYNC_SOS_TEMPLATE` | اختیاری | نام الگوی تأییدشده کاوه‌نگار با یک `token` برای شناسه هشدار SOS |
| `MELIPAYAMAK_USERNAME` | اختیاری | نام کاربری ملی‌پیامک (خط پشتیبان SOS) |
| `MELIPAYAMAK_API_KEY` | اختیاری | رمز وب‌سرویس ملی‌پیامک |
| `MELIPAYAMAK_BODY_ID` | اختیاری | شناسه پترن (`bodyId`) ملی‌پیامک با یک پارامتر برای شناسه هشدار |
| `TELEGRAM_BOT_TOKEN` | اختیاری | توکن ربات تلگرام جهت ارسال هشدار SOS |
| `TELEGRAM_WEBHOOK_SECRET` | اختیاری | کلید محرمانه تصادفی برای اعتبارسنجی Webhook دکمه `ACK_SOS` |

---

## مرجع کوتاه API و پایگاه داده

- **`GET /exec` یا `GET /exec?action=health`:** بررسی سلامت و دریافت `{ ok: true, version }` (سایر اکشن‌های GET خطای `405` برمی‌گردانند).
- **`POST /exec`:** دریافت بدنه JSON شامل `action`، `language` (`fa` / `en`)، `accessToken`، `patientId`، `operationId` (برای عملیات نوشتن، الگوی `^[a-zA-Z0-9-]{16,80}$`) و `payload`.
  - **احراز هویت و خواندن:** `requestOtp`، `verifyOtp`، `logout`، `bootstrap`، `invoicesSummary`، `vitalsAnalytics`
  - **Webhook تلگرام:** بدنه شامل `callback_query` به همراه پارامتر `?secret=`

<details>
<summary><strong>مشاهده فهرست کامل ۲۶ عملیات نوشتن (<code>routeMutation</code>)</strong></summary>

- **پرونده و حلقه مراقبت:** `createPatient`، `addCareCircleMember`، `updateMemberPermissions`
- **نوبت‌ها و ویزیت:** `createAppointment`، `updateAppointmentStatus`، `respondEscort`، `createClinicalAssessment`
- **نسخه و آزمایش:** `createMedicalOrder`، `updateMedicalOrderStatus`
- **دارو و تدارکات:** `createInventoryItem`، `updateInventoryRate`، `consumeInventoryItem`، `restockInventoryItem`
- **علائم حیاتی:** `logVitalSigns`
- **شیفت‌ها:** `generateShiftSchedule`، `requestShiftReplacement`، `claimShiftReplacement`، `requestMutualSwap`، `respondMutualSwap`، `submitShiftHandover`
- **اورژانس SOS:** `triggerEmergencySos`، `acknowledgeEmergencySos`، `resolveEmergencySos`
- **مدارک و مالی:** `uploadMedicalDocument`، `createFinancialInvoice`، `updateInsuranceStatus`

</details>

<details>
<summary><strong>مشاهده فهرست ۱۸ جدول <code>DB_SCHEMA</code> در Google Sheets</strong></summary>

`operations` · `users` · `patients` · `care_circle_members` · `doctor_appointments` · `appointment_escorts` · `clinical_assessments` · `medical_orders` · `inventory_items` · `medication_consumption_logs` · `procurement_orders` · `vital_sign_logs` · `emergency_alerts` · `care_shifts` · `shift_change_requests` · `medical_documents` · `financial_invoices` · `audit_logs`

</details>

---

## صف آفلاین و تحویل هشدارهای SOS

- **امنیت دستگاه و صف:** عملیات در انتظار شامل اطلاعات پرونده روی دستگاه هستند؛ بنابراین فقط از دستگاه و نمایه مرورگر مورد اعتماد استفاده کنید.
- **بررسی رکوردهای ردشده:** در پنجره «تنظیمات اتصال» می‌توانید عملیات ردشده را بازبینی کرده، دوباره تلاش کنید یا پس از تطبیق دستی حذف نمایید.
- **صف نسخه قدیمی:** صف نسخه‌های قدیمی شناسه قابل اتکا برای جلوگیری از ثبت تکراری ندارد؛ در حالت مستقل از «تنظیمات اتصال» آن را دریافت و به‌صورت دستی با داده سرور تطبیق دهید.
- **وضعیت تحویل هشدار:** پذیرش درخواست توسط سرویس‌دهنده پیامک یا تلگرام با رسیدن پیام به گوشی و رویت عضو متفاوت است. گزارش تحویل وضعیت هر گیرنده را نمایش می‌دهد (`ACCEPTED_PRIMARY`، `ACCEPTED_BACKUP`، `ACCEPTED`، `UNAVAILABLE`، `UNCONFIRMED`، `PENDING`، `ATTEMPTING`). در صورت قطع اجرای اسکریپت هنگام ارسال، نتیجه می‌تواند نامشخص بماند؛ پیش از ارسال مجدد، گزارش سرویس‌دهنده را بررسی کنید.

---

## آزمون و تایید انتشار

با **Node.js نسخه ۲۲ یا جدیدتر**، فرمان زیر را اجرا کنید:

```bash
node --test release.test.cjs
```

این مجموعه شامل **۱۱ آزمون خودکار ایزوله** است (داده و سرویس‌دهندگان به‌صورت mock شبیه‌سازی می‌شوند) که موارد زیر را پوشش می‌دهند:

1. ارسال، محدودیت نرخ، یک‌بارمصرف‌بودن و ابطال OTP برای کاربر فعال
2. ساخت بیمار، جداسازی کامل پرونده‌ها و محدودیت خواندن داده‌های مالی
3. ثبت اتمیک موجودی، لاگ مصرف و سفارش خرید با Replay یکباره
4. ثبت گزارش پاسخ سرویس‌دهندگان SOS به تفکیک گیرنده و عدم ارسال دوباره در Replay
5. وابستگی صف مرورگر به سرور و کاربر، نگهداری نوشته‌های نامشخص و ثبت برای بیمار اصلی
6. encode شدن ایمن نام بیمار در HTML و همخوانی کامل `EMBEDDED_PROJECT_FILES` با فایل‌های مخزن
7. ارتقای بدون تخریب و تکرارپذیر (`idempotent`) شمای دیتابیس
8. ابطال چالش OTP پس از ۵ تلاش ناموفق و از کار افتادن نشست کاربران غیرفعال
9. عدم تایید کاذب SOS در نبود سرویس‌دهنده و جلوگیری از بستن هشدار ناموجود
10. نمایش کامل برچسب‌ها، تاریخ‌ها و درصدها در زبان انگلیسی بدون تغییر متن بیمار
11. بومی‌سازی پیام خطای API بدون تغییر کد وضعیت یا منطق مجوزها

### چک‌لیست بررسی نهایی پیش از مراقبت واقعی

در یک انتشار آزمایشی با شماره‌ها و چت‌های واقعی انتخاب‌شده، این سناریوها را تست کنید:

- ورود پیامکی OTP و خروج از حساب
- جداسازی داده‌های دو پرونده متفاوت
- ایجاد بیمار و ثبت دوز دارو از دو دستگاه مجزا
- بازیابی و ارسال صف آفلاین پس از قطع و وصل اتصال
- دریافت واقعی پیامک/تلگرام SOS و تأیید آن از طریق دکمه اینلاین
