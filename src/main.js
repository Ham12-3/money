import '@fontsource-variable/hepta-slab'
import '@fontsource-variable/archivo'
import './style.css'
import { createScene } from './scene.js'
import { clean, valid, join } from './waitlist.js'
import { LINES, POTS, DEFAULTS, PRIORITY, split, saved, project } from './plan.js'

const $ = (id) => document.getElementById(id)
const money = (n) => '$' + Math.round(n).toLocaleString('en-US')
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const MONTHS = 24, FAR = 60, EVERY = 3

const now = new Date()
const dateAt = (m, long) => new Date(now.getFullYear(), now.getMonth() + m, 1).toLocaleDateString('en-US', { month: long ? 'long' : 'short', year: 'numeric' })
const months = (n) => `${n} month${n === 1 ? '' : 's'}`

const plan = { pay: DEFAULTS.pay, overflow: DEFAULTS.overflow, want: { ...DEFAULTS.want } }
let month = 0, scene = null, amounts, run
// Rows are listed in the order they are paid
const ORDER = [...PRIORITY, 'everyday'].map((id) => LINES.find((l) => l.id === id))

/* ---------- planner markup ---------- */
$('lines').innerHTML = ORDER.map((l, i) => l.max
  ? `<div class="ln ${l.pot ? 'saved' : ''}" style="--i:${i + 1}"><label for="r-${l.id}">${l.name}</label><b id="o-${l.id}"></b><input id="r-${l.id}" type="range" min="0" max="${l.max}" step="10" value="${plan.want[l.id]}"></div>`
  : `<div class="ln" style="--i:${i + 1}"><span>${l.name}</span><b id="o-${l.id}"></b><small>Whatever remains</small></div>`).join('')
const head = document.querySelector('.book thead tr'), body = document.querySelector('.book tbody')
head.insertAdjacentHTML('beforeend', POTS.map((p) => `<th scope="col">${p.name === 'Rainy day' ? 'Rainy' : p.name}</th>`).join(''))
document.querySelector('.book tfoot tr').insertAdjacentHTML('beforeend', POTS.map((p) => `<td>${p.goal.toLocaleString('en-US')}</td>`).join(''))
body.innerHTML = Array.from({ length: MONTHS / EVERY + 1 }, (_, i) => `<tr><th scope="row">${i ? dateAt(i * EVERY) : 'Today'}</th>${'<td></td>'.repeat(POTS.length)}</tr>`).join('')
$('ticks').innerHTML = Array.from({ length: MONTHS + 1 }, (_, m) => `<span class="tk ${m % 6 ? 'minor' : m === 0 ? 'first' : m === MONTHS ? 'end' : m === MONTHS / 2 ? '' : 'half'}" style="--p:${m / MONTHS}">${m % 6 ? '' : m ? dateAt(m) : 'Today'}</span>`).join('')

const fill = (el) => el.style.setProperty('--f', ((el.value - el.min) / (el.max - el.min)) * 100 + '%')
const setPay = (n) => { plan.pay = clamp(Math.round(n / 50) * 50, 1200, 9000); update() }

$('pay').oninput = (e) => setPay(+e.target.value)
$('spill').checked = plan.overflow
$('spill').onchange = (e) => { plan.overflow = e.target.checked; update() }
for (const l of LINES) if (l.max) $('r-' + l.id).oninput = (e) => { plan.want[l.id] = +e.target.value; update() }

/* ---------- pay, typed straight into the hero ---------- */
const typed = () => +$('hero-pay').value.replace(/\D/g, '')
$('hero-pay').oninput = () => { const n = typed(); if (n >= 1200 && n <= 9000) setPay(n) }
$('hero-pay').onchange = () => { if (typed()) setPay(typed()); $('hero-pay').value = plan.pay.toLocaleString('en-US') }
$('hero-form').onsubmit = (e) => { e.preventDefault(); $('hero-pay').blur(); toPlanner() }

/* ---------- timeline ---------- */
let timer = 0, played = false
function stop() { clearInterval(timer); timer = 0; $('play').textContent = 'Play' }
function play() {
  if (timer) return stop()
  if (month >= MONTHS) setMonth(0)
  $('play').textContent = 'Pause'
  timer = setInterval(() => { setMonth(month + 1); if (month >= MONTHS) stop() }, 260)
}
function setMonth(m) { month = m; $('month').value = m; showMonth() }
$('play').onclick = () => { played = true; play() }
$('month').oninput = (e) => { played = true; stop(); setMonth(+e.target.value) }

