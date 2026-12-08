import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, mulberry32, smoothstep, TAU } from './config';

/* ------------------------------------------------------------------ noise */
const hash2 = (x: number, y: number, s = 0) => {
  let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Value noise, optionally tileable with the given integer period. */
export function vnoise(x: number, y: number, period = 0, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const w = (v: number) => (period ? ((v % period) + period) % period : v);
  const a = hash2(w(xi), w(yi), seed), b = hash2(w(xi + 1), w(yi), seed), c = hash2(w(xi), w(yi + 1), seed), d = hash2(w(xi + 1), w(yi + 1), seed);
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function fbm(x: number, y: number, oct = 4, seed = 0) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f, 0, seed + i); a *= 0.5; f *= 2; }
  return s;
}
function tfbm(u: number, v: number, base: number, oct: number, seed = 0) {
  let s = 0, a = 0.5, f = base, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(u * f, v * f, f, seed + i); n += a; a *= 0.5; f *= 2; }
  return s / n;
}

/* --------------------------------------------------------------- textures */
type RGB = [number, number, number];
export function texFromFn(size: number, fn: (u: number, v: number) => RGB, repeat = 1, srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, g, b] = fn(x / size, y / size);
    const i = (y * size + x) * 4;
    img.data[i] = clamp(r, 0, 255); img.data[i + 1] = clamp(g, 0, 255); img.data[i + 2] = clamp(b, 0, 255); img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}
export function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d')!; draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export const Tex = {
  woodFloor(size: number, tone: RGB = [150, 104, 66], planks = 6) {
    return texFromFn(size, (u, v) => {
      const row = Math.floor(v * planks); const off = hash2(row, 1) ; const pu = (u * 2 + off) % 1;
      const grain = tfbm(u * 1, v * 0.05 + row, 2, 4, row) ;
      const g = tfbm(pu * 1, v * planks * 0.2, 4, 3, row + 7);
      const edge = smoothstep(0.0, 0.01, Math.abs(((v * planks) % 1))) * smoothstep(0.0, 0.008, Math.abs(pu));
      const vary = 0.78 + hash2(row, Math.floor((u * 2 + off))) * 0.35;
      const k = (0.65 + g * 0.5 + grain * 0.15) * vary * (0.55 + 0.45 * edge);
      return [tone[0] * k, tone[1] * k, tone[2] * k];
    });
  },
  paint(size: number, c: RGB) {
    return texFromFn(size, (u, v) => { const n = 0.95 + tfbm(u, v, 8, 3) * 0.1 + (hash2((u * size) | 0, (v * size) | 0) - 0.5) * 0.03; return [c[0] * n, c[1] * n, c[2] * n]; });
  },
  fabric(size: number, c: RGB, weave = 48) {
    return texFromFn(size, (u, v) => {
      const a = Math.sin(u * weave * TAU) * 0.5 + 0.5, b = Math.sin(v * weave * TAU) * 0.5 + 0.5;
      const k = 0.82 + 0.13 * a * b + tfbm(u, v, 6, 3) * 0.12;
      return [c[0] * k, c[1] * k, c[2] * k];
    });
  },
  asphalt(size: number) { return texFromFn(size, (u, v) => { const n = 0.5 + tfbm(u, v, 24, 3) * 0.6 + (hash2((u * size) | 0, (v * size) | 0) - 0.5) * 0.25; return [58 * n, 59 * n, 62 * n]; }, 6); },
  concrete(size: number) { return texFromFn(size, (u, v) => { const n = 0.62 + tfbm(u, v, 10, 4) * 0.5; const j = Math.abs(((u * 4) % 1) - 0.5) > 0.49 || Math.abs(((v * 4) % 1) - 0.5) > 0.49 ? 0.7 : 1; return [170 * n * j, 168 * n * j, 160 * n * j]; }, 3); },
  grass(size: number, a: RGB = [58, 98, 40], b: RGB = [96, 132, 52], rep = 40) {
    return texFromFn(size, (u, v) => { const n = tfbm(u, v, 8, 5); const d = tfbm(u, v, 32, 2, 9); const c = mix(a, b, n); const k = 0.8 + d * 0.4; return [c[0] * k, c[1] * k, c[2] * k]; }, rep);
  },
  rock(size: number, tone: RGB = [128, 120, 108]) {
    return texFromFn(size, (u, v) => { const n = tfbm(u, v, 4, 5); const cr = Math.abs(tfbm(u, v, 6, 2, 5) - 0.5) < 0.025 ? 0.55 : 1; const k = (0.55 + n * 0.8) * cr; return [tone[0] * k, tone[1] * k * 0.97, tone[2] * k * 0.92]; }, 2);
  },
  bark(size: number) {
    return texFromFn(size, (u, v) => { const n = tfbm(u * 6, v * 0.6, 6, 4); const k = 0.4 + n * 0.8; return [96 * k, 72 * k, 52 * k]; });
  },
  sand(size: number) { return texFromFn(size, (u, v) => { const n = 0.8 + tfbm(u, v, 12, 3) * 0.3 + (hash2((u * size) | 0, (v * size) | 0) - 0.5) * 0.06; return [216 * n, 180 * n, 128 * n]; }, 30); },
  normalFromHeight(h: Float32Array, size: number, strength: number): THREE.CanvasTexture {
    const c = document.createElement('canvas'); c.width = c.height = size; const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const xl = h[y * size + ((x + size - 1) % size)], xr = h[y * size + ((x + 1) % size)];
      const yu = h[((y + size - 1) % size) * size + x], yd = h[((y + 1) % size) * size + x];
      let nx = (xl - xr) * strength, ny = (yu - yd) * strength; const nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l;
      const i = (y * size + x) * 4;
      img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4;
    return t;
  },
  water(size: number) {
    const h = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = tfbm(x / size, y / size, 6, 4, 3);
    return Tex.normalFromHeight(h, size, 5);
  },
};

