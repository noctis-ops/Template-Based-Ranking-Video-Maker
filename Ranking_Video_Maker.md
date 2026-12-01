# Template-Based Ranking Video Maker
## Master Engineering Specification (v1.0)

> الوثيقة موجّهة لـ Architect / Developer / Coding Agent / Tester. القرارات فيها نهائية، وأي تغيير يحتاج سبباً واضحاً.
> الاسم الكودي للمشروع: **RVM** (Ranking Video Maker).

---

## 1. Executive Summary

**المنتج:** تطبيق Windows محلي لصناعة فيديوهات Ranking/Countdown عمودية (9:16). المستخدم يصمّم Template مرة واحدة، ثم يعبّئه بالمقاطع والنصوص، يعاين، ويصدّر MP4.

**القرارات الكبرى:**

| # | القرار |
|---|---|
| 1 | **Desktop App** بـ **Electron + TypeScript + React**. لغة واحدة للواجهة والطبقة المحلية، ولا حاجة لـ Rust. |
| 2 | **FFmpeg/ffprobe** مضمّنان مع التطبيق ويُشغَّلان عبر `child_process.spawn` بمصفوفة arguments، بدون shell. |
| 3 | **النصوص والخلفية لا تُرسم بـ FFmpeg `drawtext`.** تُرسم بـ Chromium (نفس مكوّن الـ Preview) إلى **PNG شفاف**، ثم يضعها FFmpeg بـ `overlay`. النتيجة: Preview مطابق للتصدير، ودعم العربية (shaping + RTL) والـ stroke والـ shadow، وبلا مشاكل escaping. |
| 4 | **Rendering = Segment per slot ثم Concat.** كل Slot يُرندر لقطعة موحدة المواصفات، ثم تُدمج بـ `concat` (video copy) مع مزج الموسيقى. هذا أبسط وأكثر استقراراً من `filter_complex` ضخم، ويسهّل الـ progress والـ cancel. |
| 5 | **Preview = HTML** (`<video>` على نسخ Proxy منخفضة الدقة + طبقة DOM للنصوص). لا Rendering في Preview إطلاقاً. |
| 6 | **التخزين = ملفات JSON** مع تحقق بـ zod. لا Database. |
| 7 | **Zustand** لإدارة الحالة، و**CSS Modules** للتنسيق. |

**القيمة الأساسية:** صمّم Template مرة واحدة → أدخل المحتوى → رتّب → عدّل النص → Preview → Export.

---

## 2. Product Definition

- **المشكلة:** صناعة كل فيديو Top 10 في محرر عام تكرر نفس العمل (وضع الرقم، النص، المقطع، التصدير) في كل مرة.
- **المستخدم:** شخص واحد (صاحب القناة) على Windows 10/11 x64، بدون خبرة تقنية بـ FFmpeg.
- **المنتج:** يفصل **Design** (ثابت في Template) عن **Content** (متغير في Project).
- **Workflow الأهم:** افتح Template → أسقط المقاطع → عدّل العناوين → Preview → Export.
- **الشكل الأمثل:** Desktop App. السبب أن FFmpeg المحلي، ونوافذ الملفات، ومسارات Windows، والتغليف، كلها أبسط وأوثق في Electron من Local Web App (الذي يحتاج server وبوابة ملفات وتغليف إضافي).

## 3. Goals

1. إنتاج فيديو MP4 (H.264/AAC, 1080×1920, 30fps) صالح للنشر على Shorts/Reels/TikTok.
2. تحويل Template جاهز إلى فيديو جديد في دقائق (إسقاط المقاطع + كتابة العناوين + Export).
3. تطابق Preview مع الناتج النهائي في النص والتموضع والـ crop.
4. خصوصية كاملة: لا اتصال بالإنترنت، ولا رفع ملفات.
5. بنية صغيرة وسهلة الصيانة.

## 4. Non-Goals

### 4.1 Out of Scope (ممنوع في v1)
User accounts · Login · Cloud · SaaS · Payments · Database · Marketplace · Collaboration · Online storage · AI video generation · AI editing · Full timeline editor · Advanced color grading · Advanced effects editor · Plugin system · Microservices · Distributed rendering · Complex job queues · Enterprise architecture · Auto-update · i18n (الواجهة بالإنجليزية، لكن **محتوى النص يدعم العربية بالكامل**) · macOS/Linux · Undo/Redo · Keyframe animation · Per-slot custom layout.

الأفكار المؤجلة موجودة في **Appendix A: Future Considerations** ولا تدخل في Architecture الحالية.

---

## 5. User Workflow

### Workflow A — إنشاء Template
1. Home → **New Template** → اسم القالب + اختيار Canvas preset (`1080×1920` افتراضي أو `720×1280`) → يُنشأ القالب بتصميم افتراضي جاهز ويُفتح في Template Editor.
2. تعديل: Background (لون/Gradient/صورة) · عدد الـ Slots الافتراضي والمدة الافتراضية · Video Box (الموضع، الحجم، Fill/Fit، Border) · عناصر النص الأربعة (Main Title, Rank Number, Item Title, Subtitle): الموضع، الخط، الحجم، الوزن، اللون، المحاذاة، Stroke/Shadow/Background · Ranking (الاتجاه، البداية، صيغة الرقم) · Transition · Audio (موسيقى، مستوى الصوت، الصوت الأصلي) · Decorations (صور مثل Logo) · Render quality.
3. **Save** (يُكتب `template.json` ويُولَّد `thumb.png`).

### Workflow B — إنشاء فيديو
1. Home → على بطاقة Template اضغط **Use Template** → يُنشأ Project جديد بعدد Slots فارغة = العدد الافتراضي.
2. إسقاط/استيراد مقاطع متعددة تملأ الـ Slots الفارغة بالترتيب (وتُضاف Slots إن زادت حتى 20).
3. تعديل Title/Subtitle لكل Slot، وتعديل Main Title.
4. إعادة الترتيب (Drag أو أزرار ↑↓ أو Reverse order). الأرقام تتحدث تلقائياً.
5. ضبط Trim/Duration/Crop/Audio لكل Slot عند الحاجة.
6. Preview (Item أو Full).
7. **Export** → اختيار الاسم والمجلد → Progress → Success (Open file / Show in folder).

### Workflow C — إعادة الاستخدام
من Home يختار المستخدم نفس Template → **Use Template** → Project جديد نظيف بنفس التصميم. وأيضاً **Duplicate Project** (يحتفظ بالمحتوى) لتعديل نسخة سابقة. لا يُعاد تصميم أي شيء.

---

## 6. Functional Requirements

**FR-T Template**
- T1 Create (اسم + canvas preset) · T2 Open · T3 Save · T4 Save As · T5 Duplicate (من Home) · T6 Delete (إلى Recycle Bin) · T7 Restore backup عند التلف · T8 Thumbnail تلقائي عند Save.

**FR-M Media**
- M1 Import (حوار اختيار متعدد) · M2 Drag & Drop من Explorer (ملف واحد أو عدة ملفات) · M3 Replace · M4 Remove (يُفرغ الـ Slot أو يحذفه) · M5 Reorder (Drag + أزرار + Reverse) · M6 Thumbnail + Proxy تلقائياً · M7 Trim Start + Duration (بخطوة 1/fps، الحد الأدنى 1s، والأقصى طول المقطع − trim).
- الأنواع المدعومة: فيديو `mp4 mov mkv webm avi m4v` وصور `jpg jpeg png webp`. الصورة = Slot بمدة ثابتة بدون صوت.

**FR-R Ranking**
- R1 رقم تلقائي من الترتيب. R2 اتجاه **countdown** (N→1) أو **ascending** (1→N). R3 `startNumber` مخصص. R4 `format` للنص (`{n}` أو `{nn}` بصفرين، مثل `#{n}`). R5 `rankLabel` لكل Slot لتجاوز الرقم (مثل "BONUS"). الأرقام **لا تُخزَّن** وتُحسب دائماً.

**FR-X Text**
- Main Title, Item Title, Subtitle, Rank Number: Font، Size، Weight، Alignment (أفقي/عمودي)، Position/Size (rect)، Color، Stroke، Shadow، Background badge، Uppercase، Auto-fit (يصغّر الخط حتى يتسع النص).

**FR-V Video**
- Canvas 1080×1920 (أو 720×1280) · Fill (crop) · Fit (letterbox فوق الخلفية) · Crop offset (x,y بين 0 و1، والافتراضي المركز) · Video Box بموضع وحجم قابلين للتعديل · Override لـ Fit لكل Slot.

**FR-A Audio**
- موسيقى خلفية (استبدال/إزالة) · Volume · Loop · Fade-out · Keep/Mute للصوت الأصلي (عام + لكل Slot) · Volume للصوت الأصلي.

**FR-P Preview**
- Play/Pause · Seek (شريط زمني كامل مع علامات الـ Slots) · Current item · Item preview (حلقة) · Full preview · موسيقى متزامنة.

**FR-E Export**
- MP4/H.264/AAC/1080×1920/30fps · Progress (نسبة + مرحلة) · Cancel · Success/Error states · Output folder · اسم ملف غير مكرر.

---

## 7. Non-Functional Requirements

| المجال | الهدف |
|---|---|
| Startup | نافذة قابلة للاستخدام خلال ≤ 3 ثوانٍ |
| فتح Template/Project | ≤ 500ms |
| Thumbnail | ≤ 1s لكل مقطع عادي |
| Proxy | ≥ 5× realtime لمقطع 1080p |
| Preview start/seek | ≤ 300ms بعد جاهزية الـ Proxy |
| Render speed | ≥ 1× realtime على لابتوب متوسط (60s فيديو ≤ 90s) |
| UI | لا تجمّد أثناء أي عملية FFmpeg |
| الذاكرة | لا تحميل فيديو في RAM |
| الموثوقية | فشل Export لا يفسد Template/Project ولا يترك ملفات ناتجة ناقصة |
| الخصوصية | صفر اتصالات شبكة |
| المنصة | Windows 10/11 x64 |

---

## 8. Technology Stack

