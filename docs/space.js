// Draws the living space behind the page: stars with depth, and small escort craft.
//
// The big ship at the top is a painting. This puts moving things around it. Near stars
// pass faster than far ones, the pointer shifts the ship and the name by different
// amounts, and three groups of escorts fly past in real 3D. Changing tabs calls surge(),
// which pulls the stars into streaks the way the camera is going.
//
// It draws every frame only while there's something to see. Lower down the page it slows
// right down, and with motion paused it draws one still picture and stops.
// — Claude Opus 5.6

export function makeSpace({ canvas, armada, title, motion }) {
  const pen = canvas.getContext?.('2d')
  if (!pen) return { refresh() {}, surge() {} }
  const painting = armada.firstElementChild
  const stars = Array.from({ length: STAR_COUNT }, makeStar)
  const pointer = { x: 0, y: 0, toX: 0, toY: 0 }
  let width = 0
  let height = 0
  let art = { left: 0, top: 0, width: 1, height: 1 }
  let frame = 0
  let still = 0
  let last = 0
  let touched = 0
  // Seconds of movement so far. It starts part way in, so a still picture has escorts too.
  let clock = 5
  let drift = 0
  let lift = 0
  let rush = 0
  let shifted = ''

  resize()
  window.addEventListener('resize', resize)
  window.addEventListener('scroll', () => {
    touched = performance.now()
    if (!frame) drawSoon()
  }, { passive: true })
  window.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse') return
    pointer.toX = event.clientX / width * 2 - 1
    pointer.toY = event.clientY / height * 2 - 1
  }, { passive: true })

  return { refresh, surge }

  /** Starts or stops after the motion setting changes. — Claude Opus 5.6 */
  function refresh() {
    if (!motion.isOn()) {
      cancelAnimationFrame(frame)
      frame = 0
      drawSoon()
    } else if (!frame) {
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }
  }

  /** Streaks the stars. The direction is above zero when the camera moves right. — Claude Opus 5.6 */
  function surge(direction) {
    if (motion.isOn()) rush = -Math.sign(direction)
  }

  function tick(now) {
    if (!motion.isOn()) {
      frame = 0
      return
    }
    frame = requestAnimationFrame(tick)
    const isBusy = isNearArmada() || Math.abs(rush) > 0.01 || now - touched < 500
    if (!isBusy && now - last < 66) return
    const step = Math.min(0.1, Math.max(0, now - last) / 1000)
    last = now
    clock += step
    drift += step * (0.004 + rush * 0.95)
    rush *= Math.exp(-step * 2.7)
    lift = scrollY
    pointer.x += (pointer.toX - pointer.x) * Math.min(1, step * 3)
    pointer.y += (pointer.toY - pointer.y) * Math.min(1, step * 3)
    if (isNearArmada()) shift()
    draw()
  }

  function drawSoon() {
    if (!still) still = requestAnimationFrame(() => {
      still = 0
      draw()
    })
  }

  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 2)
    // Reading the size from the styles keeps it steady while a phone hides its address bar.
    const next = [canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight]
    art = { left: painting.offsetLeft, top: painting.offsetTop, width: painting.offsetWidth || 1, height: painting.offsetHeight || 1 }
    if (next[0] !== width || next[1] !== height || canvas.width !== Math.round(next[0] * ratio)) {
      [width, height] = next
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      pen.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    draw()
  }

  function isNearArmada() {
    return scrollY < art.height
  }

  /** Moves the painting less than the name, so there's real distance between them. — Claude Opus 5.6 */
  function shift() {
    const places = [pointer.x * -12, pointer.y * -7 + scrollY * 0.22, pointer.x * 7, pointer.y * 4].map(value => value.toFixed(1))
    if (String(places) === shifted) return
    shifted = String(places)
    armada.style.transform = `translate3d(${places[0]}px, ${places[1]}px, 0)`
    title.style.transform = `translate3d(${places[2]}px, ${places[3]}px, 0)`
  }

  function draw() {
    pen.clearRect(0, 0, width, height)
    drawStars()
    if (isNearArmada()) drawEscorts()
  }

  function drawStars() {
    // Fewer on a small screen, or they'd look like noise.
    const count = Math.min(STAR_COUNT, Math.round(width * height / 3600))
    const hasArmada = isNearArmada()
    for (const star of stars.slice(0, count)) {
      const x = wrap(star.x * width + drift * star.depth * width, width)
      const y = wrap(star.y * height - lift * star.depth * 0.16, height)
      let light = (0.25 + star.depth * 0.75) * (0.78 + 0.22 * Math.sin(clock * star.beat + star.x * 40))
      if (hasArmada) light *= clearOfArmada(x, y)
      if (light < 0.03) continue
      const size = 0.5 + star.depth * 1.35
      const streak = rush * star.depth * width * 0.2
      pen.globalAlpha = light
      pen.fillStyle = star.tone
      pen.fillRect(streak > 0 ? x - streak : x, y, size + Math.abs(streak), size)
    }
    pen.globalAlpha = 1
  }

  /**
   * Stars can't shine through the ship or the planet. This follows the top edge of the
   * painted ship, then lets the stars back in where the painting fades out.
   * — Claude Opus 5.6
   */
  function clearOfArmada(x, y) {
    const across = (x - art.left) / art.width
    const down = (y + scrollY - art.top) / art.height
    if (across < 0.37 || down > 1) return 1
    const above = (0.82 - (across - 0.38) * 2.3 - down) / 0.05
    return clamp(Math.max(above, (down - 0.7) / 0.3))
  }

  function drawEscorts() {
    const unit = clamp(width / 1300, 0.55, 1.5) * 3.2
    const craft = []
    for (const { path, time, every, after, wing } of FLIGHTS) {
      const at = wrap(clock - after, every) / time
      if (at > 1.12) continue
      const place = moment => bend(path, moment).map((value, axis) => value * [width, art.height, 1][axis])
      const here = place(at)
      const ahead = place(at + 0.01)
      // Closer craft are drawn larger, so a change in size is movement towards the viewer.
      const forward = normalise([ahead[0] - here[0], ahead[1] - here[1], (ahead[2] - here[2]) * 320])
      const flat = normalise(cross(forward, [0, -1, 0]))
      const lean = Math.sin(clock * 0.55 + after) * 0.45 + 0.2
      const lifted = cross(flat, forward)
      const right = flat.map((value, axis) => value * Math.cos(lean) + lifted[axis] * Math.sin(lean))
      const up = cross(right, forward)
      wing.forEach(([back, side], index) => {
        const sway = Math.sin(clock * 0.9 + index * 2.1 + after) * 1.6
        const offset = [0, 1].map(axis => forward[axis] * back + right[axis] * side + up[axis] * sway)
        const trail = Array.from({ length: 12 }, (_, step) => {
          const [x, y, scale] = place(at - step * 0.0075)
          return [x + offset[0] * scale * unit, y + offset[1] * scale * unit - scrollY, scale]
        })
        craft.push({ trail, scale: here[2] * unit, forward, right, up })
      })
    }
    craft.sort((a, b) => a.scale - b.scale)
    for (const one of craft) {
      drawTrail(one)
      drawCraft(one)
    }
  }

  function drawTrail({ trail, scale, forward }) {
    const tail = ([x, y, size]) => {
      const back = 8.6 * scale * size / trail[0][2]
      return [x - forward[0] * back, y - forward[1] * back]
    }
    pen.globalCompositeOperation = 'lighter'
    pen.lineCap = 'round'
    for (let step = trail.length - 1; step > 0; step--) {
      const strength = 1 - step / trail.length
      pen.strokeStyle = `rgba(255, ${Math.round(90 + strength * 90)}, ${Math.round(30 + strength * 70)}, ${(strength * strength * 0.55).toFixed(3)})`
      pen.lineWidth = Math.max(0.5, scale * (0.5 + strength))
      pen.beginPath()
      pen.moveTo(...tail(trail[step]))
      pen.lineTo(...tail(trail[step - 1]))
      pen.stroke()
    }
    pen.globalCompositeOperation = 'source-over'
  }

  function drawCraft({ trail: [[x, y]], scale, forward, right, up }) {
    const points = CRAFT.points.map(([ahead, above, side]) => [0, 1, 2].map(axis => (forward[axis] * ahead + up[axis] * above + right[axis] * side) * scale))
    const faces = CRAFT.faces.map(corners => corners.map(corner => points[corner]))
    faces.sort((a, b) => middle(a) - middle(b))
    for (const corners of faces) {
      const [a, b, c] = corners
      let normal = normalise(cross(b.map((value, axis) => value - a[axis]), c.map((value, axis) => value - a[axis])))
      if (normal[2] < 0) normal = normal.map(value => -value)
      const cool = 0.14 + 0.72 * Math.max(0, dot(normal, STARLIGHT))
      const warm = 0.75 * Math.max(0, dot(normal, SUNRISE))
      pen.fillStyle = `rgb(${Math.round(20 + 165 * cool + 150 * warm)}, ${Math.round(28 + 185 * cool + 88 * warm)}, ${Math.round(44 + 205 * cool + 40 * warm)})`
      pen.beginPath()
      corners.forEach(([across, down], index) => pen[index ? 'lineTo' : 'moveTo'](x + across, y + down))
      pen.closePath()
      pen.fill()
    }
  }
}

