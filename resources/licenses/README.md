# Third-party notices

Ranking Video Maker bundles the following components. Both are distributed with
their licences intact; nothing here is modified by the application.

## FFmpeg (ffmpeg.exe, ffprobe.exe)

- Source: <https://ffmpeg.org/> — static builds fetched by `npm run setup:ffmpeg`
  (see `scripts/ffmpeg.lock.json`).
- Licence: the bundled build is GPL-licensed (built with `--enable-gpl`); the
  exact licence text ships next to the binaries as `resources/bin/LICENSE.txt`
  when the download includes it. FFmpeg is only ever invoked as a **separate
  process** (`spawn`, `shell: false`); no FFmpeg code is linked into the app.
- Copyright © the FFmpeg developers.

## Fonts

| File | Family | Licence |
| --- | --- | --- |
| Inter_400Regular.ttf, Inter_700Bold.ttf, Inter_800ExtraBold.ttf | Inter | SIL Open Font Licence 1.1 |
| Cairo_400Regular.ttf, Cairo_700Bold.ttf | Cairo | SIL Open Font Licence 1.1 |
| Anton_400Regular.ttf | Anton | SIL Open Font Licence 1.1 |
| BebasNeue_400Regular.ttf | Bebas Neue | SIL Open Font Licence 1.1 |
| NotoColorEmoji.ttf | Noto Color Emoji | SIL Open Font Licence 1.1 |

The OFL requires the licence text to accompany the fonts — the full text for each
family is in `resources/fonts/LICENSES/`. The fonts are copied unmodified from the
upstream packages (`@expo-google-fonts/*`, `noto-color-emoji`).

## Application dependencies

React, zustand, zod, @napi-rs/canvas and Electron are consumed as npm packages and
keep their own licences inside `node_modules`; `electron-builder` inlines the
`LICENSE` files it finds into the installed application directory.
