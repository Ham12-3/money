// The live 3D scene behind the page. main.js says where each object goes (from elements on
// the page) and how full each pot is; this file draws it, then puts ribbed glass and grain on top.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import models from './models/objects.glb?inline'

const VIEW = 10 // world units from the top of the window to the bottom, at z = 0
const FOV = 26
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const ease = (t) => t * t * (3 - 2 * t)
const C = (h) => new THREE.Color(h)
const rnd = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x) }

/* ---------- surfaces drawn in code ---------- */
function drawn(w, h, tile, paint) {
  const make = (bump) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h
    paint(c.getContext('2d'), w, h, bump)
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(1 / tile[0], 1 / tile[1]); t.anisotropy = 8
    if (!bump) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  return { map: make(false), bumpMap: make(true) }
}
const speckle = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { const v = Math.random() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${a * Math.random()})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 2) } }
const brick = () => drawn(1024, 680, [0.9, 0.6], (g, w, h, bump) => {
  g.fillStyle = bump ? '#333' : '#8f877c'; g.fillRect(0, 0, w, h)
  const bw = w / 4, bh = h / 8, m = 9
  for (let r = 0; r < 8; r++) for (let c = -1; c < 5; c++) {
    const k = r * 7 + ((c + 4) % 4), x = c * bw + (r % 2 ? bw / 2 : 0)
    g.fillStyle = bump ? `hsl(0 0% ${76 + rnd(k) * 16}%)` : `hsl(${9 + rnd(k) * 11} ${34 + rnd(k + 90) * 16}% ${27 + rnd(k + 40) * 14}%)`
    g.beginPath(); g.roundRect(x + m / 2, r * bh + m / 2, bw - m, bh - m, 5); g.fill()
  }
  speckle(g, w, h, 9000, bump ? 0.3 : 0.16)
})
const slate = () => drawn(1024, 512, [1.2, 0.6], (g, w, h, bump) => {
  g.fillStyle = '#111'; g.fillRect(0, 0, w, h)
  const sw = w / 4, sh = h / 3
  for (let r = 0; r < 3; r++) for (let c = -1; c < 5; c++) {
    const k = r * 5 + ((c + 4) % 4), x = c * sw + (r % 2 ? sw / 2 : 0), l = g.createLinearGradient(0, r * sh, 0, (r + 1) * sh), v = 26 + rnd(k) * 11
    if (bump) { l.addColorStop(0, '#444'); l.addColorStop(1, '#eee') } else { l.addColorStop(0, `hsl(214 12% ${v * 0.7}%)`); l.addColorStop(1, `hsl(214 10% ${v}%)`) }
    g.fillStyle = l; g.fillRect(x + 2, r * sh, sw - 4, sh - 4)
  }
  speckle(g, w, h, 6000, 0.12)
})

/* ---------- a photo studio, for the reflections ---------- */
function studio(renderer) {
  const s = new THREE.Scene()
  s.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 p;void main(){float h=p.y;vec3 c=mix(vec3(.012,.016,.03),vec3(.05,.08,.15),smoothstep(-.3,.9,h));c+=vec3(.55,.30,.16)*.35*exp(-pow((h+.04)*7.,2.))*smoothstep(-.2,.9,-p.z);gl_FragColor=vec4(c,1.);}',
  })))
  const box = (x, y, z, w, h, col, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: C(col).multiplyScalar(k), side: THREE.DoubleSide }))
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m)
  }
  box(-14, 5, 3, 3.2, 20, '#bfe0ff', 9)    // tall cool strip, left
  box(13, 3, -9, 2.4, 22, '#9fd0ff', 11)   // rim, behind right
  box(-11, 1, -13, 2, 18, '#8fc6ff', 8)    // rim, behind left
  box(3, 15, 3, 16, 5, '#fff0dc', 5)       // overhead
  box(12, -2, 10, 5, 7, '#ffb27a', 2.6)    // warm bounce
  box(-3, -13, 6, 12, 3, '#ff9d6b', 1.1)   // low warm
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, 0.018, 0.1, 100).texture
  p.dispose()
  return t
}

