import * as THREE from 'three';
import { TAU, disposeObject } from './config';
import type { GameWorld, WorldId } from './config';
import { Tex, canvasTexture, fbm } from './environmentBuilder';
import { Human } from './characterAnimator';

/* ============================================================ displays */

export type DisplayHandle = { mesh: THREE.Mesh; set: (lines: string[], accent?: string, big?: string) => void; tex: THREE.CanvasTexture };

/** Large digital display whose content can be redrawn per shot. */
export function makeDisplay(w: number, h: number, border = 0x2a3238): DisplayHandle {
  const tex = canvasTexture(w, h, () => {});
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w / 90, h / 90, 0.06), [
    new THREE.MeshStandardMaterial({ color: border, roughness: 0.5, metalness: 0.6 }),
    new THREE.MeshStandardMaterial({ color: border, roughness: 0.5, metalness: 0.6 }),
    new THREE.MeshStandardMaterial({ color: border, roughness: 0.5, metalness: 0.6 }),
    new THREE.MeshStandardMaterial({ color: border, roughness: 0.5, metalness: 0.6 }),
    new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }),
    new THREE.MeshStandardMaterial({ color: border, roughness: 0.6 }),
  ]);
  const set: DisplayHandle['set'] = (lines, accent = '#6fe3d8', big = '') => {
    const c = tex.image.getContext('2d')!;
    const W = tex.image.width, H = tex.image.height;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0c1c24'); g.addColorStop(1, '#06111a');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.strokeStyle = accent; c.lineWidth = 6; c.strokeRect(10, 10, W - 20, H - 20);
    c.fillStyle = accent; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (big) {
      c.font = `700 ${Math.floor(H * 0.16)}px Rajdhani, sans-serif`;
      c.fillText(big, W / 2, H * 0.42);
    }
    c.font = `600 ${Math.floor(H * 0.085)}px Rajdhani, sans-serif`;
    lines.forEach((l, i) => c.fillText(l, W / 2, H * (big ? 0.62 : 0.32) + i * H * 0.12));
    tex.needsUpdate = true;
  };
  set([' ']);
  return { mesh, set, tex };
}

/* ============================================================ vehicles */

/** Premium dark SUV used by the stranger and the expedition team. */
export function buildSUV(bodyColor = 0x1c2126): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.35, metalness: 0.55 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x25323c, roughness: 0.12, metalness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.85 });
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.72, 4.7), body); chassis.position.y = 0.86; g.add(chassis);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.34, 1.25), body); hood.position.set(0, 1.32, 1.62); g.add(hood);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.78, 2.5), glass); cabin.position.set(0, 1.62, -0.25); g.add(cabin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 2.4), body); roof.position.set(0, 2.06, -0.25); g.add(roof);
  for (const s of [-1, 1]) {
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 2.1), dark); rack.position.set(s * 0.72, 2.18, -0.25); g.add(rack);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.9), dark); bar.position.set(s * 0.72, 2.18, -0.25); g.add(bar);
    for (const z of [1.55, -1.55]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.32, 18), dark);
      wheel.rotation.z = Math.PI / 2; wheel.position.set(s * 1.02, 0.52, z); g.add(wheel);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.34, 12), new THREE.MeshStandardMaterial({ color: 0x8b8f94, metalness: 0.8, roughness: 0.35 }));
      hub.rotation.z = Math.PI / 2; hub.position.set(s * 1.02, 0.52, z); g.add(hub);
    }
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.06), new THREE.MeshStandardMaterial({ color: 0xfff4d0, emissive: 0xffe9b0, emissiveIntensity: 1.4 }));
    lamp.position.set(s * 0.72, 1.16, 2.37); g.add(lamp);
  }
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.3, 0.08), dark); grille.position.set(0, 1.08, 2.38); g.add(grille);
  return g;
}

/* ============================================================ conference room */

export type ConferenceSet = { group: THREE.Group; reps: Human[]; map: DisplayHandle; sideL: DisplayHandle; sideR: DisplayHandle; dispose: () => void };

