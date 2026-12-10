# Fontak — Chrome Web Store Listing

نسخه بسته فروشگاه: `2.6.0` — فایل `fontak-chrome-store-v2.6.0.zip` (بدون فیلد `key`؛ Chrome Web Store آن را نمی پذیرد).

## Product details — فارسی

### Title

فونتک — فونت دلخواه برای هر سایت

### Summary

چند فونت فارسی اضافه کنید و برای هر سایت یا صفحه، فونت و جهت RTL دلخواه خود را انتخاب کنید.

### Detailed description

فونتک یک کتابخانه فونت شخصی برای مرورگر Chrome است. فونت‌های دلخواه خود را اضافه کنید و مشخص کنید هر فونت روی کدام سایت یا صفحه نمایش داده شود.

فونتک به‌صورت پیش‌فرض هیچ سایتی را تغییر نمی‌دهد. هر قانون فقط بعد از انتخاب صریح شما ساخته می‌شود و تمام فایل‌ها و تنظیمات روی دستگاه خودتان باقی می‌مانند. کلید راست چین هوشمند هم فقط تب فعلی را، تا وقتی صفحه تازه نشده، تغییر می دهد.

امکانات اصلی:

- افزودن هم‌زمان چند فونت با فرمت‌های WOFF2، WOFF، TTF و OTF
- انتخاب فونت متفاوت برای هر سایت یا URL
- اجرای قانون روی کل دامنه یا فقط یک صفحه مشخص
- تغییر فونت فقط برای نویسه‌های فارسی، عربی و اردو
- حفظ فونت زبان‌های دیگر، آیکون‌ها و قطعه‌های کد
- پشتیبانی از Shadow DOM باز و iframe ها، حتی iframe هایی که از دامنه دیگری لود می شوند (مثل صفحه های ساخته شده داخل چت)
- فونت های داخلی وزیرمتن و دستخط، آماده استفاده بدون بارگذاری فایل
- راست چین هوشمند فقط برای بلوک های فارسی با کلید `Option+R` و افکت های شیشه و ماتریکس
- فونت انگلیسی جدا، اندازه جدا برای حروف فارسی و تم شب
- اعمال زنده و بدون Reload با پردازش غیرمسدودکننده در Gmail و برنامه‌های وب پویا
- توقف موقت تمام قوانین با یک کلید
- دسترسی اختیاری یک‌باره به همه سایت‌ها برای حذف درخواست‌های تکراری مجوز
- ذخیره کاملاً محلی، بدون حساب کاربری، تبلیغات، Analytics یا ارسال داده

محدودیت‌های Chrome:

افزونه‌ها روی صفحه‌های داخلی chrome://، فروشگاه Chrome و متن‌های رسم‌شده داخل Canvas یا تصویر اجرا نمی‌شوند.

### Category

Accessibility

### Language

Persian / فارسی

## Product details — English

### Title

Fontak — Custom Fonts per Website

### Summary

Assign your own Persian, Arabic, or Urdu fonts and optional RTL layout to selected websites and pages.

### Detailed description

Fontak is a local font library for Chrome. Import your own font files and choose exactly which website or page should use each font.

Fontak does not modify every website by default. A rule is created only after the user explicitly selects a font and adds the current website or page. Fonts, rules, and preferences remain on the user's device. The smart right-align shortcut only changes the current tab until it is reloaded.

Key features:

- Import multiple WOFF2, WOFF, TTF, or OTF font files
- Assign a different font to each website or page URL
- Apply a rule to an entire domain or one specific page
- Replace only Persian, Arabic, and Urdu Unicode characters
- Preserve fonts used by other languages, icons, and code blocks
- Support open Shadow DOM and iframes, including embedded frames loaded from another domain (e.g. pages rendered inside AI chat apps)
- Bundled Vazirmatn and Dastkhat fonts, ready to use without importing a file
- Smart right-align for Persian blocks only, with an Option+R shortcut and glass or matrix effects
- Separate Latin font, Persian size control, and dark theme
- Apply changes live without a reload using non-blocking processing on Gmail and dynamic web apps
- Pause every saved rule with one switch
- Optionally grant all-sites access once to avoid future per-site permission prompts
- No account, advertising, analytics, telemetry, or external data transfer

