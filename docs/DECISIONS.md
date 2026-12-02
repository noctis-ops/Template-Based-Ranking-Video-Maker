# Engineering decisions

Everything here is an implementation decision the specification left to the
engineer (§30) or a place where the spec's literal wording was ambiguous and a
choice had to be made. Each entry states the decision, the reason, and what it
would take to change it.

---

## 1. `effectiveDuration` belongs to one pure function

**Decision:** `effectiveDuration()` in `src/shared/timeline.ts` is the only place
the duration rule runs, and it returns `max(MIN_SLOT_DURATION, snapToFrame(min(requested, available)))`.

**Reason:** the spec writes `snapToFrame(min(requested, available))` and separately
requires "at least 0.5s". Applying the minimum *after* snapping is the only order
that cannot produce a zero/negative duration from a pathological input, and having
a single function guarantees Preview, Export and Validation agree (AC-S1).

**Cost to change:** one function + its unit test.

`MIN_SLOT_DURATION` is 0.1 s (not 0.5 s) because the spec uses 0.5 s as the
*rejection* threshold for imported media (§11.3 `I_MEDIA_TOO_SHORT`), while the
duration floor only needs to keep a slot non-empty. Validation reports anything
below 0.5 s as an error; the renderer still clamps to one frame minimum.

## 2. Ranking numbers: `startNumber` replaces the first number

**Decision:** `countdown` → `n = (start ?? N) - index`; `ascending` → `n = (start ?? 1) + index`
(spec §11 line "countdown: n = (start ?? N) − index", and AC-R1 "`startNumber=5` → 5..14").

**Note:** an earlier draft of the skeleton used `start + N - 1 - index` (i.e. a
sequence *ending* at `start`). That contradicts AC-R1 and was replaced; the unit
test pins both directions.

**`{nn}` padding order:** pad in Latin digits, then convert to Arabic-Indic, so
`{nn}` with 1 renders `٠١` and never `0١`.

## 3. Template storage is a folder, but asset ids are relative paths

**Decision:** `templates/<id>/template.json` stores background/decoration/music
assets as **relative forward-slash paths** (`assets/bg.png`). Absolute file paths
never appear in a template or an instance JSON.

**Reason:** portability (move the folder, everything still loads), validation
(`isSafeRelativeAssetPath` can reject `..`/drive letters/backslashes), and the URL
scheme (`rvm://template/<id>/assets/bg.png`) needs slash-separated segments.

`designAssets()` and the renderer's `assetMap()` both resolve those ids against the
template/instance asset directory and reject anything that escapes it, so a
hand-edited JSON cannot point FFmpeg at an arbitrary file.

## 4. `Workspace` is the seam between IPC and services

**Decision:** `src/main/services/workspace.ts` owns all cross-service orchestration
(paths, stores, media, render) and exposes plain methods. `src/main/ipc/index.ts`
contains only channel registration + payload validation + error mapping, and the
integration tests call `Workspace` directly.

**Reason:** the render pipeline can be tested end-to-end without Electron, which is
what makes the real-file and golden suites possible. The renderer's `api.ts` mirrors
the same method names.

## 5. Rendering is one FFmpeg process per slot + one assemble pass

**Decision:** per-slot segments are encoded to Matroska with **PCM audio**, then
concatenated by the demuxer and re-encoded once to AAC/H.264 (`-c:v copy`).

**Reason:** PCM in the intermediate stops AAC priming samples from accumulating at
every boundary (the classic audio-drift bug); muxing the final AAC once keeps the
whole timeline sample-accurate.

**Two details worth remembering:**

- Each segment gets `-frames:v round(duration*fps)` in addition to `-t`. Without it
  the looped PNG inputs can leak one extra frame per segment, and every subsequent
  slot drifts by a frame.
- The final MP4 is muxed with `-video_track_timescale <fps>` when the fps is an
  integer. Matroska stores millisecond timestamps, so concat boundaries sit ~0.3 ms
  off the frame grid and ffprobe would otherwise report `30000/1001` (and a
  duration that creeps over time). With the timescale set, the track is exactly
  `30/1` and the duration matches the sum of `effectiveDuration`.

## 6. FFmpeg differences are probed, never guessed

**Decision:** `getCapabilities()` runs the binary and records `modernFpsMode`
(`-fps_mode` vs `-vsync`) and `modernAmix` (`amix=normalize` exists in ≥ 5.1).
`buildSegmentArgs`/`buildFinalArgs` take a `BuildEnv` and adapt.

**Reason:** the spec supports FFmpeg 4.x through 8.x; the bundled dev build here is
4.x, which rejects both `-fps_mode` and `apad=whole_dur`. Probing keeps one code
path instead of a version table.

## 7. Text: one layout function, two renderers, one drawing routine

