// The fleet: one original ship for each skill, drawn as vectors while the site is built.
//
// A ship is a stack of plates, listed from back to front. Each plate gets the same
// treatment: light from above, seams, panels and rows of tiny windows. The windows are
// dashed lines, so thousands of lights cost a few hundred characters. The details come
// from a fixed seed, so the same source always builds the same ship.
//
// All five face left and share one drawing size, so the page can line them up and move
// a camera along them. `--livery` colours each ship's stripe and lights. The page sets
// it from the skill's place in the line. — Claude Opus 5.6

/** The size every ship is drawn at. — Claude Opus 5.6 */
export const SHIP_BOX = '0 0 1600 520'

/** Draws a ship in full. — Claude Opus 5.6 */
export function drawShip(index) {
  const at = index % SHIPS.length
  const { behind = '', slabs, stripes, engines, front = '' } = SHIPS[at]
  const random = makeRandom(at + 11)
  const outline = slabs.map(([, ...points]) => outlineOf(points)).join('')
  return `${behind}<g class="hull">${slabs.map((slab, part) => drawSlab(slab, `cut-${index}-${part}`, random)).join('')}</g>
<path class="stripe" d="${stripes}"/>
<path d="${outline}" fill="url(#under-shade)"/><path d="${outline}" fill="url(#stern-light)"/>
${engines.map(drawEngine).join('')}${front}`
}

