// Plays the path-traced street and draws everything that moves on top of it.
// Each frame comes as separate light: the street, the house lamps, and three grey maps
// (poster, headlights, car paint height), so the savings can switch them on and off.
import tracks from './tracks.json'

const VERT = `#version 300 es
in vec2 a; out vec2 v; void main(){ v = a * .5 + .5; gl_Position = vec4(a, 0, 1); }`

const FRAG = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D tb, th, tm;
uniform vec2 res, fit, eye; uniform vec4 pane, f; uniform float t, near, rain, lights, dim, lift;
// f: how full each pot is (rainy day, car, Lisbon, home)

float h1(float n){ return fract(sin(n * 91.345) * 47453.545); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.545); }
vec2 h22(vec2 p){ return vec2(h2(p), h2(p + 19.19)); }
float noise(vec2 p){ vec2 i = floor(p), u = fract(p); u = u * u * (3. - 2. * u);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), u.x), mix(h2(i + vec2(0, 1)), h2(i + 1.), u.x), u.y); }
vec3 open(vec3 c){ vec3 e = pow(c, vec3(2.2)); return min(e / (1.004 - e), 14.); }
float grey(vec2 p, float k, float lod){ p.y = (clamp(p.y, .003, .997) + k) / 3.; return textureLod(tm, p, lod).r; }

vec3 street(vec2 p, float lod){
  p.y = abs(p.y); p = clamp(p, .001, .999);   // past the bottom edge, the road folds back on itself
  vec3 b = open(textureLod(tb, p, lod).rgb);
  vec3 x = b + open(textureLod(th, p, lod).rgb) * (.03 + .97 * f.w * f.w * (1.6 - .6 * f.w));
  float g = open(vec3(grey(p, 2., max(0., lod - 1.)))).r, c = open(vec3(grey(p, 1., max(0., lod - 1.)))).r;
  vec3 hue = (b + .004) / (max(b.r, max(b.g, b.b)) + .004);
  x += g * hue * f.z * 1.25;
  // Tail lamps are the red half of the headlight map
  x += c * mix(vec3(.9, .95, 1), hue, .35) * lights;
  float m = grey(p, 0., max(0., lod - 1.));
  if (m > .05) {
    // The map is blurred at the car's outline, so take the height from just inside it
    float cover = smoothstep(.05, .17, m); vec2 e = 1.6 / vec2(textureSize(tm, 0)) * vec2(1, 3); float ml = max(0., lod - 1.);
    m = max(m, max(max(grey(p + vec2(e.x, 0), 0., ml), grey(p - vec2(e.x, 0), 0., ml)), max(grey(p + vec2(0, e.y), 0., ml), grey(p - vec2(0, e.y), 0., ml))));
    float level = (m - .2) / .8, wet = smoothstep(f.y + .012, f.y - .012, level + (noise(p * 90.) - .5) * .02);
    float l = max(x.r, max(x.g, x.b));
    vec3 primer = vec3(.5, .54, .6) * l * .8;
    x = mix(x, mix(primer, x, wet), cover);
    x += vec3(1., .35, .25) * smoothstep(.02, 0., abs(level - f.y)) * step(.01, f.y) * step(f.y, .985) * .12 * cover;
  }
  return x;
}

// Water on the window, in metres across the pane. xy bends the view, z is how wet it is here.
vec3 water(vec2 p){
  vec3 s = vec3(0);
  for (int k = 0; k < 2; k++) {                          // beads that sit still, then fade
    float n = k == 0 ? 24. : 46.; vec2 q = p * n + float(k) * 7.3, id = floor(q), c = h22(id), d = fract(q) - .5 - (c - .5) * .55;
    float life = fract(c.x * 9.7 + t * .035), r = mix(.12, .36, c.y * c.y) * smoothstep(0., .06, life) * smoothstep(1., .75, life), m = smoothstep(r, r * .35, length(d));
    s += vec3(d / max(r, .01) * m * (k == 0 ? 1. : .6), m);
  }
  for (int k = 0; k < 2; k++) {                          // drops that run
    float n = k == 0 ? 8. : 13.; vec2 q = vec2(p.x * n + float(k) * 3.1, p.y * 1.7); float col = floor(q.x), r0 = h1(col + float(k) * 57.);
    q.y += t * (.1 + .16 * r0) * rain + r0 * 23.; float row = floor(q.y), r1 = h2(vec2(col, row + float(k) * 31.)); if (r1 < .3) continue;
    float y = fract(q.y), at = .3 + .22 * sin(t * (.5 + r1) + r1 * 40. + sin(t * .9 + r1 * 9.)), sway = (r1 - .5) * .5 + sin(p.y * 17. + r1 * 30.) * .07;
    vec2 d = vec2(fract(q.x) - .5 - sway, (y - at) * n / 1.7); float r = .11 + .1 * r1;
    d.y *= d.y > 0. ? .62 : 1.; float m = smoothstep(r, r * .3, length(d));
    float up = y - at, tail = smoothstep(0., .03, up) * smoothstep(.62, .1, up) * smoothstep(r * .75, r * .2, abs(d.x));
    float bead = smoothstep(r * .5, r * .15, length(vec2(d.x, (fract(p.y * n * 2.6) - .5) * .5))) * tail;
    s += vec3(d / r * m + vec2(d.x / r, 0) * tail * .22, max(m, tail * .75)) + vec3(d.x / r, .2, .5) * bead * .5;
  }
  return s;
}