export function buildConferenceRoom(): ConferenceSet {
  const group = new THREE.Group();
  const reps: Human[] = [];
  const woodFloor = new THREE.MeshStandardMaterial({ map: Tex.woodFloor(256), roughness: 0.55, color: 0x8a7458 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(26, 18), woodFloor); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; group.add(floor);
  const wallM = new THREE.MeshStandardMaterial({ color: 0x6e6659, roughness: 0.92 });
  const back = new THREE.Mesh(new THREE.BoxGeometry(26, 9, 0.4), wallM); back.position.set(0, 4.5, -8.6); group.add(back);
  for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.4, 9, 18), wallM); w.position.set(s * 12.8, 4.5, 0); group.add(w); }
  // window band with daylight (left wall)
  const dayG = new THREE.MeshBasicMaterial({ color: 0xbfd4e2, toneMapped: false });
  for (let i = 0; i < 4; i++) { const win = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.2), dayG); win.position.set(-12.55, 4.6, -5 + i * 3.1); win.rotation.y = Math.PI / 2; group.add(win); }
  const map = makeDisplay(640, 360, 0x3a444c);
  map.mesh.scale.setScalar(1.55); map.mesh.position.set(0, 4.35, -8.3); group.add(map.mesh);
  const sideL = makeDisplay(420, 300); sideL.mesh.position.set(-6.4, 3.6, -8.3); group.add(sideL.mesh);
  const sideR = makeDisplay(420, 300); sideR.mesh.position.set(6.4, 3.6, -8.3); group.add(sideR.mesh);
  // long polished table
  const tableM = new THREE.MeshStandardMaterial({ map: Tex.woodFloor(256), color: 0x5c4a36, roughness: 0.32, metalness: 0.12 });
  const table = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.14, 3.1), tableM); table.position.set(0, 0.94, -0.4); table.castShadow = true; table.receiveShadow = true; group.add(table);
  const legM = new THREE.MeshStandardMaterial({ color: 0x2c2c30, roughness: 0.5, metalness: 0.5 });
  for (const x of [-5.4, 5.4]) for (const z of [-1.2, 0.4]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.92, 0.22), legM); l.position.set(x, 0.46, z); group.add(l); }
  // documents, pens, cups + the briefcase resting near the head of the table
  const paper = new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.9 });
  const ink = new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.6 });
  for (let i = 0; i < 8; i++) {
    const x = -5.1 + i * 1.5;
    const doc = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.018, 0.88), paper); doc.position.set(x, 1.03, -0.28 + (i % 2) * 0.35); doc.rotation.y = (i % 3 - 1) * 0.12; group.add(doc);
    const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), ink); pen.rotation.z = Math.PI / 2; pen.rotation.y = 0.4; pen.position.set(x + 0.18, 1.05, -0.1 + (i % 2) * 0.35); group.add(pen);
    if (i % 2 === 0) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.05, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.4 })); cup.position.set(x - 0.35, 1.08, -0.55); group.add(cup); }
  }
  const caseM = new THREE.MeshStandardMaterial({ color: 0x2b221a, roughness: 0.5 });
  const brief = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.14), caseM); brief.position.set(4.6, 1.23, -1.0); brief.rotation.y = -0.25; group.add(brief);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.014, 6, 12, Math.PI), caseM); handle.position.set(4.6, 1.46, -1.0); handle.rotation.y = -0.25; group.add(handle);
  // chairs + seated officials (fictional representatives)
  const chairM = new THREE.MeshStandardMaterial({ color: 0x33383c, roughness: 0.75 });
  const seats: Array<[number, number, number, 'sitUpright' | 'sitRelaxed' | 'sitLean']> = [
    [-4.6, 1.75, 0, 'sitUpright'], [-3.1, 1.75, 0, 'sitRelaxed'], [-1.55, 1.75, 0, 'sitUpright'],
    [1.55, -2.55, Math.PI, 'sitUpright'], [3.1, -2.55, Math.PI, 'sitLean'], [4.6, -2.55, Math.PI, 'sitUpright'],
    [-3.85, -2.55, Math.PI, 'sitRelaxed'],
  ];
  seats.forEach(([x, z, ry, pose], i) => {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.6), chairM); seat.position.set(x, 0.62, z); group.add(seat);
    const back2 = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.85, 0.1), chairM); back2.position.set(x, 1.05, z + Math.sign(z > 0 ? 1 : -1) * 0.3); group.add(back2);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.24, 0.6, 8), chairM); leg.position.set(x, 0.3, z); group.add(leg);
    const kind = i % 3 === 2 ? 'scientist' : 'anchor';
    const h = new Human(kind as 'anchor' | 'scientist');
    h.root.position.set(x, 0.66, z); h.root.rotation.y = ry + Math.PI; h.body.snapTo(pose);
    h.express('relaxed', 0.7); h.body.lookAt(new THREE.Vector3(0, 1.2, -8), 0.4);
    group.add(h.root); reps.push(h);
  });
  // ceiling lights (emissive strips)
  const strip = new THREE.Mesh(new THREE.BoxGeometry(9, 0.1, 1.2), new THREE.MeshBasicMaterial({ color: 0xfff2dd, toneMapped: false }));
  strip.position.set(0, 8.6, -1.2); group.add(strip);
  group.add(new THREE.PointLight(0xffe9c8, 60, 30, 2).translateY(7.6).translateZ(-1));
  const fill = new THREE.HemisphereLight(0xdfe8f0, 0x4a4034, 0.85); group.add(fill);
  return { group, reps, map, sideL, sideR, dispose: () => { reps.forEach((r) => r.dispose()); disposeObject(group); } };
}

