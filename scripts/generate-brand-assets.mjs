/**
 * Brand assets from the Seek mark (a magnifying glass with Athena's A in the lens: searching the knowledge base).
 *
 *   node scripts/generate-brand-assets.mjs ["App name"]
 *
 * Writes the favicon (public/icon.svg), the app icons (public/apple-icon.png, public/icon-192.png,
 * public/icon-512.png, public/brand/maskable-512.png), the mark and lockups for documents and slides
 * (public/brand/*.svg, *.png) and the link preview (public/brand/og-image.png).
 *
 * The mark's shapes are also drawn by src/components/template/Logo.tsx — keep the two in step.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const name = process.argv[2] ?? 'Athena'
const tagline = 'Client knowledge, reusable assets and BRDs in one place'

// ── The mark (viewBox 0 0 64 64; the lens is a ring of two circles, so the body uses evenodd) ──
const circle = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
const BODY = `${circle(27, 27, 19)}${circle(27, 27, 13)}M38.17 43.83L53.17 58.83L58.83 53.17L43.83 38.17Z`
const ACCENT = 'M27 17L35.5 36H31L27 27L23 36H18.5Z'

// KINETIQ brand colours: navy ink, purple accent (lighter on dark backgrounds)
const INK = '#02031C'
const PURPLE = '#8454FC'
const PURPLE_LIGHT = '#9B7BFF'
const PURPLE_DEEP = '#5B2EE0'
const FONT = "'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"

/** The mark's two layers at a position and size (a 64-unit box) */
const mark = ({ body, accent, x = 0, y = 0, size = 64 }) =>
    `<g transform="translate(${x} ${y}) scale(${size / 64})"><path d="${BODY}" fill="${body}" fill-rule="evenodd"/><path d="${ACCENT}" fill="${accent}"/></g>`

const svg = (width, height, body, defs = '') =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>\n`

const tileGradient = (id) =>
    `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${PURPLE}"/><stop offset="1" stop-color="${PURPLE_DEEP}"/></linearGradient>`

/** The app icon: the white glass on a purple tile, a navy A. `radius` 0 for platforms that round it themselves */
const appIcon = (size, { radius = size * 0.225, inset = 0.16 } = {}) => {
    const markSize = size * (1 - inset * 2)
    return svg(
        size,
        size,
        `<rect width="${size}" height="${size}" rx="${radius}" fill="url(#tile)"/>` +
            mark({ body: '#FFFFFF', accent: INK, x: (size - markSize) / 2, y: (size - markSize) / 2, size: markSize }),
        tileGradient('tile'),
    )
}

/** The mark beside the name, for documents and slides */
const lockup = ({ ink, accent }) => {
    const height = 96
    const width = 96 + 24 + Math.round(name.length * 27)
    return svg(
        width,
        height,
        mark({ body: ink, accent, x: 0, y: 8, size: 80 }) +
            `<text x="100" y="62" font-family="${FONT}" font-size="44" font-weight="800" letter-spacing="-1" fill="${ink}">${name}</text>`,
    )
}

/** The link preview (Teams, Slack, email): the app icon, the name and what it is, on navy with a purple glow */
const ogImage = () =>
    svg(
        1200,
        630,
        `<rect width="1200" height="630" fill="${INK}"/>` +
            `<circle cx="1040" cy="90" r="420" fill="url(#glow)"/>` +
            `<rect x="96" y="150" width="168" height="168" rx="38" fill="url(#tile)"/>` +
            mark({ body: '#FFFFFF', accent: INK, x: 120, y: 174, size: 120 }) +
            `<text x="96" y="430" font-family="${FONT}" font-size="84" font-weight="800" letter-spacing="-2" fill="#FFFFFF">${name}</text>` +
            `<text x="96" y="492" font-family="${FONT}" font-size="34" fill="#C9C3F5">${tagline}</text>`,
        tileGradient('tile') +
            `<radialGradient id="glow"><stop offset="0" stop-color="${PURPLE}" stop-opacity="0.55"/><stop offset="1" stop-color="${PURPLE}" stop-opacity="0"/></radialGradient>`,
    )

async function write(path, content) {
    const file = join(root, path)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, content)
    console.log('wrote', path)
}

async function png(path, svgText, width, height = width) {
    await write(path, await sharp(Buffer.from(svgText), { density: 300 }).resize(width, height).png().toBuffer())
}

// Favicon and app icons
await write('public/icon.svg', appIcon(64))
await png('public/apple-icon.png', appIcon(180, { radius: 0 }), 180)
await png('public/icon-192.png', appIcon(192), 192)
await png('public/icon-512.png', appIcon(512), 512)
// Maskable: full-bleed, the mark inside the 80% safe zone
await png('public/brand/maskable-512.png', appIcon(512, { radius: 0, inset: 0.24 }), 512)

// The mark and lockups
const markOnly = (body, accent) => svg(64, 64, mark({ body, accent }))
await write('public/brand/mark.svg', markOnly(INK, PURPLE))
await write('public/brand/mark-white.svg', markOnly('#FFFFFF', PURPLE_LIGHT))
await write('public/brand/mark-mono.svg', markOnly(INK, INK))
await png('public/brand/mark-1024.png', markOnly(INK, PURPLE), 1024)
await write('public/brand/app-icon.svg', appIcon(512))
const light = lockup({ ink: INK, accent: PURPLE })
const dark = lockup({ ink: '#FFFFFF', accent: PURPLE_LIGHT })
await write('public/brand/lockup.svg', light)
await write('public/brand/lockup-white.svg', dark)
await png('public/brand/lockup.png', light, 1200, Math.round((1200 / (96 + 24 + name.length * 27)) * 96))

// Link preview
await png('public/brand/og-image.png', ogImage(), 1200, 630)
