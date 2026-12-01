# Template-Based Ranking Video Maker
## Master Engineering Specification — Revision 1

**Version:** 1.1
**Status:** Implementation Ready
**Scope:** Local Windows Template-Based Ranking Video Maker

> هذه النسخة هي **المرجع الرسمي الوحيد** للمشروع وتلغي v1.0.
> **قاعدة قراءة الوثيقة:** كل ما هو مكتوب كـ **Requirement** (WHAT) ملزم. أما ما هو معنون بـ *Reference* أو *Recommended* أو موجود في Appendix B فهو اقتراح غير ملزم (HOW)، ولمهندس الكود استبداله بما هو أفضل أو أبسط بشرط تحقيق الـ Requirement. القرارات المعمارية الكبرى (Desktop، Template/Instance، التخزين بملفات JSON، نص الـ Preview = نص الـ Export) ملزمة.
> **المعادلة الأساسية:** `Template → Video Instance → Media → Edit → Preview → Render → MP4`
> الاسم الكودي: **RVM**.

---

## 1. Executive Summary

**المنتج:** تطبيق Windows محلي لصناعة فيديوهات Ranking/Countdown عمودية (9:16). يصمّم المستخدم **Template** مرة واحدة، ثم ينشئ منه عدداً غير محدود من **Video Instances**. في كل Instance يضيف المقاطع والنصوص ويرتّب ويعاين ويصدّر MP4.

**القرارات الكبرى:**

| # | القرار |
|---|---|
| 1 | **Desktop App (Electron + TypeScript + React).** Chromium المدمج يعطي محرك نص واحداً للـ Preview وللتصدير (ضروري للعربية)، وNode يدير FFmpeg والملفات. |
| 2 | **Template ≠ Video Instance.** الـ Template هو التصميم فقط. الـ Instance يحتوي **المحتوى + نسخة مجمّدة (Snapshot) من التصميم**. تعديل الـ Template لا يغيّر Instances الموجودة، ويمكن تحديثها صراحةً بأمر "Update design". (§9.1) |
| 3 | **Slot duration واضح:** المدة الفعلية = `min(المدة المطلوبة، المتاح من المقطع)`. المقطع الأقصر **يقصّر الـ Slot**، والأطول **يُقتطع**. لا Loop ولا Freeze ولا شاشة سوداء. (§10.3) |
| 4 | **العربية Requirement من الدرجة الأولى** (shaping، RTL، Mixed، خطوط، Parity بين Preview وExport). (§17) |
| 5 | **FFmpeg مضمّن**، يُشغَّل بمصفوفة arguments بلا shell، والتقدم **حقيقي** من مخرجات FFmpeg. (§15) |
| 6 | **التخزين = ملفات JSON** (لا Database). Instance يُحفظ تلقائياً، وTemplate يملك Save صريحاً + Draft تلقائي. (§22) |
| 7 | **Undo/Redo** لتعديلات المحتوى والتصميم الأساسية، داخل الجلسة. (§22) |
| 8 | **Validation مركزي** للـ Template والـ Instance قبل الـ Preview والـ Export. (§11) |
| 9 | **الانتقالات:** `cut` و`fade` (Fade through black) فقط، على مستوى Template مع Override على الـ Instance والـ Slot. (§15.4) |
| 10 | **Packaging:** Installer لـ Windows يعمل بدون أي بيئة تطوير ويضم FFmpeg والخطوط. (§24) |

---

## 2. Product Definition

- **المشكلة:** كل فيديو Top 10 في محرر عام يكرر نفس العمل (الرقم، النص، المقطع، التصدير).
- **المستخدم:** شخص واحد (صاحب القناة) على Windows 10/11 x64، بلا معرفة بـ FFmpeg، ويكتب بالعربية والإنجليزية.
- **المنتج:** يفصل **Design** (ثابت في Template) عن **Content** (متغير في Video Instance).
- **أهم Workflow:** New Video from Template → أسقط المقاطع → عدّل العناوين → Preview → Export.
- **ليس:** محرر فيديو عام، ولا Timeline Editor، ولا منصة.

### مسرد المصطلحات (ملزم في الكود والواجهة)

| المصطلح | المعنى |
|---|---|
| **Template** | تصميم قابل لإعادة الاستخدام (Canvas، خلفية، تخطيط، أنماط نص، افتراضيات). لا يحتوي مقاطع المستخدم. |
| **Video Instance** (يُسمى في الواجهة **Video**) | فيديو واحد قيد العمل: المحتوى كله + Snapshot من تصميم Template وقت إنشائه. |
| **Slot** | موضع ترتيب واحد داخل الـ Instance (مقطع + نصوص + إعدادات). |
| **MediaAsset** | وصف تقني لملف وسائط (probe، thumbnail، proxy). ملف المستخدم الأصلي لا يُنسخ. |
| **Design Snapshot** | نسخة التصميم المدمجة داخل الـ Instance. |

---

## 3. Goals

1. MP4 (H.264/AAC، 1080×1920، 30fps) صالح للنشر على Shorts/Reels/TikTok.
2. تحويل Template جاهز إلى فيديو جديد في دقائق.
3. تطابق Preview مع Export في النص (بما فيه العربي) والتموضع والـ crop.
4. Progress حقيقي وإلغاء آمن.
5. عدم ضياع العمل (Autosave) وإمكانية التراجع (Undo/Redo).
6. خصوصية كاملة: لا اتصال بالإنترنت.
7. بنية صغيرة سهلة الصيانة، وتشغيل على Windows نظيف.

## 4. Non-Goals

### Out of Scope (ممنوع في v1)
User accounts · Login · Cloud · SaaS · Payments · **Database** · Marketplace · Collaboration · Online storage · AI video generation · AI editing · **Full timeline editor** · Advanced color grading · Advanced effects editor · Plugin system · Microservices · Distributed rendering · Complex job queues · Enterprise architecture · Auto-update · i18n للواجهة (الواجهة إنجليزية، **ومحتوى النص عربي/إنجليزي بالكامل**) · macOS/Linux · Keyframe animation · Per-slot custom layout · Crossfade بالتداخل (overlap) · Loop/Freeze للمقاطع القصيرة · Version history.

> **ملاحظة:** Undo/Redo **داخل النطاق** في هذه النسخة (كان خارجه في v1.0).
> الأفكار المؤجلة في **Appendix A** فقط ولا تؤثر على Architecture.

---

## 5. User Workflow

### Workflow A — إنشاء Template
1. Home → **New Template** → الاسم + Canvas preset (`1080×1920` افتراضي أو `720×1280`). يُنشأ مجلد القالب فوراً بتصميم افتراضي صالح ويُفتح في Template Editor.
2. تعديل: Canvas/FPS · Background (لون/Gradient/صورة) · Video Box (موضع، حجم، Fill/Fit، Border) · العناصر النصية الأربعة (Main Title, Rank Number, Item Title, Subtitle): موضع، خط، حجم، وزن، لون، محاذاة، اتجاه، Stroke/Shadow/Background · Ranking (اتجاه، بداية، صيغة، نوع الأرقام) · Slots (حدود العدد، العدد والمدة الافتراضيان) · Transition · Audio · Decorations · Render quality.
3. **Save** صريح (يُكتب `template.json` ويُولَّد thumbnail). التعديلات غير المحفوظة تُحفظ تلقائياً كـ Draft (§22).

### Workflow B — إنشاء فيديو
1. Home → **Use Template** على بطاقة القالب → التحقق من صلاحية القالب (§11) → إنشاء **Video Instance** جديد يحمل Snapshot من التصميم وعدد Slots فارغة = العدد الافتراضي.
2. إسقاط/استيراد مقاطع متعددة: تملأ الـ Slots الفارغة بالترتيب (وتُضاف Slots عند الحاجة حتى `maxCount`). تظهر Thumbnails.
3. تعديل Main Title وعنوان/وصف كل Slot (عربي أو إنجليزي).
4. إعادة الترتيب (Drag / ↑↓ / Reverse). الأرقام تتحدث تلقائياً.
5. ضبط Trim/Duration/Fit/Crop/Audio/Transition لكل Slot عند الحاجة.
6. Preview (Item أو Full). الـ Autosave يعمل طوال الوقت، وUndo/Redo متاحان.
7. **Export** → الاسم والمجلد → Validation → Progress حقيقي → Success.

### Workflow C — إعادة الاستخدام
- **Use Template** مرة أخرى → Instance جديد نظيف بنفس التصميم دون إعادة تصميم.
- **Duplicate Video** لتعديل فيديو سابق مع محتواه.
- بعد تحسين الـ Template: داخل Instance قديم **Update design from template** (اختياري، بتأكيد) يطبّق التصميم الجديد ويحتفظ بالمحتوى.

---

## 6. Functional Requirements

**FR-T Template**
T1 Create · T2 Open · T3 Save · T4 Save As · T5 Duplicate · T6 Delete (Recycle Bin) · T7 Restore backup عند التلف · T8 Thumbnail عند Save · T9 Draft autosave + Recovery · T10 Validation.

**FR-I Video Instance**
I1 Create from Template (Snapshot) · I2 Open · I3 Autosave (لا Save يدوي) · I4 Rename · I5 Duplicate · I6 Delete (Recycle Bin) · I7 Update design from template · I8 Validation · I9 Export.

**FR-M Media**
M1 Import (حوار متعدد) · M2 Drag & Drop من Explorer · M3 Replace · M4 Remove · M5 Reorder (Drag + ↑↓ + Reverse) · M6 **Thumbnail لكل وسيط** · M7 Preview proxy تلقائي · M8 Trim Start + Duration (§10.3) · M9 Relink للملف المفقود.
- أنواع الإدخال في §13.

**FR-S Slot**
S1 Add empty slot · S2 Remove slot · S3 العدد بين `minCount` و`maxCount` للقالب (≤ 20) · S4 Title/Subtitle/RankLabel · S5 Fit/Crop · S6 Audio override · S7 Transition override.

**FR-R Ranking**
R1 رقم تلقائي · R2 `countdown` (N→1) / `ascending` (1→N) · R3 `startNumber` · R4 `format` (`{n}`, `{nn}`) · R5 `rankLabel` لكل Slot · R6 `numerals`: `latin` أو `arabic-indic`. الأرقام **تُحسب ولا تُخزَّن**.

**FR-X Text** — Main Title / Rank Number / Item Title / Subtitle: Font، Size، Weight، Align، Vertical align، Direction (`auto|ltr|rtl`)، Position/Size، Color، Stroke، Shadow، Background badge، Uppercase، Auto-fit، تعدد الأسطر. التفاصيل في §17.

**FR-V Video** — Canvas · Fill (crop) · Fit (letterbox فوق الخلفية) · Crop offset · Video Box · Fit override لكل Slot.

**FR-A Audio** — موسيقى (استبدال/إزالة/استخدام موسيقى القالب) · Volume · Loop · Fade-out · Keep/Mute للصوت الأصلي (عام + لكل Slot) · Volume للأصلي.

**FR-P Preview** — Play/Pause · Seek · Current item · Item loop · Full · موسيقى · محاكاة الانتقالات.

**FR-E Export** — MP4/H.264/AAC · Progress حقيقي · Elapsed · Cancel · منع التصدير المتكرر · Success/Error/Cancelled · Output folder · اسم غير مكرر.

**FR-U Undo/Redo & Autosave** — §22.

---

## 7. Non-Functional Requirements

| المجال | الهدف |
|---|---|
| Startup | نافذة قابلة للاستخدام ≤ 3s |
| فتح Template/Instance | ≤ 500ms |
| Thumbnail | ≤ 2s بعد الاستيراد لمقطع عادي |
| Proxy | ≥ 5× realtime لمقطع 1080p (في الخلفية) |
| Preview start/seek | ≤ 300ms بعد جاهزية الـ Proxy |
| Render speed | ≥ 1× realtime على لابتوب متوسط |
| UI | لا تجمّد أثناء أي عملية FFmpeg |
| الذاكرة | لا تحميل فيديو في RAM |
| Autosave | يكتمل ≤ 1s بعد آخر تعديل، ولا يسبب تقطعاً في الواجهة |
| الموثوقية | فشل Export لا يفسد Template/Instance ولا يترك ملفات ناقصة |
| الخصوصية | صفر اتصالات شبكة |
| المنصة | Windows 10/11 x64، بدون أي تثبيت إضافي |

---

## 8. Technology Stack

**ملزم:** تطبيق Desktop يضم Chromium (لأسباب §17) وFFmpeg مضمّن. **باقي الاختيارات Recommended** ويمكن استبدالها بمكافئ بنفس البساطة.

| الطبقة | الاختيار | لماذا / لماذا لا أكبر |
|---|---|---|
| **Language** | TypeScript (strict) | أنواع مشتركة بين main وrenderer. لا حاجة لـ Rust/C++ لأن FFmpeg يقوم بالعمل الثقيل. |
| **Desktop (ملزم)** | **Electron** (أحدث Stable، ≥ 33) | Chromium = محرك نص واحد للـ Preview والتصدير (shaping العربي وRTL والـ stroke/shadow بلا كتابة محرك نص)، ويشغّل H.264/AAC في `<video>`. Tauri يتطلب Rust وWebView2 بسلوك نص مختلف ولا يضيف قيمة. حجم الحزمة الكبير مقبول لاستخدام شخصي. |
| **Frontend** | React + Vite (عبر `electron-vite`) | 3 شاشات بلا router. |
| **Native layer** | Electron main (Node) | Services + IPC. لا HTTP server. |
| **FFmpeg (ملزم)** | `ffmpeg`/`ffprobe` مضمّنان، `spawn` بمصفوفة args، `shell:false` | بلا wrapper؛ دوال نقية تبني الـ args وتُختبر. |
| **State** | Zustand | stores صغيرة. |
| **Validation** | zod (أو مكافئ) | Schema + أنواع + رسائل خطأ مقروءة. |
| **Styling** | CSS Modules + variables | بلا UI kit. |
| **Storage (ملزم)** | JSON + كتابة ذرية | لا Database. |
| **Build/Package** | `electron-vite` + `electron-builder` (NSIS) | معيار، ويدعم تضمين الملفات الخارجية. |
| **Testing** | Vitest + سكربتات Smoke/Real-file داخل Electron | بلا أدوات UI ثقيلة. |
| **Fonts** | خطوط OFL مضمّنة: Inter, Anton, Bebas Neue, **Cairo (عربي)** + استيراد `.ttf/.otf` | §17. |

**FFmpeg build:** Windows x64 بإصدار مثبت وSHA256 في `scripts/ffmpeg.lock.json`. الحد الأدنى للقدرات: `libx264`, `aac`, decoders لـ H.264/HEVC/VP9/AV1/MPEG-4/ProRes, وفلاتر `scale/crop/overlay/fps/fade/afade/amix/apad/atrim/aresample`. تُفحص عند الإقلاع. الاستخدام شخصي (GPL مقبول)، وأي توزيع عام يحتاج مراجعة ترخيص.

---

## 9. Architecture

