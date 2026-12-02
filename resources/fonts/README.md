# Bundled fonts

All fonts here are licensed under the **SIL Open Font License 1.1**.

| File | Family | Source |
|---|---|---|
| `Inter_400Regular.ttf`, `Inter_700Bold.ttf`, `Inter_800ExtraBold.ttf` | Inter | rsms/inter |
| `Cairo_400Regular.ttf`, `Cairo_700Bold.ttf` | Cairo (Arabic) | googlefonts/cairo |
| `Anton_400Regular.ttf` | Anton | googlefonts/AntonFont |
| `BebasNeue_400Regular.ttf` | Bebas Neue | dharmatype/Bebas-Neue |
| `NotoColorEmoji.ttf` | Noto Color Emoji | googlefonts/noto-emoji |

`npm run setup:fonts` copies the Latin/Arabic faces out of the npm font packages and
fetches `NotoColorEmoji.ttf` when it is missing. Both the renderer (Chromium) and the
PNG rasterizer (Skia) load **these exact files**, which is what keeps the Preview and
the exported video identical.

Each face is registered under a name that embeds its weight (`Inter 800`), so a text
style asking for `Inter` + weight `800` resolves to the same physical file in both
engines — no synthetic bolding on one side only.

Licenses: see `LICENSES.txt`.
