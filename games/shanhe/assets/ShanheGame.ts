import {
  _decorator, Component, Node, UITransform, Graphics, Label, Color,
  input, Input, EventTouch, EventMouse, view, ResolutionPolicy, game, Game, sys,
} from 'cc';
import {
  RESOURCE_KEYS, BUILDINGS, UNITS, REGIONS, SITES, newGame, income, capacity,
  armySize, armyCapacity, power, buildingCost, build, recruit, endDay, pacify,
  canAttack, forecast, attack, decodeSave, encodeSave, buildReason, recruitReason,
  attackReason, pacifyCost,
} from './Rules';
import type { State, Resources } from './Rules';

const { ccclass } = _decorator;
const W = 780, H = 1688;
const SAVE = 'shanhe.campaign.v1';
const C = {
  bg: '#f1ebdd', paper: '#fffaf0', ink: '#263c35', muted: '#697568', line: '#d8d1bd',
  green: '#315f4c', owned: '#1c8449', deep: '#173e34', mint: '#dce8d7', gold: '#be9855', light: '#f7f2e6',
  red: '#a74838', sand: '#e4d8ba', grass: '#b5c5a0', hill: '#759578', river: '#8eb8b4',
};
const RESOURCE_NAMES: Record<string, string> = { food: '粮食', wood: '木材', stone: '石料', iron: '铁锭', gold: '银两' };
const KIND_NAMES: Record<string, string> = { bandit: '山寨', village: '村镇', mine: '矿区', pass: '关隘', city: '州城', fort: '要塞', capital: '帝都' };
const TACTICS = [{ id: 'steady', name: '稳扎稳打', note: '均衡推进' }, { id: 'assault', name: '正面强攻', note: '高攻高损' }, { id: 'ambush', name: '迂回奇袭', note: '骑兵机动' }] as const;
type Tactic = typeof TACTICS[number]['id'];
type Tab = 'home' | 'world' | 'army' | 'chronicle';
type Hit = { id: string; x: number; y: number; w: number; h: number; run: () => void; enabled: boolean };
const f = (n: number) => Math.floor(n).toLocaleString('en-US');
const short = (n: number) => n >= 10000 ? `${(n / 1000).toFixed(1)}k` : f(n);

@ccclass('ShanheGame')
export class ShanheGame extends Component {
  private state: State = newGame();
  private tab: Tab = 'home';
  private selected = 'farm';
  private region = 0;
  private siteId = 'r1-bandit';
  private tactic: Tactic = 'steady';
  private hits: Hit[] = [];
  private root!: Node;
  private layer!: Node;
  private g!: Graphics;
  private toast = '';
  private toastTime = 0;
  private paused = false;
  private auto = false;
  private clock = 0;
  private modal: '' | 'help' | 'reset' | 'result' | 'victory' = '';
  private busy: null | { siteId: string; tactic: Tactic; elapsed: number } = null;
  private repaintClock = 0;
  private lastTouch = 0;
  private saveError = '';
  private unreadable = false;
  private ready = false;
  private browserSuspend = () => this.hide();
  private browserVisibility = () => { if (document.hidden) this.hide(); };

