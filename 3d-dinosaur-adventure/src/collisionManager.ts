import * as THREE from 'three';

interface Circle { x: number; z: number; r: number }
interface Box { minX: number; maxX: number; minZ: number; maxZ: number }

/** Simple 2D collision world (circles + AABBs) plus terrain height lookup. */
export class CollisionManager {
  private circles: Circle[] = [];
  private boxes: Box[] = [];
  private heightFn: (x: number, z: number) => number = () => 0;
  private boundRadius = Infinity;
  private boundCenter = new THREE.Vector2();

  clear() {
    this.circles.length = 0;
    this.boxes.length = 0;
    this.boundRadius = Infinity;
    this.heightFn = () => 0;
  }
  setHeightFn(fn: (x: number, z: number) => number) { this.heightFn = fn; }
  setBounds(cx: number, cz: number, radius: number) { this.boundCenter.set(cx, cz); this.boundRadius = radius; }
  addCircle(x: number, z: number, r: number) { this.circles.push({ x, z, r }); }
  addBox(minX: number, maxX: number, minZ: number, maxZ: number) { this.boxes.push({ minX, maxX, minZ, maxZ }); }
  ground(x: number, z: number) { return this.heightFn(x, z); }

  /** Push a position out of all colliders. */
  resolve(pos: THREE.Vector3, radius: number) {
    for (let pass = 0; pass < 2; pass++) {
      for (const c of this.circles) {
        const dx = pos.x - c.x, dz = pos.z - c.z;
        const min = c.r + radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < min * min) {
          const d = Math.sqrt(d2) || 0.0001;
          pos.x = c.x + (dx / d) * min;
          pos.z = c.z + (dz / d) * min;
        }
      }
      for (const b of this.boxes) {
        const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
        const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
        const dx = pos.x - cx, dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < radius * radius) {
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2);
            pos.x = cx + (dx / d) * radius;
            pos.z = cz + (dz / d) * radius;
          } else {
            const l = pos.x - b.minX, r = b.maxX - pos.x, t = pos.z - b.minZ, bt = b.maxZ - pos.z;
            const m = Math.min(l, r, t, bt);
            if (m === l) pos.x = b.minX - radius; else if (m === r) pos.x = b.maxX + radius;
            else if (m === t) pos.z = b.minZ - radius; else pos.z = b.maxZ + radius;
          }
        }
      }
    }
    if (this.boundRadius < Infinity) {
      const dx = pos.x - this.boundCenter.x, dz = pos.z - this.boundCenter.y;
      const d = Math.hypot(dx, dz);
      if (d > this.boundRadius) {
        pos.x = this.boundCenter.x + (dx / d) * this.boundRadius;
        pos.z = this.boundCenter.y + (dz / d) * this.boundRadius;
      }
    }
  }

  /** Camera collision: shorten a boom so the camera stays above terrain. */
  clampCameraAboveGround(p: THREE.Vector3, margin = 0.4) {
    const g = this.heightFn(p.x, p.z) + margin;
    if (p.y < g) p.y = g;
  }
}
