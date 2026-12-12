/* Software rasterizer for headless verification renders: z-buffer, vertex colours,
   Lambert shading, THREE.SkinnedMesh skinning support, PNG output. */
import * as THREE from 'three';
import zlib from 'node:zlib';

export function writePNG(path, width, height, rgb) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    rgb.copy(raw, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  const chunks = [];
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const t = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.concat([t, data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(crcBuf) >>> 0);
    chunks.push(len, t, data, crc);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  chunk('IHDR', ihdr); chunk('IDAT', idat); chunk('IEND', Buffer.alloc(0));
  return import('node:fs').then((fs) => fs.writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ...chunks])));
}
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = (crc ^ buf[i]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = c ^ (crc >>> 8);
  }
  return crc ^ 0xffffffff;
}

const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
const n0 = new THREE.Vector3(), n1 = new THREE.Vector3(), n2 = new THREE.Vector3();
const tv0 = new THREE.Vector3(), tv1 = new THREE.Vector3(), tv2 = new THREE.Vector3();
const c0 = new THREE.Color(), c1 = new THREE.Color(), c2 = new THREE.Color();
const tmpM = new THREE.Matrix4(), tmpV = new THREE.Vector3();

function skinMatrix(mesh, i0, i1, i2, i3, w0, w1, w2, w3, out) {
  const sk = mesh.skeleton;
  out.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const acc = new THREE.Matrix4();
  const addBone = (idx, w) => {
    if (w === 0 || idx < 0 || idx >= sk.bones.length) return;
    acc.multiplyMatrices(sk.bones[idx].matrixWorld, sk.boneInverses[idx]);
    for (let r = 0; r < 16; r++) out.elements[r] += acc.elements[r] * w;
  };
  addBone(i0, w0); addBone(i1, w1); addBone(i2, w2); addBone(i3, w3);
}