/* ============================================================ auction hall */

export type AuctionSet = { group: THREE.Group; bidders: Human[]; display: DisplayHandle; ticker: DisplayHandle; dispose: () => void };

export function buildAuctionHall(): AuctionSet {
  const group = new THREE.Group();
  const bidders: Human[] = [];
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 24), new THREE.MeshStandardMaterial({ map: Tex.rock(128, [110, 104, 96]), roughness: 0.85 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; group.add(floor);
  const wallM = new THREE.MeshStandardMaterial({ color: 0x3c4148, roughness: 0.85 });
  const back = new THREE.Mesh(new THREE.BoxGeometry(30, 12, 0.5), wallM); back.position.set(0, 6, -11.8); group.add(back);
  const display = makeDisplay(768, 384, 0x1e262c); display.mesh.scale.setScalar(1.9); display.mesh.position.set(0, 6.2, -11.45); group.add(display.mesh);
  const ticker = makeDisplay(900, 120, 0x11161a); ticker.mesh.scale.setScalar(1.6); ticker.mesh.position.set(0, 1.55, -11.45); group.add(ticker.mesh);
  // podium + rostrum
  const wood = new THREE.MeshStandardMaterial({ map: Tex.woodFloor(128), color: 0x6a5238, roughness: 0.5 });
  const dais = new THREE.Mesh(new THREE.BoxGeometry(7, 0.5, 3), wood); dais.position.set(0, 0.25, -8.6); group.add(dais);
  const lectern = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.25, 0.62), wood); lectern.position.set(0, 1.12, -8.4); group.add(lectern);
  const lectTop = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.09, 0.78), wood); lectTop.position.set(0, 1.78, -8.4); lectTop.rotation.x = -0.22; group.add(lectTop);
  const mic = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 6), new THREE.MeshStandardMaterial({ color: 0x1a1d20, roughness: 0.4 }));
  mic.position.set(0, 2.05, -8.25); mic.rotation.x = 0.35; group.add(mic);
  // bidder desks in rows
  const deskM = new THREE.MeshStandardMaterial({ color: 0x272c31, roughness: 0.6, metalness: 0.25 });
  const kinds: Array<'anchor' | 'scientist'> = ['anchor', 'scientist', 'anchor', 'anchor', 'scientist', 'anchor', 'scientist', 'anchor', 'anchor', 'scientist'];
  let ki = 0;
  for (let r = 0; r < 3; r++) {
    for (let cIdx = 0; cIdx < 4; cIdx++) {
      const x = -7.2 + cIdx * 4.8, z = -3.6 + r * 3.6;
      const desk = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 1.15), deskM); desk.position.set(x, 0.92, z); group.add(desk);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.5, 0.08), deskM); panel.position.set(x, 1.18, z - 0.55); group.add(panel);
      for (const s of [-1, 1]) {
        if ((r + cIdx + (s > 0 ? 1 : 0)) % 5 === 3) continue; // a few empty seats
        const h = new Human(kinds[ki++ % kinds.length]);
        h.root.position.set(x + s * 0.85, 0, z + 1.15); h.root.rotation.y = Math.PI; h.body.snapTo('sitUpright');
        h.express('curious', 0.6); h.body.lookAt(new THREE.Vector3(0, 2, -9), 0.5);
        group.add(h.root); bidders.push(h);
        const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, 0.03), new THREE.MeshStandardMaterial({ color: 0xc9b78a, roughness: 0.6 }));
        paddle.position.set(x + s * 0.85 + 0.35, 1.12, z + 0.2); paddle.rotation.x = -0.5; group.add(paddle);
      }
    }
  }
  // lighting rig
  for (const x of [-6, 0, 6]) {
    const rig = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.5), new THREE.MeshBasicMaterial({ color: 0xfff4e2, toneMapped: false }));
    rig.position.set(x, 10.4, -6); group.add(rig);
    group.add(new THREE.PointLight(0xffe8c8, 90, 34, 2).translateX(x).translateY(9.4).translateZ(-5));
  }
  group.add(new THREE.HemisphereLight(0xcdd8e4, 0x2c2a26, 0.75));
  return { group, bidders, display, ticker, dispose: () => { bidders.forEach((b) => b.dispose()); disposeObject(group); } };
}