| الطبقة | الاختيار | لماذا / ماذا نستخدمه له / لماذا لا أكبر |
|---|---|---|
| **Language** | TypeScript (strict) | أنواع مشتركة بين main/renderer. لا حاجة لـ Rust/C++ لأن FFmpeg يقوم بالعمل الثقيل. |
| **Desktop framework** | **Electron** (أحدث Stable، يُثبَّت الإصدار الدقيق عند الـ scaffold، والحد الأدنى 33) | (1) Chromium مدمج يعطي نفس محرك النص في Preview والـ PNG overlay. (2) يشغّل H.264/AAC في `<video>`. (3) Node للـ spawn والملفات. **Tauri** يتطلب Rust وWebView2 بخصائص نص مختلفة، ولا يضيف قيمة هنا. الحجم الكبير مقبول لتطبيق شخصي. |
| **Frontend** | React 18 + Vite (عبر `electron-vite`) | مكونات بسيطة. لا Next.js ولا router (3 شاشات تُدار بمتغير حالة). |
| **Native/backend layer** | Electron main process (Node) | Services: stores, media, rasterizer, render. بدون HTTP server، فقط IPC. |
| **FFmpeg integration** | `ffmpeg.exe` + `ffprobe.exe` مضمّنان، و`spawn(args[])` | لا مكتبة wrapper (مثل fluent-ffmpeg). نبني args بأنفسنا في دوال نقية قابلة للاختبار. |
| **State** | **Zustand** | stores صغيرة. لا Redux. |
| **Validation** | **zod** | تحقق Template/Project/IPC وتوليد الأنواع. السبب الوحيد لإضافة مكتبة تحقق: "Template تالف". |
| **Styling** | CSS Modules + CSS variables | لا Tailwind/UI kit. واجهة داكنة بسيطة. |
| **File handling** | `fs/promises` + كتابة ذرية (tmp → rename) | لا مكتبات إضافية. IDs بـ `crypto.randomUUID()`. |
| **Template storage** | مجلد لكل Template: `template.json` + `assets/` | قابل للنسخ والنسخ الاحتياطي يدوياً. |
| **Build** | `electron-vite` + `electron-builder` (target: NSIS installer + portable) | معيار قياسي، و`extraResources` لتضمين FFmpeg. |
| **Testing** | **Vitest** (unit + integration) + سكربت Smoke داخل Electron | لا Playwright (ليس ضرورياً). التحقق بـ ffprobe + استخراج frame. |
| **Fonts** | خطوط OFL مضمّنة: Inter, Anton, Bebas Neue, Cairo (عربي) + استيراد `.ttf/.otf` | تُحمَّل بـ `@font-face` في الواجهة وصفحة الـ overlay. |

**Dependencies الكاملة (runtime):** `react`, `react-dom`, `zustand`, `zod`.
**Dev:** `electron`, `electron-vite`, `vite`, `@vitejs/plugin-react`, `typescript`, `electron-builder`, `vitest`, `@types/*`.
أي مكتبة إضافية تحتاج مبرراً مكتوباً في PR/commit.

**FFmpeg build:** gyan.dev "release full" (Windows x64، الإصدار ≥ 7.0، مثبت بالإصدار والـ SHA256 في `scripts/ffmpeg.lock.json`). المتطلبات: `libx264`, `aac`, فلتر `amix` يدعم `normalize`، وفلاتر `overlay/fade/afade/scale/fps/apad`. تُفحص عند كل تشغيل. الاستخدام شخصي، وبناء GPL مقبول لذلك، وأي توزيع عام لاحقاً يحتاج مراجعة ترخيص.

---

## 9. Architecture

```
┌──────────── Renderer (React, sandboxed) ───────────┐        ┌─────────────── Main (Node) ────────────────┐
│ Screens: Home / TemplateEditor / VideoEditor       │  IPC   │ TemplateStore  ProjectStore  SettingsStore │
│ Stage (OverlayStage + <video> proxies)             │◄──────►│ MediaService (ffprobe, thumb, proxy)       │
│ PreviewEngine (clock, A/B video, <audio>)          │ typed  │ OverlayRasterizer ──► hidden BrowserWindow │
│ Zustand stores                                     │ preload│ RenderService ──► FfmpegRunner (spawn)     │
└────────────────────────────────────────────────────┘        │ Protocol rvm:// (read-only, allowlisted)   │
                                                              └─────────────────────────────────────────────┘
        Hidden overlay window = نفس مكوّن OverlayStage ──► capturePage ──► PNG شفاف ──► FFmpeg overlay
```

**مبادئ ثابتة:**
1. **منطق مشترك نقي** في `src/shared` (ranking, timeline, resolve, buildOverlaySpec) يُستخدم في Preview والتصدير معاً. هذا هو ضمان التطابق.
2. **Main process يملك كل I/O**: الملفات، FFmpeg، الحوارات. الـ Renderer لا يلمس نظام الملفات.
3. **الـ Renderer لا يقرأ ملفات المستخدم الأصلية.** يقرأ فقط ملفات `userData` (proxies, thumbs, template assets) عبر بروتوكول `rvm://`.
4. **IPC:** `invoke` للطلبات و`send` للأحداث. النتيجة دائماً `Result<T> = {ok:true,data} | {ok:false,error:{code,message,detail?}}`.

**IPC Surface (preload يكشف `window.api` فقط):**

| Namespace | Methods |
|---|---|
| `app` | `getStatus()` (ffmpeg ok/missing, version, paths) · `getSettings()` · `setSettings()` |
| `templates` | `list` · `get` · `create` · `save` · `saveAs` · `duplicate` · `delete` · `importAsset(templateId, kind, srcPath)` · `restoreBackup` |
| `projects` | `list` · `get` · `create(templateId)` · `save` · `duplicate` · `delete` |
| `media` | `probe(paths[])` → `MediaAsset[]` · `get(key)` · `getPathForFile(File)` (preload، عبر `webUtils`) |
| `dialogs` | `openMedia` · `openImage` · `openAudio` · `openFont` · `chooseFolder` |
| `render` | `start({project, outputDir, fileName})` · `cancel()` |
| `shell` | `showInFolder(path)` · `openPath(path)` |
| Events (main→renderer) | `media:updated` · `render:progress` · `render:finished` · `app:notice` |

كل مدخل IPC يُتحقق منه بـ zod في main.

---

## 10. Template System

### 10.1 التخزين
```
%APPDATA%/RankingVideoMaker/templates/<templateId>/
  template.json         ← التعريف
  template.json.bak     ← النسخة السابقة (تُنشأ عند كل Save)
  thumb.png             ← 270×480
  assets/               ← صور خلفية، Decorations، موسيقى، خطوط (تُنسخ هنا عند الاستيراد)
```
المسارات داخل JSON **نسبية** (`assets/xxx.png`). القالب مكتفٍ بذاته. عند Save تُحذف الـ assets غير المشار إليها.

### 10.2 Slot System

**Slot = موضع ترتيب واحد.** القالب يعرّف **تصميماً واحداً مشتركاً لكل الـ Slots** (Video Box + أماكن النصوص). المحتوى يختلف بين الـ Slots، والتصميم لا.

| ثابت في Template (Design) | متغير في Project (Content) |
|---|---|
| Canvas/FPS/Resolution | Main Title text (override) |
| Background | عدد الـ Slots (1–20) |
| Video Box (rect, border, default fit) | `media` لكل Slot |
| مواضع وأنماط النصوص الأربعة | `title`, `subtitle` لكل Slot |
| Ranking: direction, startNumber, format (افتراضيات) | `rankLabel` لكل Slot، وoverride للـ direction/start |
| Transition | `trimStart`, `duration` لكل Slot |
| Decorations | `fit` override و`crop {x,y}` لكل Slot |
| Audio defaults + الموسيقى الافتراضية | `audio {muted, volume}` لكل Slot، وoverride للموسيقى |
| Render quality | — |

**ترتيب الـ Slots في المصفوفة = ترتيب التشغيل.** الرقم: countdown → `n = (start ?? N) − index`، ascending → `n = (start ?? 1) + index`. إعادة الترتيب تغيّر الأرقام تلقائياً.

### 10.3 مثال Template كامل (`template.json`)

```json
{
  "schemaVersion": 1,
  "id": "tpl_3f9c2b7e-6a41-4d0b-9c1e-5b7a2f8d1e40",
  "name": "Top 10 - Neon Dark",
  "description": "Countdown template with big rank number",
  "createdAt": "2025-01-15T10:00:00.000Z",
  "updatedAt": "2025-01-15T10:00:00.000Z",
  "canvas": { "width": 1080, "height": 1920, "fps": 30 },
  "background": {
    "type": "gradient",
    "color": "#0B0B14",
    "gradient": { "from": "#0B0B14", "to": "#2A1B4D", "angle": 180 },
    "image": null,
    "imageFit": "cover"
  },
  "videoBox": {
    "rect": { "x": 40, "y": 590, "width": 1000, "height": 860 },
    "fit": "fill",
    "border": { "width": 6, "color": "#FFFFFF" }
  },
  "elements": {
    "mainTitle": {
      "enabled": true,
      "text": "TOP 10 CARS",
      "rect": { "x": 40, "y": 90, "width": 1000, "height": 240 },
      "style": {
        "fontFamily": "Anton", "fontSize": 120, "fontWeight": 400,
        "color": "#FFFFFF", "align": "center", "verticalAlign": "middle",
        "lineHeight": 1.1, "letterSpacing": 2, "uppercase": true,
        "stroke": { "color": "#000000", "width": 6 },
        "shadow": { "color": "#000000AA", "blur": 12, "offsetX": 0, "offsetY": 6 },
        "background": null
      },
      "autoFit": { "enabled": true, "minFontSize": 48 }
    },
    "rankNumber": {
      "enabled": true,
      "text": "",
      "rect": { "x": 340, "y": 340, "width": 400, "height": 220 },
      "style": {
        "fontFamily": "Anton", "fontSize": 170, "fontWeight": 400,
        "color": "#FFD60A", "align": "center", "verticalAlign": "middle",
        "lineHeight": 1, "letterSpacing": 0, "uppercase": false,
        "stroke": { "color": "#000000", "width": 8 },
        "shadow": null,
        "background": null
      },
      "autoFit": { "enabled": true, "minFontSize": 80 }
    },
    "itemTitle": {
      "enabled": true,
      "text": "",
      "rect": { "x": 40, "y": 1480, "width": 1000, "height": 200 },
      "style": {
        "fontFamily": "Inter", "fontSize": 76, "fontWeight": 800,
        "color": "#FFFFFF", "align": "center", "verticalAlign": "middle",
        "lineHeight": 1.1, "letterSpacing": 0, "uppercase": false,
        "stroke": null,
        "shadow": { "color": "#000000CC", "blur": 10, "offsetX": 0, "offsetY": 4 },
        "background": null
      },
      "autoFit": { "enabled": true, "minFontSize": 40 }
    },
    "itemSubtitle": {
      "enabled": true,
      "text": "",
      "rect": { "x": 40, "y": 1690, "width": 1000, "height": 120 },
      "style": {
        "fontFamily": "Inter", "fontSize": 46, "fontWeight": 400,
        "color": "#C9C9E3", "align": "center", "verticalAlign": "top",
        "lineHeight": 1.2, "letterSpacing": 0, "uppercase": false,
        "stroke": null, "shadow": null, "background": null
      },
      "autoFit": { "enabled": true, "minFontSize": 28 }
    }
  },
  "decorations": [],
  "ranking": { "direction": "countdown", "startNumber": null, "format": "#{n}" },
  "slots": { "defaultCount": 10, "defaultDuration": 5 },
  "transition": { "type": "fadeBlack", "duration": 0.25 },
  "audio": {
    "keepOriginal": true,
    "originalVolume": 1.0,
    "music": { "file": null, "volume": 0.25, "loop": true, "fadeOutSec": 1.5 }
  },
  "render": { "crf": 18, "preset": "medium", "audioBitrate": "192k" }
}
```

مثال Decoration: `{ "id": "dec_1", "type": "image", "file": "assets/logo.png", "rect": {"x":880,"y":40,"width":160,"height":160}, "opacity": 1 }`. وللموسيقى: `"file": "assets/music.mp3"`.

---

## 11. Data Models

(تُعرَّف كـ zod schemas في `src/shared/schema.ts` وتُشتق منها الأنواع. `?` = اختياري.)

