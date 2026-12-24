import '@fontsource-variable/schibsted-grotesk'
import './style.css'
import { createScene } from './scene.js'
import { clean, valid, join } from './waitlist.js'
import { POTS, DEFAULTS, split, saved, project } from './plan.js'

const $ = (id) => document.getElementById(id)
const money = (n) => '£' + Math.round(n).toLocaleString('en-GB')
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const mix = (a, b, t) => a + (b - a) * t
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const MONTHS = 24, FAR = 60
const MODEL = { rainy: 'umbrella', car: 'car', trip: 'tram', home: 'house' }

const now = new Date()
const dateAt = (m, month = 'long') => new Date(now.getFullYear(), now.getMonth() + m, 1).toLocaleDateString('en-GB', { month, year: 'numeric' })
// Next month's last weekday
const payday = (() => {
  const d = new Date(now.getFullYear(), now.getMonth() + 2, 0)
  while (d.getDay() % 6 === 0) d.setDate(d.getDate() - 1)
  return d.toLocaleDateString('en-GB', { weekday: 'long', month: 'long', day: 'numeric' })
})()

const plan = { pay: DEFAULTS.pay, overflow: DEFAULTS.overflow, want: { ...DEFAULTS.want } }
let month = MONTHS / 2, amounts, run, off

/* ---------- markup ---------- */
const FIXED = [['pay', 'Pay', 1200, 9000], ['rent', 'Rent', 0, 3000], ['bills', 'Bills', 0, 1200], ['everyday', 'Always leave me at least', 0, 2500]]
const slider = ([id, name, min, max]) => `<div class="row"><label for="r-${id}">${name}</label><output id="o-${id}" for="r-${id}"></output><input id="r-${id}" type="range" min="${min}" max="${max}" step="1"></div>`
$('fixed').innerHTML = FIXED.slice(0, 3).map(slider).join('') + '<div class="row"><span>Into your pots</span><output id="into"></output></div>'
$('floor').innerHTML = slider(FIXED[3])
$('minis').innerHTML = POTS.map((p) => `<div class="mini" data-id="${p.id}"><i class="spot" data-o="mini-${MODEL[p.id]}"></i><div class="glass"><h3><label for="r-${p.id}">${p.name}</label><span><output id="o-${p.id}" for="r-${p.id}"></output> a month</span></h3><input id="r-${p.id}" type="range" min="0" max="${p.max}" step="5"><p id="b-${p.id}"></p><p id="f-${p.id}"></p></div></div>`).join('')
$('legend').innerHTML = POTS.map((p) => `<li data-id="${p.id}">${p.name}</li>`).join('')
const ORDER = [['rent', 'Rent'], ['bills', 'Bills'], ['everyday', 'Left to spend'], ...POTS.map((p) => [p.id, p.name])]
$('tiles').innerHTML = ORDER.map(([id, name]) => `<li><i class="col" data-id="${id}"></i><div class="glass"><b></b><span>${name}</span></div></li>`).join('')
$('mid').textContent = dateAt(MONTHS / 2)
$('end').textContent = dateAt(MONTHS)

for (const el of document.querySelectorAll('#fixed input, #floor input, #minis input')) {
  const id = el.id.slice(2)
  el.step = id === 'pay' || id === 'rent' ? 5 : el.step
  el.value = id === 'pay' ? plan.pay : plan.want[id]
  el.oninput = () => { if (id === 'pay') plan.pay = +el.value; else plan.want[id] = +el.value; update() }
}
$('spill').checked = plan.overflow
$('spill').onchange = (e) => { plan.overflow = e.target.checked; update() }
$('month').oninput = (e) => { month = +e.target.value; showMonth() }

/* ---------- numbers and words ---------- */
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
  ORDER.forEach(([id], i) => { $('tiles').children[i].querySelector('b').textContent = money(amounts[id]) })
  story()
  cards()
  plot()
  showMonth()
}

const paint = (el) => el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min)) * 100 + '%')

function showMonth() {
  $('month').value = month
  $('month').setAttribute('aria-valuetext', month ? dateAt(month) : 'Today')
  $('when').textContent = month ? `In your pots by ${dateAt(month)}` : 'In your pots today'
  $('sum').textContent = money(total(run.rows[month]))
  for (const p of POTS) {
    const v = run.rows[month][p.id], m = run.full[p.id]
    $('b-' + p.id).textContent = v >= p.goal ? `${money(v)}, full` : `${money(v)} of ${money(p.goal)}`
    $('f-' + p.id).textContent = m === undefined ? (run.rows[FAR][p.id] > p.start ? 'More than five years away' : 'Nothing going in yet') : !m ? 'Full already' : `Full in ${dateAt(m)}`
  }
  cursor()
  document.querySelectorAll('input[type=range]').forEach(paint)
}