/* ============================================================ private aircraft */

export type CabinSet = { group: THREE.Group; heroSeat: THREE.Vector3; dispose: () => void };

/** Premium aircraft cabin interior: fuselage arc, windows with daylight, leather seats, table. */
export function buildCabin(): CabinSet {
  const group = new THREE.Group();
  const fusM = new THREE.MeshStandardMaterial({ color: 0xd8d2c6, roughness: 0.62, side: THREE.BackSide });
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 11, 28, 1, true, Math.PI * 0.12, Math.PI * 0.76), fusM);
  fus.rotation.x = Math.PI / 2; fus.rotation.z = Math.PI; fus.position.set(0, 2.1, -1); group.add(fus);
  const floorM = new THREE.MeshStandardMaterial({ map: Tex.fabric(128, [90, 76, 62], 30), roughness: 0.85 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 11), floorM); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -1); floor.receiveShadow = true; group.add(floor);
  const trim = new THREE.MeshStandardMaterial({ color: 0x8a6b4c, roughness: 0.5, metalness: 0.2 });
  for (const s of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 10.6), trim); rail.position.set(s * 2.2, 2.05, -1); group.add(rail);
    for (let i = 0; i < 5; i++) {
      const z = -5.2 + i * 2.15;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.02, 1.28), trim); frame.position.set(s * 2.28, 2.28, z); group.add(frame);
      const glassM = new THREE.MeshBasicMaterial({ color: 0xbfd8ea, toneMapped: false });
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.86), glassM); glass.position.set(s * 2.2, 2.28, z); glass.rotation.y = -s * Math.PI / 2; group.add(glass);
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.4), new THREE.MeshBasicMaterial({ color: 0xdfeaf4, transparent: true, opacity: 0.10, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      shaft.position.set(s * 1.35, 1.8, z); shaft.rotation.y = -s * 0.9; group.add(shaft);
    }
  }
  // ceiling light strips
  for (const s of [-1, 1]) { const strip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 10), new THREE.MeshBasicMaterial({ color: 0xffeed8, toneMapped: false })); strip.position.set(s * 0.85, 3.9, -1); group.add(strip); }
  // seats: two pairs (hero at the right window), dark leather
  const leather = new THREE.MeshStandardMaterial({ map: Tex.fabric(128, [64, 48, 38], 26), roughness: 0.62 });
  const seatAt = (x: number, z: number) => {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.34, 0.92), leather); base.position.set(x, 0.52, z); group.add(base);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.06, 0.26), leather); back.position.set(x, 1.16, z - 0.42); back.rotation.x = 0.14; group.add(back);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.28, 0.2), leather); head.position.set(x, 1.82, z - 0.55); group.add(head);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.82), leather); armL.position.set(x - 0.52, 0.84, z - 0.05); group.add(armL);
    const armR = armL.clone(); armR.position.x = x + 0.52; group.add(armR);
    return new THREE.Vector3(x, 0.7, z);
  };
  seatAt(1.35, -2.6); const heroSeat = seatAt(1.35, 0.4); seatAt(-1.35, 0.4);
  // side table + glass + tablet
  const table = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 1.25), trim); table.position.set(-1.35, 0.86, -2.7); group.add(table);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 0.82, 8), trim); stem.position.set(-1.35, 0.42, -2.7); group.add(stem);
  const glassM2 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.16, 10), new THREE.MeshStandardMaterial({ color: 0xcfe4ee, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.55 }));
  glassM2.position.set(-1.55, 0.98, -2.85); group.add(glassM2);
  const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.24), new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.35, metalness: 0.4 }));
  tablet.position.set(-1.15, 0.92, -2.5); tablet.rotation.y = 0.5; group.add(tablet);
  group.add(new THREE.HemisphereLight(0xf2ead8, 0x5a4c3c, 1.15));
  const warm = new THREE.PointLight(0xffe6c0, 26, 16, 2); warm.position.set(0, 3.2, -1); group.add(warm);
  return { group, heroSeat, dispose: () => disposeObject(group) };
}

