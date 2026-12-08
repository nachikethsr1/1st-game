import gsap from 'gsap';
import type { AudioManager } from './audioManager';
import type { UIManager } from './uiManager';
import type { Human } from './characterAnimator';
import type { Expression, VoiceKind } from './config';

export interface DialogueLine {
  who: string; text: string; voice: VoiceKind; actor?: Human | null; expr?: Expression; tone?: 'normal' | 'tv' | 'sys';
  after?: number; min?: number; silent?: boolean; exprAfter?: Expression;
}

/** Subtitle + voice + lip-sync sequencing. Timers are GSAP delayed calls so they can be killed on skip. */
export class DialogueSystem {
  private timers: gsap.core.Tween[] = [];
  private active: { actor: Human | null | undefined } | null = null;
  private token = 0;
  constructor(private audio: AudioManager, private ui: UIManager) {}

  static duration(text: string) { return Math.max(1.3, text.replace(/\.\.\./g, '…').length * 0.056 + 0.6); }

  private wait(sec: number) { return new Promise<void>((res) => { const t = gsap.delayedCall(sec, () => res()); this.timers.push(t); }); }

  async say(line: DialogueLine): Promise<void> {
    const my = ++this.token;
    const est = Math.max(line.min ?? 0, DialogueSystem.duration(line.text));
    const actor = line.actor;
    if (actor) { if (line.expr) actor.express(line.expr); actor.face.startSpeech(line.text, est * 0.9); actor.body.talking = true; actor.face.emphasis = line.text.includes('!') ? 1.2 : 1; }
    this.active = { actor };
    this.ui.subtitle(line.who, line.text, line.tone ?? 'normal');
    const speech = line.silent ? Promise.resolve() : this.audio.speak(line.text, line.voice, est * 1.9);
    const speechDone = speech.then(() => { if (my === this.token && actor) actor.face.stopSpeech(); });
    await Promise.all([this.wait(est * 0.85), Promise.race([speechDone, this.wait(est * 1.7)])]);
    if (my !== this.token) return;
    if (actor) { actor.face.stopSpeech(); actor.body.talking = false; if (line.exprAfter) actor.express(line.exprAfter); }
    this.ui.clearSubtitle();
    this.active = null;
    await this.wait(line.after ?? 0.35);
  }

  /** Stop everything immediately (used when skipping). */
  cancel() {
    this.token++;
    this.timers.forEach((t) => t.kill()); this.timers.length = 0;
    if (this.active?.actor) { this.active.actor.face.stopSpeech(); this.active.actor.body.talking = false; }
    this.active = null;
    this.audio.cancelSpeech(); this.ui.clearSubtitle();
  }
}