function makeStar(_, index) {
  return {
    x: Math.random(),
    y: Math.random(),
    // Most stars are far away. A few are close, and those move most.
    depth: 0.12 + 0.88 * Math.random() ** 2.6,
    beat: 0.4 + Math.random() * 1.8,
    tone: STAR_TONES[index % STAR_TONES.length]
  }
}

/** Where something is along a curve through space. — Claude Opus 5.6 */
function bend(path, at) {
  const rest = 1 - at
  const weights = [rest ** 3, 3 * rest * rest * at, 3 * rest * at * at, at ** 3]
  return [0, 1, 2].map(axis => path.reduce((sum, point, index) => sum + point[axis] * weights[index], 0))
}

function middle(corners) {
  return corners.reduce((sum, corner) => sum + corner[2], 0) / corners.length
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function normalise(vector) {
  const length = Math.hypot(...vector) || 1
  return vector.map(value => value / length)
}

function clamp(value, low = 0, high = 1) {
  return Math.min(high, Math.max(low, value))
}

function wrap(value, size) {
  return ((value % size) + size) % size
}

const STAR_COUNT = 460
const STAR_TONES = ['#f2f9ff', '#cfe9ff', '#ffffff', '#9fc4ff', '#cfe9ff', '#ffd2ad', '#f2f9ff', '#b9a9ff']

// Directions are right, down, then towards the viewer.
const STARLIGHT = normalise([-0.5, -0.72, 0.5])
const SUNRISE = normalise([0.35, 0.85, 0.3])

// One escort, nose first. Points are ahead, above and to the side of its middle.
const CRAFT = {
  points: [[12, 0, 0], [1, 2.6, 0], [-7, 1.6, 0], [-5, -1.5, 0], [-1, 0, -2.6], [-1, 0, 2.6], [-6.5, 0.2, -2.4], [-6.5, 0.2, 2.4], [-10, -1, -9.5], [-10, -1, 9.5], [-10, 4.4, -3.4], [-10, 4.4, 3.4]],
  faces: [[0, 1, 4], [0, 5, 1], [1, 2, 6, 4], [1, 5, 7, 2], [0, 4, 3], [0, 3, 5], [3, 4, 6], [3, 7, 5], [4, 8, 6], [5, 7, 9], [2, 10, 6], [2, 7, 11]]
}

// Each curve has a start, two bends and an end, as parts of the screen's width and the
// painting's height, then size. `time` and `every` are in seconds. `wing` is how far
// back and to the side each craft flies.
const FLIGHTS = [
  { path: [[1.12, 0.3, 0.22], [0.8, 0.16, 0.3], [0.42, 0.04, 0.42], [-0.12, 0.12, 0.5]], time: 34, every: 41, after: 0, wing: [[0, 0], [-24, -20], [-26, 20], [-50, 2]] },
  { path: [[1.15, 0.82, 0.35], [0.82, 0.72, 0.6], [0.5, 0.62, 1.1], [-0.25, 0.98, 2.6]], time: 15, every: 27, after: 1.5, wing: [[0, 0], [-24, -19], [-24, 19]] },
  { path: [[0.3, 1.2, 1.5], [0.5, 0.86, 1], [0.78, 0.66, 0.5], [1.15, 0.46, 0.2]], time: 17, every: 31, after: 15, wing: [[0, 0], [-22, 18]] }
]