```
┌──────────── Renderer (React, sandboxed) ───────────┐        ┌────────────── Main (Node) ───────────────┐
│ Home / TemplateEditor / VideoEditor                │  IPC   │ TemplateStore  VideoStore  SettingsStore │
│ Stage = Background + VideoLayer + OverlayStage     │◄──────►│ MediaService (probe/thumb/proxy)         │
│ PreviewEngine · Zustand stores · History           │ typed  │ OverlayRasterizer (hidden window)        │
└────────────────────────────────────────────────────┘ preload│ RenderService → FfmpegRunner (spawn)     │
                                                              │ Validation (shared) · Logger · Protocol  │
                                                              └──────────────────────────────────────────┘
   OverlayStage (React) يُرسم في الـ Preview وفي نافذة مخفية ──► PNG شفاف ──► FFmpeg overlay
```

**مبادئ ثابتة:**
1. **منطق مشترك نقي** في `src/shared` (ranking, timeline/durations, resolve, validate, overlaySpec). يُستخدم في Preview وRender وTests. هذا ضمان التطابق.
2. **Main يملك كل I/O**. الـ Renderer لا يلمس نظام الملفات، ولا يقرأ ملفات المستخدم الأصلية.
3. **IPC:** `Result<T> = {ok:true,data} | {ok:false,error:{code,message,detail?}}`، وكل مدخل يُتحقق منه.
4. **تطبيق بنسخة واحدة** (single-instance lock) لمنع كتابتين متزامنتين على نفس البيانات.

### 9.1 Template vs Video Instance (قرار نهائي)

**ما الذي يعيش في Template (Design — ثابت):**
Canvas/Resolution/FPS · Background · Video Box · أنماط ومواضع العناصر النصية · Decorations · Ranking style (direction/startNumber/format/numerals افتراضياً) · حدود وافتراضيات الـ Slots (`minCount`, `maxCount`, `defaultCount`, `defaultDuration`) · Transition الافتراضي · Audio defaults (+ موسيقى افتراضية) · Render settings · النص الافتراضي للعنوان الرئيسي.

**ما الذي يعيش في Video Instance (Content — متغير):**
Main Title · قائمة الـ Slots (مقاطع، عناوين، أوصاف، rankLabel، trim، duration، fit/crop، audio، transitionIn) · Overrides (ranking، transition، موسيقى، صوت أصلي) · اسم التصدير. **+** `design`: Snapshot مجمّد من التصميم.

**الإنشاء:** `Use Template` ← Validation للقالب (أخطاء تمنع) ← إنشاء `videos/<id>/` ← **نسخ عميق** لـ `template.json` إلى `design` ونسخ مجلد `assets/` للقالب إلى `videos/<id>/assets/` ← `mainTitle` = نص العنوان في التصميم ← `defaultCount` Slots فارغة ← حفظ.

**نسخ أم ربط؟ → نسخ (Snapshot).** الأسباب:
1. **الحتمية:** إعادة تصدير Instance بعد شهور تعطي نفس النتيجة حتى لو تغير القالب.
2. **الأمان:** تعديل القالب أو حذفه لا يكسر أي فيديو، ولا توجد "references معلّقة".
3. **البساطة:** `resolve` و`render` يحتاجان Instance فقط، ولا migration لـ Instances عند تعديل القالب.
4. **قابلية النقل:** مجلد Instance مكتفٍ بذاته.
التكلفة: تكرار أصول صغيرة (صور/خطوط/موسيقى القالب) وهي مقبولة. (الربط الحي رُفض لأنه يغيّر فيديوهات قديمة بصمت.)

**عند تغيّر Template بعد إنشاء Instance:** لا يحدث شيء للـ Instances الموجودة. في الـ Video Editor يظهر إشعار هادئ "Template has newer design" (مقارنة `source.templateUpdatedAt` مع `updatedAt` الحالي) مع زر **Update design…**.

**Update design from template:** يتطلب وجود القالب وصلاحيته. يستبدل `design` والـ `assets/`، ويحتفظ بكل المحتوى والـ Overrides. Slots الزائدة/الناقصة عن حدود القالب الجديد: تُرفض العملية برسالة (لا حذف تلقائي للمحتوى). تُنشأ `.bak` قبل التطبيق. **ليست Undoable** (تحتاج تأكيداً صريحاً).

**قيد:** التصميم داخل الـ Instance **للقراءة فقط** في Video Editor. لتغيير التصميم: عدّل الـ Template ثم Update. (لا Design editing داخل Instance.)

**كل هذا يحقق:** `Template A → Instance 1, 2, 3` بلا نسخ يدوي للتصميم.

---

## 10. Template System

### 10.1 التخزين
```
%APPDATA%/RankingVideoMaker/templates/<templateId>/
  template.json            ← التعريف المعتمد
  template.json.bak        ← النسخة السابقة (عند كل Save)
  template.draft.json      ← مسودة تلقائية (إن وُجدت تعديلات غير محفوظة)
  thumb.png                ← 270×480
  assets/                  ← صور/موسيقى/خطوط تُنسخ عند الاستيراد
```
المسارات في JSON **نسبية للمجلد الذي يحمل الـ Template** (مجلد القالب، أو مجلد Instance للـ `design`). مرفوض: المسارات المطلقة و`..`. عند Save تُحذف الـ assets غير المشار إليها.

### 10.2 Slot System
**Slot = موضع ترتيب في الـ Instance.** الـ Template يعرّف **تخطيط Slot واحداً مشتركاً** (Video Box + أماكن النصوص) ويعرّف حدوده وافتراضياته. المحتوى هو ما يتغير بين الـ Slots.

| Slot field | الموقع | الوصف |
|---|---|---|
| `id` | Instance | معرّف ثابت فريد (UUID) |
| Rank | **مشتق** | يُحسب من الترتيب + إعدادات Ranking، ولا يُخزَّن. `rankLabel` يتجاوزه |
| `media` | Instance | `MediaRef` أو `null` |
| `title` / `subtitle` | Instance | محتوى نصي فقط |
| `trimStart` / `duration` | Instance | §10.3 |
| `fit` / `crop` | Instance | `fit: null` = وراثة من `videoBox.fit` |
| Text configuration | **Template** | أنماط ومواضع النص **ثابتة** من التصميم؛ الـ Slot يغيّر **المحتوى** فقط (قرار v1) |
| `audio {muted, volume}` | Instance | `null` = وراثة |
| `transitionIn` | Instance | `inherit|cut|fade` (§15.4) |

| ثابت (Template) | متغير (Instance) |
|---|---|
| Canvas/FPS، Background، Video Box، أنماط النص، Decorations | Main Title، المقاطع، العناوين/الأوصاف |
| Ranking style افتراضي | Override: direction/startNumber/rankLabel |
| حدود/افتراضيات Slots | عدد الـ Slots الفعلي، trim/duration |
| Transition افتراضي، Audio defaults، Render | Overrides لها، موسيقى مخصصة |

**ترتيب المصفوفة = ترتيب التشغيل.** `countdown`: `n = (start ?? N) − index`. `ascending`: `n = (start ?? 1) + index`. إعادة الترتيب تغيّر الأرقام تلقائياً.

### 10.3 Slot Duration & Media Duration (قرار نهائي)

التعريفات: `available = mediaDuration − trimStart` (للفيديو)، و`∞` للصورة. `requested = slot.duration ?? design.slots.defaultDuration`.

> **`effectiveDuration = snapToFrame( min(requested, available) )`** — وهي المدة المستخدمة في Preview وTimeline والـ Export.

| الحالة | السلوك |
|---|---|
| **Media 20s، Slot 5s** | يُشغَّل 5s فقط ابتداءً من `trimStart` (الافتراضي 0). الباقي يُهمل. الواجهة تعرض "Using 0:00–0:05 of 0:20" ويمكن تحريك `trimStart`. |
| **Media 3s، Slot 5s** | تصبح مدة الـ Slot **3s**. لا Freeze ولا Loop ولا فراغ أسود. تظهر شارة "Clip is shorter — slot set to 3.0s". المجموع الكلي يتحدث. |
| صورة | `effectiveDuration = requested` (الصور بلا صوت). |
| Slot فارغ | يُعرض في الـ Preview Placeholder بمدة `defaultDuration`، ويمنع Export. |

**قواعد:**
- `duration: null` = **Auto** (الافتراضي): `min(defaultDuration, available)`. عند تحديد قيمة صريحة تُخزَّن وتُقيَّد دائماً بالمتاح.
- أقل مدة فعلية **0.5s**. وسيط أقصر من 0.5s يُرفض عند الاستيراد (`E_MEDIA_TOO_SHORT`). ضبط `trimStart` بحيث `available < 0.5` ممنوع في الواجهة، ويُعدّ خطأ Validation إن وُجد في ملف.
- **Replace media:** يحتفظ بـ title/subtitle/rankLabel/audio/transitionIn، ويعيد `trimStart=0` و`crop=(0.5,0.5)`، ويبقي `duration` (مقيّداً بالمتاح الجديد).
- الصوت يتبع نفس المقطع (نفس trim/duration). صوت أقصر من الفيديو يُكمَّل بصمت.
- **الحقل `duration` في الواجهة:** Auto checkbox + رقم (الحد الأقصى = المتاح).
- **لماذا هذا السلوك:** Ranking Videos تعتمد على إيقاع سريع؛ التجميد/التكرار يبدو عيباً، والتقصير يعطي الناتج الأنظف بلا قرارات من المستخدم.

### 10.4 مثال Template كامل (`template.json`)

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
        "color": "#FFFFFF", "align": "center", "verticalAlign": "middle", "direction": "auto",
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
        "color": "#FFD60A", "align": "center", "verticalAlign": "middle", "direction": "ltr",
        "lineHeight": 1, "letterSpacing": 0, "uppercase": false,
        "stroke": { "color": "#000000", "width": 8 },
        "shadow": null, "background": null
      },
      "autoFit": { "enabled": true, "minFontSize": 80 }
    },
    "itemTitle": {
      "enabled": true,
      "text": "",
      "rect": { "x": 40, "y": 1480, "width": 1000, "height": 200 },
      "style": {
        "fontFamily": "Inter", "fontSize": 76, "fontWeight": 800,
        "color": "#FFFFFF", "align": "center", "verticalAlign": "middle", "direction": "auto",
        "lineHeight": 1.15, "letterSpacing": 0, "uppercase": false,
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
        "color": "#C9C9E3", "align": "center", "verticalAlign": "top", "direction": "auto",
        "lineHeight": 1.25, "letterSpacing": 0, "uppercase": false,
        "stroke": null, "shadow": null, "background": null
      },
      "autoFit": { "enabled": true, "minFontSize": 28 }
    }
  },
  "decorations": [],
  "ranking": { "direction": "countdown", "startNumber": null, "format": "#{n}", "numerals": "latin" },
  "slots": { "minCount": 1, "maxCount": 20, "defaultCount": 10, "defaultDuration": 5 },
  "transition": { "type": "fade", "duration": 0.25 },
  "audio": {
    "keepOriginal": true,
    "originalVolume": 1.0,
    "music": { "file": null, "volume": 0.25, "loop": true, "fadeOutSec": 1.5 }
  },
  "render": { "crf": 18, "preset": "medium", "audioBitrate": "192k" }
}
```
مثال Decoration: `{ "id": "dec_1", "type": "image", "file": "assets/logo.png", "rect": {"x":880,"y":40,"width":160,"height":160}, "opacity": 1 }`. مثال موسيقى: `"file": "assets/music.mp3"`.

---

## 11. Template Validation

دالة التحقق **واحدة مشتركة** (في `shared`) تُرجع قائمة `issues[]` بالشكل `{severity: 'error'|'warning', code, path, message}`. **Error** يمنع الإجراء المعني، و**Warning** يُعرض ولا يمنع.

### 11.1 التوقيت

| اللحظة | السلوك |
|---|---|
| تحميل من القرص | Schema + قواعد دلالية. فشل ← بطاقة "Template invalid" (§25)، ولا يفتح المحرر |
| Template Editor | الحقول مقيّدة بحدودها (لا تقبل قيماً خارج المدى). **Save يُمنع عند وجود Error**، وتُعرض القائمة. الـ Draft يُحفظ دائماً |
| Use Template | Errors تمنع إنشاء Instance |
| فتح Instance | يُتحقق من `design` المدمج |
| قبل Preview | Errors في `design` ← لوحة أخطاء بدلاً من التشغيل. (Slots الفارغة لا تمنع Preview) |
| قبل Export | Validation كامل (Template + Instance + الوسائط) في الحوار |

### 11.2 قواعد الـ Template

**Errors**

| الكود | القاعدة | مثال الرسالة |
|---|---|---|
| `T_FORMAT` | JSON صالح و`schemaVersion` مدعوم | "Template format version 3 is not supported by this app." |
| `T_REQUIRED` | وجود الأقسام الهيكلية: `canvas`, `background`, `videoBox`, `elements` (الأربعة), `slots`, `ranking`, `transition`, `audio`, `render` | "Template is missing Slot configuration." |
| `T_CANVAS` | `width/height` أعداد صحيحة **زوجية** 360–2160، `fps ∈ {24,25,30,60}` | "Canvas width must be an even number between 360 and 2160." |
| `T_ID` | `id`/`name` غير فارغين، ومعرفات Decorations فريدة | "Duplicate decoration id 'dec_1'." |
| `T_SLOTS` | `1 ≤ minCount ≤ defaultCount ≤ maxCount ≤ 20`، و`defaultDuration` بين 1 و60 | "Default slot count (25) exceeds the maximum (20)." |
| `T_VIDEOBOX` | `rect` موجب الأبعاد ويتقاطع مع الـ Canvas | "Video box is outside the canvas." |
| `T_TEXT` | لكل عنصر: `rect` موجب الأبعاد، `fontSize 8–400`، `fontWeight 100–900`، ألوان `#RRGGBB(AA)`، `autoFit.minFontSize ≤ fontSize`، `stroke.width ≥ 0`، `direction ∈ {auto,ltr,rtl}` | "Item Title: font size must be between 8 and 400." |
| `T_RANKING` | `format` يحتوي `{n}` أو `{nn}`، `startNumber` صحيح أو `null`، `direction` صالح | "Rank format must contain {n} or {nn}." |
| `T_TRANSITION` | `type ∈ {cut,fade}`، `duration 0.1–1` | — |
| `T_AUDIO` | `originalVolume 0–2`، `music.volume 0–1`، `fadeOutSec ≥ 0` | — |
| `T_RENDER` | `crf 14–28`، `preset` و`audioBitrate` من القيم المسموحة | — |
| `T_ASSET_PATH` | مسارات الأصول نسبية، بلا `..`، ولا مطلقة | "Asset path 'C:\x.png' must be relative to the template." |

**Warnings:** `T_FONT_MISSING` (الخط غير متاح ← fallback) · `T_ASSET_MISSING` (ملف أصل مفقود: الخلفية ← اللون، Decoration/موسيقى ← تُتجاهل) · `T_RECT_OUTSIDE` (عنصر يخرج جزئياً عن الـ Canvas).

**القيم الافتراضية:** الحقول الاختيارية الناقصة (مثل `description`, `autoFit`, `stroke`) تُملأ من الافتراضيات بصمت. الأقسام الهيكلية الناقصة **ليست** اختيارية (`T_REQUIRED`).

