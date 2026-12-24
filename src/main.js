import '@fontsource-variable/hanken-grotesk'
import '@fontsource-variable/sofia-sans-extra-condensed'
import './style.css'
import { createScene } from './scene.js'
import { clean, valid, join } from './waitlist.js'
import { LINES, POTS, DEFAULTS, PRIORITY, split, saved, project } from './plan.js'

const $ = (id) => document.getElementById(id)
const money = (n) => '$' + Math.round(n).toLocaleString('en-US')
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const MONTHS = 24, FAR = 60

const now = new Date()
const dateAt = (m, long) => new Date(now.getFullYear(), now.getMonth() + m, 1).toLocaleDateString('en-US', { month: long ? 'long' : 'short', year: 'numeric' })

/* ---------- state ---------- */
const plan = { pay: DEFAULTS.pay, overflow: DEFAULTS.overflow, want: { ...DEFAULTS.want } }
let month = 0, focus = null, scene = null

/* ---------- planner controls ---------- */
$('lines').innerHTML = LINES.map((l, i) => `<div class="ln" data-id="${l.id}" style="--c:${l.color};--i:${i}"><i></i><label for="r-${l.id}">${l.name}</label><b id="o-${l.id}"></b>${
  l.max ? `<input id="r-${l.id}" type="range" min="0" max="${l.max}" step="10" value="${plan.want[l.id]}">` : '<small>Whatever is left</small>'}</div>`).join('')
document.querySelector('label[for=r-everyday]').outerHTML = '<span>Everyday</span>'
$('bars').innerHTML = POTS.map((p, i) => `<div class="pb" id="b-${p.id}" style="--i:${i}"><span>${p.name}</span><span></span><u></u></div>`).join('')
$('ticks').innerHTML = Array.from({ length: MONTHS + 1 }, (_, m) => `<span class="tk ${m % 6 ? 'minor' : m === 0 ? 'first' : m === MONTHS ? 'end' : m === MONTHS / 2 ? '' : 'half'}" style="--p:${m / MONTHS}">${m % 6 ? '' : m ? dateAt(m) : 'Today'}</span>`).join('')

const fill = (el) => el.style.setProperty('--f', ((el.value - el.min) / (el.max - el.min)) * 100 + '%')

$('pay').value = plan.pay
$('pay').oninput = (e) => { plan.pay = +e.target.value; update() }
$('spill').checked = plan.overflow
$('spill').onchange = (e) => { plan.overflow = e.target.checked; update() }
for (const l of LINES) if (l.max) $('r-' + l.id).oninput = (e) => { plan.want[l.id] = +e.target.value; update() }
for (const el of document.querySelectorAll('.ln')) {
  const set = (id) => () => { focus = id; push() }
  el.onpointerenter = set(el.dataset.id)
  el.onpointerleave = set(null)
  el.addEventListener('focusin', set(el.dataset.id))
  el.addEventListener('focusout', set(null))
}
const view = (flat) => {
  scene?.setFlat(flat)
  $('v2').setAttribute('aria-pressed', flat)
  $('v3').setAttribute('aria-pressed', !flat)
}
$('v2').onclick = () => view(true)
$('v3').onclick = () => view(false)

/* ---------- timeline ---------- */
let timer = 0
function stop() { clearInterval(timer); timer = 0; $('play').textContent = 'Play' }
function play() {
  if (timer) return stop()
  if (month >= MONTHS) setMonth(0)
  $('play').textContent = 'Pause'
  timer = setInterval(() => { setMonth(month + 1); if (month >= MONTHS) stop() }, 230)
}
function setMonth(m) { month = m; $('month').value = m; showMonth() }
$('play').onclick = () => { played = true; play() }
$('month').oninput = (e) => { played = true; stop(); setMonth(+e.target.value) }

/* ---------- numbers ---------- */
let amounts, run
const total = (r) => POTS.reduce((a, p) => a + r[p.id], 0)

