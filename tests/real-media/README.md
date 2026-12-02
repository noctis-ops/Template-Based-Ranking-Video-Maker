# Real-media drop point (owner supplied)

Files in this folder are **never committed** (see `.gitignore`). They are the
"R" part of the §28.3 matrix: real-world media that lavfi cannot fake.

Drop the files below in, then run:

```bash
npm run test:real
```

The harness exports every file it finds (single slot, then one mixed timeline),
validates each output against the **OVC** (§28.4) and prints a PASS/FAIL line
per file. Nothing is written outside `tests/out/real-media/`.

| Suggested name | What it must be | Why |
| --- | --- | --- |
| `V06-4k-hevc.mp4` | 3840×2160 HEVC | decode cost, downscale quality |
| `V08-vfr-phone.mp4` | variable frame rate phone clip | `-vsync cfr` timing, audio drift |
| `V12a-hevc-mov.mov` | HEVC/ProRes in MOV | container/codec breadth |
| `V13-rotation.mp4` | phone clip with rotation metadata | orientation/SAR handling |
| `V16-hdr10.mp4` | 10-bit HDR (HLG/PQ) | tone-mapping warning path |
| `V17-exif-rotated.jpg` | JPEG with EXIF rotation | image decode + orientation |
| `R-arabic-name-أفضل.mp4` | any clip, Arabic file name | Unicode paths end-to-end |
| `R-long-5min.mp4` | ≥ 5 min clip | long-job progress, ETA, cancel |
| `R-audio-441-mono.wav` | 44.1 kHz mono audio-only | music relink path |

Notes:

- Arabic/spaced/symbol-heavy file names are the interesting case — the harness
  keeps the original name, so a failure here is a real path bug.
- A file shorter than 0.5 s must be **rejected** (`E_MEDIA_TOO_SHORT`); corrupt
  and zero-byte files must be rejected with `E_MEDIA_UNREADABLE`.
- If the folder is empty the suite is skipped and exits 0.