```ts
type Rect = { x: number; y: number; width: number; height: number };   // pixels في فضاء Canvas
type Color = string;                                                     // "#RRGGBB" | "#RRGGBBAA"

interface TextStyle {
  fontFamily: string;            // default "Inter"
  fontSize: number;              // default 64 (8..400)
  fontWeight: number;            // default 700 (100..900)
  color: Color;                  // default "#FFFFFF"
  align: 'left'|'center'|'right';          // default 'center'
  verticalAlign: 'top'|'middle'|'bottom';  // default 'middle'
  lineHeight: number;            // default 1.15
  letterSpacing: number;         // px, default 0
  uppercase: boolean;            // default false
  stroke: { color: Color; width: number } | null;                              // default null
  shadow: { color: Color; blur: number; offsetX: number; offsetY: number } | null;
  background: { color: Color; paddingX: number; paddingY: number; radius: number } | null;
}
interface TextElement {
  enabled: boolean;              // default true
  text: string;                  // default "" (مستخدم فقط لـ mainTitle كقيمة افتراضية)
  rect: Rect;
  style: TextStyle;
  autoFit: { enabled: boolean; minFontSize: number };   // default {true, 24}
}

interface Template {
  schemaVersion: 1; id: string; name: string; description?: string;
  createdAt: string; updatedAt: string;                       // ISO
  canvas: { width: number; height: number; fps: 24|25|30|60 };  // default 1080,1920,30
  background: {
    type: 'color'|'gradient'|'image'; color: Color;
    gradient: { from: Color; to: Color; angle: number } | null;
    image: string | null;                                      // مسار نسبي
    imageFit: 'cover'|'contain';
  };
  videoBox: { rect: Rect; fit: 'fill'|'fit'; border: { width: number; color: Color } | null };
  elements: { mainTitle: TextElement; rankNumber: TextElement; itemTitle: TextElement; itemSubtitle: TextElement };
  decorations: { id: string; type: 'image'; file: string; rect: Rect; opacity: number }[];  // max 5
  ranking: { direction: 'countdown'|'ascending'; startNumber: number | null; format: string };
  slots: { defaultCount: number /*1..20, default 10*/; defaultDuration: number /*1..60, default 5*/ };
  transition: { type: 'none'|'fadeBlack'; duration: number /*0.1..1, default 0.25*/ };
  audio: { keepOriginal: boolean; originalVolume: number /*0..2*/;
           music: { file: string | null; volume: number /*0..1*/; loop: boolean; fadeOutSec: number } };
  render: { crf: number /*14..28, def 18*/; preset: 'veryfast'|'fast'|'medium'; audioBitrate: '128k'|'192k'|'256k' };
}

interface MediaRef { path: string /*absolute*/; kind: 'video'|'image'; assetKey: string }

interface Slot {                       // المحتوى المتغير
  id: string;
  media: MediaRef | null;
  trimStart: number;                   // sec, default 0
  duration: number;                    // sec, snap إلى 1/fps، default = template.slots.defaultDuration
  title: string;                       // default ""
  subtitle: string;                    // default ""
  rankLabel: string | null;            // default null → يُحسب من الترتيب
  fit: 'fill'|'fit' | null;            // null = وراثة من template
  crop: { x: number; y: number };      // 0..1، default 0.5/0.5 (يُستخدم عند fill)
  audio: { muted: boolean | null; volume: number | null };   // null = وراثة
}

interface Project {
  schemaVersion: 1; id: string; name: string; templateId: string;
  createdAt: string; updatedAt: string;
  mainTitle: string | null;            // null = نص القالب
  overrides: {
    ranking?: { direction?: 'countdown'|'ascending'; startNumber?: number | null };
    music?: { file: string | null; volume?: number } | null;   // absolute path؛ null = لا موسيقى؛ undefined = من القالب
    originalAudio?: { keep?: boolean; volume?: number };
  };
  slots: Slot[];                       // الترتيب = ترتيب التشغيل (1..20)
  export: { fileName: string | null };
}

interface MediaAsset {                 // cache/media/<key>/info.json
  key: string;                         // sha1(absPath|size|mtimeMs)
  sourcePath: string; size: number; mtimeMs: number;
  kind: 'video'|'image';
  durationSec: number;                 // 0 للصور
  width: number; height: number;       // بعد تطبيق الدوران
  fps: number | null; hasAudio: boolean;
  videoCodec: string | null; audioCodec: string | null;
  isHdr: boolean;
  thumbPath: string | null;
  proxyPath: string | null;
  proxyStatus: 'pending'|'ready'|'failed';
  status: 'ok'|'missing'|'unreadable'|'unsupported';
}

interface AppSettings { outputDir: string; ffmpegPathOverride: string | null; lastTemplateId: string | null }
```

**العلاقات:** `Project.templateId → Template.id` (مرجع حي، تعديل القالب يؤثر على المشاريع). `Slot.media.assetKey → MediaAsset.key`.
**دالة مركزية:** `resolveProject(template, project) → ResolvedDesign` (نقية) تدمج الافتراضيات والـ overrides وتحسب الأرقام والأزمنة. يستخدمها الـ Preview والـ Render معاً.

---

## 12. Media System

**Import flow:** `paths[]` → main يتحقق (مسار مطلق، ملف عادي، امتداد مسموح) → يحسب `key` → إن وُجد `info.json` مطابق (size/mtime) يُعاد فوراً، وإلا:
1. `ffprobe -v error -print_format json -show_streams -show_format <file>` → يملأ `MediaAsset` (الدوران من `side_data`/`tags.rotate` يبدّل width/height، و`isHdr` إذا `color_transfer` ∈ {smpte2084, arib-std-b67}).
2. **Thumbnail:** frame واحد عند min(1s, 10%) بعرض 240 → `thumb.jpg`.
3. **Proxy (في الخلفية، بحد أقصى 2 متزامنة):**
   ```
   ffmpeg -protocol_whitelist file,pipe -i SRC -map 0:v:0 -map 0:a:0? 
     -vf "fps=30,scale=720:720:force_original_aspect_ratio=increase:force_divisible_by=2"
     -c:v libx264 -preset ultrafast -crf 28 -g 30 -pix_fmt yuv420p
     -c:a aac -b:a 96k -ac 2 -movflags +faststart proxy.mp4
   ```
   (للصور: `scale=720:720:force_original_aspect_ratio=increase` → `proxy.jpg`.) الحافة الصغرى للـ Proxy = 720px، وهذا كافٍ لـ Preview. الـ autorotate مفعّل افتراضياً في FFmpeg.
4. يرسل `media:updated` عند كل تغير في الحالة.

**Normalization (بدون مرحلة منفصلة):** الأصل **لا يُحوَّل مسبقاً**. كل فروق المصادر تُعالج داخل filter graph الخاص بكل Segment وقت التصدير:

| الاختلاف | المعالجة (في Segment filter) |
|---|---|
| Resolution / Aspect | `scale` + `crop` (Fill) أو `scale` فقط (Fit) إلى أبعاد Video Box |
| Non-square pixels | `scale=iw*sar:ih,setsar=1` أولاً |
| FPS / VFR | `fps=<canvas.fps>` ثم `-fps_mode cfr` |
| الدوران (موبايل) | autorotate الافتراضي |
| Codec / Pixel format | فك التشفير عام، والخرج دائماً `yuv420p` |
| Color | التركيب في RGB (`gbrp`) ثم تحويل واحد صريح إلى `bt709/tv/yuv420p` |
| الصوت | `aresample=48000` + `aformat=channel_layouts=stereo` + `apad` + `atrim`، أو `anullsrc` إن لم يوجد صوت |
| المدة | `-ss trimStart -t duration` على الـ input |
| HDR | تحذير في الواجهة ("colors may look flat")، ولا tone-mapping في v1 |

**الملفات المفقودة:** عند فتح Project يُتحقق من وجود كل ملف وتغير size/mtime. المفقود يحصل على حالة `missing` وأيقونة تحذير وزر **Relink** (= Replace)، ويُمنع Export حتى يُصلح.

**الملفات غير المدعومة/التالفة:** فشل `ffprobe` أو عدم وجود video stream → `unreadable/unsupported`، ولا يُضاف للـ Slot، ويظهر Toast باسم الملف وسبب الرفض.

---

## 13. Preview System

**القرار:** Preview = **DOM + `<video>` على Proxy**. لا FFmpeg ولا Rendering جزئي.

**مكونات المشهد (Stage):** عنصر `div` بحجم Canvas الحقيقي (1080×1920) يُصغَّر بـ `transform: scale()` ليناسب المساحة، ويتكون من ثلاث طبقات:
1. **Background** (CSS: color/gradient/image).
2. **Video Box:** `<video>` (أو `<img>`) داخل الـ rect، مع `object-fit: cover` + `object-position: {crop.x*100}% {crop.y*100}%` للـ Fill (يطابق صيغة `crop=(iw-ow)*x`)، و`object-fit: contain` للـ Fit.
3. **OverlayStage:** نفس المكوّن (React) الذي يرسمه الـ Rasterizer للـ PNG: نصوص + Border + Decorations، مبني من `buildOverlaySpec()`.

**PreviewEngine (كلاس عادي في `renderer/preview`):**
- ساعة رئيسية بـ `performance.now()` وزمن عام `t` على خط زمني كامل (مجموع المدد). جدول `slotStarts[]` من `timeline.ts`.
- عنصرا `<video>` A/B: بينما يعمل Slot i على A، يُحمَّل Slot i+1 على B ويُضبط على `trimStart`، وعند الحد يتبدل الظهور (انتقال بدون فجوة).
- تصحيح الانجراف: إن زاد الفرق بين `video.currentTime` والمتوقع عن 0.15s يُعاد الضبط.
- **Item mode:** يعيد تشغيل Slot واحد بحلقة. **Full mode:** تشغيل كامل.
- الموسيقى: `<audio>` على ملف الموسيقى (عبر `rvm://` للأصول، أو نسخة Proxy للموسيقى خارج القالب) بصوت `volume`، ومتزامنة مع `t` عند Play/Seek.
- الصوت الأصلي: صوت الـ Proxy بحجم `volume` للـ Slot (أو muted).
- انتقال `fadeBlack` يُحاكى بـ CSS opacity على الـ Stage (تقريب مقبول).
- Slot بدون Proxy جاهز: Spinner "Preparing preview…". Slot فارغ: Placeholder رمادي مع الرقم.

**فروق مقبولة Preview ↔ Export:** جودة الفيديو (Proxy)، وتوقيت الـ fade، ومزج الصوت التقريبي. **النص والتموضع والـ crop مطابقة** لأن الكود مشترك.

---

## 14. FFmpeg Rendering Pipeline

### 14.1 Overview
```
Project + Template ─► resolveProject() ─► RenderPlan (دالة نقية buildRenderPlan)
   0. Validate + disk-space check
   1. temp dir: temp/render-<jobId>/
   2. Rasterize: bg.png (مرة واحدة) + fg_01..N.png (واحد لكل Slot)
   3. For each Slot (تسلسلياً): ffmpeg → seg_XX.mkv   [normalize + composite + overlay + fade + audio]
   4. Final: concat (video copy) + mix music + AAC → <name>.mp4.partial
   5. rename → <name>.mp4  (unique name)
   6. cleanup temp
```

