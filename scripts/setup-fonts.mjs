#!/usr/bin/env node
/**
 * Copies the bundled OFL font files from the npm packages into resources/fonts
 * so both the Chromium renderer and the PNG rasterizer load byte-identical files.
 *
 * Run: npm run setup:fonts   (also triggered by `npm install` via postinstall)
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'resources', 'fonts')
fs.mkdirSync(out, { recursive: true })

const FACES = [
  ['@expo-google-fonts/inter', '400Regular/Inter_400Regular.ttf', 'Inter_400Regular.ttf'],
  ['@expo-google-fonts/inter', '700Bold/Inter_700Bold.ttf', 'Inter_700Bold.ttf'],
  ['@expo-google-fonts/inter', '800ExtraBold/Inter_800ExtraBold.ttf', 'Inter_800ExtraBold.ttf'],
  ['@expo-google-fonts/cairo', '400Regular/Cairo_400Regular.ttf', 'Cairo_400Regular.ttf'],
  ['@expo-google-fonts/cairo', '700Bold/Cairo_700Bold.ttf', 'Cairo_700Bold.ttf'],
  ['@expo-google-fonts/anton', '400Regular/Anton_400Regular.ttf', 'Anton_400Regular.ttf'],
  ['@expo-google-fonts/bebas-neue', '400Regular/BebasNeue_400Regular.ttf', 'BebasNeue_400Regular.ttf']
]

let copied = 0
for (const [pkg, rel, dest] of FACES) {
  const src = path.join(root, 'node_modules', pkg, rel)
  if (!fs.existsSync(src)) {
    console.warn(`[setup:fonts] missing ${src} — run npm install first`)
    continue
  }
  fs.copyFileSync(src, path.join(out, dest))
  copied++
}

// Noto Colour Emoji (OFL 1.1) — Chromium and Skia both render the CBDT bitmap font.
// The file is committed to resources/fonts; if it is missing we try to fetch it.
const emojiOut = path.join(out, 'NotoColorEmoji.ttf')
if (!fs.existsSync(emojiOut)) {
  const url = 'https://github.com/googlefonts/noto-emoji/raw/main/fonts/NotoColorEmoji.ttf'
  try {
    const res = await fetch(url, { redirect: 'follow' })
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
    fs.writeFileSync(emojiOut, Buffer.from(await res.arrayBuffer()))
    console.log('[setup:fonts] downloaded NotoColorEmoji.ttf')
  } catch (err) {
    console.warn(`[setup:fonts] could not fetch NotoColorEmoji.ttf (${err.message}) — emoji use the system font`)
  }
}

const LICENSE = `Bundled fonts (all SIL Open Font License 1.1)
=============================================

Inter      © The Inter Project Authors        https://github.com/rsms/inter
Anton      © The Anton Project Authors        https://github.com/googlefonts/AntonFont
Bebas Neue © The Bebas Neue Project Authors   https://github.com/dharmatype/Bebas-Neue
Cairo      © The Cairo Project Authors        https://github.com/googlefonts/cairo
Noto Color Emoji © Google Inc.                https://github.com/googlefonts/noto-emoji

Licensed under the SIL Open Font License, Version 1.1.
Full text: https://scripts.sil.org/OFL
`
fs.writeFileSync(path.join(out, 'LICENSES.txt'), LICENSE)
console.log(`[setup:fonts] ${copied}/${FACES.length} faces copied to resources/fonts`)
