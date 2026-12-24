import test from 'node:test'
import assert from 'node:assert/strict'
import { clean, valid, join } from './waitlist.js'

test('accepts real addresses and rejects broken ones', () => {
  for (const ok of ['a@b.co', 'first.last+tag@mail.example.com']) assert.ok(valid(ok), ok)
  for (const bad of ['', 'a', 'a@b', 'a@b.', 'a b@c.com', '@c.com', 'a@@c.com']) assert.ok(!valid(bad), bad)
  assert.equal(clean('  Me@Example.COM '), 'me@example.com')
})
test('never claims success without somewhere to save', async () => {
  assert.equal((await join('a@b.co', '', () => assert.fail('must not send'))).ok, false)
})
test('reports success only when the server accepts', async () => {
  let sent
  const ok = await join('a@b.co', 'https://x.test', async (u, o) => { sent = JSON.parse(o.body); return { ok: true } })
  assert.equal(ok.ok, true)
  assert.deepEqual(sent, { email: 'a@b.co' })
  assert.equal((await join('a@b.co', 'https://x.test', async () => ({ ok: false }))).ok, false)
  assert.equal((await join('a@b.co', 'https://x.test', async () => { throw new Error('offline') })).ok, false)
})