function push() {
  scene?.setState({ pay: plan.pay, amounts, overflow: plan.overflow, balances: run.rows[month], focus })
}

function update() {
  amounts = split(plan.pay, plan.want)
  run = project(amounts, plan.overflow, FAR)
  const s = saved(amounts)

  $('pay-out').textContent = money(plan.pay)
  fill($('pay'))
  for (const l of LINES) {
    $('o-' + l.id).textContent = money(amounts[l.id])
    const r = $('r-' + l.id)
    if (r) { fill(r); r.setAttribute('aria-valuetext', money(amounts[l.id])) }
  }
  $('rate').textContent = ((s / plan.pay) * 100).toFixed(1) + '%'
  const cut = LINES.filter((l) => l.max && amounts[l.id] < plan.want[l.id]).map((l) => l.name)
  $('note').textContent = cut.length ? `Pay is too short for: ${cut.join(', ')}.` : `${money(s)} goes to savings every month.`

  // Goals reached on the timeline; pots that fill together share a marker
  const by = {}
  for (const p of POTS) { const m = run.full[p.id]; if (m > 0 && m <= MONTHS) (by[m] ??= []).push(p.name) }
  let lastEnd = -1
  $('marks').innerHTML = Object.entries(by).map(([m, n]) => {
    const near = m / MONTHS - lastEnd < 0.1
    lastEnd = m / MONTHS
    return `<span class="mk" style="--p:${m / MONTHS}">${near ? '&nbsp;' : n.join(' + ')}</span>`
  }).join('')

  story()
  showMonth()
}

function showMonth() {
  const row = run.rows[month]
  fill($('month'))
  const label = month ? dateAt(month, true) : 'Today'
  $('month').setAttribute('aria-valuetext', label)
  $('when').textContent = `${label}: ${money(total(row))} saved`
  for (const p of POTS) {
    const b = $('b-' + p.id)
    b.children[1].textContent = `${money(row[p.id])} of ${money(p.goal)}`
    b.style.setProperty('--w', clamp(row[p.id] / p.goal) * 100 + '%')
  }
  drawLine()
  push()
}

function drawLine() {
  const svg = $('line'), w = svg.clientWidth, h = svg.clientHeight
  if (!w || !h) return
  const v = run.rows.slice(0, MONTHS + 1).map(total)
  const lo = v[0], hi = Math.max(v[MONTHS], lo + 1)
  const X = (m) => 6 + (m / MONTHS) * (w - 12), Y = (n) => h - 22 - ((n - lo) / (hi - lo)) * (h - 50)
  const pts = v.map((n, m) => `${X(m).toFixed(1)},${Y(n).toFixed(1)}`)
  const x = X(month), y = Y(v[month])
  const start = x < 90, anchor = start ? 'start' : 'end' // the line only rises, so above-left is clear, or below-right near the start
  svg.lastElementChild.id === 'line-t' || svg.querySelector('g').remove()
  svg.insertAdjacentHTML('beforeend', `<g><defs><linearGradient id="lg" x2="0" y2="1"><stop stop-color="#f2bb48" stop-opacity=".42"/><stop offset="1" stop-color="#f2bb48" stop-opacity="0"/></linearGradient></defs>
    <path d="M${X(0)},${h - 22}L${pts.join('L')}L${X(MONTHS)},${h - 22}Z" fill="url(#lg)"/>
    <path d="M${X(0)},${h - 22}H${X(MONTHS)}" stroke="#ffffff33"/>
    <polyline points="${pts.join(' ')}" fill="none" stroke="#f2bb48" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M${x},${y}V${h - 22}" stroke="#fff" stroke-opacity=".5"/><circle cx="${x}" cy="${y}" r="5.5" fill="#fff"/>
    <text x="${start ? x + 24 : Math.min(w, x + 4)}" y="${start ? y - 5 : y - 14}" text-anchor="${anchor}" style="fill:#fff;font-weight:600;font-size:15px">${money(v[month])}</text>
    <text x="6" y="${h - 3}">Today</text><text x="${w - 6}" y="${h - 3}" text-anchor="end">${dateAt(MONTHS)}</text></g>`)
}