**لا يوجد أي نص أو مسار داخل filter graph.** المسارات تُمرَّر فقط كـ `-i`. هذا يلغي مشاكل escaping وحماية من الحقن.

### 14.2 Overlay Rasterizer
- نافذة `BrowserWindow` مخفية واحدة (`show:false, transparent:true, frame:false, webPreferences:{offscreen:true, sandbox:true, contextIsolation:true, preload:overlayPreload}`) بحجم Canvas بالضبط، تُحمّل `overlay.html` مرة واحدة وتُعاد استخدامها لكل الصور.
- لكل صورة: يرسل main كائن `OverlaySpec` عبر IPC (JSON، بلا string interpolation)، فتعرضه الصفحة بـ `OverlayStage`، وتنتظر `document.fonts.ready` + `requestAnimationFrame` ×2 + تحميل الصور، ثم ترسل `ready`. بعدها يلتقط main الإطار (`capturePage()` أو أول `paint` event) ويكتب PNG.
- **ثلاثة أوضاع:** `background` (PNG معتم)، `foreground` (PNG شفاف: نصوص + Border + Decorations)، `thumbnail` (مشهد كامل بمحتوى تجريبي، مصغّر 270×480).
- **تحقق إلزامي بعد الالتقاط:** أبعاد PNG = أبعاد Canvas بالضبط، ووجود قناة alpha في وضع foreground. إن فشل التحقق على الجهاز، يُفعَّل بديل **alpha-by-difference** (التقاط نفس الصفحة مرتين على خلفية سوداء وبيضاء وحساب alpha) في دالة واحدة (~20 سطراً)، بدون تغيير باقي المعمارية.
- هذا يُختبر في **Step 9 قبل أي شيء آخر** (انظر Implementation Specification).

### 14.3 Segment command (لكل Slot)
قيم: `W,H` = Canvas، `BX,BY,BW,BH` = Video Box، `D` = مدة الـ Slot (مقرّبة لمضاعف 1/fps)، `cx,cy` = crop، `FPS` = canvas.fps.

```
ffmpeg -hide_banner -y -progress pipe:1 -nostats
  -protocol_whitelist file,pipe -loop 1 -framerate FPS -t D -i <tmp>/bg.png
  -protocol_whitelist file,pipe -ss TRIM -t D -i <clip>                 # للصورة: -loop 1 -framerate FPS -t D -i <img> (بدون -ss)
  -protocol_whitelist file,pipe -loop 1 -framerate FPS -t D -i <tmp>/fg_XX.png
  -filter_complex "<GRAPH>"
  -map "[v]" -map "[a]"
  -fps_mode cfr -r FPS
  -c:v libx264 -preset <preset> -crf <crf> -profile:v high -level 4.2 -pix_fmt yuv420p
  -g (2*FPS) -sc_threshold 0 -bf 2 -maxrate 16M -bufsize 32M
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv
  -c:a pcm_s16le -ar 48000 -ac 2
  -t D -f matroska <tmp>/seg_XX.mkv
```

**GRAPH (فيديو، وضع Fill):**
```
[0:v]format=gbrp[bg];
[1:v]fps=FPS,setpts=PTS-STARTPTS,scale=iw*sar:ih,setsar=1,
     scale=BW:BH:force_original_aspect_ratio=increase:flags=bicubic,
     crop=BW:BH:(iw-ow)*cx:(ih-oh)*cy,setsar=1,format=gbrp[vid];
[bg][vid]overlay=x=BX+(BW-w)/2:y=BY+(BH-h)/2:format=gbrp[c1];
[c1][2:v]overlay=0:0:format=auto[c2];
[c2]<FADES>,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v];
```
- **وضع Fit:** يُستبدل `scale+crop` بـ `scale=BW:BH:force_original_aspect_ratio=decrease:flags=bicubic,setsar=1,format=gbrp`. المعادلة `BX+(BW-w)/2` تتولى التوسيط في الحالتين، ويظهر الـ Background حول الفيديو.
- **Slot صورة:** `[1:v]` يُعامل كفيديو (يمر بنفس `fps/scale/crop`).
- **FADES** (إن كان `transition.type = fadeBlack`): `fade=t=in:st=0:d=T:color=black` لكل Slot ما عدا الأول، و`fade=t=out:st=D-T:d=T:color=black` لكل Slot ما عدا الأخير. وإلا فلا شيء (يُحذف الجزء بالكامل مع فاصلته).
- Border ورقم الترتيب والنصوص كلها داخل `fg_XX.png`.

**GRAPH (صوت):** `A_FADE` = fade قصير 20ms دائماً لمنع الـ clicks، وبطول `T` عند وجود fadeBlack بنفس شروط الفيديو.
- الصوت الأصلي مفعّل ومتوفر: 
  `[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=VOL,apad=whole_dur=D,atrim=duration=D,asetpts=PTS-STARTPTS,<A_FADE>[a]`
- مكتوم/غير متوفر/صورة: 
  `anullsrc=r=48000:cl=stereo,atrim=duration=D,asetpts=PTS-STARTPTS[a]`

الصوت يُخزَّن PCM داخل القطع المؤقتة (تجنب فجوات AAC priming عند الدمج)، وPCM لا يُشفَّر إلى AAC إلا مرة واحدة في الخطوة النهائية.

### 14.4 Final command
`list.txt` (أسماء نسبية يولّدها التطبيق، والـ cwd = temp dir):
```
file 'seg_01.mkv'
file 'seg_02.mkv'
...
```
**بدون موسيقى:**
```
ffmpeg -hide_banner -y -progress pipe:1 -nostats
  -protocol_whitelist file,pipe -f concat -safe 0 -i list.txt
  -map 0:v -map 0:a -c:v copy -c:a aac -b:a 192k -ar 48000 -ac 2
  -movflags +faststart -t TOTAL -f mp4 "<out>/<name>.mp4.partial"
```
**مع موسيقى:**
```
  -protocol_whitelist file,pipe -f concat -safe 0 -i list.txt
  [-stream_loop -1 إذا loop=true]  -protocol_whitelist file,pipe -i <music>
  -filter_complex "[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=MV,
                   afade=t=out:st=TOTAL-F:d=F[m];
                   [0:a][m]amix=inputs=2:duration=first:normalize=0:dropout_transition=0,
                   alimiter=limit=0.95[a]"
  -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 192k -ar 48000 -ac 2
  -movflags +faststart -t TOTAL -f mp4 "<out>/<name>.mp4.partial"
```
حيث `TOTAL` = مجموع المدد، و`F` = fadeOutSec (مقيّد بحيث لا يتجاوز TOTAL).

### 14.5 FfmpegRunner
- `run(args, {cwd, onProgress, signal}) → {code, stderrTail}`.
- `spawn(ffmpegPath, args, {cwd, windowsHide:true, shell:false})`.
- يقرأ `stdout` سطراً بسطر ويلتقط `out_time_us=` (أو `out_time_ms`) للتقدم. يحتفظ بآخر 200 سطر من stderr ويكتبها كاملة في `logs/render-<jobId>.log`.
- **Cancel:** عند `signal.abort` يكتب `q\n` إلى stdin، وبعد 1500ms يستدعي `child.kill()` إن لم يخرج.
- **Progress الكلي:** `(Σ مدد الـ Segments المنتهية + out_time الحالي) / (TOTAL × 1.1)`، والـ 10% الأخيرة للخطوة النهائية. المراحل المعروضة: *Preparing → Rendering item k/N → Finalizing*.

### 14.6 مواصفات الإخراج

| البند | القيمة |
|---|---|
| Container | MP4 (`+faststart`) |
| Video | H.264 High@4.2، `yuv420p`، CRF 18 (قابل للتغيير 14–28)، preset `medium`، `maxrate 16M / bufsize 32M` |
| Resolution | 1080×1920 (أو 720×1280 حسب القالب) |
| FPS | 30 CFR (حسب القالب) |
| GOP | 2 ثانية، `sc_threshold 0`، `bf 2` (keyframe عند بداية كل Segment) |
| Color tags | bt709 / tv |
| Audio | AAC-LC، 192 kbps، 48 kHz، stereo |
| التوافق | يعمل على YouTube Shorts / Instagram Reels / TikTok / تشغيل المتصفح |

---

## 15. Audio System

- **مصادر الصوت:** (1) الصوت الأصلي لكل Slot (2) موسيقى خلفية واحدة على كامل الفيديو.
- **الأولوية للقيم:** Slot override → Project override → Template default.
- **الصوت الأصلي:** `keepOriginal` + `originalVolume` عاماً، و`slot.audio.muted` / `slot.audio.volume` لكل Slot (`null` = وراثة). الصور والمقاطع بلا صوت تعطي صمتاً (`anullsrc`).
- **الموسيقى:** `file` (القالب: مسار نسبي، المشروع: مسار مطلق)، `volume` 0–1، `loop`، `fadeOutSec`. تُمزج في الخطوة النهائية فقط. **لا ducking في v1.**
- **Replace audio:** في Video Settings: "Replace music…" يضبط `overrides.music`، و"Remove music" يضبط `music: null`، و"Use template music" يزيل الـ override.
- **Preview الصوتي:** `<audio>` للموسيقى + صوت الـ Proxy للأصلي، بنفس مستويات التصدير تقريباً.
- **ملف موسيقى مفقود:** تحذير قبل التصدير بخيارين: Relink أو Export without music.

---

## 16. UI/UX Specification

**ثلاث شاشات فقط + حوار Export.** النافذة أدنى 1280×800، ثيم داكن، واجهة إنجليزية.

### 16.1 Home
- **Templates:** شبكة بطاقات (thumbnail + الاسم + آخر تعديل). على كل بطاقة: **Use Template** (رئيسي)، وقائمة (…): Edit · Duplicate · Delete. بطاقة **+ New Template** أولاً.
- **Recent Projects:** قائمة (اسم، قالب، آخر تعديل) مع Open · Duplicate · Delete.
- **Empty state:** "No templates yet — Create your first template" + زر. قالب تالف: بطاقة حمراء مع Restore backup / Open folder / Delete. قالب ناقص من Project: "Template missing".
- شريط حالة صغير: حالة FFmpeg (✓ version / ✗ missing + تعليمات).

### 16.2 Template Editor
```
┌ TopBar: ◄ Home | Template name (editable) | ● Unsaved | [Save] [Save As] ───────────────┐
├ Left 260px ────────┬ Center (flex) ─────────────────────┬ Right 340px ───────────────┤
│ Sections list:     │  Stage 9:16 (scale-to-fit)         │ Properties of selection:   │
│  • Canvas & BG     │  - عناصر قابلة للسحب (move)        │  rect x/y/w/h (numeric)    │
│  • Video Box       │  - تحديد عنصر بالنقر               │  Font, size, weight, color │
│  • Main Title      │  - حدود التحديد                    │  align, stroke, shadow,    │
│  • Rank Number     │  Sample content toggle:            │  background, uppercase,    │
│  • Item Title      │  "Preview sample text"             │  auto-fit                  │
│  • Subtitle        │                                    │  (أو إعدادات القسم)        │
│  • Decorations     │                                    │                            │
│  • Slots & Ranking │                                    │                            │
│  • Transition      │                                    │                            │
│  • Audio           │                                    │                            │
│  • Render          │                                    │                            │
└────────────────────┴────────────────────────────────────┴────────────────────────────┘
```
- السحب للتحريك فقط (بدون resize handles). الحجم عبر الحقول الرقمية. مع Snap للمركز الأفقي.
- Stage يعرض بيانات تجريبية ثابتة (رقم، عنوان، فيديو placeholder).
- Unsaved changes → تأكيد عند الخروج.