/* ---------- materials ---------- */
function palette() {
  const P = (o) => new THREE.MeshPhysicalMaterial(o)
  // Paint that rises up an object as its pot fills, over grey primer
  const rising = (color, o) => {
    const m = P({ color, ...o })
    m.userData.u = { uRise: { value: new THREE.Vector2(0, 1) }, uFill: { value: 1 } }
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, m.userData.u)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;uniform vec2 uRise;uniform float uFill;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float lv=(vW.y-uRise.x)/max(.001,uRise.y-uRise.x)+.018*sin(vW.x*5.+vW.z*3.);
          float wet=smoothstep(uFill*1.08-.02,uFill*1.08-.045,lv);
          diffuseColor.rgb=mix(vec3(.105,.115,.13),diffuseColor.rgb,wet);`)
    }
    return m
  }
  return {
    brass: P({ color: '#d9a14e', metalness: 1, roughness: 0.27 }),
    silver: P({ color: '#c9ced4', metalness: 1, roughness: 0.33 }),
    chrome: P({ color: '#e2e6ea', metalness: 1, roughness: 0.12 }),
    metal: P({ color: '#8f969e', metalness: 1, roughness: 0.42 }),
    rim: P({ color: '#50565e', metalness: 1, roughness: 0.3 }),
    dark: P({ color: '#0c0e12', roughness: 0.55 }),
    trim: P({ color: '#07080a', roughness: 0.28, clearcoat: 0.6 }),
    tyre: P({ color: '#0b0b0c', roughness: 0.82 }),
    black: P({ color: '#0b0c0e', roughness: 0.4, clearcoat: 0.4 }),
    cloth: rising('#0c8f86', { roughness: 0.62, sheen: 1, sheenRoughness: 0.5, sheenColor: C('#7fe5d6'), side: THREE.DoubleSide }),
    paint: rising('#c4100f', { roughness: 0.34, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04 }),
    tram: rising('#f2a900', { roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.1 }),
    cream: P({ color: '#e9e2d0', roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
    door: P({ color: '#12456b', roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 }),
    wood: P({ color: '#5a3018', roughness: 0.42, clearcoat: 0.5 }),
    timber: P({ color: '#dcdad2', roughness: 0.45 }),
    stone: P({ color: '#a89f90', roughness: 0.85 }),
    clay: P({ color: '#8c4a30', roughness: 0.8 }),
    brick: P({ ...brick(), bumpScale: 2.2, roughness: 0.88 }),
    slate: P({ ...slate(), bumpScale: 2.6, roughness: 0.5 }),
    plaster: P({ color: '#6b4c33', roughness: 0.95, emissive: '#ff9a45', side: THREE.DoubleSide }),
    curtain: P({ color: '#b9a78c', roughness: 0.95, emissive: '#ff8a3a', side: THREE.DoubleSide }),
    lit: P({ color: '#fff', emissive: '#ffd9a0', side: THREE.DoubleSide }),
    sign: P({ color: '#fff', emissive: '#ffe3ae', emissiveIntensity: 2.2 }),
    headlight: P({ color: '#dfe6ee', roughness: 0.12, clearcoat: 1, emissive: '#fff1d6' }),
    tail: P({ color: '#5d0705', roughness: 0.25, clearcoat: 1, emissive: '#ff1a0a' }),
    glass: P({ color: '#0a1016', roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.36, depthWrite: false }),
  }
}

/* ---------- the last pass: sky, ribbed glass, glow, grain ---------- */
const POST = /* glsl */`
precision highp float;
uniform sampler2D tex;uniform vec2 res;uniform float dpr,time,light,ribW,grain;uniform vec2 rib;uniform vec3 sun;
in vec2 uv;out vec4 o;
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 sky(vec2 p){
  vec3 t=mix(mix(vec3(.0012,.002,.0065),vec3(.010,.021,.050),smoothstep(0.,.5,light)),vec3(.075,.135,.215),smoothstep(.45,1.,light));
  vec3 b=mix(mix(vec3(.0035,.0085,.024),vec3(.032,.064,.118),smoothstep(0.,.5,light)),vec3(.275,.165,.080),smoothstep(.6,1.,light));
  vec3 c=mix(b,t,smoothstep(-.05,.85,p.y));
  vec2 d=(p-sun.xy)*vec2(res.x/res.y,1.);
  return c+mix(vec3(.018,.042,.082),vec3(.26,.15,.06),smoothstep(.55,1.,light))*sun.z*exp(-dot(d,d)*3.2);
}
vec3 aces(vec3 x){x*=.92;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
vec4 blur(vec2 p,float l){vec2 e=exp2(l)/res*.6;return (textureLod(tex,p+e,l)+textureLod(tex,p-e,l)+textureLod(tex,p+vec2(e.x,-e.y),l)+textureLod(tex,p+vec2(-e.x,e.y),l))*.25;}
void main(){
  vec2 p=uv;float px=uv.x*res.x/dpr,w=ribW,a=rib.x*res.x/dpr,b=rib.y*res.x/dpr;
  a=floor(a/w)*w;b=ceil(b/w)*w;
  float in_=step(a,px)*step(px,b-.001)*step(.004,rib.y-rib.x),u=fract(px/w)-.5,edge=0.;
  vec4 c;
  if(in_>.5){
    // Each rib is a thick lens: it squeezes a wider slice of the scene into its own width
    float bend=(u+1.1*u*u*u)*w*4.2,q=((floor(px/w)+.5)*w+bend)*dpr/res.x;
    p.x=q;float s=.0011;
    c=vec4(0.);for(int i=-2;i<=2;i++){float k=float(i);c+=textureLod(tex,vec2(q+k*s,uv.y),1.2+abs(u)*1.6);}c/=5.;
    edge=smoothstep(.40,.5,abs(u));
  }else c=textureLod(tex,uv,0.);
  vec4 g=blur(p,3.)*.35+blur(p,5.)*.4+blur(p,6.5)*.45;
  vec3 col=sky(mix(uv,p,.35))*(1.-clamp(c.a,0.,1.))+c.rgb+g.rgb*.10;
  col*=1.-.42*edge*in_;col+=in_*vec3(.35,.5,.75)*.035*smoothstep(.30,.16,abs(u+.27))*(.3+light);
  vec2 v=uv-.5;col*=1.-.55*dot(v,v);
  col=pow(aces(col),vec3(1./2.2));
  float n=h12(floor(gl_FragCoord.xy/max(1.,dpr*.8))+fract(time)*vec2(311.,173.))-.5;
  o=vec4(col+n*grain*(.35+.65*sqrt(max(0.,dot(col,vec3(.33))))),1.);
}`

export async function createScene(canvas) {
  let renderer
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' }) } catch { return null }
  renderer.toneMapping = THREE.NoToneMapping
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.setClearColor(0, 0)

  const scene = new THREE.Scene()
  scene.environment = studio(renderer)
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 80)
  camera.position.z = VIEW / 2 / Math.tan((FOV / 2) * (Math.PI / 180))
  const key = new THREE.DirectionalLight('#dcebff', 1.5)
  key.position.set(-6, 11, 9); key.castShadow = true
  key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 8, bottom: -8, near: 1, far: 34 })
  scene.add(key)

  /* models */
  const raw = Uint8Array.from(atob(models.slice(models.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const gltf = await loader.parseAsync(raw, '')
  const skin = palette(), small = palette(), kit = {}, size = {}
  const dress = (g, s) => g.traverse((o) => { if (o.isMesh) { o.material = s[o.material.name] ?? o.material; o.castShadow = o.receiveShadow = !o.material.transparent } })
  for (const g of [...gltf.scene.children]) {
    g.position.set(0, 0, 0); g.updateMatrixWorld(true)
    size[g.name] = new THREE.Box3().setFromObject(g)
    kit[g.name] = g
  }
  const minis = {}
  for (const n of ['umbrella', 'car', 'tram', 'house']) minis[n] = kit[n].clone(true)
  for (const n in kit) dress(kit[n], skin)
  for (const n in minis) dress(minis[n], small)

  // Every object sits in a holder: the holder is placed, the object inside keeps its own centre
  const hold = (g, n) => {
    const b = size[n], h = new THREE.Group(), c = b.getCenter(new THREE.Vector3())
    g.position.set(-c.x, n === 'coin' || n === 'key' ? -c.y : -b.min.y, -c.z)
    h.add(g); h.visible = false; scene.add(h); return h
  }
  const big = {}, mini = {}
  for (const n of ['coin', 'umbrella', 'car', 'tram', 'house', 'key']) big[n] = hold(kit[n], n)
  for (const n in minis) mini[n] = hold(minis[n], n)
  const coin2 = big.coin.clone(true); scene.add(coin2)

  // Stack coins: one shared pool of instances
  const pools = { disc: { max: 420, used: 0, parts: [] }, dischd: { max: 60, used: 0, parts: [] } }
  for (const n in pools) {
    kit[n].updateMatrixWorld(true)
    kit[n].traverse((o) => {
      if (!o.isMesh) return
      const m = new THREE.InstancedMesh(o.geometry, o.material, pools[n].max)
      m.userData.base = o.matrixWorld.clone(); m.frustumCulled = false; m.castShadow = m.receiveShadow = true
      pools[n].parts.push(m); scene.add(m)
    })
  }
  const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S3 = new THREE.Vector3(), EU = new THREE.Euler()
  const THICK = 0.092 // coin height for a radius of 1, after flattening
  function place(kind, x, y, z, r, tilt, spin) {
    const P = pools[kind]
    if (P.used >= P.max) return
    M.compose(V.set(x, y, z), Q.setFromEuler(EU.set(tilt, spin, 0)), S3.set(r, r * (THICK / 0.15), r))
    for (const m of P.parts) m.setMatrixAt(P.used, M2.multiplyMatrices(M, m.userData.base))
    P.used++
  }
  // A stack whose newest coin slides in from the side. Returns the height of its top.
  function stack(kind, x, y, z, r, n, tilt, seed, from = 1) {
    const h = r * THICK, whole = Math.floor(n), f = n - whole, up = new THREE.Vector3(0, Math.cos(tilt), Math.sin(tilt))
    const at = (i, dx = 0) => { const k = (i + 0.5) * h; place(kind, x + dx + (rnd(seed + i) - 0.5) * r * 0.05, y + up.y * k, z + up.z * k + (rnd(seed + i + 50) - 0.5) * r * 0.04, r, tilt, rnd(seed + i + 9) * 6.28) }
    for (let i = 0; i < whole; i++) at(i)
    const open = ease(clamp(f * 2.2))
    if (f > 0.001) at(whole, from * (1 - ease(clamp((f - 0.12) * 1.4))) * r * 3.4)
    const k = (whole + (f > 0.001 ? open : 0)) * h
    return V.set(x, y + up.y * k, z + up.z * k).clone()
  }

  /* rain */
  const drops = 1100, rg = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1)), seeds = new Float32Array(drops * 4)
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random()
  rg.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4)); rg.instanceCount = drops
  const rain = new THREE.Mesh(rg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, amount: { value: 0 }, at: { value: new THREE.Vector4() }, span: { value: 10 } },
    vertexShader: `attribute vec4 seed;uniform float time,span;uniform vec4 at;varying vec2 q;varying float a;
      void main(){q=uv;float z=mix(-7.,5.,seed.y),v=mix(9.,13.,seed.z);vec3 p=vec3((seed.x-.5)*span*1.5,mod(seed.w*17.-time*v,17.)-8.5,z);
      float d=length(vec2(p.x-at.x,p.z-at.z)),dry=step(d,at.w)*step(p.y,at.y);a=(1.-dry)*mix(.10,.42,seed.z)*smoothstep(-7.,3.,z);
      p.xy+=vec2(position.x*.014,position.y*mix(.35,.8,seed.z));gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: 'varying vec2 q;varying float a;uniform float amount;void main(){float f=a*amount*smoothstep(0.,.5,q.x)*smoothstep(1.,.5,q.x)*smoothstep(0.,.8,q.y)*smoothstep(1.,.92,q.y);gl_FragColor=vec4(vec3(.62,.78,1.),f);}',
  }))
  rain.frustumCulled = false; scene.add(rain)

  /* targets */
  const rt = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter })
  const U = { tex: { value: rt.texture }, res: { value: new THREE.Vector2(1, 1) }, dpr: { value: 1 }, time: { value: 0 }, light: { value: 0 }, ribW: { value: 36 }, grain: { value: 0.085 }, rib: { value: new THREE.Vector2(0, 0.5) }, sun: { value: new THREE.Vector3(0.7, 0.6, 1) } }
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, uniforms: U, vertexShader: 'in vec3 position;out vec2 uv;void main(){uv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: POST }))
  const post = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  post.add(quad); quad.frustumCulled = false

  let W = 1, H = 1, unit = 1
  function resize(w, h, ratio) {
    W = w; H = h; unit = VIEW / H
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false)
    rt.setSize(Math.round(w * ratio), Math.round(h * ratio))
    camera.aspect = w / h; camera.updateProjectionMatrix()
    U.res.value.set(w * ratio, h * ratio); U.dpr.value = ratio; U.ribW.value = w < 700 ? 22 : clamp(w / 40, 28, 48)
  }
  // Page pixels to world units
  const X = (x) => (x - W / 2) * unit, Y = (y) => (H / 2 - y) * unit

  const POSE = { umbrella: [0.16, 0.5, 0.10], car: [0.16, -0.72, 0], tram: [0.15, -0.62, 0], house: [0.13, -0.50, 0] }
  const REACH = { umbrella: 1.0, car: 2.72, tram: 4.5, house: 5.4 } // radius of the coin each one stands on
  const HIGH = { umbrella: 2.25, car: 1.25, tram: 4.3, house: 10.2 }
  const WIDE = { umbrella: 2.75, car: 4.9, tram: 9.3, house: 7.4 }
  const glowOf = { house: ['plaster', 'curtain'], car: ['headlight', 'tail'], tram: ['lit', 'headlight', 'tail'] }
  const FULLGLOW = { plaster: 1.15, curtain: 0.42, headlight: 5, tail: 2.2, lit: 2.6 }

  function pot(g, set, name, r, fill, coins, turn, from, id) {
    const [tilt, yaw, roll] = POSE[name]
    const s = Math.min((r.w * unit) / WIDE[name], (r.h * unit) / (HIGH[name] + coins * REACH[name] * THICK))
    const x = X(r.x + r.w / 2), y0 = Y(r.y + r.h)
    const top = stack(from ? 'dischd' : 'disc', x, y0, 0, REACH[name] * s, Math.max(1, 1 + fill * (coins - 1)), tilt, id, from || 0.32)
    g.visible = true
    g.scale.setScalar(s)
    g.rotation.set(tilt, yaw + turn, roll, 'XYZ')
    g.position.copy(top)
    if (name === 'umbrella') { g.position.y += 0.18 * s; g.position.z += 0.05 * s }
    const m = { umbrella: set.cloth, car: set.paint, tram: set.tram }[name]
    if (m) { const lift = name === 'umbrella' ? 1.0 : name === 'car' ? 0.1 : 0.5, h = { umbrella: 1.85, car: 1.35, tram: 3.2 }[name]; m.userData.u.uRise.value.set(top.y + lift * s, top.y + h * s); m.userData.u.uFill.value = fill }
    for (const k of glowOf[name] ?? []) set[k].emissiveIntensity = FULLGLOW[k] * (name === 'car' ? ease(clamp((fill - 0.94) / 0.05)) : 0.04 + 0.96 * fill)
    return { top, s }
  }

  // v: { spots, fills, mini, order, light, rib, time, look, sun }
  function draw(v) {
    const { spots, time, look } = v
    for (const n in pools) pools[n].used = 0
    for (const n in big) big[n].visible = false
    for (const n in mini) mini[n].visible = false
    coin2.visible = rain.visible = false
    const near = (r, m = 0.6) => r && r.w > 0 && r.y < H * (1 + m) && r.y + r.h > -H * m

    if (spots.hero && -spots.hero.top < H * 1.75) {
      const r = spots.hero, s = (Math.min(r.w, r.h) * unit) / 2, g = big.coin, go = clamp(-r.top / H, -1, 2)
      g.visible = true; g.scale.setScalar(s)
      // It scrolls slower than the page, so it is still there behind the planner
      const y = r.y + r.h / 2 + go * H * 0.62
      g.position.set(X(r.x + r.w / 2) - go * 1.4, Y(y), 0)
      g.rotation.set(1.05 + go * 0.5 - look[1] * 0.25, 0, -0.38 + look[0] * 0.3 - go * 0.5, 'ZXY'); g.children[0].rotation.y = time * 0.11 + go * 0.7
      // A larger one behind the ribbed glass, cut off by the top of the window
      coin2.visible = true; coin2.scale.setScalar(s * 1.55)
      coin2.position.set(X(W * 0.17) + go * 1.6, Y(r.y - r.h * 0.16 + go * H * 0.5), -5)
      coin2.rotation.set(0.98 + look[1] * 0.1, 0, 0.5 + go * 0.3, 'ZXY'); coin2.children[0].rotation.y = -time * 0.05 - go * 0.4
    }
    if (near(spots.roll)) {
      const r = spots.roll, p = r.p, slide = Math.max(0, r.y) - Math.max(0, H - r.y - r.h), g = big.coin, s = VIEW * (W > 820 ? 0.62 : 0.26)
      if (!g.visible) {
        g.visible = true; g.scale.setScalar(s); const x = X(W * (W > 820 ? 1.08 - p * 0.36 : 1.12 - p * 0.3))
        g.position.set(x, Y(H / 2 + slide), -3); g.rotation.set(1.32, 0, 0.5, 'YXZ'); g.rotation.y = -0.62 + p * 0.5; g.children[0].rotation.y = -p * 5
      }
    }
    if (near(spots.sun)) {
      const r = spots.sun, s = (Math.min(r.w, r.h) * unit) / 2, g = big.coin
      g.visible = true; g.scale.setScalar(s)
      const go = clamp((r.y + r.h / 2 - H / 2) / H, -1, 1)
      g.position.set(X(r.x + r.w / 2), Y(r.y + r.h / 2), -1); g.rotation.set(1.42 + go * 0.8 - look[1] * 0.2, 0, 0.1 + look[0] * 0.25, 'ZXY'); g.children[0].rotation.y = Math.sin(time * 0.2) * 0.12
    }
    if (near(spots.key)) {
      const r = spots.key, s = Math.min((r.w * unit) / 1.7, (r.h * unit) / 1.3), g = big.key, go = clamp((r.y + r.h / 2 - H / 2) / H, -1.2, 1.2)
      g.visible = true; g.scale.setScalar(s); g.position.set(X(r.x + r.w / 2), Y(r.y + r.h / 2), 0)
      g.rotation.set(1.25 + look[1] * -0.3 + go * 0.5, 0, 0.62 + look[0] * 0.2, 'ZXY'); g.rotation.y = Math.sin(time * 0.35) * 0.22 + go * 1.3
    }
    ;['umbrella', 'car', 'tram', 'house'].forEach((n, i) => {
      const r = spots[n]
      if (near(r, 0.3)) {
        const turn = (0.5 - r.p) * (n === 'umbrella' ? 1.4 : 0.55) + look[0] * 0.18
        const { top, s } = pot(big[n], skin, n, r, v.fills[i], 10, turn, i % 2 && W > 820 ? -1 : 1, i * 31)
        if (n === 'umbrella') { rain.visible = true; rain.material.uniforms.time.value = time; rain.material.uniforms.amount.value = clamp(1.25 - Math.abs(r.y + r.h / 2 - H / 2) / H * 1.6); rain.material.uniforms.at.value.set(top.x, top.y + 1.35 * s, top.z, 1.16 * s); rain.material.uniforms.span.value = Math.max(W * unit, 9) }
      }
      const q = spots['mini-' + n]
      if (near(q, 0.1)) pot(mini[n], small, n, q, v.mini[i], 9, look[0] * 0.3 + Math.sin(time * 0.3 + i) * 0.05, 0, 200 + i * 31)
    })
    // Seven columns of coins, one coin for every £50 or part of it
    for (const c of v.order ?? []) {
      if (!near(c, 0.1)) continue
      const r = Math.min(c.w * unit * 0.40, 0.9), h = r * THICK * 1.0, x = X(c.x + c.w / 2), y = Y(c.y + c.h), tilt = 0.24, n = c.n
      for (let i = 0; i < Math.ceil(n); i++) {
        const t = clamp((c.p * (Math.max(n, 6) + 5 + c.k * 1.2) - i - c.k * 1.2) / 5), fall = (1 - ease(t)) * (W > 820 ? 5 : 1.3), k = (i + 0.5) * h
        if (t <= 0) continue
        place('disc', x + (rnd(c.k * 40 + i) - 0.5) * r * 0.07, y + Math.cos(tilt) * k + fall, Math.sin(tilt) * k, r, tilt + (1 - t) * 0.8 * (rnd(i + c.k) - 0.5), rnd(i * 3 + c.k) * 6.28)
      }
    }
    for (const n in pools) for (const m of pools[n].parts) { m.count = pools[n].used; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true }

    scene.environmentIntensity = 0.75 + v.light * 0.55
    scene.environmentRotation.y = look[0] * 0.3 + v.light * 0.5
    key.intensity = 0.55 + v.light * 1.5
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, camera)
    renderer.setRenderTarget(null); U.time.value = time; U.light.value = v.light
    U.rib.value.set(...v.rib); U.sun.value.set(v.sun[0] / W, 1 - v.sun[1] / H, v.sun[2])
    renderer.render(post, flat)
  }
  // Compile now, so the first scroll doesn't stutter
  for (const n in big) big[n].visible = true
  for (const n in mini) mini[n].visible = true
  for (const n in pools) for (const m of pools[n].parts) m.count = 1
  await renderer.compileAsync(scene, camera)
  return { resize, draw }
}