float falling(vec2 p, float n, float speed, float seed){
  p.x += p.y * .055; vec2 q = vec2(p.x * n, 0); float col = floor(q.x), r = h1(col + seed);
  float y = p.y * (.9 + r * .5) + t * speed * (.85 + .3 * r) + r * 17., row = floor(y), k = h2(vec2(col, row + seed));
  if (k > .5 * rain) return 0.;
  float x = fract(q.x) - .5 - (k - .25) * .9, len = .1 + .16 * r, a = fract(y);
  return smoothstep(.1, 0., abs(x)) * smoothstep(0., len * .3, a) * smoothstep(len, len * .5, a) * (.5 + k);
}

void main(){
  vec2 p = (v - .5) * fit * .975 + .5 + eye * .006 - vec2(0, lift), px = v * res / res.y;
  vec3 x; float glass = smoothstep(.12, .75, near);
  vec2 g = (p - pane.xy) / (pane.zw - pane.xy);
  if (glass > 0. && all(greaterThan(g, vec2(0))) && all(lessThan(g, vec2(1)))) {
    vec2 m = g * vec2(3.16, 1.56); vec3 w = water(m) * glass;
    float line = pow(f.x, 2.4) * 1.08 + .035 * (noise(vec2(m.x * 3., t * .05)) - .5) + .02 * sin(m.x * 5.);
    float mist = smoothstep(line - .05, line + .06, g.y) * .92 + .1; mist *= glass * (1. - clamp(w.z, 0., 1.) * .93);
    vec2 q = p - w.xy * (.016 + .012 * (1. - glass)) * vec2(1, res.x / res.y * .7);
    x = mix(street(q, mix(1.1, 0., clamp(w.z, 0., 1.)) * glass), street(p, 5.2) * .8 + vec3(.022, .03, .042), mist);
    x += clamp(dot(w.xy, vec2(-.5, .8)), 0., 1.) * w.z * .035;
  } else x = street(p, 0.);

  // Rain in the air is only visible where there is light behind it
  float out_ = 1. - glass * .8; vec3 back = street(p, 6.);
  float r = falling(px, 70., 3.4, 1.) * .5 + falling(px * 1.1 + 3., 38., 2.7, 9.) * .8 + falling(px * .8 + 7., 17., 2.2, 23.) * .7;
  bool room = glass > 0. && (any(lessThan(g, vec2(0))) || any(greaterThan(g, vec2(1))));
  if (!room) x += r * out_ * (back * .55 + vec3(.012, .016, .022));

  x += max(street(p, 4.) - .75, 0.) * .1;                                        // bloom
  x *= 1.34 - .5 * smoothstep(.5, 1.05, length((v - .5) * vec2(1.15, 1.)));       // lens falloff
  x *= dim;
  x = clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.);
  x = pow(x, vec3(1. / 2.2)); x = mix(x, x * vec3(.96, 1., 1.05) + vec3(0, .002, .008), .6);
  o = vec4(x + (h2(gl_FragCoord.xy + fract(t) * 61.) - .5) * .022, 1);
}`

export const COUNT = 101
const NAMES = { true: 'wide', false: 'tall' }

export function createFilm(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' })
  if (!gl) return null
  const prog = gl.createProgram()
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); return null }
    gl.attachShader(prog, s)
  }
  gl.linkProgram(prog); gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(prog, 'a'), 2, gl.FLOAT, false, 0, 0)
  const u = (n) => gl.getUniformLocation(prog, n), U = Object.fromEntries(['res', 'fit', 'eye', 'pane', 'f', 't', 'near', 'rain', 'lights', 'dim', 'lift'].map((n) => [n, u(n)]))
  const tex = ['tb', 'th', 'tm'].map((n, i) => {
    const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(u(n), i)
    for (const [k, w] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, w)
    return x
  })

  // Frames arrive as small scripts, so they also load when the page is opened from a folder.
  const packed = { wide: [], tall: [] }, ready = new Map(), busy = new Set()
  window.__film = (set, i, parts) => {
    packed[set][i] = parts.map((s) => new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], { type: 'image/webp' }))
  }
  const order = [0]; for (const step of [20, 10, 5, 2, 1]) for (let i = 0; i < COUNT; i += step) if (!order.includes(i)) order.push(i)
  const asked = { wide: new Set(), tall: new Set() }; let live = 0, set = 'wide', shown = '', size = [16, 9]
  function pull() {
    // What is about to be on screen comes first, then the rest from coarse to fine
    while (live < 6) {
      const i = order.find((n) => !asked[set].has(n)); if (i === undefined) return
      asked[set].add(i); live++
      const s = document.createElement('script'); s.src = `film/${set}-${String(i).padStart(3, '0')}.js`; s.async = true
      s.onload = s.onerror = () => { live--; s.remove(); pull() }
      document.head.append(s)
    }
  }
  function decode(i) {
    const key = set + i; if (ready.has(key) || busy.has(key) || !packed[set][i] || busy.size > 5) return
    busy.add(key)
    Promise.all(packed[set][i].map((b) => createImageBitmap(b, { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' })))
      .then((b) => ready.set(key, b)).catch(() => { delete packed[set][i] }).finally(() => busy.delete(key))
  }
  function nearest(i, has) { for (let d = 0; d < COUNT; d++) { if (has(i - d)) return i - d; if (has(i + d)) return i + d } return -1 }

  let last = 0
  function show(i) {
    const way = i >= last ? 1 : -1; last = i
    const have = nearest(i, (n) => packed[set][n]); if (have >= 0) decode(have)
    for (let d = 1; d < 9; d++) decode(i + d * way)
    for (let d = 1; d < 4; d++) decode(i - d * way)
    for (const [k, b] of ready) if (!k.startsWith(set) || Math.abs(+k.slice(4) - i) > 14) { if (k !== shown) { b.forEach((x) => x.close()); ready.delete(k) } }
    const n = nearest(i, (m) => ready.has(set + m)); if (n < 0) return shown ? +shown.slice(4) : -1
    if (shown !== set + n) {
      ready.get(set + n).forEach((b, k) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, tex[k]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, b); gl.generateMipmap(gl.TEXTURE_2D); if (!k) size = [b.width, b.height] })
      shown = set + n
    }
    return n
  }

  let W = 1, H = 1, fit = [1, 1], scale = 1, up = 0
  return {
    resize(w, h) {
      W = w; H = h; set = NAMES[w / h > 0.95]; scale = Math.min(devicePixelRatio || 1, w > 900 ? 1.25 : 1.6)
      canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale); gl.viewport(0, 0, canvas.width, canvas.height); pull()
    },
    // Screen position of something in the street, in pixels
    where(name, i) {
      const q = tracks[set][Math.round(i)][name]
      return { x: ((q[0] - 0.5) / fit[0] / 0.975 + 0.5) * W, y: (0.5 - (q[1] + up - 0.5) / fit[1] / 0.975) * H, front: q[2] > 0 }
    },
    draw({ frame, fills, time, rain, lights, eye, dim, lift = 0 }) {
      const n = show(Math.round(frame)); if (n < 0) return false
      const a = W / H, b = size[0] / size[1]; fit = a > b ? [1, b / a] : [a / b, 1]
      const q = tracks[set][n].pane, before = tracks[set].slice(0, n + 1).every((r) => r.pane[4] > 0)
      gl.uniform2f(U.res, canvas.width, canvas.height); gl.uniform2f(U.fit, ...fit); gl.uniform2f(U.eye, ...eye); gl.uniform4f(U.pane, q[0], q[1], q[2], q[3])
      gl.uniform4f(U.f, ...fills); gl.uniform1f(U.t, time); gl.uniform1f(U.near, before ? q[4] : 0); gl.uniform1f(U.rain, rain); gl.uniform1f(U.lights, lights); gl.uniform1f(U.dim, dim); gl.uniform1f(U.lift, up = lift)
      gl.drawArrays(gl.TRIANGLES, 0, 3); return true
    },
  }
}
