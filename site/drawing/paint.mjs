// A small painter for the images the page needs.
//
// scenes.mjs uses it to draw the panel texture, the social card and the icon.
// Everything is painted from distances: each shape is a function that says how
// far a point is from its edge. That gives smooth edges at any size, and lets a
// glow or a shadow follow the exact same shape. Drawing the images here keeps the
// project free of dependencies and downloaded artwork. — Claude Opus 5.6
import { deflateSync } from 'node:zlib'
import { layOutText, radians } from './lettering.mjs'

/** A picture that is being painted. Colours are mixed as light, so glows look right. — Claude Opus 5.6 */
export class Picture {
  constructor(width, height, scale = 1) {
    this.width = width * scale
    this.height = height * scale
    this.scale = scale
    this.light = new Float32Array(this.width * this.height * 3)
  }

  /**
   * Mixes `colour` into every point of an area. `amount` returns 0 for untouched
   * and 1 for fully covered, and `colour` can also be a function.
   * — Claude Opus 5.6
   */
  paint([left, top, right, bottom], colour, amount) {
    const { width, height, scale, light } = this
    const steady = typeof colour === 'function' ? null : toLight(colour)
    const [x0, x1] = [Math.max(0, Math.floor(left * scale)), Math.min(width, Math.ceil(right * scale))]
    const [y0, y1] = [Math.max(0, Math.floor(top * scale)), Math.min(height, Math.ceil(bottom * scale))]
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const [x, y] = [(px + 0.5) / scale, (py + 0.5) / scale]
        const covered = Math.min(1, amount(x, y))
        if (covered <= 0) continue
        const mixed = steady ?? colour(x, y)
        const at = (py * width + px) * 3
        for (let channel = 0; channel < 3; channel++) light[at + channel] += (mixed[channel] - light[at + channel]) * covered
      }
    }
  }

  /** Adds light on top, for lamps and highlights. — Claude Opus 5.6 */
  shine([left, top, right, bottom], colour, amount) {
    const { width, height, scale, light } = this
    const steady = toLight(colour)
    for (let py = Math.max(0, Math.floor(top * scale)); py < Math.min(height, Math.ceil(bottom * scale)); py++) {
      for (let px = Math.max(0, Math.floor(left * scale)); px < Math.min(width, Math.ceil(right * scale)); px++) {
        const strength = amount((px + 0.5) / scale, (py + 0.5) / scale)
        if (strength <= 0) continue
        const at = (py * width + px) * 3
        for (let channel = 0; channel < 3; channel++) light[at + channel] += steady[channel] * strength
      }
    }
  }

  /** Fills a shape. `soft` blurs its edge, for shadows. — Claude Opus 5.6 */
  fill(shape, colour, { opacity = 1, soft = 0 } = {}) {
    const edge = Math.max(soft, 1 / this.scale)
    const amount = (x, y) => opacity * smooth(0.5 - shape.distance(x, y) / edge)
    this.paint(grow(shape.box, edge), colour, soft ? amount : (x, y) => opacity * Math.min(1, Math.max(0, 0.5 - shape.distance(x, y) * this.scale)))
  }

  /** Cuts a line of text. Returns its width. — Claude Opus 5.6 */
  letter(text, x, y, { size, lineWidth, spacing, colour, opacity = 1, soft = 0 }) {
    const { placed, scale, width } = layOutText(text, { size, spacing })
    for (const { letter, x: offset } of placed) {
      const shapes = [...letter.strokes.flat().map(segment => segmentShape(segment)), ...letter.dots.map(([dx, dy]) => ({ box: [dx, dy, dx, dy], distance: (px, py) => Math.hypot(px - dx, py - dy) - lineWidth * 0.15 }))]
      if (!shapes.length) continue
      const box = shapes.reduce((all, { box }) => [Math.min(all[0], box[0]), Math.min(all[1], box[1]), Math.max(all[2], box[2]), Math.max(all[3], box[3])], [Infinity, Infinity, -Infinity, -Infinity])
      // Letters count upwards from the baseline and pictures count downwards.
      this.fill({
        box: grow([x + offset + box[0] * scale, y - box[3] * scale, x + offset + box[2] * scale, y - box[1] * scale], lineWidth * scale),
        distance: (px, py) => {
          const [lx, ly] = [(px - x - offset) / scale, (y - py) / scale]
          let nearest = Infinity
          for (const shape of shapes) nearest = Math.min(nearest, shape.distance(lx, ly))
          return (nearest - lineWidth / 2) * scale
        }
      }, colour, { opacity, soft })
    }
    return width
  }

  /** Returns the finished picture as a PNG file. — Claude Opus 5.6 */
  toPng() {
    const length = this.width * 3
    const rows = []
    let above = new Uint8Array(length)
    for (let y = 0; y < this.height; y++) {
      const row = Uint8Array.from({ length }, (_, index) => Math.round(fromLight(this.light[y * length + index]) * 255))
      rows.push(packRow(row, above))
      above = row
    }
    return makePng(this.width, this.height, [8, 2], Buffer.concat(rows))
  }
}

export const circle = (cx, cy, r) => ({ box: [cx - r, cy - r, cx + r, cy + r], distance: (x, y) => Math.hypot(x - cx, y - cy) - r })

export const roundedBox = (left, top, width, height, r) => ({
  box: [left, top, left + width, top + height],
  distance: (x, y) => {
    const dx = Math.abs(x - left - width / 2) - width / 2 + r
    const dy = Math.abs(y - top - height / 2) - height / 2 + r
    return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r
  }
})

