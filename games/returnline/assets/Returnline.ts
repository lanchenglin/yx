import { _decorator, Component, Node, Graphics, Color, Label, UITransform, Vec3, input, Input, EventTouch, EventKeyboard, KeyCode, view, ResolutionPolicy, AudioSource, AudioClip, resources, Layers } from 'cc';
import { ReturnlineGame, UPGRADES, BACKSTAB_MULTIPLIER, REWIND_LOOKBACK_SECONDS, type Mode } from './Rules';
import { createPlatform } from './Platform';
import { RUNTIME_CONFIG } from './RuntimeConfig';
import { freshProfile, readProfile, updateBest, finishRun, type Profile } from './Profile';
const { ccclass } = _decorator;
declare const tt: any;
const C = { bg: '#090F1E', panel: '#121E32', edge: '#263950', ink: '#F1F5FA', dim: '#A0AEC2', cyan: '#69E3D2', blue: '#338CED', danger: '#FF826F', amber: '#E7B967', violet: '#BAA6F4' };
type Button = { id: string; x: number; y: number; w: number; h: number; action: () => void };
const clock = (n: number) => `${Math.floor(n / 60).toString().padStart(2, '0')}:${Math.floor(n % 60).toString().padStart(2, '0')}`;

@ccclass('Returnline')
export class Returnline extends Component {
  private g!: Graphics;
  private labels: Label[] = [];
  private labelCursor = 0;
  private overlayLabelStart = 0;
  private buttons: Button[] = [];
  private model: ReturnlineGame | null = null;
  private platform!: ReturnType<typeof createPlatform>;
  private profile: Profile = freshProfile();
  private writable = true;
  private saveOK = true;
  private ended = false;
  private adPending = false;
  private alive = true;
  private visible = true;
  private sidebarReady = false;
  private unsubscribe?: () => void;
  private top = 24;
  private bottom = 20;
  private layoutScale = 1;
  private layoutOffset = 0;
  private touchId: number | null = null;
  private stick = { x: 0, y: 0 };
  private stickOrigin = { x: 91, y: 727 };
  private keys = new Set<number>();
  private notice = '';
  private noticeUntil = 0;
  private noticeDrawn = false;
  private wallTime = 0;
  private eventSeen = 0;
  private effects: { x: number; y: number; kind: string; life: number; duration: number; value: number }[] = [];
  private rearPreview = new Set<number>();
  private hitPreview = new Set<number>();
  private seenPickups = new Set<number>();
  // The first experience drop of each run carries a label until it is collected.
  private xpTagId: number | null = null;
  private lastPhase = '';
  private lastStage = 1;
  private shownArmor = false;
  private exitConfirmation = false;
  private buttonBlockedUntil = 0;
  private audio!: AudioSource;
  private sounds: Record<string, AudioClip> = {};
  private readonly snapshotProbe = () => this.getSnapshot();