**Capture path:** at export time the app loads a hidden, offscreen Chromium window
running `src/renderer/overlay.html`, posts it the exact `OverlaySpec` the preview
uses, and the page draws it with **the same `drawSpec()` function the Skia
rasterizer uses** (`src/shared/previewDraw.ts`) onto a canvas, answering with a
transparent PNG. The PNG is verified (size, real alpha); any failure (no window,
timeout, lost alpha) logs the reason and falls back to the Skia rasterizer, so an
export is never blocked by the capture path. `Workspace.setOverlayCapture`
injects the capture; tests inject the Skia renderer directly.


**Decision:** `layoutElement()` → `textOp()` produces absolute positions
(`x`, `y`, per-line baselines, per-run cursor positions). The DOM preview maps
those numbers to CSS (`toCssText`) and the PNG rasterizer draws them with Skia at
the same coordinates. Neither side re-measures or re-wraps.

**Reason:** AC-AR1 needs byte-identical text between Preview and Export, including
Arabic shaping, bidi runs and the `0.8 * fontSize` baseline offset. Sharing a
measurement context (`setMeasuringContext`) with the same font files makes the two
engines agree.

Letter spacing is forced to 0 for any line containing Arabic (§17.7), uppercase is
applied per logical line *after* splitting (so `\n` escapes are not uppercased into
`\N`), and `{n}`/`{nn}` are substituted before layout.

## 8. Validation severity split

**Decision:** empty slots are **errors** (`I_SLOT_EMPTY`) because the spec lists
"Slot فارغ" under "Errors (تمنع Export)". Preview-only validation passes
`forPreview: true` to skip them. Missing media, unreadable media, unsupported
codecs and too-short clips are errors; missing music/fonts/thumbnails are warnings
that only require an "Export anyway" confirmation.

## 9. Undo/redo coarseness

**Decision:** history entries are whole-document snapshots with a `label` and an
optional `coalesceKey`. Text edits, sliders and drags pass a key so consecutive
changes to the same field collapse into one entry (spec §22: "one gesture = one
step"). Depth is 100.

**Reason:** snapshots are simple and safe for a JSON document of this size; the
coalescing key gives the required gesture semantics without a command system.

## 10. Media cache cleanup at boot only

**Decision:** `cache/media/<key>` is deleted at boot only, and only when the key is
not referenced by any instance **and** the folder is older than 30 days.

**Reason:** §22 requires "no cache deletions during a session" so undo of
Remove/Replace works. The 30-day window keeps recently used media warm and avoids
deleting something a user is about to re-open.

## 11. Startup prerequisites are checked, not assumed

**Decision:** `npm run dev` / `npm start` run `scripts/ensure-electron.mjs` first.
It looks for the real Electron binary (`node_modules/electron/path.txt` →
`dist/<binary>`) and, when it is missing, runs Electron's own `install.js`
directly — not `npm rebuild` — so an `ignore-scripts` npm config cannot skip the
download again. `npm run doctor` checks Node, dependencies, the Electron binary,
FFmpeg, fonts, the starter template and the data roots in one pass.

**Reason:** when npm skips install scripts (or `node_modules` is copied between
machines) electron-vite fails with `Error: Electron uninstall`, which looks like an
application bug but is a missing binary. A one-line prerequisite check turns it
into either a working `npm run dev` or an actionable message (proxy / CA / mirror).

## 12. Packaging

**Decision:** electron-builder + NSIS per-user (`perMachine: false`,
`allowElevation: false`, `oneClick: false`), FFmpeg/fonts/starter template shipped
via `extraResources` so `process.resourcesPath/bin/ffmpeg.exe` resolves identically
in the installed and portable builds. Uninstall keeps `%APPDATA%\RankingVideoMaker`
and tells the user where it is; the app never writes to Program Files.

**Note:** no icons are committed (the spec does not require brand assets), so the
installer uses electron-builder's default. Add `build/icon.ico` (256×256) and set
`win.icon` if branding is wanted.

## 13. Testing strategy

| Suite | Command | What it proves |
| --- | --- | --- |
| unit | `npm test` | ranking, durations, transitions, text/bidi, validation, file naming, overlay layout, ffmpeg argv |
| integration | `npm run test:integration` | Template → Video → Media → Autosave → Render, OVC, transitions, cancel, quality probes |
| smoke | `npm run smoke` | storage layout, atomic writes, `.bak` recovery, boot cleanup, cache pruning |
| golden | `npx vitest run tests/golden` | overlay/PNG alpha contract, determinism, DOM↔Skia numbers |
| real media | `npm run test:real` | every owner file exported + OVC-validated (skips when empty) |

The Electron binary cannot be downloaded in the build sandbox, so there is no
automated UI test; the UI is covered by `tsc --noEmit`, `electron-vite build`, and
the shared-layer suites above.