Chrome does not allow extensions to modify internal chrome:// pages, the Chrome Web Store, or text rendered inside images and Canvas elements.

Users are responsible for importing only font files they are licensed to use. Imported fonts are not published or transferred to the developer.

## Privacy practices

### Single purpose description

Fontak lets users apply locally imported font files and optional RTL styling only to websites or page URLs that they explicitly select.

### Permission justification — storage

Required to save extension preferences, font metadata, and the website or page rules explicitly created by the user.

### Permission justification — unlimitedStorage

Required because users can import multiple font files, and their combined local size may exceed Chrome's standard extension storage quota. Font data remains on the user's device.

### Permission justification — activeTab

Required to read the active tab's URL only when the user opens Fontak, so the popup can display and add the current website or page. Access is temporary and begins with the user's explicit action. It is also used when the user presses Fontak's smart-direction keyboard shortcut (Option+R by default): only then is the content script injected into that one tab to right-align Persian blocks, until the page is reloaded.

### Permission justification — scripting

Required to inject Fontak's packaged font and optional RTL scripts into a website only after the user has explicitly granted access to that origin. Fontak does not download or execute remote code.

### Web accessible resource

Only the bundled Dastkhat font file (`assets/DastkhatBar-Variable.woff2`) is exposed, with `use_dynamic_url`, so the on-page confirmation toast can use Fontak's own font.

### Permission justification — optional host access

By default, Fontak requests access to one `http://` or `https://` origin only when the user clicks the activation button for that website. Users may alternatively enable an explicit one-time all-sites permission from Fontak's settings to avoid future per-site prompts. Even with that optional grant, Fontak modifies only websites or pages that the user saves as rules. If the saved page embeds iframes from another origin (for example, chat apps that render generated pages on a separate preview domain), Fontak includes those frame origins in the same user-initiated permission request so the font also applies inside them. Blanket access is never requested during installation.

### Data-use declaration

- Declare **Web browsing activity** because Fontak reads the current page URL to match user-created local rules.
- State that this data is used only for the user-facing font rule feature.
- State that URLs, font files, and settings are stored locally and are never transmitted, sold, shared, used for advertising, or accessed by the developer.
- Do not declare page content, form data, authentication data, financial data, personal communications, location, or health information; Fontak does not collect them.
- Complete every Limited Use certification truthfully.

### Privacy policy URL

`https://goodrich347.github.io/fontak/PRIVACY.html`

## Distribution

- Visibility: **Public**
- Regions: **All regions**
- Pricing: **Free**
- Mature content: **No**

## Optional URLs

- Homepage: `https://github.com/Goodrich347/fontak`
- Support: `https://github.com/Goodrich347/fontak/issues`
- Privacy: `https://goodrich347.github.io/fontak/PRIVACY.html`

## Test instructions for reviewer

1. Open any regular `https://` webpage.
2. Open Fontak. The bundled Vazirmatn and Dastkhat fonts are already available; optionally import any local TTF, OTF, WOFF, or WOFF2 font from the Fonts tab.
3. A Persian test sentence: سلام دنیا، این یک متن آزمایشی است.
4. On the Current Site tab, select a font, choose Entire Site or This Page Only, and save the rule.
5. Confirm that the selected page uses the imported font.
6. Enable the Persian/Arabic/Urdu-only option and verify that Latin characters retain their original font.
7. Enable RTL and confirm that the saved page direction becomes right-to-left.
8. Remove the rule and confirm that the page returns to its original styles.

No account or test credentials are required.

## GitHub repository

- Repository name: `fontak`
- Description: `A local-first Chrome extension for assigning custom Persian, Arabic and Urdu fonts to selected websites.`
- Visibility: Public
- Suggested topics: `chrome-extension`, `persian-font`, `arabic-font`, `urdu-font`, `rtl`, `manifest-v3`, `accessibility`

## Release

- Tag: `v2.5.4`
- Title: `Fontak v2.5.4 — Fonts inside cross-origin iframes (muse.ai pages)`
- Release notes: see `CHANGELOG.md` and the GitHub release.