/** Draws only the outline, for small sizes. `--plume` lights its engines. — Claude Opus 5.6 */
export function drawSilhouette(index) {
  const { slabs, engines, rings = [] } = SHIPS[index % SHIPS.length]
  return `<path d="${slabs.map(([, ...points]) => outlineOf(points)).join('')}" fill="currentColor"/>${rings.map(([cx, cy, rx, ry, width]) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="currentColor" stroke-width="${width}"/>`).join('')}<path d="${engines.map(([x, y, size]) => `M${x} ${y - size}L${x + size * 13} ${y}L${x} ${y + size}Z`).join('')}" fill="var(--plume, transparent)"/>`
}

/** Colours that every ship shares. Must be in the page, and not inside anything hidden. — Claude Opus 5.6 */
export const FLEET_DEFS = `${Object.entries({
  shadow: ['#1a2944', '#040812'],
  dark: ['#3d5474', '#0a1222'],
  mid: ['#6985a8', '#16233c'],
  lit: ['#bcd6ef', '#3c5475']
}).map(([tone, [top, bottom]]) => `<linearGradient id="hull-${tone}" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`).join('')}
<linearGradient id="hull-rim" x2="0" y2="1"><stop stop-color="#eff8ff"/><stop offset=".28" stop-color="#8fbce8" stop-opacity=".5"/><stop offset=".6" stop-color="#8fbce8" stop-opacity="0"/></linearGradient>
<linearGradient id="under-shade" gradientUnits="userSpaceOnUse" x1="0" y1="250" x2="0" y2="470"><stop stop-color="#02040a" stop-opacity="0"/><stop offset="1" stop-color="#02040a" stop-opacity=".82"/></linearGradient>
<linearGradient id="stern-light" gradientUnits="userSpaceOnUse" x1="980" y1="0" x2="1520" y2="0"><stop stop-color="#ff7a2f" stop-opacity="0"/><stop offset="1" stop-color="#ff8a45" stop-opacity=".5"/></linearGradient>
<linearGradient id="plume"><stop stop-color="#ffb271"/><stop offset=".25" stop-color="#ff7a2f" stop-opacity=".75"/><stop offset="1" stop-color="#ff3d1f" stop-opacity="0"/></linearGradient>
<linearGradient id="plume-core"><stop stop-color="#fff"/><stop offset=".5" stop-color="#ffe2bd" stop-opacity=".8"/><stop offset="1" stop-color="#ffb271" stop-opacity="0"/></linearGradient>
<radialGradient id="engine-glow"><stop stop-color="#ffd9b0" stop-opacity=".95"/><stop offset=".25" stop-color="#ff8a45" stop-opacity=".55"/><stop offset="1" stop-color="#ff5a1f" stop-opacity="0"/></radialGradient>`

/** One plate of hull, with details cut to its outline. — Claude Opus 5.6 */
function drawSlab([tone, ...points], id, random) {
  const outline = outlineOf(points)
  const [across, down] = [points.map(([x]) => x), points.map(([, y]) => y)]
  const [left, right, top] = [Math.min(...across), Math.max(...across), Math.min(...down)]
  const height = Math.max(...down) - top
  const rows = Math.max(2, Math.round(height / 17))
  const step = height / rows
  const pick = list => list[Math.floor(random() * list.length)]
  const line = (y, kind, width, dash) => `<path class="${kind}" d="M${left} ${round(y)}H${right}" stroke-width="${round(width)}" stroke-dasharray="${dash}" stroke-dashoffset="${Math.floor(random() * 400)}"/>`
  let details = ''
  for (let row = 0; row < rows; row++) {
    const y = top + (row + 0.5) * step
    details += line(y, row % 2 ? 'plate-light' : 'plate-dark', step - 2, pick(PANELS))
    details += line(y + step / 2, 'seam', 1, pick(SEAMS))
    if (row > 0 && random() < 0.72) details += line(y + (random() - 0.5) * 5, pick(['windows', 'windows windows-warm', 'windows windows-slow']), 2.1, pick(WINDOWS))
  }
  return `<clipPath id="${id}"><path d="${outline}"/></clipPath><path d="${outline}" fill="url(#hull-${tone})"/><g clip-path="url(#${id})">${details}</g><path class="rim" d="${outline}"/>`
}

/** A nozzle, its glow and a plume that the page makes flicker. — Claude Opus 5.6 */
function drawEngine([x, y, size]) {
  return `<g transform="translate(${x} ${y}) scale(${size / 10})"><circle class="engine-glow" r="46" fill="url(#engine-glow)"/><path class="plume" d="M0 -9C70 -9 190 -4 330 0C190 4 70 9 0 9Z" fill="url(#plume)"/><path class="plume plume-core" d="M0 -5C40 -5 90 -2 150 0C90 2 40 5 0 5Z" fill="url(#plume-core)"/><ellipse rx="3.4" ry="9.5" fill="#fff3e2"/></g>`
}

function drawRing([cx, cy, rx, ry, width], half) {
  // The near half goes in front of the hull, so the ship really passes through it.
  const sweep = half === 'near' ? 0 : 1
  const arc = (extra = 0) => `M${cx} ${cy - ry - extra}A${rx + extra} ${ry + extra} 0 0 ${sweep} ${cx} ${cy + ry + extra}`
  return `<g class="ring ring-${half}"><path d="${arc()}" stroke-width="${width}"/><path class="ring-edge" d="${arc(width / 2)}"/><path class="windows" d="${arc(-width / 6)}" stroke-width="2.4" stroke-dasharray="3 6 3 6 3 14"/></g>`
}

function outlineOf(points) {
  return `M${points.map(([x, y]) => `${x} ${y}`).join('L')}Z`
}

function round(value) {
  return Math.round(value * 10) / 10
}

/** The same numbers every time, so a build never changes by itself. — Claude Opus 5.6 */
function makeRandom(seed) {
  let state = seed * 0x9e3779b9
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const PANELS = ['64 20 118 34 30 16', '26 12 82 44 150 22', '140 18 36 10 60 30', '18 8 18 8 96 52']
const SEAMS = ['210 6 90 14', '60 8 170 4', '320 12 40 8']
const WINDOWS = ['3 5 3 5 3 5 3 5 3 38', '3 6 3 6 3 90 3 6 3 24', '2 5 2 5 2 5 2 5 2 5 2 5 2 60', '4 9 4 160', '3 4 3 4 3 4 3 18 3 4 3 70']

const VOICE_RINGS = [[640, 276, 66, 224, 34], [930, 276, 52, 176, 26]]

// Stacks on the archive ship. No two are the same height.
const STACKS = [[372, 176], [506, 138], [640, 196], [774, 116], [908, 160], [1042, 188]]

/**
 * `slabs` are a tone followed by corners. `engines` are x, y and size. `behind` and
 * `front` are extra shapes with their own movement in styles.css. — Claude Opus 5.6
 */
const SHIPS = [
  // The flagship. A split bow, a high command tower and two tail fins.
  {
    slabs: [
      ['shadow', [980, 430], [1090, 512], [1196, 508], [1176, 410]],
      ['shadow', [260, 326], [1180, 326], [1370, 372], [1300, 420], [760, 456], [420, 402]],
      ['dark', [1176, 176], [1296, 52], [1362, 46], [1350, 214]],
      ['dark', [40, 306], [400, 300], [480, 338], [190, 330]],
      ['mid', [820, 178], [862, 110], [1086, 102], [1156, 176]],
      ['lit', [896, 112], [932, 46], [1014, 40], [1056, 106]],
      ['dark', [60, 266], [330, 224], [1240, 206], [1484, 246], [1504, 332], [1200, 354], [380, 346], [150, 300]],
      ['mid', [300, 232], [560, 178], [1180, 166], [1372, 214], [1380, 236], [300, 244]],
      ['lit', [16, 240], [352, 212], [430, 232], [116, 258]]
    ],
    stripes: 'M470 262H1080M500 270H900M1110 262H1190',
    engines: [[1504, 262, 15], [1508, 292, 18], [1504, 322, 13], [1362, 386, 11]]
  },
  // Two listening rings around a narrow hull. Rings of sound leave its bow.
  {
    rings: VOICE_RINGS,
    behind: VOICE_RINGS.map(ring => drawRing(ring, 'far')).join(''),
    slabs: [
      ['shadow', [420, 312], [1160, 316], [1260, 356], [1100, 384], [560, 372]],
      ['mid', [1090, 236], [1160, 156], [1300, 148], [1376, 244]],
      ['lit', [1180, 158], [1204, 108], [1264, 104], [1288, 150]],
      ['dark', [70, 276], [420, 232], [1180, 226], [1446, 248], [1456, 312], [1180, 328], [420, 320]],
      ['mid', [330, 244], [520, 212], [1180, 208], [1330, 240], [1330, 252], [330, 256]],
      ['lit', [40, 214], [84, 200], [132, 276], [84, 350], [40, 336], [74, 276]]
    ],
    stripes: 'M180 276H560M720 276H860M990 276H1160',
    engines: [[1456, 268, 16], [1456, 298, 16], [1262, 362, 9]],
    front: `${VOICE_RINGS.map(ring => drawRing(ring, 'near')).join('')}<g class="calls">${[0, 1, 2].map(() => '<path class="call" d="M36 196Q-24 276 36 356"/>').join('')}</g>`
  },
  // A salvage ship. Its two long arms close around whatever the light finds.
  {
    behind: '<path class="search" d="M470 276L-60 150V402Z"/>',
    slabs: [
      ['shadow', [58, 388], [140, 424], [430, 384], [540, 322], [410, 330], [206, 372]],
      ['shadow', [540, 330], [1090, 340], [1240, 384], [1120, 434], [700, 420]],
      ['dark', [566, 206], [604, 96], [626, 96], [612, 206]],
      ['mid', [604, 92], [900, 60], [906, 78], [622, 116]],
      ['mid', [896, 190], [944, 124], [1110, 116], [1176, 186]],
      ['lit', [980, 126], [1004, 82], [1072, 78], [1094, 120]],
      ['dark', [440, 208], [620, 186], [1130, 176], [1408, 208], [1470, 272], [1410, 340], [1110, 364], [470, 348], [520, 278]],
      ['mid', [560, 206], [760, 176], [1160, 168], [1330, 196], [1330, 212], [560, 220]],
      ['mid', [44, 176], [132, 124], [430, 168], [548, 230], [404, 228], [206, 176]]
    ],
    stripes: 'M640 262H1010M640 270H820M1040 262H1240',
    engines: [[1452, 240, 14], [1470, 272, 19], [1452, 306, 14], [1240, 396, 10]]
  },
  // The scout. All spear, with outriggers on swept wings.
  {
    slabs: [
      ['shadow', [860, 300], [1170, 440], [1262, 448], [1232, 296]],
      ['shadow', [700, 412], [1140, 404], [1216, 424], [1130, 446], [760, 432]],
      ['dark', [870, 232], [1196, 86], [1296, 78], [1252, 228]],
      ['mid', [720, 112], [1180, 98], [1250, 116], [1160, 138], [780, 130]],
      ['lit', [540, 250], [690, 206], [860, 198], [930, 232]],
      ['dark', [6, 270], [900, 222], [1384, 216], [1506, 262], [1384, 312], [900, 306]],
      ['mid', [420, 248], [900, 216], [1300, 212], [1392, 232], [1392, 246], [420, 256]]
    ],
    stripes: 'M300 266H1120M1150 266H1230',
    engines: [[1500, 250, 13], [1506, 274, 17], [1250, 116, 10], [1216, 424, 10]]
  },
  // The archive. Tall sealed stacks along one spine, behind an armoured head.
  {
    slabs: [
      ['shadow', [420, 350], [1240, 350], [1300, 400], [1180, 446], [520, 440]],
      ...STACKS.map(([x, top], index) => [index % 2 ? 'mid' : 'dark', [x, 306], [x, top + 10], [x + 14, top], [x + 118, top - 6], [x + 122, 306]]),
      ['mid', [1196, 306], [1226, 150], [1352, 136], [1430, 306]],
      ['lit', [1240, 152], [1256, 92], [1318, 86], [1338, 140]],
      ['dark', [150, 296], [1420, 292], [1482, 324], [1430, 366], [170, 362]],
      ['mid', [30, 262], [240, 208], [330, 236], [352, 306], [310, 372], [120, 360], [60, 318]],
      ['lit', [30, 262], [240, 208], [330, 236], [140, 270]]
    ],
    stripes: STACKS.map(([x, top]) => `M${x + 22} ${top + 24}H${x + 104}`).join('') + 'M400 326H1300',
    engines: [[1478, 312, 15], [1470, 342, 15], [1300, 398, 11]]
  }
]
