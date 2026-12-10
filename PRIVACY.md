# Fontak Privacy Policy | سیاست حریم خصوصی فونتک

**Effective date / تاریخ اجرا:** 2026-12-05

## English

Fontak is a local-only Chrome extension that lets users apply their own font files and optional right-to-left layout rules to websites they explicitly select.

### Data handled by the extension

Fontak stores the following information locally in the user's Chrome profile:

- Font files that the user explicitly imports.
- Extension preferences, including RTL and script-selection settings.
- Website hostnames or page paths that the user explicitly adds, together with the selected font for each rule.
- Website domains of embedded frames (iframes) found on pages that already have a user-created rule, so the font can also be applied inside those frames.

Fontak uses the current page URL only to determine whether a user-created rule should be applied. On pages that have a rule, Fontak checks page text locally, inside the browser, only to detect Persian, Arabic, and Urdu characters so it can apply the font to them. This includes text the user types into text fields and editors, so the font also applies while typing. This text is never stored, copied, logged, or transmitted. Fontak does not read password fields, cookies, browsing history, or authentication data.

### Data transmission and sharing

Fontak has no developer-operated server, analytics, advertising, tracking, or telemetry. The extension does not transmit, sell, rent, or share user data with the developer or any third party. Uploaded fonts and saved rules remain on the user's device.

### Data retention and deletion

Data remains in the local Chrome profile until the user deletes a font or website rule, clears the extension's storage, or uninstalls Fontak.

### Permissions

- `storage`: saves preferences, font metadata, and website rules locally.
- `unlimitedStorage`: allows users to keep multiple local font files without the standard extension storage quota interrupting the feature.
- Website access: applies the selected font and RTL styles to websites. Fontak only changes a page when the user has created a matching rule, or when the user presses the smart-direction keyboard shortcut (Option+R by default) on the current tab. The shortcut uses Chrome's activeTab permission, affects only that tab until it is reloaded, and reads page text locally only to find Persian, Arabic, and Urdu blocks to right-align.

### Changes

Material changes to this policy will be published in this document and reflected by a new effective date.

### Contact

Privacy questions can be submitted through the [Fontak issue tracker](https://github.com/Goodrich347/fontak/issues).

---

## فارسی

فونتک یک افزونه کاملاً محلی برای Chrome است که به کاربر اجازه می‌دهد فایل‌های فونت شخصی و تنظیم اختیاری راست‌به‌چپ را فقط روی سایت‌هایی اعمال کند که خودش انتخاب کرده است.

### داده‌هایی که افزونه پردازش می‌کند

فونتک موارد زیر را فقط در پروفایل محلی Chrome کاربر ذخیره می‌کند:

- فایل‌های فونتی که کاربر شخصاً وارد می‌کند؛
- تنظیمات افزونه مانند RTL و انتخاب محدوده نویسه‌ها؛
- نام دامنه یا مسیر صفحه‌هایی که کاربر شخصاً اضافه کرده است و فونت انتخاب‌شده برای هر قانون؛
- دامنه قاب های داخلی (iframe) صفحه هایی که کاربر برایشان قانون ساخته است، تا فونت داخل آن قاب ها هم اعمال شود.

فونتک URL صفحه فعلی را فقط برای تشخیص قانون ساخته شده توسط کاربر بررسی می کند. در صفحه هایی که قانون دارند، فونتک متن صفحه را فقط به صورت محلی و داخل مرورگر بررسی می کند تا حروف فارسی، عربی و اردو را پیدا کند و فونت را روی آن ها اعمال کند. این بررسی شامل متنی هم می شود که کاربر در کادرهای متن و ویرایشگرها تایپ می کند، تا فونت هنگام تایپ هم اعمال شود. این متن هرگز ذخیره، کپی، ثبت یا ارسال نمی شود. علاوه بر این، وقتی کاربر کلید میانبر راست چین هوشمند (پیش فرض `Option+R`) را روی تب فعلی می زند، فونتک با مجوز `activeTab` فقط همان تب را تا زمان تازه شدن صفحه تغییر می دهد و متن صفحه را فقط به صورت محلی بررسی می کند تا بلوک های فارسی، عربی و اردو را راست چین کند. فونتک فیلدهای رمز عبور، Cookie ها، تاریخچه مرور یا اطلاعات ورود را نمی خواند.

### انتقال و اشتراک‌گذاری داده

فونتک هیچ سرور، Analytics، تبلیغات، Tracking یا Telemetry متعلق به توسعه‌دهنده ندارد. هیچ داده‌ای برای توسعه‌دهنده یا شخص ثالث ارسال، فروخته یا به اشتراک گذاشته نمی‌شود. فونت‌ها و قوانین ذخیره‌شده روی دستگاه کاربر باقی می‌مانند.

### نگهداری و حذف

داده‌ها تا زمانی در پروفایل محلی Chrome باقی می‌مانند که کاربر فونت یا قانون سایت را حذف کند، فضای ذخیره افزونه را پاک کند یا فونتک را Uninstall کند.

### تماس

پرسش‌های مربوط به حریم خصوصی را در [بخش Issues فونتک](https://github.com/Goodrich347/fontak/issues) ثبت کنید. اطلاعات خصوصی را در Issue عمومی ننویسید.