### 11.3 قواعد الـ Instance

**Errors (تمنع Export):** `design` غير صالح (يمنع Preview أيضاً) · عدد الـ Slots خارج `[minCount, maxCount]` · معرفات Slots مكررة · Slot فارغ ("Slot #3 is empty.") · وسيط مفقود/غير مقروء/غير مدعوم · `trimStart` خارج المدى أو `effectiveDuration < 0.5` · `duration/trimStart/crop` خارج حدودها.
**Warnings (تتطلب تأكيداً عند Export):** موسيقى مفقودة (Relink أو Export بدون موسيقى) · أصل قالب مفقود · مصدر HDR · Preview غير متاح لمقطع (سيُحاول عند التصدير) · خط غير متاح · مدة كلية > 180s.

**العرض:** شارة **Issues** في الـ TopBar تفتح القائمة، والنقر على مشكلة يحدد الـ Slot المعني. حوار Export يعرض نفس القائمة مجدداً بحالة محدّثة.

---

## 12. Data Models

تُعرَّف كـ Schemas في `src/shared/schema.ts` وتُشتق منها الأنواع. `?` = اختياري.

```ts
type Rect = { x: number; y: number; width: number; height: number };   // px في فضاء Canvas
type Color = string;                                                     // "#RRGGBB" | "#RRGGBBAA"

interface TextStyle {
  fontFamily: string;            // default "Inter"
  fontSize: number;              // default 64 (8..400)
  fontWeight: number;            // default 700 (100..900)
  color: Color;                  // default "#FFFFFF"
  align: 'left'|'center'|'right';          // physical، default 'center'
  verticalAlign: 'top'|'middle'|'bottom';  // default 'middle'
  direction: 'auto'|'ltr'|'rtl';           // default 'auto' (rankNumber: 'ltr')
  lineHeight: number;            // default 1.15
  letterSpacing: number;         // px، default 0 (يُتجاهل للنص العربي)
  uppercase: boolean;            // default false (يؤثر على الحروف ذات الحالة فقط)
  stroke: { color: Color; width: number } | null;
  shadow: { color: Color; blur: number; offsetX: number; offsetY: number } | null;
  background: { color: Color; paddingX: number; paddingY: number; radius: number } | null;
}
interface TextElement {
  enabled: boolean;              // default true
  text: string;                  // default "" (يُستخدم فقط كقيمة افتراضية لـ mainTitle)
  rect: Rect;
  style: TextStyle;
  autoFit: { enabled: boolean; minFontSize: number };   // default {true, 24}
}

/** DESIGN — ثابت */
interface Template {
  schemaVersion: 1; id: string; name: string; description?: string;
  createdAt: string; updatedAt: string;                       // ISO
  canvas: { width: number; height: number; fps: 24|25|30|60 };
  background: { type: 'color'|'gradient'|'image'; color: Color;
                gradient: { from: Color; to: Color; angle: number } | null;
                image: string | null; imageFit: 'cover'|'contain' };
  videoBox: { rect: Rect; fit: 'fill'|'fit'; border: { width: number; color: Color } | null };
  elements: { mainTitle: TextElement; rankNumber: TextElement; itemTitle: TextElement; itemSubtitle: TextElement };
  decorations: { id: string; type: 'image'; file: string; rect: Rect; opacity: number }[];   // max 5
  ranking: { direction: 'countdown'|'ascending'; startNumber: number | null; format: string;
             numerals: 'latin'|'arabic-indic' };
  slots: { minCount: number; maxCount: number; defaultCount: number; defaultDuration: number };
  transition: { type: 'cut'|'fade'; duration: number /*0.1..1، default 0.25*/ };
  audio: { keepOriginal: boolean; originalVolume: number /*0..2*/;
           music: { file: string | null; volume: number; loop: boolean; fadeOutSec: number } };
  render: { crf: number /*14..28*/; preset: 'veryfast'|'fast'|'medium'; audioBitrate: '128k'|'192k'|'256k' };
}

/** CONTENT — متغير */
interface MediaRef { path: string /*absolute*/; kind: 'video'|'image'; assetKey: string }

interface Slot {
  id: string;
  media: MediaRef | null;
  trimStart: number;                 // sec، default 0
  duration: number | null;           // null = Auto (§10.3)
  title: string;                     // default ""
  subtitle: string;                  // default ""
  rankLabel: string | null;          // null → رقم محسوب
  fit: 'fill'|'fit' | null;          // null = وراثة
  crop: { x: number; y: number };    // 0..1، default 0.5/0.5
  audio: { muted: boolean | null; volume: number | null };
  transitionIn: 'inherit'|'cut'|'fade';   // default 'inherit'؛ يُتجاهل للـ Slot الأول
}

interface VideoInstance {
  schemaVersion: 1; id: string; name: string;
  createdAt: string; updatedAt: string;
  source: { templateId: string; templateName: string; templateUpdatedAt: string };  // provenance فقط
  design: Template;                  // Snapshot مجمّد (assets نسبية لمجلد الـ Instance)
  mainTitle: string;
  overrides: {
    ranking?: { direction?: 'countdown'|'ascending'; startNumber?: number | null };
    transition?: { type?: 'cut'|'fade'; duration?: number };
    music?: { mode: 'template'|'none'|'custom'; file?: string /*absolute*/; volume?: number };
    originalAudio?: { keep?: boolean; volume?: number };
  };
  slots: Slot[];                     // الترتيب = ترتيب التشغيل
  export: { fileName: string | null };
}

/** وصف تقني للوسائط — cache/media/<key>/info.json */
interface MediaAsset {
  key: string;                       // hash(absPath|size|mtimeMs)
  sourcePath: string; size: number; mtimeMs: number;
  kind: 'video'|'image';
  durationSec: number;               // 0 للصور
  width: number; height: number;     // بعد تطبيق الدوران وSAR
  fps: number | null; isVfr: boolean;
  hasAudio: boolean; videoCodec: string | null; audioCodec: string | null;
  pixelFormat: string | null; isHdr: boolean;
  thumbPath: string | null; thumbStatus: 'pending'|'ready'|'failed';
  proxyPath: string | null; proxyStatus: 'pending'|'ready'|'failed';
  status: 'ok'|'missing'|'unreadable'|'unsupported'|'too_short';
  warnings: string[];
}

interface AppSettings { outputDir: string; ffmpegPathOverride: string | null;
                        lastOpened: { kind: 'template'|'video'; id: string } | null;
                        cleanExit: boolean; startersSeeded: boolean }
```

**العلاقات:** `VideoInstance.source.templateId` معلومة منشأ فقط (لا يعتمد عليها أي منطق). `Slot.media.assetKey → MediaAsset.key`.

**`resolveVideo(instance) → ResolvedVideo`** (نقية، تستخدم الـ Instance وحده): تدمج الافتراضيات والـ Overrides وتحسب: الأرقام والنصوص النهائية، `effectiveDuration` لكل Slot، `slotStarts`، الانتقال الفعلي لكل حد، الصوت الفعلي، ومسارات الأصول. يعتمد عليها Preview وRender وValidation.

### مثال Video Instance (`videos/<id>/instance.json`)
> `design` مختصر هنا للعرض فقط. في الملف الحقيقي هو كائن Template **كامل** بنفس بنية §10.4.

```json
{
  "schemaVersion": 1,
  "id": "vid_8a2d41c7-5e0b-4b6f-9d3e-2c9b7f1a6e55",
  "name": "أفضل 10 ألعاب 2025",
  "createdAt": "2025-02-01T09:12:00.000Z",
  "updatedAt": "2025-02-01T10:03:41.000Z",
  "source": {
    "templateId": "tpl_3f9c2b7e-6a41-4d0b-9c1e-5b7a2f8d1e40",
    "templateName": "Top 10 - Neon Dark",
    "templateUpdatedAt": "2025-01-15T10:00:00.000Z"
  },
  "design": { "$comment": "FULL Template object, same structure as §10.4 (abbreviated in this example)" },
  "mainTitle": "أفضل 10 ألعاب",
  "overrides": {
    "ranking": { "direction": "countdown", "startNumber": null },
    "transition": { "type": "fade", "duration": 0.3 },
    "music": { "mode": "custom", "file": "D:\\Music\\bg loop.mp3", "volume": 0.2 },
    "originalAudio": { "keep": true, "volume": 1.0 }
  },
  "slots": [
    {
      "id": "slot_01",
      "media": { "path": "D:\\Clips\\game_a.mp4", "kind": "video", "assetKey": "3b1f9c0a77" },
      "trimStart": 0, "duration": null,
      "title": "Elden Ring", "subtitle": "أفضل عالم مفتوح",
      "rankLabel": null, "fit": null, "crop": { "x": 0.5, "y": 0.5 },
      "audio": { "muted": null, "volume": null }, "transitionIn": "inherit"
    },
    {
      "id": "slot_02",
      "media": { "path": "D:\\Clips\\game_b.mov", "kind": "video", "assetKey": "9e44d2b1c3" },
      "trimStart": 2.5, "duration": 4,
      "title": "Top 10 Games", "subtitle": "",
      "rankLabel": "BONUS", "fit": "fit", "crop": { "x": 0.5, "y": 0.5 },
      "audio": { "muted": true, "volume": null }, "transitionIn": "cut"
    },
    {
      "id": "slot_03",
      "media": null,
      "trimStart": 0, "duration": null,
      "title": "المركز الأول", "subtitle": "",
      "rankLabel": null, "fit": null, "crop": { "x": 0.5, "y": 0.5 },
      "audio": { "muted": null, "volume": null }, "transitionIn": "inherit"
    }
  ],
  "export": { "fileName": "أفضل 10 ألعاب 2025" }
}
```

---

## 13. Media System

### 13.1 المدخلات المدعومة (Requirement)
- **فيديو:** الحاويات `mp4 mov m4v mkv webm avi`. الـ Codecs الشائعة: H.264, HEVC, VP9, AV1, MPEG-4, ProRes. الصوت: AAC, MP3, Opus, PCM, AC3. **المعيار الفعلي:** ما يستطيع الـ FFmpeg المضمّن فك تشفيره. الامتداد مجرد مرشح للحوار، والفيصل هو الفحص.
- **صور:** `jpg jpeg png webp` (مع احترام EXIF orientation). الصورة = Slot بدون صوت.
- **غير مدعوم في v1** (يُرفض برسالة واضحة): GIF المتحرك · HEIC/HEIF · RAW الكاميرات · ملفات صوت فقط · Image sequences · ملفات محمية DRM · روابط/Streams · ملفات بلا فيديو ستريم صالح.

### 13.2 التحقق عند الاستيراد (Requirement)
قبل قبول أي ملف يتحقق النظام من: مسار مطلق وملف عادي ومقروء · وجود video stream أو صورة صالحة · **المدة** (للفيديو، ومن مصدر بديل إن غابت من الحاوية؛ وإن تعذر تحديدها يُرفض) · **الأبعاد الفعلية** (بعد الدوران وSAR) · **FPS** (متوسط، مع كشف VFR) · **وجود الصوت** · pixel format/HDR · أن إطاراً واحداً على الأقل يمكن فك تشفيره (يتحقق به أيضاً توليد الـ Thumbnail).
- النتيجة تُخزَّن في `MediaAsset` وتُعاد فوراً عند إعادة الاستيراد إن لم يتغير الحجم/mtime.
- مدة < 0.5s ← `too_short`. ملف تالف ← `unreadable`. غير مدعوم ← `unsupported`. لا يُضاف شيء للـ Instance وتظهر رسالة باسم الملف والسبب.
- **لا حدّ صلب** للدقة أو الطول. مصدر طويل جداً (> 15 دقيقة) أو 4K ثقيل يعطي تحذير "preview preparation may take a while".

### 13.3 التطبيع (Requirement، بلا Media Framework)
المصدر **لا يُحوَّل مسبقاً**. أي فرق في المصدر يجب أن يُعالج تلقائياً وقت التصدير بحيث ينتج كل Slot مخرجاً موحداً:

| الاختلاف | المطلوب |
|---|---|
| Resolution/Aspect | يُضبط على Video Box بـ Fill (قص مركزي أو حسب crop) أو Fit |
| Non-square pixels / Rotation metadata | تُصحَّح قبل الضبط |
| FPS مختلف / VFR | خرج CFR بـ fps القالب، بلا انحراف صوت-صورة |
| Codec / Pixel format | الخرج دائماً `yuv420p` وألوان bt709 صحيحة |
| بدون صوت / صوت مختلف | صمت أو تحويل لـ stereo 48kHz، والمدة مطابقة تماماً للمقطع |
| HDR/10-bit | يعمل بدون انهيار مع تحذير بأن الألوان قد تبدو باهتة (لا tone-mapping في v1) |

### 13.4 Thumbnails (Requirement)
- **التوليد:** تلقائياً عقب نجاح الفحص مباشرة لكل فيديو/صورة مستوردة (وقبل الـ Proxy)، وتظهر في الـ Slot خلال ≤ 2s.
- **اللقطة:** لقطة تمثيلية (قرب الثانية الأولى، وتُتجنب اللقطة السوداء كلياً إن كان ذلك عملياً).
- **التخزين:** `cache/media/<key>/thumb.jpg`. بيانات **Cache قابلة لإعادة التوليد** (ليست جزءاً من المشروع ولا تُنسخ معه).
- **الفشل:** لا يمنع الاستيراد. يظهر **Placeholder** (أيقونة) و"Regenerate thumbnail" عند الطلب. إن فشل فك أي إطار نهائياً (تالف فعلاً) يعامل الملف كـ `unreadable`.
- **ملف مصدر مفقود:** يبقى الـ Thumbnail المخزن ظاهراً بحالة رمادية مع ⚠ وزر Relink.
- **التنظيف:** عند إقلاع التطبيق فقط: يُحذف Cache غير المرجوع إليه من أي Instance وأقدم من 30 يوماً. (التنظيف عند الإقلاع فقط يضمن عمل Undo طوال الجلسة.)
- **Template thumbnail:** يُولَّد عند Save من نفس مكوّن الـ Stage بمحتوى تجريبي (270×480). فشله يعطي أيقونة افتراضية.
- **بطاقة Video في Home:** thumbnail أول Slot ممتلئ.

### 13.5 Proxy للـ Preview
تُنتَج نسخة H.264 خفيفة (الحافة الصغرى ≈ 720px) في الخلفية بحد أقصى عمليتين متزامنتين، وتُوقف مؤقتاً أثناء Export. السبب: `<video>` لا يشغل كل الصيغ (HEVC/MKV...). فشل الـ Proxy ← الـ Slot يعمل في التصدير لكن بدون Preview ("Preview unavailable") مع تحذير؛ وإن فشل التصدير لسببه تُسمى رسالة الخطأ الـ Slot المعني.

### 13.6 ملفات مفقودة
عند فتح Instance تُفحص كل الوسائط (وجود + size/mtime). المفقود/المتغير ← ⚠ + **Relink** (= Replace يحتفظ بالمحتوى)، ويمنع Export حتى يُصلح. ملفات المستخدم الأصلية **قراءة فقط** دائماً.

---

## 14. Preview System