/* ---------- numbers ---------- */
const total = (r) => POTS.reduce((a, p) => a + r[p.id], 0)

function update() {
  amounts = split(plan.pay, plan.want)
  run = project(amounts, plan.overflow, FAR)
  const s = saved(amounts)
  $('pay').value = plan.pay
  fill($('pay'))
  $('pay-out').textContent = money(plan.pay)
  if (document.activeElement !== $('hero-pay')) $('hero-pay').value = plan.pay.toLocaleString('en-US')
  $('hero-out').textContent = `${money(s)} of that goes to savings, which is ${Math.round((s / plan.pay) * 100)}%.`
  for (const l of LINES) {
    const r = $('r-' + l.id), got = amounts[l.id], short = r && got < plan.want[l.id]
    $('o-' + l.id).innerHTML = (short ? `<s>${money(plan.want[l.id])}</s>` : '') + money(got)
    if (r) { fill(r); r.setAttribute('aria-valuetext', money(got)) }
  }
  $('note').textContent = `${money(s)} saved from each ${money(plan.pay)}`

  // Pots that fill in the same month, or too close to print side by side, share one label
  const by = []
  for (const p of [...POTS].sort((a, b) => run.full[a.id] - run.full[b.id])) {
    const m = run.full[p.id]
    if (!(m > 0 && m <= MONTHS)) continue
    const last = by.at(-1)
    if (last && m - last.m < 4) last.names.push(p.name)
    else by.push({ m, names: [p.name] })
  }
  $('marks').innerHTML = by.map(({ m, names }) => `<span class="mk ${m > MONTHS - 3 ? 'end' : ''}" style="--p:${m / MONTHS}">${names.join(', ')} full</span>`).join('')
  story()
  showMonth()
}

function showMonth() {
  const label = month ? dateAt(month, true) : 'Today'
  $('month').setAttribute('aria-valuetext', label)
  $('when').textContent = month ? `In your pots by ${label}` : 'In your pots today'
  $('sum').textContent = money(total(run.rows[month]))
  // The passbook prints a line each quarter as the months pass
  ;[...body.rows].forEach((tr, i) => {
    const m = i * EVERY
    tr.className = m > month ? 'next' : ''
    POTS.forEach((p, c) => {
      const td = tr.cells[c + 1], v = run.rows[m][p.id]
      td.textContent = m > month ? '' : v.toLocaleString('en-US')
      td.className = m <= month && v >= p.goal ? 'full' : ''
    })
  })
  scene?.setState({ pay: plan.pay, amounts, overflow: plan.overflow, balances: run.rows[month] })
}