export interface ScaleSet { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; aoMap: THREE.CanvasTexture }
export interface ScalePalette { back: RGB; belly: RGB; stripe: RGB; accent: RGB; stripes?: number; cells?: number }

/** Full PBR set (albedo, normal, roughness, AO) of overlapping reptilian scales. u = around body, v = along body. */
export function makeScaleSet(size: number, pal: ScalePalette, seed = 1): ScaleSet {
  const N = size * size;
  const height = new Float32Array(N), rough = new Float32Array(N), cellV = new Float32Array(N);
  const cells = pal.cells ?? 56;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const gx = (x / size) * cells, gy = (y / size) * cells * 0.9;
    const row = Math.floor(gy);
    let best = 9, second = 9, bid = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const r = row + dr; const cI = Math.floor(gx - (r & 1) * 0.5) + dc;
      const wr = ((r % (cells * 0.9 | 0)) + (cells * 0.9 | 0)) % (cells * 0.9 | 0); const wc = ((cI % cells) + cells) % cells;
      const cx = cI + 0.5 + (r & 1) * 0.5 + (hash2(wc, wr, seed) - 0.5) * 0.25;
      const cy = r + 0.5 + (hash2(wc, wr, seed + 5) - 0.5) * 0.25;
      const d = Math.hypot((gx - cx), (gy - cy) * 1.1);
      if (d < best) { second = best; best = d; bid = hash2(wc, wr, seed + 9); } else if (d < second) second = d;
    }
    const edge = smoothstep(0.0, 0.32, second - best);
    const dome = 1 - smoothstep(0.15, 0.62, best);
    const i = y * size + x;
    height[i] = edge * 0.7 + dome * 0.3 + (hash2(x, y, seed) - 0.5) * 0.02;
    rough[i] = 0.5 + (1 - edge) * 0.35 + (1 - dome) * 0.1;
    cellV[i] = bid;
  }
  const cA = document.createElement('canvas'); cA.width = cA.height = size; const ctxA = cA.getContext('2d')!; const imgA = ctxA.createImageData(size, size);
  const cR = document.createElement('canvas'); cR.width = cR.height = size; const ctxR = cR.getContext('2d')!; const imgR = ctxR.createImageData(size, size);
  const cO = document.createElement('canvas'); cO.width = cO.height = size; const ctxO = cO.getContext('2d')!; const imgO = ctxO.createImageData(size, size);
  const bands = pal.stripes ?? 5;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = y * size + x;
    const top = Math.sin(u * TAU);
    const backness = smoothstep(-0.2, 0.45, top);
    let col = mix(pal.belly, pal.back, backness);
    const side = smoothstep(0.1, 0.6, top) * (1 - smoothstep(0.7, 1, top));
    col = mix(col, pal.accent, side * 0.22 * tfbm(u, v, 4, 3, 2));
    const band = smoothstep(0.35, 0.95, Math.sin((v * bands + tfbm(u, v, 4, 2, 11) * 0.5) * TAU)) * backness;
    col = mix(col, pal.stripe, band * 0.62);
    const cv = 0.86 + cellV[i] * 0.28;
    const ao = 0.55 + 0.45 * smoothstep(0.1, 0.7, height[i]);
    const k = cv * (0.72 + 0.28 * ao) * (0.9 + tfbm(u, v, 10, 3, 4) * 0.2);
    imgA.data[i * 4] = col[0] * k; imgA.data[i * 4 + 1] = col[1] * k; imgA.data[i * 4 + 2] = col[2] * k; imgA.data[i * 4 + 3] = 255;
    const rr = clamp(rough[i] * 255 + (backness < 0.5 ? 12 : 0), 0, 255);
    imgR.data[i * 4] = imgR.data[i * 4 + 1] = imgR.data[i * 4 + 2] = rr; imgR.data[i * 4 + 3] = 255;
    const a = ao * 255; imgO.data[i * 4] = imgO.data[i * 4 + 1] = imgO.data[i * 4 + 2] = a; imgO.data[i * 4 + 3] = 255;
  }
  ctxA.putImageData(imgA, 0, 0); ctxR.putImageData(imgR, 0, 0); ctxO.putImageData(imgO, 0, 0);
  const wrap = (c: HTMLCanvasElement, srgb: boolean) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; };
  return { map: wrap(cA, true), roughnessMap: wrap(cR, false), aoMap: wrap(cO, false), normalMap: Tex.normalFromHeight(height, size, 3.2) };
}