**القرار:** Preview = **DOM + `<video>` على Proxy**، بلا FFmpeg ولا Rendering. أي تعديل نص/نمط/ترتيب ينعكس فوراً بدون إعادة معالجة.

**Stage:** `div` بحجم الـ Canvas الحقيقي يُصغَّر بـ `transform: scale()`. الطبقات: Background ← Video Box (`<video>`/`<img>` بـ `object-fit` و`object-position` المطابقين لـ Fill/Fit/crop) ← **OverlayStage** (النصوص، Border، Decorations).

**OverlayStage هو نفسه المكوّن** الذي تُرسم به صور PNG للتصدير (§15). هذا ما يضمن التطابق.

**PreviewEngine** (كلاس عادي غير مرتبط بـ React):
- ساعة رئيسية على خط زمني كامل بمجموع `effectiveDuration`، وجدول `slotStarts`.
- عنصرا `<video>` A/B لتبديل Slot بدون فجوة، وإعادة ضبط عند انحراف > 0.15s.
- **Item mode:** حلقة على Slot واحد. **Full mode:** تشغيل كامل. Seek عبر شريط مع علامات الـ Slots (شريط تشغيل وليس Timeline Editor: لا تحرير عليه).
- موسيقى `<audio>` متزامنة، وصوت المقطع بمستوى الـ Slot الفعلي.
- **الانتقال `fade`:** يُحاكى بـ opacity على الـ Stage، و`cut` فوري، حسب `resolveVideo`.
- Slot بدون Proxy: Spinner. Slot فارغ: Placeholder بالرقم. Slot أقصر من المطلوب: يعرض مدته الفعلية.
- **فروق مقبولة:** جودة الصورة (Proxy)، دقة توقيت الـ fade، المزج الصوتي التقريبي. **النص والتموضع والـ crop والمدد مطابقة.**
- قبل التشغيل: Validation للتصميم (§11). Errors ← لوحة أخطاء.

---

## 15. FFmpeg Rendering Pipeline

### 15.1 عقد الـ Pipeline (Requirements)

```
VideoInstance ──► Validate ──► Freeze plan (resolveVideo) ──► Prepare (temp, overlays)
 ──► Per-slot: Normalize + Compose + Overlay + Transition + Audio ──► Assemble + Music mix + Encode
 ──► <name>.mp4.partial ──► atomic rename ──► Cleanup
```
1. **Validation** كامل قبل أي عمل (أخطاء تمنع، تحذيرات تتطلب تأكيداً).
2. **خطة مجمّدة:** الرندر يعمل على نسخة مجمّدة من `ResolvedVideo` وقت الضغط على Export، ولا يتأثر بأي تعديل لاحق.
3. **النص والخلفية:** تُرسم بنفس محرك الـ Preview (Chromium) إلى صور PNG ثم تُركَّب. **ممنوع** وضع نص المستخدم أو مساراته داخل تعبيرات الفلاتر.
4. **كل Slot** يُنتج مخرجاً بمواصفات موحدة (دقة، fps CFR، pixel format، sample rate، قنوات) ومدته = `effectiveDuration` بالضبط.
5. **التجميع والترميز النهائي:** دمج المخرجات + مزج الموسيقى + ترميز AAC مرة واحدة، والكتابة إلى `.partial` ثم `rename` ذري.
6. **التنظيف** في كل المسارات (نجاح/فشل/إلغاء).
7. **المدة الكلية** = مجموع `effectiveDuration` (±1 frame) بغض النظر عن الانتقالات.
8. **التصميم المرجعي (Recommended):** Segment لكل Slot ثم Concat. وهو الأبسط والأكثر استقراراً ويعطي progress وcancel دقيقين. أي بديل (مثل filter_complex واحد) مقبول إن حقق العقد. تفاصيل مرجعية في **Appendix B**.
9. دوال بناء الـ args **نقية** وقابلة للاختبار بلا تشغيل FFmpeg.

### 15.2 Overlay Rasterization (Requirement)
- يولَّد لكل Slot صورة PNG **شفافة** بالأبعاد الدقيقة للـ Canvas (نصوص + Border + Decorations) وصورة خلفية واحدة، عبر **نفس OverlayStage** وفي بيئة معزولة.
- الانتظار الإلزامي قبل الالتقاط: تحميل الخطوط والصور واستقرار التخطيط.
- **تحقق بعد الالتقاط:** الأبعاد مطابقة وقناة alpha موجودة. عند الفشل: بديل الـ alpha-by-difference أو أي بديل يحقق نفس النتيجة.
- يُختبر أولاً (Spike في Step 9). والـ DPI scaling يجب ألا يغيّر الأبعاد.

### 15.3 مواصفات الإخراج

| البند | القيمة |
|---|---|
| Container | MP4، `faststart` (moov في البداية) |
| Video | H.264 High، `yuv420p`، CRF 18 (14–28 من القالب)، preset `medium`، maxrate محدود (~16 Mbps) |
| Resolution | حسب القالب (1080×1920 افتراضي) |
| FPS | CFR حسب القالب (30 افتراضي) |
| GOP | ≈ 2 ثانية، keyframe عند بداية كل Slot |
| Color | bt709 / limited range (موسوم صراحةً) |
| Audio | AAC-LC، 192 kbps، 48 kHz، stereo |
| التوافق | Shorts / Reels / TikTok / المتصفح / VLC |

### 15.4 Transitions (Requirement)

- **الأنواع:** `cut` (قطع مباشر) و`fade` (**Fade through black**: الخارج يخفت إلى الأسود ثم الداخل يظهر منه). لا غيرها في v1.
- **أين تُحدَّد:** افتراضي في Template (`transition.type/duration`) ← Override على الـ Instance (`overrides.transition`) ← Override لحد معيّن عبر `slot.transitionIn` (`inherit|cut|fade`) على الـ Slot **الداخل**. الانتقال ينتمي للحد بين Slot i-1 وSlot i.
- **الأولوية:** `slot.transitionIn` (إن ≠ inherit) ← `overrides.transition` ← `design.transition`.
- **Slot الأول:** لا يُطبق عليه انتقال دخول، **وآخر Slot:** لا انتقال خروج (الفيديو يبدأ وينتهي مباشرة، وتخفت الموسيقى بـ `fadeOutSec`).
- **المدة:** `duration` = طول كل من الـ fade-out والـ fade-in، ويُقيَّد تلقائياً بحيث لا يتجاوز **40%** من أقصر Slot مجاور.
- **لا يغيّر المدة الكلية** (لا overlap)، فلا ينشأ أي انحراف صوت-صورة.
- **الصوت:** صوت المقطع يخفت ويعلو بنفس نافذة الانتقال (لتجنب clicks)، والموسيقى متصلة ولا تتأثر.
- Preview يحاكي نفس الحدود.
- **Crossfade/Slide وغيرهما:** Appendix A.

### 15.5 Progress, Cancel & Export Behavior (Requirements)

**Progress حقيقي** — ممنوع أي progress مصطنع (مؤقت أو تقدّم بنسبة ثابتة):
- النسبة تُحسب من **معلومات فعلية** تصدرها عملية الترميز (الزمن/الإطارات المعالجة) نسبةً إلى الزمن الكلي المتوقع عبر **كل المراحل**، وهي **غير متناقصة**.
- **الحالات المعروضة:** `Validating → Preparing → Rendering item k/N → Finalizing → Success | Error | Cancelled`.
- **يُعرض:** النسبة المئوية، المرحلة الحالية، **الوقت المنقضي**، وتقدير متبقٍّ ("about …") بعد تجاوز 10%.
- إن لم يصل أي تقدم لمدة طويلة (≈ 60s) تظهر رسالة "Still working…" مع إتاحة Cancel، وليس تقدماً وهمياً.
- **Success:** مسار الملف + Open file / Show in folder. **Error:** رسالة مفهومة + Show log. **Cancelled:** رسالة محايدة (ليست خطأ).

**سلوك الواجهة:**
- الـ UI **لا يتجمد** (العملية خارج خيط الواجهة، والتحديثات أحداث).
- **Cancel:** متاح طوال العملية. يوقف FFmpeg بأمان (طلب إنهاء لطيف ثم إنهاء قسري عند التأخر)، ويحذف الملفات المؤقتة و`.partial`، خلال ≤ 3s. بعد بدء استبدال الملف النهائي (لحظة rename) لا يُلغى.
- **منع التصدير المتكرر:** تسمح الخدمة بمهمة واحدة نشطة فقط (الثانية تُرفض بـ `E_RENDER_BUSY`)، وزر Export وأوامره معطّلة أثناء العمل. حوار Export مودال، والمحرر للقراءة فقط خلال التصدير.
- محاولة إغلاق النافذة أثناء التصدير ← تأكيد "Cancel export and exit?".

---

## 16. Audio System

- **المصادر:** صوت كل Slot الأصلي + موسيقى خلفية واحدة على كامل الفيديو.
- **أولوية القيم:** Slot override ← Instance override ← Template default.
- **الأصلي:** `keepOriginal`/`originalVolume` عاماً، و`slot.audio.muted/volume` لكل Slot (`null` = وراثة). الصور والمقاطع بلا صوت = صمت بدون خطأ.
- **الموسيقى:** `volume`، `loop`، `fadeOutSec`. تُمزج في النهاية فقط وتبقى متصلة عبر الانتقالات. لا ducking في v1. لا تتجاوز المخرجات حد الـ clipping.
- **Replace audio:** في تبويب Video: Replace music… (`mode:'custom'`) · Remove music (`'none'`) · Use template music (`'template'`).
- **الموسيقى الأقصر من الفيديو:** تتكرر إن `loop=true`، وإلا تنتهي ويتبعها صمت. الأطول: تُقص بعد المدة الكلية مع fade-out.
- **ملف موسيقى مفقود:** تحذير Validation: Relink أو Export without music.
- **Preview:** `<audio>` للموسيقى وصوت الـ Proxy للأصلي بنفس المستويات تقريباً.
- **التزامن:** صوت كل Slot بنفس مدة صورته تماماً؛ الانحراف المقبول في المخرج ≤ 40ms.

---

## 17. Text, Arabic, RTL & Unicode

العربية **Requirement من الدرجة الأولى** وليست ميزة إضافية.

### 17.1 المتطلبات
1. **اللغات:** Arabic · English · Mixed · الأرقام (Latin وArabic-Indic) · Unicode العام (علامات ترقيم، رموز، Emoji) · RTL وLTR.
2. **Shaping صحيح:** حروف عربية متصلة، Lam-Alef، التشكيل (تشكيل فوق/تحت الحروف في موضعه)، لا حروف منفصلة أو معكوسة.
3. **Bidi صحيح:** عبارات مثل "أفضل 10 Games" و"Top 10 سيارات" و"المركز الأول" تُعرض بالترتيب البصري الصحيح. `direction: auto` يحدد الاتجاه من أول حرف قوي، ويمكن فرض `ltr/rtl` لكل عنصر.
4. **الرقم "#1":** عنصر Rank Number افتراضياً `ltr` بحيث يظهر "#1" بالرمز على اليسار دائماً. عند `numerals: arabic-indic` تتحول **أرقام الترتيب المحسوبة فقط** (١، ٢...) ولا يُعدَّل نص المستخدم.
5. **المحاذاة:** `left/center/right` فيزيائية (لا start/end) لتبقى متوقعة؛ الاتجاه مستقل عنها.
6. **الخطوط:** خط عربي مضمّن (Cairo). إن كان الخط المختار لا يحتوي الحروف العربية (مثل Anton وInter) يجب أن يتم **fallback تلقائياً** لخط عربي بدلاً من مربعات (tofu). نفس الشيء للـ Emoji. خطوط المستخدم المستوردة تدخل في نفس السلسلة.
7. **الخصائص التي تتعامل مع العربية بحذر:** `letterSpacing` يُتجاهل لمقاطع الحروف العربية (يكسر الاتصال)، و`uppercase` لا يؤثر على العربية، وStroke/Shadow يجب ألا ينتجا شوائب عند نقاط اتصال الحروف.
8. **عدم القص:** ارتفاع الأسطر العربية (ascender/descender) لا يُقص بحدود العنصر، والـ Auto-fit يراعي العرض والارتفاع معاً.
9. **الإدخال:** حقول النص في الواجهة تقبل الكتابة والـ IME واللصق بالعربية بدون تشويه، وتعرض الاتجاه الصحيح (`dir=auto`)، وتدعم أسطراً متعددة. لا يُعدَّل النص المدخل (يُحفظ كما هو بما فيه ZWJ/ZWNJ).
10. **الحفظ:** كل ملفات JSON والسجلات UTF-8. أسماء الملفات العربية (مصادر، مخرجات) تعمل في كل مكان.
11. **Parity:** الـ Preview والـ Export **يستخدمان نفس محرك وخطوط ومكوّن العرض**، ولا يُرسم أي نص بمحرك آخر (لذلك لا يُستخدم `drawtext` لنصوص المستخدم).

### 17.2 نصوص الاختبار الإلزامية
`أفضل 10 ألعاب` · `أفضل 10 Games` · `المركز الأول` · `#1` · `Top 10 سيارات 🚗` · `الْمَرْكَزُ الْأَوَّلُ` (تشكيل) · `١٠ أفضل` · نص طويل جداً (auto-fit) · نص متعدد الأسطر · فارغ · مسافات فقط · رموز `< > & " ' % \ : ,` (للتأكد من عدم وجود مشاكل escaping).

---

## 18. UI/UX Specification

ثلاث شاشات + حوار Export. النافذة ≥ 1280×800، ثيم داكن، واجهة إنجليزية.

### 18.1 Home
- **Templates:** بطاقات (thumbnail + اسم + آخر تعديل). **Use Template** (رئيسي)، وقائمة (…): Edit · Duplicate · Delete. أول بطاقة **+ New Template**. الإقلاع الأول يزرع **قالباً مبدئياً** (Top 10 Neon).
- **Videos:** قائمة (thumbnail، الاسم، القالب المصدر، آخر تعديل) مع Open · Duplicate · Delete.
- **Banners:** (أ) FFmpeg مفقود/معطوب، (ب) **Resume**: "Last session ended unexpectedly — Resume <name>?"، (ج) Draft غير محفوظ على بطاقة قالب: "Unsaved draft".
- **Empty state:** "No videos yet — pick a template and press Use Template".
- **بطاقة تالفة (Template/Video):** حمراء مع Restore backup / Open folder / Delete.

### 18.2 Template Editor
```
┌ TopBar: ◄ Home | Name | ↶ ↷ | ● Draft saved / Unsaved | Issues(n) | [Save] [Save As] ┐
├ Left 260px ────────┬ Center ──────────────────────────────┬ Right 340px ─────────────┤
│ Sections:          │  Stage 9:16 (scale-to-fit)           │ Properties of selection  │
│  Canvas & BG       │  السحب لتحريك العناصر + Snap للمركز  │ (rect، Font، size،       │
│  Video Box         │  Sample content toggle:              │  weight، color، align،   │
│  Main Title        │  [English | Arabic | Mixed]          │  direction، stroke،      │
│  Rank Number       │  عينة نص لاختبار العربي بسرعة        │  shadow، background،     │
│  Item Title        │                                      │  uppercase، auto-fit)    │
│  Subtitle          │                                      │ أو إعدادات القسم         │
│  Decorations       │                                      │                          │
│  Slots & Ranking   │                                      │                          │
│  Transition · Audio · Render                              │                          │
└────────────────────┴──────────────────────────────────────┴──────────────────────────┘
```
السحب للتحريك فقط، والحجم عبر حقول رقمية. تغيير عن الخروج بدون Save: تأكيد (Save / Discard / Cancel).

