import '@fontsource-variable/schibsted-grotesk'
import './style.css'
import rainy from './photos/window.jpg'
import car from './photos/car.jpg'
import trip from './photos/lisbon-trams.jpg'
import home from './photos/home.jpg'
import { createFilm } from './film.js'
import { clean, valid, join } from './waitlist.js'
import { POTS, DEFAULTS, split, saved, project } from './plan.js'

const $ = (id) => document.getElementById(id)
const money = (n) => '£' + Math.round(n).toLocaleString('en-GB')
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const mix = (a, b, t) => a + (b - a) * t
const ease = (t) => t * t * (3 - 2 * t)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const MONTHS = 24, FAR = 60

// at: which part of the picture to keep when it is cropped
const PHOTO = {
  rainy: { src: rainy, at: '50% 50%' },
  car: { src: car, at: '50% 50%' },
  trip: { src: trip, at: '55% 75%' },
  home: { src: home, at: '50% 50%' },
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
$('pins').innerHTML = POTS.slice(1).map((p) => `<p data-id="${p.id}"><b>${p.name}</b> <span></span></p>`).join('')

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
    `It’s for the week the boiler breaks. The glass clears as it fills. It starts with ${money(r.start)} and the goal is ${money(r.goal)}` + (f.rainy ? `, so it should be full in ${dateAt(f.rainy)}.` : '.'))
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

/* ---------- the scroll film ---------- */
document.getElementById('join').style.setProperty('--street', `url("${home}")`)
const root = document.documentElement, stage = $('stage'), track = $('film'), hud = $('hud')
const film = createFilm($('street'))
const wideQ = matchMedia('(min-width:1080px) and (min-height:640px)')
const pins = [...$('pins').children], [big, small] = $('count').children
if (!film) stage.style.background = `url("${home}") center/cover`
let wide = false, W = 0, H = 0

function layout() {
  wide = wideQ.matches
  root.classList.toggle('wide', wide)
  const parent = wide ? stage : $('flow')
  if (hud.parentElement !== parent) parent.append(hud)
  hud.inert = wide && !stage.classList.contains('done')
  W = stage.clientWidth; H = stage.clientHeight
  film?.resize(W, H)
}
addEventListener('resize', layout)
wideQ.addEventListener('change', layout)

const along = (keys, p) => {
  if (p <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i++) if (p < keys[i][0]) return mix(keys[i - 1][1], keys[i][1], (p - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]))
  return keys.at(-1)[1]
}
// Scroll position to film frame: slow at the window, the car and the house
const FRAMES = [[0, 0], [0.06, 2], [0.2, 12], [0.31, 36], [0.5, 56], [0.58, 70], [0.74, 87], [0.85, 100]]
// Scrolling is also time: two years pass between the window and the last view of the house
function monthAt(p) {
  const a = Math.min(run.full.rainy ?? MONTHS, MONTHS), b = Math.max(a, Math.min(run.full.car ?? MONTHS, MONTHS))
  return along([[0.06, 0], [0.18, a], [0.31, a], [0.47, b], [0.58, b], [0.73, MONTHS]], p)
}

const STOPS = [0, 0.13, 0.48, 0.7, 0.83, 1]
const CAPS = [['hero', -1, 0.045], ['cap1', 0.07, 0.205], ['cap2', 0.29, 0.53], ['cap3', 0.58, 0.77]]
const ACT = [['rainy', 0.07, 0.205], ['car', 0.29, 0.53], ['home', 0.58, 0.77]]
const shown = {} // how full each pot looks, catching up with the amount beside it
const eye = [0, 0], look = [0, 0]
let pos = 0, last = 0, clock = 0, seen = true, arrived = null, lamps = 0
new IntersectionObserver(([e]) => { seen = e.isIntersecting }).observe(stage)
new IntersectionObserver(([e]) => root.classList.toggle('past', !e.isIntersecting), { rootMargin: '-120px 0px 0px' }).observe(track)
if (matchMedia('(hover:hover)').matches && !reduced) addEventListener('pointermove', (e) => { look[0] = e.clientX / innerWidth - 0.5; look[1] = 0.5 - e.clientY / innerHeight }, { passive: true })
const put = (el, text) => { if (el.textContent !== text) el.textContent = text }

function tick(t) {
  requestAnimationFrame(tick)
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016)
  last = t
  if (!seen || !W) return
  // Phones have the planner below the film, so theirs ends with the last view of the house
  const to = clamp(-track.getBoundingClientRect().top / (track.offsetHeight - H)) * (wide ? 1 : 0.83)
  if (reduced) pos = STOPS.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a))
  else {
    pos += (to - pos) * (1 - Math.exp(-dt * 7))
    if (Math.abs(to - pos) < 0.0001) pos = to
    clock += dt
    for (const k of [0, 1]) eye[k] += (look[k] - eye[k]) * (1 - Math.exp(-dt * 3))
  }
  const m = wide && pos > 0.77 ? mix(MONTHS, month, clamp((pos - 0.77) / 0.1)) : monthAt(pos), row = run.rows[Math.floor(m + 1e-6)]
  for (const p of POTS) { const f = clamp(row[p.id] / p.goal); shown[p.id] = reduced ? f : mix(shown[p.id] ?? f, f, 1 - Math.exp(-dt * 6)) }
  // The car's lights come on once it's paid for
  lamps = mix(lamps, shown.car > 0.992 ? 1 : 0, reduced ? 1 : 1 - Math.exp(-dt * 4))
  const frame = Math.min(along(FRAMES, pos), W / H > 0.95 ? 100 : 90)
  const ok = film?.draw({ frame, fills: POTS.map((p) => shown[p.id]), time: clock + 40, rain: 1.15 - 0.45 * shown.rainy, lights: lamps, eye, lift: wide ? (0.075 + 0.055 * clamp((840 - H) / 120)) * clamp((pos - 0.81) / 0.08) : 0, dim: 1 })
  if (ok) stage.classList.add('live')

  for (const [id, from, until] of CAPS) $(id).classList.toggle('on', pos >= from && pos < until)
  stage.querySelector('.shade').classList.toggle('on', CAPS.some(([, from, until]) => pos >= from && pos < until))
  const act = ACT.find(([, from, until]) => pos >= from && pos < until)
  $('count').classList.toggle('on', !!act)
  if (act) {
    const p = POTS.find((q) => q.id === act[0])
    put(big, money(row[p.id])); put(small, `${row[p.id] >= p.goal ? 'Full' : 'of ' + money(p.goal)}, ${m >= 1 ? dateAt(Math.floor(m + 1e-6)) : 'today'}`)
  }
  const done = pos > 0.86
  if (done !== arrived) { arrived = done; stage.classList.toggle('done', done); if (wide) hud.inert = !done }
  if (done && ok) pins.forEach((el, i) => {
    const { id, goal } = POTS[i + 1], q = film.where(id, frame), f = clamp(row[id] / goal)
    el.style.transform = `translate(${q.x}px,${Math.max(q.y, 118)}px) translate(-50%,-100%)`
    put(el.children[1], f >= 1 ? 'full' : Math.floor(f * 100) + '%')
  })
}

document.querySelectorAll('a[href="#plan"]').forEach((a) => a.addEventListener('click', (e) => {
  if (!wide) { e.preventDefault(); $('flow').scrollIntoView() }
}))

update()
layout()
requestAnimationFrame(tick)