function story() {
  const [r, c, t, h] = POTS, f = run.full
  const cap = (id, a, b) => { const s = $('pot-' + id).querySelector('.say'); s.children[0].textContent = a; s.children[1].textContent = b }
  cap('rainy', amounts.rainy ? `${money(amounts.rainy)} a month keeps you dry` : 'Rainy day is waiting for its first payment',
    `Rainy day is for the week the boiler breaks. It starts with ${money(r.start)} and the goal is ${money(r.goal)}` + (f.rainy ? `, so it should be full in ${dateAt(f.rainy)}.` : '.'))
  const boost = amounts.car + amounts.rainy
  if (!plan.overflow) cap('car', `Car gets ${money(amounts.car)} a month`, 'You’ve turned off passing money on, so Rainy day keeps collecting after it’s full and Car fills on its own.')
  else cap('car', 'Then the same money buys the car', f.rainy === undefined || f.car <= f.rainy + 1 ? 'When Rainy day reaches its goal, its payment moves to Car. You don’t have to set anything up.'
    : // Rainy day's last payment is only partly spare, so the full amount starts a month later
      `Rainy day will be full by then. From ${dateAt(f.rainy + 1)} Car gets ${money(boost)} a month instead of ${money(amounts.car)}, and you don’t have to remember to change it.`)
  cap('trip', f.trip ? `Lisbon in ${dateAt(f.trip)}` : f.trip === 0 ? 'Lisbon is paid for' : 'Lisbon can wait',
    f.trip === undefined ? 'With these amounts it’s more than five years away. Try moving a little more into it.'
      : `${money(t.goal)} covers flights, a week’s stay and plenty of custard tarts. ` + (f.trip ? `You’d be putting in ${money(amounts.trip)} a month.` : ''))
  const alone = off.full.home, on = f.home
  cap('home', on === undefined ? 'Home takes the longest' : on ? `Your deposit by ${dateAt(on)}` : 'Your deposit is ready',
    on === undefined ? 'With these amounts it’s more than five years away. Try moving a little more into it.'
      : !plan.overflow || alone === on ? `That’s ${money(h.goal)}, saved a bit at a time.`
        : `Once the pots above it are full, their money comes here too. ${alone === undefined ? 'With only its own payments it would take more than five years.' : `With only its own ${money(amounts.home)} a month it would take until ${dateAt(alone)}.`}`)
}

function cards() {
  const lean = Math.round((plan.pay * 0.754) / 5) * 5, short = split(lean, plan.want), pots = saved(amounts)
  const parts = [['Rent', amounts.rent], ['Bills', amounts.bills], ['Left to spend', amounts.everyday], ['Pots', pots]].filter(([, v]) => v > 0)
  const row = (n, a, b) => `<tr><th scope="row">${n}</th><td>${money(a)}</td><td>${money(b)}</td></tr>`
  $('cards').innerHTML = `
    <article class="glass"><h3>One notification</h3><p>It arrives the morning you’re paid, after the money has moved.</p>
      <div class="note"><svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8"/><path d="M8 23V9l8 8 8-8v14"/></svg><p><b>${payday}</b>${money(plan.pay)} came in. ${pots ? `${money(pots)} is in your pots and ` : ''}${money(amounts.everyday)} is yours to spend.</p></div></article>
    <article class="glass"><h3>What has to be paid goes first</h3><p>Rent and bills, then what you live on. Pots only ever get what’s left after that.</p>
      <div class="bars">${parts.map(([n, v]) => `<div style="flex-grow:${v / plan.pay}"><i></i><span>${n}</span><b>${money(v)}</b></div>`).join('')}</div></article>
    <article class="glass"><h3>If you’re paid less one month</h3><p>${short.everyday >= plan.want.everyday
    ? `You’d still have ${money(short.everyday)} to spend. The pots at the top get what they can and the rest miss a turn.`
    : `It doesn’t stretch to your full ${money(plan.want.everyday)}, so the pots get nothing until your pay is back up.`}</p>
      <table><thead><tr><td></td><th scope="col">Usual month</th><th scope="col">Short month</th></tr></thead><tbody>${row('Pay', plan.pay, lean)}${ORDER.map(([id, n]) => row(n, amounts[id], short[id])).join('')}</tbody></table></article>`
  const on = run.full.home, alone = off.full.home, sooner = on !== undefined && plan.overflow ? (alone ?? FAR) - on : 0
  const facts = [
    [money(total(run.rows[MONTHS])), `in your pots by ${dateAt(MONTHS)}`],
    [money(pots), 'saved every payday without you moving it'],
    sooner > 0 ? [`${alone === undefined ? 'Over ' : ''}${sooner} month${sooner === 1 ? '' : 's'}`, 'sooner for Home, because full pots pass their money on'] : [money(amounts.everyday), 'left to spend after every payday'],
  ]
  $('facts').innerHTML = facts.map(([a, b], i) => `<p class="${i ? 'glass' : 'white'}"><b>${a}</b><span>${b}</span></p>`).join('')
}

