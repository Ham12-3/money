import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { LINES, POTS } from './plan.js'

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const lerp = (a, b, k) => a + (b - a) * k
const outCubic = (k) => 1 - (1 - k) ** 3
const outBack = (k) => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2
const smooth = (k) => k * k * (3 - 2 * k)
const V = (x, y, z) => new THREE.Vector3(x, y, z)
const FONT = '"Hanken Grotesk Variable", system-ui, sans-serif'

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })
function texture(c) {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/* Where everything sits. x runs right, z runs towards the viewer. */
const LINE_X = [-5, -3, -1, 1, 3, 5]
const SITES = {
  rainy: { x: -8, z: 2.4, side: 1 },
  car: { x: -8, z: 5.8, side: 1 },
  trip: { x: 1, z: 8.7, side: -1 },
  home: { x: 8.4, z: 4.4, side: -1 },
}

export function createScene(el, { reduced = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1.02
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#bfae9d')
  scene.fog = new THREE.Fog('#bfae9d', 45, 95)
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 200)

  /* ---------- light: one warm window, upper left ---------- */
  scene.environment = studio(renderer)
  scene.environmentIntensity = 0.7
  const sun = new THREE.DirectionalLight('#fff6ec', 2.35)
  sun.position.set(-15, 17, -7)
  sun.target.position.set(1, 0, 2)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.radius = 7
  sun.shadow.bias = -0.0012
  sun.shadow.normalBias = 0.06
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 15, bottom: -15, near: 1, far: 60 })
  scene.add(sun, sun.target, new THREE.HemisphereLight('#fbf7f2', '#8a7a6c', 0.7))

  /* ---------- materials ---------- */
  const grain = noise(256, 0.5, 60)
  const gold = new THREE.MeshStandardMaterial({ color: '#b18a62', metalness: 0.62, roughness: 0.5, bumpMap: grain, roughnessMap: grain, bumpScale: 0.5 })
  const coinMat = new THREE.MeshStandardMaterial({ color: '#f2b63f', metalness: 0.85, roughness: 0.27 })
  const black = new THREE.MeshStandardMaterial({ color: '#2c2d31', metalness: 0.25, roughness: 0.48, envMapIntensity: 0.75 })
  const slab = new THREE.MeshStandardMaterial({ color: '#2b2b2d', metalness: 0, roughness: 0.85, envMapIntensity: 0.35 })
  const edge = new THREE.MeshStandardMaterial({ color: '#a5a09b', metalness: 0.6, roughness: 0.35 })
  const steel = new THREE.MeshStandardMaterial({ color: '#cfcac4', metalness: 0.95, roughness: 0.24 })
  const railMat = new THREE.MeshStandardMaterial({ color: '#f0c85e', metalness: 0.35, roughness: 0.22, emissive: '#c98a1c', emissiveIntensity: 0.55 })
  const led = new THREE.MeshBasicMaterial({ color: '#fff3cf', toneMapped: false })

  /* ---------- floor ---------- */
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshStandardMaterial({ color: '#b1aaa4', roughness: 0.96, envMapIntensity: 0.6, dithering: true, map: plaster() }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)

  /* ---------- build steps: each owns a slice of a track ---------- */
  const steps = []
  const step = (track, from, to, fn) => steps.push({ track, from, to, fn, last: -1 })
  const pop = (obj, track, from, len, drop = 1.6) => {
    const y = obj.position.y
    step(track, from, from + len, (k) => {
      obj.visible = k > 0.001
      obj.scale.setScalar(Math.max(0.001, outBack(k)))
      obj.position.y = y + (1 - outCubic(k)) * drop
    })
    return obj
  }

  const mesh = (geo, mat, x = 0, y = 0, z = 0, parent = scene) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = m.receiveShadow = true
    parent.add(m)
    return m
  }
  const group = (x, y, z, parent = scene) => {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    parent.add(g)
    return g
  }
  const extrude = (shape, h, bevel) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: h - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 10 })
    g.rotateX(-Math.PI / 2)
    g.translate(0, bevel, 0)
    return g
  }
  const box = (w, h, d, r = 0.03) => new RoundedBoxGeometry(w, h, d, 2, r)
  const plate = (w, d, g) => {
    mesh(extrude(round(w - 0.12, d - 0.12, 0.28), 0.34, 0.06), gold, 0, 0, 0, g)
    mesh(extrude(round(w - 0.44, d - 0.44, 0.2), 0.1, 0.04), gold, 0, 0.33, 0, g)
    const warm = glow('#e08a3c', w * 1.35, d * 1.5, 0.26, THREE.NormalBlending)
    warm.position.y = 0.012
    g.add(warm)
  }
  const TOP = 0.43

  /* ---------- cables ---------- */
  const cables = []
  const flows = []
  function cable(points, color, { track, from, to, r = 0.055, dashed = false, line = null }) {
    const curve = bend(points, 0.42)
    const len = curve.getLength()
    const seg = Math.max(12, Math.round(len * 14))
    const map = (dashed ? dashMap : flowMap).clone()
    map.repeat.set(dashed ? len / 0.34 : len / 2.6, 1)
    map.needsUpdate = true
    const hot = new THREE.Color(color).lerp(new THREE.Color('#fff'), dashed ? 0 : 0.38)
    const core = new THREE.MeshBasicMaterial({ color: hot, map, toneMapped: false, transparent: dashed, alphaTest: dashed ? 0.5 : 0 })
    const halo = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: dashed ? 0.1 : 0.34, depthWrite: false, toneMapped: false })
    const a = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, r, 8), core)
    const b = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, r * 2.5, 8), halo)
    a.castShadow = !dashed
    scene.add(a, b)
    step(track, from, to, (k) => {
      const n = Math.floor(smooth(k) * seg) * 8 * 6
      a.geometry.setDrawRange(0, n)
      b.geometry.setDrawRange(0, n)
      a.visible = b.visible = n > 0
    })
    flows.push({ map, speed: dashed ? 1.5 : 0.55 })
    const c = { core, halo, base: hot, haloOpacity: halo.opacity, line, dashed, on: 1, meshes: [a, b] }
    cables.push(c)
    return c
  }

  /* ---------- the pay bar ---------- */
  const bar = group(0, 0, -3.3)
  plate(13, 5, bar)
  pop(bar, 'intro', 0, 0.2, 2.4)

  // Twin gold rails, clamped, growing left to right
  for (const z of [-4.35, -3.85]) {
    const g = group(-5.9, TOP + 0.42, z)
    const rail = mesh(new THREE.CylinderGeometry(0.115, 0.115, 11.8, 20).rotateZ(Math.PI / 2).translate(5.9, 0, 0), railMat, 0, 0, 0, g)
    step('intro', 0.22, 0.55, (k) => { rail.scale.x = Math.max(0.001, smooth(k)); rail.visible = k > 0 })
    ;[0, 1.9, 3.9, 5.9, 7.9, 9.9, 11.8].forEach((x, i) => {
      const c = group(x, 0, 0, g)
      mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.13, 20).rotateZ(Math.PI / 2), black, 0, 0, 0, c)
      mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.42, 12), black, 0, -0.23, 0, c)
      pop(c, 'intro', 0.2 + i * 0.04, 0.1, 0.5)
    })
  }

  // Two inlets at the back, where pay arrives
  const inlets = [-3.2, 3.2].map((x, i) => {
    const g = group(x, TOP, -5.15)
    const glass = new THREE.MeshStandardMaterial({ color: '#fff3dc', transparent: true, opacity: 0.45, roughness: 0.05, metalness: 0.1, emissive: '#ffd98a', emissiveIntensity: 0.5 })
    mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.42, 32), glass, 0, 0.2, 0, g).castShadow = false
    mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.26, 36), steel, 0, 0.54, 0, g)
    mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.03, 36), black, 0, 0.68, 0, g)
    pop(g, 'intro', 0.42 + i * 0.08, 0.16)
    cable([V(x, TOP + 0.3, -7.2), V(x, TOP + 0.3, -4.4)], '#ffd873', { track: 'intro', from: 0.5 + i * 0.08, to: 0.72 + i * 0.08 })
    return V(x, TOP + 0.7, -5.15)
  })
  const payTags = [-3.2, 3.2].map((x, i) => {
    const g = group(x, 0.62, -7.7)
    const face = plaque(g, 1.9, 0.86, 0.16, 512, 232)
    g.rotation.x = 0.3
    pop(g, 'intro', 0.5 + i * 0.08, 0.15)
    return face
  })

  // Six lines: feed, breaker, coloured cable, tag
  const tags = LINES.map((l, i) => {
    const x = LINE_X[i]
    const at = 0.24 + i * 0.05
    cable([V(x, TOP + 0.36, -3.85), V(x, TOP + 0.36, -2.9)], '#ffd873', { track: 'intro', from: at + 0.1, to: at + 0.2, r: 0.045 })
    const g = group(x, TOP, -2.25)
    mesh(box(0.95, 0.07, 1.75), black, 0, 0.035, 0, g)
    for (let s = 0; s < 4; s++) mesh(box(0.66, 0.66, 0.365, 0.025), black, 0, 0.4, -0.555 + s * 0.37, g)
    pop(g, 'intro', at, 0.16)

    const lit = glow(l.color, 1.7, 2.3, 0.62)
    lit.position.set(x, TOP + 0.012, -1.15)
    scene.add(lit)
    const port = mesh(new THREE.SphereGeometry(0.085, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), x, TOP + 0.36, -1.48)
    port.castShadow = false
    step('intro', at + 0.16, at + 0.3, (k) => { lit.material.opacity = 0.4 * k; port.visible = k > 0 })
    const c = cable([V(x, TOP + 0.36, -1.5), V(x, TOP + 0.36, -0.75), V(x, 0.62, -0.35)], l.color, { track: 'intro', from: at + 0.16, to: at + 0.32, r: 0.07, line: l.id })
    c.lit = lit

    const t = group(x, 0.55, 0.3)
    const face = plaque(t, 1.42, 1.42, 0.34, 512, 512)
    const strip = mesh(box(0.72, 0.05, 0.06, 0.02), new THREE.MeshBasicMaterial({ color: new THREE.Color(l.color).lerp(new THREE.Color('#fff'), 0.45), toneMapped: false }), 0, 0.12, -0.7, t)
    strip.castShadow = false
    t.rotation.x = 0.16
    pop(t, 'intro', at + 0.26, 0.16)
    c.tag = t
    return face
  })

  /* ---------- the pots ---------- */
  const potAt = { rainy: 0.13, car: 0.24, trip: 0.36, home: 0.47 }
  const pots = POTS.map((p) => {
    const { x, z, side } = SITES[p.id]
    const at = potAt[p.id]
    const g = group(x, 0, z)
    plate(5.4, 2.7, g)
    pop(g, 'scroll', at, 0.07, 2)

    // Coin tray with a ribbed back wall
    const tray = group(-0.72 * side, TOP, -0.52, g)
    mesh(box(3.3, 0.12, 1.08), black, 0, 0.06, 0, tray)
    mesh(box(3.3, 0.8, 0.14), black, 0, 0.4, -0.5, tray)
    for (let i = 0; i < 22; i++) mesh(box(0.05, 0.66, 0.05, 0.01), black, -1.52 + i * 0.145, 0.42, -0.42, tray)
    pop(tray, 'scroll', at + 0.04, 0.06)

    const STACKS = 7, HIGH = 10
    const coins = new THREE.InstancedMesh(coinGeometry(), coinMat, STACKS * HIGH)
    coins.castShadow = coins.receiveShadow = true
    coins.position.y = 0.12
    coins.frustumCulled = false
    tray.add(coins)

    const label = group(-0.72 * side, TOP + 0.13, 0.72, g)
    const face = plaque(label, 3.3, 0.98, 0.16, 1024, 304)
    label.rotation.x = 0.2
    pop(label, 'scroll', at + 0.06, 0.06)

    ;[-0.5, 0.55].forEach((cz, i) => {
      const c = group(1.72 * side, TOP, cz, g)
      mesh(box(0.86, 0.06, 0.8), black, 0, 0.03, 0, c)
      mesh(box(0.74, 0.72, 0.7, 0.05), black, 0, 0.41, 0, c)
      for (let k = 0; k < 4; k++) mesh(box(0.5, 0.02, 0.05, 0.008), slab, 0, 0.78, -0.2 + k * 0.13, c)
      for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(0.034, 10, 8), led, s * 0.31, 0.12, 0.35, c).castShadow = false
      pop(c, 'scroll', at + 0.05 + i * 0.015, 0.06)
    })
    // Link between the two cubes
    cable([V(x + 2.05 * side, TOP + 0.4, z - 0.5), V(x + 2.42 * side, TOP + 0.4, z - 0.5), V(x + 2.42 * side, TOP + 0.4, z + 0.55), V(x + 2.05 * side, TOP + 0.4, z + 0.55)],
      '#ffd873', { track: 'scroll', from: at + 0.09, to: at + 0.13, line: p.id })
    return { ...p, coins, face, STACKS, HIGH, shown: 0, target: 0, seed: Math.random() * 9 }
  })

  // Lines out to the pots
  const color = Object.fromEntries(LINES.map((l) => [l.id, l.color]))
  const Y = TOP + 0.4
  cable([V(-5, 0.55, 0.95), V(-5, 0.55, 1.9), V(-5.95, Y, 1.9)], color.rainy, { track: 'scroll', from: 0.08, to: 0.17, line: 'rainy' })
  cable([V(3, 0.55, 0.95), V(3, 0.3, 4.6), V(-0.72, 0.3, 4.6), V(-0.72, Y, 7.85)], color.trip, { track: 'scroll', from: 0.27, to: 0.41, line: 'trip' })
  cable([V(5, 0.55, 0.95), V(5, 0.5, 3.9), V(6.35, Y, 3.9)], color.home, { track: 'scroll', from: 0.42, to: 0.53, line: 'home' })
  // Overflow: pot to pot
  const spill = { track: 'scroll', line: 'overflow', dashed: true }
  cable([V(-5.5, Y, 2.95), V(-4.75, Y, 2.95), V(-4.75, Y, 5.3), V(-5.5, Y, 5.3)], '#ffd873', { ...spill, from: 0.21, to: 0.3 })
  cable([V(-5.5, Y, 6.35), V(-3.4, 0.3, 6.35), V(-3.4, 0.3, 9.25), V(-1.1, Y, 9.25)], '#ffd873', { ...spill, from: 0.31, to: 0.41 })
  cable([V(3.6, 0.3, 8.7), V(5, 0.3, 8.7), V(5, 0.3, 4.95), V(6.35, Y, 4.95)], '#ffd873', { ...spill, from: 0.44, to: 0.54 })

  /* ---------- gold dust round the inlets ---------- */
  const N = 420
  const dust = new THREE.BufferGeometry()
  const pos = new Float32Array(N * 3)
  const seeds = Array.from({ length: N }, (_, i) => ({ c: inlets[i % 2], a: Math.random() * 6.28, r: 0.15 + Math.random() ** 1.7 * 2.6, h: Math.random() ** 1.4 * 2.6, s: 0.05 + Math.random() * 0.17, o: Math.random() }))
  dust.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  const dustMat = new THREE.PointsMaterial({ size: 0.13, map: glowMap, color: '#fff2c4', transparent: true, depthWrite: false, opacity: 0, toneMapped: false, blending: THREE.AdditiveBlending })
  const points = new THREE.Points(dust, dustMat)
  points.frustumCulled = false
  scene.add(points)
  step('intro', 0.5, 0.9, (k) => { dustMat.opacity = k })

  /* ---------- faces: text drawn on slabs ---------- */
  function plaque(parent, w, h, cut, cw, ch) {
    mesh(extrude(octagon(w, h, cut), 0.1, 0.02), edge, 0, 0, 0, parent)
    mesh(extrude(octagon(w - 0.07, h - 0.07, cut - 0.015), 0.05, 0.01), slab, 0, 0.075, 0, parent)
    const c = canvas(cw, ch)
    const t = texture(c)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false }))
    m.position.y = 0.13
    parent.add(m)
    return { ctx: c.getContext('2d'), t, w: cw, h: ch }
  }
  const money = (n) => '$' + Math.round(n).toLocaleString('en-US')
  function drawTag(f, name, amount) {
    const { ctx, w, h } = f
    ctx.clearRect(0, 0, w, h)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#d9d2cb'
    ctx.font = `500 82px ${FONT}`
    ctx.fillText(name, w / 2, h * 0.45)
    ctx.fillStyle = '#fff'
    ctx.font = `600 122px ${FONT}`
    ctx.fillText(amount, w / 2, h * 0.7)
    f.t.needsUpdate = true
  }
  function drawPay(f, name, amount) {
    const { ctx, w, h } = f
    ctx.clearRect(0, 0, w, h)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#fff'
    ctx.font = `600 92px ${FONT}`
    ctx.fillText(amount ? `${name} ${amount}` : name, w / 2, h / 2 + 6)
    f.t.needsUpdate = true
  }
  function drawPot(p, balance) {
    const { ctx, w, h } = p.face
    ctx.clearRect(0, 0, w, h)
    ctx.save()
    ctx.translate(62, 62)
    ctx.scale(1.42, 1.42)
    ctx.fillStyle = ctx.strokeStyle = '#f0bb45'
    icon(ctx, p.id)
    ctx.restore()
    ctx.fillStyle = '#fff'
    ctx.font = `600 104px ${FONT}`
    ctx.fillText(p.name, 250, 128)
    ctx.fillStyle = '#e2dad1'
    ctx.font = `500 76px ${FONT}`
    ctx.fillText(`${money(balance)} of ${money(p.goal)}`, 250, 212)
    const lit = Math.round(clamp(balance / p.goal) * 16)
    for (let i = 0; i < 16; i++) {
      ctx.beginPath()
      ctx.arc(262 + i * 40, 256, i < lit ? 10 : 7, 0, 7)
      ctx.fillStyle = i < lit ? '#ffe9ad' : '#77716c'
      ctx.fill()
    }
    p.face.t.needsUpdate = true
  }

  let state = null
  let dirty = true
  function setState(s) {
    state = s
    dirty = true
  }
  function redraw() {
    dirty = false
    LINES.forEach((l, i) => drawTag(tags[i], l.name, money(state.amounts[l.id])))
    drawPay(payTags[0], 'Pay', money(state.pay))
    drawPay(payTags[1], 'Monthly')
    for (const p of pots) {
      drawPot(p, state.balances[p.id])
      p.target = clamp(state.balances[p.id] / p.goal) * p.STACKS * p.HIGH
    }
    for (const c of cables) {
      if (!c.line) continue
      const off = c.line === 'overflow' ? !state.overflow : c.line in state.amounts && state.amounts[c.line] <= 0
      const dim = state.focus && c.line !== state.focus
      c.on = off ? 0.12 : dim ? 0.3 : 1
    }
  }

  /* ---------- camera ---------- */
  // at: scroll position · pos/look: camera · width: scene width that must fit · dx,dy: shift of the subject in screen fractions
  const shots = [
    { at: 0, pos: V(8.6, 8.4, 8.6), look: V(0.6, 0.2, -2.4), wide: 13.4, dx: 0.215, dy: 0.12 },
    { at: 0.07, pos: V(7.6, 8.2, 9.2), look: V(0.2, 0.2, -2.1), wide: 13.4, dx: 0.215, dy: 0.12 },
    { at: 0.2, pos: V(-1.6, 7.6, 13.4), look: V(-7.2, 0, 2.6), wide: 9.6, dx: 0.12, dy: -0.02 },
    { at: 0.32, pos: V(-0.6, 9, 18), look: V(-6.4, 0, 4.8), wide: 11, dx: 0.14, dy: 0 },
    { at: 0.38, pos: V(-0.2, 9, 18.2), look: V(-6, 0, 5), wide: 11, dx: 0.14, dy: 0 },
    { at: 0.45, pos: V(5, 9.4, 21.5), look: V(0.2, 0, 7.8), wide: 11, dx: 0.17, dy: 0.05 },
    { at: 0.56, pos: V(12.4, 9.6, 18), look: V(7.2, 0, 4.4), wide: 11.5, dx: 0.1, dy: -0.03 },
    { at: 0.76, pos: V(0.2, 27, 24), look: V(0.2, 0, 2.1), wide: 24.6, dx: 0, dy: 0, end: true },
    { at: 1, pos: V(0.2, 27, 22.5), look: V(0.2, 0, 2.1), wide: 24.6, dx: 0, dy: 0, end: true },
  ]
  const FLAT = V(0, 38, 0.6)
  let size = { w: 1, h: 1 }
  let region = null // free rectangle in the finished dashboard, as fractions of the stage
  let flat = 0, flatTo = 0
  const eye = V(0, 0, 0), look = V(0, 0, 0), mouse = { x: 0, y: 0, tx: 0, ty: 0 }

  function resolve(s) {
    const small = size.w < 820
    let { dx, dy } = s
    let fw = 1, fh = 1
    if (s.end && region) {
      fw = region.w; fh = region.h
      dx = region.x + region.w / 2 - 0.5
      dy = region.y + region.h / 2 - 0.5
    } else if (small) {
      dx = 0
      dy = s.end ? 0.06 : 0.15
    } else fw = 0.74
    const dir = s.pos.clone().sub(s.look)
    const dist = dir.length()
    const tan = Math.tan((camera.fov * Math.PI) / 360)
    const needW = s.wide / (2 * tan * (size.w / size.h) * fw)
    const needH = s.end ? 16.6 / (2 * tan * fh) : 0
    const d = s.end ? Math.max(needW, needH) : Math.max(dist * 0.86, needW * (small ? 0.8 : 1))
    return { pos: s.look.clone().addScaledVector(dir, d / dist), look: s.look, dx, dy, d }
  }
  let solved = []
  const solve = () => { solved = shots.map(resolve) }

  function frame(scroll) {
    let i = 0
    while (i < shots.length - 2 && scroll > shots[i + 1].at) i++
    const k = smooth(clamp((scroll - shots[i].at) / (shots[i + 1].at - shots[i].at)))
    const a = solved[i], b = solved[i + 1]
    eye.lerpVectors(a.pos, b.pos, k)
    look.lerpVectors(a.look, b.look, k)
    let dx = lerp(a.dx, b.dx, k), dy = lerp(a.dy, b.dy, k)
    if (flat > 0.001) {
      const top = look.clone().add(FLAT.clone().setLength(solved.at(-1).d * 1.15))
      eye.lerp(top, smooth(flat) * clamp((scroll - 0.6) / 0.16))
    }
    eye.x += mouse.x * 0.5
    eye.y += mouse.y * 0.3
    camera.position.copy(eye)
    camera.lookAt(look)
    const far = eye.distanceTo(look) // haze follows the camera, so far-back phone views stay crisp
    scene.fog.near = far * 1.7 + 12
    scene.fog.far = far * 3.6 + 20
    camera.setViewOffset(size.w, size.h, -dx * size.w, -dy * size.h, size.w, size.h)
  }

  /* ---------- per-frame ---------- */
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = V(1, 1, 1), at = V(0, 0, 0)
  function placeCoins(p) {
    const n = Math.min(p.STACKS * p.HIGH, Math.ceil(p.shown - 0.001))
    for (let i = 0; i < n; i++) {
      // Fill the stacks row by row, slightly uneven, like coins put down by hand
      const s = i % p.STACKS, h = Math.floor(i / p.STACKS)
      const j = Math.sin(i * 12.9 + p.seed) * 0.018
      const falling = i === n - 1 ? 1 - (p.shown - (n - 1)) : 0
      at.set(-1.32 + s * 0.44 + j, 0.036 + h * 0.074 + falling * 0.5, 0.1 + j * 1.4)
      q.setFromEuler(e.set(falling * 0.5, i * 0.7, 0))
      p.coins.setMatrixAt(i, m4.compose(at, q, one))
    }
    p.coins.count = n
    p.coins.instanceMatrix.needsUpdate = true
  }

  function render(intro, scroll, dt, t) {
    if (dirty && state) redraw()
    let moving = false
    for (const s of steps) {
      const k = clamp(((s.track === 'intro' ? intro : scroll) - s.from) / (s.to - s.from))
      if (k !== s.last) { s.fn(k); s.last = k; moving = true }
    }
    const ease = 1 - Math.exp(-dt * 7)
    for (const p of pots) {
      const goal = scroll > potAt[p.id] + 0.07 ? p.target : 0
      if (Math.abs(goal - p.shown) > 0.004) {
        p.shown = reduced ? goal : lerp(p.shown, goal, 1 - Math.exp(-dt * 4))
        if (Math.abs(goal - p.shown) <= 0.004) p.shown = goal
        placeCoins(p)
        moving = true
      } else if (p.coins.count !== Math.ceil(p.shown - 0.001)) placeCoins(p)
    }
    for (const c of cables) {
      const v = c.v = lerp(c.v ?? 1, c.on, ease)
      c.core.color.copy(c.base).multiplyScalar(lerp(0.32, 1, v))
      c.halo.opacity = c.haloOpacity * v
      if (c.lit && intro > 0.95) c.lit.material.opacity = 0.4 * v
    }
    if (!reduced) {
      for (const f of flows) f.map.offset.x = -((t * f.speed) % 1)
      for (let i = 0; i < N; i++) {
        const s = seeds[i], life = (s.o + t * s.s) % 1
        pos[i * 3] = s.c.x + Math.cos(s.a + t * 0.12) * s.r * (0.3 + life)
        pos[i * 3 + 1] = s.c.y - 0.5 + life * s.h
        pos[i * 3 + 2] = s.c.z + Math.sin(s.a + t * 0.12) * s.r * (0.3 + life) * 0.8
      }
      mouse.x = lerp(mouse.x, mouse.tx, ease * 0.4)
      mouse.y = lerp(mouse.y, mouse.ty, ease * 0.4)
    } else for (let i = 0; i < N; i++) {
      const s = seeds[i]
      pos.set([s.c.x + Math.cos(s.a) * s.r, s.c.y + s.o * s.h, s.c.z + Math.sin(s.a) * s.r], i * 3)
    }
    dust.attributes.position.needsUpdate = true
    flat = reduced ? flatTo : lerp(flat, flatTo, ease * 0.6)
    renderer.shadowMap.autoUpdate = moving
    if (moving) renderer.shadowMap.needsUpdate = true
    frame(scroll)
    renderer.render(scene, camera)
  }

  return {
    render,
    setState,
    refresh: () => { dirty = true },
    setFlat: (on) => { flatTo = on ? 1 : 0 },
    point: (x, y) => { mouse.tx = x; mouse.ty = y },
    resize(w, h, free) {
      size = { w, h }
      region = free
      renderer.setPixelRatio(Math.min(devicePixelRatio, w < 820 ? 1.6 : 1.8))
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      solve()
    },
  }
}

