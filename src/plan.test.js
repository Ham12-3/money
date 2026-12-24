import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULTS, POTS, split, saved, project } from './plan.js'

const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0)

test('every split adds up to the pay', () => {
  for (const pay of [0, 900, 1600, 2400, 3185, 8000]) assert.equal(sum(split(pay, DEFAULTS.want)), pay)
})
test('in a short month groceries are covered before any pot', () => {
  const s = split(2400, DEFAULTS.want)
  assert.deepEqual([s.rent, s.bills, s.everyday, s.rainy, s.car, s.trip, s.home], [1240, 338, 700, 122, 0, 0, 0])
  assert.equal(saved(split(2200, DEFAULTS.want)), 0)
})
test('no money is lost or invented by overflow', () => {
  const s = split(DEFAULTS.pay, DEFAULTS.want)
  const start = POTS.reduce((a, p) => a + p.start, 0)
  for (const o of [true, false])
    project(s, o, 60).rows.forEach((r, m) => assert.equal(sum(r), start + saved(s) * m))
})
test('passing money on never makes a pot later', () => {
  const s = split(DEFAULTS.pay, DEFAULTS.want)
  const on = project(s, true, 60), off = project(s, false, 60)
  for (const p of POTS) assert.ok(on.full[p.id] <= off.full[p.id])
})

test('Car gets the whole of both payments the month after Rainy day fills', () => {
  const s = split(DEFAULTS.pay, DEFAULTS.want), { rows, full } = project(s, true, 24), m = full.rainy
  assert.equal(rows[m].car - rows[m - 1].car, 115)
  assert.equal(rows[m + 1].car - rows[m].car, s.car + s.rainy)
})