/* ---------- the sections under the planner ---------- */
function story() {
  const on = project(amounts, true, FAR).full, off = project(amounts, false, FAR).full
  const gain = (off.home ?? FAR) - (on.home ?? FAR)
  $('of-h').textContent = on.home === undefined ? 'Send more to savings and overflow does the rest.'
    : off.home === undefined ? `Overflow fills Home by ${dateAt(on.home, true)}.`
    : gain > 0 ? `Overflow fills Home ${gain} month${gain > 1 ? 's' : ''} sooner.` : 'Every pot in line, none left waiting.'
  const span = Math.max(12, ...Object.values(on), ...Object.values(off))
  const bar = (m, c) => `<p class="${c} ${m === undefined ? 'never' : ''}" style="--w:${m === undefined ? 1 : m / span}">${m === undefined ? 'Not in 5 years' : m ? dateAt(m) : 'Already full'}</p>`
  $('race').innerHTML = POTS.map((p) => `<div class="rc"><h3>${p.name}</h3><div>${bar(on[p.id], 'on')}${bar(off[p.id], 'off')}</div></div>`).join('')

  const order = [...PRIORITY, 'everyday'].map((id) => LINES.find((l) => l.id === id))
  const segs = (a, m) => order.filter((l) => a[l.id] > 0).map((l) => `<div class="sg" style="--v:${a[l.id]};--m:${m};--c:${l.color}"><i></i><span>${l.name}<b>${money(a[l.id])}</b></span></div>`).join('')
  const lean = Math.round((plan.pay * 0.62) / 50) * 50, short = split(lean, plan.want)
  $('n-pay').textContent = money(plan.pay)
  $('s-pay').textContent = money(lean)
  $('n-bar').innerHTML = segs(amounts, plan.pay)
  $('s-bar').innerHTML = segs(short, plan.pay)
  $('s-bar').style.width = innerWidth > 560 ? (lean / plan.pay) * 100 + '%' : ''
  const lost = [...order].reverse().filter((l) => l.max && short[l.id] < plan.want[l.id])
  $('s-note').textContent = lost.length
    ? `Everyday money goes first, then ${lost.map((l) => `${l.name} (${money(short[l.id])} of ${money(plan.want[l.id])})`).join(', ')}.`
    : 'Even here, every line is paid in full. Only everyday money shrinks.'

  const s = saved(amounts), fulls = POTS.map((p) => run.full[p.id])
  const all = fulls.every((m) => m !== undefined) ? Math.max(...fulls) : null
  $('end-h').textContent = !s ? 'Open one line and your first pot starts filling.'
    : all !== null ? `${money(s)} a month fills all four pots by ${dateAt(all, true)}.`
    : `${money(s)} a month puts ${money(total(run.rows[MONTHS]))} in your pots by ${dateAt(MONTHS, true)}.`
}

$('copy').onclick = async () => {
  const text = [`My split of ${money(plan.pay)} a month`, ...LINES.map((l) => `${l.name}: ${money(amounts[l.id])}`), '',
    ...POTS.map((p) => `${p.name} pot, ${money(p.goal)}: ${run.full[p.id] === undefined ? 'not in 5 years' : run.full[p.id] ? dateAt(run.full[p.id], true) : 'already full'}`)].join('\n')
  let ok = true
  try { await navigator.clipboard.writeText(text) } catch { ok = false }
  $('copy').textContent = ok ? 'Copied' : 'Copying was blocked'
  setTimeout(() => { $('copy').textContent = 'Copy my plan' }, 1800)
}

