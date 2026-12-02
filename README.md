# Ranking Video Maker (RVM)

A local Windows desktop app that turns **templates** into **ranking-style videos**:
you design one layout, reuse it for as many "Top 10" lists as you like, drop in
clips, and export a real MP4 with FFmpeg. Everything runs offline, on your machine.

Template → Video Instance → Preview → FFmpeg → MP4

- **Templates** hold the *design only*: canvas, background, video box, four text
  elements, decorations, ranking style, transitions, audio and render settings.
- **Videos** are instances of a template. They copy the design once (a snapshot),
  then hold content: clips, titles, ranking overrides, transitions, music.
  Editing the template later never changes existing videos.
- **Preview is the export.** Text is laid out once and rendered by Chromium for the
  preview and by Skia for the PNG overlay, using identical numbers.
- **Arabic is first class**: shaping, bidi, Arabic-Indic numerals, RTL alignment,
  bundled Cairo/Noto fonts, emoji, Arabic file names.

---

## Requirements

- Windows 10/11 x64 (the app is Windows-first; the code is portable but the
  installer and FFmpeg binaries are Windows).
- Node.js 20+ and npm 10+ **only for building from source**. The installed app
  needs nothing else: no FFmpeg, no codecs, no fonts, no internet.

## Quick start (from source)

```bash
npm install            # also copies the bundled fonts (postinstall)
npm run setup:ffmpeg   # fetches ffmpeg + ffprobe into resources/bin
npm run dev            # launches the app with hot reload
```

Other useful scripts:

| Command | What it does |
| --- | --- |
| `npm run typecheck` | `tsc --noEmit` over the whole project |
| `npm run build` | typecheck + `electron-vite build` into `out/` |
| `npm start` | runs the built app |
| `npm test` | unit tests (fast, no FFmpeg needed) |
| `npm run test:integration` | end-to-end render tests through the real pipeline |
| `npm run smoke` | storage/autosave/recovery checks |
| `npm run test:real` | exports every file you drop into `tests/real-media/` |
| `npm run gen:samples` | generates the synthetic media matrix in `samples/media/` |
| `npm run dist` | Windows installer (`release/`) — needs a Windows host |

## Using the app

### 1. Templates

Home lists your templates. **New template** asks for a name, size and frame rate
(1080×1920 or 720×1280 presets). The editor shows the stage with draggable guides
for the video box and the four text elements:

| Element | Content |
| --- | --- |
| Main Title | the list title, e.g. `أفضل 10 ألعاب` |
| Rank Number | generated from the ranking settings (`#10` … `#1`) |
| Item Title | the entry name |
| Item Subtitle | optional second line |

Switch the sample content between **English / Arabic / Mixed** while designing.
A draft is saved automatically; **Save** writes `template.json` and a thumbnail.

### 2. Videos

**Use** a template to create a video. Drag clips from Explorer (or **Add videos**)
into the slot list; each clip fills one slot, in order. Per slot you can set the
title, subtitle, rank-label override, trim start, duration, fit, crop and audio.

- **Duration rule:** `effectiveDuration = snapToFrame(min(requested, available))`.
  Ask for 20 s of a 5 s clip and you get 5 s — the slot shows a *shortened* badge.
  Images keep the requested duration.
- **Ranking:** countdown (N→1) or ascending (1→N), optional start number, optional
  per-slot label, Latin or Arabic-Indic numerals. Numbers are derived from slot
  order, never stored.
- **Transitions:** `cut` or `fade through black`, per boundary (slot → video →
  template default). A fade never overlaps clips, so the total duration is stable.
- **Autosave** after every change, with `.bak` recovery if the file is ever damaged.
- **Undo/redo** with Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y and the toolbar buttons.

### 3. Export

Press **Export** (or Ctrl+E). The dialog validates first: errors block, warnings
need an explicit "Export anyway". Progress comes from FFmpeg itself — stage,
percentage, elapsed time, ETA — and **Cancel** stops within a few seconds and
removes every temporary file. The MP4 is written as `<name>.mp4.partial` and
renamed only when complete (so a failed export can never leave a broken `.mp4`),
with `moov` at the front (`+faststart`) so it plays everywhere.

Output goes to `%USERPROFILE%\Videos\RankingVideoMaker\` by default (changeable).

## Where your data lives

```
%APPDATA%\RankingVideoMaker\
  settings.json
  templates\<id>\template.json, template.json.bak, draft.json, thumb.png, assets\
  videos\<id>\instance.json, instance.json.bak, assets\, thumb.png
  cache\media\<assetKey>\info.json, thumb.jpg, proxy.mp4
  temp\render-<jobId>\...
  logs\app.log, render-<jobId>.log
```

Your original clips are **never copied, modified or deleted** — only read. Deleting
a template or video uses the Recycle Bin. The uninstaller leaves this folder in
place; delete it manually to remove all data.

Engineering decisions (duration maths, ranking numbers, FFmpeg flags, overlay
pipeline): see [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Fonts and licences

Inter, Cairo, Anton, Bebas Neue and Noto Color Emoji are bundled (SIL OFL).
FFmpeg ships as separate executables (`ffmpeg.exe`, `ffprobe.exe`) and is only ever
spawned as a child process. Full notices: [`resources/licenses/README.md`](resources/licenses/README.md).

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Red banner "FFmpeg not found" | `npm run setup:ffmpeg`, or point the app at an existing `ffmpeg.exe` via **Locate FFmpeg** |
| "Preparing preview…" stays on a clip | the proxy is still encoding; export is unaffected |
| Arabic text looks wrong | the element must use Cairo (or a font with Arabic glyphs); letter spacing is ignored for Arabic on purpose |
| Export fails with a log | the dialog shows the error code and **Show log** opens the render log |

## Development notes

- `src/shared` — schema, defaults, resolve, timeline, ranking, validation, text/bidi,
  overlay spec, fonts. No Electron imports; used by renderer, main and tests.
- `src/main` — paths, stores, media service, rasterizer, FFmpeg runner, render
  service, IPC. `Workspace` orchestrates and is directly testable.
- `src/renderer` — React UI: Home, Template Editor, Video Editor, Preview engine,
  stage + overlay renderer.
- `src/preload` — the typed `window.api` bridge.
