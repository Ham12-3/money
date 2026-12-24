import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULTS, POTS, split, saved, project } from './plan.js'

const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0)

test('every split adds up to the pay', () => {
  for (const pay of [0, 900, 1600, 2400, 3200, 8000]) assert.equal(sum(split(pay, DEFAULTS.want)), pay)
})
test('short pay cuts savings before rent and bills', () => {
  const s = split(1700, DEFAULTS.want)
  assert.deepEqual([s.rent, s.bills, s.rainy, s.home, s.trip, s.everyday], [1250, 340, 110, 0, 0, 0])
})
test('no money is lost or invented by overflow', () => {
  const s = split(DEFAULTS.pay, DEFAULTS.want)
  const start = POTS.reduce((a, p) => a + p.start, 0)
  for (const o of [true, false])
    project(s, o, 60).rows.forEach((r, m) => assert.equal(sum(r), start + saved(s) * m))
})
test('overflow fills the car pot; without it the car pot never moves', () => {
  const s = split(DEFAULTS.pay, DEFAULTS.want)
  const on = project(s, true, 60), off = project(s, false, 60)
  console.log('on', on.full, 'off', off.full)
  assert.ok(on.full.car > 0)
  assert.equal(off.full.car, undefined)
  assert.ok(on.full.home <= off.full.home)
})