/** Stylized private jet exterior for the flight + landing shots. */
export function buildJet(): THREE.Group {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xe9e9ea, roughness: 0.32, metalness: 0.55 });
  const accent = new THREE.MeshStandardMaterial({ color: 0x2c3f52, roughness: 0.4, metalness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x18262f, roughness: 0.15, metalness: 0.3 });
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.15, 13, 20), skin); fus.rotation.x = Math.PI / 2; g.add(fus);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.35, 3.1, 20), skin); nose.rotation.x = -Math.PI / 2; nose.position.z = 8.05; g.add(nose);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(1.16, 3.6, 20), skin); tail.rotation.x = Math.PI / 2; tail.position.z = -8.25; g.add(tail);
  const wing = (s: number) => {
    const sh = new THREE.Shape();
    sh.moveTo(0, 1.2); sh.lineTo(s * 7.2, -1.9); sh.lineTo(s * 7.2, -2.7); sh.lineTo(0, -0.6); sh.closePath();
    const wg = new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 });
    const m = new THREE.Mesh(wg, skin); m.rotation.x = Math.PI / 2; m.position.set(0, -0.28, -1.2); return m;
  };
  g.add(wing(1), wing(-1));
  const finSh = new THREE.Shape(); finSh.moveTo(0, 0); finSh.lineTo(0, 3.4); finSh.lineTo(-2.6, 1.1); finSh.lineTo(-2.6, 0); finSh.closePath();
  const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(finSh, { depth: 0.18, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 }), accent);
  fin.position.set(0, 1.15, -6.4); g.add(fin);
  for (const s of [-1, 1]) {
    const stab = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.14, 1.15), skin); stab.position.set(s * 1.7, 1.15, -7.1); stab.rotation.y = s * 0.5; g.add(stab);
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.58, 2.6, 14), accent); eng.rotation.x = Math.PI / 2; eng.position.set(s * 2.65, -0.35, -2.2); g.add(eng);
    const intake = new THREE.Mesh(new THREE.CircleGeometry(0.55, 14), new THREE.MeshStandardMaterial({ color: 0x101418, roughness: 0.7 })); intake.position.set(s * 2.65, -0.35, -0.92); g.add(intake);
    for (let i = 0; i < 7; i++) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.5), glass); w.position.set(s * 1.32, 0.62, 3.2 - i * 0.78); g.add(w); }
  }
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.16, 10.2), accent); stripe.position.set(0, -0.05, -0.4); g.add(stripe);
  // gear
  const gearM = new THREE.MeshStandardMaterial({ color: 0x2a2e32, roughness: 0.6, metalness: 0.5 });
  const wheelM = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.9 });
  for (const [x, z] of [[-1.35, 2.2], [1.35, 2.2], [0, -5.4]]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.25, 8), gearM); strut.position.set(x, -1.65, z); g.add(strut);
    for (const dx of (x === 0 ? [-0.3, 0.3] : [0])) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 12), wheelM); w.rotation.z = Math.PI / 2; w.position.set(x + dx, -2.3, z); g.add(w); }
  }
  return g;
}

