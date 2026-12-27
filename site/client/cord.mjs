// The cord that runs from what you typed to the skill that fits.
//
// On a real switchboard the cords hang across the labels. Here people need to
// read those labels, so the cord keeps to the gap down the left side and the
// gaps between rows. The route is plain numbers, so tests can follow it.
// tests/page.test.mjs takes it to every jack and checks that it never touches a
// label. tests/cord.test.mjs checks its shape. — Claude Opus 5.6

/**
 * Lists the corners the cord goes round, from the request to the jack.
 * — Claude Opus 5.6
 *
 * @param {{start: Point, sideX: number, groupX: number, aboveGroupY: number, belowRowY: number, end: Point}} places
 *   `sideX` is the gap beside the whole board. `groupX` is the gap beside one group.
 * @returns {Point[]}
 */
export function planRoute({ start, sideX, groupX, aboveGroupY, belowRowY, end }) {
  const corners = [start, [sideX, start[1]]]
  // Groups that sit beside another group are reached through the gap above them.
  if (groupX - sideX > 1) corners.push([sideX, aboveGroupY], [groupX, aboveGroupY])
  return [...corners, [groupX, belowRowY], [end[0], belowRowY], end]
}

/**
 * Rounds the corners and returns points a few pixels apart. A little slack makes
 * it hang like a cord instead of a ruled line. — Claude Opus 5.6
 *
 * @param {Point[]} corners
 * @param {{radius?: number, step?: number, slack?: number}} [options] `slack` is how far it may drift sideways
 * @returns {Point[]}
 */
export function followRoute(corners, { radius = 14, step = 3, slack = 1.6 } = {}) {
  const points = [corners[0]]
  let from = corners[0]
  for (let index = 1; index < corners.length; index++) {
    const corner = corners[index]
    const next = corners[index + 1]
    const reach = next ? Math.min(radius, distance(corners[index - 1], corner) / 2, distance(corner, next) / 2) : 0
    const before = toward(corner, from, reach)
    addStraight(points, from, before, step, slack)
    if (!next) break
    const after = toward(corner, next, reach)
    const steps = Math.max(1, Math.ceil(reach * 1.6 / step))
    for (let part = 1; part <= steps; part++) {
      const t = part / steps
      points.push([0, 1].map(axis => (1 - t) ** 2 * before[axis] + 2 * (1 - t) * t * corner[axis] + t * t * after[axis]))
    }
    from = after
  }
  return points
}

/** Counts how many points two routes share at the start, so the cord only moves where it has to. — Claude Opus 5.6 */
export function countShared(a, b) {
  let count = 0
  while (count < a.length && count < b.length && distance(a[count], b[count]) < 0.5) count++
  return count
}

/** Draws the cord and moves it between jacks. — Claude Opus 5.6 */
export function makeCord(svg, sparks, motion) {
  const lines = [...svg.querySelectorAll('polyline')]
  const plug = svg.querySelector('.plug')
  let route = [] // Where the cord lies now
  let target = [] // Where it's going, which differs while it pulls back
  let drawn = 0
  let frame = 0

  return { connect, hide, isMoving: () => svg.dataset.state === 'moving' }

  /**
   * Moves the plug to the end of a new route. From wherever it is now, it pulls
   * back to the point where the two routes part, then runs on to the new jack.
   * — Claude Opus 5.6
   */
  function connect(next, { animate = true } = {}) {
    const isSame = next.length === target.length && countShared(next, target) === next.length
    if (animate && isSame) return
    cancelAnimationFrame(frame)
    target = next
    svg.removeAttribute('hidden')
    if (!animate || !motion.isOn() || !route.length) {
      route = next
      return finish()
    }
    svg.dataset.state = 'moving'
    hideSparks()
    const shared = countShared(route, next)
    if (drawn <= shared) {
      route = next
      return run(drawn, next.length, finish)
    }
    run(drawn, shared, () => {
      route = next
      run(shared, next.length, finish)
    })
  }

  function hide() {
    cancelAnimationFrame(frame)
    hideSparks()
    route = []
    target = []
    drawn = 0
    delete svg.dataset.state
    svg.setAttribute('hidden', '')
  }

  function run(from, to, done) {
    const length = Math.abs(to - from)
    const time = Math.min(620, 160 + length * 1.5)
    const started = performance.now()
    const tick = now => {
      const t = Math.min(1, (now - started) / time)
      const eased = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2
      draw(from + (to - from) * eased)
      if (t < 1) frame = requestAnimationFrame(tick)
      else done()
    }
    frame = requestAnimationFrame(tick)
  }

  function draw(count) {
    drawn = count
    const visible = route.slice(0, Math.max(2, Math.round(count)))
    const text = visible.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
    for (const line of lines) line.setAttribute('points', text)
    const [x, y] = visible.at(-1)
    plug.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`)
  }

  function finish() {
    draw(route.length)
    svg.dataset.state = 'plugged'
    const path = `path("M${route.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}")`
    for (const spark of sparks) {
      spark.style.offsetPath = path
      spark.hidden = false
    }
  }

  function hideSparks() {
    for (const spark of sparks) spark.hidden = true
  }
}

function addStraight(points, from, to, step, slack) {
  const length = distance(from, to)
  const count = Math.ceil(length / step)
  const [nx, ny] = length ? [-(to[1] - from[1]) / length, (to[0] - from[0]) / length] : [0, 0]
  for (let index = 1; index <= count; index++) {
    const t = index / count
    // The drift fades out at both ends, so it always meets the corners exactly.
    const drift = slack * Math.sin(t * length / 34) * Math.sin(t * Math.PI) ** 0.5
    points.push([from[0] + (to[0] - from[0]) * t + nx * drift, from[1] + (to[1] - from[1]) * t + ny * drift])
  }
}

function toward(from, to, amount) {
  const length = distance(from, to)
  return length ? [from[0] + (to[0] - from[0]) * amount / length, from[1] + (to[1] - from[1]) * amount / length] : from
}

function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

/** @typedef {[number, number]} Point */
