// Checks the shape of the cord: where it turns, how far it drifts and what two
// routes share.
//
// tests/page.test.mjs checks that it keeps clear of the names on the board. Run with
// `node --test tests/cord.test.mjs`. — Claude Opus 5.6
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countShared, followRoute, planRoute } from '../site/client/cord.mjs'

const near = { start: [40, 100], sideX: 20, groupX: 20, aboveGroupY: 300, belowRowY: 360, end: [60, 340] }
const far = { ...near, groupX: 250, end: [280, 340] }

test('it goes down the side, along the gap under the row, then up into the jack', () => {
  assert.deepEqual(planRoute(near), [[40, 100], [20, 100], [20, 360], [60, 360], [60, 340]])
  // A group further across is reached through the gap above it.
  assert.deepEqual(planRoute(far), [[40, 100], [20, 100], [20, 300], [250, 300], [250, 360], [280, 360], [280, 340]])
})

test('it starts and ends exactly in place, and bends instead of turning sharply', () => {
  for (const corners of [planRoute(near), planRoute(far)]) {
    const points = followRoute(corners)
    assert.ok(distance(points[0], corners[0]) < 0.001 && distance(points.at(-1), corners.at(-1)) < 0.001)
    for (const [index, point] of points.entries()) {
      assert.ok(Math.min(...corners.slice(1).map((corner, at) => distanceToLine(point, corners[at], corner))) < 3.6, `${point} is off the route`)
      const [before, after] = [points[index - 1], points[index + 1]]
      if (before) assert.ok(distance(before, point) < 5, `a gap at ${point}`)
      if (before && after) assert.ok(turnBetween(before, point, after) < 40, `a sharp corner at ${point}`)
    }
  }
})

test('two routes share everything up to where they part', () => {
  const [first, second] = [near, { ...near, end: [260, 340] }].map(places => followRoute(planRoute(places)))
  const shared = countShared(first, second)
  // Both turn at the end of the row, so only the last part of the cord has to move.
  assert.ok(distance(first[shared - 1], [20, 360]) < 30, String(first[shared - 1]))
  assert.equal(countShared(first, first), first.length)
  assert.equal(countShared([], first), 0)
  assert.equal(countShared(first, first.map(([x, y]) => [x + 5, y])), 0)
})

function distanceToLine([x, y], [ax, ay], [bx, by]) {
  const length = (bx - ax) ** 2 + (by - ay) ** 2
  const t = length ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0
  return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t)
}

/** In degrees. — Claude Opus 5.6 */
function turnBetween(a, b, c) {
  const turn = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])
  return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * 180 / Math.PI
}

function distance([ax, ay], [bx, by]) {
  return Math.hypot(ax - bx, ay - by)
}