### 18.3 Video Editor
```
┌ TopBar: ◄ Home | Name | ↶ ↷ | ✓ Saved | Issues(n) | Template: <name> (…: Update design) | [Export ▶] ┐
├ Left 320px ──────────┬ Center ──────────────────────────┬ Right 340px ───────────────────────┤
│ SLOTS                │  Stage (Preview)                 │ Tabs: [Slot] [Video]               │
│ ⠿ #10 [thumb] Title  │  Transport: ⏮ ▶/⏸ ⏭ | seek bar   │ Slot: Media [Replace][Remove]      │
│     5.0s  ↑↓ ✕       │  Mode: (Item | Full)             │  Title / Subtitle (dir=auto)       │
│ ... (drag reorder)   │  علامات الـ Slots على الشريط     │  Rank label · Trim start           │
│ [+ Add videos]       │                                  │  Duration: [Auto ☑] + info         │
│ [⇅ Reverse order]    │                                  │  Fit · Crop X/Y · Audio            │
│ [+ Add empty slot]   │                                  │  Transition in: Inherit/Cut/Fade   │
│ Drop zone            │                                  │ Video: Main title · Numbering ·    │
│                      │                                  │  Transition override · Music ·     │
│                      │                                  │  Original audio                    │
└──────────────────────┴──────────────────────────────────┴────────────────────────────────────┘
```
- **Slot row:** مقبض سحب، شارة الرقم المحسوب، Thumbnail، العنوان، المدة الفعلية (مع شارة "shortened" عند الاقتطاع)، ↑↓✕. الحالات: *empty* · *processing* · *missing ⚠ + Relink* · *error* · *preview unavailable*.
- إسقاط ملفات على Slot يستبدله، وعلى الـ Drop zone يملأ الفارغ ثم يضيف (حتى `maxCount`) بالترتيب الطبيعي للأسماء.
- حقول النص: `textarea` بـ `dir=auto`، وظهور صحيح للعربية.
- **Undo/Redo** (↶ ↷ + اختصارات). مؤشر الحفظ: Saving… / Saved / Save failed (Retry).

### 18.4 Export Dialog (Modal)
- **الإعداد:** File name · Output folder (Browse…) · ملخص (عدد الـ Slots، المدة، الدقة).
- **Validation panel:** Errors (تمنع) وWarnings (تتطلب "Export anyway").
- **Progress:** شريط + نسبة + المرحلة + Elapsed + ETA + **Cancel**. زر Export معطّل أثناء العمل.
- **Success:** Open file · Show in folder · Close. **Error:** رسالة + Show log · Close. **Cancelled:** رسالة + Close.

### 18.5 حالات عامة
Loading: Spinner موضعي، ولا Blocking إلا أثناء التصدير. Errors: Toast للعابر وحوار للمانع. **كل الأزرار تعمل.**

---

## 19. Project Structure

```
ranking-video-maker/
├─ package.json  tsconfig*.json  electron.vite.config.ts  electron-builder.yml  vitest.config.ts
├─ CLAUDE.md  README.md
├─ docs/  SPEC.md (هذه الوثيقة)  DECISIONS.md (قرارات التنفيذ)
├─ resources/
│  ├─ bin/            # ffmpeg.exe, ffprobe.exe (gitignored، يملؤها setup:ffmpeg)
│  ├─ fonts/          # Inter, Anton, BebasNeue, Cairo + LICENSES.txt
│  └─ starter/top10-neon/   # قالب مبدئي (template.json + assets)
├─ scripts/
│  ├─ setup-ffmpeg.mjs  ffmpeg.lock.json
│  ├─ gen-samples.mjs   # fixtures اصطناعية (lavfi) بما فيها sync clip
│  ├─ smoke.ts          # رندر كامل داخل Electron
│  └─ real-media.ts     # يشغّل مجلد الوسائط الحقيقية (§28.3)
├─ samples/templates/top10-neon/template.json
├─ tests/
│  ├─ unit/  integration/  golden/ (صور مرجعية معتمدة للنص)
│  ├─ fixtures/        # مولَّدة (gitignored)
│  └─ real-media/      # يضعها المالك (gitignored) + README.md
└─ src/
   ├─ shared/          # نقي، بلا Electron
   │  schema.ts  defaults.ts  ranking.ts  timeline.ts  resolve.ts  validate.ts  overlaySpec.ts  ipc.ts
   ├─ main/
   │  ├─ index.ts  paths.ts
   │  ├─ ipc/          # handlers رفيعة + تحقق المدخلات
   │  ├─ services/     # logger, settingsStore, templateStore, videoStore, ffmpegLocator,
   │  │                # ffmpegRunner, mediaService, overlayRasterizer, renderService, protocol
   │  └─ render/       # دوال نقية: buildRenderPlan, buildSegmentArgs, buildFinalArgs,
   │                   #            buildProxyArgs, fileNaming
   ├─ preload/         # index.ts (window.api)  overlay.ts
   └─ renderer/
      ├─ index.html  overlay.html
      └─ src/
         ├─ main.tsx  App.tsx  overlayMain.tsx
         ├─ styles/    stores/    preview/ (PreviewEngine.ts)
         ├─ screens/   Home/  TemplateEditor/  VideoEditor/
         ├─ components/ stage/  slots/  template/  export/  common/ (IssuesPanel, HistoryButtons,
         │              RecoveryPrompt)  ui/
         └─ lib/       api.ts  history.ts  debounce.ts  format.ts
```

| المجلد | الوظيفة |
|---|---|
| `shared` | منطق نقي مشترك: النماذج، الأرقام، المدد، الدمج، الـ Validation، مواصفات الـ Overlay |
| `main/services` | كل I/O: التخزين، FFmpeg، الوسائط، الـ Rasterizer، التصدير |
| `main/render` | دوال نقية تبني args/الخطة، قابلة للاختبار بلا تشغيل |
| `renderer/preview` | محرك التشغيل (بلا React) |
| `renderer/lib/history.ts` | آلية Undo/Redo عامة تستخدمها الـ stores |
| `tests/golden` | لقطات مرجعية معتمدة بشرياً لنصوص §17.2 |

---

## 20. Component Architecture

| Component | المسؤولية (فقط) |
|---|---|
| `HomeScreen` / `TemplateCard` / `VideoCard` | عرض وإجراءات create/duplicate/delete/use |
| `RecoveryPrompt` | عرض Draft الـ Template وجلسة Resume |
| `TemplateEditorScreen` | تركيب Layout وربط templateStore |
| `ElementList` / `TextProperties` / `VideoBoxProperties` / `BackgroundProps` / `RankingProps` / `SlotsProps` / `TransitionProps` / `AudioProps` / `RenderProps` | حقول قسمها فقط |
| `Stage` | حاوية الـ Canvas + scale + الطبقات |
| `OverlayStage` | رسم النصوص/Border/Decorations من `OverlaySpec` (**مشترك مع الـ Rasterizer**) |
| `VideoLayer` | عرض `<video>/<img>` الحالي (A/B) |
| `TransportBar` / `TimelineBar` | Play/Pause/Seek/Mode وشريط مع علامات |
| `PreviewEngine` (class) | الساعة، A/B، مزامنة الصوت، محاكاة الانتقال |
| `VideoEditorScreen` | تركيب Layout وربط videoStore |
| `SlotList` / `SlotRow` | عرض الـ Slots، Drag-reorder، الأزرار |
| `MediaImporter` | حوار + Drop zone ← فحص ← ملء الـ Slots |
| `SlotProperties` / `VideoSettings` | حقول الـ Slot والـ Video |
| `IssuesPanel` | عرض `issues[]` والقفز للـ Slot |
| `HistoryButtons` | Undo/Redo + اختصارات |
| `ExportDialog` / `ProgressView` | Validation + إعداد + Progress/Success/Error/Cancelled |
| `renderService` (main) | تنسيق مراحل التصدير. الـ UI يشترك بالأحداث فقط |

قاعدة: الملف الواحد ≈ ≤ 300 سطر، وأي مكوّن يكبر يُقسَّم.

---

## 21. State Management

Zustand بستة stores صغيرة (أو بديل مكافئ):

| Store | يحتوي | أين يُحفظ |
|---|---|---|
| `appStore` | route، ffmpegStatus، settings، toasts، recovery | `settings.json` |
| `templateStore` | `template` (مسودة)، `selectedElement`، `dirty`، history | `template.json` (Save) + `template.draft.json` (تلقائي) |
| `videoStore` | `instance`، `selectedSlotId`، `saveState`، history، `issues` | `instance.json` (Autosave) |
| `mediaStore` | `assets` (يُحدَّث بحدث `media:updated`) | `cache/media/*/info.json` |
| `previewStore` | mode، playing، time، currentSlotIndex | لا يُحفظ |
| `exportStore` | status، progress، stage، elapsed، outputPath، error | لا يُحفظ (السجل في ملف) |

**قواعد:** الـ store مصدر الحقيقة أثناء التحرير والقرص عند الحفظ. القيم المشتقة (الأرقام، المدد، `slotStarts`، issues) تُحسب بـ selectors من `shared` ولا تُخزَّن. الـ PreviewEngine يقرأ من الـ stores ولا يملك نسخة من المحتوى.

---

## 22. Autosave, Recovery & Undo/Redo

### 22.1 Autosave (Requirement)

| | Video Instance | Template |
|---|---|---|
| **يُحفظ** | الـ Instance كاملاً | مسودة التصميم (`template.draft.json`) |
| **متى** | بعد أي تعديل (تأخير قصير ≤ ~1s)، وفوراً عند: مغادرة المحرر، إغلاق النافذة، بدء Export | بعد أي تعديل (نفس التأخير) |
| **أين** | `instance.json` (كتابة ذرية + `.bak`) | داخل مجلد القالب. **Save** الصريح يكتب `template.json` ويحذف المسودة |
| **المؤشر** | Saving… / Saved / Save failed | Draft saved / Unsaved |

- **الاسترجاع:** Instance: يُفتح مباشرة بآخر حالة. Template: عند الفتح إن وُجدت مسودة أحدث من `template.json` ← حوار **Restore draft / Discard draft**.
- **Session restore:** `settings.cleanExit` يُضبط false عند الفتح وtrue عند الإغلاق السليم. عند الإقلاع وهو false مع `lastOpened` ← Banner **Resume** في Home (لا فتح تلقائي).
- **ملف تالف:** الـ Instance/Template التالف يستعيد تلقائياً من `.bak` مع إشعار ("Restored previous save; last changes may be lost"). المسودة التالفة تُتجاهل وتُحذف مع إشعار، ولا تمس `template.json`. تلف الاثنين ← بطاقة خطأ + Open folder.
- **فشل الكتابة (قرص ممتلئ/ملف مقفل):** حالة "Save failed" ظاهرة، إعادة محاولة تلقائية، العمل يبقى في الذاكرة، وتأكيد عند محاولة الإغلاق.
- **غير مطلوب:** تاريخ نسخ، مزامنة، تعدد جلسات.

### 22.2 Undo/Redo (Requirement)

**النطاق (قابل للتراجع):**
- النصوص: Main Title، العناوين/الأوصاف، خصائص نصوص القالب.
- Ranking: direction، startNumber، format، rankLabel.
- Slots: Reorder، Reverse، Add، Remove، ملء/استبدال/إزالة الوسائط (استيراد دفعة = خطوة واحدة).
- المواضع والأحجام (سحب أو رقم).
- الأنماط: خط، حجم، وزن، لون، Stroke، Shadow، Background، محاذاة، اتجاه.
- إعدادات الـ Slot: trim/duration/fit/crop/audio/transition، وإعدادات القالب الأخرى (خلفية، Video Box، Transition، Audio، Render).

**خارج النطاق:** Save/Export · حذف Template/Video · Update design from template · الإعدادات العامة · التحديد والتشغيل · حذف ملفات من القرص.

**القواعد:**
- Instance وTemplate كلٌّ له سجله، **داخل الجلسة فقط** (يُمسح عند مغادرة المحرر، ولا يُحفظ بين الجلسات).
- العمق ≥ 100 خطوة.
- **التجميع:** الكتابة المتصلة في حقل، أو إيماءة سحب/Slider واحدة = **خطوة واحدة**.
- الاختصارات `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` وأزرار ظاهرة (معطّلة عند عدم التوفر). سلوك الاختصار داخل حقل نص متسق وبلا تراجع مزدوج.
- Undo/Redo يطلق Autosave وتحديث الـ Preview تلقائياً.
- لا حذف لملفات الـ cache أثناء الجلسة (فيعمل التراجع عن Remove/Replace).
- طريقة التنفيذ (snapshots/patches) قرار المهندس.

---

## 23. File System

```
%APPDATA%/RankingVideoMaker/            ← Configuration + user data
  settings.json
  templates/<templateId>/ …             (§10.1)
  videos/<videoId>/
    instance.json  instance.json.bak
    assets/                             # أصول Design Snapshot
  cache/media/<assetKey>/{info.json, thumb.jpg, proxy.mp4|proxy.jpg}
  temp/render-<jobId>/{job.json, bg.png, fg_XX.png, seg_XX.mkv, list.txt}
  logs/app.log (+2 rotated) · render-<jobId>.log (آخر 10)
Output: %USERPROFILE%\Videos\RankingVideoMaker\   (قابل للتغيير)
```

- **Atomic write:** كل JSON إلى ملف مؤقت ثم `rename`، مع نسخ القديم إلى `.bak` قبل الكتابة.
- **Temp:** مجلد لكل مهمة مع `job.json`، يُحذف دائماً (`finally`). عند الإقلاع: أي `render-*` متبقٍّ يُحذف مع `.partial` المسجل ويظهر إشعار "Previous export was interrupted".
- **Cache cleanup:** عند الإقلاع فقط (§13.4).
- **أسماء الملفات:** sanitize (إزالة `<>:"/\|?*`، الأسماء المحجوزة CON/NUL…، المسافات/النقاط الطرفية)، **مع الحفاظ على الحروف العربية**، حد 120 حرفاً. الافتراضي = اسم الـ Instance.
- **التكرار:** `name.mp4` ← `name (2).mp4`. وعند Duplicate: `Name (copy)`.
- **الإخراج:** يُكتب `name.mp4.partial` في مجلد الوجهة ثم `rename`. لا يُترك ملف ناقص باسم `.mp4`.
- **المساحة:** فحص قبل الرندر: temp ≥ `TOTAL × 6MB + 500MB`، الإخراج ≥ `TOTAL × 2MB + 200MB`، وإلا `E_DISK_SPACE`.
- **Delete** Template/Video ← Recycle Bin.
- **ملفات المستخدم الأصلية:** لا تُنسخ ولا تُعدَّل ولا تُحذف.

---

## 24. Windows Packaging & Distribution

