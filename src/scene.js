import * as THREE from 'three'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LINES, POTS } from './plan.js'

/* A printed diagram that happens to be 3D: flat inks, hard shadows, black outlines.
   Every colour has one job. Yellow is money, blue is money being saved, ink is structure.
   One coin in a rack is $100. */
export const COIN = 100
const INK = '#1c1216', PINK = '#f7aebd', SHADE = '#e48ca1', BLUE = '#2340d9'
const FONT = '"Hepta Slab Variable", Rockwell, serif'

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const lerp = (a, b, k) => a + (b - a) * k
const smooth = (k) => k * k * (3 - 2 * k)
const land = (k) => 1 - (1 - k) ** 4 // things land and stop, no bounce
const V = (x, y, z) => new THREE.Vector3(x, y, z)
const money = (n) => '$' + Math.round(n).toLocaleString('en-US')

/* Flat ink per facing: top, front, side. No lights involved. */
function flat(top, front, side) {
  return new THREE.ShaderMaterial({
    uniforms: { a: { value: new THREE.Color(top) }, b: { value: new THREE.Color(front) }, c: { value: new THREE.Color(side) } },
    vertexShader: `varying vec3 vN; void main(){ vec4 p=vec4(position,1.); vec3 n=normal;
      #ifdef USE_INSTANCING
      p=instanceMatrix*p; n=mat3(instanceMatrix)*n;
      #endif
      vN=normalize(mat3(modelMatrix)*n); gl_Position=projectionMatrix*viewMatrix*modelMatrix*p; }`,
    fragmentShader: `uniform vec3 a,b,c; varying vec3 vN; void main(){
      gl_FragColor=vec4(vN.y>.5?a:(vN.z>.5?b:c),1.);
      #include <colorspace_fragment>
    }`,
  })
}
const paper = flat('#ffffff', '#f6d9df', '#d99bab')
const gold = flat('#ffc61a', '#eda600', '#c17d00')
const ink = new THREE.MeshBasicMaterial({ color: INK, side: THREE.DoubleSide })
const solid = (color) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
const hull = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide })

const Y = 0.2 // height of every board and track
const LINE_X = [-5, -3, -1, 1, 3, 5]
const RAIL_Z = -3.7
const SITES = {
  rainy: { x: -7.4, z: 2.5, cols: 3, rows: 1 },
  car: { x: -7.4, z: 6.2, cols: 4, rows: 1 },
  trip: { x: -0.4, z: 8.3, cols: 2, rows: 1 },
  home: { x: 7.6, z: 4.3, cols: 5, rows: 4 },
}
const STACK = 10, GAP = 0.6, R = 0.25, H = 0.085

