/* Act 1 cinematic screenshots: renders the new story sets + worlds.
   Run: npx tsx dev-verify/act1-shots.mjs [tag]   (writes dev-verify/out/<tag>-*.png) */
import './stub.mjs';
import * as THREE from 'three';
import { renderScene, writePNG } from './render.mjs';
import { buildConferenceRoom, buildAuctionHall, buildCabin, buildJet, buildClouds, buildPlaza, buildSUV } from '../src/act1Sets.ts';
import { Human } from '../src/characterAnimator.ts';
import { Activator } from '../src/activatorSystem.ts';
import { DesertWorld } from '../src/desertScene.ts';
import { DimensionWorld } from '../src/dimensionScene.ts';
import { CollisionManager } from '../src/collisionManager.ts';
import { ParticleManager } from '../src/particleManager.ts';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const tag = process.argv[2] || 'act1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const W = 1280, H = 720;

const fakeRenderer = new Proxy({}, {
  get(t, k) {
    if (k in t) return t[k];
    if (k === 'capabilities') return { maxTextureSize: 8192, isWebGL2: true, getMaxAnisotropy: () => 8, precision: 'highp' };
    if (k === 'getContext') return () => null;
    if (k === 'coordinateSystem') return 2000;
    if (k === 'outputColorSpace') return 'srgb';
    if (k === 'toneMapping') return 0;
    if (k === 'activeCubeFace' || k === 'activeMipmapLevel') return 0;
    if (k === 'shadowMap') return { enabled: false, type: 0 };
    return () => undefined;
  },
  set(t, k, v) { t[k] = v; return true; },
});
const q = { tier: 'high', textureSize: 64, terrainSegments: 28, vegetation: 0.14, shadows: false, shadowMapSize: 512, dprCap: 1, pixelRatio: 1, maxDinos: 8, particles: 0.4 };

function cam(pos, look, fov = 40) {
  const c = new THREE.PerspectiveCamera(fov, 16 / 9, 0.05, 1200);
  c.position.copy(pos); c.lookAt(look); return c;
}
async function settle(human, n = 30) {
  let t = 0;
  for (let i = 0; i < n; i++) { human.update(0.033, t); t += 0.033; if (i % 6 === 0) await sleep(1); }
}

/* ---------------- tiny 5x7 bitmap font for caption slates ---------------- */
const F = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 11110 10001 10001 10001 11110',
  C: '01111 10000 10000 10000 10000 10000 01111', D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 11110 10000 10000 10000 11111', F: '11111 10000 11110 10000 10000 10000 10000',
  G: '01111 10000 10000 10111 10001 10001 01111', H: '10001 10001 11111 10001 10001 10001 10001',
  I: '11111 00100 00100 00100 00100 00100 11111', J: '11111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 11100 10010 10001 10001 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 10101 10011 10001 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10010 10001 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
  W: '10001 10001 10001 10101 10101 11011 10001', X: '10001 01010 00100 00100 01010 10001 10001',
  Y: '10001 01010 00100 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
  '0': '01110 10001 10011 10101 11001 10001 01110', '1': '00100 01100 00100 00100 00100 00100 01110',
  '2': '01110 10001 00001 01110 10000 10000 11111', '3': '11110 00001 00001 01110 00001 00001 11110',
  '4': '00010 00110 01010 10010 11111 00010 00010', '5': '11111 10000 11110 00001 00001 10001 01110',
  '6': '01110 10000 11110 10001 10001 10001 01110', '7': '11111 00001 00010 00100 01000 01000 01000',
  '8': '01110 10001 10001 01110 10001 10001 01110', '9': '01110 10001 10001 01111 00001 00001 01110',
  ' ': '00000 00000 00000 00000 00000 00000 00000', ':': '00000 00100 00100 00000 00100 00100 00000',
  '$': '00100 01111 10100 01110 00101 11110 00100', ',': '00000 00000 00000 00000 00100 00100 01000',
  '.': '00000 00000 00000 00000 00000 00100 00100', '-': '00000 00000 00000 01110 00000 00000 00000',
  '/': '00001 00010 00010 00100 01000 01000 10000', "'": '00100 00100 01000 00000 00000 00000 00000',
  '?': '01110 10001 00001 00110 00100 00000 00100',
};
function caption(rgb, text, x0, y0, scale, col) {
  let x = x0;
  const put = (px, py, r, g, b) => { px = Math.round(px); py = Math.round(py); const o = (py * W + px) * 3; if (px >= 0 && px < W && py >= 0 && py < H) { rgb[o] = r; rgb[o + 1] = g; rgb[o + 2] = b; } };
  for (const ch of text.toUpperCase()) {
    const glyph = F[ch] ?? F['?'];
    const rows = glyph.split(' ');
    for (let r = 0; r < 7; r++) for (let cIdx = 0; cIdx < 5; cIdx++) if (rows[r][cIdx] === '1') {
      for (let dy = -1; dy <= scale; dy++) for (let dx = -1; dx <= scale; dx++) put(x + cIdx * scale + dx, y0 + r * scale + dy, 10, 12, 16);
      for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) put(x + cIdx * scale + dx, y0 + r * scale + dy, col[0], col[1], col[2]);
    }
    x += 6 * scale;
  }
}
async function shot(name, scene, camera, text) {
  const { rgb } = renderScene(scene, camera, { width: W, height: H });
  caption(rgb, text, 12, 12, 3, [255, 224, 150]);
  const p = path.join(OUT, `${tag}-${name}.png`);
  await writePNG(p, W, H, rgb);
  console.log('SHOT', name, '→', path.basename(p));
}