### 24.1 Requirements
1. **المنتج النهائي:** Installer واحد (`.exe`) **لكل مستخدم بدون صلاحيات Administrator**، مع اختصار Start Menu. نسخة Portable اختيارية من نفس الإعداد.
2. **يعمل على Windows 10/11 x64 نظيف** بدون Node أو FFmpeg أو VC++ أو أي خط أو أداة مثبّتة مسبقاً، **وبدون إنترنت** (تثبيتاً وتشغيلاً).
3. **داخل الحزمة:** التطبيق · `ffmpeg` و`ffprobe` · الخطوط المضمّنة · القالب المبدئي · إشعارات التراخيص (FFmpeg + الخطوط).
4. **المجلدات:**
   - Configuration + Templates + Videos + Cache + Logs: `%APPDATA%\RankingVideoMaker\`.
   - Output الافتراضي: `%USERPROFILE%\Videos\RankingVideoMaker\` (يُنشأ عند الحاجة، ويمكن تغييره).
   - التطبيق يعمل بنفس مواقع البيانات في الـ Installer والـ Portable.
5. **الإزالة:** تحذف التطبيق وتُبقي بيانات المستخدم (القوالب والفيديوهات)، ويُذكر موقعها في الـ README.
6. **أول تشغيل:** يُزرع القالب المبدئي إن كان مجلد القوالب فارغاً (مرة واحدة).
7. **المسارات:** تعمل مع مسافات وUnicode/عربي ومسارات طويلة، سواء مسار التثبيت أو المستخدم.
8. **الإصدار:** يظهر الإصدار وإصدار FFmpeg في Home (Status).
9. أداة التغليف وإعداداتها قرار المهندس (Recommended: electron-builder NSIS). التوقيع الرقمي غير مطلوب (تحذير SmartScreen مقبول للاستخدام الشخصي).

### 24.2 عند فقدان dependency أساسية

| المفقود | السلوك |
|---|---|
| FFmpeg/ffprobe (أو معطوب) | التطبيق يعمل، شريط أحمر في Home، **Import/Export معطّلان**، رسالة "reinstall أو Locate ffmpeg.exe…" (override في الإعدادات). لا بحث في PATH |
| الخطوط المضمّنة | fallback لخط النظام + تحذير، والتصدير ممكن |
| القالب المبدئي | يُتجاوز بصمت (لا يؤثر) |
| مجلد البيانات غير قابل للكتابة | حوار مانع يشرح السبب ويقترح الحل |
| مجلد الإخراج غير موجود | يُنشأ، وإن تعذر يُطلب مجلد آخر |

الفحص السريع (وجود الملف + تشغيل `-version`) عند كل إقلاع بعد ظهور النافذة.

---

## 25. Error Handling

لكل خطأ `code` + رسالة بشرية + `detail` للسجل. لا `catch` صامت.

| الحالة | السلوك |
|---|---|
| فيديو تالف | `E_MEDIA_UNREADABLE`: Toast باسم الملف، لا يُضاف، ولا يتغير أي Slot |
| صيغة غير مدعومة | `E_MEDIA_UNSUPPORTED` + الصيغ المدعومة |
| وسيط أقصر من 0.5s | `E_MEDIA_TOO_SHORT` |
| FFmpeg غير موجود | §24.2 |
| FFmpeg يفشل | `E_FFMPEG_FAILED`: تنظيف كامل، الحوار يعرض آخر الأسطر واسم الـ Slot المعني (إن عُرف) + Show log |
| مساحة القرص | فحص مسبق و`E_DISK_SPACE` بالمطلوب/المتاح، وتنظيف كامل |
| ملف مصدر قيد الاستخدام | رسالة "Close other apps using this file"، والـ Slot قابل للمحاولة مجدداً |
| ملف الإخراج مقفل | اسم فريد تلقائياً، وإلا `E_OUTPUT_LOCKED` مع اقتراح مجلد آخر |
| المستخدم يلغي | إيقاف FFmpeg، حذف temp و`.partial`، حالة `cancelled` (ليست خطأ) |
| تصدير ثانٍ أثناء الأول | `E_RENDER_BUSY` (والواجهة تمنعه أصلاً) |
| إغلاق التطبيق أثناء Export | تأكيد؛ وإن حدث انقطاع فجائي ← تنظيف عند الإقلاع + إشعار |
| Audio غير موجود في المقطع | صمت تلقائي، بلا خطأ |
| موسيقى مفقودة | Warning: Relink أو Export without music |
| خط غير موجود | Warning + fallback (بما فيه fallback العربي) |
| Template تالف/غير صالح | بطاقة خطأ + قائمة المشاكل الدقيقة (§11) + Restore backup / Open folder / Delete |
| Instance تالف | استعادة تلقائية من `.bak`، وإلا بطاقة خطأ |
| Draft تالف | يُتجاهل ويُحذف مع إشعار |
| فشل Autosave | "Save failed" + إعادة محاولة + تأكيد عند الإغلاق |
| Update design مع قالب مفقود/غير صالح | العملية معطّلة/مرفوضة برسالة، ولا تغيير للـ Instance |
| فشل توليد Thumbnail | Placeholder + Regenerate |
| فشل Proxy | "Preview unavailable" + تحذير |
| فشل الـ Rasterizer | `E_RASTERIZE_FAILED` (مهلة 10s أو أبعاد/alpha خاطئة) + السجل |
| `uncaughtException` | تسجيل + حوار "Something went wrong" + Show log، والـ Autosave محفوظ |

---

## 26. Security & Privacy

- **لا شبكة:** منع أي طلب `http(s)` (عدا dev)، CSP صارم، منع التنقل وفتح النوافذ، لا telemetry ولا auto-update.
- **Electron hardening:** `contextIsolation`، بدون `nodeIntegration`، `sandbox`، وpreload يكشف دوالاً محددة فقط.
- **IPC:** كل مدخل يُتحقق منه. مسارات الملفات تأتي فقط من حوارات النظام أو إسقاط الملفات، وبعد التحقق (مطلق، ملف عادي، امتداد مسموح).
- **قراءة الـ Renderer:** مقيّدة بنطاق ثابت (templates، videos/assets، cache، الخطوط) عبر بروتوكول للقراءة فقط، يرفض `..` وأي مسار خارج النطاق، ويدعم Range. **الفيديوهات الأصلية لا تُخدم أبداً.**
- **FFmpeg آمن:** `spawn` بمصفوفة و`shell:false`، مسارات مطلقة دائماً، تقييد البروتوكولات على الملفات المحلية، **ولا نص مستخدم داخل filter graph**، وأسماء الملفات المؤقتة يولّدها التطبيق.
- **مسارات الأصول داخل JSON:** نسبية ومقيّدة بمجلدها (لا `..`، لا مطلقة).
- **الملفات المؤقتة:** داخل مجلد بيانات المستخدم وتُحذف دائماً.
- لا إرسال ملفات أو بيانات لأي خدمة خارجية.

---

## 27. Performance

- **Startup:** لا عمل ثقيل قبل أول رسم. فحص FFmpeg وتنظيف الـ cache بعد ظهور النافذة.
- **FFmpeg خارج الـ UI:** تشغيل غير متزامن في main وأحداث للواجهة.
- **لا RAM للفيديو:** بث الـ Proxy، وفقط thumbnails صغيرة في الذاكرة.
- **Proxy:** عمليتان كحد أقصى، وإيقاف مؤقت أثناء التصدير.
- **Rendering:** تسلسلي لثبات الذاكرة.
- **Preview خفيف:** تعديل النص/النمط يغيّر state فقط (لا re-render خارجي). تحديث الزمن بـ rAF.
- **Autosave:** مؤجَّل (debounce) ولا يحجب الواجهة.
- **Undo/Redo:** لا يعيد توليد وسائط.
- **Rasterizer:** نافذة واحدة معاد استخدامها، ≈ 100ms لكل صورة.

---

## 28. Testing

### 28.1 Unit (Vitest، بلا Electron/FFmpeg)
- **schema/validate:** قالب صحيح يمر · قسم هيكلي ناقص ← `T_REQUIRED` بالرسالة الصحيحة · معرفات مكررة · حدود Slots · `format` بلا `{n}` · مسار أصل مطلق/`..` · `schemaVersion` غير معروف · حقل اختياري ناقص يأخذ default · Instance: Slot فارغ/وسيط مفقود/trim خارج المدى.
- **ranking:** countdown/ascending، `startNumber`، `{n}`/`{nn}`، `rankLabel`، `arabic-indic`، N=1.
- **timeline/durations:** `effectiveDuration` للحالات (20s/5s، 3s/5s، trim يقلل المتاح، صورة، Auto)، `snapToFrame` (24/30/60)، `slotStarts`، قص الانتقال بنسبة 40%، أولوية الانتقال (slot > instance > template)، أول/آخر Slot.
- **resolve:** أولويات الـ Overrides، استقلال الـ Instance عن الـ Template.
- **Template vs Instance:** إنشاء Instance ينسخ التصميم والأصول؛ تعديل/حذف Template لا يغيّر Instance؛ Update design يحتفظ بالمحتوى ويرفض عند عدم تحقق حدود الـ Slots.
- **history:** تجميع الكتابة المتصلة، undo/redo لكل صنف في §22.2.
- **buildSegmentArgs/buildFinalArgs:** Fill vs Fit، صورة، بلا صوت، mute، حدود الانتقال (أول/وسط/آخر، cut/fade)، مع/بدون موسيقى، loop، مسارات بمسافات وعربية تبقى عنصراً واحداً.
- **fileNaming:** sanitize مع الحفاظ على العربية، unique `(2)`، الأسماء المحجوزة.

### 28.2 Integration (ffmpeg حقيقي) و Smoke
- **Segment** لكل حالة من مصفوفة §28.3 يُنتج دقة/FPS/مدة صحيحة (±1 frame).
- **Final** لـ 3 Slots من مصادر مختلفة: مواصفات §15.3، المدة = المجموع، `faststart`.
- **الألوان:** خلفية `#FF0000` ثابتة ← بكسل مفكوك ضمن تفاوت صغير.
- **الصوت:** الموسيقى مسموعة وليست صمتاً، ولا تتجاوز المدة الكلية.
- **التزامن:** Fixture فيه وميض وصافرة متزامنان ← انحراف ≤ 40ms في المخرج، بما فيه عبر حدود الانتقال.
- **الانتقالات:** `fade` لا يغيّر المدة الكلية، والإطار عند منتصف الحد قريب من الأسود، و`cut` لا يُخفّت.
- **تالف:** ملف نصي بامتداد mp4 ← `E_MEDIA_UNREADABLE`.
- **Cancel:** رندر طويل + abort ← لا ملفات متبقية، وخلال ≤ 3s.
- **Progress:** القيم المستلمة غير متناقصة وتنتهي عند 100% عند النجاح، ولا تُصدَر أي قيمة قبل بدء الترميز الفعلي.
- **Smoke (`npm run smoke`):** رندر كامل للقالب المبدئي بما فيه الـ Rasterizer ونصوص عربية، ثم تحقق بـ ffprobe واستخراج إطارات (غير سوداء، ومنطقة النص تحتوي بكسلات النص).

### 28.3 Real-File Testing Matrix

**مصدران للعينات:**
- **S — اصطناعية** (يولّدها `gen-samples.mjs`، آلية، تُشغَّل دائماً).
- **R — حقيقية** (يضعها المالك في `tests/real-media/`، لا تُرفع للمستودع). على المهندس توفير `tests/real-media/README.md` يسرد الملفات المطلوبة، وسكربت `npm run test:real` يُصدِّر كل ملف فيها (Slot منفرد + مجموعة مختلطة) ويطبع نجاح/فشل لكل ملف وفق **Output Validation Checklist (OVC)** أدناه.

**Media Matrix**

| ID | الحالة | المصدر |
|---|---|---|
| V01 | Landscape 1920×1080@25 H.264 + صوت | S+R |
| V02 | Portrait 1080×1920@30 بلا صوت | S+R |
| V03 | Square 1080×1080 | S+R |
| V04 | 4:3 (640×480@24) · V05 دقة منخفضة 320×240 | S |
| V06 | 4K 3840×2160 (HEVC) | R |
| V07 | FPS: 23.976 / 24 / 25 / 50 / 60 | S |
| V08 | **VFR** (تسجيل شاشة/موبايل) | S+R |
| V09 | قصير 1s · V10 أقصر من 0.5s (يُرفض) · V11 طويل ≥ 5 دقائق | S/R |
| V12 | حاويات/Codecs: mov(HEVC/ProRes) · mkv · webm(VP9) · avi | S+R |
| V13 | فيديو موبايل بـ rotation metadata | R |
| V14 | صوت: بدون · mono · 44.1kHz · stereo 48kHz | S |
| V15 | Non-square pixels (SAR ≠ 1) | S |
| V16 | 10-bit/HDR (يعمل مع تحذير) | R |
| V17 | صور jpg/png/webp (+ EXIF rotation) | S+R |
| V18 | تالف · صفر بايت · نص بامتداد mp4 · GIF · HEIC (تُرفض برسالة) | S |
| V19 | مسار عربي + مسافات + طويل | S |

**Text Matrix:** كل نصوص §17.2 على قالب بخطوط Anton/Inter/Cairo، وتحقق بصري لمرة واحدة ثم اعتماد لقطات مرجعية في `tests/golden`.

**Rendering Matrix**

| ID | الحالة |
|---|---|
| R01 | Slot واحد · R02 10 Slots مصادر مختلطة · R03 20 Slots |
| R04 | وسيط أطول من الـ Slot (20s/5s) · R05 وسيط أقصر (3s/5s) ← المدة الفعلية صحيحة |
| R06 | `trimStart` ≠ 0 |
| R07 | صوت: Keep · Mute عام · Mute لـ Slot واحد · موسيقى (loop، موسيقى أقصر، أطول) · بلا صوت إطلاقاً |
| R08 | نصوص: كل العناصر · عنصر معطّل · عنوان فارغ |
| R09 | Fill (مركز، crop أقصى يمين/يسار/أعلى/أسفل) · Fit · Override لـ Slot |
| R10 | Ranking: countdown · ascending · startNumber=5 · rankLabel · numerals عربية · Reverse |
| R11 | انتقالات: cut · fade · مزيج عبر `transitionIn` · Slot أقصر من مدة الانتقال |
| R12 | قوالب: 720×1280 · 24fps · 60fps |
| R13 | تصدير بعد تعديل Template (الـ Instance القديم ينتج بالتصميم القديم) |

### 28.4 Output Validation Checklist (OVC) — معيار النجاح لأي Export
1. الملف يُفتح ويُشغَّل (VLC والمتصفح)؛ ffprobe: H.264/`yuv420p`/AAC وبالدقة والـ FPS المطلوبين.
2. المدة = مجموع `effectiveDuration` (±1 frame أو ±0.1s).
3. `moov` في بداية الملف (faststart).
4. مزامنة الصوت ≤ 40ms (على fixtures الاصطناعية).
5. إطارات مستخرجة في أزمنة معروفة: محتوى الـ Slot الصحيح ظاهر، ونص الترتيب والعنوان في مكانهما بما يطابق المرجع.
6. **Parity:** منطقة النص في إطار التصدير مطابقة لـ Preview (فرق ضمن تسامح صغير) وللقطات المرجعية.
7. لا `.partial` ولا مجلدات temp متبقية، والسجل مكتوب.

