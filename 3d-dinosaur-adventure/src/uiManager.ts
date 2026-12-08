import gsap from 'gsap';
import { CARDS, drawCard, drawMemory } from './cardSystem';
import type { CardData } from './cardSystem';

const $ = <T extends HTMLElement>(root: HTMLElement, sel: string) => root.querySelector(sel) as T;

/** All DOM UI: menus, subtitles, HUD, prompts, inventory, pause and cinematic overlays. */
export class UIManager {
  onStart: (() => void) | null = null;
  onSkip: (() => void) | null = null;
  onResume: (() => void) | null = null;
  onRestart: (() => void) | null = null;
  onMute: ((m: boolean) => void) | null = null;
  onInventoryToggle: (() => void) | null = null;
  onCompleteClose: (() => void) | null = null;
  private subTimer: gsap.core.Tween | null = null;
  private toastQ: gsap.core.Tween | null = null;
  constructor(private root: HTMLElement) {
    root.innerHTML = `
    <div class="fade" id="fade"></div>
    <div class="bars top"></div><div class="bars bottom"></div>
    <div class="sub" id="sub"><span class="who"></span><span class="txt"></span></div>
    <div class="caption" id="caption"></div>
    <div class="device" id="device"></div>
    <div class="memory" id="memory"></div>
    <button class="skip" id="skip">SKIP CINEMATIC &nbsp;▸▸</button>
    <div class="hud" id="hud">
      <div class="obj"><div class="obj-title"></div><div class="obj-text"></div><div class="obj-dist"></div></div>
      <div class="cards-ind" id="cardsInd"><span class="ico">▣</span><span class="n">0</span></div>
      <div class="activator" id="activator"><div class="lbl">ACTIVATOR</div><div class="state">READY</div><div class="bar"><i></i></div><div class="key">F</div></div>
      <div class="dino-info" id="dinoInfo"><b>VELOCIRAPTOR</b><span>BOND ▮▮▮▯▯ · WIND</span></div>
      <button class="icon-btn" id="invBtn" title="Cards (Tab)">▤</button>
      <button class="icon-btn" id="pauseBtn" title="Pause (Esc)">❚❚</button>
    </div>
    <div class="prompt" id="prompt"></div>
    <div class="toast" id="toast"></div>
    <div class="titlecard" id="titlecard"><h1></h1><p></p></div>
    <div class="panel" id="inventory"><div class="panel-box"><h2>CARD COLLECTION</h2><div class="cards" id="invCards"></div><p class="hint">Press TAB or tap ✕ to close</p><button class="btn small" id="invClose">✕ CLOSE</button></div></div>
    <div class="panel" id="pause"><div class="panel-box narrow"><h2>PAUSED</h2><button class="btn" id="resume">RESUME</button><button class="btn" id="mute">SOUND: ON</button><button class="btn" id="restart">RESTART GAME</button><p class="controls">WASD move · Shift run · Mouse look · E interact · F activator · Space jump · Tab cards · Esc pause</p></div></div>
    <div class="panel" id="complete"><div class="panel-box narrow"><h2>EXPEDITION COMPLETE</h2><p class="big">THE FIRST EXPEDITION</p><p id="completeText"></p><div class="cards" id="completeCards"></div><button class="btn" id="completeBtn">CONTINUE EXPLORING</button></div></div>
    <div class="title" id="title">
      <div class="title-inner"><div class="eyebrow">AN ORIGINAL CINEMATIC ADVENTURE</div><h1>THE LOST<br/>DIMENSION</h1><p class="tag">YOUR JOURNEY BEGINS.</p>
      <button class="btn big" id="startBtn">▶ &nbsp;BEGIN</button>
      <p class="small">Best experienced with sound on · Voice lines use your browser's speech engine · Subtitles always shown</p></div>
      <div class="loadbar" id="loadbar"><i></i><span id="loadtext">Preparing the world…</span></div>
    </div>`;
    $(root, '#startBtn').addEventListener('click', () => this.onStart?.());
    $(root, '#skip').addEventListener('click', () => this.onSkip?.());
    $(root, '#resume').addEventListener('click', () => this.onResume?.());
    $(root, '#restart').addEventListener('click', () => this.onRestart?.());
    $(root, '#pauseBtn').addEventListener('click', () => this.onEscapeButton?.());
    $(root, '#invBtn').addEventListener('click', () => this.onInventoryToggle?.());
    $(root, '#invClose').addEventListener('click', () => this.onInventoryToggle?.());
    $(root, '#completeBtn').addEventListener('click', () => { this.panel('complete', false); this.onCompleteClose?.(); });
    let muted = false;
    $(root, '#mute').addEventListener('click', () => { muted = !muted; $(root, '#mute').textContent = `SOUND: ${muted ? 'OFF' : 'ON'}`; this.onMute?.(muted); });
  }
  onEscapeButton: (() => void) | null = null;

