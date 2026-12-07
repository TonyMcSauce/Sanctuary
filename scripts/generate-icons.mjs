// Generates the PWA icon set from one flat SVG mark. Run: npm run icons
import sharp from 'sharp'
import { writeFileSync } from 'node:fs'

const BG = '#141413'
const glyph = (scale = 1) => `
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <path d="M168 380 V246 a88 88 0 0 1 176 0 V380" fill="none" stroke="#efeeea" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="256" cy="316" r="20" fill="#e0895e"/>
  </g>`

const svg = (rx, scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${rx}" fill="${BG}"/>${glyph(scale)}</svg>`

const rounded = svg(112, 1)
const bleed = svg(0, 0.72) // maskable: glyph stays inside the safe zone

writeFileSync('public/favicon.svg', rounded)
await sharp(Buffer.from(rounded)).resize(192).png().toFile('public/icon-192.png')
await sharp(Buffer.from(rounded)).resize(512).png().toFile('public/icon-512.png')
await sharp(Buffer.from(bleed)).resize(512).png().toFile('public/icon-maskable-512.png')
// iOS applies its own rounding, so give it a full-bleed square.
await sharp(Buffer.from(svg(0, 0.86))).resize(180).png().toFile('public/apple-touch-icon.png')
console.log('Icons generated')
