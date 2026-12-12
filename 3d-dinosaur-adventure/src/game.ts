import * as THREE from 'three';
import gsap from 'gsap';
import { clamp, GAME } from './config';
import type { GameMode, GameWorld } from './config';
import { detectQuality, PerformanceManager } from './performanceManager';
import { AudioManager } from './audioManager';
import { InputManager } from './inputManager';
import { UIManager } from './uiManager';
import { MobileControls } from './mobileControls';
import { ParticleManager } from './particleManager';
import { PostFX, EffectManager } from './effectManager';
import { CinematicCamera, GameplayCamera } from './cameraController';
import { CollisionManager } from './collisionManager';
import { SceneManager } from './sceneManager';
import { DialogueSystem } from './dialogueSystem';
import { MissionSystem } from './missionSystem';
import { CardInventory } from './cardSystem';
import { Human } from './characterAnimator';
import { Velociraptor } from './dinosaurSystem';
import { RaptorAI } from './velociraptorAI';
import { Activator, Card3D, MysteryEgg } from './activatorSystem';
import { PlayerController } from './playerController';
import { HouseWorld, HOUSE } from './houseScene';
import { ForestWorld } from './forestScene';
import { DimensionWorld } from './dimensionScene';
import { NewsBroadcast, DesertWorld } from './desertScene';
import type { BroadcastMode } from './desertScene';
import { CinematicDirector } from './cinematicDirector';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Top-level orchestrator: one renderer, one loop, all systems. */
export class Game {
  readonly quality = detectQuality();
  renderer!: THREE.WebGLRenderer; camera!: THREE.PerspectiveCamera;
  perf!: PerformanceManager; audio = new AudioManager(); input!: InputManager; ui!: UIManager; mobile!: MobileControls;
  particles!: ParticleManager; post!: PostFX; effects!: EffectManager; cine!: CinematicCamera; gameCam!: GameplayCamera;
  collisions = new CollisionManager(); scenes!: SceneManager; dialogue!: DialogueSystem; missions!: MissionSystem; inventory = new CardInventory();
  director!: CinematicDirector;
  house: HouseWorld | null = null; forest: ForestWorld | null = null; dimension: DimensionWorld | null = null; desert: DesertWorld | null = null; broadcast!: NewsBroadcast;
  hero!: Human; stranger!: Human; raptor!: Velociraptor; ai!: RaptorAI; activator!: Activator; egg!: MysteryEgg;
  card: Card3D | null = null; moveCard: Card3D | null = null; player: PlayerController | null = null;
  mode: GameMode = 'menu'; footSurface: 'wood' | 'grass' | 'stone' = 'wood';
  private tvOverlay!: THREE.Mesh; private remote!: THREE.Mesh;
  private raf = 0; private last = 0; private time = 0; private paused = false; private disposed = false;
  private cooldown = 0; private chargeCD = 7; private started = false; private completeShown = false;
  private disposers: Array<() => void> = [];
  private container: HTMLElement;

  constructor(container: HTMLElement) { this.container = container; }