### 28.5 Autosave / Undo / Validation / UI (آلي + يدوي)
- Autosave: تعديل ثم إنهاء العملية قسرياً ثم إعادة الفتح ← آخر تعديل موجود. `instance.json` تالف ← استعادة من `.bak`. مسودة Template تالفة ← تُتجاهل. فشل كتابة ← "Save failed".
- Undo/Redo: كل صنف في §22.2، وتراجع عن Replace/Remove/Reorder/Import دفعة.
- Validation: كل صف في §11 (Template غير صالح لا يفتح ولا يُصدَّر وتظهر رسالة واضحة، لا خطأ من FFmpeg).
- **Manual (قبل الإصدار):** Workflow A→B→C كاملاً · Drag&Drop من Explorer · Cancel أثناء التصدير · إغلاق التطبيق أثناء التصدير · تشغيل الناتج في VLC والمتصفح ورفعه كاختبار جودة · الإنستولر على Windows نظيف (Windows Sandbox/VM).

---

## 29. Acceptance Criteria

| ID | الوظيفة | المعيار |
|---|---|---|
| AC-T1 | Create Template | مجلد بـ `template.json` صالح + thumbnail، ويفتح المحرر ≤ 1s |
| AC-T2 | Save/Open | Save ثم إعادة تشغيل ثم Open يعيد نفس الحالة حرفياً |
| AC-T3 | Save As/Duplicate | Template مستقل بأصول منسوخة |
| AC-T4 | Delete Template | Recycle Bin، والـ Videos المنشأة منه **تعمل وتُصدَّر بلا تأثر** |
| AC-T5 | Template تالف | لا انهيار، بطاقة خطأ، Restore backup يعمل |
| AC-TI1 | Template vs Instance | 3 Instances من نفس Template بمحتوى مختلف؛ تعديل Template لا يغيّر أياً منها؛ Instance جديد بعد التعديل يأخذ التصميم الجديد |
| AC-TI2 | Update design | يطبّق التصميم الجديد ويحتفظ بكل المحتوى، ويُرفض برسالة عند تعارض حدود الـ Slots |
| AC-V1 | Validation | كل قاعدة في §11 تُنتج الرسالة المحددة قبل Preview/Export، ولا يصل أي قالب غير صالح لـ FFmpeg |
| AC-M1 | Import | 10 مقاطع دفعة واحدة تملأ 10 Slots بالترتيب، وكل Thumbnail ≤ 2s |
| AC-M2 | Unsupported/corrupt | يُرفض برسالة واضحة دون تغيير الـ Instance |
| AC-M3 | Replace/Remove | Replace يحتفظ بالنصوص ويعيد trim/crop، وRemove يُفرغ الـ Slot |
| AC-M4 | Reorder | الأرقام تتحدث فوراً في القائمة والـ Preview وتطابق الناتج |
| AC-M5 | Real media | كل صفوف V01–V19 تمر (قبول/رفض حسب المحدد) |
| AC-TH1 | Thumbnails | تظهر لكل فيديو/صورة، والفشل يعطي Placeholder بلا حجب، وRegenerate يعمل، والتنظيف عند الإقلاع فقط |
| AC-S1 | Slot duration | 20s/5s ← 5s بالضبط؛ 3s/5s ← 3s بالضبط مع شارة؛ الإجمالي والـ Preview والـ Export متطابقة |
| AC-R1 | Numbering | countdown 10 → 10..1، ascending → 1..10، `startNumber=5` → 5..14، `rankLabel` يتجاوز، `arabic-indic` يعمل |
| AC-AR1 | Arabic text | كل نصوص §17.2: shaping/bidi صحيح، لا tofu، لا قص، والـ Stroke/Shadow بلا شوائب، **ومتطابقة بين Preview وExport** |
| AC-AR2 | Arabic input/files | كتابة ولصق بالعربية، وأسماء ملفات ومسارات ومخرجات عربية تعمل |
| AC-V2 | Fill/Fit | Fill يملأ بقص مركزي أو حسب crop، وFit يعرض كاملاً فوق الخلفية |
| AC-TR1 | Transitions | cut/fade على 3 مستويات الأولوية؛ المدة الكلية ثابتة؛ لا انحراف صوت؛ Preview يحاكيها |
| AC-A1 | Audio | Mute صمت، Keep يحتفظ، الموسيقى بالمستوى مع Loop وfade-out |
| AC-P1 | Preview | Play/Pause/Seek بلا تقطع ملحوظ، وانتقال Slot→Slot بفجوة ≤ 100ms |
| AC-AS1 | Autosave | إنهاء قسري بعد تعديل ← لا فقد؛ تلف الملف ← استعادة من `.bak`؛ Draft القالب يُسترجع |
| AC-UR1 | Undo/Redo | كل صنف في §22.2 يُتراجع عنه ويُعاد، والكتابة المتصلة خطوة واحدة |
| AC-E1 | Export success | يمر OVC (§28.4) |
| AC-E2 | Real progress | النسبة من مخرجات الترميز، غير متناقصة، مع المرحلة والوقت المنقضي؛ لا قيم وهمية |
| AC-E3 | Export failure | لا ملف ناقص ولا temp، رسالة + سجل |
| AC-E4 | Cancel | يتوقف ≤ 3s وتُحذف الملفات المؤقتة و`.partial`، وحالة Cancelled |
| AC-E5 | Responsiveness/Single job | الواجهة تستجيب أثناء التصدير، ولا يمكن بدء تصدير ثانٍ |
| AC-E6 | Reuse | Use Template 3 مرات بمحتوى مختلف ← 3 فيديوهات بنفس التصميم دون لمس القالب |
| AC-PK1 | Packaging | Installer على Windows نظيف يعمل Workflow كاملاً دون أي تثبيت إضافي ودون إنترنت |
| AC-PK2 | Missing dependency | FFmpeg مفقود ← شريط واضح وتعطيل Import/Export دون انهيار |

---

## 30. Technical Decisions

| Decision | Choice | Reason |
|---|---|---|
| Application type | Desktop (Electron) | FFmpeg محلي، ملفات Windows، خصوصية، Chromium واحد |
| Template/Instance | **Snapshot copy** (Instance يحمل `design`) | حتمية، لا references معلّقة، قابلية نقل، منطق أبسط |
| Design in instance | Read-only + "Update design" | يمنع تفرع التصميم ويحافظ على Template كمصدر وحيد |
| Slot layout | تخطيط واحد مشترك لكل الـ Slots | Design ثابت / Content متغير، ونموذج بسيط |
| Slot duration | `min(requested, available)`، Auto افتراضي | لا Freeze/Loop؛ إيقاع أنظف؛ سلوك حتمي |
| Text/overlay | Chromium → PNG → overlay | Preview=Export، عربي، بلا escaping |
| Arabic | Chromium shaping + خطوط مضمّنة + fallback | لا محرك نص مخصص، وتطابق |
| Rendering | Segment per slot → assemble (Recommended) | استقرار، progress دقيق، cancel سهل |
| Progress | من مخرجات الترميز الفعلية | لا progress وهمي |
| Transitions | `cut` / `fade through black` | لا overlap ← لا انحراف صوت ولا تعقيد |
| Template storage | JSON folder + schema validation | بلا DB |
| Instance storage | JSON folder + Autosave + `.bak` | عمل لا يضيع |
| Template saving | Save صريح + Draft تلقائي | القالب أصل مقصود؛ المسودة تمنع الفقد |
| Undo/Redo | في الجلسة، بتجميع الإيماءات | عملي وغير معقد |
| State | Zustand (Recommended) | بسيط |
| Preview | HTML على Proxy + DOM overlay | فوري بلا Rendering |
| Validation | وحدة مشتركة واحدة | رسائل واضحة قبل FFmpeg |
| Packaging | Installer per-user + FFmpeg مضمّن | يعمل بلا بيئة تطوير |
| Encoding | libx264 CRF 18 | توافق وجودة؛ NVENC مؤجل |
| Testing | Unit + Integration + Smoke + Real-file + Golden | يثبت الجودة بلا أدوات UI ثقيلة |

---

## 31. Risks

| Risk | السبب | التأثير | الحل |
|---|---|---|---|
| Overlay alpha/DPI | سلوك النافذة المخفية على Windows | PNG بحجم/شفافية خاطئة | Spike أولاً، تحقق أبعاد وalpha، بديل alpha-by-difference |
| **شوائب العربية** (stroke/shadow، clipping) | تقنيات الرسم مع الحروف المتصلة | نص بشع أو مقصوص | لقطات مرجعية معتمدة، اختبارات §17.2، تجاهل letterSpacing للعربية |
| Fallback الخطوط | خط بلا glyphs عربية | tofu | سلسلة fallback إلزامية واختبار |
| FFmpeg compatibility | اختلاف builds | فلتر/خيار مفقود | تثبيت build بالـ SHA، فحص القدرات عند الإقلاع |
| ألوان خاطئة | تحويلات YUV/RGB ضمنية | ألوان باهتة | مسار bt709 صريح + اختبار لون |
| HDR/10-bit | لا tone mapping | ألوان مسطحة | تحذير في v1 |
| ملفات كبيرة/طويلة | فك تشفير ثقيل | بطء | قص مبكر للمصدر، Proxy بالخلفية، تحذير |
| أداء الرندر | CPU ضعيف | وقت طويل | خيارات preset أسرع |
| Audio sync | VFR/اختلاف مدة | انحراف | CFR + مدد صوت/صورة متطابقة + اختبار sync |
| Progress غير دقيق | اختلاف الحمل بين المراحل | قفزات | وزن المراحل بتقدير معقول وضمان عدم التناقص |
| Snapshot يكرر الأصول | نسخ الأصول لكل Instance | مساحة | الأصول صغيرة؛ مقبول |
| Undo معقد | تفرع الحالة | أخطاء | تجميع الإيماءات، نطاق محدود، اختبارات لكل صنف |
| Autosave تضارب | كتابتان متزامنتان | تلف | كتابة ذرية + single-instance + `.bak` |
| Windows packaging | مسارات/حجم/توقيع | فشل على جهاز نظيف | اختبار على Windows Sandbox/VM، مسارات الموارد من التطبيق |
| SmartScreen | عدم توقيع | تحذير | مقبول شخصياً، Portable كبديل |
| مسارات Unicode | سلوك Windows | فشل ffmpeg | spawn بمصفوفة + V19 |

---

## 32. Implementation Specification

نفّذ بالترتيب. **لا تنتقل للخطوة التالية قبل تحقق "شرط النجاح".** الملفات المذكورة متوقعة وليست قيداً.

| # | الخطوة | نبني | ملفات/مكونات متوقعة | شرط النجاح |
|---|---|---|---|---|
| 0 | **Scaffold** | المستودع حسب §33، سكربتات package | configs، `setup-ffmpeg.mjs` | `install` + `setup:ffmpeg` + `dev` يفتح نافذة، و`typecheck` و`test` يمران |
| 1 | **App shell** | نافذة، preload، `window.api` الأولي، حماية الشبكة، paths، logger، ffmpegLocator، توجيه 3 شاشات، single-instance، بروتوكول القراءة | `main/index.ts`، `paths.ts`، `services/*`، `appStore` | Home بحالة FFmpeg؛ إخفاء FFmpeg يُظهر الشريط الأحمر؛ لا شبكة |
| 2 | **Models + Validation** | Schemas، defaults، ranking، timeline/durations، resolve، **validate** + اختبارات | `shared/*` | القالب المثال يمر؛ كل اختبارات §28.1 المعنية تمر؛ رسائل §11 صحيحة |
| 3 | **Storage** | templateStore (+ draft، backup)، videoStore (Create من Template بالنسخ، Update design، Autosave، `.bak`)، settingsStore، زرع القالب المبدئي، Home الحقيقية، Resume banner | `services/*Store.ts`، `HomeScreen` | AC-T1..T5، AC-TI1/2، AC-AS1 |
| 4 | **Media import + Thumbnails** | probe/validation، thumbnail، proxy queue، `media:updated`، Importer (حوار + Drop) | `mediaService`، `MediaImporter`، `mediaStore` | AC-M1، AC-M2، AC-TH1، Proxy يُشغَّل بـ seek |
| 5 | **Slots + History** | VideoEditor، SlotList/Row، SlotProperties (media، title، trim، duration Auto)، Replace/Remove/Reorder/Reverse/Add، آلية **Undo/Redo** + الاختصارات، Issues panel | `VideoEditorScreen`، `slots/*`، `lib/history.ts` | AC-M3، AC-M4، AC-S1، AC-UR1 (للـ Instance) |
| 6 | **Ranking** | direction، start، format، rankLabel، numerals | `VideoSettings`، `RankingProps` | AC-R1 |
| 7 | **Text + Arabic + Template Editor** | `overlaySpec`، `OverlayStage` (auto-fit، stroke، shadow، background، RTL، fallback)، خطوط، TemplateEditor الكامل (+ Undo/Redo، Draft recovery)، استيراد خطوط/صور | `OverlayStage`، `TemplateEditorScreen`، `template/*` | AC-AR1/AR2 (في الـ Stage)، AC-UR1 (للقالب) |
| 8 | **Preview** | Stage، VideoLayer A/B، PreviewEngine، Transport/Timeline، Item/Full، محاكاة الانتقال، الموسيقى | `preview/PreviewEngine.ts`، `stage/*` | AC-P1، AC-V2، AC-TR1 (Preview) |
| 9 | **FFmpeg pipeline** | **Spike الـ Rasterizer أولاً**، ثم buildRenderPlan/args، ffmpegRunner، renderService (بلا UI)، الانتقالات، thumbnail القالب، smoke، gen-samples | `overlayRasterizer`، `render/*`، `renderService` | `npm run smoke` يخرج 0، وOVC يمر لـ R01/R02، واختبارات args تمر |
| 10 | **Audio** | mute/volume/fades، الموسيقى (mix/loop/fade-out)، واجهات Audio | `buildSegmentArgs/FinalArgs`، `AudioProps` | AC-A1، اختبارات sync وvolumedetect |
| 11 | **Export** | ExportDialog، Validation panel، **Progress حقيقي**، Cancel، منع التكرار، Success/Error/Cancelled، `.partial` | `ExportDialog`، `exportStore`، أحداث `render:*` | AC-E1..E6 من الواجهة |
| 12 | **Error handling** | مصفوفة §25 كاملة، فحص القرص، تنظيف الإقلاع، المعالج العام | — | كل صف جُرِّب (آلياً/يدوياً) |
| 13 | **Testing** | استكمال §28 كلها: Real-file matrix، Golden، `test:real` + README | `tests/*`، `scripts/real-media.ts` | `typecheck` و`test` و`test:integration` و`smoke` و`test:real` خضراء، وAC-M5 يمر |
| 14 | **Packaging** | Installer (+ Portable اختياري)، FFmpeg/fonts/starter كموارد، أيقونة، إشعارات التراخيص | `electron-builder.yml` | AC-PK1/PK2 على Windows نظيف |

