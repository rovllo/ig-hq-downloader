<div align="center">

<img src="icons/128.png" width="96" alt="IG HQ Downloader">

# IG HQ Downloader

**دانلود پست، اسلاید، ریلز، استوری و هایلایت اینستاگرام با بالاترین کیفیت — همراه با همه‌ی اطلاعات پست**

A Chrome extension that downloads Instagram posts, carousels, reels, stories and highlights in the highest available quality, together with the publisher, caption and tagged people.

![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285F4?logo=googlechrome&logoColor=white)
![Version](https://img.shields.io/badge/version-2.0.1-dc2743)
![License](https://img.shields.io/badge/license-MIT-green)

[فارسی](#فارسی) · [English](#english)

</div>

---

## فارسی

### امکانات
- **بالاترین کیفیت** برای عکس و ویدیو؛ پشتیبانی از پست تکی، اسلاید (کاروسل)، ریلز، استوری و هایلایت.
- **دکمه‌ی دانلود روی هر پست** کنار آیکون Save (فید، صفحه‌ی پست، پنجره‌ی پست، ریلز) و دکمه‌ی شناور هنگام دیدن استوری.
- **اطلاعات کامل هر پست:**
  - نام منتشرکننده و همکاران (Collab)
  - کپشن کامل (مثلاً دستور پخت کنار عکس)
  - منشن‌ها و هشتگ‌های کپشن
  - افراد تگ‌شده روی **هر اسلاید** به‌صورت جداگانه، همراه مختصات تگ روی عکس
  - مکان، موسیقی، تاریخ انتشار، لینک پست، آمار لایک و کامنت
  - برای استوری: منشن‌ها، هشتگ‌ها، مکان، لینک‌ها و پست بازنشرشده
- **نوشتن اطلاعات داخل خود عکس (XMP):** منتشرکننده، کپشن، افراد داخل عکس و هشتگ‌ها در Lightroom، Adobe Bridge و Properties ویندوز دیده می‌شوند.
- **دانلود گروهی** از پروفایل، Saved، کالکشن و تگ‌شده‌ها با اسکرول خودکار.
- **حذف از ذخیره‌شده‌ها (Unsave)** بعد از دانلود کامل، یا فقط Unsave بدون دانلود.
- رد کردن پست‌های قبلاً دانلودشده، تاخیر رندوم و استراحت دوره‌ای برای ایمنی حساب.

### نصب
1. این مخزن را دانلود کن (`Code → Download ZIP`) و از حالت فشرده خارج کن.
2. در کروم به `chrome://extensions` برو و **Developer mode** را روشن کن.
3. **Load unpacked** را بزن و پوشه‌ی پروژه را انتخاب کن.
4. صفحه‌ی اینستاگرام را یک‌بار رفرش کن.

### استفاده
| کار | روش |
|---|---|
| دانلود یک پست یا ریلز | آیکون دانلود کنار Save، یا «دانلود همین پست» در پنجره‌ی افزونه |
| دانلود استوری | دکمه‌ی «دانلود این استوری» بالای صفحه |
| دانلود کل هایلایت | دکمه‌ی «دانلود کل این هایلایت» بالای صفحه |
| دانلود همه‌ی پست‌های یک صفحه | «دانلود همه‌ی پست‌های صفحه» در پنجره‌ی افزونه |
| خالی کردن Saved | در صفحه‌ی Saved: «فقط حذف از ذخیره‌شده‌ها» |

### ساختار فایل‌ها
```
Downloads/
└── IG HQ Downloader/          ← پوشه‌ی افزونه (قابل تغییر در تنظیمات)
    └── <username>/            ← با گزینه‌ی «زیرپوشه‌ی جدا برای هر کاربر»
        ├── <username>_<YYYYMMDD>_<CODE>_01.jpg
        ├── <username>_<YYYYMMDD>_<CODE>_02.mp4
        ├── <username>_<YYYYMMDD>_<CODE>.txt    ← اطلاعات خوانا
        └── <username>_<YYYYMMDD>_<CODE>.json   ← اطلاعات ساخت‌یافته
```

### Unsave چطور کار می‌کند
حذف از ذخیره‌شده‌ها مثل یک کاربر واقعی انجام می‌شود: پست باز می‌شود، دکمه‌ی Save زده و پنجره‌ی تایید Remove تایید می‌شود، بعد پست بسته می‌شود. فراخوانی مستقیم API فقط روش پشتیبان است. در دانلود گروهی، Unsave فقط روی صفحه‌ی Saved و فقط بعد از کامل شدن دانلود همان پست انجام می‌شود.

### نکته‌ها
- زبان اینستاگرام باید **English** باشد؛ شناسایی دکمه‌ها بر اساس برچسب‌های انگلیسی است.
- باید در اینستاگرام وارد حساب خودت باشی.
- از این ابزار فقط برای محتوایی استفاده کن که اجازه‌ی ذخیره‌اش را داری و به حقوق صاحبان محتوا و قوانین اینستاگرام احترام بگذار.

---

## English

### Features
- **Highest quality** photos and videos for single posts, carousels, reels, stories and highlights.
- **Download button on every post**, next to Instagram's Save icon (feed, post page, post dialog, reels), plus a floating button while viewing stories.
- **Full post information:** publisher and collaborators, full caption, caption mentions and hashtags, people tagged on **each slide** (with tag coordinates), location, music, date, link and like/comment counts. For stories: mentions, hashtags, locations, links and reshared post.
- **Metadata embedded in the image (XMP):** creator, caption, people in image and keywords, readable by Lightroom, Adobe Bridge and Windows file properties.
- **Batch download** from profiles, Saved, collections and tagged pages with automatic scrolling.
- **Unsave** after a complete download, or unsave only without downloading.
- Skips already-downloaded posts; random delays and periodic pauses to keep the account safe.

### Install
1. Download this repository (`Code → Download ZIP`) and extract it.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the project folder.
4. Reload Instagram.

### Usage
| Task | How |
|---|---|
| One post or reel | Download icon next to Save, or "download this post" in the popup |
| Story | "Download this story" button at the top of the page |
| Whole highlight | "Download this highlight" button at the top of the page |
| Every post on a page | "Download all posts on the page" in the popup |
| Empty your Saved | On the Saved page: "Unsave only" |

### Output
Files go to `Downloads/IG HQ Downloader/` (or `Downloads/IG HQ Downloader/<username>/` with the per-user option), named `<username>_<YYYYMMDD>_<CODE>[_NN].<ext>`, with a readable `.txt` and a structured `.json` next to them.

### How unsave works
It behaves like a real user: opens the post, clicks Save, confirms the Remove dialog and closes the post. A direct API call is only a fallback. In batch mode, unsave runs only on the Saved page and only after that post's files have finished downloading.

### Notes
- Instagram's interface language must be **English** (buttons are detected by their English labels).
- You must be logged in to Instagram.
- Use it only for content you are allowed to save, and respect content owners' rights and Instagram's terms.

### Project structure
| File | Role |
|---|---|
| `manifest.json` | Extension manifest (MV3) |
| `content.js` | Runs on instagram.com: API calls, metadata, buttons, batch flow, unsave |
| `background.js` | Download queue, XMP embedding, text/JSON files |
| `popup.html` / `popup.js` | Extension popup and settings |

## License
[MIT](LICENSE)