/* ---------- the chart: four pots stacked, today to 24 months ---------- */
const svg = document.querySelector('#plot svg')
let box = { w: 600, h: 240 }, scaleY = (v) => v
const PAD = { t: 12, r: 2, b: 6, l: 46 }
const sx = (m) => PAD.l + (m / MONTHS) * (box.w - PAD.l - PAD.r)
function plot() {
  const r = $('plot').getBoundingClientRect()
  box = { w: Math.max(240, r.width), h: Math.max(150, r.height) }
  const rows = run.rows.slice(0, MONTHS + 1), peak = Math.max(...rows.map(total), 1), step = [1, 2, 2.5, 5, 10].map((k) => k * 10 ** Math.floor(Math.log10(peak / 3))).find((s) => peak / s <= 4.2) ?? peak
  const top = Math.ceil(peak / step) * step
  scaleY = (v) => PAD.t + (1 - v / top) * (box.h - PAD.t - PAD.b)
  let out = ''
  for (let v = 0; v <= top + 1; v += step) out += `<line x1="${PAD.l}" x2="${box.w - PAD.r}" y1="${scaleY(v)}" y2="${scaleY(v)}"/><text x="${PAD.l - 10}" y="${scaleY(v) + 4}">${v >= 1000 ? '£' + +(v / 1000).toFixed(1) + 'k' : money(v)}</text>`
  // Home at the bottom, as the largest, up to Rainy day
  const base = rows.map(() => 0)
  for (const p of [...POTS].reverse()) {
    const lo = rows.map((_, m) => `${sx(m)} ${scaleY(base[m])}`).reverse()
    rows.forEach((row, m) => { base[m] += row[p.id] })
    const hi = rows.map((_, m) => `${sx(m)} ${scaleY(base[m])}`)
    out += `<path data-id="${p.id}" d="M${hi.join('L')}L${lo.join('L')}Z"/>`
  }
  svg.setAttribute('viewBox', `0 0 ${box.w} ${box.h}`)
  svg.innerHTML = out + '<g id="cur"><line/><circle r="5"/></g>'
}
function cursor() {
  const g = svg.querySelector('#cur'), x = sx(month), y = scaleY(total(run.rows[month]))
  g.children[0].setAttribute('x1', x); g.children[0].setAttribute('x2', x); g.children[0].setAttribute('y1', y); g.children[0].setAttribute('y2', box.h - PAD.b)
  g.children[1].setAttribute('cx', x); g.children[1].setAttribute('cy', y)
}
$('plot').onpointermove = (e) => {
  const r = svg.getBoundingClientRect(), m = Math.round(clamp((e.clientX - r.left - PAD.l) / (r.width - PAD.l - PAD.r)) * MONTHS), t = $('tip')
  if (e.buttons || e.pointerType === 'touch') { month = m; showMonth() }
  t.hidden = false
  t.innerHTML = `<b>${m ? dateAt(m) : 'Today'}</b>` + POTS.map((p) => `<span data-id="${p.id}">${p.name}<i>${money(run.rows[m][p.id])}</i></span>`).join('')
  t.style.transform = `translate(${clamp(sx(m) + (m > MONTHS / 2 ? -t.offsetWidth - 14 : 14), 0, r.width - t.offsetWidth)}px, 8px)`
}
$('plot').onpointerdown = (e) => { const r = svg.getBoundingClientRect(); month = Math.round(clamp((e.clientX - r.left - PAD.l) / (r.width - PAD.l - PAD.r)) * MONTHS); showMonth() }
$('plot').onpointerleave = () => { $('tip').hidden = true }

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
  const field = $('email'), go = $('wait-go'), email = clean(field.value)
  const say = (text, bad) => {
    $('wait-msg').textContent = text
    field.setAttribute('aria-invalid', bad)
  }
  if (!valid(email)) {
    say(email ? 'That address looks incomplete. Check it and try again.' : 'Enter your email address first.', true)
    return field.focus()
  }
  go.disabled = true
  go.textContent = 'Joining…'
  const res = await join(email)
  go.disabled = false
  go.textContent = 'Join the waitlist'
  say(res.message, false)
  if (res.ok) $('wait').classList.add('joined')
}