export function softGlowTexture(size = 128, inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  return canvasTexture(size, size, (c, w, h) => { const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, inner); g.addColorStop(1, outer); c.fillStyle = g; c.fillRect(0, 0, w, h); });
}

/* -------------------------------------------------------------------- sky */
export class SkyDome {
  readonly mesh: THREE.Mesh;
  readonly sunDir = new THREE.Vector3(0.4, 0.55, 0.3).normalize();
  private mat: THREE.ShaderMaterial;
  private clouds: THREE.Sprite[] = [];
  readonly group = new THREE.Group();
  constructor(top = 0x3f78c4, horizon = 0xcfdde8, sunCol = 0xfff1d0, cloudCount = 14) {
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(top) }, horizon: { value: new THREE.Color(horizon) }, sun: { value: new THREE.Color(sunCol) }, sunDir: { value: this.sunDir } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec3 vDir; uniform vec3 top; uniform vec3 horizon; uniform vec3 sun; uniform vec3 sunDir;
        void main(){ float h=clamp(vDir.y,0.0,1.0); vec3 c=mix(horizon,top,pow(h,0.55)); if(vDir.y<0.0) c=horizon*mix(1.0,0.75,clamp(-vDir.y*3.0,0.0,1.0));
        float s=max(dot(normalize(vDir),normalize(sunDir)),0.0); c+=sun*(pow(s,600.0)*3.0+pow(s,12.0)*0.25); gl_FragColor=vec4(c,1.0); }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), this.mat);
    this.mesh.renderOrder = -10; this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    const tex = canvasTexture(256, 128, (c, w, h) => {
      const r = mulberry32(5);
      for (let i = 0; i < 26; i++) { const x = w * (0.2 + r() * 0.6), y = h * (0.35 + r() * 0.3), rad = h * (0.18 + r() * 0.25); const g = c.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
    });
    const r = mulberry32(11);
    for (let i = 0; i < cloudCount; i++) {
      const m = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.55 + r() * 0.3, depthWrite: false, fog: false });
      const s = new THREE.Sprite(m); const a = r() * TAU, d = 300 + r() * 450;
      s.position.set(Math.cos(a) * d, 110 + r() * 160, Math.sin(a) * d); s.scale.set(220 + r() * 220, 80 + r() * 60, 1);
      this.clouds.push(s); this.group.add(s);
    }
  }
  update(dt: number, center: THREE.Vector3) {
    this.group.position.copy(center);
    for (const c of this.clouds) { c.position.x += dt * 4; if (c.position.x > 800) c.position.x = -800; }
  }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); this.clouds.forEach((c) => c.material.dispose()); }
}