/* ---------- waitlist ---------- */
$('wait').onsubmit = async (e) => {
  e.preventDefault()
  const box = $('email'), go = $('wait-go'), email = clean(box.value)
  const say = (text, bad) => {
    $('wait-msg').textContent = text
    box.setAttribute('aria-invalid', bad)
  }
  if (!valid(email)) {
    say(email ? 'That address looks incomplete. Check it and try again.' : 'Enter your email address first.', true)
    return box.focus()
  }
  go.disabled = true
  go.textContent = 'Joining…'
  const res = await join(email)
  go.disabled = false
  go.textContent = 'Join the waitlist'
  say(res.message, false)
  if (res.ok) $('wait').classList.add('joined')
}

/* ---------- scene, scroll and layout ---------- */
const root = document.documentElement, stage = $('stage'), film = $('film'), hud = $('hud')
const caps = [...document.querySelectorAll('.cap')].map((el) => ({ el, from: +el.dataset.from, to: +el.dataset.to }))
const wideQ = matchMedia('(min-width:1080px) and (min-height:660px)')
let wide = false, played = false

try { scene = createScene($('gl'), { reduced }) } catch (err) { console.warn('3D is unavailable, showing the planner only.', err); root.classList.add('nogl') }

function layout() {
  wide = wideQ.matches && !!scene
  root.classList.toggle('wide', wide)
  const home = wide ? stage : $('flow')
  if (hud.parentElement !== home) home.append(hud)
  if (!wide) hud.inert = false
  if (scene) {
    const a = stage.getBoundingClientRect(), b = hud.querySelector('.view').getBoundingClientRect()
    scene.resize(a.width, a.height, wide ? { x: (b.left - a.left) / a.width, y: (b.top - a.top + 44) / a.height, w: b.width / a.width, h: (b.height - 52) / a.height } : null)
  }
  if (run) { story(); drawLine() }
}
addEventListener('resize', layout)
wideQ.addEventListener('change', layout)

// On narrow screens "Build your split" goes to the planner in the page
document.querySelectorAll('a[href="#plan"]').forEach((a) => a.addEventListener('click', (e) => {
  if (!wide) { e.preventDefault(); $('flow').scrollIntoView() }
}))

const target = () => clamp(-film.getBoundingClientRect().top / (film.offsetHeight - stage.offsetHeight))
let pos = 0, intro = 0, last = 0, seen = true, arrived = null
new IntersectionObserver(([e]) => { seen = e.isIntersecting }).observe(stage)

const STOPS = [0, 0.2, 0.36, 0.53, 1]
function tick(t) {
  requestAnimationFrame(tick)
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016)
  last = t
  if (!seen) return
  const to = target()
  if (reduced) { pos = STOPS.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a)); intro = 1 }
  else {
    pos += (to - pos) * (1 - Math.exp(-dt * 6))
    if (Math.abs(to - pos) < 0.0002) pos = to
    intro = pos > 0.05 ? Math.min(1, intro + dt * 1.2) : Math.min(1, intro + dt / 3.4)
  }
  for (const c of caps) c.el.classList.toggle('on', pos >= c.from && pos < c.to)
  root.classList.toggle('moved', pos > 0.015)
  const done = pos > 0.74
  if (done !== arrived) {
    arrived = done
    stage.classList.toggle('done', done)
    if (wide) hud.inert = !done
    if (done && !played && !reduced) { played = true; setTimeout(() => { if (!timer && month === 0) play() }, 1500) }
  }
  scene.render(intro, pos, dt, t / 1000)
}

if (scene) addEventListener('pointermove', (e) => scene.point(e.clientX / innerWidth - 0.5, 0.5 - e.clientY / innerHeight), { passive: true })
layout()
update()
if (scene) requestAnimationFrame(tick)
else caps[0].el.classList.add('on')
document.fonts.load('600 40px "Hanken Grotesk Variable"').then(() => scene?.refresh())