/* project world text onto a display face (the harness rasterizer can't sample canvas textures) */
function projectPx(camera, v) {
  const p = v.clone().project(camera);
  return { x: (p.x * 0.5 + 0.5) * W, y: (-p.y * 0.5 + 0.5) * H };
}
function screenText(rgb, camera, center, halfW, halfH, lines) {
  camera.updateMatrixWorld(true);
  const axisX = new THREE.Vector3(1, 0, 0), axisY = new THREE.Vector3(0, 1, 0);
  const pts = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) pts.push(projectPx(camera, center.clone().addScaledVector(axisX, sx * halfW).addScaledVector(axisY, sy * halfH)));
  const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y)), maxY = Math.max(...pts.map((p) => p.y));
  const boxW = maxX - minX, boxH = maxY - minY;
  if (boxW < 30 || boxH < 16) return;
  const big = lines[0], small = lines.slice(1);
  const scaleBig = Math.max(2, Math.min(8, Math.floor(boxW / (big.length * 6))));
  const scaleSm = Math.max(1, Math.floor(scaleBig * 0.5));
  let y = minY + boxH * 0.18;
  caption(rgb, big, minX + (boxW - big.length * 6 * scaleBig) / 2, y, scaleBig, [255, 230, 170]);
  y += 7 * scaleBig + boxH * 0.08;
  for (const l of small) {
    caption(rgb, l, minX + (boxW - l.length * 6 * scaleSm) / 2, y, scaleSm, [180, 230, 255]);
    y += 9 * scaleSm;
  }
}
/* the portal disc is a ShaderMaterial (no color) — swap to a bright stand-in for harness renders */
function glamUpPortal(scene) {
  scene.traverse((o) => {
    if (o.isMesh && o.material && !Array.isArray(o.material)) {
      if (o.material.isShaderMaterial) o.material = new THREE.MeshBasicMaterial({ color: 0x66d9ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
      else if (o.geometry?.type === 'TorusGeometry') { o.material.emissive = new THREE.Color(0x2a6a8a); o.material.color = new THREE.Color(0x6a7278); }
    }
  });
}

/* ==================== 1-3: plaza + conference room ==================== */
async function montageShots() {
  {
    const scene = new THREE.Scene();
    const pl = buildPlaza(); scene.add(pl.group);
    const suv = buildSUV(); suv.position.set(12, 0, 22); suv.rotation.y = Math.PI * 0.9; scene.add(suv);
    await shot('1-plaza-arrival', scene, cam(V(17, 2.4, 20), V(9, 1.8, 10), 40), 'S2 SHOT 1 - STRANGER ARRIVES AT THE FACILITY');
    pl.dispose();
  }
  {
    const scene = new THREE.Scene();
    const conf = buildConferenceRoom(); scene.add(conf.group);
    conf.map.set(['EXPEDITION ACCESS AUTHORITY', 'SITE: REMOTE DESERT GATEWAY', 'LOT: DIMENSIONAL PASSAGE'], '#8fd8ff', 'PORTAL SITE');
    const st = new Human('stranger'); st.root.position.set(-1.2, 0, 1.4); st.root.rotation.y = Math.PI; scene.add(st.root);
    st.body.snapTo('stand'); st.express('determined'); st.body.gesture('point', 2);
    await settle(st);
    {
      const c2 = cam(V(0, 3.4, 7.8), V(0, 1.2, -1.6), 38);
      const { rgb } = renderScene(scene, c2, { width: W, height: H });
      screenText(rgb, c2, V(0, 4.35, -8.27), 5.5, 3.1, ['PORTAL SITE', 'EXPEDITION ACCESS AUTHORITY', 'REMOTE DESERT GATEWAY']);
      caption(rgb, 'S2 SHOT 2 - CONFERENCE - ACCESS NEGOTIATIONS', 12, 12, 3, [255, 224, 150]);
      await writePNG(path.join(OUT, `${tag}-2-conference-wide.png`), W, H, rgb);
      console.log('SHOT 2-conference-wide →', `${tag}-2-conference-wide.png`);
    }
    st.body.setPose('standExamine', 0.4); st.body.reach(1, V(4.6, 1.2, -1), 0.85, 0.6); await settle(st, 12);
    await shot('3-conference-signing', scene, cam(V(2.4, 1.7, 2.6), V(3.6, 1.15, -0.7), 30), 'S2 SHOT 3 - FINANCIAL AGREEMENT AND SIGNATURES');
    conf.dispose();
  }
}

/* ==================== 4-5: auction hall ==================== */
async function auctionShots() {
  const scene = new THREE.Scene();
  const auc = buildAuctionHall(); scene.add(auc.group);
  auc.display.set(['FINAL BID - COALITION', 'ACCESS SECURED'], '#ffcf3f', '$100,000,000,000,000');
  auc.ticker.set(['CONSORTIUM A - WITHDRAWN', 'NORTH UNION - WITHDRAWN', 'COALITION BID STANDING'], '#ff8f6a');
  const st = new Human('stranger'); st.root.position.set(-2.2, 0, 2.2); st.root.rotation.y = Math.PI; scene.add(st.root);
  st.body.snapTo('sitUpright'); st.express('relaxed'); await settle(st);
  {
    const c2 = cam(V(-11, 3.6, 9.5), V(0, 3.8, -9), 44);
    const { rgb } = renderScene(scene, c2, { width: W, height: H });
    screenText(rgb, c2, V(0, 6.2, -11.39), 8.1, 4.05, ['$100,000,000,000,000', 'FINAL BID - COALITION', 'ACCESS SECURED']);
    caption(rgb, 'S2 SHOT 4 - GLOBAL ACCESS AUCTION - FINAL BID', 12, 12, 3, [255, 224, 150]);
    await writePNG(path.join(OUT, `${tag}-4-auction-final.png`), W, H, rgb);
    console.log('SHOT 4-auction-final →', `${tag}-4-auction-final.png`);
  }
  await shot('5-auction-stranger', scene, cam(V(-4.6, 1.75, 5.2), V(-2.2, 1.55, 2.2), 30), 'S2 SHOT 5 - THE STRANGER WAITS CALMLY');
  auc.dispose();
}

/* ==================== 6-7: private aircraft ==================== */
async function flightShots() {
  {
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(600, 24, 16), new THREE.MeshBasicMaterial({ color: 0x2e6cc4, side: THREE.BackSide })));
    const clouds = buildClouds(40, 240, -40, 30); scene.add(clouds);
    const vista = (await import('../src/act1Sets.ts')).buildAerialVista(); vista.position.y = -220; scene.add(vista);
    const jet = buildJet(); jet.position.set(0, 20, 0); jet.rotation.y = 0.35; scene.add(jet);
    await shot('6-jet-exterior', scene, cam(V(14, 22.4, 14), V(0, 20, 2), 42), 'S3 - PRIVATE AIRCRAFT IN FLIGHT');
  }
  {
    const scene = new THREE.Scene();
    const cabin = buildCabin(); scene.add(cabin.group);
    const hero = new Human('hero');
    hero.root.position.set(1.35, 0.72, 0.4); hero.root.rotation.y = 0.28; scene.add(hero.root);
    hero.body.snapTo('sitRelaxed'); hero.express('relaxed'); hero.body.lookAt(V(2.6, 2.3, 0.4), 0.6);
    await settle(hero);
    await shot('7-cabin-window', scene, cam(V(2.18, 1.95, 3.35), V(1.15, 1.25, 0.35), 40), 'S3 - PROTAGONIST SEATED BY THE WINDOW');
  }
}