/** Image-based lighting from a simple procedural sky. */
export function buildSkyEnvironment(renderer: THREE.WebGLRenderer, sky: SkyDome) {
  const s = new THREE.Scene();
  const m = sky.mesh.clone(); s.add(m);
  const sunSpot = new THREE.Mesh(new THREE.SphereGeometry(40, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfff0d0 }));
  sunSpot.position.copy(sky.sunDir).multiplyScalar(700); s.add(sunSpot);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.02);
  pm.dispose(); sunSpot.geometry.dispose(); (sunSpot.material as THREE.Material).dispose();
  return rt.texture;
}

/* ---------------------------------------------------------------- wind */
export const WIND = { uTime: { value: 0 }, uAmp: { value: 1 } };
export function addWind(mat: THREE.Material, strength = 1) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = WIND.uTime; sh.uniforms.uAmp = WIND.uAmp;
    sh.vertexShader = 'uniform float uTime; uniform float uAmp;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      float ph = instanceMatrix[3].x*0.37 + instanceMatrix[3].z*0.23;
      #else
      float ph = 0.0;
      #endif
      float hh = max(position.y, 0.0);
      transformed.x += sin(uTime*1.4+ph)*${(0.05 * strength).toFixed(3)}*hh*uAmp;
      transformed.z += cos(uTime*1.1+ph*1.3)*${(0.04 * strength).toFixed(3)}*hh*uAmp;`);
  };
  mat.customProgramCacheKey = () => 'wind' + strength;
}

/* ----------------------------------------------------------- vegetation */
function tint(geo: THREE.BufferGeometry, bottom: THREE.Color, top: THREE.Color, y0: number, y1: number, jitter = 0.08, seed = 1) {
  const g = geo.index ? geo : geo;
  const pos = g.attributes.position; const col = new Float32Array(pos.count * 3); const r = mulberry32(seed); const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) { c.copy(bottom).lerp(top, clamp((pos.getY(i) - y0) / (y1 - y0), 0, 1)); const j = 1 + (r() - 0.5) * jitter; col[i * 3] = c.r * j; col[i * 3 + 1] = c.g * j; col[i * 3 + 2] = c.b * j; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function bendFrond(w: number, l: number, segs: number, droop: number) {
  const g = new THREE.PlaneGeometry(w, l, 2, segs);
  g.translate(0, l / 2, 0);
  const p = g.attributes.position;
  const R = l / Math.max(droop, 0.01);
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / l; const x = p.getX(i);
    const ang = t * droop;
    p.setX(i, x * (1 - t * 0.85));
    p.setY(i, R * Math.sin(ang));
    p.setZ(i, -R * (1 - Math.cos(ang)) + Math.abs(x) * 0.35 * (1 - t));
  }
  g.computeVertexNormals();
  return g;
}

export type TreeKind = 'conifer' | 'broad' | 'cycad';
export interface Item { x: number; y: number; z: number; s: number; r?: number }

const treeCache = new Map<string, { trunk: THREE.BufferGeometry; canopy: THREE.BufferGeometry }>();
function treeGeos(kind: TreeKind) {
  const hit = treeCache.get(kind); if (hit) return hit;
  const r = mulberry32(kind.length * 17);
  let trunk: THREE.BufferGeometry, canopy: THREE.BufferGeometry;
  if (kind === 'conifer') {
    trunk = new THREE.CylinderGeometry(0.16, 0.32, 5, 7, 3); trunk.translate(0, 2.5, 0);
    const parts: THREE.BufferGeometry[] = [];
    [[1.9, 3.0, 2.0], [1.6, 3.0, 3.6], [1.25, 2.8, 5.2], [0.9, 2.6, 6.8], [0.55, 2.2, 8.2]].forEach(([rad, h, y], i) => { const c = new THREE.ConeGeometry(rad, h, 9, 1); c.translate(0, y + h / 2 - 0.4, 0); const p = c.attributes.position; for (let k = 0; k < p.count; k++) { p.setX(k, p.getX(k) + (r() - 0.5) * 0.12); p.setZ(k, p.getZ(k) + (r() - 0.5) * 0.12); } parts.push(tint(c, new THREE.Color(0x1b3a1f), new THREE.Color(0x3d6b35), 1.6, 9.5, 0.12, i + 1)); });
    canopy = mergeGeometries(parts)!;
  } else if (kind === 'broad') {
    trunk = new THREE.CylinderGeometry(0.2, 0.42, 5, 8, 3); trunk.translate(0, 2.5, 0);
    const parts: THREE.BufferGeometry[] = [];
    [[0, 6.6, 0, 2.4], [1.4, 6.0, 0.5, 1.8], [-1.3, 6.2, -0.4, 1.9], [0.3, 7.7, -0.8, 1.7], [-0.2, 5.6, 1.3, 1.6], [0.6, 5.5, -1.4, 1.5]].forEach(([x, y, z, rad], i) => { const s = new THREE.IcosahedronGeometry(rad, 2); const p = s.attributes.position; for (let k = 0; k < p.count; k++) { const n = 1 + (vnoise(p.getX(k) * 1.7 + i * 3, p.getY(k) * 1.7 + p.getZ(k) * 1.3, 0, i) - 0.5) * 0.5; p.setXYZ(k, p.getX(k) * n, p.getY(k) * n * 0.82, p.getZ(k) * n); } s.translate(x, y, z); s.computeVertexNormals(); parts.push(tint(s, new THREE.Color(0x2c5226), new THREE.Color(0x6c9a3c), 4.2, 9.2, 0.15, i + 3)); });
    canopy = mergeGeometries(parts)!;
  } else {
    trunk = new THREE.CylinderGeometry(0.14, 0.26, 3.2, 7, 2); trunk.translate(0, 1.6, 0);
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 11; i++) { const f = bendFrond(0.9, 3.4, 5, 1.1 + r() * 0.5); f.rotateX(-0.55 - r() * 0.5); f.rotateY((i / 11) * TAU + r() * 0.3); f.translate(0, 3.2, 0); parts.push(tint(f, new THREE.Color(0x2a4f22), new THREE.Color(0x6e9a3a), 2.4, 5.5, 0.15, i + 7)); }
    canopy = mergeGeometries(parts)!;
  }
  const res = { trunk, canopy }; treeCache.set(kind, res); return res;
}

let sharedTrunkMat: THREE.MeshStandardMaterial | null = null;
const canopyMats = new Map<string, THREE.MeshStandardMaterial>();
export function disposeSharedEnvResources() {
  sharedTrunkMat?.map?.dispose(); sharedTrunkMat?.dispose(); sharedTrunkMat = null;
  canopyMats.forEach((m) => m.dispose()); canopyMats.clear();
  treeCache.forEach((v) => { v.trunk.dispose(); v.canopy.dispose(); }); treeCache.clear();
  fernGeo?.dispose(); fernGeo = null; grassGeo?.dispose(); grassGeo = null;
}

export function instanceTrees(kind: TreeKind, items: Item[], texSize: number, shadows = true): THREE.Group {
  const g = new THREE.Group();
  if (!items.length) return g;
  const geos = treeGeos(kind);
  if (!sharedTrunkMat) sharedTrunkMat = new THREE.MeshStandardMaterial({ map: Tex.bark(Math.min(texSize, 512)), roughness: 0.95 });
  let cm = canopyMats.get(kind);
  if (!cm) { cm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: kind === 'cycad' ? THREE.DoubleSide : THREE.FrontSide }); addWind(cm, kind === 'cycad' ? 1.4 : 0.8); canopyMats.set(kind, cm); }
  const trunk = new THREE.InstancedMesh(geos.trunk, sharedTrunkMat, items.length);
  const canopy = new THREE.InstancedMesh(geos.canopy, cm, items.length);
  const d = new THREE.Object3D(); const c = new THREE.Color();
  items.forEach((it, i) => {
    d.position.set(it.x, it.y - 0.1, it.z); d.rotation.set(0, it.r ?? 0, 0); d.scale.setScalar(it.s); d.updateMatrix();
    trunk.setMatrixAt(i, d.matrix); canopy.setMatrixAt(i, d.matrix);
    c.setHSL(0.27 + ((i * 37) % 11) / 11 * 0.06 - 0.03, 0.08 + ((i * 13) % 7) / 70, 0.92 + ((i * 29) % 9) / 9 * 0.16 - 0.08);
    canopy.setColorAt(i, c);
  });
  [trunk, canopy].forEach((m) => { m.castShadow = shadows; m.receiveShadow = true; m.instanceMatrix.needsUpdate = true; g.add(m); });
  return g;
}

let fernGeo: THREE.BufferGeometry | null = null;
export function instanceFerns(items: Item[], dark = 0x2c5224, light = 0x5f9034): THREE.InstancedMesh {
  if (!fernGeo) {
    const r = mulberry32(21); const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) { const f = bendFrond(0.28, 1.1, 4, 1.4); f.rotateX(-0.25 - r() * 0.7); f.rotateY((i / 9) * TAU + r() * 0.4); parts.push(tint(f, new THREE.Color(dark), new THREE.Color(light), 0, 1, 0.2, i)); }
    fernGeo = mergeGeometries(parts)!;
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }); addWind(mat, 2);
  const m = new THREE.InstancedMesh(fernGeo, mat, items.length);
  const d = new THREE.Object3D();
  items.forEach((it, i) => { d.position.set(it.x, it.y, it.z); d.rotation.set(0, it.r ?? 0, 0); d.scale.setScalar(it.s); d.updateMatrix(); m.setMatrixAt(i, d.matrix); });
  m.receiveShadow = true; m.instanceMatrix.needsUpdate = true;
  return m;
}

let grassGeo: THREE.BufferGeometry | null = null;
export function instanceGrass(items: Item[], color = 0x6a9a3a): THREE.InstancedMesh {
  if (!grassGeo) {
    const parts: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 3; k++) {
      const g = new THREE.PlaneGeometry(0.16, 0.7, 1, 3); g.translate(0, 0.35, 0);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const t = p.getY(i) / 0.7; p.setX(i, p.getX(i) * (1 - t * 0.9)); p.setZ(i, p.getZ(i) + t * t * 0.12); }
      g.rotateY((k / 3) * Math.PI + 0.3); g.computeVertexNormals();
      parts.push(tint(g, new THREE.Color(0x253d17), new THREE.Color(0x8db04a), 0, 0.7, 0.2, k));
    }
    grassGeo = mergeGeometries(parts)!;
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }); addWind(mat, 3);
  const m = new THREE.InstancedMesh(grassGeo, mat, items.length);
  const d = new THREE.Object3D(); const c = new THREE.Color(color); const t = new THREE.Color();
  items.forEach((it, i) => { d.position.set(it.x, it.y, it.z); d.rotation.set(0, it.r ?? 0, 0); d.scale.set(it.s, it.s * (0.7 + ((i * 7) % 5) / 8), it.s); d.updateMatrix(); m.setMatrixAt(i, d.matrix); t.copy(c).offsetHSL(((i * 31) % 17) / 17 * 0.05 - 0.02, 0, ((i * 19) % 13) / 13 * 0.2 - 0.1); m.setColorAt(i, t); });
  m.instanceMatrix.needsUpdate = true; m.receiveShadow = true;
  return m;
}

export function instanceRocks(items: Item[], texSize: number, tone: RGB = [128, 120, 108], detail = 2): THREE.InstancedMesh {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const n = 0.75 + vnoise(p.getX(i) * 1.6 + 5, p.getY(i) * 1.6 + p.getZ(i) * 1.1, 0, 3) * 0.55; p.setXYZ(i, p.getX(i) * n, p.getY(i) * n * 0.8, p.getZ(i) * n); }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ map: Tex.rock(Math.min(texSize, 512), tone), roughness: 0.92, bumpMap: null });
  const m = new THREE.InstancedMesh(geo, mat, items.length);
  const d = new THREE.Object3D();
  items.forEach((it, i) => { d.position.set(it.x, it.y, it.z); d.rotation.set(0, it.r ?? i, 0); d.scale.set(it.s, it.s * (0.6 + ((i * 11) % 6) / 12), it.s * (0.8 + ((i * 5) % 4) / 8)); d.updateMatrix(); m.setMatrixAt(i, d.matrix); });
  m.castShadow = true; m.receiveShadow = true; m.instanceMatrix.needsUpdate = true;
  return m;
}

/* ---------------------------------------------------------------- terrain */
export function buildTerrain(size: number, segments: number, heightFn: (x: number, z: number) => number, colorFn: (x: number, z: number, h: number, slope: number) => THREE.Color, material: THREE.MeshStandardMaterial) {
  const g = new THREE.PlaneGeometry(size, size, segments, segments); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position; const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) p.setY(i, heightFn(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) { const c = colorFn(p.getX(i), p.getZ(i), p.getY(i), 1 - n.getY(i)); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, material); m.receiveShadow = true;
  return m;
}

export function makeWater(w: number, d: number, texSize: number) {
  const nm = Tex.water(Math.min(texSize, 256)); nm.repeat.set(w / 6, d / 6);
  const mat = new THREE.MeshPhysicalMaterial({ color: 0x2f6f78, roughness: 0.06, metalness: 0.0, transparent: true, opacity: 0.82, normalMap: nm, normalScale: new THREE.Vector2(0.5, 0.5), envMapIntensity: 1.4, clearcoat: 0.6 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2;
  return { mesh: m, tick: (t: number) => { nm.offset.set(t * 0.015, t * 0.03); } };
}

/** Gradient-alpha light shafts (additive cones). */
export function makeLightShafts(count: number, radius: number, height: number, color = 0xfff0c0, seed = 3) {
  const g = new THREE.Group(); const r = mulberry32(seed);
  const tex = canvasTexture(8, 128, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.0)'); gr.addColorStop(0.15, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
  const geo = new THREE.CylinderGeometry(0.4, 1.4, height, 10, 1, true); geo.translate(0, -height / 2, 0);
  const mats: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < count; i++) {
    const m = new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity: 0.08 + r() * 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    mats.push(m);
    const mesh = new THREE.Mesh(geo, m); const a = r() * TAU, d = r() * radius;
    mesh.position.set(Math.cos(a) * d, height, Math.sin(a) * d); mesh.rotation.set(0.25, 0, 0.35); mesh.scale.set(0.6 + r() * 1.2, 1, 0.6 + r() * 1.2); mesh.renderOrder = 5;
    g.add(mesh);
  }
  return { group: g, tick: (t: number) => mats.forEach((m, i) => { m.opacity = (0.08 + ((i * 7) % 5) * 0.015) * (0.8 + Math.sin(t * 0.5 + i) * 0.2); }) };
}
