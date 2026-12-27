// The engraved lettering on the page and in its images.
//
// Labels on old switchboards were cut with a pantograph. The cutter followed the
// middle of each letter, so every line is equally wide and has round ends. These
// letters work the same way: each one is a set of centre lines, and a width is
// added later. font.mjs turns them into a small web font and paint.mjs cuts the
// same lines into the social card, so the two always match.
//
// They were drawn for this project. A downloaded font would have needed its own
// licence, and would have looked like every other page that uses it.
// — Claude Opus 5.6

/**
 * Finds one character. Lengths are in units of a thousandth of the font size,
 * with the baseline at 0 and y going up. — Claude Opus 5.6
 *
 * @returns {{strokes: Stroke[], dots: [number, number][], left: number, width: number, advance: number} | undefined}
 */
export function getLetter(character) {
  if (character === ' ') return { strokes: [], dots: [], left: 0, width: 0, advance: 250 }
  const drawing = LETTERS[character]
  if (!drawing) return undefined
  const [width, sides, ...parts] = drawing
  const [left, right] = [...sides].map(side => SIDES[side])
  return {
    strokes: parts.filter(part => !part.dot).flatMap(splitAtCorners),
    dots: parts.filter(part => part.dot).map(part => part.dot),
    left,
    width,
    advance: left + width + right
  }
}

export function listCharacters() {
  return [' ', ...Object.keys(LETTERS)]
}

/** Places each character of a line of text. — Claude Opus 5.6 */
export function layOutText(text, { size, spacing = 0 }) {
  const scale = size / 1000
  const placed = []
  let x = 0
  for (const character of text) {
    const letter = getLetter(character)
    if (!letter) throw new Error(`No drawing for “${character}”`)
    placed.push({ letter, x: (x + letter.left) * scale })
    x += letter.advance + spacing
  }
  return { placed, scale, width: (x - spacing) * scale }
}

/** Width of the cut line. Small labels need a wider one to stay readable. — Claude Opus 5.6 */
export const LINE_WIDTHS = { headline: 78, label: 96 }

/**
 * Joins points and arcs into one line. A corner ends one stroke and starts the
 * next. Both have round ends, which gives the same rounded corner a cutter makes.
 * — Claude Opus 5.6
 *
 * @param {(number[] | Arc)[]} parts
 * @returns {Stroke[]}
 */
function splitAtCorners(parts) {
  const isClosed = parts.at(-1) === CLOSE
  const segments = []
  let at = null
  const lineTo = point => {
    if (at && Math.hypot(point[0] - at[0], point[1] - at[1]) > 0.5) segments.push({ from: at, to: point })
    at = point
  }
  for (const part of parts) {
    if (part === CLOSE) lineTo(startOf(segments[0]))
    else if (Array.isArray(part)) lineTo(part)
    else {
      lineTo(startOf(part))
      segments.push(part)
      at = endOf(part)
    }
  }

  const strokes = [[segments[0]]]
  for (let index = 1; index < segments.length; index++) {
    if (isSmooth(segments[index - 1], segments[index])) strokes.at(-1).push(segments[index])
    else strokes.push([segments[index]])
  }
  if (isClosed && strokes.length === 1 && isSmooth(segments.at(-1), segments[0])) strokes[0].closed = true
  return strokes
}

function isSmooth(before, after) {
  const [ax, ay] = directionAt(before, 1)
  const [bx, by] = directionAt(after, 0)
  return ax * bx + ay * by > 0.9985 // About three degrees.
}

/** The way a segment is heading at its start (0) or end (1). — Claude Opus 5.6 */
export function directionAt(segment, end) {
  if (segment.r === undefined) {
    const [dx, dy] = [segment.to[0] - segment.from[0], segment.to[1] - segment.from[1]]
    const length = Math.hypot(dx, dy)
    return [dx / length, dy / length]
  }
  const angle = radians(end ? segment.end : segment.start)
  const turn = Math.sign(segment.end - segment.start)
  return [-Math.sin(angle) * turn, Math.cos(angle) * turn]
}