### 16.3 Video Editor (Project)
```
┌ TopBar: ◄ Home | Project name | ✓ Saved | Template: <name> | [Export ▶] ──────────────┐
├ Left 320px ──────────┬ Center ───────────────────────────┬ Right 340px ───────────────┤
│ SLOTS                │  Stage (Preview)                  │ Tabs: [Slot] [Video]       │
│ ┌──────────────────┐ │                                   │ ── Slot tab ──             │
│ │⠿ #10 [thumb] Title│ │  Transport:                       │ Media: [Replace] [Remove]  │
│ │       5.0s   ↑↓ ✕│ │  ⏮ ▶/⏸ ⏭ | ───●──────── 00:12/50 │ Title / Subtitle           │
│ └──────────────────┘ │  Mode: (Item | Full)              │ Rank label (override)      │
│  ... (drag reorder)  │  Timeline bar مع علامات Slots     │ Trim start / Duration      │
│ [+ Add videos]       │                                   │ Fit: inherit/Fill/Fit      │
│ [⇅ Reverse order]    │                                   │ Crop X/Y sliders           │
│ [+ Add empty slot]   │                                   │ Audio: mute / volume       │
│ Drop zone (Explorer) │                                   │ ── Video tab ──            │
│                      │                                   │ Main title                 │
│                      │                                   │ Numbering: direction/start │
│                      │                                   │ Music: replace/remove/vol  │
│                      │                                   │ Original audio: keep/vol   │
└──────────────────────┴───────────────────────────────────┴────────────────────────────┘
```
- **Slot row:** مقبض سحب، شارة الرقم (محسوبة)، thumbnail، العنوان، المدة، أزرار ↑↓ و✕. حالات: *empty* (خط منقط "Drop video here")، *processing* (spinner)، *missing* (⚠ + Relink)، *error*.
- إسقاط ملفات على الـ Slot يستبدله، وعلى الـ Drop zone يملأ الفارغ ثم يضيف (حتى 20) بترتيب الأسماء الطبيعي.
- النقر على Slot يحدده ويقفز بالـ Stage إليه.

### 16.4 Export Dialog (Modal)
- الحقول: File name (افتراضي = اسم المشروع)، Output folder (**Browse…**، افتراضي `Videos/RankingVideoMaker`)، ملخص (عدد الـ Slots، المدة الكلية، الدقة).
- **Validation panel** قبل البدء: أخطاء تمنع التصدير (Slot فارغ: *Remove empty slots*، مقطع مفقود: *Relink*)، وتحذيرات لا تمنع (موسيقى مفقودة، خط غير موجود، HDR).
- **Progress:** شريط + نسبة + المرحلة الحالية + **Cancel**.
- **Success:** ✓ + **Open file** · **Show in folder** · **Close**.
- **Error:** رسالة مفهومة + **Show log** · **Close**.

### 16.5 حالات عامة
- Loading: Spinner داخل العنصر المعني فقط، ولا Blocking overlay إلا أثناء التصدير.
- Errors: Toast للأخطاء العابرة، وحوار للأخطاء التي تمنع المتابعة.
- كل الأزرار تعمل (لا أزرار وهمية).

---

## 17. Project Structure

```
ranking-video-maker/
├─ package.json  tsconfig.json  tsconfig.node.json  tsconfig.web.json
├─ electron.vite.config.ts        # entries: main, preload(index, overlay), renderer(index.html, overlay.html)
├─ electron-builder.yml           # extraResources: resources/bin, resources/fonts
├─ vitest.config.ts               # projects: unit, integration
├─ CLAUDE.md                      # نسخة من Coding Agent Instructions
├─ README.md
├─ docs/SPEC.md                   # هذه الوثيقة
├─ resources/
│  ├─ bin/                        # ffmpeg.exe, ffprobe.exe (gitignored، يملؤها setup:ffmpeg)
│  └─ fonts/                      # Inter, Anton, BebasNeue, Cairo (.ttf) + LICENSES.txt
├─ scripts/
│  ├─ setup-ffmpeg.mjs            # تنزيل + تحقق SHA256 من ffmpeg.lock.json
│  ├─ ffmpeg.lock.json
│  ├─ gen-samples.mjs             # يولّد مقاطع اختبار بـ ffmpeg lavfi
│  └─ smoke.ts                    # Smoke render داخل Electron (--smoke)
├─ samples/
│  └─ templates/top10-neon/template.json   # المثال أعلاه
├─ tests/
│  ├─ unit/        # schema, ranking, timeline, resolve, buildArgs, naming
│  ├─ integration/ # ffmpeg حقيقي على fixtures
│  └─ fixtures/    # يولّدها gen-samples (gitignored) + PNG overlays ثابتة
└─ src/
   ├─ shared/                     # نقي، بلا Electron/Node-specific APIs
   │  ├─ schema.ts                # zod schemas + الأنواع
   │  ├─ defaults.ts              # createDefaultTemplate(), createProject(), ثوابت (MAX_SLOTS=20 …)
   │  ├─ ranking.ts               # rankNumber(), formatRank()
   │  ├─ timeline.ts              # slotStarts, totalDuration, snapToFrame, clampDuration
   │  ├─ resolve.ts               # resolveProject()
   │  ├─ overlaySpec.ts           # buildOverlaySpec(resolved, slotIndex|sample, mode)
   │  └─ ipc.ts                   # أسماء القنوات + أنواع Result/Error codes
   ├─ main/
   │  ├─ index.ts                 # app lifecycle, النوافذ, CSP, حظر الشبكة, تنظيف الإقلاع
   │  ├─ paths.ts                 # كل المسارات (userData, temp, cache, ffmpeg)
   │  ├─ ipc/                     # register*.ts: handlers رفيعة تستدعي services (+ تحقق zod)
   │  ├─ services/
   │  │  ├─ logger.ts  settingsStore.ts  templateStore.ts  projectStore.ts
   │  │  ├─ ffmpegLocator.ts      # إيجاد ffmpeg + فحص القدرات
   │  │  ├─ ffmpegRunner.ts       # spawn + progress + cancel
   │  │  ├─ mediaService.ts       # probe, thumb, proxy queue
   │  │  ├─ overlayRasterizer.ts
   │  │  ├─ renderService.ts      # orchestration (validate→segments→final→cleanup)
   │  │  └─ protocol.ts           # rvm:// allowlisted + Range
   │  └─ render/                  # دوال نقية قابلة للاختبار
   │     ├─ buildRenderPlan.ts  buildSegmentArgs.ts  buildFinalArgs.ts  buildProxyArgs.ts
   │     └─ fileNaming.ts         # unique names, sanitize
   ├─ preload/
   │  ├─ index.ts                 # window.api (contextBridge)
   │  └─ overlay.ts               # قناة صغيرة لصفحة الـ overlay
   └─ renderer/
      ├─ index.html  overlay.html
      └─ src/
         ├─ main.tsx  App.tsx  overlayMain.tsx
         ├─ styles/               # variables.css, fonts.css, global.css
         ├─ stores/               # app, template, project, media, preview, export
         ├─ preview/              # PreviewEngine.ts, useStageScale.ts
         ├─ screens/              # Home/, TemplateEditor/, VideoEditor/
         ├─ components/
         │  ├─ stage/             # Stage, OverlayStage, VideoLayer, TransportBar, TimelineBar
         │  ├─ slots/             # SlotList, SlotRow, SlotProperties, MediaImporter(DropZone)
         │  ├─ template/          # ElementList, TextProperties, VideoBoxProperties, BackgroundProps, ...
         │  ├─ export/            # ExportDialog, ValidationList
         │  └─ ui/                # Button, Field, NumberInput, ColorInput, Select, Toast, Modal
         └─ lib/                  # api.ts (نوع window.api), debounce, format
```

---

## 18. Component Architecture

| Component | المسؤولية (فقط) |
|---|---|
| `HomeScreen` | عرض القوالب/المشاريع، واستدعاء create/duplicate/delete |
| `TemplateCard` | بطاقة واحدة + قائمة الإجراءات |
| `TemplateEditorScreen` | تركيب Layout الثلاثي وربط الـ store |
| `ElementList` | قائمة أقسام القالب وتحديد المحدد |
| `TextProperties` | حقول `TextElement` (أنماط + rect + autoFit) |
| `VideoBoxProperties` / `BackgroundProps` / `RankingProps` / `AudioProps` / `RenderProps` | حقول قسمها فقط |
| `Stage` | حاوية 1080×1920 + scale + طبقاتها |
| `OverlayStage` | رسم النصوص/Border/Decorations من `OverlaySpec` + auto-fit (**مشترك مع الـ Rasterizer**) |
| `VideoLayer` | عرض `<video>/<img>` للـ Slot الحالي (A/B) |
| `TransportBar` / `TimelineBar` | Play/Pause/Seek/Mode وشريط الزمن مع علامات |
| `PreviewEngine` (class) | الساعة، تبديل A/B، مزامنة الموسيقى، لا يعرف React |
| `VideoEditorScreen` | تركيب Layout وربط project store |
| `SlotList` / `SlotRow` | عرض الـ Slots، Drag-reorder، أزرار ↑↓✕ |
| `MediaImporter` | حوار الاستيراد + Drop zone → `media.probe` → ملء الـ Slots |
| `SlotProperties` | حقول Slot المحدد (media, text, trim, fit, crop, audio) |
| `VideoSettings` | Main title، Ranking override، Music، Original audio |
| `ExportDialog` | Validation + اختيار الاسم/المجلد + Progress/Success/Error |
| `RenderManager` (في main: `renderService`) | تنسيق مراحل التصدير. أما الـ UI فيقتصر على الاشتراك بالأحداث |

قاعدة: ملف واحد لا يتجاوز ~300 سطر. أي مكوّن يكبر يُقسَّم.

---

## 19. State Management

**Zustand، 6 stores صغيرة، بلا middleware ثقيل:**

| Store | يحتوي | أين يُحفظ دائماً |
|---|---|---|
| `appStore` | `route` (`home`/`template`/`video`)، `ffmpegStatus`، `settings`، `toasts` | `settings.json` (main) |
| `templateStore` | `template` (المسودة)، `selectedElement`، `dirty` | `template.json` عند Save |
| `projectStore` | `project`، `selectedSlotId`، `saveState` | `projects/<id>.json` (**autosave** بعد 800ms من آخر تعديل + عند الخروج) |
| `mediaStore` | `assets: Record<key, MediaAsset>` (يُحدَّث بـ `media:updated`) | `cache/media/<key>/info.json` (main) |
| `previewStore` | `mode`، `playing`، `time`، `currentSlotIndex` | لا يُحفظ |
| `exportStore` | `status` (`idle/validating/running/success/error/cancelled`)، `progress`، `stage`، `outputPath`، `error` | لا يُحفظ (السجل في ملف) |