/** Flattened cloud puffs for aerial shots. */
export function buildClouds(count: number, radius: number, y0: number, y1: number, spread = 1): THREE.InstancedMesh {
  const geo = new THREE.SphereGeometry(1, 10, 7);
  const mat = new THREE.MeshStandardMaterial({ color: 0xf4f7fa, roughness: 1, transparent: true, opacity: 0.92, depthWrite: false });
  const im = new THREE.InstancedMesh(geo, mat, count * 3);
  const d = new THREE.Object3D();
  let idx = 0;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * TAU, r = radius * Math.sqrt(Math.random());
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, cy = y0 + Math.random() * (y1 - y0);
    for (let j = 0; j < 3; j++) {
      d.position.set(cx + (Math.random() - 0.5) * 6 * spread, cy + (Math.random() - 0.5) * 1.2, cz + (Math.random() - 0.5) * 6 * spread);
      d.scale.set(2.4 + Math.random() * 3.2, 0.9 + Math.random() * 1.1, 2.4 + Math.random() * 3.2);
      d.updateMatrix(); im.setMatrixAt(idx++, d.matrix);
    }
  }
  im.instanceMatrix.needsUpdate = true;
  return im;
}

/* ============================================================ desert camp */

/** Landing strip, research buildings, expedition vehicles, barriers, cables and floodlights. */
export function addDesertCamp(parent: THREE.Object3D, hf: (x: number, z: number) => number, opts: { stripAt?: [number, number]; portalAt?: [number, number] } = {}): THREE.Group {
  const g = new THREE.Group();
  const [sx, sz] = opts.stripAt ?? [30, 6];
  const [px, pz] = opts.portalAt ?? [0, -22];
  // landing strip + markings (raised to clear the coarse terrain mesh)
  const stripM = new THREE.MeshStandardMaterial({ color: 0x4c4a46, roughness: 0.95 });
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(9, 46), stripM); strip.rotation.x = -Math.PI / 2; strip.rotation.z = 0.22; strip.position.set(sx, hf(sx, sz) + 0.32, sz); strip.receiveShadow = true; g.add(strip);
  const lineM = new THREE.MeshBasicMaterial({ color: 0xe8e2d2, toneMapped: false });
  for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 3.2), lineM); m.rotation.x = -Math.PI / 2; m.rotation.z = 0.22; m.position.set(sx - 3.1, hf(sx, sz) + 0.36, sz - 16 + i * 5.4); g.add(m); const m2 = m.clone(); m2.position.x = sx + 3.1; g.add(m2); }
  // research / security buildings
  const wallM = new THREE.MeshStandardMaterial({ color: 0xb8ac97, roughness: 0.9 });
  const roofM = new THREE.MeshStandardMaterial({ color: 0x5d564c, roughness: 0.85 });
  const winM = new THREE.MeshStandardMaterial({ color: 0x22323c, emissive: 0x86b6c8, emissiveIntensity: 0.5, roughness: 0.3 });
  const buildings: Array<[number, number, number, number]> = [[-13, -2, 6, 4], [-14.5, -8, 4.6, 3.4], [13, -10, 5, 3.6]];
  buildings.forEach(([x, z, w, dpt], bi) => {
    const y = hf(x, z);
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, 3.1, dpt), wallM); b.position.set(x, y + 1.55, z); b.castShadow = true; g.add(b);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.28, dpt + 0.5), roofM); roof.position.set(x, y + 3.22, z); g.add(roof);
    for (let wi = 0; wi < 3; wi++) { const win = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.75, 0.06), winM); win.position.set(x - w / 4 + (wi % 3) * (w / 4), y + 1.95, z + dpt / 2 + 0.04); g.add(win); }
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.05, 0.1), roofM); door.position.set(x + w / 3, y + 1.03, z + dpt / 2 + 0.05); g.add(door);
    const ac = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 0.7), roofM); ac.position.set(x - w / 3, y + 3.6, z); g.add(ac);
    if (bi === 0) { const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6), roofM); ant.position.set(x + w / 2 - 0.5, y + 5, z - 0.6); g.add(ant); }
  });
  // expedition vehicles
  const suvPos: Array<[number, number, number]> = [[8, 8, -0.7], [11, 3.4, -1.3], [-6, 6.5, 2.6], [-9.5, 2, 2.2]];
  suvPos.forEach(([x, z, ry], i) => {
    const v = buildSUV(i === 3 ? 0x5a5f52 : 0x23282c); v.position.set(x, hf(x, z), z); v.rotation.y = ry; g.add(v);
  });
  // machinery + cables to the portal
  const machM = new THREE.MeshStandardMaterial({ color: 0x565c58, roughness: 0.6, metalness: 0.45 });
  const cableM = new THREE.MeshStandardMaterial({ color: 0x1c2024, roughness: 0.7 });
  const gens: Array<[number, number]> = [[-5.5, -14], [5.5, -14.5], [0.5, -12]];
  gens.forEach(([x, z]) => {
    const y = hf(x, z);
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.15, 1.35), machM); box.position.set(x, y + 0.58, z); box.castShadow = true; g.add(box);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.5, 0.06), winM); panel.position.set(x, y + 0.85, z + 0.71); g.add(panel);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, y + 0.5, z),
      new THREE.Vector3((x + px) / 2 + x * 0.12, y + 0.22, (z + pz) / 2),
      new THREE.Vector3(px * 0.32, hf(px * 0.32, pz * 0.72) + 0.18, pz * 0.72),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.09, 6), cableM));
  });
  // security barriers along the approach + floodlights
  const barM = new THREE.MeshStandardMaterial({ color: 0xd8d2c2, roughness: 0.75 });
  const coneM = new THREE.MeshStandardMaterial({ color: 0xd8622c, roughness: 0.8 });
  for (let i = 0; i < 8; i++) {
    for (const s of [-1, 1]) {
      const t = i / 7, x = s * (3.4 + t * 1.2), z = 2 - t * 18;
      const y = hf(x, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.05, 6), barM); pole.position.set(x, y + 0.52, z); g.add(pole);
      if (i % 2 === 0) { const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.55, 8), coneM); cone.position.set(x + s * 0.75, y + 0.28, z); g.add(cone); }
      if (i % 3 === 0 && s > 0) {
        const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.6, 6), machM); fl.position.set(x + 1.4, y + 2.3, z); g.add(fl);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: 0xf4e8c8, emissive: 0xffe6b0, emissiveIntensity: 1.1 })); head.position.set(x + 1.4, y + 4.6, z); g.add(head);
      }
    }
  }
  parent.add(g);
  return g;
}