export function renderScene(root, camera, opts = {}) {
  const W = opts.width ?? 960, H = opts.height ?? 540;
  const rgb = Buffer.alloc(W * H * 3);
  const zbuf = new Float32Array(W * H).fill(Infinity);
  // sky gradient
  const skyTop = opts.skyTop ?? [0.42, 0.58, 0.72], skyBot = opts.skyBot ?? [0.62, 0.70, 0.62];
  for (let y = 0; y < H; y++) {
    const t = y / H;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      rgb[o] = 255 * (skyBot[0] + (skyTop[0] - skyBot[0]) * t);
      rgb[o + 1] = 255 * (skyBot[1] + (skyTop[1] - skyBot[1]) * t);
      rgb[o + 2] = 255 * (skyBot[2] + (skyTop[2] - skyBot[2]) * t);
    }
  }
  camera.updateMatrixWorld(true);
  root.updateMatrixWorld(true);
  const projScreen = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const viewM = camera.matrixWorldInverse;
  const light = (opts.lightDir ?? new THREE.Vector3(0.5, 0.8, 0.6)).clone().normalize();
  const meshes = [];
  root.traverse((o) => {
    if ((o.isMesh || o.isSkinnedMesh) && o.geometry?.attributes?.position && o.visible) {
      let vis = o.visible; let p = o.parent;
      while (vis && p) { vis = p.visible; p = p.parent; }
      if (vis) meshes.push(o);
    }
  });
  const world = new THREE.Vector3();
  const project = (v) => {
    tmpV.copy(v).applyMatrix4(projScreen);
    return { x: (tmpV.x * 0.5 + 0.5) * W, y: (-tmpV.y * 0.5 + 0.5) * H, z: tmpV.z };
  };
  for (const mesh of meshes) {
    const geo = mesh.geometry;
    const pos = geo.attributes.position, nor = geo.attributes.normal, col = geo.attributes.color;
    const idx = geo.index;
    const count = idx ? idx.count : pos.count;
    const skinned = !!mesh.isSkinnedMesh;
    const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const matColor = mat?.color ?? new THREE.Color(1, 1, 1);
    const mcol = [matColor.r, matColor.g, matColor.b];
    const emissive = mat?.emissive ? [mat.emissive.r, mat.emissive.g, mat.emissive.b] : [0, 0, 0];
    const skinM = new THREE.Matrix4(), bm = new THREE.Matrix4();
    for (let t = 0; t < count; t += 3) {
      const ia = idx ? idx.getX(t) : t, ib = idx ? idx.getX(t + 1) : t + 1, ic = idx ? idx.getX(t + 2) : t + 2;
      const fetch = (i, out, attr) => {
        out.set(attr.getX(i), attr.getY(i), attr.getZ(i));
        if (skinned && si && sw) {
          skinMatrix(mesh, si.getX(i), si.getY(i), si.getZ(i), si.getW(i), sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i), skinM);
          bm.multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse);
          out.applyMatrix4(mesh.bindMatrix).applyMatrix4(skinM).applyMatrix4(bm);
        } else out.applyMatrix4(mesh.matrixWorld);
      };
      fetch(ia, v0, pos); fetch(ib, v1, pos); fetch(ic, v2, pos);
      if (nor) { n0.set(nor.getX(ia), nor.getY(ia), nor.getZ(ia)); n1.set(nor.getX(ib), nor.getY(ib), nor.getZ(ib)); n2.set(nor.getX(ic), nor.getY(ic), nor.getZ(ic)); }
      else {
        n0.copy(v1).sub(v0).cross(v2.clone().sub(v0)).normalize(); n1.copy(n0); n2.copy(n0);
      }
      n0.transformDirection(mesh.matrixWorld); n1.transformDirection(mesh.matrixWorld); n2.transformDirection(mesh.matrixWorld);
      if (col) { c0.setRGB(col.getX(ia), col.getY(ia), col.getZ(ia)); c1.setRGB(col.getX(ib), col.getY(ib), col.getZ(ib)); c2.setRGB(col.getX(ic), col.getY(ic), col.getZ(ic)); }
      else { c0.setRGB(1, 1, 1); c1.copy(c0); c2.copy(c0); }
      const shade = (n) => Math.max(0, n.dot(light)) * 0.78 + 0.32;
      // transform to view space, clip against the near plane, then rasterize the fan
      const vv0 = v0.clone().applyMatrix4(viewM), vv1 = v1.clone().applyMatrix4(viewM), vv2 = v2.clone().applyMatrix4(viewM);
      let poly = [
        { p: vv0, n: n0, c: c0, s: shade(n0) },
        { p: vv1, n: n1, c: c1, s: shade(n1) },
        { p: vv2, n: n2, c: c2, s: shade(n2) },
      ];
      const NEAR = -0.05;
      const clipped = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const da = a.p.z - NEAR, db = b.p.z - NEAR;
        if (da <= 0) clipped.push(a);
        if ((da > 0) !== (db > 0)) {
          const t = da / (da - db);
          clipped.push({ p: a.p.clone().lerp(b.p, t), n: a.n.clone().lerp(b.n, t), c: a.c.clone().lerp(b.c, t), s: a.s + (b.s - a.s) * t });
        }
      }
      if (clipped.length < 3) continue;
      const projectView = (pv) => { tmpV.copy(pv).applyMatrix4(camera.projectionMatrix); return { x: (tmpV.x * 0.5 + 0.5) * W, y: (-tmpV.y * 0.5 + 0.5) * H, z: tmpV.z }; };
      for (let k = 1; k < clipped.length - 1; k++) {
        const A = clipped[0], B = clipped[k], C = clipped[k + 1];
        const pa = projectView(A.p), pb = projectView(B.p), pc = projectView(C.p);
        const cA = A.c, cB = B.c, cC = C.c, s0 = A.s, s1 = B.s, s2 = C.s;
        const minX = Math.max(0, Math.floor(Math.min(pa.x, pb.x, pc.x))), maxX = Math.min(W - 1, Math.ceil(Math.max(pa.x, pb.x, pc.x)));
        const minY = Math.max(0, Math.floor(Math.min(pa.y, pb.y, pc.y))), maxY = Math.min(H - 1, Math.ceil(Math.max(pa.y, pb.y, pc.y)));
        const area = (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x);
        if (Math.abs(area) < 1e-9) continue;
        for (let y = minY; y <= maxY; y++) {
          for (let x = minX; x <= maxX; x++) {
            const px = x + 0.5, py = y + 0.5;
            const w0 = ((pb.x - px) * (pc.y - py) - (pb.y - py) * (pc.x - px)) / area;
            const w1 = ((pc.x - px) * (pa.y - py) - (pc.y - py) * (pa.x - px)) / area;
            const w2 = 1 - w0 - w1;
            if (w0 < -0.001 || w1 < -0.001 || w2 < -0.001) continue;
            const z = w0 * pa.z + w1 * pb.z + w2 * pc.z;
            const o = y * W + x;
            if (z >= zbuf[o]) continue;
            zbuf[o] = z;
            const r = (w0 * cA.r * s0 + w1 * cB.r * s1 + w2 * cC.r * s2) * mcol[0] + emissive[0];
            const g = (w0 * cA.g * s0 + w1 * cB.g * s1 + w2 * cC.g * s2) * mcol[1] + emissive[1];
            const b = (w0 * cA.b * s0 + w1 * cB.b * s1 + w2 * cC.b * s2) * mcol[2] + emissive[2];
            rgb[o * 3] = Math.min(255, Math.sqrt(r) * 255);
            rgb[o * 3 + 1] = Math.min(255, Math.sqrt(g) * 255);
            rgb[o * 3 + 2] = Math.min(255, Math.sqrt(b) * 255);
          }
        }
      }
    }
  }
  return { rgb, width: W, height: H };
}

export async function saveRender(path, root, camera, opts) {
  const { rgb, width, height } = renderScene(root, camera, opts);
  await writePNG(path, width, height, rgb);
  return path;
}