/* ================= shapes ================= */
function round(w, d, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -d / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y).quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + d - r).quadraticCurveTo(x + w, y + d, x + w - r, y + d)
  s.lineTo(x + r, y + d).quadraticCurveTo(x, y + d, x, y + d - r)
  s.lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y)
  return s
}
function octagon(w, h, c) {
  const x = w / 2, y = h / 2
  return new THREE.Shape([[-x + c, -y], [x - c, -y], [x, -y + c], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c]].map(([a, b]) => new THREE.Vector2(a, b)))
}
function coinGeometry() {
  const pts = [[0, 0], [0.18, 0], [0.2, 0.012], [0.2, 0.056], [0.18, 0.068], [0.15, 0.068], [0.14, 0.058], [0, 0.058]]
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 28)
}
function bend(pts, r) {
  const path = new THREE.CurvePath()
  let from = pts[0]
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1], b = pts[i + 1]
    const ra = Math.min(r, p.distanceTo(a) * 0.45), rb = Math.min(r, p.distanceTo(b) * 0.45)
    const s = p.clone().add(a.clone().sub(p).setLength(ra)), e = p.clone().add(b.clone().sub(p).setLength(rb))
    path.add(new THREE.LineCurve3(from, s))
    path.add(new THREE.QuadraticBezierCurve3(s, p, e))
    from = e
  }
  path.add(new THREE.LineCurve3(from, pts.at(-1)))
  return path
}
function icon(c, id) {
  c.lineWidth = 9
  c.lineCap = c.lineJoin = 'round'
  c.beginPath()
  if (id === 'rainy') {
    c.arc(50, 52, 46, Math.PI, 0)
    c.quadraticCurveTo(84, 40, 73, 52); c.quadraticCurveTo(61, 40, 50, 52); c.quadraticCurveTo(39, 40, 27, 52); c.quadraticCurveTo(16, 40, 4, 52)
    c.fill()
    c.beginPath(); c.moveTo(50, 50); c.lineTo(50, 92); c.arc(61, 92, 11, Math.PI, 0, true); c.stroke()
  } else if (id === 'car') {
    c.moveTo(4, 78); c.lineTo(4, 54); c.lineTo(18, 48); c.lineTo(30, 24); c.lineTo(72, 24); c.lineTo(86, 48); c.lineTo(98, 54); c.lineTo(98, 78); c.closePath(); c.fill()
    c.beginPath(); c.arc(26, 80, 13, 0, 7); c.arc(76, 80, 13, 0, 7); c.fill()
    c.fillStyle = '#343334'
    c.beginPath(); c.moveTo(30, 47); c.lineTo(38, 32); c.lineTo(65, 32); c.lineTo(73, 47); c.fill()
    c.beginPath(); c.arc(26, 80, 5, 0, 7); c.fill(); c.beginPath(); c.arc(76, 80, 5, 0, 7); c.fill()
  } else if (id === 'trip') {
    c.moveTo(2, 50); c.lineTo(98, 8); c.lineTo(68, 96); c.lineTo(46, 64); c.closePath(); c.fill()
    c.strokeStyle = '#343334'; c.lineWidth = 6
    c.beginPath(); c.moveTo(46, 64); c.lineTo(92, 14); c.stroke()
  } else {
    c.moveTo(50, 6); c.lineTo(98, 48); c.lineTo(84, 48); c.lineTo(84, 94); c.lineTo(16, 94); c.lineTo(16, 48); c.lineTo(2, 48); c.closePath(); c.fill()
    c.fillStyle = '#343334'; c.fillRect(41, 60, 19, 34)
  }
}

