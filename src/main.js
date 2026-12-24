import '@fontsource-variable/schibsted-grotesk'
import './style.css'
import rainy from './photos/rainy-window.jpg'
import car from './photos/red-hatchback.jpg'
import trip from './photos/lisbon-trams.jpg'
import home from './photos/front-doors.jpg'
import { clean, valid, join } from './waitlist.js'
import { POTS, DEFAULTS, split, saved, project } from './plan.js'

const $ = (id) => document.getElementById(id)
const money = (n) => '£' + Math.round(n).toLocaleString('en-GB')
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const mix = (a, b, t) => a + (b - a) * t
const ease = (t) => t * t * (3 - 2 * t)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const MONTHS = 24, FAR = 60

// at: which part of the photo to keep when it is cropped. ratio: width to height in a row.
const PHOTO = {
  rainy: { src: rainy, at: '62% 40%', ratio: 0.8 },
  car: { src: car, at: '34% 60%', ratio: 1.3 },
  trip: { src: trip, at: '55% 75%', ratio: 0.8 },
  home: { src: home, at: '60% 62%', ratio: 0.8 },
}

const now = new Date()
const dateAt = (m) => new Date(now.getFullYear(), now.getMonth() + m, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
// Next month's last weekday
const payday = (() => {
  const d = new Date(now.getFullYear(), now.getMonth() + 2, 0)
  while (d.getDay() % 6 === 0) d.setDate(d.getDate() - 1)
  return d.toLocaleDateString('en-GB', { weekday: 'long', month: 'long', day: 'numeric' })
})()

const plan = { pay: DEFAULTS.pay, overflow: DEFAULTS.overflow, want: { ...DEFAULTS.want } }
let month = MONTHS / 2, amounts, run, off

/* ---------- markup ---------- */
const pic = (id) => `<div class="pic" style="--at:${PHOTO[id].at}"><img src="${PHOTO[id].src}" alt=""><img src="${PHOTO[id].src}" alt=""></div>`
$('scene').innerHTML = POTS.map((p) => `<figure class="pot" data-id="${p.id}">${pic(p.id)}<figcaption><b>${p.name}</b><span></span></figcaption></figure>`).join('') + '<div class="tag"></div>'

const FIXED = [['pay', 'Pay', 1200, 9000], ['rent', 'Rent', 0, 3000], ['bills', 'Bills', 0, 1200], ['everyday', 'Always leave me at least', 0, 2500]]
const slider = ([id, name, min, max]) => `<div class="row"><label for="r-${id}">${name}</label><output id="o-${id}" for="r-${id}"></output><input id="r-${id}" type="range" min="${min}" max="${max}" step="1"></div>`
$('fixed').innerHTML = FIXED.slice(0, 3).map(slider).join('') + '<div class="row"><span>Into your pots</span><output id="into"></output></div>'
$('floor').innerHTML = slider(FIXED[3])
$('pots').innerHTML = POTS.map((p) => `<div class="pc"><div class="slot" data-id="${p.id}">${pic(p.id)}</div><div><h3><label for="r-${p.id}">${p.name}</label><span><output id="o-${p.id}" for="r-${p.id}"></output> a month</span></h3><input id="r-${p.id}" type="range" min="0" max="${p.max}" step="5"><small id="b-${p.id}"></small><small id="f-${p.id}"></small></div></div>`).join('')
$('mid').textContent = dateAt(MONTHS / 2)
$('end').textContent = dateAt(MONTHS)

for (const el of document.querySelectorAll('#fixed input, #floor input, #pots input')) {
  const id = el.id.slice(2)
  el.step = id === 'pay' || id === 'rent' ? 5 : el.step
  el.value = id === 'pay' ? plan.pay : plan.want[id]
  el.oninput = () => { if (id === 'pay') plan.pay = +el.value; else plan.want[id] = +el.value; update() }
}
$('spill').checked = plan.overflow
$('spill').onchange = (e) => { plan.overflow = e.target.checked; update() }
$('month').oninput = (e) => { month = +e.target.value; showMonth() }

/* ---------- numbers and words ---------- */
const level = (v, goal) => (v >= goal ? `${money(v)}, full` : `${money(v)} of ${money(goal)}`)
const total = (r) => POTS.reduce((a, p) => a + r[p.id], 0)
const when = (m) => (m === undefined ? null : m ? dateAt(m) : 'today')

function update() {
  amounts = split(plan.pay, plan.want)
  run = project(amounts, plan.overflow, FAR)
  off = project(amounts, false, FAR)
  $('o-pay').textContent = money(plan.pay)
  for (const id of ['rent', 'bills', 'everyday', ...POTS.map((p) => p.id)]) {
    const want = plan.want[id], got = Math.min(want, amounts[id])
    $('o-' + id).innerHTML = (got < want ? `<s>${money(want)}</s>` : '') + money(got)
    $('r-' + id).setAttribute('aria-valuetext', money(got))
  }
  $('rest').textContent = money(amounts.everyday)
  $('into').textContent = money(saved(amounts))
  story()
  phones()
  showMonth()
}

function showMonth() {
  $('month').value = month
  $('month').setAttribute('aria-valuetext', month ? dateAt(month) : 'Today')
  $('sum').textContent = `${money(total(run.rows[month]))} in all four pots ${month ? 'by ' + dateAt(month) : 'today'}`
  for (const p of POTS) {
    const v = run.rows[month][p.id]
    const m = run.full[p.id], helped = plan.overflow && m < (off.full[p.id] ?? Infinity)
    $('b-' + p.id).textContent = v >= p.goal ? money(v) : level(v, p.goal)
    $('f-' + p.id).textContent = m === undefined ? (run.rows[FAR][p.id] > p.start ? 'More than five years away' : 'Nothing going in yet')
      : !m ? 'Full already' : `Full in ${dateAt(m)}` + (helped && m > month ? ', helped by the full pots' : '')
    document.querySelector(`.slot[data-id=${p.id}]`).style.setProperty('--f', clamp(v / p.goal))
  }
}

function story() {
  const [r, c, , h] = POTS, f = run.full
  const cap = (n, a, b) => { $('cap' + n).children[0].textContent = a; $('cap' + n).children[1].textContent = b }
  cap(1, amounts.rainy ? `${money(amounts.rainy)} a month goes into Rainy day` : 'Rainy day is waiting for its first payment',
    `It’s for the week the boiler breaks. It starts with ${money(r.start)} and the goal is ${money(r.goal)}` + (f.rainy ? `, so it should be full in ${dateAt(f.rainy)}.` : '.'))
  const boost = amounts.car + amounts.rainy
  if (!plan.overflow) cap(2, `Car gets ${money(amounts.car)} a month`, 'You’ve turned off passing money on, so Rainy day keeps collecting after it’s full and Car fills on its own.')
  else cap(2, 'When Rainy day is full, its money goes to Car', f.rainy === undefined || f.car <= f.rainy + 1 ? 'You don’t have to set anything up. It starts when Rainy day reaches its goal.'
    : // Rainy day's last payment is only partly spare, so the full amount starts a month later
      `From ${dateAt(f.rainy + 1)} Car gets ${money(boost)} a month instead of ${money(amounts.car)}, and you don’t have to remember to change it.`)
  const alone = off.full.home, on = f.home
  cap(3, on === undefined ? 'Home takes the longest' : `Home fills in ${dateAt(on)}`,
    on === undefined ? 'With these amounts it’s more than five years away. Try moving a little more into it.'
      : !plan.overflow || alone === on ? `That’s ${money(h.goal)}, saved a bit at a time.`
        : `Once the pots above it are full, their money comes here too. ${alone === undefined ? 'With only its own payments it would take more than five years.' : `With only its own ${money(amounts.home)} a month it would take until ${dateAt(alone)}.`}`)
}

const BAR = '<div class="bar"><span>9:02</span><i></i><svg width="24" height="12" viewBox="0 0 24 12"><rect x=".5" y=".5" width="20" height="11" rx="3" fill="none" stroke="currentColor"/><rect x="2.5" y="2.5" width="13" height="7" rx="1.4" fill="currentColor"/><path d="M22 4v4" stroke="currentColor" stroke-width="1.6"/></svg></div>'
function phones() {
  const lean = Math.round((plan.pay * 0.754) / 5) * 5, short = split(lean, plan.want)
  const screen = (pay, a, usual) => `${BAR}<h3>${payday}</h3><div class="amt">${money(pay)}</div>` +
    [['rent', 'Rent'], ['bills', 'Bills']].map(([id, name]) => `<div class="li plain"><b>${name}</b><span>${money(a[id])}</span></div>`).join('') +
    POTS.map((p) => {
      const got = a[p.id], was = usual[p.id]
      const note = !was ? '' : !got ? 'Skipped this month' : got < was ? `${money(was)} usually` : ''
      return `<div class="li ${got ? '' : 'out'}"><i style="background-image:url(${PHOTO[p.id].src});background-position:${PHOTO[p.id].at}"></i><span><b>${p.name}</b>${note ? `<small>${note}</small>` : ''}</span><span>${money(got)}</span></div>`
    }).join('') + `<div class="li plain keep"><span><b>Left to spend</b><small>Food, travel, everything else</small></span><b>${money(a.everyday)}</b></div><div class="tabs"><b>Payday</b><span>Pots</span><span>Settings</span></div>`
  $('ph1').innerHTML = screen(plan.pay, amounts, amounts)
  $('ph2').innerHTML = screen(lean, short, amounts)
  $('thin').textContent = short.everyday >= plan.want.everyday
    ? `The second screen is a ${money(lean)} month, with ${money(short.everyday)} still there to spend.`
    : `The second screen is a ${money(lean)} month. It doesn’t stretch to your full ${money(plan.want.everyday)}, so the pots get nothing until your pay is back up.`
}

$('copy').onclick = async (e) => {
  const lines = [['Rent', amounts.rent], ['Bills', amounts.bills], ...POTS.map((p) => [p.name, amounts[p.id]]), ['Left to spend', amounts.everyday]]
  const text = [`My plan for ${money(plan.pay)} a month`, ...lines.map(([n, v]) => `${n}: ${money(v)}`), '',
    ...POTS.map((p) => `${p.name}, ${money(p.goal)}: ${when(run.full[p.id]) || 'more than five years'}`)].join('\n')
  const b = e.currentTarget
  try { await navigator.clipboard.writeText(text); b.textContent = 'Copied' } catch { b.textContent = 'Couldn’t copy' }
  setTimeout(() => { b.textContent = 'Copy my plan' }, 2000)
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

/* ---------- the scroll scene ---------- */
const root = document.documentElement, stage = $('stage'), film = $('film'), hud = $('hud')
const pots = [...document.querySelectorAll('.pot')].map((el) => ({ el, id: el.dataset.id, ratio: PHOTO[el.dataset.id].ratio, text: el.querySelector('span'), label: el.querySelector('figcaption') }))
const tag = document.querySelector('.tag')
const wideQ = matchMedia('(min-width:1080px) and (min-height:640px)')
let wide = false, shots = [], W = 0, H = 0

// A row of photos, h tall, with the left edge of photo n at x
function row(n, x, y, h, gap, edge, max = Infinity) {
  const ws = pots.map((p) => Math.min(p.ratio * h, max)), at = ws.map((_, i) => ws.slice(0, i).reduce((a, w) => a + w + gap, 0))
  // Photos already dealt with wait just out of sight on the left
  return pots.map((p, i) => ({ x: i < n ? Math.min(x + at[i] - at[n], edge - ws[i] - 40) : x + at[i] - at[n], y, w: ws[i], h, cap: 1 }))
}

function layout() {
  wide = wideQ.matches
  root.classList.toggle('wide', wide)
  const parent = wide ? stage : $('flow')
  if (hud.parentElement !== parent) parent.append(hud)
  hud.inert = wide && !stage.classList.contains('done')
  W = stage.clientWidth; H = stage.clientHeight
  const pad = parseFloat(getComputedStyle($('hero')).left), top = $('hero').offsetTop + $('hero').offsetHeight + 28
  let first, close, last, cut = 0
  if (wide) {
    const gap = 18, sum = pots.reduce((a, p) => a + p.ratio, 0), h = H - top - 62
    let x = pad
    first = pots.map((p) => { const w = ((W - pad * 2 - gap * 3) * p.ratio) / sum, r = { x, y: top, w, h, cap: 1 }; x += w + gap; return r })
    cut = W * 0.38
    const ch = Math.min(H * 0.68, 640)
    close = [0, 1, 3].map((n) => row(n, cut + 24, (H - ch) / 2 + 14, ch, 36, cut))
    close[2][3].w = W - pad - close[2][3].x // Home is the last one, so it takes the whole space
    const s = stage.getBoundingClientRect()
    last = pots.map((p) => { const r = hud.querySelector(`.slot[data-id=${p.id}]`).getBoundingClientRect(); return { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height, cap: 0 } })
  } else {
    first = row(0, pad, top, Math.max(200, Math.min(H - top - 76, 460)), 14, 0)
    const y = Math.max(...[1, 2, 3].map((n) => $('cap' + n).offsetTop + $('cap' + n).offsetHeight)) + 22
    const max = W - pad * 2, ch = Math.min(H - y - 104, max / 0.8, 520)
    close = [0, 1, 3].map((n) => row(n, (W - Math.min(max, pots[n].ratio * ch)) / 2, y, ch, 22, 0, max))
    const y4 = $('cap4').offsetTop + $('cap4').offsetHeight + 20, gw = Math.min(W - pad * 2, 560), w = (gw - 14) / 2, h = (H - y4 - 14 - 2 * 62) / 2
    last = pots.map((_, i) => ({ x: (W - gw) / 2 + (i % 2) * (w + 14), y: y4 + (i > 1 ? h + 70 : 0), w, h, cap: 1 }))
  }
  shots = [[0, first, 0], [0.05, first, 0], [0.15, close[0], cut], [0.3, close[0], cut], [0.42, close[1], cut], [0.54, close[1], cut], [0.65, close[2], cut], [0.77, close[2], cut], [0.9, last, 0], [1, last, 0]]
}
addEventListener('resize', layout)
wideQ.addEventListener('change', layout)

// Scrolling is also time: two years pass between the first close-up and the last
function monthAt(p) {
  const a = Math.min(run.full.rainy ?? MONTHS, MONTHS), b = Math.max(a, Math.min(run.full.car ?? MONTHS, MONTHS))
  const keys = [[0.13, 0], [0.28, a], [0.4, a], [0.55, b], [0.65, b], [0.78, MONTHS]]
  if (p <= keys[0][0]) return 0
  for (let i = 1; i < keys.length; i++) if (p < keys[i][0]) return mix(keys[i - 1][1], keys[i][1], (p - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]))
  return MONTHS
}

const target = () => clamp(-film.getBoundingClientRect().top / (film.offsetHeight - stage.offsetHeight))
const shown = {} // how full each photo looks, catching up with the amount in its caption
let pos = 0, intro = 0, last = 0, seen = true, arrived = null
new IntersectionObserver(([e]) => { seen = e.isIntersecting }).observe(stage)
const STOPS = [0, 0.22, 0.48, 0.72, 1]
const CAPS = [['hero', -1, 0.075], ['cap1', 0.125, 0.34], ['cap2', 0.34, 0.595], ['cap3', 0.595, 0.79], ['cap4', 0.87, 2]]

function tick(t) {
  requestAnimationFrame(tick)
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016)
  last = t
  if (!seen || !shots.length) return
  const to = target()
  if (reduced) { pos = STOPS.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a)); intro = 1 }
  else {
    pos += (to - pos) * (1 - Math.exp(-dt * 8))
    if (Math.abs(to - pos) < 0.0002) pos = to
    intro = Math.min(1, intro + dt * (pos > 0.03 ? 2 : 0.55))
  }
  let k = shots.findIndex((s) => s[0] > pos)
  if (k < 1) k = shots.length - 1
  const [p0, A, c0] = shots[k - 1], [p1, B, c1] = shots[k], u = ease(clamp((pos - p0) / (p1 - p0)))
  const cut = mix(c0, c1, u)
  $('scene').style.maskImage = cut > 1 ? `linear-gradient(90deg,transparent ${cut - 36}px,#000 ${cut + 16}px)` : 'none'

  const m = wide && pos > 0.78 ? mix(MONTHS, month, clamp((pos - 0.78) / 0.12)) : monthAt(pos), lo = Math.floor(m)
  const at = {}
  pots.forEach((p, i) => {
    const a = A[i], b = B[i], w = mix(a.w, b.w, u), h = mix(a.h, b.h, u), x = mix(a.x, b.x, u), y = mix(a.y, b.y, u)
    const rise = 1 - (1 - clamp(intro * 1.9 - i * 0.18)) ** 3
    at[p.id] = { x, y, w, h }
    const goal = POTS[i].goal, to = clamp(run.rows[lo][p.id] / goal)
    const f = shown[p.id] = reduced ? to : mix(shown[p.id] ?? to, to, 1 - Math.exp(-dt * 9))
    p.el.style.cssText = `width:${w}px;height:${h}px;transform:translate3d(${x}px,${y + (1 - rise) * h * 0.7}px,0);opacity:${rise};visibility:${x > W || x + w < 0 ? 'hidden' : 'visible'}`
    p.el.style.setProperty('--f', f * clamp(intro * 2.2 - 1 - i * 0.05))
    const text = level(run.rows[lo][p.id], goal)
    if (p.text.textContent !== text) p.text.textContent = text
    p.label.style.opacity = mix(a.cap, b.cap, u)
  })

  // Rainy day's payment moving across to Car
  const s = ease(clamp((pos - 0.29) / 0.1)), show = plan.overflow && amounts.rainy > 0 && run.full.rainy <= MONTHS && pos > 0.285 && pos < 0.43
  tag.style.visibility = show ? 'visible' : 'hidden'
  if (show) {
    tag.textContent = `${money(amounts.rainy)} a month`
    const f = at.rainy, g = at.car
    tag.style.transform = `translate(${Math.min(mix(f.x + f.w * 0.55, g.x + g.w * 0.3, s), W - tag.offsetWidth - 16)}px,${f.y + f.h * mix(0.12, 0.42, s) - Math.sin(s * Math.PI) * 60}px)`
  }

  for (const [id, from, until] of CAPS) $(id).classList.toggle('on', pos >= from && pos < until)
  $('clock').classList.toggle('on', pos > 0.125 && pos < 0.79)
  const line = `${lo ? dateAt(lo) : 'Today'}, ${money(total(run.rows[lo]))} in all four pots`
  if ($('clock').textContent !== line) $('clock').textContent = line
  const done = pos > 0.885
  if (done !== arrived) { arrived = done; stage.classList.toggle('done', done); if (wide) hud.inert = !done }
}

document.querySelectorAll('a[href="#plan"]').forEach((a) => a.addEventListener('click', (e) => {
  if (!wide) { e.preventDefault(); $('flow').scrollIntoView() }
}))

update()
layout()
requestAnimationFrame(tick)
document.fonts.ready.then(layout)
