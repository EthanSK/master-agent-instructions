// Reads the drawn fonts and images back the way a browser would.
//
// One wrong length makes a browser drop a whole font without saying why, so this
// checks every table, then compares the shapes with the centre lines they came
// from. Run with `node --test tests/drawing.test.mjs`. — Claude Opus 5.6
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { inflateSync } from 'node:zlib'
import { LINE_WIDTHS, endOf, getLetter, listCharacters, pointOn, startOf } from '../site/drawing/lettering.mjs'
import { drawArt } from '../site/drawing/scenes.mjs'

const readArt = name => readFileSync(new URL(`../site/art/${name}`, import.meta.url))
const FONTS = { headline: readArt('headline.woff'), label: readArt('label.woff') }

test('both fonts are complete and every checksum is right', () => {
  for (const [name, file] of Object.entries(FONTS)) {
    const { tables, header } = readWoff(file)
    assert.equal(header.signature, 'wOFF', name)
    assert.equal(header.length, file.length, name)
    assert.deepEqual(Object.keys(tables), ['OS/2', 'cmap', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'name', 'post'])
    assert.equal(header.totalSfntSize, 12 + 16 * header.numTables + Object.values(tables).reduce((total, { data }) => total + data.length + (4 - data.length % 4) % 4, 0))
    for (const [tag, { data, checksum }] of Object.entries(tables)) {
      const plain = Buffer.from(data)
      if (tag === 'head') plain.fill(0, 8, 12)
      assert.equal(sum(plain), checksum, `${name} ${tag}`)
    }
    assert.deepEqual(['OS/2', 'head', 'hhea', 'maxp', 'post'].map(tag => tables[tag].data.length), [96, 54, 36, 32, 32])
    assert.equal(tables.head.data.readUInt32BE(12), 0x5F0F3CF5)
    const glyphs = tables.maxp.data.readUInt16BE(4)
    assert.equal(glyphs, listCharacters().length + 1)
    assert.equal(tables.loca.data.length, (glyphs + 1) * 4)
    assert.equal(tables.loca.data.readUInt32BE(glyphs * 4), tables.glyf.data.length)
    assert.equal(tables.hmtx.data.length, glyphs * 4)
    assert.equal(tables.cmap.data.readUInt16BE(22), tables.cmap.data.length - 20)
  }
})

test('every letter in the font covers exactly the line it was drawn from', () => {
  for (const [name, file] of Object.entries(FONTS)) {
    const font = readWoff(file).tables
    const half = LINE_WIDTHS[name] / 2
    for (const character of listCharacters()) {
      const letter = getLetter(character)
      const glyph = readGlyph(font, character.codePointAt(0))
      assert.equal(glyph.advance, letter.advance, character)
      for (let x = -80; x <= letter.advance + 80; x += 31) {
        for (let y = -260; y <= 760; y += 29) {
          const distance = distanceTo(letter, x - letter.left, y, half)
          // Points right on the edge can fall either way after rounding.
          if (Math.abs(distance) < 2.5) continue
          assert.equal(windingAt(glyph.contours, x, y) > 0, distance < 0, `${name} “${character}” at ${x}, ${y}`)
        }
      }
    }
  }
})

test('the saved art is what the drawing code makes', () => {
  // Compressed bytes can differ between computers, so this compares what is inside them.
  for (const [name, contents] of Object.entries(drawArt())) {
    const saved = readArt(name)
    if (name.endsWith('.png')) assert.ok(readPng(saved).equals(readPng(contents)), `${name} is out of date. Run node scripts/build.mjs --art`)
    else for (const [tag, { data }] of Object.entries(readWoff(contents).tables)) assert.ok(data.equals(readWoff(saved).tables[tag].data), `${name} ${tag} is out of date`)
  }
})

test('the social card has the size link previews expect', () => {
  const card = readArt('card.png')
  assert.deepEqual([card.readUInt32BE(16), card.readUInt32BE(20)], [1200, 630])
  assert.ok(card.length < 600 * 1024, `${Math.round(card.length / 1024)} KB`)
})

function readWoff(file) {
  const header = { signature: file.toString('latin1', 0, 4), length: file.readUInt32BE(8), numTables: file.readUInt16BE(12), totalSfntSize: file.readUInt32BE(16) }
  const tables = {}
  let end = 44 + header.numTables * 20
  for (let index = 0; index < header.numTables; index++) {
    const at = 44 + index * 20
    const [offset, packedLength, length, checksum] = [4, 8, 12, 16].map(skip => file.readUInt32BE(at + skip))
    assert.equal(offset, end, 'tables follow each other without gaps')
    end = offset + packedLength + (4 - packedLength % 4) % 4
    const packed = file.subarray(offset, offset + packedLength)
    const data = packedLength < length ? inflateSync(packed) : packed
    assert.equal(data.length, length)
    tables[file.toString('latin1', at, at + 4).trim()] = { data, checksum }
  }
  assert.equal(end, file.length)
  return { header, tables }
}