  /** Build everything. Resolves once the title screen can start the story. */
  async init() {
    const c = this.container; c.innerHTML = '';
    const canvas = document.createElement('canvas'); canvas.className = 'gl'; c.appendChild(canvas);
    const uiRoot = document.createElement('div'); uiRoot.id = 'ui'; c.appendChild(uiRoot);
    const hint = document.createElement('div'); hint.id = 'rotate-hint'; hint.textContent = 'PLEASE ROTATE YOUR DEVICE TO LANDSCAPE'; c.appendChild(hint);
    this.ui = new UIManager(uiRoot);
    const q = this.quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: q.tier !== 'low', powerPreference: 'high-performance', stencil: false });
    this.renderer.shadowMap.enabled = q.shadows; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.0;
    this.camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.05, 2500);
    this.perf = new PerformanceManager(this.renderer, q, () => this.resize());
    this.input = new InputManager(c); this.mobile = new MobileControls(c, this.input);
    this.cine = new CinematicCamera(this.camera); this.gameCam = new GameplayCamera(this.camera);
    this.particles = new ParticleManager(q.particles);
    this.post = new PostFX(this.renderer, new THREE.Scene(), this.camera, q);
    this.effects = new EffectManager(this.particles, this.audio, this.cine, this.post);
    this.scenes = new SceneManager(this.renderer, this.camera, this.particles, this.effects, this.post);
    this.dialogue = new DialogueSystem(this.audio, this.ui);
    this.missions = new MissionSystem(this.ui, this.audio, this.inventory);
    this.director = new CinematicDirector(this);
    await this.tick();
    this.hero = new Human('hero'); this.stranger = new Human('stranger');
    this.hero.body.onFootstep = () => { if (this.hero.body.speed > 0.6) this.audio.footstep(this.footSurface, 0.7); };
    this.stranger.body.onFootstep = () => { if (this.stranger.body.speed > 0.6) this.audio.footstep('grass', 0.6); };
    await this.tick();
    this.raptor = new Velociraptor(q.textureSize);
    this.ai = new RaptorAI(this.raptor, this.audio, this.effects); this.ai.col = this.collisions;
    this.raptor.onStep = (_s, p) => { const d = p.distanceTo(this.camera.position); const v = clamp(1 - d / 22, 0, 1) * 0.5; if (v > 0.02) { this.audio.sfx('dino_step', v); if (this.raptor.speed > 3) this.particles.burstDust(p, 1, 0.5, 0.3, 0x9a8b6c, 1.2, 0.4); } };
    this.activator = new Activator(); this.egg = new MysteryEgg();
    this.activator.group.scale.setScalar(1); this.activator.group.visible = false;
    this.remote = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.016, 0.17), new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.5 }));
    this.remote.position.set(0, -0.06, 0.03); this.remote.rotation.set(0.2, 0, 0); this.hero.rig.hand[1].grip.add(this.remote);
    await this.tick();
    this.house = new HouseWorld(this.renderer, q, this.particles);
    await this.tick();
    this.broadcast = new NewsBroadcast(this.renderer, q);
    const ov = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.9), new THREE.MeshBasicMaterial({ map: this.broadcast.overlay, transparent: true, toneMapped: false, depthWrite: false }));
    ov.position.copy(HOUSE.tvCenter).add(V(0, 0, 0.003)); ov.renderOrder = 2; this.tvOverlay = ov; this.house.scene.add(ov);
    this.broadcast.setMode('off'); this.setBroadcast('off');
    // title backdrop: slow establishing view of the house
    this.showWorld(this.house); this.house.frontGlass.visible = true; this.placeHeroSeated(); this.house.setTV(null, false);
    this.cine.cut(V(-30, 12, 52), V(0, 3.5, 0), 38); this.cine.handheld = 0.1;
    gsap.to(this.cine.pos, { x: -24, y: 9, z: 44, duration: 40, ease: 'sine.inOut', yoyo: true, repeat: -1 });
    this.audio.stopAll();

    // events
    this.ui.onStart = () => this.start();
    this.ui.onSkip = () => this.director.skip();
    this.ui.onResume = () => this.setPaused(false);
    this.ui.onRestart = () => location.reload();
    this.ui.onMute = (m) => this.audio.setMuted(m);
    this.ui.onEscapeButton = () => this.setPaused(!this.paused);
    this.ui.onInventoryToggle = () => this.toggleInventory();
    this.ui.onCompleteClose = () => { if (this.mode === 'gameplay') this.setPaused(false); };
    this.mobile.onCards = () => { if (this.mode === 'gameplay') this.toggleInventory(); };
    this.input.onEscape = () => { if (this.mode === 'menu') return; if (this.ui.isPanelOpen('inventory')) { this.toggleInventory(); return; } this.setPaused(!this.paused); };
    const onResize = () => this.resize(); window.addEventListener('resize', onResize); window.addEventListener('orientationchange', onResize);
    const onTab = (e: KeyboardEvent) => { if (e.code === 'Tab') { e.preventDefault(); if (this.mode === 'gameplay') this.toggleInventory(); } };
    window.addEventListener('keydown', onTab);
    const onVis = () => { if (document.hidden && this.mode !== 'menu' && !this.paused) this.setPaused(true); }; document.addEventListener('visibilitychange', onVis);
    this.disposers.push(() => { window.removeEventListener('resize', onResize); window.removeEventListener('orientationchange', onResize); window.removeEventListener('keydown', onTab); document.removeEventListener('visibilitychange', onVis); });
    this.missions.onCardCollected = () => { this.dimension?.collectCard(); };
    this.missions.onComplete = () => this.onMissionComplete();
    this.inventory.onChange = () => this.ui.setCards(this.inventory.owned.length);
    this.resize();
    this.last = performance.now(); this.raf = requestAnimationFrame(this.frame);
    this.ui.setReady();
    this.ui.setFadeInstant(0);
    const params = new URLSearchParams(location.search);
    (window as unknown as { __game: Game }).__game = this;
    const dbg = params.get('debug');
    if (dbg === 'forest' || dbg === 'egg' || dbg === 'summon' || dbg === 'tv') { this.audio.init(); void this.debugScene(dbg); }
    else if (dbg === 'gameplay') { this.audio.init(); void this.beginGameplay(true); }
    else if (params.get('autostart')) this.start();
  }

  /** Developer shortcut to inspect individual scenes. */
  private async debugScene(kind: string) {
    this.ui.showTitle(false); this.ui.setFadeInstant(0); this.mode = 'cinematic'; this.ui.letterbox(true);
    if (kind === 'tv') {
      this.showWorld(this.house!); this.house!.frontGlass.visible = false; this.placeHeroSeated(); this.setBroadcast('studio', 'MYSTERIOUS GATEWAY APPEARS IN DESERT'); this.hero.express('shocked'); this.hero.body.setPose('sitLean', 0.3);
      this.cine.cut(V(0.65, HOUSE.Y + 1.68, 3.0), V(0, HOUSE.Y + 0.95, -3.0), 42); this.broadcast.studio.anchor.face.startSpeech('Breaking news! A mysterious gateway has appeared in a remote desert.', 20); return;
    }
    if (kind === 'egg') {
      this.showWorld(this.house!); this.house!.frontGlass.visible = false; this.house!.crash(); this.egg.group.visible = true; this.egg.group.position.copy(HOUSE.eggRest); void this.egg.open(1); this.setBroadcast('off');
      this.hero.root.position.set(0.1, HOUSE.Y, -0.62); this.hero.root.rotation.y = Math.PI; this.hero.body.snapTo('kneel'); this.hero.root.visible = true; this.hideRemote();
      this.hero.body.reach(1, V(0.1, HOUSE.Y + 0.58, -1.3), 0.95, 0.1); this.hero.express('amazed');
      this.cine.cut(V(-0.9, HOUSE.Y + 0.9, -0.2), V(0.1, HOUSE.Y + 0.4, -1.1), 40); return;
    }
    const f = await this.buildForest(); this.showWorld(f); this.place(this.hero, -3, 2, Math.PI / 2); this.hero.body.snapTo('standAwe'); this.hero.express('amazed');
    this.raptor.root.visible = true; this.ai.place(V(2, 0, 2), -Math.PI / 2); this.place(this.stranger, 0.7, 2.3, -Math.PI / 2); this.stranger.express('worried');
    this.ai.idle(); this.raptor.play('curious', 20); this.hero.body.lookAt(V(2, 1, 2), 1);
    this.cine.cut(V(-1.2, 1.3, 5.2), V(0, 1.0, 2), 42);
    if (kind === 'summon') { this.raptor.root.visible = false; this.cine.cut(V(-3, 1.6, 6.5), V(2, 1.6, 2), 40); void this.effects.summon(V(2, 0, 2), 0, () => { this.raptor.root.visible = true; }); }
  }
  private tick() { return new Promise<void>((r) => setTimeout(r, 16)); }

  start() {
    if (this.started) return; this.started = true;
    this.audio.init(); this.ui.showTitle(false);
    gsap.killTweensOf(this.cine.pos);
    this.mode = 'cinematic'; this.input.enabled = false; this.mobile.setEnabled(false);
    void this.director.play();
  }

  /* ---------------------------------------------------------------- world helpers */
  showWorld(world: GameWorld) {
    this.scenes.show(world);
    const s = world.scene;
    s.add(this.hero.root, this.stranger.root, this.raptor.root, this.activator.group, this.egg.group);
    if (this.card) s.add(this.card.group); if (this.moveCard) s.add(this.moveCard.group);
    this.ai.ground = (x, z) => world.getHeight(x, z);
    this.egg.group.visible = world.id === 'house' && this.egg.group.visible;
    if (world.id === 'house') { this.stranger.root.visible = false; this.raptor.root.visible = false; this.particles.setMotes(V(-1.5, HOUSE.Y + 1.6, 2.5), V(3.2, 2.6, 3.2), 14, 0xfff1cf); }
  }
  placeHeroSeated() {
    const h = this.hero; h.root.visible = true; h.root.position.copy(HOUSE.sofaRoot); h.root.rotation.set(0, Math.PI, 0);
    h.body.snapTo('sitRelaxed'); h.body.reach(0, null, 0, 0.01); h.body.reach(1, null, 0, 0.01); h.body.lookAt(HOUSE.tvCenter, 1); h.express('relaxed'); h.body.setHandMode(1, 'remote'); h.body.setLocomotion(0);
    this.remote.visible = true; this.stranger.root.visible = false; this.raptor.root.visible = false; this.egg.group.visible = false; this.activator.group.visible = false;
    h.body.setBreathRate(1.0);
  }
  hideRemote() { this.remote.visible = false; }
  place(a: Human, x: number, z: number, heading: number) {
    const w = this.scenes.current; a.root.visible = true; a.root.position.set(x, w ? w.getHeight(x, z) : 0, z); a.root.rotation.set(0, heading, 0);
  }
  setBroadcast(mode: BroadcastMode, headline?: string) {
    const b = this.broadcast; b.setMode(mode); if (headline) b.headline = headline;
    this.tvOverlay.visible = mode !== 'off';
    this.house?.setTV(b.showsFeed ? b.feedTexture : null, mode !== 'off');
  }
  async buildForest() { await this.tick(); if (!this.forest) this.forest = new ForestWorld(this.renderer, this.quality); return this.forest; }
  async buildDesert() { await this.tick(); if (!this.desert) this.desert = new DesertWorld(this.renderer, this.quality); return this.desert; }
  async buildDimension() { await this.tick(); if (!this.dimension) this.dimension = new DimensionWorld(this.renderer, this.quality, this.collisions, this.particles); return this.dimension; }
  releaseHouse() {
    if (!this.house) return;
    this.tvOverlay.removeFromParent(); this.tvOverlay.geometry.dispose(); (this.tvOverlay.material as THREE.Material).dispose();
    const keep = [this.hero.root, this.stranger.root, this.raptor.root, this.activator.group, this.egg.group]; if (this.card) keep.push(this.card.group);
    this.scenes.release(this.house, keep); this.house = null; this.hideRemote();
    this.broadcast.setMode('off');
  }

  /* ---------------------------------------------------------------- gameplay */
  async beginGameplay(skipped: boolean) {
    this.ui.showTitle(false); this.ui.setFadeInstant(1); this.ui.letterbox(false); this.ui.showSkip(false); this.ui.hideTitleCard();
    this.mode = 'gameplay'; this.mobile.setEnabled(false);
    this.effects.reset(); this.cine.kill(); this.cine.tracker = null; this.audio.cancelSpeech();
    const h = this.hero;
    // reset actors to clean gameplay state
    h.body.reach(0, null, 0, 0.01); h.body.reach(1, null, 0, 0.01); h.body.lookAt(null); h.body.setHandMode(0, 'default'); h.body.setHandMode(1, 'default'); h.body.talking = false;
    h.body.snapTo('stand'); h.body.setLocomotion(0); h.face.stopSpeech(); h.root.rotation.set(0, 0, 0); h.express('relaxed'); this.hideRemote();
    this.stranger.root.visible = false; this.egg.group.visible = false; this.activator.group.visible = false; this.activator.clearCard();
    this.card?.group.removeFromParent(); this.moveCard?.group.removeFromParent(); this.effects.windAura(null);
    gsap.killTweensOf(h.root.position); gsap.killTweensOf(this.stranger.root.position);
    this.particles.clearAll();
    await this.tick();
    const keep = [h.root, this.stranger.root, this.raptor.root, this.activator.group, this.egg.group];
    this.scenes.release(this.forest, keep); this.forest = null; this.releaseHouse(); this.broadcast.setMode('off');
    if (!this.dimension) this.dimension = new DimensionWorld(this.renderer, this.quality, this.collisions, this.particles);
    const d = this.dimension; this.showWorld(d);
    this.inventory.clear(); this.inventory.add('velociraptor'); this.inventory.add('wind_charge');
    if (!this.player) this.player = new PlayerController(h, this.audio, this.particles);
    this.player.teleport(d.spawn, Math.PI); this.player.surface = 'grass';
    this.raptor.root.visible = true; this.ai.place(V(d.spawn.x + 2.2, 0, d.spawn.z + 2.5), Math.PI); this.ai.follow(h.root); this.ai.col = this.collisions;
    this.missions.start(d.landmarks, d.scene); d.setCardVisible(false); this.completeShown = false;
    this.gameCam.snapBehind(Math.PI, h.root.position);
    this.post.setGrade({ bloom: 0.28 });
    this.audio.setMusic('adventure', 3); this.audio.setAmbience('dimension', 3);
    this.input.reset(); this.input.enabled = true; this.mobile.setEnabled(true);
    this.ui.hud(true); this.ui.setDinoInfo(true, 'VELOCIRAPTOR'); this.ui.setCards(this.inventory.owned.length);
    await this.ui.fade(0, skipped ? 0.6 : 1.8);
    this.ui.toast('USE WASD TO MOVE · SHIFT TO RUN · F TO USE WIND CHARGE', 5);
  }

  private onMissionComplete() {
    if (this.completeShown) return; this.completeShown = true; this.input.releasePointer();
    this.ui.showComplete('You observed the valley, earned a wild dinosaur\'s trust and recovered your first new card. The stranger will be pleased — the road to the gateway continues.', ['velociraptor', 'wind_charge', 'triceratops']);
    this.setPaused(false, true);
  }
  private toggleInventory() {
    const open = this.ui.isPanelOpen('inventory');
    if (open) { this.ui.panel('inventory', false); this.input.enabled = true; this.paused = false; }
    else { this.input.releasePointer(); this.ui.showInventory(this.inventory.owned); this.input.enabled = false; this.paused = true; }
  }
  setPaused(p: boolean, silent = false) {
    if (this.mode === 'menu') return;
    this.paused = p && !silent; this.ui.panel('pause', p && !silent);
    if (p && !silent) { this.input.releasePointer(); gsap.globalTimeline.pause(); this.audio.suspend(); this.input.enabled = false; }
    else { gsap.globalTimeline.resume(); this.audio.resume(); if (this.mode === 'gameplay' && !this.ui.isPanelOpen('complete')) this.input.enabled = true; }
    if (silent) this.input.enabled = false;
  }

  /* ---------------------------------------------------------------- loop */
  private resize() {
    const w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.post.setSize(w, h, this.perf.pixelRatio);
  }
  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000)); this.last = Math.max(this.last, now);
    if (!this.paused) { this.time += dt; this.update(dt, this.time); }
    this.perf.update(dt);
    const w = this.scenes.current; if (!w) return;
    this.particles.setViewport(this.renderer.domElement.height, this.camera.fov);
    this.post.render(dt, this.time, w.scene, this.camera);
    this.input.endFrame();
  };

  private update(dt: number, t: number) {
    const w = this.scenes.current; if (!w) return;
    this.input.update();
    w.update(dt, t);
    if (w.id === 'house' && this.house) {
      const b = this.broadcast;
      if (b.mode !== 'off') { b.update(dt, t, this.renderer); this.house.tvGlow(b.mode === 'montage' ? 0.8 : b.mode === 'regular' ? 0.9 : 1.1, t); } else this.house.tvGlow(0, t);
    }
    if (this.hero.root.visible) this.hero.update(dt, t);
    if (this.stranger.root.visible) this.stranger.update(dt, t);
    if (this.raptor.root.visible) this.ai.update(dt);
    this.activator.update(dt, t); this.egg.update(dt, t);
    this.particles.update(dt); this.effects.update(dt, t);
    if (this.mode === 'cinematic') { this.director.update(dt); this.cine.update(dt, t); }
    else if (this.mode === 'gameplay') this.updateGameplay(dt, t);
    else this.cine.update(dt, t);
  }

  private updateGameplay(dt: number, t: number) {
    const d = this.dimension, p = this.player; if (!d || !p) return;
    p.update(dt, this.input, this.gameCam.yaw, this.collisions);
    this.ai.followSpeed = p.speed;
    d.tick(dt, t, p.position, p.speed, (e, wild) => { if (e === 'warn') { this.audio.sfx('dino_roar', 0.6); this.ui.toast('WARNING: TERRITORIAL DINOSAUR', 2.2); } void wild; });
    this.missions.update(dt, p.position, p.speed);
    d.setCardVisible(this.missions.stage === 4);
    d.setFocus(p.position);
    this.gameCam.update(dt, this.input, p.position, p.heading, p.speed, this.collisions);
    // contextual interaction
    const prompt = this.missions.prompt(p.position);
    this.ui.prompt(prompt);
    if (this.input.consume('KeyE') && prompt) { this.missions.interact(p.position); }
    // activator: Wind Charge
    this.cooldown = Math.max(0, this.cooldown - dt);
    const ready = this.cooldown <= 0 && !this.ai.charging;
    this.ui.setActivator(true, ready ? 'WIND CHARGE · READY' : 'RECHARGING', this.cooldown / this.chargeCD);
    if (this.input.consume('KeyF') && ready) {
      const dir = V(Math.sin(p.heading), 0, Math.cos(p.heading));
      this.audio.sfx('beep_ok', 0.6); this.cooldown = this.chargeCD; this.effects.windAura(this.raptor.root);
      this.raptor.root.getWorldPosition(_tmp);
      void this.ai.charge(dir, 14).then(() => { this.effects.windAura(null); this.ai.follow(p.human.root); });
    }
    this.mobile.setContext(!!prompt, true);
    void GAME;
  }

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.disposers.forEach((d) => d());
    this.input?.dispose(); this.audio.stopAll(); gsap.globalTimeline.clear(); gsap.globalTimeline.resume();
    this.renderer?.dispose();
  }
}
const _tmp = new THREE.Vector3();