/* ============================================================ generic set world */

type SetOpts = { update?: (dt: number, t: number) => void; height?: number };

/** Minimal GameWorld wrapper so set scenes can be shown through the normal SceneManager. */
export class SetWorld implements GameWorld {
  readonly scene = new THREE.Scene();
  readonly root = new THREE.Group();
  constructor(readonly id: WorldId, private opts: SetOpts = {}) { this.scene.add(this.root); }
  update(dt: number, t: number) { this.opts.update?.(dt, t); }
  getHeight() { return this.opts.height ?? 0; }
  dispose() { disposeObject(this.scene); }
}

/** Aerial terrain strip: mountains fading into desert, for window/exterior flight shots. */
export function buildAerialVista(): THREE.Group {
  const g = new THREE.Group();
  const hf = (x: number, z: number) => (fbm(x * 0.012, z * 0.012, 4, 5) - 0.42) * 46 + Math.sin(x * 0.02 + z * 0.013) * 6;
  const mat = new THREE.MeshStandardMaterial({ color: 0xc2a878, roughness: 1 });
  const geo = new THREE.PlaneGeometry(620, 620, 64, 64);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, hf(p.getX(i), -p.getY(i)));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; g.add(m);
  return g;
}

/* ============================================================ plaza exterior */

/** Modern facility exterior: glass facade, steps, driveway and lamps (montage shot 1). */
export function buildPlaza(): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const groundM = new THREE.MeshStandardMaterial({ map: Tex.concrete(256), roughness: 0.9 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 90), groundM); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; group.add(ground);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(9, 120), new THREE.MeshStandardMaterial({ map: Tex.asphalt(128), roughness: 0.95 }));
  road.rotation.x = -Math.PI / 2; road.position.set(14, 0.02, 18); group.add(road);
  const facadeM = new THREE.MeshStandardMaterial({ color: 0x747c82, roughness: 0.55, metalness: 0.18 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x2c4250, emissive: 0x9fc4d8, emissiveIntensity: 0.35, roughness: 0.22, metalness: 0.3 });
  const block = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; group.add(b); return b;
  };
  block(46, 16, 14, 0, 8, -26, facadeM);
  block(20, 22, 12, -26, 11, -24, facadeM);
  for (let r = 0; r < 5; r++) for (let cIdx = 0; cIdx < 9; cIdx++) block(3.4, 1.9, 0.2, -18 + cIdx * 4.6, 3.4 + r * 3.0, -18.85, glassM);
  for (let r = 0; r < 6; r++) for (let cIdx = 0; cIdx < 3; cIdx++) block(2.9, 1.8, 0.2, -31 + cIdx * 4.2, 3.2 + r * 3.0, -17.85, glassM);
  for (let i = 0; i < 5; i++) { const step = new THREE.Mesh(new THREE.BoxGeometry(22 - i * 1.2, 0.24, 1.4), groundM); step.position.set(0, 0.12 + i * 0.24, -17.6 + i * 1.4); step.receiveShadow = true; group.add(step); }
  block(7.5, 4.6, 0.35, 0, 2.3, -18.6, glassM);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 5.6, 8), facadeM); pole.position.set(s * 11, 2.8, -10 + i * 9); group.add(pole);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.28, 0.5), new THREE.MeshStandardMaterial({ color: 0xf4ecd8, emissive: 0xffe9b8, emissiveIntensity: 1.2 }));
      lamp.position.set(s * 11, 5.65, -10 + i * 9); group.add(lamp);
      group.add(new THREE.PointLight(0xffe2b0, 22, 16, 2).translateX(s * 11).translateY(5.4).translateZ(-10 + i * 9));
    }
  }
  group.add(new THREE.HemisphereLight(0x2c3a52, 0x1c2026, 0.9));
  return { group, dispose: () => disposeObject(group) };
}
