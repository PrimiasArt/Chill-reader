# CONTEXT — Chill Reader

> Tài liệu gom toàn bộ ngữ cảnh kỹ thuật của dự án **Chill Reader**: mục tiêu, kiến trúc, cấu trúc mã nguồn, API, cơ chế TTS chạy nền Android, đồng bộ đa thiết bị, quy trình build/test/release và lịch sử phiên bản. Dùng làm "bộ nhớ" đầy đủ khi tiếp tục phát triển hoặc bàn giao phiên làm việc mới (cho người hoặc AI).
> - **Cập nhật lần cuối**: `2026-12-24`
> - **Phiên bản hiện tại**: `v1.0.57` (`versionCode: 157`)
> - **Commit cơ sở**: `d8aa31e`
> - **Production Web & API (Vercel)**: `https://chill-reader.vercel.app`

---

## 1. Mục tiêu sản phẩm

- Ứng dụng **đọc truyện chữ & nghe Audio (Text-to-Speech)** cá nhân đa nền tảng (Web/PWA trên PC/Mobile + ứng dụng Android APK đóng gói qua Capacitor), **không quảng cáo, không thu phí**.
- **Ưu tiên trải nghiệm Offline 100% & Nghe tắt màn hình ổn định trên Android**: đọc/nghe không cần mạng với giọng native thiết bị hoặc kho audio tải trước, chạy nền bền bỉ khi khóa màn hình kể cả trên các OEM ROM hay giết tiến trình nền.
- **Đa nguồn nội dung**: nạp file cục bộ (`.TXT`, `.EPUB`, `.PDF`, Comic/Manga `.CBZ/.CBR/.ZIP`, chụp ảnh OCR bằng Gemini Vision) và khám phá/cào truyện trực tuyến đa nguồn kèm kiểm tra & vá chương thiếu.
- **Đồng bộ xuyên thiết bị**: đồng bộ tiến độ đọc/nghe 2 chiều (Supabase / Firebase) và chuyển tiếp vị trí tức thì giữa Web và App Android, kèm sao lưu cục bộ 1 chạm bằng gói `.chillvault`.

---

## 2. Thông tin Repo & Hạ tầng

| Mục | Giá trị |
| :--- | :--- |
| Repo GitHub | `PrimiasArt/Chill-reader` (`origin`: `https://github.com/PrimiasArt/Chill-reader.git`) |
| Nhánh chính | `main` |
| Web & Serverless API | Vercel (`https://chill-reader.vercel.app`, region `sin1`, cấu hình tại `vercel.json`) |
| Android App ID | `com.chillreader.app` (`Chill Reader`, `capacitor.config.json`) |
| Bản phát hành APK | GitHub Releases: tag `vX.Y.Z` (Latest) & `android-apk-latest`, gồm `ChillReader-vX.Y.Z.apk`, `ChillReader-v1.0.apk`, `version.json` |
| Workspace local | `D:\PJ\Project\Chill Reader` |
| Chỉ mục mã nguồn AI | `.chill/INDEX.md` (git-ignored, tự cập nhật — luôn tra trước khi đọc file lớn) |
| Ngữ cảnh phiên chat | `overview_context.md` (tự sinh theo phiên làm việc, không phải tài liệu kiến trúc `context.md`) |

---

## 3. Tech Stack & Phiên bản chính xác