  onLoad() {
    view.setDesignResolutionSize(390, 844, ResolutionPolicy.SHOW_ALL);
    const host = globalThis as any;
    this.platform = createPlatform({ tt: typeof tt === 'undefined' ? undefined : tt, document: host.document, localStorage: this.webStorage(), RETURNLINE_CONFIG: host.RETURNLINE_CONFIG ?? RUNTIME_CONFIG });
    const saved = readProfile(this.platform.read());
    this.profile = saved.value; this.writable = saved.writable;
    const insets = this.platform.safeInsets(390, 844);
    this.top = Math.max(24, insets.top); this.bottom = Math.max(20, insets.bottom);
    this.layoutScale = Math.min(1, (844 - this.top - this.bottom) / 800);
    this.layoutOffset = this.top - 24 * this.layoutScale;
    const art = new Node('ProceduralArtwork'); art.layer = Layers.Enum.UI_2D;
    this.node.addChild(art); art.addComponent(UITransform).setContentSize(390, 844);
    this.g = art.addComponent(Graphics);
    this.audio = this.node.addComponent(AudioSource);
    for (const key of ['rewind', 'hit', 'upgrade']) resources.load(`audio/${key}`, AudioClip, (err, clip) => { if (!err && this.alive) this.sounds[key] = clip; });
    input.on(Input.EventType.TOUCH_START, this.touchStart, this);
    input.on(Input.EventType.TOUCH_MOVE, this.touchMove, this);
    input.on(Input.EventType.TOUCH_END, this.touchEnd, this);
    input.on(Input.EventType.TOUCH_CANCEL, this.touchCancel, this);
    input.on(Input.EventType.KEY_DOWN, this.keyDown, this);
    input.on(Input.EventType.KEY_UP, this.keyUp, this);
    this.unsubscribe = this.platform.subscribeVisibility(v => { this.visible = v; if (!v) { this.resetInput(); this.model?.pause(); this.audio.stop(); this.persistBest(); } });
    void this.platform.checkSidebar().then(ok => { if (this.alive) this.sidebarReady = ok; });
    host.returnlineSnapshot = this.snapshotProbe;
    this.render();
  }
  private webStorage() { try { return (globalThis as any).localStorage; } catch { return undefined; } }
  onDestroy() {
    this.alive = false; this.resetInput(); this.unsubscribe?.(); this.platform?.dispose();
    input.off(Input.EventType.TOUCH_START, this.touchStart, this); input.off(Input.EventType.TOUCH_MOVE, this.touchMove, this);
    input.off(Input.EventType.TOUCH_END, this.touchEnd, this); input.off(Input.EventType.TOUCH_CANCEL, this.touchCancel, this);
    input.off(Input.EventType.KEY_DOWN, this.keyDown, this); input.off(Input.EventType.KEY_UP, this.keyUp, this);
    if ((globalThis as any).returnlineSnapshot === this.snapshotProbe) delete (globalThis as any).returnlineSnapshot;
  }
  private save() { this.saveOK = this.writable && this.platform.write(JSON.stringify(this.profile)); }
  private persistBest() { if (this.model && this.model.mode !== 'tutorial') this.profile = updateBest(this.profile, this.model); this.save(); }
  private settle() {
    if (this.model && !this.ended) {
      if (this.model.mode === 'tutorial') { if (this.model.phase === 'won') this.profile.tutorialDone = true; }
      else this.profile = finishRun(this.profile, this.model);
      this.ended = true; this.save();
    }
  }
  private beginRun(mode: Mode) {
    this.settle(); this.model = new ReturnlineGame(mode, Date.now() >>> 0, `returnline-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    this.ended = false; this.adPending = false; this.eventSeen = 0; this.effects = []; this.lastPhase = ''; this.lastStage = 1; this.shownArmor = false; this.exitConfirmation = false; this.rearPreview.clear(); this.hitPreview.clear(); this.seenPickups.clear(); this.xpTagId = null; this.resetInput(); this.notice = '';
    this.buttonBlockedUntil = this.wallTime + .55;
    this.sound('upgrade'); this.render();
  }
  private home() { this.settle(); this.model = null; this.adPending = false; this.resetInput(); this.buttonBlockedUntil = this.wallTime + .55; this.render(); }
  private resetInput() { this.touchId = null; this.stick = { x: 0, y: 0 }; this.keys.clear(); }
  private message(text: string) { this.notice = text; this.noticeUntil = this.wallTime + 4; }
  private sound(key: string) { if (!this.profile.muted && this.visible && this.sounds[key]) this.audio.playOneShot(this.sounds[key], .24); }
  private rewind() {
    if (this.model?.triggerRewind()) this.sound('rewind');
    else if (this.model?.phase === 'playing' && this.model.rewind.cooldown <= 0) this.message('先走一段路，再按闪回');
  }
  private async revive() {
    const run = this.model;
    if (!run || run.phase !== 'dead' || run.reviveUsed || this.adPending) return;
    if (!this.platform.video.available) { this.message('当前未接入可用广告，可直接免费重开'); return; }
    const opportunity = run.reviveOpportunityId;
    this.adPending = true;
    let outcome: string;
    try { outcome = await this.platform.video.show(opportunity); } catch { outcome = 'failed'; }
    if (!this.alive || this.model !== run) return;
    this.adPending = false;
    if (outcome === 'completed' && run.revive(opportunity)) {
      run.pause(); this.resetInput(); this.lastPhase = ''; this.message('复活成功 · 准备好后继续，短暂护盾生效');
    } else this.message(outcome === 'cancelled' ? '未完整观看，未消耗复活机会' : '广告暂不可用，未消耗复活机会');
  }
  private point(e: EventTouch) {
    const p = e.getUILocation();
    const v = this.node.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0));
    return { x: (v.x + 195 - 195 * (1 - this.layoutScale)) / this.layoutScale, y: (422 - v.y - this.layoutOffset) / this.layoutScale };
  }
  private touchStart(e: EventTouch) {
    if (!this.visible) return;
    const p = this.point(e);
    const hit = [...this.buttons].reverse().find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    if (hit) {
      if (this.wallTime < this.buttonBlockedUntil) return;
      if (hit.id !== 'rewind') this.buttonBlockedUntil = this.wallTime + .3;
      hit.action(); return;
    }
    if (this.model?.phase === 'playing' && this.touchId === null && p.x < 225 && p.y > 640) {
      this.touchId = e.getID(); this.stickOrigin = { x: Math.min(155, Math.max(52, p.x)), y: Math.min(758, Math.max(694, p.y)) }; this.stick = { x: 0, y: 0 };
    }
  }
  private touchMove(e: EventTouch) { if (this.touchId === e.getID()) { const p = this.point(e); const x = p.x - this.stickOrigin.x, y = p.y - this.stickOrigin.y; const d = Math.max(40, Math.hypot(x, y)); this.stick = { x: x / d, y: y / d }; } }
  private touchEnd(e: EventTouch) { if (e.getID() === this.touchId) { this.touchId = null; this.stick = { x: 0, y: 0 }; } }
  private touchCancel(_e: EventTouch) { this.resetInput(); if (this.model?.phase === 'playing') this.model.pause(); }
  private keyDown(e: EventKeyboard) {
    if (this.keys.has(e.keyCode)) return; this.keys.add(e.keyCode);
    if (e.keyCode === KeyCode.SPACE) this.rewind();
    if (e.keyCode === KeyCode.ESCAPE && this.model) { if (this.model.phase === 'paused') this.model.resume(); else this.model.pause(); this.resetInput(); }
  }
  private keyUp(e: EventKeyboard) { this.keys.delete(e.keyCode); }
  update(dt: number) {
    this.wallTime += Math.min(dt, .1);
    if (this.model && this.visible) {
      const x = this.stick.x + (this.keys.has(KeyCode.KEY_D) || this.keys.has(KeyCode.ARROW_RIGHT) ? 1 : 0) - (this.keys.has(KeyCode.KEY_A) || this.keys.has(KeyCode.ARROW_LEFT) ? 1 : 0);
      const y = this.stick.y + (this.keys.has(KeyCode.KEY_S) || this.keys.has(KeyCode.ARROW_DOWN) ? 1 : 0) - (this.keys.has(KeyCode.KEY_W) || this.keys.has(KeyCode.ARROW_UP) ? 1 : 0);
      // Do not catch up hidden/background time; bounded real-frame stepping.
      let remaining = Math.min(dt, .1); while (remaining > 0) { const h = Math.min(remaining, 1 / 60); this.model.step(h, { x, y }); remaining -= h; }
      if (this.lastPhase !== this.model.phase) {
        this.lastPhase = this.model.phase;
        if (this.model.phase !== 'playing') this.resetInput();
        if (this.model.phase === 'dead' || this.model.phase === 'won') this.persistBest();
        if (this.model.phase === 'won') this.settle();
        if (this.model.phase === 'upgrade') this.sound('upgrade');
      }
      if (this.model.phase === 'playing') this.effects = this.effects.filter(e => (e.life -= Math.min(dt, .1)) > 0);
      let killed = false;
      for (const event of this.model.events) if (event.id > this.eventSeen) {
        this.eventSeen = event.id;
        if (event.kind === 'hurt') this.sound('hit');
        if (['hit', 'kill', 'hurt', 'backstab', 'armored-hit'].includes(event.kind)) {
          const duration = event.kind === 'backstab' || event.kind === 'armored-hit' ? .95 : .38;
          this.effects.push({ x: event.x, y: event.y, kind: event.kind, life: duration, duration, value: event.value ?? 0 });
        }
        if (event.kind === 'armored-hit') this.message(`正面 ${Math.round(event.value ?? 0)} 伤害 · 重甲还在，试试绕后！`);
        if (event.kind === 'backstab') this.message(`背击 ×${BACKSTAB_MULTIPLIER}！  ${Math.round(event.value ?? 0)} 伤害`);
        if (event.kind === 'kill' || event.kind === 'backstab') killed = true;
      }
      // A bead appears where an enemy fell. Pop a ring there so the drop is noticed,
      // and label the first drop of the run until the player picks it up.
      if (this.model.phase === 'playing') {
        const seen = new Set<number>();
        for (const pickup of this.model.pickups) {
          seen.add(pickup.id);
          if (this.seenPickups.has(pickup.id)) continue;
          this.effects.push({ x: pickup.x, y: pickup.y, kind: 'drop', life: .5, duration: .5, value: 0 });
          if (this.xpTagId === null) this.xpTagId = pickup.id;
        }
        this.seenPickups = seen;
      }
      this.effects = this.effects.slice(-32);
      if (!this.shownArmor && this.model.mode !== 'tutorial' && this.model.enemies.some(e => e.kind === 'armored')) { this.shownArmor = true; this.message('重甲出现：正面难切穿，绕后双倍击破！'); }
      if (this.model.stage !== this.lastStage) { this.lastStage = this.model.stage; this.message(`区域 ${this.lastStage} 已开启 · 修复装甲，选择改装`); }
      if (killed) this.sound('upgrade');
    }
    this.render();
  }
  private px(x: number) { return (x - 195) * this.layoutScale; }
  private py(y: number) { return 422 - (y * this.layoutScale + this.layoutOffset); }
  private fill(hex: string, alpha = 255) { const c = new Color(); Color.fromHEX(c, hex); c.a = alpha; this.g.fillColor = c; }
  private stroke(hex: string, width = 1, alpha = 255) { const c = new Color(); Color.fromHEX(c, hex); c.a = alpha; this.g.strokeColor = c; this.g.lineWidth = width * this.layoutScale; }
  private rect(x: number, y: number, w: number, h: number, color: string, radius = 0, alpha = 255) {
    this.fill(color, alpha); if (radius) this.g.roundRect(this.px(x), this.py(y + h), w * this.layoutScale, h * this.layoutScale, radius * this.layoutScale); else this.g.rect(this.px(x), this.py(y + h), w * this.layoutScale, h * this.layoutScale); this.g.fill();
  }
  private circle(x: number, y: number, r: number, color: string, alpha = 255) { this.fill(color, alpha); this.g.circle(this.px(x), this.py(y), r * this.layoutScale); this.g.fill(); }
  private ring(x: number, y: number, r: number, color: string, width = 1, alpha = 255) { this.stroke(color, width, alpha); this.g.circle(this.px(x), this.py(y), r * this.layoutScale); this.g.stroke(); }
  private line(points: { x: number; y: number }[], color: string, width = 2, alpha = 255) { if (points.length < 2) return; this.stroke(color, width, alpha); this.g.moveTo(this.px(points[0].x), this.py(points[0].y)); for (const p of points.slice(1)) this.g.lineTo(this.px(p.x), this.py(p.y)); this.g.stroke(); }
  private text(value: string, x: number, y: number, size = 16, color = C.ink, width = 350, align = Label.HorizontalAlign.LEFT) {
    let label = this.labels[this.labelCursor++];
    if (!label) { const n = new Node('Text'); n.layer = Layers.Enum.UI_2D; this.node.addChild(n); n.addComponent(UITransform); label = n.addComponent(Label); label.fontFamily = 'Arial, sans-serif'; label.useSystemFont = true; label.verticalAlign = Label.VerticalAlign.CENTER; label.overflow = Label.Overflow.SHRINK; label.enableWrapText = true; this.labels.push(label); }
    label.node.active = true; label.node.setPosition(this.px(x + width / 2), this.py(y + size * 1.4), 0);
    label.node.getComponent(UITransform)!.setContentSize(width * this.layoutScale, size * 2.8 * this.layoutScale);
    label.fontSize = size * this.layoutScale; label.lineHeight = size * 1.4 * this.layoutScale; label.horizontalAlign = align;
    const c = new Color(); Color.fromHEX(c, color); label.color = c; if (label.string !== value) label.string = value;
  }
  private button(id: string, title: string, x: number, y: number, w: number, h: number, action: () => void, primary = false, enabled = true) {
    this.rect(x, y, w, h, enabled ? (primary ? C.cyan : C.edge) : C.panel, 12);
    this.text(title, x + 8, y + h / 2 - 22, 16, primary && enabled ? C.bg : enabled ? C.ink : C.dim, w - 16, Label.HorizontalAlign.CENTER);
    if (enabled) this.buttons.push({ id, x, y, w, h, action });
  }
  private render() {
    if (!this.g) return;
    this.g.clear(); this.buttons = []; this.labelCursor = 0;
    this.fill(C.bg); this.g.rect(-2000, -2000, 4000, 4000); this.g.fill();
    if (!this.model) this.renderHome(); else this.renderRun();
    // A pending toast must not sit on top of the result screen's buttons. It stays
    // visible on the upgrade screen, where the region notice is meant to be read.
    this.noticeDrawn = this.noticeUntil > this.wallTime && this.model?.mode !== 'tutorial' && this.model?.phase !== 'dead' && this.model?.phase !== 'won';
    if (this.notice && this.noticeDrawn) { this.rect(24, 595, 342, 48, C.panel, 10); this.text(this.notice, 34, 600, 13, C.ink, 322, Label.HorizontalAlign.CENTER); }
    for (let i = this.labelCursor; i < this.labels.length; i++) this.labels[i].node.active = false;
  }
  private renderHome() {
    this.text('REVERSAL / 08', 26, 28, 12, C.dim);
    this.text('逆袭突围', 24, 80, 40);
    this.text('先躲锋芒，再从背后反杀。', 27, 153, 15, C.dim);
    this.rect(24, 223, 342, 231, C.panel, 20);
    for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) this.circle(43 + i * 38, 244 + j * 40, 1, C.edge);
    // The cyan track is where you walked (it keeps moving); the white chord is the flash.
    const track = [{ x: 84, y: 277 }, { x: 64, y: 318 }, { x: 92, y: 398 }, { x: 168, y: 438 }, { x: 250, y: 438 }, { x: 292, y: 379 }];
    this.line(track, C.cyan, 9, 26); this.line(track, C.cyan, 2, 170);
    const path = [{ x: 292, y: 379 }, { x: 84, y: 277 }];
    this.line(path, C.ink, 30, 30); this.line(path, C.ink, 3);
    this.ring(84, 277, 15, C.ink, 2); this.circle(84, 277, 3, C.ink); this.text('轨道尽头', 39, 238, 12, C.ink, 90);
    this.ship(292, 379, false);
    const facing = Math.atan2(-102, -208);
    this.enemyIcon(197, 332, 'armored', 15, facing, true); this.enemyIcon(131, 300, 'chaser', 11, facing);
    const ux = -0.898, uy = -0.441;
    for (const t of [64, 136]) { const x = 292 + ux * t, y = 379 + uy * t; this.line([{ x: x - ux * 7 - uy * 5, y: y - uy * 7 + ux * 5 }, { x, y }, { x: x - ux * 7 + uy * 5, y: y - uy * 7 - ux * 5 }], C.ink, 2); }
    this.rect(143, 391, 108, 32, C.bg, 8); this.text('沿直线贯穿', 149, 391, 14, C.ink, 96, Label.HorizontalAlign.CENTER);
    this.text('移到敌人另一侧 → 直线闪回 → 贯穿', 25, 466, 15, C.ink, 340, Label.HorizontalAlign.CENTER);
    this.text('轨道跟着你移动，闪回沿直线贯穿\n圆圈在轨道尽头，也是闪回的落点', 30, 513, 13, C.dim, 330, Label.HorizontalAlign.CENTER);
    this.button('tutorial', this.profile.tutorialDone ? '重温背击教学' : '先学会反杀   /   实操教学', 24, 580, 342, 48, () => this.beginRun('tutorial'), !this.profile.tutorialDone);
    this.button('expedition', '完整突围   /   约 15 分钟＋', 24, 639, 342, 48, () => this.beginRun('expedition'), this.profile.tutorialDone);
    this.button('drill', '短程挑战   /   约 3 分钟＋', 24, 698, 342, 42, () => this.beginRun('drill'));
    this.text(`最高 ${this.profile.bestScore}   ·   最长 ${clock(this.profile.bestSeconds)}   ·   通关 ${this.profile.wins}`, 25, 741, 12, C.dim, 340, Label.HorizontalAlign.CENTER);
    this.button('audio', this.profile.muted ? '声音：关' : '声音：开', 24, 772, 110, 38, () => { this.profile.muted = !this.profile.muted; this.save(); this.sound('upgrade'); });
    if (this.sidebarReady) this.button('sidebar', '从侧边栏回来', 178, 772, 188, 38, () => { void this.platform.openSidebar().then(r => { if (r !== 'opened') this.message('侧边栏暂不可用，仍可正常游玩'); }); });
    else this.text(this.writable && this.saveOK ? '原创动作生存 · 本地记录' : '存档不可写 · 记录仅本次有效', 145, 775, 11, C.dim, 221, Label.HorizontalAlign.RIGHT);
  }
  private ship(x: number, y: number, invulnerable: boolean) {
    this.circle(x, y, 17, C.cyan, 22); if (invulnerable) this.ring(x, y, 19, C.ink, 2);
    this.fill(C.cyan); this.g.moveTo(this.px(x), this.py(y - 12)); this.g.lineTo(this.px(x + 10), this.py(y + 9)); this.g.lineTo(this.px(x), this.py(y + 4)); this.g.lineTo(this.px(x - 10), this.py(y + 9)); this.g.close(); this.g.fill(); this.circle(x, y, 3, C.bg);
  }
  private enemyIcon(x: number, y: number, kind: string, r: number, facing = 0, rearReady = false) {
    const dx = Math.cos(facing), dy = Math.sin(facing);
    const p = (forward: number, side: number) => ({ x: x + dx * forward - dy * side, y: y + dy * forward + dx * side });
    if (kind === 'chaser') { this.fill(C.danger); const points = [p(r, 0), p(0, r), p(-r, 0), p(0, -r)]; this.g.moveTo(this.px(points[0].x), this.py(points[0].y)); for (const point of points.slice(1)) this.g.lineTo(this.px(point.x), this.py(point.y)); this.g.close(); this.g.fill(); this.circle(x, y, 3, C.bg); }
    else if (kind === 'charger') { this.line([p(-r, -r * .7), p(r, 0), p(-r, r * .7)], C.amber, 5); }
    else if (kind === 'turret') { this.rect(x - r, y - r, r * 2, r * 2, C.violet, 3); this.circle(x, y, 5, C.bg); }
    else if (kind === 'armored') {
      const points = [p(r, -r * .65), p(r, r * .65), p(-r * .5, r), p(-r, 0), p(-r * .5, -r)];
      this.fill(C.amber); this.g.moveTo(this.px(points[0].x), this.py(points[0].y)); for (const point of points.slice(1)) this.g.lineTo(this.px(point.x), this.py(point.y)); this.g.close(); this.g.fill();
      this.line([p(r - 3, -r * .55), p(r - 3, r * .55)], C.ink, 4);
      this.circle(x, y, 5, C.bg); this.line([p(-r * .7, -4), p(-r * .7, 4)], C.cyan, 3);
    }
    else { this.ring(x, y, r, C.danger, 5); this.ring(x, y, r - 7, C.amber, 2); this.rect(x - 6, y - 6, 12, 12, C.ink, 2); }
    // White nose chevron + rear double bar remain readable without colour.
    this.line([p(r + 1, -4), p(r + 6, 0), p(r + 1, 4)], C.ink, 2);
    for (const offset of [r + 4, r + 8]) this.line([p(-offset, -6), p(-offset, 6)], rearReady ? C.amber : C.cyan, rearReady ? 3 : 2);
    if (rearReady) this.ring(x, y, r + 13, C.amber, 2, 200);
  }
  private renderRun() {
    const m = this.model!;
    const ready = m.phase === 'playing' && !m.rewind.active && m.rewind.cooldown <= 0;
    // One straight segment is cheap enough to preview every frame, matching the displayed ray.
    const predicted = ready ? m.previewRewind() : [];
    this.hitPreview = new Set(predicted.map(hit => hit.enemyId));
    this.rearPreview = new Set(predicted.filter(hit => hit.backstab).map(hit => hit.enemyId));
    this.text(m.mode === 'tutorial' ? '实操教学   /   重甲靶场' : `${m.mode === 'drill' ? '短程挑战' : '完整突围'}   /   ${['锈蚀外环', '磁暴回廊', '核心禁区'][m.stage - 1]}`, 16, 25, 13, C.dim, 270);
    this.button('pause', 'Ⅱ', 325, 32, 49, 38, () => { m.pause(); this.resetInput(); }, false, m.phase === 'playing');
    this.text(clock(m.time), 16, 59, 28, C.ink, 130);
    this.text(`击破 ${m.kills}   ·   ${m.score} 分`, 151, 73, 14, C.ink, 210, Label.HorizontalAlign.RIGHT);
    this.text(`装甲 ${Math.ceil(m.player.hp)} / ${m.player.maxHp}`, 17, 112, 12, C.ink, 160);
    this.rect(16, 108, 162, 4, C.edge, 2); this.rect(16, 108, 162 * Math.max(0, m.player.hp / m.player.maxHp), 4, C.blue, 2);
    this.text(`等级 ${m.level}   ·   经验 ${Math.floor(m.xp)} / ${m.xpNext}`, 194, 112, 12, C.ink, 180, Label.HorizontalAlign.RIGHT);
    this.rect(196, 108, 178, 4, C.edge, 2); this.rect(196, 108, 178 * Math.min(1, m.xp / m.xpNext), 4, C.blue, 2);
    this.overlayLabelStart = this.labelCursor;
    const ox = 15, oy = 151;
    this.rect(ox, oy, 360, 500, C.panel, 12);
    for (let i = 0; i < 10; i++) for (let j = 0; j < 13; j++) this.circle(ox + 18 + i * 36, oy + 16 + j * 38, .9, C.edge);
    // Cyan track = the real lookback-window route, always moving with you. Only the white chord attacks.
    const track = m.trail.map(p => ({ x: ox + p.x, y: oy + p.y }));
    this.line(track, C.cyan, 7, 22); this.line(track, C.cyan, 2, 170);
    const path = m.getRewindPath().map(p => ({ x: ox + p.x, y: oy + p.y }));
    const showPath = m.phase !== 'dead' && m.phase !== 'won';
    if (showPath) {
      const anchor = m.rewind.active && path.length ? path[path.length - 1] : { x: ox + m.returnAnchor.x, y: oy + m.returnAnchor.y };
      const available = ready || m.rewind.active;
      if (path.length === 2) {
        const a = path[0], b = path[1], d = Math.hypot(b.x - a.x, b.y - a.y);
        this.line(path, C.ink, m.rewindWidth * 2, available ? 26 : 10);
        this.line(path, C.ink, m.rewind.active ? 5 : 2.5, available ? 235 : 70);
        if (available && d > 40) {
          const dx = (b.x - a.x) / d, dy = (b.y - a.y) / d;
          for (let t = 35; t < d - 15; t += 45) {
            const x = a.x + dx * t, y = a.y + dy * t;
            this.line([{ x: x - dx * 5 - dy * 4, y: y - dy * 5 + dx * 4 }, { x, y }, { x: x - dx * 5 + dy * 4, y: y - dy * 5 - dx * 4 }], C.ink, 2);
          }
        }
      }
      this.ring(anchor.x, anchor.y, 12, C.ink, 2, available ? 255 : 150); this.circle(anchor.x, anchor.y, 3, C.ink, available ? 255 : 150);
    }
    for (const field of m.fields) this.line(field.points.map(p => ({ x: ox + p.x, y: oy + p.y })), C.blue, 7, Math.min(130, field.ttl * 70));
    // Experience beads glow and breathe so they read as loot, unlike plain bullets.
    for (const p of m.pickups) {
      const x = ox + p.x, y = oy + p.y, big = p.value > 1;
      const breathe = Math.sin(m.time * 5 + p.id * 1.7) * .5 + .5;
      // Two soft layers make a falloff; the flat disc, a highlight and a breathing halo.
      this.circle(x, y, (big ? 13 : 11.5) + breathe * 2.5, C.blue, 22);
      this.circle(x, y, (big ? 8 : 6.5) + breathe * 1.5, C.blue, 62);
      this.circle(x, y, big ? 4.4 : 3.4, C.blue);
      this.circle(x - .8, y + .8, 1.3, C.ink, 235);
      const dx = m.player.x - p.x, dy = m.player.y - p.y, d = Math.hypot(dx, dy);
      if (d > 1e-6 && d <= m.magnetRadius) this.line([{ x, y }, { x: x - dx / d * 9, y: y - dy / d * 9 }], C.blue, 2, 130);
      if (p.id === this.xpTagId) {
        // Text y is the top edge: the caption sits under the bead, or above it near the floor.
        const below = y + 41 <= oy + 500;
        this.text('经验', Math.min(ox + 328, Math.max(ox + 4, x - 14)), below ? y + 9 : y - 40, 11, C.ink, 28, Label.HorizontalAlign.CENTER);
      }
    }
    for (const e of m.enemies) {
      if (e.windup > 0) { this.ring(ox + e.x, oy + e.y, e.r + 7 + Math.sin(this.wallTime * 14) * 2, C.amber, 1.5); if (e.kind !== 'chaser') this.line([{ x: ox + e.x, y: oy + e.y }, { x: ox + e.aimX, y: oy + e.aimY }], C.amber, 1, 85); }
      if (this.hitPreview.has(e.id) && !this.rearPreview.has(e.id)) this.ring(ox + e.x, oy + e.y, e.r + 12, C.cyan, 2, 190);
      this.enemyIcon(ox + e.x, oy + e.y, e.kind, e.r, e.facing, this.rearPreview.has(e.id));
      if (e.hp < e.maxHp) { this.rect(ox + e.x - e.r, oy + e.y - e.r - 6, e.r * 2, 3, C.edge); this.rect(ox + e.x - e.r, oy + e.y - e.r - 6, e.r * 2 * Math.max(0, e.hp / e.maxHp), 3, C.danger); }
    }
    for (const b of m.bullets) this.circle(ox + b.x, oy + b.y, b.r, b.enemy ? C.amber : C.ink);
    this.ship(ox + m.player.x, oy + m.player.y, m.player.invulnerable > 0 || m.rewind.active);
    for (const e of this.effects) {
      const progress = 1 - e.life / e.duration, drop = e.kind === 'drop';
      const size = (drop ? 4 : 5) + progress * (e.kind === 'kill' || e.kind === 'backstab' ? 23 : 10);
      const ink = e.kind === 'hurt' ? C.danger : e.kind === 'backstab' ? C.amber : drop ? C.blue : C.cyan;
      this.ring(ox + e.x, oy + e.y, size, ink, 2, Math.floor((1 - progress) * 220));
      if (e.kind === 'kill') for (let i = 0; i < 6; i++) { const angle = i * Math.PI / 3; this.circle(ox + e.x + Math.cos(angle) * size, oy + e.y + Math.sin(angle) * size, 2, C.cyan, Math.floor((1 - progress) * 220)); }
      if (m.mode !== 'tutorial' && (e.kind === 'backstab' || e.kind === 'armored-hit')) {
        const x = Math.min(246, Math.max(20, ox + e.x - 61)), y = Math.max(240, oy + e.y - 38 - progress * 18);
        this.rect(x, y, 124, 27, C.bg, 6, 235); this.text(e.kind === 'backstab' ? `背击 ×${BACKSTAB_MULTIPLIER}  ${Math.round(e.value)}` : `重甲未破  −${Math.round(e.value)}`, x + 3, y - 4, 13, C.ink, 118, Label.HorizontalAlign.CENTER);
      }
    }
    const boss = m.enemies.find(e => e.kind === 'boss');
    if (m.mode === 'tutorial') this.renderTutorial();
    else if (boss) { this.rect(80, 161, 230, 35, C.bg, 8); this.text(`区域守卫   ${Math.ceil(boss.hp)} / ${boss.maxHp}`, 85, 163, 12, C.ink, 220, Label.HorizontalAlign.CENTER); }
    else {
      this.text(m.rewind.cooldown > 0 ? '冷却中 · 轨道仍在跟着你移动' : this.hitPreview.size ? `直线可命中 ${this.hitPreview.size} 个 · 其中背击 ${this.rearPreview.size} 个` : '青色是走过的轨道 · 白色直线闪回轨道尽头', 32, 159, 12, C.ink, 326, Label.HorizontalAlign.CENTER);
      this.text(`守卫抵达 ${clock(m.nextBossIn)}  ·  重甲背击 ${m.armorBreakKills}`, 35, 190, 10, C.dim, 320, Label.HorizontalAlign.CENTER);
    }
    this.renderControls();
    if (m.phase === 'upgrade') this.renderUpgrade();
    if (m.phase === 'paused') this.renderPause();
    if (m.phase === 'dead' || m.phase === 'won') this.renderResult();
  }
  private renderTutorial() {
    const m = this.model!, step = m.tutorialStep;
    const instructions = step === 'move' ? ['01 / 留下轨道', '从侧面绕到靶机上方，青色轨道会跟着你移动。'] : ['02 / 直线闪回', '白色直线穿过靶机，按闪回从背后贯穿。'];
    this.rect(26, 160, 338, 80, C.bg, 10);
    this.text(instructions[0], 37, 162, 16, C.ink, 316, Label.HorizontalAlign.CENTER);
    this.text(instructions[1], 35, 205, 12, C.dim, 320, Label.HorizontalAlign.CENTER);
    const dummy = m.enemies.find(e => e.kind === 'armored');
    if (dummy) {
      this.text(`重甲训练靶 · ${Math.ceil(dummy.hp)} 生命`, 93, 271, 13, C.ink, 204, Label.HorizontalAlign.CENTER);
      this.text('↑ 后侧双杠：背击 72', 95, 294, 11, C.dim, 200, Label.HorizontalAlign.CENTER);
      this.text('↓ 白色箭头：正面 36', 95, 376, 11, C.dim, 200, Label.HorizontalAlign.CENTER);
    }
    this.rect(34, 488, 322, 76, C.bg, 10);
    this.text('青色轨道 = 你走过的路，会一直跟着移动。\n白色直线 = 闪回路线，只有它会切敌。\n站太久轨道会缩短到脚下，重新走一段即可。', 46, 492, 12, C.ink, 298, Label.HorizontalAlign.CENTER);
    this.button('skip-tutorial', '跳过教学，进入短程挑战', 47, 581, 296, 44, () => this.beginRun('drill'));
  }
  private renderControls() {
    const m = this.model!, c = m.rewind.cooldown;
    const sx = this.touchId === null ? 91 : this.stickOrigin.x, sy = this.touchId === null ? 727 : this.stickOrigin.y;
    this.circle(sx, sy, 50, C.panel); this.ring(sx, sy, 50, C.edge, 2); this.ring(sx, sy, 30, C.edge, 1);
    this.circle(sx + this.stick.x * 28, sy + this.stick.y * 28, 21, C.edge); this.circle(sx + this.stick.x * 28, sy + this.stick.y * 28, 6, C.dim);
    this.text('拖动移动', 29, 786, 12, C.dim, 124, Label.HorizontalAlign.CENTER);
    this.circle(303, 728, 52, c <= 0 ? C.cyan : C.panel); this.ring(303, 728, 52, c <= 0 ? C.cyan : C.edge, 2);
    this.text(c > 0 ? c.toFixed(1) : '闪回', 253, 699, c > 0 ? 26 : 23, c <= 0 ? C.bg : C.ink, 100, Label.HorizontalAlign.CENTER);
    this.text(c > 0 ? '冷却中' : m.rewind.active ? '直线贯穿中' : this.rearPreview.size ? `可背击 ×${BACKSTAB_MULTIPLIER}` : this.hitPreview.size ? `可切 ${this.hitPreview.size} 个` : m.getRewindPath().length ? '直线返回' : '轨道太短', 248, 742, 11, c <= 0 ? C.bg : C.dim, 110, Label.HorizontalAlign.CENTER);
    if (m.phase === 'playing') this.buttons.push({ id: 'rewind', x: 246, y: 670, w: 114, h: 114, action: () => this.rewind() });
    this.text(`背击 ${m.backstabCount} 次 · 连击 ${m.bestCombo}`, 157, 786, 12, C.dim, 207, Label.HorizontalAlign.RIGHT);
  }
  private overlay(title: string, subtitle: string) {
    // Labels are separate scene nodes above Graphics: hide arena text explicitly.
    for (let i = this.overlayLabelStart; i < this.labelCursor; i++) this.labels[i].node.active = false;
    this.buttons = []; this.rect(15, 151, 360, 500, C.bg, 12, 245);
    this.text(title, 35, 191, 28, C.ink, 320, Label.HorizontalAlign.CENTER);
    this.text(subtitle, 35, 244, 13, C.dim, 320, Label.HorizontalAlign.CENTER);
  }
  private renderUpgrade() {
    const m = this.model!;
    this.overlay('改装机会', `等级 ${m.level}  ·  三选一，战斗已暂停`);
    m.choices.forEach((id, i) => {
      const u = UPGRADES.find(x => x.id === id)!; const y = 299 + i * 101;
      this.rect(32, y, 326, 86, C.panel, 12); this.rect(32, y + 14, 3, 58, C.cyan, 1);
      this.text(u.name, 49, y + 4, 18, C.ink, 294); this.text(u.description, 49, y + 39, 12, C.dim, 290);
      this.buttons.push({ id: `upgrade-${id}`, x: 32, y, w: 326, h: 86, action: () => { if (m.chooseUpgrade(id)) { this.sound('upgrade'); this.resetInput(); this.render(); } } });
    });
  }
  private renderPause() {
    if (this.exitConfirmation) {
      this.overlay('结束这次突围？', '本局进度不会续关，已有最高记录会保存。');
      this.button('keep-playing', '继续这局', 46, 345, 298, 56, () => { this.exitConfirmation = false; }, true);
      this.button('confirm-home', '确认结束，返回基地', 46, 423, 298, 48, () => this.home()); return;
    }
    this.overlay('暂时停靠', '战斗已暂停 · 继续后才会计时');
    this.button('resume', '继续突围', 46, 329, 298, 56, () => { if (this.visible) { this.model!.resume(); this.resetInput(); } }, true);
    this.button('audio', this.profile.muted ? '开启音效' : '关闭音效', 46, 403, 298, 48, () => { this.profile.muted = !this.profile.muted; this.save(); });
    this.button('home', '结束本局，返回基地', 46, 470, 298, 48, () => { this.exitConfirmation = true; });
    this.text('青色轨道跟着你移动，圆圈在轨道尽头。\n按下闪回：沿白色直线冲向圆圈。\n电脑 WASD 移动 / 空格闪回', 45, 546, 12, C.dim, 300, Label.HorizontalAlign.CENTER);
  }
  private renderResult() {
    const m = this.model!, won = m.phase === 'won';
    if (m.mode === 'tutorial') {
      this.overlay('反杀，学会了！', '正面 36 打不死，背击 72 一击破甲。');
      this.text('让敌人落在你和返回点之间，\n直线贯穿，不用再记住弯路。', 43, 302, 16, C.ink, 304, Label.HorizontalAlign.CENTER);
      this.button('drill', '进入短程挑战', 39, 410, 312, 54, () => this.beginRun('drill'), true);
      this.button('restart', '再练一次', 39, 479, 312, 48, () => this.beginRun('tutorial'));
      this.button('home', '返回基地', 39, 542, 312, 48, () => this.home());
      this.text('教学不计成绩、不发奖励、无需广告。', 45, 603, 12, C.dim, 300, Label.HorizontalAlign.CENTER); return;
    }
    this.overlay(won ? '突围成功' : '信号中断', won ? '三个区域已清空，你找到了回来的路。' : m.deathReason || '回线仍在。下一次，换一种走法。');
    this.text(`${m.score}`, 45, 290, 42, C.ink, 300, Label.HorizontalAlign.CENTER);
    this.text(`${clock(m.time)}  ·  击破 ${m.kills}  ·  最长连击 ${m.bestCombo}`, 40, 359, 14, C.dim, 310, Label.HorizontalAlign.CENTER);
    if (!won && !m.reviveUsed) {
      this.button('revive', this.adPending ? '等待广告结果…' : this.platform.video.available ? '看广告复活 · 每局一次' : '广告复活暂不可用', 36, 415, 318, 52, () => { void this.revive(); }, true, !this.adPending && this.platform.video.available);
      this.text('完整观看后恢复 60% 装甲，保留本局改装', 40, 473, 12, C.dim, 310, Label.HorizontalAlign.CENTER);
    } else this.text(won ? '下一次试试另一条改装路线。' : '本局复活已用完 · 挑战不会扣体力', 40, 429, 13, C.dim, 310, Label.HorizontalAlign.CENTER);
    this.button('restart', '再来一局 · 免费', 36, 517, 318, 52, () => this.beginRun(m.mode), won || m.reviveUsed);
    this.button('home', '返回基地', 36, 582, 318, 43, () => this.home());
  }
  getSnapshot() {
    const m = this.model;
    return { phase: m?.phase ?? 'home', mode: m?.mode, time: m?.time ?? 0, stage: m?.stage ?? 0, player: m ? { ...m.player } : null,
      kills: m?.kills ?? 0, score: m?.score ?? 0, level: m?.level ?? 0, choices: m ? [...m.choices] : [],
      backstabCount: m?.backstabCount ?? 0, armorBreakKills: m?.armorBreakKills ?? 0, preview: m?.previewRewind() ?? [], effects: this.effects.map(e => ({ ...e })),
      tutorialStep: m?.tutorialStep, tutorialHits: m?.tutorialHits ?? 0, nextBossIn: m?.nextBossIn ?? 0, upgrades: { ...m?.upgrades },
      tutorialDone: this.profile.tutorialDone, exitConfirmation: this.exitConfirmation,
      title: '逆袭突围', skillName: '闪回', backstabMultiplier: BACKSTAB_MULTIPLIER,
      rewind: m ? { ...m.rewind, count: m.rewindCount } : null, trail: m?.trail.map(p => ({ ...p })) ?? [],
      returnAnchor: m ? { ...m.returnAnchor } : null, returnAgeSeconds: m?.returnAgeSeconds ?? 0, lookbackSeconds: REWIND_LOOKBACK_SECONDS, attackPath: m?.getRewindPath() ?? [], hitPreview: [...this.hitPreview],
      enemies: m?.enemies.map(e => ({ ...e })) ?? [], bullets: m?.bullets.map(b => ({ ...b })) ?? [], pickups: m?.pickups.map(p => ({ ...p })) ?? [],
      xp: m?.xp ?? 0, xpNext: m?.xpNext ?? 0, magnetRadius: m?.magnetRadius ?? 0, xpTagId: this.xpTagId,
      reviveUsed: m?.reviveUsed ?? false, adAvailable: this.platform?.video.available ?? false, adPending: this.adPending,
      profile: { ...this.profile }, storageWritable: this.writable && this.saveOK, visible: this.visible, joystick: { ...this.stick },
      buttons: this.buttons.map(({ id, x, y, w, h }) => ({ id, x: 195 + (x - 195) * this.layoutScale, y: this.layoutOffset + y * this.layoutScale, w: w * this.layoutScale, h: h * this.layoutScale })),
      arena: { x: 195 + (15 - 195) * this.layoutScale, y: this.layoutOffset + 151 * this.layoutScale, scale: this.layoutScale },
      build: 'returnline-0.8.0', notice: this.noticeUntil > this.wallTime ? this.notice : '', noticeShown: this.noticeDrawn };
  }
}