/* ---------- the scene follows the page ---------- */
const root = document.documentElement, canvas = $('scene')
const spots = [...document.querySelectorAll('.spot')].map((el) => ({ el, name: el.dataset.o, hold: el.closest('.pot, .split') }))
const cols = [...document.querySelectorAll('.col')], stages = [...document.querySelectorAll('[data-light]')].map((el) => ({ el, light: +el.dataset.light, rib: el.dataset.rib.split(' ').map(Number) }))
const potEls = POTS.map((p) => { const el = $('pot-' + p.id); return { p, el, big: el.querySelector('.count b'), small: el.querySelector('.count span') } })
const put = (el, text) => { if (el.textContent !== text) el.textContent = text }
let scene = null, W = 0, H = 0, last = 0, clock = 0, first = true
let light = 0.1, rib = [0, 0.5]
const look = [0, 0], aim = [0, 0], mini = [0, 0, 0, 0], seen = {}

function layout() {
  // On phones the address bar comes and goes; the canvas keeps its full height so it doesn't jump
  W = root.clientWidth; H = canvas.clientHeight
  scene?.resize(W, H, Math.min(devicePixelRatio, W < 800 ? 1.75 : 1.6))
  if (run) { plot(); cursor() }
}
addEventListener('resize', layout)
if (matchMedia('(hover:hover)').matches && !reduced) addEventListener('pointermove', (e) => { aim[0] = e.clientX / innerWidth - 0.5; aim[1] = e.clientY / innerHeight - 0.5 }, { passive: true })

// A narrow or square window has no room for half a page of ribbed glass, so only a few ribs show there
const ribs = (s) => (W > 820 && W > H * 1.1 ? s.rib : /top|join|payday/.test(s.el.id) ? [0, 0.3] : [0, 0])

let glow = null

function tick(t) {
  requestAnimationFrame(tick)
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016), soft = (k) => (reduced || first ? 1 : 1 - Math.exp(-dt * k))
  last = t
  if (!reduced) clock += dt
  for (const k of [0, 1]) look[k] += (aim[k] - look[k]) * soft(3)

  // Which part of the page is in the middle of the window decides the light and where the ribs are
  let on = null
  for (const s of stages) { const r = s.el.getBoundingClientRect(); if (r.bottom > 0 && r.top < H) on = !on || Math.abs(r.top + r.height / 2 - H / 2) - r.height / 2 < on.d ? { s, d: Math.abs(r.top + r.height / 2 - H / 2) - r.height / 2 } : on }
  if (on) { light = mix(light, on.s.light, soft(2.2)); rib = rib.map((v, i) => mix(v, ribs(on.s)[i], soft(3.2))) }

  // Two years pass while each pot's section scrolls by
  const fills = potEls.map(({ p, el, big, small }) => {
    const r = el.getBoundingClientRect(), go = clamp((-r.top / Math.max(1, r.height - H)) * 1.25 - 0.08)
    const end = Math.min(run.full[p.id] ?? MONTHS, MONTHS), m = reduced ? end : go * end, i = Math.floor(m), a = run.rows[i][p.id], b = run.rows[Math.min(i + 1, MONTHS)][p.id]
    const f = clamp(mix(a, b, m - i) / p.goal)
    seen[p.id] = mix(seen[p.id] ?? f, f, soft(7))
    put(big, money(a)); put(small, `${a >= p.goal ? 'Full' : 'of ' + money(p.goal)}, ${i ? dateAt(i) : 'today'}`)
    return seen[p.id]
  })
  POTS.forEach((p, i) => { mini[i] = mix(mini[i], clamp(run.rows[month][p.id] / p.goal), soft(6)) })
  first = false
  if (!scene || !on) return

  const at = {}
  let sun = null, near = Infinity
  for (const s of spots) {
    const r = s.el.getBoundingClientRect(), hold = s.hold?.getBoundingClientRect()
    at[s.name] = { x: r.left, y: r.top, w: r.width, h: r.height, top: r.top, p: hold ? clamp((H * 0.5 - hold.top) / hold.height) : 0 }
    if (r.width && r.bottom > 0 && r.top < H && !s.name.startsWith('mini') && s.name !== 'roll') {
      const d = Math.abs(r.top + r.height / 2 - H / 2)
      if (d < near) { near = d; sun = [r.left + r.width / 2, r.top + r.height * 0.45, 1] }
    }
  }
  if (at.hero) at.hero.top = -scrollY < 0 ? -scrollY : 0
  const order = cols.map((el, k) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, n: amounts[ORDER[k][0]] / 50, k, p: reduced ? 1 : clamp((H * 0.98 - r.top) / (H * 0.55)) } })
  // The glow glides from one object to the next
  sun ??= [W * 0.7, H * 0.5, 0.5]
  glow = glow ? glow.map((v, i) => mix(v, sun[i], soft(5))) : sun
  scene.draw({ spots: at, order, fills, mini, light, rib, time: clock, look, sun: glow })
  root.classList.add('live')
}

update()
layout()
requestAnimationFrame(tick)
createScene(canvas).then((s) => {
  if (!s) return root.classList.add('flat')
  scene = s
  layout()
}).catch((e) => { console.error(e); root.classList.add('flat') })
document.fonts?.ready.then(layout)