/* ==================== 8-9: desert arrival + portal walk ==================== */
async function desertShots() {
  const d = new DesertWorld(fakeRenderer, q);
  const scene = d.scene;
  glamUpPortal(scene);
  const jet = buildJet(); jet.rotation.set(0, Math.PI + 0.22, 0);
  jet.position.set(30, d.getHeight(30, 15) + 2.7, 13); scene.add(jet);
  await shot('8-desert-landing', scene, cam(V(36.5, d.getHeight(36.5, 27) + 1.9, 27), V(29, d.getHeight(29, 8) + 1.6, 8), 42), 'S4 - LANDING AT THE SECURED DESERT SITE');
  await shot('9-portal-walk', scene, cam(V(2.6, d.getHeight(2.6, -3.5) + 1.8, -3.5), V(0, 5, -22), 42), 'S5 - WALK TO THE DIMENSIONAL GATEWAY');
  await shot('9b-desert-wide', scene, cam(V(17, d.getHeight(17, 7) + 2.4, 7), V(-1, 4.8, -19), 42), 'S5 - EXPEDITION CAMP AND THE GATEWAY');
  d.dispose();
}

/* ==================== 10-11: the lost dimension ==================== */
async function dimensionShots() {
  const w = new DimensionWorld(fakeRenderer, q, new CollisionManager(), new ParticleManager(0.5));
  const scene = w.scene;
  const hero = new Human('hero');
  hero.root.position.set(0, w.getHeight(0, 60.4), 60.4); hero.root.rotation.y = Math.PI; scene.add(hero.root);
  hero.body.snapTo('stand'); hero.express('amazed'); hero.body.lookAt(V(0, 2, 20), 1);
  await settle(hero);
  w.update(0.016, 1);
  await shot('10-reveal-emerge', scene, cam(V(3.1, 1.95, 55.4), V(0, 1.65, 61.4), 40), 'S7 - EMERGING INTO THE LOST DIMENSION');
  await shot('11-reveal-valley', scene, cam(V(-7.5, 9.5, 47), V(11, 0, -26), 50), 'S7 - THE VALLEY OF DINOSAURS');
  w.dispose();
}

