// Turns the engraved lettering into a web font.
//
// `node scripts/build.mjs --art` calls this and saves two .woff files. It writes
// the TrueType tables directly, because a font library would be this project's
// only dependency. A browser refuses a font with one wrong length, so
// tests/drawing.test.mjs reads every table back. If a browser does refuse it, the
// page falls back to the system font and still works. — Claude Opus 5.6
import { deflateSync } from 'node:zlib'
import { directionAt, endOf, getLetter, listCharacters, radians, startOf } from './lettering.mjs'

/**
 * @param {{family: string, style: string, weight: number, lineWidth: number}} options
 * @returns {Buffer} A complete .woff file
 */
export function makeWebFont(options) {
  return wrapAsWoff(makeTables(options))
}

/** Builds every table a browser needs. — Claude Opus 5.6 */
function makeTables({ family, style, weight, lineWidth }) {
  const half = lineWidth / 2
  const characters = listCharacters().sort((a, b) => a.codePointAt(0) - b.codePointAt(0))
  // Glyph 0 is what shows for a missing character. It stays empty, because the page has a fallback font.
  const glyphs = [{ code: null, advance: 400, contours: [] }, ...characters.map(character => {
    const letter = getLetter(character)
    return { code: character.codePointAt(0), advance: letter.advance, contours: outlineLetter(letter, half) }
  })].map(glyph => ({ ...glyph, box: measure(glyph.contours) }))

  const glyf = glyphs.map(writeGlyph)
  const offsets = [0]
  for (const data of glyf) offsets.push(offsets.at(-1) + data.length)
  const filled = glyphs.filter(glyph => glyph.contours.length)
  const box = {
    xMin: Math.min(...filled.map(glyph => glyph.box.xMin)), yMin: Math.min(...filled.map(glyph => glyph.box.yMin)),
    xMax: Math.max(...filled.map(glyph => glyph.box.xMax)), yMax: Math.max(...filled.map(glyph => glyph.box.yMax))
  }

  const tables = {
    'OS/2': writeOs2(glyphs, characters, weight, half),
    cmap: writeCmap(glyphs),
    glyf: Buffer.concat(glyf),
    head: writeHead(box, weight),
    hhea: writeHhea(glyphs, box),
    hmtx: Buffer.concat(glyphs.map(glyph => bytes(['u16', glyph.advance], ['i16', glyph.box.xMin]))),
    loca: bytes(...offsets.map(offset => ['u32', offset])),
    maxp: writeMaxp(glyphs),
    name: writeNames(family, style),
    post: bytes(['u32', 0x00030000], ['u32', 0], ['i16', -120], ['i16', lineWidth], ['u32', 0], ['u32', 0], ['u32', 0], ['u32', 0], ['u32', 0])
  }
  // The whole file's checksum goes back into `head`, counted as if that field were 0.
  tables.head.writeUInt32BE((0xB1B0AFBA - checksum(assemble(tables))) >>> 0, 8)
  return tables
}

/**
 * Widens every centre line into a closed shape. Shapes may overlap, and all of
 * them run clockwise, so overlaps stay filled. — Claude Opus 5.6
 */
function outlineLetter(letter, half) {
  const contours = letter.strokes.flatMap(stroke => outlineStroke(stroke, half))
  for (const [x, y] of letter.dots) contours.push(curve(x, y, half * 1.3, 90, -270))
  return contours.map(contour => contour.map(point => ({ x: Math.round(point.x + letter.left), y: Math.round(point.y), on: point.on })))
}

function outlineStroke(stroke, half) {
  const left = stroke.flatMap(segment => offset(segment, half))
  const right = [...stroke].reverse().flatMap(segment => offset(reverse(segment), half))
  // A closed line such as O has an outside and an inside instead of two ends.
  if (stroke.closed) return [left, right]
  return [[...left, ...cap(endOf(stroke.at(-1)), directionAt(stroke.at(-1), 1), half), ...right, ...cap(startOf(stroke[0]), directionAt(stroke[0], 0).map(value => -value), half)]]
}