/** Follows the character map, then unpacks the outline. — Claude Opus 5.6 */
function readGlyph({ cmap, loca, glyf, hmtx }, code) {
  const map = cmap.data.subarray(20)
  const count = map.readUInt16BE(6) / 2
  let glyph = 0
  for (let index = 0; index < count; index++) {
    const [end, start, delta] = [14 + index * 2, 16 + count * 2 + index * 2, 16 + count * 4 + index * 2].map(at => map.readUInt16BE(at))
    if (code <= end) {
      if (code >= start) glyph = (code + delta) & 0xFFFF
      break
    }
  }
  assert.ok(glyph > 0, `no glyph for ${String.fromCodePoint(code)}`)
  const advance = hmtx.data.readUInt16BE(glyph * 4)
  const data = glyf.data.subarray(loca.data.readUInt32BE(glyph * 4), loca.data.readUInt32BE(glyph * 4 + 4))
  if (!data.length) return { advance, contours: [] }

  const contourCount = data.readInt16BE(0)
  const ends = Array.from({ length: contourCount }, (_, index) => data.readUInt16BE(10 + index * 2))
  let at = 10 + contourCount * 2
  assert.equal(data.readUInt16BE(at), 0)
  at += 2
  const flags = data.subarray(at, at + ends.at(-1) + 1)
  at += flags.length
  const readAxis = () => {
    let value = 0
    return Array.from(flags, () => {
      value += data.readInt16BE(at)
      at += 2
      return value
    })
  }
  const [xs, ys] = [readAxis(), readAxis()]
  const box = [2, 4, 6, 8].map(offset => data.readInt16BE(offset))
  assert.deepEqual(box, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)])
  assert.equal(hmtx.data.readInt16BE(glyph * 4 + 2), box[0])
  const contours = ends.map((end, index) => {
    const start = index ? ends[index - 1] + 1 : 0
    return Array.from({ length: end - start + 1 }, (_, offset) => ({ x: xs[start + offset], y: ys[start + offset], on: Boolean(flags[start + offset] & 1) }))
  })
  return { advance, contours }
}

/** Counts how many shapes surround a point. Clockwise ones add one, which is how font fills work. — Claude Opus 5.6 */
function windingAt(contours, x, y) {
  let winding = 0
  for (const contour of contours) {
    const points = flatten(contour)
    for (let index = 0; index < points.length; index++) {
      const [ax, ay] = points[index]
      const [bx, by] = points[(index + 1) % points.length]
      if ((ay <= y) === (by <= y)) continue
      if (ax + (y - ay) / (by - ay) * (bx - ax) > x) winding += by < ay ? 1 : -1
    }
  }
  return winding
}

function flatten(contour) {
  const points = []
  contour.forEach((point, index) => {
    if (point.on) points.push([point.x, point.y])
    else {
      const [before, after] = [contour[index - 1], contour[(index + 1) % contour.length]]
      assert.ok(before.on && after.on)
      for (let step = 1; step < 8; step++) {
        const t = step / 8
        points.push([0, 1].map(axis => ['x', 'y'][axis]).map(axis => (1 - t) ** 2 * before[axis] + 2 * (1 - t) * t * point[axis] + t * t * after[axis]))
      }
    }
  })
  return points
}

function distanceTo(letter, x, y, half) {
  const dots = letter.dots.map(([dx, dy]) => Math.hypot(x - dx, y - dy) - half * 1.3)
  const lines = letter.strokes.flat().map(segment => {
    if (segment.r === undefined) {
      const [[ax, ay], [bx, by]] = [segment.from, segment.to]
      const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)))
      return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t) - half
    }
    const samples = Array.from({ length: 181 }, (_, index) => pointOn(segment, segment.start + (segment.end - segment.start) * index / 180))
    return Math.min(...[startOf(segment), endOf(segment), ...samples].map(([px, py]) => Math.hypot(x - px, y - py))) - half
  })
  return Math.min(Infinity, ...dots, ...lines)
}

/** Undoes PNG packing, so two files can be compared by their pixels. — Claude Opus 5.6 */
function readPng(file) {
  const parts = []
  const settings = []
  for (let at = 8; at < file.length;) {
    const length = file.readUInt32BE(at)
    const kind = file.toString('latin1', at + 4, at + 8)
    if (kind === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + length))
    else settings.push(file.subarray(at, at + 12 + length))
    at += 12 + length
  }
  return Buffer.concat([...settings, inflateSync(Buffer.concat(parts))])
}

function sum(data) {
  const padded = Buffer.concat([data, Buffer.alloc((4 - data.length % 4) % 4)])
  let total = 0
  for (let at = 0; at < padded.length; at += 4) total = (total + padded.readUInt32BE(at)) >>> 0
  return total
}