export function startOf(segment) {
  return segment.r === undefined ? segment.from : pointOn(segment, segment.start)
}

export function endOf(segment) {
  return segment.r === undefined ? segment.to : pointOn(segment, segment.end)
}

export function pointOn({ x, y, r }, degrees) {
  return [x + r * Math.cos(radians(degrees)), y + r * Math.sin(radians(degrees))]
}

export function radians(degrees) {
  return degrees * Math.PI / 180
}

/** Part of a circle. Angles start at the right and go anticlockwise. — Claude Opus 5.6 */
function arc(x, y, r, start, end) {
  return { x, y, r, start, end }
}

function dot(x, y) {
  return { dot: [x, y] }
}

const CLOSE = 'close'

// Space beside a letter, by the shape of that side: straight, round, open or
// diagonal. It keeps the gaps between letters looking even.
const SIDES = { s: 104, r: 82, o: 64, d: 52 }

const bowlRight = () => [[0, 255], arc(165, 255, 165, 180, 0), arc(165, 165, 165, 0, -180)]
const bowlLeft = () => [arc(165, 255, 165, 0, 180), arc(165, 165, 165, 180, 360)]
const arch = (x, radius, top = 420) => [[x, top - radius], arc(x + radius, top - radius, radius, 180, 0), [x + 2 * radius, 0]]
const line = (...numbers) => [[numbers[0], numbers[1]], [numbers[2], numbers[3]]]