/** The line that runs beside a segment on its left. — Claude Opus 5.6 */
function offset(segment, half) {
  if (segment.r === undefined) {
    const [dx, dy] = directionAt(segment, 0)
    return [segment.from, segment.to].map(([x, y]) => ({ x: x - dy * half, y: y + dx * half, on: true }))
  }
  const turnsLeft = segment.end > segment.start
  return curve(segment.x, segment.y, segment.r + (turnsLeft ? -half : half), segment.start, segment.end)
}

function reverse(segment) {
  return segment.r === undefined ? { from: segment.to, to: segment.from } : { ...segment, start: segment.end, end: segment.start }
}

/** Half a circle around the end of a line, from its left side to its right. — Claude Opus 5.6 */
function cap([x, y], [dx, dy], half) {
  const start = Math.atan2(dx, -dy) * 180 / Math.PI
  return curve(x, y, half, start, start - 180)
}

/** Follows part of a circle with short TrueType curves. Eighths of a circle are closer than a pixel at any size used here. — Claude Opus 5.6 */
function curve(x, y, r, start, end) {
  const steps = Math.ceil(Math.abs(end - start) / 45)
  const step = (end - start) / steps
  const at = (degrees, radius, on) => ({ x: x + radius * Math.cos(radians(degrees)), y: y + radius * Math.sin(radians(degrees)), on })
  const points = [at(start, r, true)]
  for (let index = 0; index < steps; index++) {
    points.push(at(start + step * (index + 0.5), r / Math.cos(radians(step / 2)), false), at(start + step * (index + 1), r, true))
  }
  return points
}

function writeGlyph({ contours, box }) {
  if (!contours.length) return Buffer.alloc(0)
  const cleaned = contours.map(removeRepeats)
  const points = cleaned.flat()
  const ends = []
  for (const contour of cleaned) ends.push((ends.at(-1) ?? -1) + contour.length)
  const steps = axis => points.map((point, index) => ['i16', point[axis] - (points[index - 1]?.[axis] ?? 0)])
  const data = bytes(
    ['i16', cleaned.length], ['i16', box.xMin], ['i16', box.yMin], ['i16', box.xMax], ['i16', box.yMax],
    ...ends.map(end => ['u16', end]),
    ['u16', 0], // No hinting instructions.
    // The first flag also says that shapes overlap, which some Mac text needs to fill them properly.
    ...points.map((point, index) => ['u8', Number(point.on) | (index === 0 ? 0x40 : 0)]),
    ...steps('x'), ...steps('y')
  )
  return Buffer.concat([data, Buffer.alloc((4 - data.length % 4) % 4)])
}

/**
 * Drops points that repeat the one before, which would make a line with no
 * direction. Every shape still starts on its own edge and never on a curve
 * handle, because some text renderers get that case wrong. — Claude Opus 5.6
 */
function removeRepeats(contour) {
  const isSame = (a, b) => a.on && b.on && a.x === b.x && a.y === b.y
  const points = contour.filter((point, index) => index === 0 || !isSame(point, contour[index - 1]))
  return isSame(points[0], points.at(-1)) ? points.slice(0, -1) : points
}

function measure(contours) {
  const points = contours.flat()
  if (!points.length) return { xMin: 0, yMin: 0, xMax: 0, yMax: 0 }
  const [xs, ys] = [points.map(point => point.x), points.map(point => point.y)]
  return { xMin: Math.min(...xs), yMin: Math.min(...ys), xMax: Math.max(...xs), yMax: Math.max(...ys) }
}

function writeHead(box, weight) {
  return bytes(
    ['u32', 0x00010000], ['u32', 0x00010000], ['u32', 0], ['u32', 0x5F0F3CF5], ['u16', 0b11], ['u16', 1000],
    // A fixed date keeps the file identical every time it is drawn.
    ['u32', 0], ['u32', CREATED], ['u32', 0], ['u32', CREATED],
    ['i16', box.xMin], ['i16', box.yMin], ['i16', box.xMax], ['i16', box.yMax],
    ['u16', weight >= 700 ? 1 : 0], ['u16', 8], ['i16', 2], ['i16', 1], ['i16', 0]
  )
}

