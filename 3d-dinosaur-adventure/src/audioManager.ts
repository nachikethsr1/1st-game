import type { AmbienceKind, MusicMood, VoiceKind } from './config';

export type SfxName =
  | 'footstep_wood' | 'footstep_grass' | 'footstep_stone' | 'impact' | 'wood_break' | 'debris' | 'mech_open' | 'mech_click'
  | 'hum' | 'beep' | 'beep_ok' | 'scan' | 'activate' | 'whoosh' | 'ui_click' | 'ui_hover' | 'tv_static' | 'news_sting'
  | 'sofa' | 'cloth' | 'dino_chirp' | 'dino_purr' | 'dino_hiss' | 'dino_roar' | 'dino_step' | 'dino_sniff' | 'wind_charge'
  | 'summon' | 'card_slide' | 'pickup' | 'thud' | 'door' | 'gasp' | 'success' | 'glow_rise' | 'swell' | 'water_splash' | 'dino_call'
  | 'engine_start' | 'engine_fade' | 'gavel' | 'jet_land' | 'paper';

interface MoodDef {
  bpm: number; chords: number[][]; pad: number; cutoff: number; arp?: number[]; arpGain?: number; arpOct?: number;
  bass?: boolean; drums?: 0 | 1 | 2 | 3; lead?: boolean; padWave?: OscillatorType; shimmer?: boolean;
}
const MOODS: Record<string, MoodDef> = {
  calm: { bpm: 74, chords: [[48, 55, 59, 64], [45, 52, 60, 64], [41, 48, 57, 64], [43, 50, 59, 62]], pad: 0.5, cutoff: 1500, arp: [0, 2, 1, 3, 2, 1, 3, 2], arpGain: 0.22, bass: true },
  tension: { bpm: 88, chords: [[38, 45, 50, 51], [38, 44, 50, 51], [36, 43, 48, 49], [37, 44, 49, 50]], pad: 0.6, cutoff: 700, drums: 3, padWave: 'sawtooth' },
  mystery: { bpm: 68, chords: [[50, 57, 62, 66], [47, 54, 62, 66], [48, 55, 62, 67], [45, 54, 60, 64]], pad: 0.4, cutoff: 1100, arp: [0, 3, 1, 3, 2, 3, 1, 2], arpGain: 0.2, arpOct: 12, shimmer: true },
  build: { bpm: 96, chords: [[45, 52, 57, 60], [41, 48, 57, 60], [48, 55, 60, 64], [43, 50, 59, 62]], pad: 0.65, cutoff: 2200, arp: [0, 1, 2, 3, 2, 1, 2, 3], arpGain: 0.25, drums: 1, bass: true, padWave: 'sawtooth' },
  reveal: { bpm: 80, chords: [[50, 57, 62, 66], [45, 57, 61, 64], [47, 54, 62, 66], [43, 55, 59, 62]], pad: 0.8, cutoff: 3200, arp: [0, 2, 3, 2, 1, 2, 3, 2], arpGain: 0.2, arpOct: 12, drums: 2, bass: true, lead: true, padWave: 'sawtooth' },
  stranger: { bpm: 62, chords: [[45, 52, 57, 63], [43, 50, 57, 62], [41, 48, 55, 60], [40, 47, 54, 59]], pad: 0.45, cutoff: 900, arp: [0, 2, 1, 2], arpGain: 0.16, padWave: 'triangle' },
  adventure: { bpm: 108, chords: [[43, 50, 55, 59], [38, 50, 57, 62], [40, 52, 59, 64], [36, 48, 55, 60]], pad: 0.55, cutoff: 2600, arp: [0, 2, 3, 2, 1, 2, 3, 2], arpGain: 0.2, arpOct: 12, drums: 2, bass: true, lead: true, padWave: 'sawtooth' },
  montage: { bpm: 92, chords: [[41, 48, 53, 57], [43, 50, 55, 59], [45, 52, 57, 60], [48, 55, 60, 64]], pad: 0.7, cutoff: 2400, arp: [0, 1, 2, 3, 2, 1, 2, 3], arpGain: 0.24, drums: 3, bass: true, lead: true, padWave: 'sawtooth' },
  travel: { bpm: 84, chords: [[43, 50, 57, 62], [40, 48, 55, 60], [45, 52, 59, 64], [41, 48, 55, 62]], pad: 0.5, cutoff: 2000, arp: [0, 2, 3, 2, 1, 3, 2, 1], arpGain: 0.18, arpOct: 12, shimmer: true, bass: true },
  wonder: { bpm: 72, chords: [[50, 57, 64, 69], [45, 57, 62, 66], [47, 54, 61, 66], [43, 55, 62, 67]], pad: 0.75, cutoff: 3400, arp: [0, 3, 2, 3, 1, 3, 2, 3], arpGain: 0.18, arpOct: 12, shimmer: true, lead: true },
};
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