**قواعد:** مصدر الحقيقة للـ Template/Project هو الـ store أثناء التحرير، والقرص عند الحفظ. القيم المشتقة (الأرقام، مدد، `slotStarts`) تُحسب بـ selectors من `shared/*`، **ولا تُخزَّن**. الـ `PreviewEngine` يقرأ من الـ stores ولا يملك نسخة من المحتوى.

---

## 20. File System

الجذر: `app.getPath('userData')` = `%APPDATA%/RankingVideoMaker/`

```
templates/<templateId>/ …          (القسم 10.1)
projects/<projectId>.json          (+ .bak عند الحفظ)
cache/media/<assetKey>/{info.json, thumb.jpg, proxy.mp4|proxy.jpg}
temp/render-<jobId>/{job.json, bg.png, fg_XX.png, seg_XX.mkv, list.txt}
logs/app.log (+ app.1.log, app.2.log) · logs/render-<jobId>.log (آخر 10)
settings.json
```
**Output:** مجلد يختاره المستخدم (الافتراضي `%USERPROFILE%/Videos/RankingVideoMaker/`).

**القواعد:**
- **Atomic write:** كل JSON يُكتب إلى `file.tmp` ثم `rename`. وقبل الكتابة ينسخ القديم إلى `.bak`.
- **Temp:** `temp/render-<jobId>/` مع `job.json` `{state, outputPartial, startedAt}`. يُحذف عند النجاح/الفشل/الإلغاء (`finally`). عند **إقلاع التطبيق**: كل `render-*` متبقٍ يُحذف مع `outputPartial` المسجل في `job.json` (وإشعار "Previous export was interrupted").
- **Cache cleanup:** عند الإقلاع تُحذف مجلدات `cache/media/*` غير المشار إليها من أي Project وأقدم من 30 يوماً.
- **أسماء الملفات:** `sanitize` (إزالة `<>:"/\|?*` والمسافات الطرفية والأسماء المحجوزة CON/NUL…)، حد 120 حرفاً. الافتراضي: اسم المشروع.
- **Duplicates:** إن وُجد `name.mp4` يصير `name (2).mp4` … إلخ. كذلك أسماء القوالب/المشاريع عند Duplicate: `Name (copy)`.
- **Output النهائي** يُكتب أولاً `name.mp4.partial` داخل نفس مجلد الوجهة ثم `rename` (ذري). لا يُترك ملف ناقص باسم `.mp4`.
- **المساحة:** قبل الرندر `fs.statfs` على (أ) درايف temp و(ب) درايف الإخراج. المطلوب ≥ `TOTAL × 3MB × 2 + 500MB` على temp وإلا `E_DISK_SPACE`. وكذلك للإخراج `TOTAL × 2MB + 200MB`.
- **ملفات المستخدم الأصلية:** لا تُنسخ ولا تُعدَّل ولا تُحذف أبداً.

---

## 21. Error Handling

كل خطأ له `code` + رسالة بشرية + `detail` للسجل.

| الحالة | الكشف | السلوك |
|---|---|---|
| فيديو تالف | فشل ffprobe / لا video stream | `E_MEDIA_UNREADABLE`: Toast باسم الملف، لا يُضاف، والـ Slot الحالي لا يتغير |
| صيغة غير مدعومة | امتداد خارج القائمة أو ffprobe بلا ستريم صالح | `E_MEDIA_UNSUPPORTED` نفس المعالجة، مع ذكر الصيغ المدعومة |
| FFmpeg غير موجود | `ffmpegLocator` عند الإقلاع (`-version` + capability check) | شريط أحمر في Home، وتعطيل Import/Export، ووصف المسار المتوقع و`npm run setup:ffmpeg`/Settings override |
| FFmpeg يفشل | exit code ≠ 0 | `E_FFMPEG_FAILED`: يُحذف temp و`.partial`، والحوار يعرض آخر 5 أسطر stderr + زر Show log (الملف الكامل في `logs/`) |
| مساحة القرص | فحص مسبق + بحث عن `No space left` في stderr | `E_DISK_SPACE`: رسالة بالمساحة المطلوبة/المتاحة، وتنظيف كامل |
| ملف قيد الاستخدام (مصدر) | فشل قراءة/probe مع EBUSY/EPERM | رسالة "Close other apps using this file"، ويعامل الـ Slot كـ error قابل لإعادة المحاولة |
| ملف الإخراج مقفل | فشل `rename` (EBUSY/EPERM) | يجرب اسماً فريداً تلقائياً، وإن فشل `E_OUTPUT_LOCKED` مع اقتراح مجلد آخر |
| إلغاء المستخدم | `AbortSignal` | إيقاف FFmpeg، حذف temp و`.partial`، حالة `cancelled` (ليست خطأ) |
| صوت غير موجود (clip بلا صوت) | `hasAudio=false` | صمت تلقائي، بلا خطأ |
| ملف الموسيقى مفقود | فحص ما قبل التصدير | تحذير: Relink أو Export without music |
| خط غير موجود | `document.fonts.check` | أيقونة تحذير في Properties، والـ fallback `Inter`/`Segoe UI`، ولا يمنع التصدير |
| Template تالف | فشل JSON.parse/zod | بطاقة خطأ: Restore backup (من `.bak`) / Open folder / Delete، ولا يفتح المحرر |
| Project تالف | نفس الطريقة | Restore backup / Delete |
| Slot فارغ عند التصدير | Validation | يمنع التصدير مع قائمة الـ Slots + زر Remove empty slots |
| التطبيق يُغلق أثناء Export | `job.json` متبقٍ عند الإقلاع | حذف temp و`.partial` + إشعار |
| فشل Rasterizer | Timeout 10s أو أبعاد خاطئة | `E_RASTERIZE_FAILED` + السجل (ويُجرَّب الـ alpha-by-difference إن كان السبب alpha) |
| `uncaughtException` | handler عام | تسجيل + حوار "Something went wrong" مع Show log، مع الحفاظ على autosave |

لا يوجد `try/catch` صامت. كل `catch` يسجّل أو يعرض.

---

## 22. Security & Privacy

- **لا شبكة:** CSP صارم (`default-src 'self'; img-src 'self' rvm: data:; media-src 'self' rvm:; style-src 'self' 'unsafe-inline'; font-src 'self' rvm:`)، و`session.webRequest.onBeforeRequest` يلغي أي `http(s)` (ما عدا `localhost` في وضع dev)، و`setWindowOpenHandler → deny`، ومنع التنقل. لا telemetry ولا auto-update.
- **Electron hardening:** `contextIsolation:true`, `nodeIntegration:false`, `sandbox:true`، وpreload يكشف دوال محددة فقط (لا `ipcRenderer` خام).
- **IPC:** كل مدخل يُتحقق بـ zod. لا يقبل الـ renderer مسارات ملفات للقراءة/الكتابة إلا ضمن حوارات النظام أو إسقاط ملفات (`webUtils.getPathForFile`)، وبعد التحقق (مطلق، ملف عادي، امتداد مسموح).
- **FFmpeg آمن:** `spawn` بمصفوفة، `shell:false`، المسارات أبسولوت دائماً (فلا يُفهم مسار كخيار)، `-protocol_whitelist file,pipe` قبل كل input (يمنع أي قراءة شبكية من ملفات playlist)، ولا نص مستخدم داخل filter graph، وأسماء القطع المؤقتة يولّدها التطبيق فقط.
- **`rvm://` protocol:** للقراءة فقط، ويخدم فقط ما تحت `templates/` و`cache/` وموارد التطبيق (الخطوط). يُحلّ المسار بـ `path.resolve` ويُرفض أي مسار خارج الجذور المسموحة (حماية من `..`). **الفيديوهات الأصلية لا تُخدم أبداً.** يدعم Range requests للـ seek.
- **الملفات المؤقتة:** داخل `userData/temp` (ملف المستخدم الحالي فقط) وتُحذف دائماً.
- **Delete Template:** `shell.trashItem` (Recycle Bin)، فلا حذف نهائي مباشر.

---

## 23. Performance

- **Startup:** لا تحميل ثقيل قبل أول رسم. فحص FFmpeg وتنظيف الـ cache يجريان بعد ظهور النافذة (async).
- **FFmpeg خارج الـ UI:** كل التشغيل في main عبر `spawn` غير متزامن. الواجهة تستقبل أحداثاً فقط.
- **لا RAM للفيديو:** البث عبر `<video src="rvm://…">` + Range. الـ thumbnails فقط (JPEG صغير) في الذاكرة.
- **Proxy:** `ultrafast` بحد 2 عمليات متزامنة. وتُوقَف طابور الـ Proxy مؤقتاً أثناء التصدير ليأخذ الرندر المعالج.
- **Rendering:** تسلسلي (قطعة واحدة في كل مرة) لاستقرار الذاكرة. FFmpeg يستخدم كل الأنوية داخلياً عبر x264 threading.
- **Preview خفيف:** لا re-render عند تعديل النص (تغيير React state فقط). `OverlayStage` يُحسب بـ `useMemo`، وتحديث `time` بـ rAF محدود.
- **Rasterizer:** نافذة واحدة معاد استخدامها، وPNG لكل Slot خلال ~100ms.
- **Autosave:** debounce 800ms.

---

## 24. Testing

### 24.1 Unit (Vitest، بلا Electron/FFmpeg)
- **schema:** Template صحيح يمر · حقل ناقص يأخذ default · نوع خاطئ يُرفض · `schemaVersion` غير معروف يُرفض.
- **ranking:** countdown/ascending، `startNumber`، `format` (`{n}`, `{nn}`)، `rankLabel` override، N=1.
- **timeline:** `slotStarts`، `totalDuration`، `snapToFrame` (30/24/60fps)، `clampDuration`.
- **resolve:** ترتيب الأولويات للـ overrides.
- **buildSegmentArgs / buildFinalArgs:** مقارنة بالمصفوفات المتوقعة: Fill vs Fit، صورة، بلا صوت، mute، fade (أول/وسط/آخر Slot)، مع/بدون موسيقى، loop، أسماء عربية/مسافات في المسارات (تبقى عنصراً واحداً في args).
- **fileNaming:** sanitize، unique `(2)`، الأسماء المحجوزة.

### 24.2 Integration (Vitest + ffmpeg حقيقي)
Fixtures من `gen-samples.mjs` (lavfi `testsrc2` + `sine`): 1920×1080@25 بصوت · 720×1280@30 بلا صوت · 640×480 (4:3)@24 · VFR · HEVC · مقطع صغير جداً (1s) · صورة PNG · **اسم ملف عربي بمسافات**. مع PNG overlays ثابتة.
- **Segment لكل حالة:** تنتج ملفاً بدقة/FPS/مدة صحيحة (ffprobe ±1 frame).
- **Final:** concat لثلاثة Slots مختلفة المصادر → MP4 بمواصفات 14.6 (codec, pix_fmt, fps, audio موجود، duration ≈ المجموع ±0.1s، `faststart` بوجود `moov` قبل `mdat`).
- **ألوان:** Background `#FF0000` ثابت → بكسل مفكوك ضمن تفاوت صغير (يتحقق من مسار bt709).
- **موسيقى:** الخرج صوته ≠ صمت (volumedetect)، والمدة لا تتجاوز TOTAL.
- **تالف:** ملف نصي بامتداد mp4 → `E_MEDIA_UNREADABLE`.
- **Cancel:** بدء رندر طويل + abort → لا ملفات متبقية.