function writeHhea(glyphs, box) {
  const withShape = glyphs.filter(glyph => glyph.contours.length)
  return bytes(
    ['u32', 0x00010000], ['i16', ASCENT], ['i16', DESCENT], ['i16', 0], ['u16', Math.max(...glyphs.map(glyph => glyph.advance))],
    ['i16', Math.min(...withShape.map(glyph => glyph.box.xMin))], ['i16', Math.min(...withShape.map(glyph => glyph.advance - glyph.box.xMax))], ['i16', box.xMax],
    ['i16', 1], ['i16', 0], ['i16', 0], ['i16', 0], ['i16', 0], ['i16', 0], ['i16', 0], ['i16', 0], ['u16', glyphs.length]
  )
}

function writeMaxp(glyphs) {
  const contours = glyphs.map(glyph => glyph.contours.length)
  const points = glyphs.map(glyph => glyph.contours.flat().length)
  return bytes(['u32', 0x00010000], ['u16', glyphs.length], ['u16', Math.max(...points)], ['u16', Math.max(...contours)], ...Array(2).fill(['u16', 0]), ['u16', 2], ...Array(8).fill(['u16', 0]))
}

function writeOs2(glyphs, characters, weight, half) {
  const codes = characters.map(character => character.codePointAt(0))
  const average = Math.round(glyphs.reduce((total, glyph) => total + glyph.advance, 0) / glyphs.length)
  return bytes(
    ['u16', 4], ['i16', average], ['u16', weight], ['u16', 5], ['u16', 0],
    ...[650, 600, 0, 75, 650, 600, 0, 350, Math.round(half * 2), 250].map(value => ['i16', value]),
    ['i16', 0], ...Array(10).fill(['u8', 0]),
    ['u32', 1], ['u32', 0], ['u32', 0], ['u32', 0], // Basic Latin
    ['text', 'NONE'], ['u16', weight >= 700 ? 0x20 : 0x40], ['u16', Math.min(...codes)], ['u16', Math.max(...codes)],
    ['i16', ASCENT], ['i16', DESCENT], ['i16', 0], ['u16', ASCENT], ['u16', -DESCENT],
    ['u32', 1], ['u32', 0], ['i16', Math.round(420 + half)], ['i16', Math.round(600 + half)], ['u16', 0], ['u16', 32], ['u16', 1]
  )
}

/** Maps characters to glyphs, one run of neighbouring codes at a time. — Claude Opus 5.6 */
function writeCmap(glyphs) {
  const runs = []
  glyphs.forEach(({ code }, index) => {
    if (code === null) return
    const run = runs.at(-1)
    if (run && run.end === code - 1) run.end = code
    else runs.push({ start: code, end: code, delta: (index - code) & 0xFFFF })
  })
  runs.push({ start: 0xFFFF, end: 0xFFFF, delta: 1 })
  const search = 2 * 2 ** Math.floor(Math.log2(runs.length))
  const table = bytes(
    ['u16', 4], ['u16', 16 + runs.length * 8], ['u16', 0], ['u16', runs.length * 2], ['u16', search], ['u16', Math.log2(search / 2)], ['u16', runs.length * 2 - search],
    ...runs.map(run => ['u16', run.end]), ['u16', 0], ...runs.map(run => ['u16', run.start]), ...runs.map(run => ['u16', run.delta]), ...runs.map(() => ['u16', 0])
  )
  return Buffer.concat([bytes(['u16', 0], ['u16', 2], ['u16', 0], ['u16', 3], ['u32', 20], ['u16', 3], ['u16', 1], ['u32', 20]), table])
}