### 33. First Implementation State (قبل كتابة الكود)

1. **المستودع:** هيكل §19 (مع `.gitkeep`) + `docs/SPEC.md` + `CLAUDE.md` (نسخة من §34).
2. **الإعداد:** `package.json` بالسكربتات: `dev, build, typecheck, test, test:integration, smoke, test:real, setup:ffmpeg, gen:samples, dist`؛ `tsconfig*` strict؛ configs البناء والاختبار؛ `.gitignore` (يشمل `resources/bin/*.exe`, `tests/fixtures`, `tests/real-media/*` عدا README).
3. **Dependencies:** حسب §8 بإصدارات دقيقة؛ أي إضافة تُبرَّر في `docs/DECISIONS.md`.
4. **Template مثال:** `samples/templates/top10-neon/template.json` (= §10.4) ونسخته في `resources/starter`.
5. **Sample data:** `gen-samples.mjs` يولّد fixtures §28.3 (S) + موسيقى + sync clip.
6. **الخطوط:** ملفات OFL (Inter, Anton, Bebas Neue, **Cairo**) + التراخيص.
7. **FFmpeg location:** Dev: `resources/bin/` (من `setup:ffmpeg` حسب `ffmpeg.lock.json`). Production: `process.resourcesPath/bin/`. الأولوية: `ffmpegPathOverride` ← مسار التطبيق ← خطأ واضح (لا بحث في PATH).
8. **البيئة:** Windows 10/11 x64، Node ≥ 20 LTS، npm ≥ 10، Git، ~1GB مساحة، (اختياري) VLC.

---

## 34. Definition of Done

يُعتبر المشروع منتهياً **فقط** إذا استطاع المستخدم، على جهاز Windows نظيف بعد تثبيت الـ Installer ودون أي بيئة تطوير:

- [ ] فتح التطبيق بسرعة، وظهور Home بحالة FFmpeg سليمة.
- [ ] **إنشاء Template** جديد وتعديل تصميمه (مع Undo/Redo) و**حفظه**، و**فتح** قالب موجود.
- [ ] **إنشاء Video Instance** من Template (Snapshot مستقل).
- [ ] **إضافة Media** (10 مقاطع بالاستيراد أو السحب، بدقات/FPS/اتجاهات/صيغ مختلفة) و**رؤية Thumbnails**.
- [ ] **ترتيب الـ Slots** (Drag/↑↓/Reverse) مع تحديث الأرقام تلقائياً.
- [ ] **تعديل الـ Ranking** (direction/start/label/numerals).
- [ ] **تعديل النصوص العربية والإنجليزية والمختلطة** بعرض صحيح ومتطابق بين Preview وExport.
- [ ] سلوك المدد صحيح (المقطع الأطول يُقتطع والأقصر يقصّر الـ Slot).
- [ ] **Preview** (Item وFull) مطابق للتصميم، بما فيه الانتقالات.
- [ ] **Autosave** يعمل (إنهاء قسري لا يضيّع العمل) واسترجاع المسودة/الجلسة.
- [ ] **Undo/Redo** للتعديلات الأساسية.
- [ ] تغيير Template لا يغيّر Videos القديمة، و**Update design** اختياري.
- [ ] **Validation** يعرض رسائل واضحة لأي قالب/فيديو غير صالح قبل التصدير.
- [ ] **Export** مع **Progress حقيقي** (نسبة، مرحلة، وقت منقضٍ) وCancel نظيف ومنع التكرار.
- [ ] **MP4 صالح** (H.264/AAC/1080×1920/30fps) يمر OVC ويعمل في VLC والمتصفح.
- [ ] **إعادة استخدام نفس Template** لفيديو جديد دون إعادة تصميم.
- [ ] إغلاق التطبيق وإعادة فتحه واسترجاع القوالب والفيديوهات.
- [ ] `typecheck && test && test:integration && smoke && test:real && dist` كلها ناجحة، ومصفوفة §28.3 كاملة.
- [ ] لا أزرار وهمية، ولا TODO في وظائف أساسية، ولا ميزات خارج النطاق.

---

## 35. Instructions for Coding Agent

1. **اقرأ الوثيقة بالكامل** قبل كتابة أي كود.
2. **WHAT ملزم، HOW مفتوح:** الـ Requirements ملزمة. أما الأقسام *Recommended/Reference/Appendix B* فلك اختيار الأفضل لتحقيقها بشرط أن يبقى الحل أبسط أو مساوياً. دوّن كل قرار تنفيذي مهم في `docs/DECISIONS.md`.
3. **لا تعيد تصميم المشروع** (Desktop، Template/Instance Snapshot، JSON، نص Preview = نص Export) دون سبب تقني موثّق.
4. **لا تضف Features خارج Scope** (§4 وAppendix A للمؤجل فقط).
5. **لا تضف Dependencies** دون حاجة ومبرر مكتوب.
6. **لا أزرار وهمية. لا TODO بدل وظيفة أساسية.**
7. **لا Mock Rendering ولا Fake Preview ولا Fake Progress.** كل Export عبر FFmpeg الحقيقي، والـ Progress من مخرجاته.
8. **التطابق:** أي منطق يؤثر على الشكل أو التوقيت أو الأرقام أو المدد أو Validation يعيش في `src/shared` ويُستخدم في Preview وRender معاً.
9. **FFmpeg:** args كمصفوفات فقط، بلا shell، ولا نص مستخدم داخل filter graph، ومسارات مطلقة.
10. **العربية:** اختبرها من البداية (Step 7) لا في النهاية، واعتمد لقطات مرجعية.
11. **ابدأ Step 9 بالـ Spike الخاص بالـ Rasterizer.**
12. **اختبر كل Feature بعد تنفيذها وأصلح الأخطاء قبل الانتقال.** شغّل `typecheck` و`test` بعد كل خطوة، و`build` قبل اعتبار المهمة مكتملة.
13. **نفّذ Render حقيقياً** (`smoke` و`test:real`) وتحقق بـ ffprobe واستخراج إطارات من النتيجة (OVC).
14. **حافظ على البساطة:** services صغيرة، دوال نقية للـ args، ملفات ≈ ≤ 300 سطر، بلا طبقات تجريد غير مطلوبة.
15. **لا `catch` صامت.** كل خطأ يُسجَّل أو يُعرض بكود من §25.
16. **لا تلمس ملفات المستخدم الأصلية** (قراءة فقط).
17. **عند الغموض:** اختر الأبسط المتوافق مع الوثيقة ودوّنه.
18. **سجّل ما أنجزته** في نهاية كل خطوة: ما بُني، وما اختُبر، وما بقي.

---

## Appendix A — Future Considerations (خارج v1 وخارج Architecture)

- Crossfade/Slide عبر `xfade` (يحتاج overlap وإعادة ترميز مرحلة الدمج).
- Loop/Freeze اختياريان للمقاطع الأقصر من الـ Slot.
- أنيميشن للرقم/النص.
- Batch: استيراد عناوين من CSV وإنتاج عدة فيديوهات دفعة واحدة.
- Hardware encoding (NVENC/QSV).
- Audio ducking.
- Intro/Outro Slots.
- HDR → SDR tone mapping.
- Blur background للـ Fit، وزوايا مستديرة للـ Video Box.
- نسب أبعاد أخرى (1:1، 4:5)، وتخطيط مخصص لكل Slot.
- تحرير التصميم داخل الـ Instance.
- Auto-captions محلية.
- سجل نسخ (Version history).
- macOS.

---

## Appendix B — Reference FFmpeg Notes (غير ملزمة)

> مرجع لتسريع التنفيذ. يمكن استبدال أي جزء ما دام عقد §15 متحققاً.

**Segment لكل Slot** (القيم: `W,H` Canvas، `BX,BY,BW,BH` Video Box، `D` = `effectiveDuration`، `cx,cy` crop، `FPS`):
```
ffmpeg -hide_banner -y -progress pipe:1 -nostats
  -protocol_whitelist file,pipe -loop 1 -framerate FPS -t D -i <tmp>/bg.png
  -protocol_whitelist file,pipe -ss TRIM -t D -i <clip>      # الصورة: -loop 1 -framerate FPS -t D -i <img>
  -protocol_whitelist file,pipe -loop 1 -framerate FPS -t D -i <tmp>/fg_XX.png
  -filter_complex "<GRAPH>" -map "[v]" -map "[a]"
  -fps_mode cfr -r FPS
  -c:v libx264 -preset <preset> -crf <crf> -profile:v high -pix_fmt yuv420p
  -g (2*FPS) -sc_threshold 0 -bf 2 -maxrate 16M -bufsize 32M
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv
  -c:a pcm_s16le -ar 48000 -ac 2 -t D -f matroska <tmp>/seg_XX.mkv
```
**GRAPH (فيديو، Fill):**
```
[0:v]format=gbrp[bg];
[1:v]fps=FPS,setpts=PTS-STARTPTS,scale=iw*sar:ih,setsar=1,
     scale=BW:BH:force_original_aspect_ratio=increase:flags=bicubic,
     crop=BW:BH:(iw-ow)*cx:(ih-oh)*cy,setsar=1,format=gbrp[vid];
[bg][vid]overlay=x=BX+(BW-w)/2:y=BY+(BH-h)/2:format=gbrp[c1];
[c1][2:v]overlay=0:0:format=auto[c2];
[c2]<FADES>,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v];
```
- **Fit:** يُستبدل `scale+crop` بـ `scale=BW:BH:force_original_aspect_ratio=decrease`.
- **FADES:** `fade=t=in:st=0:d=T:color=black` إن كان الحد الداخل `fade` (Slot ≠ الأول)، و`fade=t=out:st=D-T:d=T:color=black` إن كان الحد الخارج `fade` (Slot ≠ الأخير)، حيث `T` المدة بعد قيد الـ 40%. وإلا تُحذف.
- **GRAPH (صوت) مع صوت أصلي:** `[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=VOL,apad=whole_dur=D,atrim=duration=D,asetpts=PTS-STARTPTS,<AFADE>[a]` — و`AFADE` يطابق نوافذ فيديو الانتقال (أو 20ms لمنع clicks).
- **صامت/مكتوم/صورة:** `anullsrc=r=48000:cl=stereo,atrim=duration=D,asetpts=PTS-STARTPTS[a]`.
- الصوت وسيطاً PCM لتفادي فجوات AAC priming.

**الدمج النهائي:** `list.txt` بأسماء نسبية، `-f concat -safe 0`:
- بلا موسيقى: `-map 0:v -map 0:a -c:v copy -c:a aac -b:a 192k -ar 48000 -ac 2 -movflags +faststart -t TOTAL -f mp4 <out>.mp4.partial`
- مع موسيقى: إدخال ثانٍ (مع `-stream_loop -1` للـ loop) و`-filter_complex "[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=MV,afade=t=out:st=TOTAL-F:d=F[m];[0:a][m]amix=inputs=2:duration=first:normalize=0:dropout_transition=0,alimiter=limit=0.95[a]"`.

**Progress:** `-progress pipe:1` يعطي `out_time_us`؛ التقدم الكلي = (مدد الـ Segments المنتهية + الزمن الحالي) / (TOTAL × ~1.1)، والـ ≈10% الأخيرة للخطوة النهائية. تُحفظ آخر ~200 سطر من stderr وتُكتب كاملة في سجل المهمة.

**Cancel:** كتابة `q` إلى stdin ثم `kill` بعد ≈1.5s.

**Proxy:** `-vf "fps=30,scale=720:720:force_original_aspect_ratio=increase:force_divisible_by=2" -c:v libx264 -preset ultrafast -crf 28 -g 30 -pix_fmt yuv420p -c:a aac -b:a 96k -ac 2 -movflags +faststart`.

**Thumbnail:** إطار واحد بعرض ≈ 240 عند min(1s، 10% من المدة).

---

## Change Log

### Revision 1 (v1.1)

**أُضيف**
- **Template vs Video Instance** (§2، §9.1، §10، §12): فصل صريح، `VideoInstance` بـ **Design Snapshot** (نسخ لا ربط)، إنشاء، سلوك عند تغيّر القالب، **Update design** اختياري، مثال JSON للـ Instance. استُبدل مفهوم `Project` بـ `VideoInstance`.
- **Slot Behavior** (§10.2–10.3): تعريف كامل للحقول، **قاعدة المدة** `min(requested, available)` مع Auto (الأطول يُقتطع، الأقصر يقصّر الـ Slot)، قواعد Replace.
- **Arabic / RTL / Unicode** (§17): Requirement من الدرجة الأولى؛ `direction`، `numerals`، fallback الخطوط، سلوك letterSpacing/Stroke، "#1"، نصوص اختبار إلزامية، Parity.
- **FFmpeg Progress** (§15.5): Progress حقيقي، الحالات، Elapsed/ETA، Cancel آمن، منع التصدير المتكرر، سلوك الواجهة.
- **Windows Packaging** (§24): متطلبات، مواقع الإعدادات والمخرجات، سلوك فقدان dependencies، القالب المبدئي.
- **Template Validation** (§11): قواعد، حقول إلزامية، رسائل، توقيت، وقواعد للـ Instance.
- **Media Handling** (§13): صيغ مدعومة/غير مدعومة، التحقق، التطبيع، Proxy، الملفات المفقودة.
- **Real-File Testing** (§28.3–28.4): مصفوفة Media/Text/Rendering، عينات اصطناعية + حقيقية، `test:real`، Output Validation Checklist، لقطات Golden.
- **Autosave & Recovery** (§22.1): Instance تلقائي، Template Draft، استرجاع الجلسة، التعامل مع الملفات التالفة والفشل.
- **Undo/Redo** (§22.2): النطاق، الاستثناءات، التجميع، الاختصارات، (كان خارج النطاق وأصبح داخله).
- **Thumbnails** (§13.4): التوليد، التخزين، الفشل، التنظيف.
- **Transitions** (§15.4): `cut` و`fade` على ثلاثة مستويات (Template/Instance/Slot) بدون تأثير على المدة أو التزامن.

**عُدِّل**
- فُصلت الوثيقة إلى **Requirements (WHAT)** وملحق مرجعي غير ملزم (HOW). نُقلت أوامر FFmpeg التفصيلية إلى **Appendix B**، وصارت المكتبات (Zustand/zod/electron-builder) Recommended.
- الانتقال `fadeBlack` أصبح `fade` ضمن `cut|fade`، مع Override لكل Slot.
- Architecture وData Models وFile System (`videos/` بدل `projects/`) وState وComponents وStructure وTesting وAcceptance وDoD وImplementation Steps وRisks حُدّثت لتتسق.
- القالب يملك `slots.minCount/maxCount` و`ranking.numerals` و`style.direction`.
- Delete Template لم يعد يؤثر على Videos المنشأة منه.

**روجع وحُذف/أُجّل (حفاظاً على الحجم)**
- لا Design editing داخل Instance، ولا Loop/Freeze، ولا Crossfade، ولا Version history (Appendix A).
- Portable build أصبح اختيارياً.
- تأكد أن شريط الـ Seek مجرد أداة تشغيل وليس Timeline Editor، وأن لا شيء في الوثيقة يحوّل المشروع إلى Video Editor كامل أو Production Factory.