### 24.3 Smoke (`npm run smoke`، داخل Electron بدون واجهة)
يحمّل `samples/templates/top10-neon` + مقاطع مولَّدة، ويجري **الرندر الكامل بما فيه Rasterizer**، ثم يتحقق بـ ffprobe: H.264/AAC/1080×1920/30fps/yuv420p، والمدة، واستخراج frame وفحص أنه غير أسود وأن منطقة النص تحتوي بكسلات بيضاء. ويفشل بكود خروج ≠ 0 عند أي مخالفة. مع اختبار نص عربي (سلاسل "أفضل 10 سيارات") للتحقق من الـ shaping (frame غير فارغ في منطقة النص).

### 24.4 Manual checklist (قبل الإصدار)
Workflow A→B→C كاملاً من الواجهة · Drag&Drop من Explorer · Reorder · Cancel أثناء التصدير · إغلاق التطبيق أثناء التصدير ثم إعادة فتحه · تشغيل الـ MP4 الناتج في VLC والمتصفح ورفعه لتطبيق جوال كاختبار جودة.

---

## 25. Acceptance Criteria

| ID | الوظيفة | المعيار |
|---|---|---|
| AC-T1 | Create Template | ينتج مجلداً بـ `template.json` صالح + `thumb.png`، ويفتح في المحرر خلال ≤ 1s |
| AC-T2 | Save/Load | Save ثم إعادة تشغيل التطبيق ثم Open يعيد نفس الحالة حرفياً (deep-equal) |
| AC-T3 | Save As / Duplicate | ينتج Template جديداً مستقلاً بأصول منسوخة، وتعديل أحدهما لا يؤثر على الآخر |
| AC-T4 | Delete | ينقل لسلة المحذوفات، والمشاريع المرتبطة تعرض "Template missing" |
| AC-T5 | Corrupt Template | لا ينهار التطبيق، وتظهر بطاقة خطأ، وRestore backup يستعيد النسخة السابقة |
| AC-M1 | Import | استيراد 10 مقاطع دفعة واحدة يملأ 10 Slots بالترتيب، وكل Thumbnail يظهر ≤ 2s بعد البدء |
| AC-M2 | Unsupported/corrupt | يُرفض مع رسالة واضحة دون تغيير الـ Project |
| AC-M3 | Replace/Remove | Replace يحتفظ بالنصوص والأرقام ويعيد ضبط trim/crop، وRemove يُفرغ الـ Slot |
| AC-M4 | Reorder | بعد السحب تتحدث الأرقام فوراً في القائمة وفي الـ Preview، ويطابق الناتج |
| AC-R1 | Numbering | countdown 10 slots → 10..1، ascending → 1..10، `startNumber=5` ascending → 5..14، `rankLabel` يتجاوز |
| AC-X1 | Text | عربي وإنجليزي يظهران صحيحين (shaping/RTL)، والـ auto-fit يمنع الفيض، وStroke/Shadow يظهران في Preview والـ Export |
| AC-V1 | Fill/Fit | Fill يملأ الـ Box بقص مركزي (أو حسب crop)، وFit يظهر المقطع كاملاً مع الخلفية، والـ Preview يطابق الـ Export بالعين |
| AC-A1 | Audio | Mute يعطي صمتاً، وKeep يحتفظ بصوت الـ Slot، والموسيقى تُسمع بالمستوى المحدد وتعمل Loop وتتلاشى في النهاية |
| AC-P1 | Preview | Play/Pause/Seek يعملان بدون تقطع ملحوظ، وانتقال Slot→Slot بدون فجوة >100ms |
| AC-E1 | Export success | ينتج MP4 بمواصفات القسم 14.6، ويعمل في VLC والمتصفح، والمدة = المجموع ±0.1s، والصوت متزامن |
| AC-E2 | Export failure | عند فشل FFmpeg: لا ملف ناتج ناقص، ولا temp متبقٍ، وتظهر رسالة + سجل |
| AC-E3 | Cancel | خلال ≤ 3s يتوقف التصدير وتُحذف الملفات المؤقتة و`.partial` |
| AC-E4 | Responsiveness | أثناء التصدير تبقى الواجهة تستجيب (يمكن تحريك النافذة والضغط على Cancel) |
| AC-E5 | Reuse | Use Template ثلاث مرات بمحتوى مختلف ينتج ثلاثة فيديوهات بنفس التصميم دون تعديل القالب |

---

## 26. Technical Decisions

| Decision | Choice | Reason |
|---|---|---|
| Application type | Desktop (Electron) | FFmpeg محلي، ملفات Windows، خصوصية، وChromium ثابت |
| Framework | Electron + electron-vite | أقل إعداد، ولغة واحدة |
| Language | TypeScript strict | أنواع مشتركة وأخطاء أقل |
| UI | React + CSS Modules | بسيط ومألوف، بلا UI kit |
| FFmpeg integration | Bundled binaries + `spawn(args[])` | موثوق وآمن، ولا wrapper |
| Text/overlay rendering | Chromium → PNG → `overlay` | Preview=Export، عربي، بلا escaping، تأثيرات CSS |
| Rendering strategy | Segment per slot → concat copy → final audio mix | استقرار، progress دقيق، cancel سهل، filter graph صغير |
| Intermediate audio | PCM داخل MKV | تجنب فجوات AAC عند الدمج |
| Compositing color | RGB (`gbrp`) ثم تحويل bt709 واحد | ألوان صحيحة دون تحويلات ضمنية متعددة |
| Template storage | JSON folder + zod | بلا DB، قابل للنسخ والتحقق |
| Project storage | JSON file + autosave | الحد الأدنى لإعادة فتح العمل |
| State management | Zustand (6 stores) | بسيط، بلا boilerplate |
| Preview | HTML `<video>` على Proxy + DOM overlay | فوري، بلا rendering |
| Transitions | `none` / `fadeBlack` فقط | يعمل داخل الـ Segment، ويحافظ على concat-copy |
| Slot layout | تصميم واحد لكل الـ Slots | يحقق "Design ثابت / Content متغير" ويبسّط النموذج |
| Packaging | electron-builder (NSIS + portable) + FFmpeg في `extraResources` | معيار، وبدون اعتماد على تثبيت خارجي |
| Testing | Vitest + Smoke render حقيقي | يثبت الجودة بلا أدوات UI testing ثقيلة |
| Encoding | libx264 CRF 18 (software) | توافق وجودة؛ NVENC مؤجل |

---

## 27. Risks

| Risk | السبب | التأثير | الحل |
|---|---|---|---|
| **Overlay alpha/DPI في offscreen window** | سلوك Electron/Windows scaling | PNG بحجم/شفافية خاطئة | تحقق أبعاد + alpha إلزامي وSpike في Step 9، وبديل alpha-by-difference، وضبط `zoomFactor=1`/`deviceScaleFactor=1` |
| FFmpeg compatibility | اختلاف builds | فلتر/خيار مفقود | تثبيت build بالإصدار والـ SHA، وفحص القدرات عند الإقلاع |
| ألوان خاطئة | تحويلات YUV/RGB ضمنية | ألوان باهتة/مائلة | مسار bt709 صريح + اختبار لون تلقائي |
| HDR/10-bit من الموبايل | لا tone mapping | ألوان مسطحة | تحذير في v1، وtonemap مؤجل |
| ملفات كبيرة (4K / ساعات) | فك تشفير ثقيل | بطء | `-ss` قبل `-i` لقص مبكر، وProxy، وحد مدة Slot، ولا تحميل RAM |
| أداء الرندر | x264 `medium` على CPU ضعيف | وقت طويل | خيار preset `fast/veryfast` في Render settings |
| Audio sync | VFR/اختلاف مدة صوت-فيديو | انحراف | `fps` CFR + `apad/atrim` بمدة محددة لكل Slot + PCM وسيط + اختبار تكامل |
| Font rendering | خط غير مثبت | شكل مختلف | خطوط مضمّنة + استيراد خط للقالب + تحذير + fallback |
| Preview لا يشغّل بعض الصيغ | HEVC/MKV | Slot لا يعاين | Proxy دائماً بـ H.264 |
| Memory | صور PNG كبيرة/Proxy كثيرة | استهلاك | PNG واحد لكل Slot يُحذف بعد الرندر، وproxy بحد 720px |
| Windows packaging | حجم/مسارات/توقيع | تشغيل فاشل | `extraResources` + اختبار على جهاز نظيف + مسارات عبر `process.resourcesPath` |
| SmartScreen | عدم توقيع | تحذير عند التثبيت | مقبول للاستخدام الشخصي، وPortable build كبديل |
| مسارات Unicode/عربية | سلوك Windows | فشل ffmpeg | spawn بمصفوفة، واختبار تكامل بملف باسم عربي |

---

## 28. Implementation Specification

نفّذ بالترتيب. **لا تنتقل للخطوة التالية قبل تحقق "شرط النجاح".**

### Step 0 — Project scaffold
- **نبني:** المستودع وفق القسم 31 (First Implementation State)، وسكربتات `package.json`.
- **ملفات:** `package.json`, `tsconfig*.json`, `electron.vite.config.ts`, `vitest.config.ts`, `electron-builder.yml`, `scripts/setup-ffmpeg.mjs`.
- **Deps:** حسب القسم 8.
- **نجاح:** `npm install` ثم `npm run setup:ffmpeg` ثم `npm run dev` يفتح نافذة فارغة، و`npm run typecheck` و`npm test` (ولو بدون اختبارات بعد) يمران.

### Step 1 — Application shell
- **نبني:** النافذة الرئيسية، preload، `window.api` الأولي (`app.getStatus`)، CSP وحظر الشبكة، `paths.ts`، `logger.ts`، `ffmpegLocator`، التوجيه بين 3 شاشات (placeholders حقيقية بالتنقل)، `appStore`، مكونات `ui/*` الأساسية، وبروتوكول `rvm://`.
- **نجاح:** تظهر Home مع حالة FFmpeg (✓ version)، وإخفاء FFmpeg يُظهر الشريط الأحمر، ولا طلبات شبكة.

### Step 2 — Template model
- **نبني:** `shared/schema.ts`, `defaults.ts`, `ranking.ts`, `timeline.ts`, `resolve.ts` + اختبارات unit.
- **نجاح:** `samples/templates/top10-neon/template.json` يمر بالتحقق، وكل اختبارات القسم 24.1 الخاصة بها تمر.

### Step 3 — Template storage
- **نبني:** `templateStore` (list/get/create/save/saveAs/duplicate/delete/restoreBackup/importAsset)، `projectStore`، `settingsStore`، الكتابة الذرية، و`registerTemplateIpc`، وشاشة Home الحقيقية (بطاقات، New/Duplicate/Delete)، وبطاقة القالب التالف.
- **نجاح:** AC-T1..T5 (باستثناء thumbnail الذي يكتمل في Step 9).