/* ================= textures ================= */
const glowMap = (() => {
  const c = canvas(128, 128), x = c.getContext('2d')
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.42)'); g.addColorStop(0.7, 'rgba(255,255,255,.09)'); g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g; x.fillRect(0, 0, 128, 128)
  return texture(c)
})()
function glow(color, w, d, opacity, blending = THREE.AdditiveBlending) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowMap, color, transparent: true, opacity, depthWrite: false, blending, toneMapped: false }))
  m.renderOrder = 1
  return m
}
const flowMap = (() => {
  const c = canvas(256, 4), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 256, 0)
  g.addColorStop(0, '#d8d8d8'); g.addColorStop(0.72, '#e6e6e6'); g.addColorStop(0.9, '#ffffff'); g.addColorStop(1, '#d8d8d8')
  x.fillStyle = g; x.fillRect(0, 0, 256, 4)
  const t = texture(c); t.wrapS = THREE.RepeatWrapping
  return t
})()
const dashMap = (() => {
  const c = canvas(64, 4), x = c.getContext('2d')
  x.fillStyle = '#fff'; x.fillRect(0, 0, 40, 4)
  const t = texture(c); t.wrapS = THREE.RepeatWrapping
  return t
})()
function noise(n, amount, repeat) {
  const c = canvas(n, n), x = c.getContext('2d'), d = x.createImageData(n, n)
  for (let i = 0; i < d.data.length; i += 4) {
    const v = 255 * (1 - amount * Math.random())
    d.data.set([v, v, v, 255], i)
  }
  x.putImageData(d, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat / 60, repeat / 60)
  return t
}
// Hand-trowelled plaster: big soft strokes, very low contrast
function plaster() {
  const c = canvas(1024, 1024), x = c.getContext('2d')
  x.fillStyle = '#f4efe9'; x.fillRect(0, 0, 1024, 1024)
  let s = 7
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 260; i++) {
    x.save()
    x.translate(rnd() * 1024, rnd() * 1024)
    x.rotate(-0.5 + rnd() * 0.7)
    x.scale(1, 0.12 + rnd() * 0.25)
    const r = 40 + rnd() * 170, g = x.createRadialGradient(0, 0, 0, 0, 0, r), tone = rnd() > 0.5 ? '255,250,244' : '196,180,164'
    g.addColorStop(0, `rgba(${tone},.17)`); g.addColorStop(0.8, `rgba(${tone},.1)`); g.addColorStop(1, `rgba(${tone},0)`)
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill()
    x.restore()
  }
  const t = texture(c)
  t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping
  t.repeat.set(6, 6)
  return t
}
// A small softbox studio for the metal to reflect
function studio(renderer) {
  const s = new THREE.Scene()
  s.background = new THREE.Color('#8f7f70')
  const panel = (w, h, x, y, z, i, c = '#fff3e2') => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }))
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m)
  }
  panel(14, 9, -9, 9, -5, 7)
  panel(9, 5, 9, 8, 5, 2.4)
  panel(18, 3, 0, 3, 12, 1.4, '#ffd9ab')
  panel(40, 40, 0, -8, 0, 0.55, '#c08a55')
  const pm = new THREE.PMREMGenerator(renderer)
  const t = pm.fromScene(s, 0.03).texture
  pm.dispose()
  return t
}
