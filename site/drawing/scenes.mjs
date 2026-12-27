// Draws the images on the page: the panel texture, the social card, the icon and
// the lettering fonts.
//
// Run `node scripts/build.mjs --art` after changing anything in this folder. The
// results are saved in site/art, because compressed files can differ slightly
// between computers and a normal build has to give the same result everywhere.
// Nothing here uses the catalogue, so new skills never need new art.
// — Claude Opus 5.6
import { makeWebFont } from './font.mjs'
import { LINE_WIDTHS } from './lettering.mjs'
import { Picture, bend, circle, grow, makeIndexedPng, ribbon, roundedBox, smooth, toLight } from './paint.mjs'

/** Every drawn file, by name. — Claude Opus 5.6 */
export function drawArt() {
  return {
    'panel.png': drawPanelTexture(),
    'card.png': drawCard(),
    'icon.png': drawIcon(),
    'headline.woff': makeWebFont({ family: 'Master Panel', style: 'Headline', weight: 400, lineWidth: LINE_WIDTHS.headline }),
    'label.woff': makeWebFont({ family: 'Master Panel', style: 'Label', weight: 600, lineWidth: LINE_WIDTHS.label })
  }
}

/** Draws every letter at both widths, to look over after changing one. — Claude Opus 5.6 */
export function drawProof() {
  const picture = new Picture(1500, 900)
  picture.paint([0, 0, 1500, 900], COLOURS.steel, () => 1)
  const lines = [
    ['headline', 74, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],
    ['headline', 74, 'abcdefghijklmnopqrstuvwxyz'],
    ['headline', 74, '0123456789 .,:;!?-–—/()+=\'"‘’“”·→✓'],
    ['headline', 74, 'One skill that points to all my others'],
    ['label', 46, 'Set Up   How It Works   What Changes   Things to Ask Your Agent'],
    ['label', 28, 'response-preferences   agentic-air-frying   recover-missed-speech   whats-next'],
    ['label', 17, 'listen-for-future-setup   model-user-requirements   printability-audit   agent-summary-hook-claude-code   ABCDEFGHIJKLM'],
    ['label', 13, 'listen-for-future-setup   model-user-requirements   printability-audit   agent-summary-hook-claude-code   0123456789']
  ]
  let y = 90
  for (const [weight, size, text] of lines) {
    picture.letter(text, 40, y, { size, lineWidth: LINE_WIDTHS[weight], spacing: weight === 'label' ? 25 : 0, colour: COLOURS.paint })
    y += Math.max(54, size * 1.55)
  }
  return picture.toPng()
}

/** The page uses the same colours. tests/site.test.mjs checks that styles.css agrees. — Claude Opus 5.6 */
export const COLOURS = {
  steel: '#284841',
  deep: '#162a25',
  paint: '#f4ecd8',
  dim: '#b9c8bd',
  lamp: '#ffc861',
  cord: '#ee7656'
}

/**
 * Paints the picture people see when the page is shared: the name, the panel and
 * one request plugged into the skill that fits. — Claude Opus 5.6
 */
function drawCard() {
  const picture = new Picture(1200, 630)
  paintPanel(picture, 13)

  const [columns, rows, stepX, stepY, firstX, firstY] = [11, 3, 98, 92, 112, 366]
  const target = { column: 7, row: 1 }
  // Lamps burn at different strengths, the way several skills can fit a request.
  const glows = { '7,1': 1, '4,0': 0.42, '9,2': 0.5, '2,2': 0.28, '10,0': 0.2, '5,2': 0.16 }
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const [x, y] = [firstX + column * stepX, firstY + row * stepY]
      paintJack(picture, x, y, 23, glows[`${column},${row}`] ?? 0)
      const label = roundedBox(x - 25, y + 34, 50, 9, 4.5)
      picture.fill(label, COLOURS.deep, { opacity: 0.55 })
      picture.fill(roundedBox(x - 21, y + 37, 20 + ((column * 7 + row * 5) % 4) * 7, 3, 1.5), COLOURS.paint, { opacity: 0.5 })
    }
  }

  const end = [firstX + target.column * stepX, firstY + target.row * stepY]
  const first = bend([-30, 330], [150, 250], [150, 610], [430, 566])
  const second = bend(first.at(-1), [640, 534], [end[0] - 60, end[1] + 190], [end[0], end[1] + 4])
  paintCord(picture, [...first, ...second.slice(1)], 17)
  paintPlug(picture, end[0], end[1], 15)

  engrave(picture, 'Master Agent Skill', 74, 172, 122, 'headline')
  engrave(picture, 'One skill that points to all my others', 80, 254, 46, 'label', COLOURS.dim)
  return picture.toPng()
}