### Step 4 — Media import
- **نبني:** `mediaService` (probe، thumb، proxy queue بحد 2)، `media:updated`، `MediaImporter` (حوار + Drop)، `mediaStore`، `webUtils.getPathForFile`.
- **نجاح:** AC-M1 وAC-M2، و`proxy.mp4` يعمل في `<video>` عبر `rvm://` مع seek.

### Step 5 — Slot management (Video Editor)
- **نبني:** `VideoEditorScreen`، `SlotList/SlotRow`، `SlotProperties` (media, title, subtitle, trim, duration)، Replace/Remove/Reorder (Drag + ↑↓ + Reverse)، Add empty slot، `projectStore` + autosave، Use Template من Home.
- **نجاح:** AC-M3 وAC-M4، وإغلاق التطبيق وإعادة فتحه يعيد المشروع كما كان، والملف المفقود يظهر ⚠.

### Step 6 — Ranking system
- **نبني:** `VideoSettings` (direction، startNumber، rankLabel لكل Slot)، وعرض الرقم المحسوب في SlotRow.
- **نجاح:** AC-R1.

### Step 7 — Text system + Template Editor
- **نبني:** `overlaySpec.ts`، `OverlayStage` (auto-fit، stroke، shadow، background، RTL)، `fonts.css`، `TemplateEditorScreen` بكل أقسام Properties، السحب للتحريك، استيراد الخطوط/الصور، تحذير الخط المفقود.
- **نجاح:** AC-X1 في الـ Stage (Preview فقط حتى الآن)، وتعديل القالب وحفظه ينعكس في Project جديد.

### Step 8 — Preview
- **نبني:** `Stage`, `VideoLayer` (A/B)، `PreviewEngine`، `TransportBar`، `TimelineBar`، Item/Full mode، مزامنة الموسيقى والصوت الأصلي.
- **نجاح:** AC-P1، وAC-V1 في الـ Preview.

### Step 9 — FFmpeg pipeline
- **أولاً (Spike إلزامي):** `overlayRasterizer` يُنتج `fg.png` و`bg.png` بالأبعاد الصحيحة وقناة alpha، (وطبّق alpha-by-difference إن لزم).
- **ثم:** `buildSegmentArgs/buildFinalArgs/buildRenderPlan`، `ffmpegRunner`، `renderService` (بدون UI بعد)، `fileNaming`، وتوليد thumbnail القالب عند Save، و`scripts/smoke.ts`، و`gen-samples.mjs`.
- **نجاح:** `npm run smoke` يخرج 0، وملف MP4 حقيقي بمواصفات 14.6 يُشغَّل في VLC، واختبارات 24.1 (buildArgs) و24.2 (بدون موسيقى) تمر.

### Step 10 — Audio
- **نبني:** منطق الصوت في `buildSegmentArgs`/`buildFinalArgs` (mute/volume/fades)، والموسيقى (mix/loop/fade-out)، وواجهات Audio في القالب والـ Video tab.
- **نجاح:** AC-A1، واختبارات التكامل للصوت (volumedetect) تمر.

### Step 11 — Export
- **نبني:** `ExportDialog` (Validation، الاسم/المجلد، Progress/Cancel/Success/Error)، `exportStore`، أحداث `render:progress/finished`، واستبدال/إعادة تسمية `.partial`.
- **نجاح:** AC-E1..E5 من الواجهة الحقيقية.

### Step 12 — Error handling
- **نبني:** مصفوفة القسم 21 كاملة: فحص القرص، التنظيف عند الإقلاع (`job.json`)، المعالج العام، رسائل الأخطاء، سجل الرندر.
- **نجاح:** كل صف في الجدول جُرِّب يدوياً أو آلياً (قتل العملية أثناء التصدير ثم إعادة الفتح يُنظف الملفات).

### Step 13 — Testing
- **نبني:** استكمال 24.1 و24.2 و24.3، وقائمة 24.4.
- **نجاح:** `npm test` و`npm run test:integration` و`npm run smoke` كلها خضراء.

### Step 14 — Packaging
- **نبني:** `electron-builder.yml` (NSIS + portable، `extraResources` لـ `resources/bin` و`fonts`)، أيقونة، واستخدام `process.resourcesPath` لتحديد ffmpeg في الإنتاج.
- **نجاح:** `npm run dist` ينتج Installer يعمل على جهاز Windows نظيف (بدون Node/FFmpeg)، وينفذ Workflow كاملاً وينتج MP4 صالحاً.

### First Implementation State — ما يجب أن يوجد قبل كتابة الكود

1. **المستودع:** هيكل المجلدات في القسم 17 (مجلدات فارغة مع `.gitkeep` حيث لزم) + `docs/SPEC.md` + `CLAUDE.md`.
2. **ملفات الإعداد:** `package.json` (السكربتات: `dev`, `build`, `typecheck`, `test`, `test:integration`, `smoke`, `setup:ffmpeg`, `gen:samples`, `dist`)، `tsconfig*.json` (strict)، `electron.vite.config.ts`، `vitest.config.ts`، `electron-builder.yml`، `.gitignore` (يشمل `node_modules`, `out`, `dist`, `resources/bin/*.exe`, `tests/fixtures/generated`).
3. **Dependencies:** مثبّتة بإصدارات دقيقة (القسم 8).
4. **Template مثال:** `samples/templates/top10-neon/template.json` (المثال في 10.3).
5. **Sample data:** `gen-samples.mjs` يولّد مقاطع الاختبار (القسم 24.2) و`music.mp3` قصيرة (sine) في `tests/fixtures/generated`.
6. **الخطوط:** ملفات OFL الأربعة في `resources/fonts` مع الترخيص.
7. **FFmpeg location strategy:** Dev: `resources/bin/ffmpeg.exe` و`ffprobe.exe` (يملؤها `setup:ffmpeg` من gyan.dev بحسب `ffmpeg.lock.json`). Production: `process.resourcesPath/bin/`. الأولوية: `settings.ffmpegPathOverride` ← مسار التطبيق ← خطأ واضح (لا بحث في PATH تلقائياً لتجنب نسخ مختلفة).
8. **متطلبات البيئة:** Windows 10/11 x64، Node.js ≥ 20 LTS، npm ≥ 10، Git، ~1GB مساحة حرة، (اختياري) VLC لفحص النتائج.

---

## 29. Definition of Done

يُعتبر المشروع منتهياً فقط إذا استطاع المستخدم، على جهاز Windows نظيف بعد تثبيت الـ Installer:

- [ ] فتح التطبيق بسرعة، وظهور Home بحالة FFmpeg سليمة.
- [ ] إنشاء Template جديد وتعديل تصميمه وحفظه، أو فتح قالب موجود.
- [ ] إنشاء فيديو منه، وإضافة 10 مقاطع بالاستيراد أو السحب (بما فيها اختلاف الدقة/FPS/الاتجاه).
- [ ] ترتيب المقاطع (Drag/↑↓/Reverse) وتحديث الأرقام تلقائياً.
- [ ] تعديل العناوين والنصوص (عربي وإنجليزي) والترتيب (direction/start/label).
- [ ] رؤية Preview (Item وFull) مطابق للتصميم.
- [ ] Export، ومشاهدة Progress، وإمكانية Cancel بنظافة.
- [ ] الحصول على MP4 صالح (H.264/AAC/1080×1920/30fps) يعمل في VLC والمتصفح ومقبول عند الرفع للمنصات.
- [ ] إعادة استخدام نفس Template لفيديو جديد بمحتوى مختلف دون إعادة تصميم.
- [ ] إغلاق التطبيق وإعادة فتحه واسترجاع المشاريع والقوالب.
- [ ] `npm run typecheck && npm test && npm run test:integration && npm run smoke && npm run dist` كلها ناجحة.
- [ ] لا أزرار وهمية، ولا TODO في وظائف أساسية، ولا ميزات خارج النطاق.

---

## 30. Instructions for Coding Agent

1. **اقرأ الوثيقة بالكامل** قبل كتابة أي كود.
2. **لا تعيد تصميم المشروع** دون سبب تقني موثّق (اكتب السبب في commit/ملاحظة).
3. **لا تضف Features خارج Scope** (القسم 4 وAppendix A للأفكار المؤجلة فقط).
4. **لا تضف Dependencies** خارج قائمة القسم 8 دون حاجة حقيقية ومبرر مكتوب.
5. **لا تترك أزراراً وهمية.** أي عنصر واجهة ظاهر يجب أن يعمل أو لا يُعرض.
6. **لا تضع TODO بدلاً من الوظائف الأساسية.**
7. **لا Mock Rendering:** كل Export يستخدم FFmpeg الحقيقي. ولا Fake Preview: الـ Preview يستخدم Proxy حقيقياً ونفس `OverlayStage`.
8. **حافظ على التطابق:** أي منطق يؤثر على الشكل أو التوقيت يجب أن يعيش في `src/shared` ويُستخدم في الـ Preview والـ Render معاً.
9. **FFmpeg:** ابنِ args كمصفوفات فقط، بلا shell، وبلا نص مستخدم داخل filter graph، ومع `-protocol_whitelist file,pipe` قبل كل input.
10. **ابدأ Step 9 بالـ Spike الخاص بالـ Rasterizer** قبل بناء بقية الـ Pipeline.
11. **اختبر كل Feature بعد تنفيذها** (unit أو integration أو يدوياً بحسب طبيعتها)، وأصلح الأخطاء **قبل** الانتقال للخطوة التالية.
12. **شغّل `npm run typecheck` و`npm test`** بعد كل خطوة، و`npm run build` قبل اعتبار المهمة مكتملة.
13. **نفّذ Render حقيقياً** لفيديو اختبار (`npm run smoke`)، **وتحقق بـ ffprobe** من الملف الناتج وأنه قابل للتشغيل.
14. **حافظ على Architecture بسيطة:** services صغيرة، ودوال نقية للـ args، وملفات ≤ ~300 سطر، وأسماء واضحة، وبلا طبقات تجريد غير مطلوبة.
15. **لا تكتب `catch` صامتاً.** كل خطأ يُسجَّل أو يُعرض بكود من القسم 21.
16. **لا تلمس ملفات المستخدم الأصلية** (قراءة فقط).
17. **عند الغموض:** اختر الحل الأبسط المتوافق مع هذه الوثيقة، ودوّن القرار.
18. **سجّل ما أنجزته** في نهاية كل خطوة: ما بُني، وما اختُبر، وما بقي.

---

## Appendix A — Future Considerations (غير داخلة في v1 ولا في Architecture)

- Crossfade/Slide transitions عبر `xfade` (يتطلب إعادة تشفير مرحلة الدمج).
- أنيميشن للرقم/النص (تسلسل PNG أو WebM بشفافية).
- Batch: استيراد عناوين من CSV/Excel وإنتاج عدة فيديوهات دفعة واحدة.
- Hardware encoding (NVENC/QSV) كخيار.
- Undo/Redo.
- Audio ducking للموسيقى أثناء الصوت الأصلي.
- Intro/Outro Slots.
- HDR → SDR tone mapping.
- خلفية Blur للـ Fit، وزوايا مستديرة للـ Video Box.
- Aspect ratios أخرى (1:1، 4:5)، وتخطيط مخصص لكل Slot.
- Auto-captions محلية.
- دعم macOS.