/** A line of any shape, given as points close together. — Claude Opus 5.6 */
export function ribbon(points, width) {
  const box = grow([Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1])), Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1]))], width / 2)
  return { box, distance: (x, y) => nearestOn(points, x, y).distance - width / 2, nearest: (x, y) => nearestOn(points, x, y) }
}

/** Points along a smooth curve through four handles. — Claude Opus 5.6 */
export function bend(a, b, c, d, steps = 48) {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const t = index / steps
    const u = 1 - t
    return [0, 1].map(axis => u ** 3 * a[axis] + 3 * u * u * t * b[axis] + 3 * u * t * t * c[axis] + t ** 3 * d[axis])
  })
}

/** Packs a picture that needs few colours, each with its own transparency. — Claude Opus 5.6 */
export function makeIndexedPng(size, indexes, palette) {
  const rowLength = size / 2 + 1
  const rows = Buffer.alloc(rowLength * size)
  indexes.forEach((index, position) => {
    const [x, y] = [position % size, Math.floor(position / size)]
    rows[y * rowLength + 1 + (x >> 1)] |= index << (x % 2 ? 0 : 4)
  })
  return makePng(size, size, [4, 3], rows, [
    ['PLTE', Buffer.from(palette.flatMap(([r, g, b]) => [r, g, b]))],
    ['tRNS', Buffer.from(palette.map(([, , , a]) => a))]
  ])
}

export function grow([left, top, right, bottom], by) {
  return [left - by, top - by, right + by, bottom + by]
}

export function smooth(value) {
  const t = Math.min(1, Math.max(0, value))
  return t * t * (3 - 2 * t)
}

/** Turns a colour such as #ee7656 into amounts of light. — Claude Opus 5.6 */
export function toLight(colour) {
  if (typeof colour !== 'string') return colour
  return [1, 3, 5].map(at => Number.parseInt(colour.slice(at, at + 2), 16) / 255).map(value => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
}

function fromLight(value) {
  const v = Math.min(1, Math.max(0, value))
  return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055
}

/** Measures how far a point is from one piece of a letter. — Claude Opus 5.6 */
function segmentShape(segment) {
  if (segment.r === undefined) {
    const { from: [ax, ay], to: [bx, by] } = segment
    const [dx, dy] = [bx - ax, by - ay]
    const squared = dx * dx + dy * dy
    return {
      box: [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)],
      distance: (x, y) => {
        const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / squared))
        return Math.hypot(x - ax - dx * t, y - ay - dy * t)
      }
    }
  }
  const { x: cx, y: cy, r } = segment
  const [low, high] = [Math.min(segment.start, segment.end), Math.max(segment.start, segment.end)]
  const ends = [segment.start, segment.end].map(degrees => [cx + r * Math.cos(radians(degrees)), cy + r * Math.sin(radians(degrees))])
  return {
    box: [cx - r, cy - r, cx + r, cy + r],
    distance: (x, y) => {
      let angle = Math.atan2(y - cy, x - cx) * 180 / Math.PI
      while (angle < low) angle += 360
      while (angle - 360 >= low) angle -= 360
      if (angle <= high) return Math.abs(Math.hypot(x - cx, y - cy) - r)
      return Math.min(...ends.map(([ex, ey]) => Math.hypot(x - ex, y - ey)))
    }
  }
}

function nearestOn(points, x, y) {
  let best = { distance: Infinity, along: 0, side: 0 }
  let along = 0
  for (let index = 1; index < points.length; index++) {
    const [ax, ay] = points[index - 1]
    const [dx, dy] = [points[index][0] - ax, points[index][1] - ay]
    const length = Math.hypot(dx, dy)
    if (!length) continue
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (length * length)))
    const distance = Math.hypot(x - ax - dx * t, y - ay - dy * t)
    if (distance < best.distance) best = { distance, along: along + t * length, side: ((x - ax) * dy - (y - ay) * dx) / length }
    along += length
  }
  return best
}

/**
 * Stores a row as differences from its neighbours, in whichever of PNG's ways
 * leaves the smallest numbers. The card would be nearly twice as large without
 * it, and some apps skip large previews. — Claude Opus 5.6
 */
function packRow(row, above) {
  let best
  for (let kind = 0; kind < 5; kind++) {
    const packed = Buffer.alloc(row.length + 1)
    packed[0] = kind
    let total = 0
    for (let index = 0; index < row.length; index++) {
      const [left, up, corner] = [row[index - 3] ?? 0, above[index], above[index - 3] ?? 0]
      const guess = [0, left, up, (left + up) >> 1, closestOf(left, up, corner)][kind]
      const difference = (row[index] - guess) & 0xFF
      packed[index + 1] = difference
      total += Math.min(difference, 256 - difference)
    }
    if (!best || total < best.total) best = { packed, total }
  }
  return best.packed
}

function closestOf(left, up, corner) {
  const guess = left + up - corner
  const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)]
  return a <= b && a <= c ? left : b <= c ? up : corner
}

function makePng(width, height, [depth, kind], rows, extra = []) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = depth
  header[9] = kind
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name, 'latin1'), data])
    const framed = Buffer.alloc(body.length + 8)
    framed.writeUInt32BE(data.length, 0)
    body.copy(framed, 4)
    framed.writeUInt32BE(crc32(body), body.length + 4)
    return framed
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), ...extra.map(([name, data]) => chunk(name, data)), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))
  ])
}

function crc32(data) {
  let crc = 0xFFFFFFFF
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xFF] ^ (crc >>> 8)
  return (crc ^ 0xFFFFFFFF) >>> 0
}

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xEDB88320 ^ (value >>> 1) : value >>> 1
  return value >>> 0
})