// Each entry is the width, the shape of both sides, then the lines. Capitals are
// 600 high, small letters 420, and tails reach 170 below the baseline.
const LETTERS = {
  A: [440, 'dd', [[0, 0], [220, 600], [440, 0]], line(70, 190, 370, 190)],
  B: [390, 'sr', line(0, 0, 0, 600), [[0, 600], arc(232, 456, 144, 90, -90), [0, 312]], [[0, 312], arc(234, 156, 156, 90, -90), [0, 0]]],
  C: [384, 'ro', [arc(215, 385, 215, 38, 180), arc(215, 215, 215, 180, 322)]],
  D: [420, 'sr', line(0, 0, 0, 600), [[0, 600], arc(205, 385, 215, 90, 0), arc(205, 215, 215, 0, -90), [0, 0]]],
  E: [330, 'so', [[330, 600], [0, 600], [0, 0], [330, 0]], line(0, 312, 285, 312)],
  F: [320, 'sd', [[320, 600], [0, 600], [0, 0]], line(0, 300, 270, 300)],
  G: [430, 'rs', [arc(215, 385, 215, 40, 180), arc(215, 215, 215, 180, 360), [430, 288], [240, 288]]],
  H: [410, 'ss', line(0, 0, 0, 600), line(410, 0, 410, 600), line(0, 310, 410, 310)],
  I: [0, 'ss', line(0, 0, 0, 600)],
  J: [290, 'os', [[290, 600], arc(145, 145, 145, 0, -168)]],
  K: [385, 'sd', line(0, 0, 0, 600), line(365, 600, 0, 232), line(128, 361, 385, 0)],
  L: [310, 'sd', [[0, 600], [0, 0], [310, 0]]],
  M: [490, 'ss', [[0, 0], [0, 600], [245, 190], [490, 600], [490, 0]]],
  N: [410, 'ss', [[0, 0], [0, 600], [410, 0], [410, 600]]],
  O: [440, 'rr', [arc(220, 380, 220, 0, 180), arc(220, 220, 220, 180, 360), CLOSE]],
  P: [370, 'so', line(0, 0, 0, 600), [[0, 600], arc(212, 442, 158, 90, -90), [0, 284]]],
  Q: [440, 'rr', [arc(220, 380, 220, 0, 180), arc(220, 220, 220, 180, 360), CLOSE], line(275, 150, 432, -28)],
  R: [375, 'sd', line(0, 0, 0, 600), [[0, 600], arc(212, 442, 158, 90, -90), [0, 284]], line(205, 284, 375, 0)],
  S: [380, 'rr', [arc(230, 450, 150, 32, 90), arc(150, 450, 150, 90, 270), arc(230, 150, 150, 90, -90), arc(150, 150, 150, -90, -148)]],
  T: [430, 'dd', line(0, 600, 430, 600), line(215, 600, 215, 0)],
  U: [410, 'ss', [[0, 600], arc(205, 205, 205, 180, 360), [410, 600]]],
  V: [430, 'dd', [[0, 600], [215, 0], [430, 600]]],
  W: [630, 'dd', [[0, 600], [158, 0], [315, 480], [472, 0], [630, 600]]],
  X: [410, 'dd', line(0, 600, 410, 0), line(410, 600, 0, 0)],
  Y: [420, 'dd', [[0, 600], [210, 285], [420, 600]], line(210, 285, 210, 0)],
  Z: [380, 'oo', [[0, 600], [380, 600], [0, 0], [380, 0]]],

  a: [318, 'os', [arc(166, 268, 152, 158, 0), [318, 0]], [[318, 248], arc(124, 124, 124, 90, 270), arc(198, 120, 120, 270, 360)]],
  b: [330, 'sr', line(0, 640, 0, 0), bowlRight()],
  c: [288, 'ro', [arc(165, 255, 165, 42, 180), arc(165, 165, 165, 180, 318)]],
  d: [330, 'rs', line(330, 640, 330, 0), bowlLeft()],
  e: [335, 'ro', [[0, 212], [335, 212], arc(167.5, 252.5, 167.5, 0, 180), arc(167.5, 167.5, 167.5, 180, 318)]],
  f: [226, 'dd', [arc(196, 524, 116, 75, 180), [80, 0]], line(0, 420, 200, 420)],
  g: [330, 'rs', bowlLeft(), [[330, 420], arc(165, -5, 165, 0, -152)]],
  h: [308, 'ss', line(0, 640, 0, 0), arch(0, 154)],
  i: [0, 'ss', line(0, 420, 0, 0), dot(0, 590)],
  j: [95, 'ds', [[95, 420], arc(5, -80, 90, 0, -95)], dot(95, 590)],
  k: [300, 'sd', line(0, 640, 0, 0), line(280, 420, 0, 148), line(104, 249, 300, 0)],
  l: [95, 'sd', [[0, 640], arc(95, 95, 95, 180, 270)]],
  m: [528, 'ss', line(0, 420, 0, 0), arch(0, 132), arch(264, 132)],
  n: [308, 'ss', line(0, 420, 0, 0), arch(0, 154)],
  o: [336, 'rr', [arc(168, 252, 168, 0, 180), arc(168, 168, 168, 180, 360), CLOSE]],
  p: [330, 'sr', line(0, 420, 0, -170), bowlRight()],
  q: [330, 'rs', line(330, 420, 330, -170), bowlLeft()],
  r: [220, 'sd', line(0, 420, 0, 0), [[0, 270], arc(150, 270, 150, 180, 62)]],
  s: [287, 'rr', [arc(180, 315, 105, 35, 90), arc(105, 315, 105, 90, 270), arc(182, 105, 105, 90, -90), arc(103, 105, 105, -90, -146)]],
  t: [205, 'dd', [[78, 565], arc(183, 105, 105, 180, 278)], line(0, 420, 205, 420)],
  u: [308, 'ss', [[0, 420], arc(154, 154, 154, 180, 360)], line(308, 420, 308, 0)],
  v: [330, 'dd', [[0, 420], [165, 0], [330, 420]]],
  w: [520, 'dd', [[0, 420], [130, 0], [260, 335], [390, 0], [520, 420]]],
  x: [300, 'dd', line(0, 420, 300, 0), line(300, 420, 0, 0)],
  y: [330, 'dd', line(0, 420, 165, 0), line(330, 420, 98, -170)],
  z: [285, 'oo', [[0, 420], [285, 420], [0, 0], [285, 0]]],

  0: [370, 'rr', [arc(185, 415, 185, 0, 180), arc(185, 185, 185, 180, 360), CLOSE]],
  1: [140, 'os', [[0, 488], [140, 600], [140, 0]]],
  2: [370, 'oo', [arc(185, 415, 185, 165, -48), [0, 0], [370, 0]]],
  3: [331, 'or', [arc(126, 458, 142, 148, 90), arc(179, 458, 142, 90, -90), [109, 316]], [[109, 316], arc(173, 158, 158, 90, -90), arc(134, 158, 158, -90, -148)]],
  4: [380, 'od', [[245, 600], [0, 168], [380, 168]], line(285, 350, 285, 0)],
  5: [351, 'or', [[325, 600], [51, 600], [42, 332]], [arc(163, 188, 188, 130, -150)]],
  6: [370, 'rr', [arc(185, 185, 185, 0, 360), CLOSE], [[0, 185], arc(200, 400, 200, 180, 52)]],
  7: [360, 'od', [[0, 600], [360, 600], [115, 0]]],
  8: [365, 'rr', [arc(205, 458, 142, -90, 90), arc(160, 458, 142, 90, 270), CLOSE], [arc(207, 158, 158, -90, 90), arc(158, 158, 158, 90, 270), CLOSE]],
  9: [370, 'rr', [arc(185, 415, 185, 0, 360), CLOSE], [[370, 415], arc(170, 200, 200, 0, -128)]],

  '.': [0, 'rr', dot(0, 12)],
  ',': [40, 'oo', line(40, 20, 0, -105)],
  ':': [0, 'rr', dot(0, 12), dot(0, 330)],
  ';': [40, 'oo', line(40, 20, 0, -105), dot(40, 330)],
  '!': [0, 'ss', line(0, 600, 0, 195), dot(0, 12)],
  '?': [300, 'oo', [arc(150, 450, 150, 165, -42), [150, 226], [150, 185]], dot(150, 12)],
  '-': [165, 'oo', line(0, 228, 165, 228)],
  '–': [270, 'oo', line(0, 228, 270, 228)],
  '—': [460, 'oo', line(0, 228, 460, 228)],
  '/': [240, 'oo', line(0, -60, 240, 660)],
  '(': [154, 'od', [arc(430, 270, 430, 130, 230)]],
  ')': [154, 'do', [arc(-276, 270, 430, 50, -50)]],
  '+': [330, 'rr', line(0, 235, 330, 235), line(165, 400, 165, 70)],
  '=': [330, 'rr', line(0, 315, 330, 315), line(0, 155, 330, 155)],
  "'": [0, 'rr', line(0, 620, 0, 485)],
  '"': [120, 'rr', line(0, 620, 0, 485), line(120, 620, 120, 485)],
  '‘': [35, 'oo', line(0, 620, 35, 500)],
  '’': [35, 'oo', line(35, 620, 0, 500)],
  '“': [165, 'oo', line(0, 620, 35, 500), line(130, 620, 165, 500)],
  '”': [165, 'oo', line(35, 620, 0, 500), line(165, 620, 130, 500)],
  '·': [0, 'rr', dot(0, 240)],
  '→': [380, 'rr', line(0, 235, 380, 235), [[245, 370], [380, 235], [245, 100]]],
  '✓': [370, 'rr', [[0, 225], [130, 80], [370, 430]]]
}

/**
 * @typedef {{x: number, y: number, r: number, start: number, end: number}} Arc
 * @typedef {{from: number[], to: number[]}} Line
 * @typedef {(Arc | Line)[] & {closed?: boolean}} Stroke Segments that flow into each other without a corner
 */