interface Layer { out: GainNode; stop: () => void }

export class AudioManager {
  ctx: AudioContext | null = null;
  master!: GainNode;
  bus!: Record<'music' | 'dialogue' | 'ambience' | 'sfx' | 'ui' | 'dino', GainNode>;
  private noiseBuf!: AudioBuffer;
  private music: Layer | null = null;
  private amb: Layer | null = null;
  private currentMood: MusicMood = 'none';
  private currentAmb: AmbienceKind = 'none';
  private timers = new Set<number>();
  private retiring = new Set<Layer>();
  private voices: SpeechSynthesisVoice[] = [];
  private speechToken = 0;
  muted = false;
  private lastStepAt = 0;

  init() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.9;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
    this.master.connect(comp); comp.connect(c.destination);
    const mk = (v: number) => { const g = c.createGain(); g.gain.value = v; g.connect(this.master); return g; };
    this.bus = { music: mk(0.42), dialogue: mk(1), ambience: mk(0.5), sfx: mk(0.8), ui: mk(0.5), dino: mk(0.85) };
    const len = c.sampleRate * 2;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = w * 0.5 + b * 3; }
    if ('speechSynthesis' in window) {
      const load = () => (this.voices = speechSynthesis.getVoices());
      load();
      speechSynthesis.addEventListener?.('voiceschanged', load);
    }
  }

  setMuted(m: boolean) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.9; }
  duck(on: boolean) { if (this.bus) this.bus.music.gain.setTargetAtTime(on ? 0.2 : 0.42, this.ctx!.currentTime, 0.2); }
  suspend() { void this.ctx?.suspend(); if ('speechSynthesis' in window) speechSynthesis.pause(); }
  resume() { void this.ctx?.resume(); if ('speechSynthesis' in window) speechSynthesis.resume(); }

  private later(fn: () => void, ms: number) {
    const id = window.setTimeout(() => { this.timers.delete(id); fn(); }, ms);
    this.timers.add(id);
  }

  // ---------- primitives ----------
  private tone(freq: number, dur: number, type: OscillatorType, vol: number, dest: AudioNode, slideTo?: number, delay = 0, attack = 0.005) {
    const c = this.ctx!; const t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  private noise(dur: number, ftype: BiquadFilterType, f0: number, vol: number, dest: AudioNode, f1?: number, delay = 0, q = 1, attack = 0.005) {
    const c = this.ctx!; const t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = ftype; f.Q.value = q; f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  // ---------- SFX ----------
  sfx(name: SfxName, vol = 1) {
    if (!this.ctx) return;
    const S = this.bus.sfx, D = this.bus.dino, U = this.bus.ui;
    const v = vol;
    switch (name) {
      case 'footstep_wood': this.noise(0.09, 'lowpass', 500, 0.35 * v, S); this.tone(110, 0.08, 'sine', 0.3 * v, S, 70); break;
      case 'footstep_grass': this.noise(0.14, 'bandpass', 1400 + Math.random() * 500, 0.22 * v, S, 800, 0, 0.8); this.tone(80, 0.07, 'sine', 0.12 * v, S, 55); break;
      case 'footstep_stone': this.noise(0.07, 'highpass', 1500, 0.18 * v, S); this.tone(140, 0.06, 'sine', 0.2 * v, S, 90); break;
      case 'impact': this.tone(70, 1.4, 'sine', 1.0 * v, S, 28); this.noise(1.2, 'lowpass', 900, 0.9 * v, S, 120); this.tone(160, 0.3, 'square', 0.25 * v, S, 60); break;
      case 'wood_break': for (let i = 0; i < 7; i++) this.noise(0.08 + Math.random() * 0.1, 'bandpass', 700 + Math.random() * 2200, 0.5 * v, S, undefined, i * 0.07, 3); break;
      case 'debris': for (let i = 0; i < 9; i++) { this.noise(0.1, 'highpass', 1800 + Math.random() * 2000, 0.16 * v, S, undefined, Math.random() * 1.2); this.tone(200 + Math.random() * 300, 0.05, 'triangle', 0.08 * v, S, undefined, Math.random() * 1.2); } break;
      case 'mech_open': for (let i = 0; i < 4; i++) { this.noise(0.25, 'bandpass', 600 + i * 300, 0.25 * v, S, 3000, i * 0.4, 4); this.tone(300 + i * 80, 0.18, 'square', 0.07 * v, S, 120, i * 0.4); } this.tone(90, 1.8, 'sawtooth', 0.12 * v, S, 220); break;
      case 'mech_click': this.noise(0.04, 'highpass', 3000, 0.4 * v, S); this.tone(1200, 0.03, 'square', 0.1 * v, S, 700); break;
      case 'hum': this.tone(110, 3, 'sine', 0.08 * v, S, 118, 0, 0.8); this.tone(220.5, 3, 'sine', 0.04 * v, S, 224, 0, 0.8); break;
      case 'beep': this.tone(1320, 0.12, 'sine', 0.25 * v, U); break;
      case 'beep_ok': this.tone(880, 0.1, 'sine', 0.22 * v, U); this.tone(1320, 0.18, 'sine', 0.22 * v, U, undefined, 0.1); this.tone(1760, 0.25, 'sine', 0.18 * v, U, undefined, 0.2); break;
      case 'scan': this.tone(500, 1.4, 'sine', 0.12 * v, U, 1800); this.tone(1000, 1.4, 'triangle', 0.05 * v, U, 3600); break;
      case 'activate': this.tone(300, 0.6, 'sawtooth', 0.12 * v, S, 1200); this.tone(900, 0.4, 'sine', 0.2 * v, S, 1800, 0.15); this.noise(0.5, 'highpass', 4000, 0.1 * v, S, undefined, 0.1); break;
      case 'whoosh': this.noise(0.7, 'bandpass', 300, 0.35 * v, S, 2400, 0, 1.5, 0.25); break;
      case 'ui_click': this.tone(660, 0.07, 'triangle', 0.25 * v, U); this.tone(990, 0.07, 'triangle', 0.15 * v, U, undefined, 0.05); break;
      case 'ui_hover': this.tone(520, 0.04, 'sine', 0.08 * v, U); break;
      case 'tv_static': this.noise(0.6, 'highpass', 800, 0.25 * v, S, 3000, 0, 0.5); break;
      case 'news_sting': [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.5, 'sawtooth', 0.12 * v, S, undefined, i * 0.14)); this.tone(98, 1, 'sine', 0.3 * v, S); break;
      case 'sofa': this.noise(0.5, 'lowpass', 400, 0.3 * v, S, 150, 0, 0.5, 0.1); break;
      case 'cloth': this.noise(0.3, 'bandpass', 2200, 0.12 * v, S, 900, 0, 0.6, 0.08); break;
      case 'dino_chirp': { const f = 900 + Math.random() * 300; this.tone(f, 0.12, 'triangle', 0.3 * v, D, f * 1.9); this.tone(f * 1.3, 0.1, 'triangle', 0.25 * v, D, f * 2.4, 0.14); this.tone(f * 1.1, 0.14, 'triangle', 0.2 * v, D, f * 1.5, 0.27); break; }
      case 'dino_purr': this.tone(62, 1.1, 'sawtooth', 0.25 * v, D, 72, 0, 0.2); this.tone(124, 1.1, 'triangle', 0.1 * v, D, 140, 0, 0.2); this.noise(1, 'lowpass', 250, 0.15 * v, D); break;
      case 'dino_hiss': this.noise(0.7, 'bandpass', 4200, 0.35 * v, D, 3000, 0, 1.2, 0.08); break;
      case 'dino_roar': this.tone(150, 1.7, 'sawtooth', 0.38 * v, D, 60, 0, 0.12); this.tone(300, 1.5, 'square', 0.1 * v, D, 120, 0, 0.12); this.noise(1.7, 'bandpass', 900, 0.55 * v, D, 250, 0, 1.4, 0.1); break;
      case 'dino_call': this.tone(90, 2.2, 'sawtooth', 0.22 * v, D, 140, 0, 0.5); this.tone(180, 2.2, 'triangle', 0.1 * v, D, 250, 0, 0.5); break;
      case 'engine_start': this.tone(38, 2.6, 'sawtooth', 0.22 * v, S, 62, 0, 0.9); this.noise(1.8, 'lowpass', 180, 0.14 * v, S, 80, 0, 0.6, 1.2); break;
      case 'engine_fade': this.tone(62, 3.2, 'sawtooth', 0.18 * v, S, 30, 0, 1.2); this.noise(2.2, 'lowpass', 150, 0.1 * v, S, 60, 0, 0.5, 1.4); break;
      case 'gavel': this.tone(180, 0.32, 'sine', 0.5 * v, S, 90); this.noise(0.12, 'bandpass', 1400, 0.3 * v, S); break;
      case 'jet_land': this.noise(1.4, 'lowpass', 320, 0.5 * v, S, 120, 0, 0.7); this.tone(52, 1.8, 'sawtooth', 0.28 * v, S, 34); this.noise(0.7, 'highpass', 2600, 0.14 * v, S, undefined, 0.15); break;
      case 'paper': this.noise(0.14, 'bandpass', 2600, 0.16 * v, S, 1600, 0, 0.8); break;
      case 'dino_step': this.tone(70, 0.18, 'sine', 0.5 * v, D, 38); this.noise(0.1, 'lowpass', 300, 0.2 * v, D); break;
      case 'dino_sniff': for (let i = 0; i < 3; i++) this.noise(0.14, 'bandpass', 1800, 0.22 * v, D, 2800, i * 0.22, 2, 0.04); break;
      case 'wind_charge': this.noise(1.4, 'bandpass', 400, 0.6 * v, S, 3200, 0, 1.2, 0.3); this.tone(220, 1.2, 'sawtooth', 0.1 * v, S, 660); break;
      case 'summon': this.tone(80, 4, 'sawtooth', 0.2 * v, S, 440, 0, 2.5); this.noise(4, 'bandpass', 200, 0.4 * v, S, 5000, 0, 1, 2.5); this.tone(880, 3, 'sine', 0.12 * v, S, 1760, 0.5, 1); break;
      case 'card_slide': this.noise(0.22, 'bandpass', 2600, 0.2 * v, S, 1200, 0, 1, 0.03); this.tone(1000, 0.05, 'square', 0.06 * v, S, undefined, 0.2); break;
      case 'pickup': this.tone(700, 0.12, 'sine', 0.2 * v, U, 1100); this.noise(0.1, 'bandpass', 3000, 0.1 * v, S); break;
      case 'thud': this.tone(90, 0.3, 'sine', 0.6 * v, S, 40); this.noise(0.2, 'lowpass', 500, 0.3 * v, S); break;
      case 'door': this.tone(110, 0.35, 'sine', 0.5 * v, S, 60); this.noise(0.2, 'lowpass', 700, 0.4 * v, S); break;
      case 'gasp': this.noise(0.4, 'bandpass', 1500, 0.25 * v, S, 3000, 0, 0.8, 0.15); break;
      case 'success': [523, 659, 784, 1047].forEach((f, i) => { this.tone(f, 0.9, 'triangle', 0.18 * v, U, undefined, i * 0.12); this.tone(f * 2, 0.6, 'sine', 0.06 * v, U, undefined, i * 0.12); }); break;
      case 'glow_rise': this.tone(200, 2.5, 'sine', 0.15 * v, S, 900, 0, 1.2); this.tone(203, 2.5, 'sine', 0.12 * v, S, 906, 0, 1.2); break;
      case 'swell': this.tone(100, 3, 'sawtooth', 0.12 * v, S, 400, 0, 2); this.noise(3, 'lowpass', 300, 0.3 * v, S, 3000, 0, 0.7, 2); break;
      case 'water_splash': this.noise(0.5, 'bandpass', 1800, 0.3 * v, S, 800, 0, 0.6, 0.04); break;
    }
  }

  footstep(surface: 'wood' | 'grass' | 'stone', vol = 1) {
    const now = performance.now();
    if (now - this.lastStepAt < 120) return;
    this.lastStepAt = now;
    this.sfx(surface === 'wood' ? 'footstep_wood' : surface === 'grass' ? 'footstep_grass' : 'footstep_stone', vol);
  }

  // ---------- Music ----------
  setMusic(mood: MusicMood, fade = 2.5) {
    if (!this.ctx || mood === this.currentMood) return;
    this.currentMood = mood;
    const c = this.ctx;
    const old = this.music;
    if (old) { old.out.gain.cancelScheduledValues(c.currentTime); old.out.gain.setTargetAtTime(0, c.currentTime, fade / 3); this.retiring.add(old); this.later(() => { old.stop(); this.retiring.delete(old); }, fade * 1500); }
    this.music = null;
    const def = MOODS[mood];
    if (!def) return;
    this.music = this.startMusicLayer(def, fade);
  }

  private startMusicLayer(def: MoodDef, fade: number): Layer {
    const c = this.ctx!;
    const out = c.createGain(); out.gain.value = 0.0001; out.gain.setTargetAtTime(1, c.currentTime, fade / 3);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = def.cutoff;
    out.connect(this.bus.music);
    // simple feedback delay for space
    const delay = c.createDelay(1); delay.delayTime.value = 60 / def.bpm * 0.75;
    const fb = c.createGain(); fb.gain.value = 0.35; const wet = c.createGain(); wet.gain.value = 0.3;
    delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(out);
    lp.connect(out); lp.connect(delay);
    const eighth = 60 / def.bpm / 2;
    let next = c.currentTime + 0.1; let step = 0;
    const tick = () => {
      while (next < c.currentTime + 0.7) {
        const bar = Math.floor(step / 8) % def.chords.length; const chord = def.chords[bar]; const s = step % 8;
        if (s === 0) {
          const dur = eighth * 8;
          chord.forEach((m, i) => this.padNote(mtof(m + (i === 3 ? 0 : 0)), next, dur, def.pad * 0.16, lp, def.padWave ?? 'triangle'));
          if (def.shimmer) this.padNote(mtof(chord[3] + 24), next, dur, 0.015, lp, 'sine');
          if (def.bass) this.pluck(mtof(chord[0] - 12), next, eighth * 7, 0.34, lp, 'sine');
        }
        if (def.arp) { const idx = def.arp[s]; this.pluck(mtof(chord[idx % chord.length] + (def.arpOct ?? 12)), next, eighth * 2.2, def.arpGain ?? 0.2, lp, 'triangle'); }
        if (def.lead && (s === 0 || s === 4 || s === 6)) this.lead(mtof(chord[(bar + s) % chord.length] + 24), next, eighth * (s === 0 ? 4 : 2), 0.09, lp);
        if (def.drums === 1 && (s === 0 || s === 4 || s === 6)) this.kick(next, 0.5, out);
        if (def.drums === 2) { if (s === 0 || s === 4) this.kick(next, 0.55, out); if (s % 2 === 1) this.hat(next, out); }
        if (def.drums === 3 && (s === 0 || s === 1)) this.kick(next + (s ? 0.05 : 0), s ? 0.25 : 0.4, out);
        next += eighth; step++;
      }
    };
    tick();
    const id = window.setInterval(tick, 150);
    return { out, stop: () => { clearInterval(id); try { out.disconnect(); delay.disconnect(); } catch { /* */ } } };
  }
  private padNote(f: number, t: number, dur: number, vol: number, dest: AudioNode, type: OscillatorType) {
    const c = this.ctx!;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(1.2, dur * 0.35)); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
    g.connect(dest);
    for (const det of [-7, 7]) { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(g); o.start(t); o.stop(t + dur + 0.7); }
  }
  private pluck(f: number, t: number, dur: number, vol: number, dest: AudioNode, type: OscillatorType) {
    const c = this.ctx!; const o = c.createOscillator(); o.type = type; o.frequency.value = f;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * 0.3, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  private lead(f: number, t: number, dur: number, vol: number, dest: AudioNode) {
    const c = this.ctx!; const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const lfo = c.createOscillator(); lfo.frequency.value = 5; const lg = c.createGain(); lg.gain.value = f * 0.01; lfo.connect(lg); lg.connect(o.frequency);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.15); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  }
  private kick(t: number, vol: number, dest: AudioNode) {
    const c = this.ctx!; const o = c.createOscillator(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.5);
  }
  private hat(t: number, dest: AudioNode) {
    const c = this.ctx!; const s = c.createBufferSource(); s.buffer = this.noiseBuf; const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
    const g = c.createGain(); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t); s.stop(t + 0.06);
  }

  // ---------- Ambience ----------
  setAmbience(kind: AmbienceKind, fade = 2) {
    if (!this.ctx || kind === this.currentAmb) return;
    this.currentAmb = kind;
    const c = this.ctx;
    const old = this.amb;
    if (old) { old.out.gain.setTargetAtTime(0, c.currentTime, fade / 3); this.retiring.add(old); this.later(() => { old.stop(); this.retiring.delete(old); }, fade * 1500); }
    this.amb = null;
    if (kind === 'none') return;
    this.amb = this.startAmbience(kind, fade);
  }
  private loopNoise(type: BiquadFilterType, freq: number, gain: number, dest: AudioNode, q = 0.7, lfoRate = 0, lfoDepth = 0) {
    const c = this.ctx!; const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.loopStart = Math.random();
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = gain;
    s.connect(f); f.connect(g); g.connect(dest); s.start();
    let lfo: OscillatorNode | null = null;
    if (lfoRate > 0) { lfo = c.createOscillator(); lfo.frequency.value = lfoRate; const lg = c.createGain(); lg.gain.value = gain * lfoDepth; lfo.connect(lg); lg.connect(g.gain); lfo.start(); }
    return () => { try { s.stop(); lfo?.stop(); } catch { /* */ } };
  }
  private startAmbience(kind: AmbienceKind, fade: number): Layer {
    const c = this.ctx!;
    const out = c.createGain(); out.gain.value = 0.0001; out.gain.setTargetAtTime(1, c.currentTime, fade / 3); out.connect(this.bus.ambience);
    const stops: Array<() => void> = [];
    let alive = true;
    const bird = (lo: number, hi: number, vol: number) => {
      if (!alive) return;
      const f = lo + Math.random() * (hi - lo); const n = 1 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) this.tone(f * (1 + Math.random() * 0.2), 0.09, 'sine', vol * (0.5 + Math.random() * 0.5), out, f * (1.3 + Math.random() * 0.6), i * 0.13);
    };
    const schedule = (fn: () => void, min: number, max: number) => {
      const loop = () => { if (!alive) return; fn(); this.later(loop, (min + Math.random() * (max - min)) * 1000); };
      this.later(loop, Math.random() * 1500);
    };
    if (kind === 'street') {
      stops.push(this.loopNoise('bandpass', 500, 0.05, out, 0.5, 0.15, 0.7));
      stops.push(this.loopNoise('lowpass', 140, 0.09, out, 0.5, 0.07, 0.6));
      schedule(() => bird(2800, 4500, 0.05), 0.7, 2.4);
      schedule(() => this.noise(3.5, 'lowpass', 220, 0.07, out, 90, 0, 0.5, 1.6), 9, 16);
    } else if (kind === 'house') {
      stops.push(this.loopNoise('lowpass', 180, 0.05, out, 0.5));
      stops.push(this.loopNoise('bandpass', 450, 0.012, out, 0.5, 0.2, 0.6));
      const hum = c.createOscillator(); hum.frequency.value = 58; const hg = c.createGain(); hg.gain.value = 0.006; hum.connect(hg); hg.connect(out); hum.start(); stops.push(() => hum.stop());
      schedule(() => bird(3000, 4200, 0.012), 3, 7);
    } else if (kind === 'forest') {
      stops.push(this.loopNoise('bandpass', 650, 0.09, out, 0.4, 0.12, 0.8));
      stops.push(this.loopNoise('highpass', 3500, 0.01, out, 0.5, 0.3, 0.5));
      schedule(() => bird(2200, 4200, 0.06), 0.8, 2.8);
      schedule(() => bird(1200, 1800, 0.05), 4, 9);
    } else if (kind === 'conference') {
      stops.push(this.loopNoise('lowpass', 320, 0.035, out, 0.5));
      stops.push(this.loopNoise('bandpass', 1200, 0.008, out, 0.5, 0.18, 0.5));
      const hum = c.createOscillator(); hum.frequency.value = 120; const hg = c.createGain(); hg.gain.value = 0.004; hum.connect(hg); hg.connect(out); hum.start(); stops.push(() => hum.stop());
      schedule(() => this.noise(0.35, 'bandpass', 900, 0.012, out, 600), 4, 11);
    } else if (kind === 'aircraft') {
      stops.push(this.loopNoise('lowpass', 110, 0.16, out, 0.5, 0.09, 0.35));
      stops.push(this.loopNoise('bandpass', 640, 0.05, out, 0.5, 0.12, 0.3));
      stops.push(this.loopNoise('highpass', 3200, 0.012, out, 0.5, 0.22, 0.4));
    } else if (kind === 'desert') {
      stops.push(this.loopNoise('bandpass', 420, 0.1, out, 0.4, 0.11, 0.85));
      stops.push(this.loopNoise('lowpass', 150, 0.08, out, 0.5, 0.06, 0.7));
      schedule(() => this.noise(1.6, 'bandpass', 700, 0.035, out, 400, 0, 0.5, 1.4), 6, 14);
    } else {
      stops.push(this.loopNoise('bandpass', 700, 0.08, out, 0.4, 0.1, 0.7));
      stops.push(this.loopNoise('bandpass', 1400, 0.045, out, 0.5)); // water
      schedule(() => bird(1600, 3400, 0.05), 1, 3);
      schedule(() => this.sfx('dino_call', 0.35), 11, 20);
    }
    return { out, stop: () => { alive = false; stops.forEach((s) => s()); try { out.disconnect(); } catch { /* */ } } };
  }

  // ---------- Speech ----------
  private pickVoice(kind: VoiceKind): SpeechSynthesisVoice | undefined {
    const en = this.voices.filter((v) => /^en/i.test(v.lang));
    const pool = en.length ? en : this.voices;
    const male = pool.filter((v) => /david|mark|guy|daniel|alex|fred|james|george|male(?!.*female)|google uk english male|ryan/i.test(v.name));
    const female = pool.filter((v) => /zira|samantha|female|susan|karen|hazel|victoria|aria|jenny/i.test(v.name));
    if (kind === 'anchor') return female[0] ?? pool[0];
    if (kind === 'stranger') return male[1] ?? male[0] ?? pool[1] ?? pool[0];
    return male[0] ?? pool[0];
  }
  /** Speak a line. Resolves when finished (or after a safety timeout). */
  speak(text: string, kind: VoiceKind, maxSeconds: number): Promise<void> {
    return new Promise((resolve) => {
      if (!('speechSynthesis' in window) || this.muted || !this.ctx) { resolve(); return; }
      const token = ++this.speechToken;
      let done = false;
      const finish = () => { if (done) return; done = true; this.duck(false); resolve(); };
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text.replace(/\.\.\./g, ', ').replace(/[A-Z]{3,}/g, (m) => m.charAt(0) + m.slice(1).toLowerCase()));
        const v = this.pickVoice(kind); if (v) u.voice = v;
        u.pitch = kind === 'hero' ? 1.0 : kind === 'stranger' ? 0.6 : 1.2;
        u.rate = kind === 'anchor' ? 1.05 : kind === 'stranger' ? 0.92 : 1.02;
        u.volume = 0.95;
        u.onend = finish; u.onerror = finish;
        this.duck(true);
        speechSynthesis.speak(u);
        this.later(() => { if (token === this.speechToken) finish(); }, maxSeconds * 1000);
      } catch { finish(); }
    });
  }
  cancelSpeech() {
    this.speechToken++;
    if ('speechSynthesis' in window) { try { speechSynthesis.cancel(); } catch { /* */ } }
    if (this.ctx) this.duck(false);
  }

  /** Stop all loops/timers (used when restarting). */
  stopAll() {
    this.cancelSpeech();
    this.timers.forEach((t) => clearTimeout(t)); this.timers.clear();
    this.retiring.forEach((l) => l.stop()); this.retiring.clear();
    this.music?.stop(); this.amb?.stop(); this.music = null; this.amb = null;
    this.currentMood = 'none'; this.currentAmb = 'none';
  }
}