/* ---------- words and charts that follow the plan ---------- */
function story() {
  const on = project(amounts, true, FAR).full, off = project(amounts, false, FAR).full
  const gain = (off.home ?? FAR) - (on.home ?? FAR), known = on.home !== undefined
  const when = (m) => (m === undefined ? 'more than five years away' : dateAt(m, true))

  $('c1').textContent = `Rainy day gets ${money(amounts.rainy)} a month`
  $('c2').textContent = 'Once it’s full, its money goes to Car'
  $('c2p').textContent = on.rainy === undefined ? 'The dashed line is the way through. Nothing runs along it until Rainy day reaches its goal.'
    : `Rainy day reaches $3,000 in ${when(on.rainy)}. After that its ${money(amounts.rainy)} takes the dashed line without you touching it.`
  $('c3').textContent = 'Home is last in line and catches the rest'
  $('c3p').textContent = !known ? 'Send a little more to savings and a finish date will show here.'
    : `That fills it in ${when(on.home)}` + (off.home === undefined ? '. Alone, it would take more than five years.' : gain > 0 ? `, ${months(gain)} sooner than it would manage alone.` : '.')

  $('of-h').textContent = !known ? 'Save a little more each month and Home gets a finish date'
    : off.home === undefined ? `Passing money along fills Home by ${when(on.home)}`
    : gain > 0 ? `Passing money along fills Home ${months(gain)} sooner` : 'Here every pot fills on its own line'
  const span = Math.max(12, ...Object.values(on), ...Object.values(off))
  const bar = (m, c) => `<p class="${c} ${m === undefined ? 'never' : ''}" style="--w:${m === undefined ? 1 : m / span}">${m === undefined ? 'Over 5 years' : m ? dateAt(m) : 'Already full'}</p>`
  $('race').innerHTML = POTS.map((p) => `<div class="rc"><h3>${p.name}</h3><div>${bar(on[p.id], 'on')}${bar(off[p.id], 'off')}</div></div>`).join('')

  const lean = Math.round((plan.pay * 0.62) / 50) * 50, short = split(lean, plan.want)
  const slip = (a) => ORDER.map((l) => `<div class="sg ${a[l.id] ? (l.pot ? 'save' : '') : 'gone'}" style="--v:${a[l.id]}"><span>${l.name}</span><b>${money(a[l.id])}</b></div>`).join('')
  document.documentElement.style.setProperty('--px', 470 / plan.pay + 'px')
  $('n-pay').textContent = money(plan.pay)
  $('s-pay').textContent = money(lean)
  $('n-bar').innerHTML = slip(amounts)
  $('s-bar').innerHTML = slip(short)
  $('s-h').textContent = short.rent >= amounts.rent ? 'In a thin month, rent still goes out in full' : 'In a thin month, rent comes before everything else'
  const lost = [...ORDER].reverse().filter((l) => l.max && short[l.id] < amounts[l.id])
  $('s-note').textContent = lost.length
    ? `On ${money(lean)}, ${lost.map((l) => (short[l.id] ? `${l.name} gets ${money(short[l.id])} instead of ${money(amounts[l.id])}` : `${l.name} waits until next month`)).join(' and ')}.`
    : `On ${money(lean)}, every line is still paid in full.`

  const s = saved(amounts), fulls = POTS.map((p) => run.full[p.id])
  const all = fulls.every((m) => m !== undefined) ? Math.max(...fulls) : null
  $('end-h').textContent = !s ? `Nothing is left to save from ${money(plan.pay)} yet`
    : all !== null ? `${money(s)} a month fills all four pots by ${dateAt(all, true)}`
    : `${money(s)} a month puts ${money(total(run.rows[MONTHS]))} in your pots by ${dateAt(MONTHS, true)}`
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
const wideQ = matchMedia('(min-width:1080px) and (min-height:640px)')
let wide = false

try { scene = createScene($('gl'), { reduced }) } catch (err) { console.warn('3D is unavailable, showing the planner only.', err); root.classList.add('nogl') }

function layout() {
  wide = wideQ.matches && !!scene
  root.classList.toggle('wide', wide)
  const home = wide ? stage : $('flow')
  if (hud.parentElement !== home) home.append(hud)
  hud.inert = wide && !stage.classList.contains('done')
  if (!scene) return
  const a = stage.getBoundingClientRect(), b = hud.querySelector('.view').getBoundingClientRect()
  scene.resize(a.width, a.height, wide ? { x: (b.left - a.left) / a.width, y: (b.top - a.top) / a.height, w: b.width / a.width, h: b.height / a.height } : null)
}
addEventListener('resize', layout)
wideQ.addEventListener('change', layout)

function toPlanner() { (wide ? $('plan') : $('flow')).scrollIntoView() }
document.querySelectorAll('a[href="#plan"]').forEach((a) => a.addEventListener('click', (e) => {
  if (!wide) { e.preventDefault(); toPlanner() }
}))

const target = () => clamp(-film.getBoundingClientRect().top / (film.offsetHeight - stage.offsetHeight))
let pos = 0, intro = 0, last = 0, seen = true, arrived = null
new IntersectionObserver(([e]) => { seen = e.isIntersecting }).observe(stage)

const STOPS = [0, 0.2, 0.37, 0.55, 1]
function tick(t) {
  requestAnimationFrame(tick)
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016)
  last = t
  if (!seen) return
  const to = target()
  if (reduced) { pos = STOPS.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a)); intro = 1 }
  else {
    pos += (to - pos) * (1 - Math.exp(-dt * 7))
    if (Math.abs(to - pos) < 0.0002) pos = to
    intro = Math.min(1, intro + dt * (pos > 0.04 ? 1.4 : 0.42))
  }
  for (const c of caps) c.el.classList.toggle('on', pos >= c.from && pos < c.to)
  const done = pos > 0.74
  if (done !== arrived) {
    arrived = done
    stage.classList.toggle('done', done)
    if (wide) hud.inert = !done
    if (done && !played && !reduced) { played = true; setTimeout(() => { if (!timer && month === 0) play() }, 1400) }
  }
  scene.render(intro, pos, dt, t / 1000)
}

layout()
update()
if (scene) requestAnimationFrame(tick)
else caps[0].el.classList.add('on')
document.fonts.load('700 40px "Hepta Slab Variable"').then(() => scene?.refresh())
