import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Frame-rate independent exponential smoothing. */
export const damp = (a: number, b: number, lambda: number, dt: number) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const angleDiff = (a: number, b: number) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
export const dampAngle = (a: number, b: number, lambda: number, dt: number) => a + angleDiff(a, b) * (1 - Math.exp(-lambda * dt));

export type Expression =
  | 'relaxed' | 'curious' | 'confused' | 'surprised' | 'shocked' | 'disappointed'
  | 'excited' | 'happy' | 'worried' | 'amazed' | 'determined';

export type WorldId = 'house' | 'forest' | 'desert' | 'studio' | 'dimension' | 'montage' | 'aircraft';
export type GameMode = 'menu' | 'cinematic' | 'gameplay' | 'ended';
export type MusicMood = 'none' | 'calm' | 'tension' | 'mystery' | 'build' | 'reveal' | 'stranger' | 'adventure' | 'silence' | 'montage' | 'travel' | 'wonder';
export type AmbienceKind = 'none' | 'street' | 'house' | 'forest' | 'dimension' | 'conference' | 'aircraft' | 'desert';
export type VoiceKind = 'hero' | 'stranger' | 'anchor';

export interface QualitySettings {
  tier: 'low' | 'medium' | 'high';
  maxPixelRatio: number;
  shadowMapSize: number;
  shadows: boolean;
  bloom: boolean;
  postFX: boolean;
  vegetation: number; // density multiplier
  particles: number; // multiplier
  textureSize: number;
  terrainSegments: number;
}

export interface GameWorld {
  id: WorldId;
  scene: THREE.Scene;
  update(dt: number, t: number): void;
  getHeight(x: number, z: number): number;
  dispose(): void;
}

export const GAME = {
  title: 'THE LOST DIMENSION',
  subtitle: 'YOUR JOURNEY BEGINS.',
  heroEyeHeight: 1.68,
  walkSpeed: 2.1,
  runSpeed: 5.4,
  playerRadius: 0.35,
  skipLockSeconds: 4,
};

export function disposeObject(root: THREE.Object3D) {
  const mats = new Set<THREE.Material>();
  const geos = new Set<THREE.BufferGeometry>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) geos.add(m.geometry);
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((x) => mats.add(x));
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => {
    for (const k of Object.keys(m)) {
      const v = (m as unknown as Record<string, unknown>)[k];
      if (v instanceof THREE.Texture) v.dispose();
    }
    m.dispose();
  });
}