| Tầng | Công nghệ & Phiên bản | Vai trò |
| :--- | :--- | :--- |
| **Frontend UI** | React `19.2.8` + TypeScript `~6.0.2` + Tailwind CSS `4.3.3` (`@tailwindcss/vite`) + `lucide-react` `1.55.0` | Giao diện đọc sách, kệ gỗ Boutique, trình phát TTS, khám phá feed, cài đặt |
| **Bundler & Dev** | Vite `8.3.0` (cổng dev `3000`, có middleware giả lập `/api/crawler` & `/api/tts`) | Build SPA với `manualChunks` (`pdfjs`, `lucide`, `db-vendor`, `react-vendor`) |
| **Lưu trữ Offline** | Dexie `4.4.6` (IndexedDB `ChillReaderDB` schema v3) | Lưu truyện, tách riêng metadata chương & nội dung chương, ghi chú, cache audio LRU |
| **Mobile Native** | Capacitor `8.5.3` (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`) + Java 21 / Gradle | Đóng gói Android APK, cầu nối `AndroidMediaBridge` và `MediaPlaybackService` |
| **Serverless API** | Vercel Functions (`api/crawler.js`, `api/tts.js`) + `edge-tts-universal` `1.4.0` | Feed/tìm kiếm/cào truyện đa nguồn & tạo audio TTS trực tuyến (Google / Edge Neural) |
| **Parser & Export** | `jszip` `3.10.2`, `pdfjs-dist` `6.4.299` | Đọc `.EPUB`, `.PDF`, `.CBZ/.CBR/.ZIP`, xuất `.EPUB` và sao lưu `.chillvault` |
| **Cloud Sync** | `@supabase/supabase-js` `2.117.3` + Firebase REST support | Đồng bộ tủ sách/tiến độ đa thiết bị & chuyển tiếp vị trí tức thì |
| **Chất lượng mã** | `oxlint` `1.81.0` + `node:test` (`tests/*.test.mjs`) + JUnit (`MediaPlaybackServiceLogicTest.java`) | Lint nhanh và kiểm thử đơn vị Frontend/Logic/Android |

---

## 4. Kiến trúc tổng thể

```text
Web / PWA / Capacitor WebView (React 19 + TypeScript + Tailwind v4)
   │
   ├── IndexedDB (Dexie: ChillReaderDB v3)
   │     stories | chapters (metadata) | chapterContents (text) | storyNotes | offlineAudioCache (LRU) | settings
   │
   ├── Vercel Serverless API (apiConfig.ts → https://chill-reader.vercel.app trên Native/Local, relative trên Vercel)
   │     ├── /api/crawler  ── Feed trực tuyến (WeTruyen) + Search/Detail/Chapter/Batch 5 nguồn truyện
   │     └── /api/tts      ── Google Translate TTS & Microsoft Edge Neural TTS (edge-tts-universal)
   │
   ├── Android Native Bridge (khi chạy trong APK)
   │     ├── MainActivity.java (AndroidMediaBridge JS↔Java, APK self-updater, Battery exemption, KeepScreenOn)
   │     └── MediaPlaybackService.java (Foreground Service, MediaSession, WAV MediaPlayer + WakeLock,
   │                                    44.1kHz Silent AudioTrack, hàng đợi chương tự chạy bằng Java)
   │
   ├── Cloud Sync & Backup
   │     ├── Supabase / Firebase (supabaseSync.ts) + Instant Position Handoff (QuickSyncModal)
   │     └── ChillVault (.chillvault JSON/ZIP) + EPUB Export
   │
   └── AI & Tiện ích
         ├── Google Gemini API (Tóm tắt chương, Recap, Trợ lý đồng hành chống spoil, Camera OCR)
         └── GitHub Releases Auto-Updater (public/version.json + appUpdater.ts)
```

---

## 5. Cấu trúc thư mục & Mô-đun chính

```text
Chill Reader/
├── .github/workflows/build-apk.yml   # CI/CD build Android Debug APK & phát hành GitHub Release
├── api/
│   ├── crawler.js                    # Serverless crawler đa nguồn + live feed + batch fetch
│   └── tts.js                        # Serverless TTS (Google TTS + Microsoft Edge Neural)
├── android/app/src/main/java/com/chillreader/app/
│   ├── MainActivity.java             # WebView host, AndroidMediaBridge, quản lý quyền pin & tự cập nhật APK
│   └── MediaPlaybackService.java     # Foreground Audio Service, MediaSession, WAV TTS nền & hàng đợi chương Java
├── android/app/src/test/java/com/chillreader/app/
│   └── MediaPlaybackServiceLogicTest.java  # Unit test logic hàng đợi câu, utteranceId & watchdog Android
├── public/
│   └── version.json                  # Nguồn chuẩn versionName/versionCode/downloadUrl/releaseNotes cho Updater & CI
├── src/
│   ├── App.tsx                       # Shell ứng dụng, điều phối thư viện, trình đọc, TTS & đồng bộ
│   ├── types/index.ts                # Kiểu dữ liệu Story, Chapter, ReaderSettings, TTSSettings, CrawlSearchResult
│   ├── components/
│   │   ├── LibraryView.tsx           # Trang chủ Tủ sách (Lưới / Kệ gỗ Boutique, Hero đọc tiếp, dải Feed trực tuyến)
│   │   ├── ReaderView.tsx            # Trình đọc liên tục nguyên chương (Bionic, Ruler, Warmth, Comic, TOC ảo)
│   │   ├── TTSPlayerBar.tsx          # Mini-player dạng viên nang & bảng điều khiển nghe audio
│   │   ├── CrawlView.tsx             # Tab Khám phá: Feed phân trang (6 danh mục), tìm kiếm đa nguồn & tải chương
│   │   ├── SettingsView.tsx          # Cài đặt đọc, TTS, quy tắc phát âm, Gemini AI, Cloud Sync & cập nhật app
│   │   ├── ImportModal.tsx           # Nạp TXT/EPUB/PDF/Comic & chụp ảnh OCR bằng Gemini Vision
│   │   ├── StoryIntegrityModal.tsx   # Kiểm tra chương thiếu/lỗi, đổi nguồn & vá chương tự động
│   │   ├── QuickSyncModal.tsx        # Đồng bộ & truyền vị trí đọc/nghe tức thì giữa Web và App
│   │   ├── OfflineAudioModal.tsx     # Tải trước audio offline theo lô (1/3/5/10 chương)
│   │   ├── StoryAiCompanionModal.tsx # Trợ lý AI hỏi đáp cốt truyện chống spoil theo chương hiện tại
│   │   ├── AISummaryModal.tsx        # Tóm tắt chương & Recap toàn bộ truyện đã đọc
│   │   ├── StoryNotesDrawer.tsx      # Sổ ghi chú nhân vật / cảnh giới / lore theo từng truyện
│   │   ├── HanVietModal.tsx          # Tra cứu từ điển Hán-Việt tích hợp
│   │   ├── QuoteCardModal.tsx        # Tạo thẻ trích dẫn đẹp từ đoạn văn
│   │   ├── ReadingStatsModal.tsx     # Thống kê thời gian & thói quen đọc
│   │   ├── UpdateModal.tsx           # Thông báo & tải/cài bản cập nhật APK trong app
│   │   └── Header.tsx / BottomNav.tsx
│   └── services/
│       ├── db.ts                     # Dexie IndexedDB (ChillReaderDB v3) & cài đặt mặc định
│       ├── apiConfig.ts              # Định tuyến API base (Native/Local → Vercel, Vercel Web → relative)
│       ├── appUpdater.ts             # Kiểm tra version.json/Releases & điều khiển tải cài APK
│       ├── crawler/index.ts          # Client gọi /api/crawler (5 nguồn + 6 danh mục feed + fallback offline)
│       ├── integrity/storyIntegrityService.ts  # Phân tích chương thiếu/hỏng & tìm nguồn thay thế
│       ├── sync/supabaseSync.ts      # Đồng bộ Supabase/Firebase, chuẩn hóa tên truyện chéo nguồn, pairing/handoff
│       ├── ai/geminiSummary.ts       # Gọi Gemini API, chọn model động, tóm tắt, recap, companion & OCR
│       ├── tts/
│       │   ├── ttsEngine.ts          # Lõi điều phối TTS (native/google/ai/browser), auto-next chapter, đọc tên chương
│       │   ├── pronunciation.ts      # Bộ quy tắc sửa phát âm tiếng Việt/Hán-Việt tùy biến
│       │   ├── dialogueDetector.ts   # Phân tách lời thoại & giới tính cho Multi-Voice AI Drama
│       │   ├── ambientAudio.ts       # Âm thanh nền (chuông xoay 432Hz/528Hz, thư viện, mưa...) & lật trang
│       │   └── shakeDetector.ts      # Lắc điện thoại để thao tác nhanh khi nghe
│       ├── parser/                   # txtParser.ts, epubParser.ts, pdfParser.ts, comicParser.ts
│       ├── backup/vaultService.ts    # Xuất/nhập toàn bộ dữ liệu offline (.chillvault)
│       ├── export/epubExport.ts      # Xuất truyện sang file .EPUB
│       ├── dictionary/hanVietDict.ts # Từ điển Hán-Việt cục bộ
│       ├── reader/bionicReader.ts    # Thuật toán in đậm tiền tố Bionic Reading
│       └── stats/readingStatsService.ts
├── tests/                            # 8 suite unit test (node --test tests/*.test.mjs)
├── capacitor.config.json
├── vercel.json
└── vite.config.ts
```

---

## 6. Các phân hệ kỹ thuật cốt lõi & Quy tắc bất biến

### 6.1. Cơ sở dữ liệu Offline (`src/services/db.ts`)
- `ChillReaderDB` (Dexie v3) tách bảng `chapters` (chỉ giữ metadata nhẹ cho mục lục) và `chapterContents` (chứa nội dung văn bản đầy đủ) để tránh tràn RAM khi mở truyện dài hàng nghìn chương.
- `offlineAudioCache` lưu `Blob` theo khóa `${storyId}_${chapterNumber}_${sentenceIndex}` có chỉ mục `lastAccessedAt` để dọn dẹp theo cơ chế LRU.

### 6.2. Hệ thống Audio TTS & Chạy nền Android
- **Mặc định offline-first**: `DEFAULT_TTS_SETTINGS` dùng `engine: 'native'`, `voiceURI: 'native:android'` (mặc định ưu tiên giọng nữ từ v1.0.52), đồng thời hỗ trợ giọng offline chuẩn trên cả bản web (v1.0.51), Google TTS và Microsoft Edge Neural qua `/api/tts`.
- **Chống tắt tiếng khi khóa màn hình Android (v1.0.54)**:
  - Trên Android, `MediaPlaybackService.java` tổng hợp trước câu đọc ra file WAV và phát bằng `MediaPlayer` kết hợp `WakeLock`, `44.1kHz` silent `AudioTrack`, `MediaSession` (điều khiển màn hình khóa/Bluetooth), xử lý `AudioFocus` và tạm dừng khi có cuộc gọi/báo thức.
  - Hàng đợi chương kế tiếp (`setUpcomingChaptersQueue`) được đẩy xuống Java và lưu đĩa để dịch vụ tự chuyển chương ngay cả khi WebView bị đóng băng lúc tắt màn hình.
- **Đọc liền mạch nguyên chương**: từ v1.0.49 đã bỏ phân trang bên trong chương (chỉ cuộn liên tục toàn chương) và từ v1.0.50 `ttsEngine.ts` tự chuyển sang chương tiếp theo trực tiếp, kèm đọc tên chương (v1.0.53) để tránh đứng tiếng ở cuối chương.

### 6.3. Crawler đa nguồn, Feed trực tuyến & Kiểm tra toàn vẹn
- **5 nguồn hỗ trợ** (`CRAWLER_SOURCES`): `truyenfull`, `truyenhoan`, `metruyenchu`, `wetruyen`, `hh3d` (và `all` quét song song).
- **Endpoint `/api/crawler`**:
  - `GET ?action=feed&type=<updated|hot|new|light-novel|di-gioi|full>&page=<n>`: lấy feed trực tiếp từ WeTruyen, cache CDN `s-maxage=300, stale-while-revalidate=600`.
  - `GET ?action=search&q=...&source=...`
  - `GET ?action=detail&url=...`
  - `GET ?action=chapter&url=...`
  - `POST ?action=batch` với body `{ urls: string[] }`
- `storyIntegrityService.ts` + `StoryIntegrityModal.tsx` quét chương thiếu/rỗng/hỏng, tự tìm nguồn thay thế và vá trực tiếp vào truyện trong thư viện.

### 6.4. Đồng bộ Cloud & Chuyển tiếp tức thì (`supabaseSync.ts`)
- Hỗ trợ 2 backend Cloud: **Supabase** (bảng `user_stories` + chương) và **Firebase**.
- Dùng `normalizeStoryTitleKey(title)` để ghép khớp truyện cùng tên nhưng cào từ các nguồn khác nhau giữa Web và App Android.
- Hỗ trợ mã ghép đôi cấu hình (`generatePairingCode`) và mã vị trí tức thì (`generatePositionCode` / `parsePositionCode`) trong `QuickSyncModal.tsx`.

### 6.5. Định tuyến API (`src/services/apiConfig.ts`)
- Khi chạy trong **Capacitor Native APK**, trên **`localhost`**, hoặc domain ngoài Vercel: `getApiBase()` tự động trỏ tới `https://chill-reader.vercel.app`.
- Khi chạy trực tiếp trên domain `*.vercel.app`: trả về `''` (gọi relative path `/api/*`).
- Trong `vite.config.ts` vẫn có plugin `local-crawler-api` cho phép gọi trực tiếp `/api/crawler` và `/api/tts` khi test cục bộ bằng `vite`.

---

## 7. Quy trình Phát triển, Kiểm thử, Build & Release

### 7.1. Lệnh thường dùng
```powershell
npm run dev          # Chạy Vite dev server tại http://localhost:3000 (kèm middleware /api/*)
npm run build        # Kiểm tra TypeScript (tsc -b) + build Vite ra dist/
npm run lint         # Chạy oxlint
npm test             # Chạy 8 suite kiểm thử Node (node --test tests/*.test.mjs)
npm run cap:build    # Build web + đồng bộ sang dự án Android (npx cap sync android)
npm run cap:open     # Mở dự án Android trong Android Studio
```

### 7.2. Quy trình nâng phiên bản & CI/CD GitHub Actions
1. Khi phát hành bản mới, **cập nhật đồng bộ 2 file**:
   - `package.json` → trường `"version"` (ví dụ `"1.0.57"`).
   - `public/version.json` → `"versionName"`, `"versionCode"` (tăng +1), `"buildTime"`, `"downloadUrl"`, `"releaseNotes"`.
2. Workflow `.github/workflows/build-apk.yml` chạy tự động trên **mọi lần `push` vào nhánh `main`** (hoặc `workflow_dispatch`):
   - Dùng Node 22 + Java 21 (`temurin`), chạy `npm install` → `npm run build` → `npx cap sync android` → `./gradlew :app:assembleDebug`.
   - Tự tạo/cập nhật GitHub Release tag `v<versionName>` (đặt làm `Latest`) và tag `android-apk-latest` với 3 assets: `ChillReader-v1.0.apk`, `ChillReader-v<versionName>.apk`, `version.json`.
   - **Lưu ý quan trọng**: Nếu commit **chỉ sửa tài liệu** (như `context.md`, `README.md`) và không muốn kích hoạt build lại/ghi đè APK trên Release hiện tại, thêm **`[skip ci]`** vào cuối commit message.
3. Trong môi trường Windows PowerShell 5.1: dùng `;` thay cho `&&`, và chạy git không tương tác với `$env:GCM_INTERACTIVE="never"; $env:GIT_TERMINAL_PROMPT="0"`.

---

## 8. Lịch sử phiên bản gần đây

| Phiên bản | Commit | Thay đổi chính |
| :--- | :--- | :--- |
| **v1.0.57** | *(commit phát hành)* | Trình cập nhật trong app: chặn tải trùng, tên file APK riêng mỗi lần tải, kiểm tra dung lượng/CRC/package/versionCode trước khi cài (`MainActivity.java`, `appUpdater.ts`) |
| **v1.0.56** | `92b75a3` | Giao diện Tiên Hiệp "Mặc Ngọc" (`src/xianxia.css`, `InkBackdrop.tsx`, `uiTheme.ts`), cảnh giới theo tiến độ đọc, nền đọc Giấy Tuyên & Thủy Mặc, tùy chọn về giao diện Cổ điển |
| **v1.0.55** | `d8aa31e` | Feed trực tuyến (`updated`, `hot`, `new`, `light-novel`, `di-gioi`, `full`) qua `/api/crawler?action=feed`, tab Khám phá phân trang, dải feed trên Trang chủ |
| **v1.0.54** | `b680313` | Sửa lỗi dừng audio khi tắt màn hình Android bằng pre-load bridge, phát WAV qua `MediaPlayer` + `WakeLock`, hàng đợi chương tự chạy trong Java |
| **v1.0.53** | `04b0762` | Crawler đa nguồn chuẩn, kiểm tra & vá chương thiếu (`StoryIntegrityModal`), đọc tên chương khi nghe, đồng bộ tức thì web ↔ app |
| **v1.0.52** | `3768d6c` | Sửa lỗi mất giao diện khi nghe, mặc định giọng nữ, chọn model Gemini động |
| **v1.0.51** | `876745a` | Hỗ trợ giọng offline chuẩn Android cho bản web & tối ưu audio fallback |
| **v1.0.46–50** | `060d3dd`..`588c4e0` | Đảm bảo phát audio 100% offline, bỏ phân trang trong chương, khử lỗi lặp/đứng tiếng và tự chuyển chương trực tiếp trong `ttsEngine` |
| **v1.0.45** | `42df072` | Nâng cấp UI flagship: Hero đọc tiếp, floating reading dock, thanh tiến độ cuộn, mini-player dạng viên nang |
| **v1.0.44** | `e3387ff` | Kệ sách gỗ Boutique, Trợ lý AI chống spoil, Bionic Reading, tải audio offline, Multi-Voice AI Drama, Comic Reader, Camera OCR & ChillVault |

---

## 9. Lưu ý khi làm việc tiếp trên dự án

- **Tiết kiệm token khi đọc mã**: luôn tra `.chill/INDEX.md` để tìm đúng file và dòng hàm trước khi mở các file dài (`MediaPlaybackService.java` ~2.759 dòng, `SettingsView.tsx` ~1.869 dòng, `api/crawler.js` ~1.195 dòng, `MainActivity.java` ~1.023 dòng).
- **Kiểm thử sau khi sửa logic**: chạy `npm test` và `npm run build` trước khi push; nếu sửa Java trong `android/`, lưu ý kiểm tra tương thích `MediaPlaybackServiceLogicTest.java` và kiểm chứng build trên GitHub Actions `Build Android APK`.
- **Không nhầm lẫn 2 file context**: `context.md` là tài liệu kiến trúc/bàn giao được theo dõi trên Git; `overview_context.md` là file log tóm tắt phiên chat tự sinh bởi môi trường làm việc.
