// Generates the PWA icon set from one SVG mark. Run: npm run icons
import sharp from 'sharp'
import { writeFileSync } from 'node:fs'

const glyph = (scale = 1) => `
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <path d="M168 380 V246 a88 88 0 0 1 176 0 V380" fill="none" stroke="url(#arch)" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="256" cy="312" r="16" fill="url(#dot)"/>
    <circle cx="256" cy="312" r="34" fill="#a99cff" opacity=".16"/>
  </g>`

const defs = `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#232842"/><stop offset="1" stop-color="#0b0c10"/>
    </linearGradient>
    <radialGradient id="glow" cx=".5" cy=".62" r=".6">
      <stop offset="0" stop-color="#7a6af2" stop-opacity=".45"/><stop offset="1" stop-color="#7a6af2" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="arch" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#a99cff"/>
    </linearGradient>
    <radialGradient id="dot"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#c9c0ff"/></radialGradient>
  </defs>`

const svg = (rx, scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}
  <rect width="512" height="512" rx="${rx}" fill="url(#bg)"/>
  <rect width="512" height="512" rx="${rx}" fill="url(#glow)"/>${glyph(scale)}</svg>`

const rounded = svg(112, 1)
const bleed = svg(0, 0.72) // maskable: glyph stays inside the safe zone

writeFileSync('public/favicon.svg', rounded)
await sharp(Buffer.from(rounded)).resize(192).png().toFile('public/icon-192.png')
await sharp(Buffer.from(rounded)).resize(512).png().toFile('public/icon-512.png')
await sharp(Buffer.from(bleed)).resize(512).png().toFile('public/icon-maskable-512.png')
// iOS applies its own rounding, so give it a full-bleed square.
await sharp(Buffer.from(svg(0, 0.86))).resize(180).png().toFile('public/apple-touch-icon.png')
console.log('Icons generated')
