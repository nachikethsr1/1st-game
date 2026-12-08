import * as THREE from 'three';
import type { QualitySettings } from './config';

export function detectQuality(): QualitySettings {
  const ua = navigator.userAgent;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1100);
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4;
  const params = new URLSearchParams(location.search);
  const forced = params.get('quality');
  let tier: QualitySettings['tier'] = mobile || cores <= 4 || mem <= 4 ? 'medium' : 'high';
  if (mobile && (cores <= 4 || mem <= 3)) tier = 'low';
  if (forced === 'low' || forced === 'medium' || forced === 'high') tier = forced;
  switch (tier) {
    case 'low':
      return { tier, maxPixelRatio: 1, shadowMapSize: 1024, shadows: true, bloom: false, postFX: false, vegetation: 0.45, particles: 0.5, textureSize: 512, terrainSegments: 96 };
    case 'medium':
      return { tier, maxPixelRatio: 1.5, shadowMapSize: 2048, shadows: true, bloom: true, postFX: true, vegetation: 0.75, particles: 0.8, textureSize: 512, terrainSegments: 128 };
    default:
      return { tier, maxPixelRatio: 2, shadowMapSize: 2048, shadows: true, bloom: true, postFX: true, vegetation: 1, particles: 1, textureSize: 1024, terrainSegments: 160 };
  }
}

/** Adaptive resolution: lowers pixel ratio when frame time is consistently high. */
export class PerformanceManager {
  private ratio: number;
  private acc = 0;
  private frames = 0;
  fps = 60;
  private cooldown = 3;
  constructor(private renderer: THREE.WebGLRenderer, private q: QualitySettings, private onResize: () => void) {
    this.ratio = Math.min(window.devicePixelRatio || 1, q.maxPixelRatio);
    renderer.setPixelRatio(this.ratio);
  }
  get pixelRatio() { return this.ratio; }
  update(dt: number) {
    this.acc += dt; this.frames++;
    this.cooldown -= dt;
    if (this.acc >= 1) {
      this.fps = this.frames / this.acc;
      this.acc = 0; this.frames = 0;
      if (this.cooldown <= 0) {
        const min = this.q.tier === 'low' ? 0.6 : 0.75;
        if (this.fps < 28 && this.ratio > min) { this.setRatio(Math.max(min, this.ratio - 0.2)); this.cooldown = 2; }
        else if (this.fps > 58 && this.ratio < Math.min(window.devicePixelRatio || 1, this.q.maxPixelRatio)) { this.setRatio(Math.min(this.q.maxPixelRatio, this.ratio + 0.1)); this.cooldown = 6; }
      }
    }
  }
  private setRatio(r: number) { this.ratio = r; this.renderer.setPixelRatio(r); this.onResize(); }
}