/* ==================== 12: collection equipment ==================== */
async function equipmentShot() {
  const w = new DimensionWorld(fakeRenderer, q, new CollisionManager(), new ParticleManager(0.5));
  const scene = w.scene;
  const hero = new Human('hero');
  hero.root.position.set(0.4, w.getHeight(0.4, 60.2), 60.2); hero.root.rotation.y = Math.PI * 0.92; scene.add(hero.root);
  hero.body.snapTo('standExamine'); hero.express('curious');
  const act = new Activator();
  act.group.position.copy(hero.root.localToWorld(V(0.32, 1.02, 0.42)));
  act.group.rotation.set(0.5, Math.PI * 0.25, 0.1);
  scene.add(act.group);
  hero.body.setHandMode(1, 'pinch');
  hero.body.reach(1, act.group.getWorldPosition(new THREE.Vector3()), 0.9, 0.5);
  await settle(hero);
  await shot('12-equipment', scene, cam(V(-0.78, 1.52, 1.1).add(hero.root.position), V(0.12, 1.12, 0.3).add(hero.root.position), 34), 'S8 - COLLECTION EQUIPMENT BRIEFING');
  w.dispose();
}

/* ==================== sanity asserts ==================== */
function assert(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!ok) process.exitCode = 1;
}
function sanity() {
  {
    const conf = buildConferenceRoom();
    assert('conference has officials around the table', conf.reps.length >= 7, `reps=${conf.reps.length}`);
    conf.dispose();
  }
  {
    const auc = buildAuctionHall();
    assert('auction hall has bidders + displays', auc.bidders.length >= 6 && !!auc.display.mesh && !!auc.ticker.mesh, `bidders=${auc.bidders.length}`);
    auc.dispose();
  }
  {
    const cabin = buildCabin();
    assert('cabin has a window seat for the protagonist', cabin.heroSeat.x > 0.5, `heroSeat=(${cabin.heroSeat.x}, ${cabin.heroSeat.y})`);
    cabin.dispose();
  }
  {
    const d = new DesertWorld(fakeRenderer, q);
    const grp = d.scene.children.flatMap((c) => c.children ?? []);
    assert('desert has expedition infrastructure', grp.length > 10, `objects=${grp.length}`);
    assert('desert portal power control exists', typeof d.setPortalPower === 'function');
    d.dispose();
  }
}

console.log('== act1 shots ==');
await montageShots();
await auctionShots();
await flightShots();
await desertShots();
await dimensionShots();
await equipmentShot();
sanity();
console.log('done →', OUT);