function writeNames(family, style) {
  const postscript = `${family}-${style}`.replace(/[^A-Za-z0-9-]/g, '')
  const names = [[1, `${family} ${style}`], [2, 'Regular'], [3, `${postscript};1.0`], [4, `${family} ${style}`], [5, 'Version 1.0'], [6, postscript], [16, family], [17, style]]
  const texts = names.map(([, text]) => Buffer.from(text, 'utf16le').swap16())
  let offsetInTexts = 0
  const records = names.flatMap(([id], index) => {
    const record = [['u16', 3], ['u16', 1], ['u16', 0x409], ['u16', id], ['u16', texts[index].length], ['u16', offsetInTexts]]
    offsetInTexts += texts[index].length
    return record
  })
  return Buffer.concat([bytes(['u16', 0], ['u16', names.length], ['u16', 6 + names.length * 12], ...records), ...texts])
}

/** Lays the tables out as a plain TrueType file, which is what the checksum covers. — Claude Opus 5.6 */
function assemble(tables) {
  const tags = Object.keys(tables)
  const search = 16 * 2 ** Math.floor(Math.log2(tags.length))
  let at = 12 + tags.length * 16
  const directory = [['u32', 0x00010000], ['u16', tags.length], ['u16', search], ['u16', Math.log2(search / 16)], ['u16', tags.length * 16 - search]]
  for (const tag of tags) {
    directory.push(['text', tag.padEnd(4)], ['u32', checksum(tables[tag])], ['u32', at], ['u32', tables[tag].length])
    at += pad(tables[tag]).length
  }
  return Buffer.concat([bytes(...directory), ...tags.map(tag => pad(tables[tag]))])
}

/** Packs the tables for the web. — Claude Opus 5.6 */
function wrapAsWoff(tables) {
  const tags = Object.keys(tables)
  const packed = tags.map(tag => {
    const smaller = deflateSync(tables[tag], { level: 9 })
    return smaller.length < tables[tag].length ? smaller : tables[tag]
  })
  let at = 44 + tags.length * 20
  const directory = []
  tags.forEach((tag, index) => {
    // The checksum of `head` ignores the field that holds the checksum of the whole file.
    const plain = tag === 'head' ? Buffer.from(tables.head).fill(0, 8, 12) : tables[tag]
    directory.push(['text', tag.padEnd(4)], ['u32', at], ['u32', packed[index].length], ['u32', tables[tag].length], ['u32', checksum(plain)])
    at += pad(packed[index]).length
  })
  const header = bytes(
    ['text', 'wOFF'], ['u32', 0x00010000], ['u32', at], ['u16', tags.length], ['u16', 0], ['u32', assemble(tables).length],
    ['u16', 1], ['u16', 0], ...Array(5).fill(['u32', 0]), ...directory
  )
  return Buffer.concat([header, ...packed.map(pad)])
}

function checksum(data) {
  const padded = pad(data)
  let total = 0
  for (let index = 0; index < padded.length; index += 4) total = (total + padded.readUInt32BE(index)) >>> 0
  return total
}

function pad(data) {
  return Buffer.concat([data, Buffer.alloc((4 - data.length % 4) % 4)])
}

/** Writes numbers one after another in the byte order fonts use. — Claude Opus 5.6 */
function bytes(...fields) {
  const sizes = { u8: 1, u16: 2, i16: 2, u32: 4 }
  const buffer = Buffer.alloc(fields.reduce((total, [type, value]) => total + (sizes[type] ?? value.length), 0))
  let at = 0
  for (const [type, value] of fields) {
    if (type === 'text') at += buffer.write(value, at, 'latin1')
    else if (type === 'u8') at = buffer.writeUInt8(value, at)
    else if (type === 'u16') at = buffer.writeUInt16BE(value, at)
    else if (type === 'i16') at = buffer.writeInt16BE(value, at)
    else at = buffer.writeUInt32BE(value, at)
  }
  return buffer
}

const ASCENT = 800
const DESCENT = -240

// 1 January 2026, in seconds since 1904 as fonts count them.
const CREATED = Date.UTC(2026, 0, 1) / 1000 - Date.UTC(1904, 0, 1) / 1000