export function createScene(el, { reduced = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true })
  renderer.toneMapping = THREE.NoToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(PINK)
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 200)

  const sun = new THREE.DirectionalLight('#fff', 1)
  sun.position.set(-13, 20, -9)
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  sun.shadow.radius = 1
  sun.shadow.bias = -0.0015
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 60 })
  scene.add(sun, sun.target)
  const shadowOn = (w, d, x, y, z, color, parent) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color, opacity: 1 }))
    m.position.set(x, y, z)
    m.receiveShadow = true
    parent.add(m)
  }
  shadowOn(120, 120, 0, 0, 0, SHADE, scene)

  const pen = new LineMaterial({ color: INK, linewidth: 2.8 })
  const lines = (positions, parent) => {
    const g = new LineSegmentsGeometry()
    g.setPositions(positions)
    const l = new LineSegments2(g, pen)
    parent.add(l)
    return l
  }

  /* ---------- build steps ---------- */
  const steps = []
  const step = (track, from, to, fn) => steps.push({ track, from, to, fn, last: -1 })
  const drop = (obj, track, from, len, height = 2.4) => {
    const y = obj.position.y
    step(track, from, from + len, (k) => {
      obj.visible = k > 0.001
      obj.position.y = y + (1 - land(k)) * height
      obj.scale.setScalar(lerp(0.6, 1, land(k)))
    })
  }
  const group = (x, y, z, parent = scene) => {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    parent.add(g)
    return g
  }
  const block = (w, h, d, x, y, z, parent, mat = paper) => {
    const geo = new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z)
    const m = new THREE.Mesh(geo, mat)
    m.castShadow = true
    parent.add(m)
    lines(new THREE.EdgesGeometry(geo).attributes.position.array, parent)
    return m
  }
  const face = (w, d, x, y, z, parent, px = 200) => {
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(w * px), height: Math.round(d * px) })
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true }))
    m.position.set(x, y + 0.004, z)
    parent.add(m)
    return { ctx: c.getContext('2d'), w: c.width, h: c.height, t }
  }

  /* ---------- tracks the coins run along ---------- */
  const tracks = []
  function ribbon(pts, width, y, dash) {
    const n = pts.length, pos = [], idx = []
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1
      pos.push(p.x - (dz / l) * width / 2, y, p.z + (dx / l) * width / 2, p.x + (dz / l) * width / 2, y, p.z - (dx / l) * width / 2)
      if (i < n - 1 && !(dash && i % 6 > 2)) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    return g
  }
  function track(corners, { color, build, from, to, flow, dashed = false, lift = 0, skip = 0 }) {
    const curve = bend(corners.map(([x, z]) => V(x, 0, z)), 0.5)
    const len = curve.getLength(), n = Math.max(8, Math.round(len * 12))
    const pts = curve.getSpacedPoints(n)
    const parts = dashed
      ? [new THREE.Mesh(ribbon(pts, 0.09, 0.02, true), ink)]
      : [new THREE.Mesh(ribbon(pts, 0.7, Y + lift, false), ink), new THREE.Mesh(ribbon(pts, 0.6, Y + lift + 0.012, false), solid(color))]
    if (!dashed) parts[0].castShadow = true
    parts.forEach((p) => scene.add(p))
    const t = { pts, len, flow, skip, grown: 0, y: dashed ? 0.05 : Y + lift + 0.045, spacing: 0 }
    const counts = parts.map((p) => p.geometry.index.count)
    step(build, from, to, (k) => {
      t.grown = smooth(k)
      parts.forEach((p, i) => { p.geometry.setDrawRange(0, Math.floor((counts[i] / 6) * t.grown) * 6); p.visible = k > 0 })
    })
    tracks.push(t)
  }

  /* ---------- coins ---------- */
  const coinGeo = new THREE.CylinderGeometry(R, R, H, 28).translate(0, H / 2, 0)
  const hullGeo = new THREE.CylinderGeometry(R + 0.03, R + 0.03, H + 0.035, 28).translate(0, H / 2, 0)
  function coins(max, parent, shadow) {
    const a = new THREE.InstancedMesh(coinGeo, gold, max), b = new THREE.InstancedMesh(hullGeo, hull, max)
    b.instanceMatrix = a.instanceMatrix
    a.castShadow = shadow
    a.frustumCulled = b.frustumCulled = false
    a.count = b.count = 0
    parent.add(a, b)
    return { set: (i, m) => a.setMatrixAt(i, m), done: (n) => { a.count = b.count = n; a.instanceMatrix.needsUpdate = true } }
  }

  /* ---------- the counter: pay comes in from the left ---------- */
  const counter = group(0, 0, -2.6)
  block(12.6, 0.18, 3.6, 0, 0, 0, counter)
  shadowOn(12.5, 3.5, 0, 0.184, 0, '#f3cdd5', counter)
  drop(counter, 'intro', 0, 0.22, 4)
  track([[-34, RAIL_Z], [5.35, RAIL_Z]], { color: '#ffffff', build: 'intro', from: 0.12, to: 0.5, flow: 'pay', lift: 0.03 })
  const payFace = (() => {
    const g = group(-8.4, 0, RAIL_Z + 1.05)
    block(2.9, 0.3, 0.95, 0, 0, 0, g)
    drop(g, 'intro', 0.34, 0.16)
    return face(2.9, 0.95, 0, 0.3, 0, g)
  })()

  const savedLine = (l) => !!l.pot
  const slots = LINES.map((l, i) => {
    const x = LINE_X[i], at = 0.36 + i * 0.055
    track([[x, RAIL_Z], [x, -0.3]], { color: savedLine(l) ? BLUE : '#ffffff', build: 'intro', from: at, to: at + 0.16, flow: l.id, skip: 0.62 })
    const g = group(x, 0, 0.1)
    block(1.72, 0.55, 1.05, 0, 0, 0, g)
    block(0.62, 0.2, 0.02, 0, 0.2, -0.535, g, ink)
    drop(g, 'intro', at + 0.1, 0.18)
    return face(1.72, 1.05, 0, 0.55, 0, g, 260)
  })

  /* ---------- racks: one coin is $100, ten to a stack ---------- */
  const potAt = { rainy: 0.13, car: 0.27, trip: 0.38, home: 0.47 }
  const m4 = new THREE.Matrix4()
  const pots = POTS.map((p) => {
    const s = SITES[p.id], at = potAt[p.id]
    const w = Math.max(3.5, s.cols * GAP + 0.6), d = s.rows * GAP + 1.5
    const g = group(s.x, 0, s.z)
    block(w, 0.18, d, 0, 0, 0, g)
    shadowOn(w - 0.06, d - 0.06, 0, 0.184, 0, '#f3cdd5', g)
    const label = face(w, 0.98, 0, 0.19, d / 2 - 0.52, g)
    drop(g, 'scroll', at, 0.07, 3)

    const spots = []
    for (let r = 0; r < s.rows; r++) for (let c = 0; c < s.cols; c++) spots.push([(c - (s.cols - 1) / 2) * GAP, -d / 2 + 0.45 + r * GAP])
    // A wire tube per stack, exactly as tall as the goal
    const need = p.goal / COIN, wire = []
    spots.forEach(([x, z], i) => {
      const tall = 0.19 + Math.min(STACK, need - i * STACK) * H + 0.03, r = R + 0.045
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * 6.2832, b = ((k + 1) / 24) * 6.2832
        for (const y of s.rows > 1 ? [0.195] : [0.195, tall]) wire.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r, x + Math.cos(b) * r, y, z + Math.sin(b) * r)
      }
      if (s.rows === 1) for (const a of [0.5, 2.6, 4.7]) wire.push(x + Math.cos(a) * r, 0.195, z + Math.sin(a) * r, x + Math.cos(a) * r, tall, z + Math.sin(a) * r)
    })
    lines(wire, g)
    return { ...p, label, spots, coins: coins(600, g, true), shown: 0, target: 0, last: -1 }
  })
  function place(p) {
    const n = Math.min(600, Math.ceil(p.shown - 0.001)), cap = p.goal / COIN, k = p.spots.length
    for (let i = 0; i < n; i++) {
      // Past the goal, coins keep piling on top of the stacks
      const s = i < cap ? Math.floor(i / STACK) : (i - cap) % k
      const h = i < cap ? i % STACK : Math.min(STACK, cap - s * STACK) + Math.floor((i - cap) / k)
      const fall = i === n - 1 ? n - p.shown : 0
      p.coins.set(i, m4.makeTranslation(p.spots[s][0], 0.195 + h * H + fall * 1.2, p.spots[s][1]))
    }
    p.coins.done(n)
  }

  /* ---------- tracks out to the racks, and overflow between them ---------- */
  const out = (corners, from, to, flow) => track(corners, { color: BLUE, build: 'scroll', from, to, flow })
  out([[-5, 0.65], [-5, 2.3], [-5.6, 2.3]], 0.07, 0.15, 'rainy')
  out([[3, 0.65], [3, 4.6], [-0.4, 4.6], [-0.4, 7.2]], 0.29, 0.4, 'trip')
  out([[5, 0.65], [5, 4.3], [5.8, 4.3]], 0.4, 0.49, 'home')
  const spill = (corners, from, to, flow) => track(corners, { build: 'scroll', from, to, flow, dashed: true })
  spill([[-7.4, 3.6], [-7.4, 5.1]], 0.25, 0.3, 'spill1')
  spill([[-5.6, 6.2], [-4, 6.2], [-4, 8.3], [-2.2, 8.3]], 0.33, 0.41, 'spill2')
  spill([[1.4, 8.3], [7.6, 8.3], [7.6, 6.3]], 0.44, 0.53, 'spill3')
  const moving = coins(700, scene, false)

  /* ---------- lettering ---------- */
  function text(f, rows) {
    f.ctx.clearRect(0, 0, f.w, f.h)
    for (const { s, x, y, size, weight = 600, align = 'left', color = INK } of rows) {
      f.ctx.font = `${weight} ${size * f.h}px ${FONT}`
      f.ctx.textAlign = align
      f.ctx.fillStyle = color
      f.ctx.fillText(s, x * f.w, y * f.h)
    }
    f.t.needsUpdate = true
  }
  let state = null, dirty = false
  function redraw() {
    dirty = false
    const a = state.amounts, b = state.balances
    text(payFace, [{ s: `Pay ${money(state.pay)}`, x: 0.5, y: 0.66, size: 0.46, weight: 700, align: 'center' }])
    LINES.forEach((l, i) => text(slots[i], [
      { s: l.name, x: 0.5, y: 0.42, size: 0.25, weight: 500, align: 'center' },
      { s: money(a[l.id]), x: 0.5, y: 0.8, size: 0.34, weight: 750, align: 'center' },
    ]))
    for (const p of pots) {
      text(p.label, [
        { s: p.name, x: 0.06, y: 0.45, size: 0.34, weight: 750 },
        { s: `${money(b[p.id])} of ${money(p.goal)}`, x: 0.06, y: 0.8, size: 0.235, weight: 450 },
      ])
      p.target = b[p.id] / COIN
    }
    // Coins per track follow the money: the bigger the amount, the closer they run
    const full = (id) => b[id] >= POTS.find((p) => p.id === id).goal
    const on = state.overflow
    const s1 = on && full('rainy') ? a.rainy : 0
    const s2 = on && full('car') ? s1 : 0
    const s3 = on && full('trip') ? a.trip + s2 : 0
    const amount = { ...a, pay: state.pay, spill1: s1, spill2: s2, spill3: s3 }
    for (const t of tracks) t.spacing = amount[t.flow] > 0 ? Math.max(0.56, 760 / amount[t.flow]) : 0
  }

  /* ---------- camera: parallel projection, like a diagram ---------- */
  const shot = (at, yaw, pitch, look, wide, dx, dy, o) => ({ at, yaw, pitch, look, wide, dx, dy, ...o })
  const shots = [
    shot(0, -24, 38, V(0, 0, -1.4), 18.2, 0.06, 0.2),
    shot(0.06, -24, 38, V(0, 0, -1.4), 18.2, 0.06, 0.2),
    shot(0.17, 30, 34, V(-6.3, 0, 1.4), 12.5, 0.12, -0.04),
    shot(0.25, 30, 34, V(-6.3, 0, 1.6), 12.5, 0.12, -0.04),
    shot(0.33, 30, 36, V(-6.2, 0, 4.4), 13, 0.12, -0.04),
    shot(0.41, 28, 36, V(-4.6, 0, 5.2), 14, 0.1, -0.04),
    shot(0.52, 24, 38, V(5.6, 0, 4.4), 14.5, -0.1, -0.03),
    shot(0.6, 24, 38, V(5.6, 0, 4.4), 14.5, -0.1, -0.03),
    shot(0.76, 0, 60, V(0, 0, 2.3), 19.8, 0, 0, { end: true }),
    shot(1, 0, 60, V(0, 0, 2.3), 19.8, 0, 0, { end: true }),
  ]
  let size = { w: 1, h: 1 }, region = null, solved = []
  const solve = () => {
    const aspect = size.w / size.h, small = size.w < 820
    solved = shots.map((s) => {
      let { wide, dx, dy } = s
      if (s.end) {
        const f = region ?? { x: 0, y: 0.2, w: 1, h: 0.72 }
        wide = Math.max(wide / f.w, (15.8 / f.h) * aspect)
        dx = f.x + f.w / 2 - 0.5
        dy = f.y + f.h / 2 - 0.5
      } else if (small) {
        wide *= aspect < 0.7 ? 0.72 : 0.84
        dx = 0
        dy = 0.17
      } else wide = Math.max(wide, wide * (aspect / 1.75))
      return { ...s, wide, dx, dy }
    })
  }
  const look = V(0, 0, 0)
  function frame(scroll) {
    let i = 0
    while (i < solved.length - 2 && scroll > solved[i + 1].at) i++
    const a = solved[i], b = solved[i + 1]
    const k = smooth(clamp((scroll - a.at) / (b.at - a.at)))
    const yaw = (lerp(a.yaw, b.yaw, k) * Math.PI) / 180, pitch = (lerp(a.pitch, b.pitch, k) * Math.PI) / 180
    const w = lerp(a.wide, b.wide, k), h = (w * size.h) / size.w
    look.lerpVectors(a.look, b.look, k)
    camera.left = -w / 2; camera.right = w / 2; camera.top = h / 2; camera.bottom = -h / 2
    camera.position.set(look.x + Math.sin(yaw) * Math.cos(pitch) * 70, Math.sin(pitch) * 70, look.z + Math.cos(yaw) * Math.cos(pitch) * 70)
    camera.lookAt(look)
    camera.setViewOffset(size.w, size.h, -lerp(a.dx, b.dx, k) * size.w, -lerp(a.dy, b.dy, k) * size.h, size.w, size.h)
  }

  function render(intro, scroll, dt, t) {
    if (dirty && state) redraw()
    let changed = false
    for (const s of steps) {
      const k = clamp(((s.track === 'intro' ? intro : scroll) - s.from) / (s.to - s.from))
      if (k !== s.last) { s.fn(k); s.last = k; changed = true }
    }
    for (const p of pots) {
      const goal = scroll > potAt[p.id] + 0.05 ? p.target : 0
      p.shown = reduced || Math.abs(goal - p.shown) < 0.02 ? goal : lerp(p.shown, goal, 1 - Math.exp(-dt * 5))
      if (p.shown !== p.last) { place(p); p.last = p.shown; changed = true }
    }
    let n = 0
    const clock = reduced ? 0.4 : t * 0.9
    for (const tr of tracks) {
      if (!tr.spacing || tr.grown < 0.05) continue
      const end = tr.len * tr.grown - 0.2
      for (let d = tr.skip + (clock % tr.spacing); d < end && n < 700; d += tr.spacing) {
        const f = (d / tr.len) * (tr.pts.length - 1), i = Math.floor(f), a = tr.pts[i], b = tr.pts[Math.min(i + 1, tr.pts.length - 1)]
        moving.set(n++, m4.makeTranslation(lerp(a.x, b.x, f - i), tr.y, lerp(a.z, b.z, f - i)))
      }
    }
    moving.done(n)
    renderer.shadowMap.autoUpdate = changed
    frame(scroll)
    renderer.render(scene, camera)
  }

  return {
    render,
    setState: (s) => { state = s; dirty = true },
    refresh: () => { dirty = true },
    resize(w, h, free) {
      size = { w, h }
      region = free
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
      renderer.setSize(w, h, false)
      solve()
    },
  }
}

function bend(pts, r) {
  const path = new THREE.CurvePath()
  let from = pts[0]
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1], b = pts[i + 1]
    const s = p.clone().add(a.clone().sub(p).setLength(Math.min(r, p.distanceTo(a) * 0.48)))
    const e = p.clone().add(b.clone().sub(p).setLength(Math.min(r, p.distanceTo(b) * 0.48)))
    path.add(new THREE.LineCurve3(from, s))
    path.add(new THREE.QuadraticBezierCurve3(s, p, e))
    from = e
  }
  path.add(new THREE.LineCurve3(from, pts.at(-1)))
  return path
}