/** Paints a single plugged-in jack, simple enough to read at a small size. — Claude Opus 5.6 */
function drawIcon() {
  const picture = new Picture(180, 180)
  paintPanel(picture, 12)
  paintJack(picture, 80, 76, 58, 0.16)
  // The cord leaves to the side. Straight down, the whole thing looked like a lollipop.
  paintCord(picture, bend([80, 80], [84, 150], [120, 142], [200, 152]), 20)
  paintPlug(picture, 80, 76, 25)
  return picture.toPng()
}

/** Paints hammered enamel: small round dents in green paint, lit from the top left. — Claude Opus 5.6 */
function paintPanel(picture, dent) {
  const { width, height } = picture
  const texture = makeDents(512, dent)
  const [steel, deep] = [toLight(COLOURS.steel), toLight(COLOURS.deep)]
  picture.paint([0, 0, width, height], (x, y) => {
    const away = smooth(Math.hypot((x - width * 0.3) / width, (y - height * 0.22) / height) * 0.95)
    const shade = 1.2 - away * 0.55 + texture(x, y) * 0.24
    return steel.map((value, channel) => (value * (1 - away * 0.5) + deep[channel] * away * 0.5) * shade)
  }, () => 1)
}

function paintJack(picture, x, y, r, glow) {
  picture.fill(circle(x + r * 0.05, y + r * 0.2, r * 1.04), '#000000', { opacity: 0.5, soft: r * 0.6 })
  const nickel = toLight('#d9d8c9')
  // Turned metal catches the light in two opposite places.
  picture.fill(circle(x, y, r), (px, py) => {
    const angle = Math.atan2(py - y, px - x)
    const shine = 0.34 + 0.5 * Math.max(0, Math.cos(2 * (angle + 0.95))) ** 1.5 + 0.18 * Math.max(0, -Math.sin(angle))
    return nickel.map(value => value * shine)
  })
  picture.fill(circle(x, y, r * 0.8), '#5f665e')
  picture.fill(circle(x, y, r * 0.74), (px, py) => nickel.map(value => value * (0.24 + 0.4 * smooth((py - y) / r + 0.5))))
  picture.fill(circle(x, y, r * 0.52), '#060b0a')
  if (!glow) return
  const reach = r * 4.2
  picture.fill(circle(x, y, r * 0.5), '#ffdf9a', { opacity: 0.9 * glow })
  picture.shine([x - reach, y - reach, x + reach, y + reach], COLOURS.lamp, (px, py) => {
    const away = Math.hypot(px - x, py - y) / r
    return glow * (0.75 * Math.exp(-away * away * 1.6) + 0.2 * Math.exp(-away * 1.15)) * smooth((4.2 - away) / 1.6)
  })
}

/** Paints a cloth-covered cord with a shadow on the panel. — Claude Opus 5.6 */
function paintCord(picture, points, width) {
  picture.fill(ribbon(points.map(([x, y]) => [x + width * 0.35, y + width * 0.75]), width * 0.9), '#000000', { opacity: 0.55, soft: width * 1.3 })
  const body = ribbon(points, width)
  const coral = toLight(COLOURS.cord)
  picture.fill(body, (x, y) => {
    const { along, side } = body.nearest(x, y)
    const across = Math.max(-1, Math.min(1, side / (width / 2)))
    const round = Math.sqrt(1 - across * across)
    // Two crossing spirals look like woven thread.
    const thread = 17 / width
    const weave = Math.sin((along + side * 1.5) * thread) * Math.sin((along - side * 1.5) * thread)
    return coral.map(value => value * (0.3 + 0.78 * round) * (1 + 0.24 * weave) + 0.1 * Math.max(0, 1 - Math.abs(across - 0.35) * 3.2))
  })
}

