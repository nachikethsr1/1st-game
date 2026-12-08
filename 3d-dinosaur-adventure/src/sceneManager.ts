import * as THREE from 'three';
import type { GameWorld } from './config';
import type { ParticleManager } from './particleManager';
import type { EffectManager, PostFX } from './effectManager';

type Grade = { tint: [number, number, number]; sat: number; vig: number; bloom: number; exposure: number };
const GRADES: Record<string, Grade> = {
  house: { tint: [1.03, 1.0, 0.95], sat: 1.06, vig: 1.0, bloom: 0.25, exposure: 1.0 },
  forest: { tint: [0.97, 1.03, 0.96], sat: 1.04, vig: 1.05, bloom: 0.3, exposure: 1.0 },
  dimension: { tint: [1.02, 1.01, 0.96], sat: 1.08, vig: 0.9, bloom: 0.28, exposure: 1.05 },
};

/** Owns the active world: swaps scenes, re-attaches pooled effects and disposes unused worlds. */
export class SceneManager {
  current: GameWorld | null = null;
  constructor(private renderer: THREE.WebGLRenderer, private camera: THREE.PerspectiveCamera, private particles: ParticleManager, private fx: EffectManager, private post: PostFX) {}
  show(world: GameWorld) {
    this.particles.detach(); this.fx.detach(); this.particles.clearAll();
    this.current = world;
    this.particles.attach(world.scene); this.fx.attach(world.scene);
    this.post.setScene(world.scene, this.camera);
    const g = GRADES[world.id] ?? GRADES.house;
    this.post.setGrade({ tint: g.tint, sat: g.sat, vig: g.vig, bloom: g.bloom });
    this.renderer.toneMappingExposure = g.exposure;
  }
  /** Remove a world's actors then free its GPU resources. */
  release(world: GameWorld | null | undefined, keep: THREE.Object3D[] = []) {
    if (!world) return;
    keep.forEach((o) => o.removeFromParent());
    if (this.current === world) { this.particles.detach(); this.fx.detach(); this.current = null; }
    world.dispose();
  }
}