  /* ---- title ---- */
  setReady() { const lb = $(this.root, '#loadbar'); lb.classList.add('done'); $(this.root, '#loadtext').textContent = 'Ready'; $(this.root, '#startBtn').classList.add('ready'); }
  showTitle(on: boolean) { $(this.root, '#title').classList.toggle('hidden', !on); }

  /* ---- cinematic bits ---- */
  letterbox(on: boolean) { this.root.classList.toggle('cine', on); }
  showSkip(on: boolean) { $(this.root, '#skip').classList.toggle('show', on); }
  fade(to: 0 | 1, dur = 1): Promise<void> {
    const el = $(this.root, '#fade');
    return new Promise((res) => { gsap.killTweensOf(el); gsap.to(el, { opacity: to, duration: dur, ease: 'power1.inOut', onComplete: () => res() }); });
  }
  setFadeInstant(v: number) { const el = $(this.root, '#fade'); gsap.killTweensOf(el); el.style.opacity = String(v); }
  subtitle(who: string, text: string, tone: 'normal' | 'tv' | 'sys' = 'normal') {
    const el = $(this.root, '#sub');
    this.subTimer?.kill();
    el.className = `sub show ${tone}`;
    $(el, '.who').textContent = who ? who.toUpperCase() : '';
    $(el, '.txt').textContent = text;
  }
  clearSubtitle() { const el = $(this.root, '#sub'); el.classList.remove('show'); }
  caption(text: string, dur = 4) {
    const el = $(this.root, '#caption'); el.textContent = text; gsap.killTweensOf(el);
    gsap.fromTo(el, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 1.2 });
    gsap.to(el, { opacity: 0, duration: 1.2, delay: dur });
  }
  deviceMessage(lines: string[], warn = false, dur = 4) {
    const el = $(this.root, '#device');
    el.className = `device show ${warn ? 'warn' : ''}`;
    el.innerHTML = lines.map((l, i) => `<div style="animation-delay:${i * 0.35}s">${l}</div>`).join('');
    gsap.killTweensOf(el); gsap.delayedCall(dur, () => el.classList.remove('show'));
  }
  clearDevice() { $(this.root, '#device').classList.remove('show'); }
  memory(count = 4, dur = 5): Promise<void> {
    const el = $(this.root, '#memory'); el.innerHTML = ''; el.classList.add('show');
    const imgs: HTMLElement[] = [];
    for (let i = 0; i < count; i++) {
      const cv = drawMemory(i); cv.className = 'mem'; el.appendChild(cv); imgs.push(cv);
      gsap.fromTo(cv, { opacity: 0, scale: 1.08, rotate: (i % 2 ? 4 : -4) }, { opacity: 0.92, scale: 1, rotate: (i % 2 ? 2 : -3), duration: 0.9, delay: (i * dur) / count, ease: 'power2.out' });
      gsap.to(cv, { opacity: 0, duration: 0.7, delay: ((i + 1) * dur) / count - 0.3 });
    }
    return new Promise((res) => gsap.delayedCall(dur + 0.2, () => { el.classList.remove('show'); el.innerHTML = ''; res(); }));
  }
  clearMemory() { const el = $(this.root, '#memory'); el.classList.remove('show'); el.innerHTML = ''; }
  titleCard(title: string, sub: string, hold = 3.5): Promise<void> {
    const el = $(this.root, '#titlecard'); $(el, 'h1').textContent = title; $(el, 'p').textContent = sub;
    return new Promise((res) => {
      gsap.killTweensOf(el); const tl = gsap.timeline({ onComplete: () => res() });
      tl.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 1.4 }).to(el, { opacity: 0, duration: 1.2 }, `+=${hold}`);
    });
  }
  hideTitleCard() { const el = $(this.root, '#titlecard'); gsap.killTweensOf(el); el.style.opacity = '0'; }

  /* ---- HUD ---- */
  hud(on: boolean) { $(this.root, '#hud').classList.toggle('show', on); if (!on) this.prompt(null); }
  objective(title: string, text: string) { const o = $(this.root, '.obj'); $(o, '.obj-title').textContent = title; $(o, '.obj-text').textContent = text; gsap.fromTo(o, { x: -12, opacity: 0.2 }, { x: 0, opacity: 1, duration: 0.5 }); }
  objectiveDistance(m: number | null) { $(this.root, '.obj-dist').textContent = m === null ? '' : `◈ ${Math.round(m)} m`; }
  prompt(text: string | null) { const el = $(this.root, '#prompt'); if (text) { el.textContent = text; el.classList.add('show'); } else el.classList.remove('show'); }
  setCards(n: number) { $(this.root, '#cardsInd .n').textContent = String(n); }
  setActivator(visible: boolean, state: string, cd01: number) {
    const a = $(this.root, '#activator'); a.classList.toggle('show', visible);
    $(a, '.state').textContent = state; ($(a, '.bar i') as HTMLElement).style.width = `${Math.round((1 - cd01) * 100)}%`; a.classList.toggle('cool', cd01 > 0);
  }
  setDinoInfo(on: boolean, text?: string) { const e = $(this.root, '#dinoInfo'); e.classList.toggle('show', on); if (text) $(e, 'b').textContent = text; }
  toast(msg: string, dur = 3) {
    const el = $(this.root, '#toast'); el.textContent = msg; this.toastQ?.kill(); gsap.killTweensOf(el);
    gsap.fromTo(el, { opacity: 0, y: -10 }, { opacity: 1, y: 0, duration: 0.4 });
    this.toastQ = gsap.to(el, { opacity: 0, duration: 0.6, delay: dur });
  }

  /* ---- panels ---- */
  panel(id: 'inventory' | 'pause' | 'complete', on: boolean) { $(this.root, `#${id}`).classList.toggle('show', on); }
  isPanelOpen(id: 'inventory' | 'pause' | 'complete') { return $(this.root, `#${id}`).classList.contains('show'); }
  showInventory(cards: CardData[]) {
    const wrap = $(this.root, '#invCards'); wrap.innerHTML = '';
    const all = cards.length ? cards : [];
    all.forEach((c) => {
      const cv = drawCard(c, 300, 440); cv.className = `card ${c.kind}`; wrap.appendChild(cv);
      cv.addEventListener('click', () => {
        const on = cv.classList.contains('sel');
        wrap.querySelectorAll('.card.sel').forEach((el) => el.classList.remove('sel'));
        if (!on) cv.classList.add('sel');
      });
    });
    if (!all.length) wrap.innerHTML = '<p class="hint">No cards collected yet.</p>';
    this.panel('inventory', true);
  }
  showComplete(text: string, cards: string[]) {
    $(this.root, '#completeText').textContent = text; const w = $(this.root, '#completeCards'); w.innerHTML = '';
    cards.forEach((id) => { const cv = drawCard(CARDS[id], 220, 320); cv.className = 'card'; w.appendChild(cv); });
    this.panel('complete', true);
  }
}