  onLoad() {
    view.setDesignResolutionSize(W, H, ResolutionPolicy.SHOW_ALL);
    try {
      const raw = sys.localStorage.getItem(SAVE);
      if (raw !== null) this.state = decodeSave(raw);
    } catch {
      this.unreadable = true;
      this.saveError = '旧存档无法读取，已保留原文；当前为临时游玩。';
    }
    input.on(Input.EventType.TOUCH_END, this.touch, this);
    input.on(Input.EventType.MOUSE_UP, this.mouse, this);
    game.on(Game.EVENT_HIDE, this.hide, this);
    if (sys.isBrowser && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.browserVisibility);
      document.addEventListener('freeze', this.browserSuspend);
      window.addEventListener('pagehide', this.browserSuspend);
    }
    this.ready = true;
    this.render();
  }
  onDestroy() {
    input.off(Input.EventType.TOUCH_END, this.touch, this);
    input.off(Input.EventType.MOUSE_UP, this.mouse, this);
    game.off(Game.EVENT_HIDE, this.hide, this);
    if (sys.isBrowser && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.browserVisibility);
      document.removeEventListener('freeze', this.browserSuspend);
      window.removeEventListener('pagehide', this.browserSuspend);
    }
  }
  private hide() { this.paused = true; this.clock = 0; this.persist(); this.render(); }
  private touch(e: EventTouch) { this.lastTouch = Date.now(); const p = e.getUILocation(); this.click(p.x, p.y); }
  private mouse(e: EventMouse) { if (Date.now() - this.lastTouch < 600 || e.getButton() !== 0) return; const p = e.getUILocation(); this.click(p.x, p.y); }
  private click(x: number, y: number) {
    // getUILocation already accounts for the viewport/SHOW_ALL scale and uses
    // design-space coordinates from the lower-left, not world coordinates.
    const px = x, py = H - y;
    const hit = [...this.hits].reverse().find(h => px >= h.x && px <= h.x + h.w && py >= h.y && py <= h.y + h.h);
    if (hit?.enabled) hit.run();
  }
  update(dt: number) {
    if (!this.ready) return;
    if (this.toastTime > 0) { this.toastTime -= dt; if (this.toastTime <= 0) { this.toast = ''; this.render(); } }
    if (this.paused || this.modal) return;
    if (this.busy) {
      this.busy.elapsed += Math.min(dt, 0.1);
      this.repaintClock += dt;
      if (this.busy.elapsed >= 1.7) {
        const battle = this.busy;
        this.busy = null;
        const result = attack(this.state, battle.siteId, battle.tactic);
        if (!result.ok) this.notice(result.message);
        else { this.persist(); this.modal = this.state.won ? 'victory' : 'result'; this.render(); }
      } else if (this.repaintClock > 0.16) { this.repaintClock = 0; this.render(); }
    } else if (this.auto) {
      this.clock += Math.min(dt, 0.1);
      if (this.clock >= 2.5) { this.clock = 0; this.doAction(() => endDay(this.state), false); }
    }
  }
  private persist() {
    if (this.unreadable) return;
    try { sys.localStorage.setItem(SAVE, encodeSave(this.state)); this.saveError = ''; }
    catch { this.saveError = '存档写入失败，请勿关闭页面；进度仍在当前会话。'; }
  }
  private notice(message: string) { this.toast = message; this.toastTime = 3.5; this.render(); }
  private doAction(action: () => { ok: boolean; message: string }, notify = true) {
    if (this.busy || this.paused) return;
    const result = action();
    if (result.ok) this.persist();
    if (notify || !result.ok) { this.toast = result.message; this.toastTime = 3.5; }
    this.render();
  }
  private switchTab(tab: Tab) { if (this.busy) return; this.tab = tab; this.render(); }
  private color(value: string) { return new Color().fromHEX(value); }
  private makeLayer(name: string) {
    this.layer = new Node(name); this.layer.layer = this.node.layer; this.root.addChild(this.layer);
    const n = new Node('Ink'); n.layer = this.node.layer; this.layer.addChild(n); this.g = n.addComponent(Graphics);
  }
  private rect(x: number, y: number, w: number, h: number, fill: string, radius = 0, stroke?: string) {
    this.g.fillColor = this.color(fill);
    if (radius) this.g.roundRect(x - W / 2, H / 2 - y - h, w, h, radius);
    else this.g.rect(x - W / 2, H / 2 - y - h, w, h);
    this.g.fill();
    if (stroke) { this.g.strokeColor = this.color(stroke); this.g.lineWidth = 2; this.g.stroke(); }
  }
  private poly(points: number[][], fill: string) {
    this.g.fillColor = this.color(fill);
    points.forEach(([x, y], i) => i ? this.g.lineTo(x - W / 2, H / 2 - y) : this.g.moveTo(x - W / 2, H / 2 - y));
    this.g.close(); this.g.fill();
  }
  private line(points: number[][], color: string, width = 2) {
    this.g.strokeColor = this.color(color); this.g.lineWidth = width;
    points.forEach(([x, y], i) => i ? this.g.lineTo(x - W / 2, H / 2 - y) : this.g.moveTo(x - W / 2, H / 2 - y));
    this.g.stroke();
  }
  private circle(x: number, y: number, r: number, fill: string, stroke?: string) {
    this.g.fillColor = this.color(fill); this.g.circle(x - W / 2, H / 2 - y, r); this.g.fill();
    if (stroke) { this.g.strokeColor = this.color(stroke); this.g.lineWidth = 3; this.g.stroke(); }
  }
  private text(str: string, x: number, y: number, size = 24, color = C.ink, w = 680, align: 'left' | 'center' | 'right' = 'left', h = size * 1.5, bold = false) {
    const n = new Node('Text'); n.layer = this.node.layer; this.layer.addChild(n);
    n.setPosition(x - W / 2 + w / 2, H / 2 - y - h / 2);
    n.addComponent(UITransform).setContentSize(w, h);
    const l = n.addComponent(Label); l.string = str; l.fontSize = size; l.lineHeight = Math.ceil(size * 1.4);
    l.fontFamily = 'sans-serif'; l.useSystemFont = true; l.color = this.color(color); l.isBold = bold;
    l.horizontalAlign = align === 'center' ? Label.HorizontalAlign.CENTER : align === 'right' ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.LEFT;
    l.verticalAlign = Label.VerticalAlign.CENTER; l.overflow = Label.Overflow.SHRINK; l.enableWrapText = true;
    return l;
  }
  private button(id: string, label: string, x: number, y: number, w: number, h: number, run: () => void, style: 'primary' | 'secondary' | 'danger' | 'plain' = 'secondary', enabled = true) {
    const fill = !enabled ? '#deded3' : style === 'primary' ? C.green : style === 'danger' ? C.red : style === 'plain' ? C.light : C.paper;
    this.rect(x, y, w, h, fill, 12, style === 'secondary' ? C.line : undefined);
    this.text(label, x + 8, y + 2, 24, enabled && (style === 'primary' || style === 'danger') ? C.paper : C.ink, w - 16, 'center', h - 4, style === 'primary');
    this.hits.push({ id, x, y, w, h, run, enabled });
  }
  private hit(id: string, x: number, y: number, w: number, h: number, run: () => void) { this.hits.push({ id, x, y, w, h, run, enabled: true }); }
  private costs(cost: Partial<Resources>) { return RESOURCE_KEYS.filter(k => cost[k]).map(k => `${RESOURCE_NAMES[k]} ${f(cost[k]!)}`).join(' · '); }
  private render() {
    if (!this.ready) return;
    if (this.root) { this.root.active = false; this.root.destroy(); }
    this.root = new Node('ShanheUI'); this.root.layer = this.node.layer; this.node.addChild(this.root);
    this.hits = []; this.makeLayer('Page'); this.rect(0, 0, W, H, C.bg);
    this.header();
    if (this.tab === 'home') this.home();
    else if (this.tab === 'world') this.world();
    else if (this.tab === 'army') this.army();
    else this.chronicle();
    this.footer();
    if (this.saveError) { this.rect(20, 1384, 740, 58, '#f4dfc7', 10); this.text(this.saveError, 34, 1390, 22, C.ink, 712, 'left', 44); }
    if (this.toast && !this.modal && !this.paused) {
      this.makeLayer('Notice'); this.rect(32, 1320, 716, 68, C.deep, 12); this.text(this.toast, 48, 1326, 23, C.paper, 684, 'center', 56);
    }
    if (this.busy && !this.paused) this.battleOverlay();
    if (this.modal || this.paused) this.dialog();
  }
  private header() {
    this.rect(0, 0, W, 158, C.deep);
    this.rect(30, 32, 58, 72, C.red, 4);
    this.text('山\n河', 37, 36, 22, C.paper, 44, 'center', 62, true);
    this.text('山河起业', 108, 29, 40, C.paper, 300, 'left', 60, true);
    this.text('一村烟火，万里山河', 110, 91, 21, '#c5d2bd', 350);
    this.text(`开元 ${this.state.day} 日`, 515, 37, 25, C.paper, 220, 'right');
    this.text(`领地 ${Object.keys(this.state.owned).length} / 42`, 515, 80, 22, '#c5d2bd', 220, 'right');
    const daily = income(this.state);
    RESOURCE_KEYS.forEach((key, i) => {
      const x = 20 + i * 150;
      this.rect(x, 176, 140, 100, C.paper, 10);
      this.resourceIcon(key, x + 17, 195);
      this.text(RESOURCE_NAMES[key], x + 40, 187, 21, C.muted, 90);
      this.text(short(this.state.resources[key]), x + 12, 217, 31, C.ink, 118, 'center', 40, true);
      this.text(`${daily[key] >= 0 ? '+' : ''}${f(daily[key])}/日`, x + 5, 256, 18, C.muted, 130, 'center', 25);
    });
  }
  private resourceIcon(key: string, x: number, y: number) {
    if (key === 'food') { this.line([[x, y + 17], [x + 7, y - 3]], C.gold, 3); for (let i = 0; i < 3; i++) this.poly([[x + 4, y + i * 5], [x - 3, y - 5 + i * 5], [x - 4, y + 3 + i * 5]], C.gold); }
    else if (key === 'wood') { this.poly([[x, y - 7], [x - 10, y + 11], [x + 10, y + 11]], C.green); this.rect(x - 2, y + 9, 4, 10, '#907d55'); }
    else if (key === 'gold') { this.circle(x, y + 5, 10, C.gold); this.rect(x - 3, y + 2, 6, 6, C.paper); }
    else this.poly([[x - 10, y + 12], [x - 7, y - 2], [x + 4, y - 7], [x + 12, y + 10]], key === 'iron' ? '#647c7c' : '#a7a996');
  }
  private section(title: string, subtitle: string) { this.text(title, 30, 306, 34, C.ink, 390, 'left', 48, true); this.text(subtitle, 30, 358, 22, C.muted, 720); }
  private objective() {
    const owned = Object.keys(this.state.owned).length;
    if (this.state.won) return '山河一统 · 继续建设你的帝国';
    if (this.state.buildings.farm < 2) return '初建家园：升级农田，让军粮供应更充足';
    if (owned === 0) return '初次出征：招募乡勇，攻下青岚州第一座山寨';
    if (!this.state.owned['r1-city']) return '立足青岚：沿商道推进，拿下第一座州城';
    return `逐鹿六州：已占领 ${owned} 处据点，向帝都推进`;
  }
  private home() {
    this.section('青禾村', `议事厅 ${this.state.buildings.hall} 级  /  ${['初聚烟火', '村落渐兴', '商旅云集', '城郭初成', '一方重镇', '王业之基', '山河都府'][Math.min(6, this.state.buildings.hall - 1)]}`);
    this.button('help', '玩法', 638, 306, 110, 56, () => { this.modal = 'help'; this.render(); }, 'plain');
    this.village();
    this.text(this.objective(), 32, 916, 23, C.green, 716, 'left', 50, true);
    const b = BUILDINGS.find(item => item.id === this.selected)!;
    const level = this.state.buildings[b.id];
    this.rect(24, 982, 732, 330, C.paper, 16);
    this.text(`${b.name}  Lv.${level}`, 48, 1002, 31, C.ink, 620, 'left', 45, true);
    this.text(b.description, 48, 1054, 24, C.muted, 680, 'left', 65);
    this.text(level >= b.maxLevel ? '已达当前最高等级' : this.costs(buildingCost(this.state, b.id)), 48, 1130, 23, C.ink, 680, 'left', 46);
    const reason = buildReason(this.state, b.id);
    this.text(this.state.construction ? `施工中：${BUILDINGS.find(item => item.id === this.state.construction!.id)?.name} · 剩余 ${this.state.construction.remaining} 日` : `工匠待命 · ${reason || '资源充足，可开工'}`, 48, 1180, 21, C.muted, 680, 'left', 42);
    this.button('build', level ? `升级${b.name}` : `修建${b.name}`, 48, 1230, 684, 62, () => this.doAction(() => build(this.state, b.id)), 'primary', !reason && !this.paused);
  }
  private village() {
    this.rect(24, 410, 732, 492, '#dce2c8', 20);
    this.poly([[24, 500], [24, 430], [70, 410], [150, 454], [255, 418], [348, 470], [450, 413], [550, 455], [650, 415], [756, 445], [756, 535]], '#c2cfb0');
    this.poly([[24, 493], [95, 455], [177, 497], [246, 465], [320, 511], [425, 460], [520, 496], [612, 449], [756, 501], [756, 550], [24, 550]], '#a0b695');
    this.line([[714, 480], [675, 540], [716, 605], [676, 672], [720, 735], [700, 804], [741, 901]], C.river, 32);
    this.line([[711, 480], [672, 540], [713, 605], [673, 672], [717, 735], [697, 804], [738, 901]], '#b6d4c9', 3);
    this.line([[70, 871], [130, 810], [330, 810], [540, 730], [500, 590], [330, 520]], '#ded0ad', 30);
    this.line([[110, 583], [610, 583]], '#ded0ad', 17);
    this.line([[105, 716], [609, 716]], '#ded0ad', 18);
    for (let i = 0; i < 18; i++) { const x = 42 + (i * 107 % 690), y = i < 9 ? 456 + i % 3 * 14 : 858 + i % 3 * 8; this.tree(x, y, 0.75 + (i % 3) * 0.15); }
    BUILDINGS.forEach((b, i) => {
      const x = 125 + i % 4 * 162, y = 535 + Math.floor(i / 4) * 130;
      const level = this.state.buildings[b.id];
      if (this.selected === b.id) { this.g.fillColor = this.color('#f2ebc9'); this.g.ellipse(x - W / 2, H / 2 - y - 10, 69, 38); this.g.fill(); }
      this.house(x, y, b.id, level, this.selected === b.id);
      this.rect(x - 65, y + 37, 130, 30, level ? C.paper : '#e6e6d5', 6);
      this.text(`${b.name}${level ? ` ${level}` : ' ＋'}`, x - 64, y + 37, 19, C.ink, 128, 'center', 29);
      this.hit(`building:${b.id}`, x - 73, y - 53, 146, 123, () => { this.selected = b.id; this.render(); });
    });
    this.text('点选建筑 · 安排建设', 46, 420, 19, C.deep, 300);
    this.flag(645, 853, true);
    for (const [x, y] of [[259, 591], [445, 725], [367, 810]]) { this.circle(x, y - 8, 4, '#ac7a57'); this.rect(x - 4, y - 3, 8, 12, C.red, 3); }
  }
  private tree(x: number, y: number, scale = 1) {
    this.rect(x - 2 * scale, y, 4 * scale, 12 * scale, '#817852');
    this.poly([[x, y - 25 * scale], [x - 14 * scale, y + 4 * scale], [x + 14 * scale, y + 4 * scale]], C.hill);
    this.poly([[x, y - 25 * scale], [x, y + 4 * scale], [x + 14 * scale, y + 4 * scale]], '#5e8167');
  }
  private flag(x: number, y: number, own: boolean) { this.line([[x, y], [x, y - 55]], '#675d49', 3); this.poly([[x + 1, y - 55], [x + 29, y - 49], [x + 20, y - 32], [x + 1, y - 36]], own ? C.owned : C.red); }
  private house(x: number, y: number, kind: string, level: number, selected = false) {
    this.g.fillColor = this.color('#9ba785'); this.g.ellipse(x - W / 2 + 5, H / 2 - y - 20, 40, 12); this.g.fill();
    if (!level) {
      this.rect(x - 30, y - 8, 60, 26, '#c6cbb1', 5, '#a0aa8e');
      this.line([[x - 25, y + 16], [x - 25, y - 12]], '#8b9279', 3); this.line([[x + 25, y + 16], [x + 25, y - 12]], '#8b9279', 3);
      this.text('+', x - 16, y - 25, 34, '#6f7e64', 32, 'center', 40); return;
    }
    if (kind === 'farm') {
      this.poly([[x - 47, y], [x + 16, y - 23], [x + 49, y + 12], [x - 18, y + 30]], '#af9462');
      for (let i = 0; i < 6; i++) this.line([[x - 36 + i * 11, y + 2 - i * 4], [x - 13 + i * 11, y + 24 - i * 4]], '#dbbd6a', 5);
      this.rect(x - 4, y - 33, 6, 26, '#836d4b'); this.line([[x - 13, y - 25], [x + 12, y - 25]], '#836d4b', 3); return;
    }
    if (kind === 'quarry' || kind === 'mine') {
      this.poly([[x - 44, y + 20], [x - 23, y - 32], [x + 16, y - 43], [x + 44, y + 20]], kind === 'mine' ? '#84918b' : '#a6a897');
      this.poly([[x - 23, y - 32], [x - 2, y - 8], [x + 16, y - 43], [x + 44, y + 20], [x + 4, y + 20]], '#77877c');
      this.rect(x - 11, y - 3, 24, 23, C.deep, 8); this.line([[x - 18, y + 21], [x - 18, y - 10], [x + 20, y - 10], [x + 20, y + 21]], '#b3976a', 5); return;
    }
    const tall = kind === 'hall' || kind === 'warehouse';
    const roof = kind === 'barracks' || kind === 'archery' || kind === 'workshop' ? C.red : '#547665';
    this.rect(x - 29, y - 13 - (tall ? 13 : 0), 58, 40 + (tall ? 13 : 0), '#f2e7c8', 2);
    this.poly([[x + 11, y - 13], [x + 29, y - 13], [x + 29, y + 27], [x + 11, y + 27]], '#d2c4a2');
    this.poly([[x - 41, y - 13 - (tall ? 13 : 0)], [x, y - 43 - (tall ? 13 : 0)], [x + 41, y - 13 - (tall ? 13 : 0)], [x + 31, y - 8 - (tall ? 13 : 0)], [x - 31, y - 8 - (tall ? 13 : 0)]], roof);
    this.line([[x - 35, y - 14 - (tall ? 13 : 0)], [x + 35, y - 14 - (tall ? 13 : 0)]], '#304e43', 3);
    this.rect(x - 8, y + 4, 16, 23, '#6c735b', 2); this.rect(x - 23, y - 3, 10, 10, '#aeb995', 1);
    if (level > 2) { this.rect(x - 36, y + 24, 72, 8, '#a6a68c', 2); this.flag(x + 30, y + 5, true); }
    if (kind === 'lumber') { this.tree(x - 37, y - 12, 0.9); this.line([[x + 31, y + 23], [x + 52, y + 15]], '#99754c', 8); }
    if (kind === 'stable') { this.rect(x + 28, y + 7, 27, 11, '#947450', 5); this.rect(x + 46, y - 2, 7, 18, '#947450', 3); this.line([[x + 32, y + 15], [x + 29, y + 28]], '#735b40', 3); }
    if (kind === 'archery') { this.circle(x + 39, y + 9, 13, '#f4e6c2', C.red); this.circle(x + 39, y + 9, 5, C.red); }
    if (selected) this.circle(x, y - (tall ? 70 : 57), 5, C.gold);
  }
  private world() {
    this.section('天下舆图', '沿路拓土，因地制宜。每一座城，都是新的根基。');
    REGIONS.forEach((r, i) => {
      const x = 24 + i % 3 * 246, y = 412 + Math.floor(i / 3) * 74;
      const count = SITES.filter(s => s.region === i && this.state.owned[s.id] !== undefined).length;
      this.button(`region:${i}`, `${r.name}  ${count}/7`, x, y, 234, 62, () => { this.region = i; this.siteId = SITES.find(s => s.region === i)!.id; this.render(); }, this.region === i ? 'primary' : 'secondary');
    });
    this.regionMap();
    const site = SITES.find(s => s.id === this.siteId)!;
    const own = this.state.owned[site.id] !== undefined;
    this.rect(24, 1056, 732, 268, C.paper, 16);
    this.text(`${site.name} · ${KIND_NAMES[site.kind]}`, 46, 1072, 30, C.ink, 680, 'left', 44, true);
    if (own) {
      this.text(`已归附  /  治安 ${this.state.owned[site.id]}%`, 46, 1120, 24, C.green, 650);
      this.text(site.description, 46, 1160, 22, C.muted, 680, 'left', 48);
      this.text(`属地收入已计入每日产出 · 安抚需 ${f(pacifyCost(this.state, site.id))} 银`, 46, 1211, 21, C.muted, 670);
      this.button('pacify', '安抚百姓 · 提升治安', 46, 1250, 688, 56, () => this.doAction(() => pacify(this.state, site.id)), 'primary', this.state.owned[site.id] < 100);
    } else {
      const est = forecast(this.state, site.id, this.tactic);
      this.text(`我军 ${f(est.attack)}  /  守军 ${f(est.defense)}  /  军粮 ${f(est.food)}`, 46, 1122, 23, C.ink, 680);
      TACTICS.forEach((t, i) => this.button(`tactic:${t.id}`, t.name, 46 + i * 232, 1170, 220, 50, () => { this.tactic = t.id; this.render(); }, this.tactic === t.id ? 'primary' : 'secondary'));
      const reason = attackReason(this.state, site.id, this.tactic);
      const risk = est.ratio >= 1.3 ? '优势明显' : est.ratio >= 1 ? '可胜，仍有伤亡' : '兵力不足，可能战败';
      this.text(reason || `${risk} · ${site.description}`, 46, 1227, 20, C.muted, 680, 'left', 32);
      this.button('attack', '出兵征讨', 46, 1266, 688, 48, () => { this.busy = { siteId: site.id, tactic: this.tactic, elapsed: 0 }; this.clock = 0; this.render(); }, 'danger', !reason);
    }
  }
  private regionMap() {
    const x0 = 24, y0 = 576, width = 732, height = 452;
    this.rect(x0, y0, width, height, '#e0e3c9', 16);
    for (let i = 0; i < 6; i++) {
      const x = 65 + i * 123;
      this.poly([[x - 55, 755], [x + 5, 616 + i % 2 * 22], [x + 78, 755]], '#c0cbb1');
      this.poly([[x + 5, 616 + i % 2 * 22], [x + 32, 755], [x + 78, 755]], '#aaba9c');
    }
    this.line([[48, 783], [150, 797], [285, 749], [410, 790], [535, 883], [718, 894], [756, 933]], C.river, 22);
    this.line([[48, 781], [150, 795], [285, 747], [410, 788], [535, 881], [718, 892]], '#c2d9c6', 3);
    for (let i = 0; i < 24; i++) this.tree(50 + i * 139 % 676, 634 + i * 63 % 363, 0.6);
    const sites = SITES.filter(s => s.region === this.region);
    const xy = (s: typeof sites[number]) => [80 + s.x * 620, 657 + s.y * 283];
    for (const site of sites) for (const neighbor of site.neighbors) {
      const other = sites.find(s => s.id === neighbor); if (!other || site.id > other.id) continue;
      this.line([xy(site), xy(other)], '#c6b58d', 10); this.line([xy(site), xy(other)], '#eee3c7', 4);
    }
    this.text(REGIONS[this.region].description, 44, 590, 20, C.deep, 660, 'left', 40);
    for (const site of sites) {
      const [x, y] = xy(site), own = this.state.owned[site.id] !== undefined, available = canAttack(this.state, site.id);
      if (site.id === this.siteId) this.circle(x, y - 7, 42, '#f9f0cc', C.gold);
      if (['city', 'capital', 'fort', 'pass'].includes(site.kind)) this.castle(x, y, own, site.kind === 'capital');
      else if (site.kind === 'mine') this.house(x, y, 'mine', 1);
      else if (site.kind === 'village') this.house(x, y, 'homes', 1);
      else { this.poly([[x - 31, y + 13], [x, y - 33], [x + 31, y + 13]], '#9d7950'); this.poly([[x - 9, y + 13], [x, y - 12], [x + 10, y + 13]], '#4f5541'); this.flag(x + 27, y + 10, own); }
      this.rect(x - 73, y + 28, 146, 50, C.paper, 7, site.id === this.siteId ? C.gold : undefined);
      this.text(site.name, x - 70, y + 27, 21, C.ink, 140, 'center', 28, true);
      this.text(own ? '✓ 已归附' : available ? `可征讨 · ${site.power}` : `未通路 · ${site.power}`, x - 70, y + 53, 17, C.muted, 140, 'center', 24);
      this.hit(`site:${site.id}`, x - 73, y - 42, 146, 121, () => { this.siteId = site.id; this.render(); });
    }
    this.text('✓ 已归附     旗帜：敌军据点     浅色道路：进军路线', 42, 996, 18, C.ink, 700, 'center', 27);
  }
  private castle(x: number, y: number, own: boolean, capital = false) {
    this.rect(x - 34, y - 12, 68, 33, '#b8baa4', 2);
    this.rect(x - 41, y - 29, 19, 51, '#d8d5bc', 2); this.rect(x + 23, y - 29, 19, 51, '#d8d5bc', 2);
    for (let i = 0; i < 5; i++) this.rect(x - 35 + i * 15, y - 20, 9, 10, '#d8d5bc');
    this.rect(x - 10, y + 1, 20, 21, C.deep, 8);
    this.poly([[x - 45, y - 29], [x - 32, y - 42], [x - 18, y - 29]], own ? C.owned : C.red);
    this.poly([[x + 19, y - 29], [x + 32, y - 42], [x + 46, y - 29]], own ? C.owned : C.red);
    if (capital) { this.rect(x - 13, y - 42, 26, 31, '#e4d5b1'); this.poly([[x - 23, y - 42], [x, y - 61], [x + 23, y - 42]], C.gold); }
    this.flag(x + 4, y - 14, own);
  }
  private army() {
    this.section('整军经武', '乡勇守土，弓骑破阵，器械攻城。先备粮，再出征。');
    this.rect(24, 412, 732, 114, C.deep, 16);
    this.text('在营兵力', 48, 429, 22, '#c5d2bd', 230);
    this.text(`${armySize(this.state)} / ${armyCapacity(this.state)}`, 48, 462, 33, C.paper, 260, 'left', 48, true);
    this.text('基础战力', 440, 429, 22, '#c5d2bd', 250);
    this.text(f(power(this.state)), 440, 462, 33, C.paper, 250, 'left', 48, true);
    UNITS.forEach((unit, i) => {
      const y = 548 + i * 177;
      this.rect(24, y, 732, 161, C.paper, 14);
      this.soldier(76, y + 75, i);
      this.text(`${unit.name}  ${this.state.army[unit.id]}`, 124, y + 10, 28, C.ink, 440, 'left', 40, true);
      this.text(unit.description, 124, y + 50, 20, C.muted, 590, 'left', 38);
      this.text(`每队5名：${this.costs(Object.fromEntries(RESOURCE_KEYS.map(k => [k, (unit.cost[k] || 0) * 5])))}`, 48, y + 91, 19, C.muted, 475, 'left', 45);
      const reason = recruitReason(this.state, unit.id, 5);
      this.button(`recruit:${unit.id}`, '招募 +5', 548, y + 98, 186, 48, () => this.doAction(() => recruit(this.state, unit.id, 5)), 'primary', !reason);
      if (reason) this.text(reason, 124, y + 133, 17, C.muted, 400, 'left', 24);
    });
    this.text('军额由民居、议事厅与领土提供；征兵影响劳作，军队每日耗粮。', 36, 1271, 22, C.muted, 710, 'left', 60);
  }
  private soldier(x: number, y: number, type: number, own = true) {
    const color = own ? C.owned : C.red;
    if (type === 3) {
      this.circle(x - 19, y + 15, 10, '#837553'); this.circle(x + 19, y + 15, 10, '#837553');
      this.line([[x - 25, y + 3], [x + 25, y + 3]], '#9b825c', 9); this.line([[x, y + 4], [x - 13, y - 36]], '#9b825c', 7);
      this.line([[x - 13, y - 36], [x + 27, y - 26]], '#9b825c', 5); this.circle(x + 27, y - 26, 6, '#929b8c'); return;
    }
    if (type === 2) { this.rect(x - 25, y + 3, 45, 18, '#9b815d', 6); this.line([[x - 18, y + 17], [x - 21, y + 36]], '#766044', 5); this.line([[x + 15, y + 17], [x + 21, y + 36]], '#766044', 5); this.rect(x + 15, y - 12, 11, 26, '#9b815d', 5); }
    this.circle(x, y - 24, 11, '#d0ac7e'); this.rect(x - 15, y - 11, 30, 36, color, 7);
    this.poly([[x - 14, y - 25], [x, y - 43], [x + 15, y - 25]], '#657c70');
    this.line([[x - 7, y + 22], [x - 10, y + 34]], '#586451', 5); this.line([[x + 7, y + 22], [x + 10, y + 34]], '#586451', 5);
    if (type === 1) this.line([[x + 25, y - 30], [x + 35, y - 4], [x + 25, y + 20]], '#ad9060', 4);
    else { this.line([[x + 25, y - 42], [x + 25, y + 24]], '#8b7857', 4); this.poly([[x + 20, y - 39], [x + 25, y - 54], [x + 30, y - 39]], '#84948c'); }
  }
  private chronicle() {
    this.section('山河纪事', '兴一方水土，记一路征程。');
    this.rect(24, 412, 732, 132, C.paper, 14);
    this.text(this.objective(), 46, 428, 25, C.green, 680, 'left', 48, true);
    this.text(`仓储上限 ${f(capacity(this.state))} / 每种资源    战役 ${this.state.battles} 场`, 46, 488, 23, C.muted, 680);
    const logs = this.state.logs.slice(-9).reverse();
    logs.forEach((log, i) => {
      const y = 572 + i * 73; this.circle(44, y + 24, 4, C.gold);
      if (i < logs.length - 1) this.line([[44, y + 31], [44, y + 93]], C.line);
      this.text(log, 66, y, 23, C.ink, 665, 'left', 62);
    });
    this.button('instructions', '玩法说明', 24, 1250, 356, 62, () => { this.modal = 'help'; this.render(); });
    this.button('reset', '重新开局', 400, 1250, 356, 62, () => { this.modal = 'reset'; this.render(); });
  }
  private footer() {
    this.button('next-day', '推进一日 →', 24, 1448, 356, 68, () => { this.clock = 0; this.doAction(() => endDay(this.state), false); }, 'primary', !this.busy && !this.paused);
    this.button('auto', this.auto ? '自动：开' : '自动：关', 394, 1448, 172, 68, () => { this.auto = !this.auto; this.clock = 0; this.render(); }, 'secondary', !this.busy);
    this.button('pause', '暂停', 580, 1448, 176, 68, () => { this.paused = true; this.render(); });
    this.text(this.saveError ? '存档异常 · 详见上方提示' : '本机自动存档 · 无离线推进', 24, 1524, 19, C.muted, 732, 'center', 30);
    this.rect(0, 1570, W, 118, C.paper);
    const tabs: { id: Tab; name: string; glyph: string }[] = [{ id: 'home', name: '家园', glyph: '舍' }, { id: 'world', name: '天下', glyph: '舆' }, { id: 'army', name: '军备', glyph: '武' }, { id: 'chronicle', name: '纪事', glyph: '录' }];
    tabs.forEach((t, i) => {
      const x = 12 + i * 193;
      if (this.tab === t.id) this.rect(x, 1579, 177, 91, C.mint, 14);
      this.text(t.glyph, x, 1581, 29, C.ink, 177, 'center', 41, true); this.text(t.name, x, 1625, 22, C.ink, 177, 'center', 33);
      this.hit(`tab:${t.id}`, x, 1570, 177, 108, () => this.switchTab(t.id));
    });
  }
  private overlay(title: string, subtitle: string, h = 640) {
    this.makeLayer('Overlay'); this.hits = [];
    this.rect(0, 0, W, H, '#18392ee8');
    const y = (H - h) / 2;
    this.rect(42, y, 696, h, C.paper, 22);
    this.rect(64, y + 25, 5, 59, C.gold, 2);
    this.text(title, 89, y + 29, 38, C.ink, 600, 'left', 56, true);
    this.text(subtitle, 72, y + 101, 25, C.muted, 636, 'left', 70);
    return y;
  }
  private battleOverlay() {
    const y = this.overlay('旌旗出征', SITES.find(s => s.id === this.busy!.siteId)!.name, 540);
    const progress = Math.min(1, this.busy!.elapsed / 1.7);
    this.line([[100, y + 329], [680, y + 329]], C.sand, 8);
    for (let i = 0; i < 3; i++) { this.soldier(138 + i * 53 + progress * 90, y + 270, i); this.soldier(642 - i * 53 - progress * 90, y + 270, i, false); }
    this.text(progress < 0.4 ? '穿过山道，接近敌营……' : progress < 0.8 ? '两军交锋，旌旗相望……' : '战事将定，传令归营……', 72, y + 370, 26, C.ink, 636, 'center', 50);
    this.button('pause', '暂停战事', 240, y + 448, 300, 58, () => { this.paused = true; this.render(); });
  }
  private dialog() {
    if (this.paused) {
      const y = this.overlay('暂歇片刻', '日期、施工与战斗均已暂停。返回页面后不会补算时间。', 430);
      this.button('resume', '继续山河之旅', 80, y + 225, 620, 72, () => { this.paused = false; this.clock = 0; this.render(); }, 'primary');
      this.text('所有已完成行动均已尝试保存至本机', 80, y + 325, 22, C.muted, 620, 'center', 44); return;
    }
    if (this.modal === 'reset') {
      const y = this.overlay('另起山河', '确定放下当前征程，回到最初的青禾村？此操作将替换本游戏存档。', 520);
      if (this.unreadable) this.text('无法读取的旧存档会先备份；备份失败则不重开。', 80, y + 185, 23, C.red, 620, 'left', 70);
      this.button('cancel', '保留当前征程', 80, y + 304, 620, 66, () => { this.modal = ''; this.render(); });
      this.button('confirm-reset', '确认重新开局', 80, y + 390, 620, 66, () => {
        try {
          if (this.unreadable) { const raw = sys.localStorage.getItem(SAVE); if (raw !== null) sys.localStorage.setItem(`${SAVE}.backup.${Date.now()}`, raw); }
          const fresh = newGame(); sys.localStorage.setItem(SAVE, encodeSave(fresh)); this.state = fresh;
          this.unreadable = false; this.saveError = ''; this.auto = false; this.busy = null; this.clock = 0; this.tab = 'home'; this.selected = 'farm'; this.region = 0; this.siteId = 'r1-bandit'; this.tactic = 'steady'; this.modal = ''; this.toast = ''; this.render();
        } catch { this.modal = ''; this.notice('无法安全保存新开局，原存档与当前进度未更改。'); }
      }, 'danger'); return;
    }
    if (this.modal === 'help') {
      const y = this.overlay('从一村，到天下', '不必急着出征。让田里有粮，营中有兵，再去争那万里山河。', 890);
      const tips = [
        ['壹 · 安居', '在家园点选建筑。农田养军，民居扩军额，议事厅解锁更高级设施。'],
        ['贰 · 岁时', '推进一日结算生产与施工。自动每2.5秒推进一日；暂停和后台不结算。'],
        ['叁 · 征战', '军备招兵，天下点选据点。先山寨后城池；有路可达才能出兵。战败可重整。'],
        ['肆 · 治理', '占领后安抚百姓，提高收入。州城打开下一州，攻城车适合城防目标。'],
        ['伍 · 一统', '拿下全部42处据点即可统一。征兵占用劳力，缺粮会减员，注意每日净收入。'],
      ];
      tips.forEach(([title, text], i) => { this.text(title, 80, y + 196 + i * 113, 26, C.green, 620, 'left', 38, true); this.text(text, 80, y + 235 + i * 113, 23, C.ink, 620, 'left', 65); });
      this.button('close', '开始经营', 80, y + 797, 620, 62, () => { this.modal = ''; this.render(); }, 'primary'); return;
    }
    const battle = this.state.lastBattle;
    const won = this.modal === 'victory';
    const y = this.overlay(won ? '山河一统' : battle?.won ? '捷报传来' : '暂退整军', won ? '六州归心，四十二处烟火相连。你的村庄，终于成为帝国的起点。' : battle?.text || '', 650);
    this.castle(390, y + 245, true, won);
    if (battle) {
      this.text(`我军战力 ${f(battle.attack)}   /   敌军 ${f(battle.defense)}`, 80, y + 310, 26, C.ink, 620, 'center', 45);
      this.text(`本次损失 ${battle.losses} 名兵员`, 80, y + 362, 24, C.muted, 620, 'center', 42);
      this.text(battle.won ? `缴获：${this.costs(battle.reward)}` : '兵败非终局。建设农田、补充兵员，再择战术出征。', 80, y + 416, 23, C.ink, 620, 'center', 80);
    }
    this.button('close-result', won ? '继续经营山河' : '收下战报', 80, y + 550, 620, 66, () => { this.modal = ''; this.render(); }, 'primary');
  }
  /** Read-only observability for browser acceptance. No mutation/debug actions are exposed. */
  getSnapshot() {
    return JSON.parse(JSON.stringify({
      ...this.state, tab: this.tab, selected: this.selected, region: this.region, siteId: this.siteId,
      tactic: this.tactic, paused: this.paused, auto: this.auto, modal: this.modal,
      phase: this.busy ? 'battle' : this.state.won ? 'won' : 'playing', saveError: this.saveError,
      income: income(this.state), armySize: armySize(this.state), armyCapacity: armyCapacity(this.state),
      toast: this.toast, buttons: this.hits.map(({ id, x, y, w, h, enabled }) => ({ id, x: x + w / 2, y: y + h / 2, enabled })),
    }));
  }
}