function paintPlug(picture, x, y, r) {
  picture.fill(circle(x, y + r * 0.22, r * 1.05), '#000000', { opacity: 0.55, soft: r * 0.7 })
  const coral = toLight(COLOURS.cord)
  picture.fill(circle(x, y, r), (px, py) => coral.map(value => value * (0.74 + 0.4 * smooth(0.5 - (py - y) / (2 * r)))))
  picture.fill(circle(x, y, r * 0.66), (px, py) => coral.map(value => value * (0.7 + 0.5 * smooth(0.5 + (py - y) / (2 * r)))))
  picture.shine(grow([x, y, x, y], r), '#ffffff', (px, py) => 0.32 * Math.exp(-(((px - x + r * 0.3) / (r * 0.3)) ** 2) - ((py - y + r * 0.42) / (r * 0.18)) ** 2))
}

/** Cuts lettering into the panel: a dark upper edge, a light lower edge, then the paint. — Claude Opus 5.6 */
function engrave(picture, text, x, y, size, weight, colour = COLOURS.paint) {
  const options = { size, lineWidth: LINE_WIDTHS[weight], spacing: 12 }
  picture.letter(text, x, y + size * 0.03, { ...options, colour: '#000000', opacity: 0.5, soft: size * 0.09 })
  picture.letter(text, x, y - size * 0.012, { ...options, colour: '#000000', opacity: 0.45 })
  picture.letter(text, x, y + size * 0.012, { ...options, colour: '#8fb3a6', opacity: 0.35 })
  picture.letter(text, x, y, { ...options, colour })
}

/**
 * Saves the same dents as a small repeating tile. It holds only light and shade,
 * so the page can change the panel's colour in styles.css. — Claude Opus 5.6
 */
function drawPanelTexture() {
  const size = 384
  const texture = makeDents(size, 24)
  const indexes = Array.from({ length: size * size }, (_, position) => {
    const value = texture(position % size + 0.5, Math.floor(position / size) + 0.5)
    return Math.max(0, Math.min(15, Math.round(7.5 + value * 7.5)))
  })
  const palette = Array.from({ length: 16 }, (_, index) => {
    const value = (index - 7.5) / 7.5
    return value < 0 ? [4, 14, 12, Math.round(-value * 78)] : [214, 240, 226, Math.round(value * 34)]
  })
  return makeIndexedPng(size, indexes, palette)
}

/**
 * Makes a field of round dents that repeats without a seam. The result runs from
 * about -1 in shade to 1 in light. — Claude Opus 5.6
 */
function makeDents(size, spacing) {
  const cells = Math.round(size / spacing)
  const cell = size / cells
  const random = makeRandom(41)
  const dents = Array.from({ length: cells * cells }, (_, index) => ({
    x: (index % cells + 0.5 + (random() - 0.5) * 0.95) * cell,
    y: (Math.floor(index / cells) + 0.5 + (random() - 0.5) * 0.95) * cell,
    r: cell * (0.72 + random() * 0.55)
  }))
  const depth = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [column, row] = [Math.floor(x / cell), Math.floor(y / cell)]
      // The deepest bowl wins at each point. Blending the winners a little rounds the ridges, like thick paint.
      let total = 0
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const dent = dents[((row + dy + cells) % cells) * cells + (column + dx + cells) % cells]
          const wrap = distance => distance - Math.round(distance / size) * size
          const squared = (wrap(x - dent.x) ** 2 + wrap(y - dent.y) ** 2) / (dent.r * dent.r)
          total += Math.exp(-squared * RIDGE)
        }
      }
      depth[y * size + x] = Math.log(total) / RIDGE
    }
  }
  const at = (x, y) => depth[((y % size + size) % size) * size + (x % size + size) % size]
  const light = new Float32Array(size * size)
  let largest = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const value = (at(x + 1, y) - at(x - 1, y)) * 0.62 + (at(x, y + 1) - at(x, y - 1)) * 0.78
      light[y * size + x] = value
      largest = Math.max(largest, Math.abs(value))
    }
  }
  return (x, y) => light[(Math.floor(y) % size) * size + Math.floor(x) % size] / largest
}

const RIDGE = 7 // Higher makes the ridges between dents sharper.

/** Gives the same numbers every time, so the art doesn't change between runs. — Claude Opus 5.6 */
function makeRandom(seed) {
  let state = seed
  return () => {
    state = (state + 0x6D2B79F5) | 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}
