import {
  _decorator, Component, Node, UITransform, Graphics, Label, Color, EditBox,
  input, Input, EventTouch, EventMouse, view, ResolutionPolicy, screen, game, Game, sys,
} from 'cc';
import {
  RESOURCE_KEYS, BUILDINGS, UNITS, REGIONS, SITES, newGame, income, capacity,
  armySize, armyCapacity, power, buildingCost, build, recruit, endDay, pacify,
  canAttack, forecast, attack, decodeSave, encodeSave, buildReason, recruitReason,
  attackReason, pacifyCost, reserveSummary, reserveRows, budgetWarning,
  choosePolicy, policyReason, policyDescription, checkpointInfo, restoreCheckpoint,
} from './Rules';
import type { State, Resources } from './Rules';
import { ArchiveStorage, ARCHIVE_SAVE_KEY } from './ArchiveStorage';
import type { Profile } from './ArchiveStorage';
import { emptyLoadout, assessLoadout, setLoadoutAmount, EXPEDITION_RULES } from './Archives';
import type { Archive, Loadout } from './Archives';
import { NetworkClient, NETWORK_TOKEN_KEY, loadoutLockReason, PENDING_REMINDER } from './NetworkClient';
import type { PlayerView, ServerCommand } from './NetworkClient';
import { BATTLE_NODES, BATTLE_RULES, squadLabel } from './Battle';
import type { BattleCommand } from './Battle';
import { homeStatus, ownSquadStatus, battleRecruitReason, foeAwayNotice } from './BattleStatus';
import { sheetTooSmall } from './SheetFit';

const { ccclass } = _decorator;
const W = 780, H = 1688;
const ORDER_PANEL_HEIGHT = 1400, ORDER_FEEDBACK_Y = 948;
const SAVE = ARCHIVE_SAVE_KEY;
const C = {
  bg: '#f1ebdd', paper: '#fffaf0', ink: '#263c35', muted: '#697568', line: '#d8d1bd', edge: '#ada797',
  green: '#315f4c', owned: '#1c8449', deep: '#173e34', mint: '#dce8d7', gold: '#be9855', light: '#f7f2e6',
  red: '#a74838', sand: '#e4d8ba', grass: '#b5c5a0', hill: '#759578', river: '#8eb8b4',
};
const RESOURCE_NAMES: Record<string, string> = { food: '粮食', wood: '木材', stone: '石料', iron: '铁锭', gold: '银两' };
const KIND_NAMES: Record<string, string> = { bandit: '山寨', village: '村镇', mine: '矿区', pass: '关隘', city: '州城', fort: '要塞', capital: '帝都' };
const TACTICS = [{ id: 'steady', name: '稳扎稳打', note: '均衡推进' }, { id: 'assault', name: '正面强攻', note: '高攻高损' }, { id: 'ambush', name: '迂回奇袭', note: '骑兵机动' }] as const;
type Tactic = typeof TACTICS[number]['id'];
type Tab = 'home' | 'world' | 'army' | 'chronicle' | 'archives' | 'network';
type Hit = { id: string; x: number; y: number; w: number; h: number; run: () => void; enabled: boolean };
const f = (n: number) => Math.floor(n).toLocaleString('en-US');
const short = (n: number) => n >= 10000 ? `${(n / 1000).toFixed(1)}k` : f(n);
// The width of a text as the engine measures a label of the page: a canvas of the browser in the label's font.
// The node tests give the page their own measure in its place (test/screen-harness.mjs).
let measureCanvas: CanvasRenderingContext2D | null = null;
function measureText(text: string, size: number): number {
  const context = measureCanvas ?? (measureCanvas = document.createElement('canvas').getContext('2d'));
  if (!context) return text.length * size;
  context.font = `${size}px sans-serif`;
  return context.measureText(text).width;
}

// From 053: while an edit box has the focus the engine hides its labels and draws an HTML input of its own over the canvas, placed by
// a matrix in which the centre of the view is added unscaled (edit-box-impl.ts of Creator 3.8.8, _updateMatrix). On a page drawn
// smaller than its design the input lies off its box by centre * (1 - unit), unit being one design unit in CSS pixels: read on the
// 052 export, 184 and 394 CSS pixels at 1280x900, and above the top edge of a 360-wide window, which the browser then scrolled
// to it. Once the engine has set the matrix, the centre is added again — scaled — and taken away as it came. A string that is
// not a matrix of six numbers is given back as it came.
export function rightHtmlInputMatrix(transform: string, centre: { x: number; y: number }, unit: number): string {
  const found = /^matrix\(([^)]*)\)$/.exec(transform);
  if (!found) return transform;
  const m = found[1].split(',');
  if (m.length !== 6 || m.some(n => !Number.isFinite(Number(n)))) return transform;
  const [x, y] = [Number(m[4]) + centre.x * (unit - 1), Number(m[5]) - centre.y * (unit - 1)];
  return `matrix(${m[0]},${m[1]},${m[2]},${m[3]},${x},${y})`;
}
// Made once on the prototype every HTML input of the engine is made from — the page builds the input for the room code anew at
// every render — with the engine's own method kept and run first. Its 2 CSS pixels on the left, which do not shrink with the page,
// become 1 design unit: the distance the engine sets the text of a label right of the box of the input, so the code stays where
// it is when the focus comes and goes. The unit and the centre are asked for each time, for the window may have changed. Says
// whether there was anything to right; on a platform without the HTML input there is not.
export function rightHtmlInputsOfTheEngine(box: typeof EditBox, unit: () => number, centre: () => { x: number; y: number }): boolean {
  const proto = (box as unknown as { _EditBoxImpl?: { prototype: object } })._EditBoxImpl?.prototype as
    { _updateMatrix?: (this: { _edTxt?: { style: CSSStyleDeclaration } | null }, ...args: unknown[]) => void; righted?: boolean } | undefined;
  if (!proto || typeof proto._updateMatrix !== 'function') return false;
  if (!proto.righted) {
    const engine = proto._updateMatrix;
    proto._updateMatrix = function (this: { _edTxt?: { style: CSSStyleDeclaration } | null }, ...args: unknown[]) {
      engine.call(this, ...args);
      const style = this._edTxt?.style;
      if (!style?.transform) return;
      const righted = rightHtmlInputMatrix(style.transform, centre(), unit());
      style.transform = righted; style.webkitTransform = righted;
      style.left = `${unit()}px`;
    };
    proto.righted = true;
  }
  return true;
}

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
  private modal: '' | 'help' | 'battle-help' | 'battle-orders' | 'reset' | 'result' | 'victory' | 'ledger' | 'rewind' | 'policy' | 'surrender' = '';
  private ledgerRegion = -1;
  private policyChoice: 'civil' | 'military' = 'civil';
  private chroniclePage: 'regions' | 'logs' = 'regions';
  private storage!: ArchiveStorage;
  private profile!: Profile;
  private profileDurable = false;
  private archiveIndex = 0;
  private draft: Loadout | null = null;
  private draftPage: 'army' | 'resources' = 'army';
  private archiveView: 'summary' | 'loadout' = 'summary';
  private idSequence = 0;
  private legacyPresent = false;
  private busy: null | { siteId: string; tactic: Tactic; elapsed: number } = null;
  private repaintClock = 0;
  private lastTouch = 0;
  private saveError = '';
  private unreadable = false;
  private ready = false;
  private network: NetworkClient | null = null;
  private serverView: PlayerView | null = null;
  private online = false;
  private netBusy = false;
  private netError = '';
  private nextPollAt = 0;
  private pollBusy = false;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private roomCode = '';
  private editingCode = false;
  private selectedSquad = '';
  private battleNode = 'center';
  private battleUnit = 'militia';
  private battleRecruitCount: 1 | 5 = 5;
  private battleHelpPage = 0;
  private browserSuspend = () => this.hide();
  private browserVisibility = () => { if (document.hidden) this.hide(); };
  private htmlInputRighted = false;
  private windowSmall = false;
  private windowDismissed = false;

  onLoad() {
    view.setDesignResolutionSize(W, H, ResolutionPolicy.SHOW_ALL);
    // From 053: the HTML input the engine shows over the input for the room code while it has the focus is placed on the box.
    this.htmlInputRighted = rightHtmlInputsOfTheEngine(EditBox, () => view.getScaleX() / screen.devicePixelRatio,
      () => ({ x: view.getVisibleSize().width / 2, y: view.getVisibleSize().height / 2 }));
    this.storage = new ArchiveStorage({
      getItem: key => sys.localStorage.getItem(key),
      setItem: (key, value) => sys.localStorage.setItem(key, value),
    }, () => this.campaignId());
    const loaded = this.storage.load();
    this.profile = loaded.profile;
    this.state = loaded.profile.active.state;
    this.profileDurable = loaded.status === 'loaded';
    this.legacyPresent = loaded.legacyPresent;
    this.unreadable = loaded.status === 'unreadable' || loaded.status === 'unavailable';
    this.saveError = this.unreadable ? loaded.message : '';
    if (loaded.status === 'imported-v2') this.persist();
    if (loaded.message && !this.unreadable) { this.toast = loaded.message; this.toastTime = 5; }
    input.on(Input.EventType.TOUCH_END, this.touch, this);
    input.on(Input.EventType.MOUSE_UP, this.mouse, this);
    game.on(Game.EVENT_HIDE, this.hide, this);
    if (sys.isBrowser && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.browserVisibility);
      document.addEventListener('freeze', this.browserSuspend);
      window.addEventListener('pagehide', this.browserSuspend);
    }
    this.ready = true;
    this.windowSmall = this.windowTooSmall(); screen.on('window-resize', this.refit, this);
    this.startHeartbeat();
    if (sys.isBrowser && typeof location !== 'undefined' && new URLSearchParams(location.search).get('mode') === 'online') {
      this.tab = 'network'; this.render(); void this.connectOnline();
    } else this.render();
  }
  onDestroy() {
    input.off(Input.EventType.TOUCH_END, this.touch, this);
    input.off(Input.EventType.MOUSE_UP, this.mouse, this);
    game.off(Game.EVENT_HIDE, this.hide, this);
    screen.off('window-resize', this.refit, this);
    this.stopHeartbeat();
    if (sys.isBrowser && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.browserVisibility);
      document.removeEventListener('freeze', this.browserSuspend);
      window.removeEventListener('pagehide', this.browserSuspend);
    }
  }
  private hide() { this.paused = true; this.clock = 0; this.persist(); this.render(); }
  // Asking the server for the view, at most once a second, from the frames and from a plain browser
  // timer alike. A tab that is not in front, or a window another one covers, gets no frames: asked
  // by the frames alone, such a page fell silent while its player was still there, and the server
  // took it for gone after its five seconds, as it takes any page it does not hear. The timer does
  // run without frames. What the server makes of a silent page is its rule and is not changed here.
  private pollWhenDue(now = Date.now()) {
    if (!this.online || !this.network || this.pollBusy || this.netBusy || now < this.nextPollAt) return;
    this.nextPollAt = now + 1000; this.pollBusy = true;
    void this.network!.poll().then(view => { this.applyServer(view); this.netError = this.network!.hasPending ? PENDING_REMINDER : ''; if (!this.busy && !this.editingCode) this.render(); })
      .catch(() => { this.netError = '连接中断，正在重连；共享战场继续。'; this.render(); })
      .finally(() => { this.pollBusy = false; });
  }
  // The timer asks only once the page is ready; it is made once, and only in a browser.
  private startHeartbeat() {
    if (this.heartbeat === null && sys.isBrowser && typeof setInterval === 'function') this.heartbeat = setInterval(() => { if (this.ready) this.pollWhenDue(); }, 1000);
  }
  private stopHeartbeat() { if (this.heartbeat !== null) { clearInterval(this.heartbeat); this.heartbeat = null; } }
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
    if (this.toastTime > 0) { this.toastTime -= dt; if (this.toastTime <= 0) { this.toast = ''; if (!this.editingCode) this.render(); } }
    if (this.online) this.pollWhenDue();
    if (this.paused || this.modal || this.netBusy) return;
    if (this.busy) {
      this.busy.elapsed += Math.min(dt, 0.1);
      this.repaintClock += dt;
      if (this.busy.elapsed >= 1.7) {
        const battle = this.busy;
        this.busy = null;
        if (this.online) {
          void this.sendServer({ type: 'attack', siteId: battle.siteId, tactic: battle.tactic }, false).then(ok => {
            if (ok) { this.modal = this.state.won ? 'victory' : 'result'; this.render(); }
          });
        } else {
          const result = attack(this.state, battle.siteId, battle.tactic);
          if (!result.ok) this.notice(result.message);
          else { this.persist(); this.modal = this.state.won ? 'victory' : 'result'; this.render(); }
        }
      } else if (this.repaintClock > 0.16) { this.repaintClock = 0; this.render(); }
    } else if (this.auto && !this.state.won && !this.serverView?.room) {
      this.clock += Math.min(dt, 0.1);
      if (this.clock >= 2.5) { this.clock = 0; this.doAction(() => endDay(this.state), false, { type: 'campaign', action: 'day' }); }
    }
  }
  private serverMessage(message: string) {
    const translated: Record<string, string> = {
      'Room created': '房间已创建，等待另一位玩家加入。', 'Room joined': '已加入房间，请确认编队后准备。',
      'Loadout saved': '出征配置已保存至服务器。', 'Ready': '已准备，等待对手。', 'Not ready': '已取消准备。', 'Room left': '已离开房间。',
      'New server campaign started': '新的服务器成长战役已开始，旧档案保留。',
      'Room is unavailable or full': '房间不存在、已开始或人数已满，请核对房间码。',
      'Already in an active room': '你已在房间中，请先退出当前房间。',
      'Loadout is locked after ready': '准备后编队锁定，请先取消准备；开战后不能更换。',
      'Leave the active room before changing campaign': '请先离开当前房间，再改变成长战役。',
      'No active battle': '当前没有进行中的对战。', 'No waiting room': '当前不在等待房间。', 'Not in a room': '当前不在房间中。',
      'Both players must be connected to start': '双方都在线才能开战，请等待对方重连。',
      'Reconnect with GET /api/state before sending orders': '连接已超时，先同步恢复再下令。',
      'Revision conflict; poll state and send a new actionId': '状态已更新，本次未执行；请根据新状态重新操作。',
      'Rate limit exceeded': '操作过于频繁，请稍后再试。', 'Archive does not belong to this player': '不能使用其他玩家的档案。',
    };
    return translated[message] || message;
  }
  private battleReason(reason: string, winner: string | null = '', side = '') {
    // Why the battle ended, said from the side that reads it: one surrender is "the other side
    // gave up" to the winner and "you gave up" to the loser. A draw, or a room that has no
    // result to show, has one line of its own.
    const outcome: Record<string, [string, string]> = {
      surrender: ['对方认输撤军', '你已认输撤军'], leave: ['对方离开了战场', '你离开了战场'], disconnect: ['对方断线超过了宽限时间', '你断线超过了宽限时间'],
      home: ['攻破敌方大本营', '大本营被攻破'], score: ['据点积分达标', '对方据点积分达标'],
      elimination: ['敌军失去继续作战能力', '我军失去继续作战能力'], timeout: ['时间到，积分领先', '时间到，积分落后'],
    };
    const alike: Record<string, string> = {
      home: '双方大本营同时失守', score: '双方同时达标', elimination: '双方均无法继续作战', timeout: '时间到，积分相同',
      surrender: '一方认输撤军', leave: '一方离开了战场', disconnect: '一方断线超过了宽限时间',
      'both-disconnected': '双方断线，对局中止', 'server restart': '服务器重启，对局已中断',
    };
    if (winner && side && winner !== 'draw') return outcome[reason]?.[winner === side ? 0 : 1] || reason;
    return alike[reason] || reason;
  }
  private campaignId() {
    // Local identity only, never an authentication token or proof of completion.
    const entropy = typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${++this.idSequence}`;
    return `campaign-${entropy}`;
  }
  private persist() {
    if (this.online || this.unreadable) return;
    const result = this.storage.saveCampaign(this.state);
    this.saveError = result.ok ? '' : result.message;
    if (result.ok && result.profile) { this.profile = result.profile; this.profileDurable = true; }
  }
  private notice(message: string) { this.toast = message; this.toastTime = 3.5; this.render(); }
  private doAction(action: () => { ok: boolean; message: string }, notify = true, command?: ServerCommand) {
    if (this.busy || this.paused || this.netBusy) return;
    if (this.online) { if (command) void this.sendServer(command, notify); return; }
    const result = action();
    if (result.ok) this.persist();
    if (notify || !result.ok) { this.toast = result.message; this.toastTime = 3.5; }
    this.render();
  }
  private switchTab(tab: Tab) { if (this.busy || this.netBusy) return; this.tab = tab; this.render(); }
  private applyServer(view: PlayerView) {
    this.serverView = view; this.state = view.campaign;
    const selected = this.profile?.selectedArchiveId;
    this.profile = { version: 1, active: { campaignId: `server-${view.playerId}`, state: view.campaign }, archives: view.archives, loadouts: view.loadouts,
      selectedArchiveId: selected && view.archives.some(a => a.id === selected) ? selected : view.selectedArchiveId || view.archives[view.archives.length - 1]?.id || null };
    this.profileDurable = true;
    if (view.room) this.auto = false;
    if (this.modal === 'battle-orders' && view.room?.battle?.status !== 'playing') this.modal = '';
  }
  private async connectOnline() {
    if (this.netBusy) return;
    this.persist(); this.netBusy = true; this.netError = '';
    try {
      const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
      this.network ||= new NetworkClient((path, options) => fetch(path, options), {
        getItem: key => sys.localStorage.getItem(key), setItem: (key, value) => sys.localStorage.setItem(key, value),
        withSessionLock: locks ? async work => { await locks.request(`${NETWORK_TOKEN_KEY}.create`, work); } : undefined,
      }, () => this.campaignId(), {
        getItem: key => window.sessionStorage.getItem(key),
        setItem: (key, value) => window.sessionStorage.setItem(key, value),
      });
      const view = await this.network.connect();
      this.online = true; this.auto = false; this.paused = false; this.modal = ''; this.saveError = ''; this.unreadable = false;
      this.applyServer(view); this.tab = view.room ? 'network' : 'home';
      this.netError = this.network.hasPending ? '已恢复待确认指令，请重试原指令确认；不会自动执行。' : '';
      this.notice(this.network.hasPending ? '已恢复本标签的待确认指令；请用重试按钮确认结果。' : '已连接本机权威服务器；这是独立成长战役，本地档案不兑换。');
    } catch (error) { this.netError = error instanceof Error ? error.message : '连接失败。'; this.tab = 'network'; }
    finally { this.netBusy = false; this.render(); }
  }
  private async sendServer(command: ServerCommand, notify = true): Promise<boolean> {
    if (!this.network || this.netBusy) return false;
    this.netBusy = true; this.render();
    try {
      const reply = await this.network.action(command);
      this.applyServer(reply.state); this.netError = '';
      if (notify || !reply.ok) { this.toast = this.serverMessage(reply.message); this.toastTime = 3.5; }
      return reply.ok;
    } catch (error) { this.netError = error instanceof Error ? error.message : '网络错误。'; return false; }
    finally { this.netBusy = false; this.render(); }
  }
  private async retryServer() {
    if (!this.network || this.netBusy) return;
    this.netBusy = true;
    try {
      if (this.network.hasPending) { const result = await this.network.retry(); this.applyServer(result.state); this.toast = this.serverMessage(result.message); this.toastTime = 4; }
      else this.applyServer(await this.network.poll());
      this.netError = '';
    } catch (error) { this.netError = error instanceof Error ? error.message : '重试失败。'; }
    finally { this.netBusy = false; this.render(); }
  }
  // The campaign is one W×H sheet that the engine scales to fit the window. Sideways, in a
  // split screen or in a short window the sheet is too small to read; the game then covers it
  // with a notice and takes the notice away by itself once the window is large enough again.
  private windowTooSmall() {
    const size = screen.windowSize, ratio = screen.devicePixelRatio || 1; // the engine caps the ratio itself
    return sheetTooSmall(size.width / ratio, size.height / ratio);
  }
  private refit() {
    const small = this.windowTooSmall();
    if (!small) this.windowDismissed = false; // going on lasts until the window has been large enough
    if (small !== this.windowSmall) { this.windowSmall = small; this.render(); }
  }
  // Shown once a request stops pending; page layouts ask this so a full-height retry
  // target never lands on another control.
  private networkReminder() { return this.online && !!this.netError && !this.netBusy; }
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
  // The engine shrinks a label whose lines do not fit its box. Boxes in these screens are
  // often a few pixels shorter than a natural line, so one line takes the box height and a
  // taller box is divided into whole lines; only text that needs more lines than the box
  // holds is still shrunk.
  private lineHeight(size: number, h: number) {
    const natural = Math.ceil(size * 1.4);
    let lines = Math.max(1, Math.round(h / natural));
    while (lines > 1 && h / lines < size * 1.15) lines--; // two lines never crowd the glyphs
    return Math.min(natural, Math.floor(h / lines));
  }
  private text(str: string, x: number, y: number, size = 24, color = C.ink, w = 680, align: 'left' | 'center' | 'right' = 'left', h = size * 1.5, bold = false) {
    const n = new Node('Text'); n.layer = this.node.layer; this.layer.addChild(n);
    n.setPosition(x - W / 2 + w / 2, H / 2 - y - h / 2);
    n.addComponent(UITransform).setContentSize(w, h);
    const l = n.addComponent(Label); l.string = str; l.fontSize = size; l.lineHeight = this.lineHeight(size, h);
    l.fontFamily = 'sans-serif'; l.useSystemFont = true; l.color = this.color(color); l.isBold = bold;
    l.horizontalAlign = align === 'center' ? Label.HorizontalAlign.CENTER : align === 'right' ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.LEFT;
    l.verticalAlign = Label.VerticalAlign.CENTER; l.overflow = Label.Overflow.SHRINK; l.enableWrapText = true;
    return l;
  }
  private button(id: string, label: string, x: number, y: number, w: number, h: number, run: () => void, style: 'primary' | 'secondary' | 'danger' | 'plain' = 'secondary', enabled = true, fontSize = 24) {
    // From 063: a button that cannot be pressed was a block of grey whichever its style. Of a filled one (green, red) that reads
    // right: next to its green the grey says off. An outline one has the colour of its card and a line of half a pixel at 360 wide
    // when it can be pressed, and was a grey block when it could not — so the one that could be pressed looked like text and the one
    // that could not like a button (read on the 057 build's pictures: “上一页” beside “下一页”, “‹ 上一份” / “下一份 ›”, the steppers
    // of a loadout, where the grey blocks of one column made a bar). Such a button keeps the fill it has when it can be pressed,
    // loses its outline, and its label is muted.
    const faded = !enabled && (style === 'secondary' || style === 'plain');
    const fill = !enabled && !faded ? '#deded3' : style === 'primary' ? C.green : style === 'danger' ? C.red : style === 'plain' ? C.light : C.paper;
    // From 065, from 066: the line of an outline button that can be pressed. On the page the paper of the button stands out of the colour behind it,
    // and its line of C.line is enough. On the paper panel of a dialog nothing told a button from the panel but that line — two units
    // wide, so three quarters of a pixel at 360 wide, a quarter of it in each of two pixels, and of a colour 1.5 to 1 against the paper:
    // “上一页” beside “下一页” when both can be pressed, the cancel of every dialog, the tabs of the ledger, the two choices of a policy
    // and “兵种：乡勇／点击切换” of the orders panel read as labels (read on the 057 build's pictures by a reader that looks at pictures
    // only; measured on 064's). From 065 that line is three units wide and C.edge, 2.3 to 1 against the paper.
    // From 066 it is drawn as a fill, not as a stroke. 065 drew it as a stroke, and on the pictures of its build the line was three fifths
    // of a pixel wide where the edge of the button fell in the middle of a pixel and was not to be seen where it fell on the boundary of
    // two (the bottom of the pager at 360 wide: 1.03 to 1; every button at 390 wide, where three units are a pixel and a half: 1.08 to 1),
    // while the edges of the filled buttons beside were exact (half a pixel where the edge halves a pixel): the engine draws a thin
    // stroke thin, a fill as it is. So the line is a rounded rectangle of C.edge as wide and as high as the button, and the paper of the
    // button is drawn over it, three units smaller on every side (its corners rounded by 9: the same centre as those of the frame).
    // The frame is within the button: its hit area does not move, and the tabs of the ledger, eight units from one another, keep their room.
    const outlined = style === 'secondary' && !faded;
    const frame = outlined && this.layer?.name === 'Overlay' ? 3 : 0;
    if (frame) this.rect(x, y, w, h, C.edge, 12);
    this.rect(x + frame, y + frame, w - 2 * frame, h - 2 * frame, fill, 12 - frame, outlined && !frame ? C.line : undefined);
    this.text(label, x + 8, y + 2, fontSize, faded ? C.muted : enabled && (style === 'primary' || style === 'danger') ? C.paper : C.ink, w - 16, 'center', h - 4, style === 'primary');
    this.hits.push({ id, x, y, w, h, run, enabled });
  }
  private hit(id: string, x: number, y: number, w: number, h: number, run: () => void) { this.hits.push({ id, x, y, w, h, run, enabled: true }); }
  private costs(cost: Partial<Resources>) { return RESOURCE_KEYS.filter(k => cost[k]).map(k => `${RESOURCE_NAMES[k]} ${f(cost[k]!)}`).join(' · '); }
  // Where a text that wraps to two lines breaks. The engine fills a line to its edge and breaks a Chinese sentence
  // between any two characters, so where it breaks depends on how many digits its numbers carry: on the 048 build the
  // report of a won battle read "…战利品已入" / "库，溢出不保留…" and of a lost one "…未获得战利" / "品，可休养征兵后再战。"
  // Such a text is broken here after a mark — after the end of a sentence where one has room, else after the end of
  // a clause —, at the mark that leaves both lines the most room: two pixels at least on either side, six characters
  // at least on each, and no mark left to begin the second line. A text that fits a line, or has no such mark, is
  // left to the engine.
  private atMarks(text: string, size: number, width: number): string {
    if (text.length < 13 || text.includes('\n') || measureText(text, size) <= width) return text;
    const MARKS = '。，；：、！？';
    let cut = 0, room = 2, sentence = false;
    for (let at = 1; at < text.length; at++) {
      const mark = text[at];
      if (!MARKS.includes(mark) || MARKS.includes(text[at + 1] || '')) continue;
      const end = at + 1;
      if (end < 6 || text.length - end < 6) continue;
      const spare = Math.min(width - measureText(text.slice(0, end), size), width - measureText(text.slice(end), size));
      // The end of a sentence is taken over the end of a clause, and among equals the one with the most room.
      const ends = '。！？'.includes(mark);
      if (spare > 2 && (ends && !sentence || ends === sentence && spare > room)) { room = spare; cut = end; sentence = ends; }
    }
    return cut ? text.slice(0, cut) + '\n' + text.slice(cut) : text;
  }
  // From 055: the clauses of a text that atMarks leaves whole though it wraps — no mark has both its sides within a line —. A
  // clause ends after one of the marks above, together with the marks and the closers that follow it; an opener that follows
  // begins the next clause, as a line may begin with one. The clauses are joined, in their order, into lines that fit `width` at
  // `size` with more than two units to spare: in as few lines as may be, not fewer than `least` and not more than `lines`, each
  // line four characters at least; among equals, the one that ends the most lines at the end of a sentence, then the one whose
  // narrowest line has the most room. A clause longer than a line, or no such lines: the text as it came, left to the engine.
  // Read on the 054 build: the reminder of the full library was filled “暂不能创建新身” / “份。…”, and the notice of the
  // storage “统一档案上限为24” / “份，不会自动删除。”.
  private atClauses(text: string, size: number, width: number, lines: number, least: number): string {
    if (text.length < 13 || text.includes('\n') || measureText(text, size) <= width) return text;
    const MARKS = '。，；：、！？', AFTER = MARKS + '”’）】》';
    const clauses: string[] = [];
    let start = 0;
    for (let at = 0; at < text.length; at++) {
      if (!MARKS.includes(text[at])) continue;
      let end = at + 1;
      while (text[end] !== undefined && AFTER.includes(text[end])) end++;
      clauses.push(text.slice(start, end));
      start = end;
      at = end - 1;
    }
    if (clauses.length < least) return text;
    if (start < text.length) clauses[clauses.length - 1] += text.slice(start);
    // Every way to cut the clauses, in their order, into a given number of lines: where the cuts fall, one after another. Of the ways
    // with one number of lines, those are taken that end the most lines — the last aside, which ends the text as it is — at the end of
    // a sentence, as atMarks takes the end of a sentence over the end of a clause; among equals, the one whose narrowest line has the
    // most room. By room alone the warning of a legacy save was broken “请重试读取，未保存任何数据。检测到旧版v1单机存档，” /
    // “已原样保留，不导入、不兑换档案。”. A semicolon is not counted, as in atMarks: taken, the notice of a full library was broken
    // “新建战役已取消，” / “原档案与当前进度未更改：…”, its prefix in two.
    const cuts: number[] = [], best: string[][] = [];
    let bestRoom = 0, bestEnds = 0;
    const taken = () => {
      const pieces: string[] = [];
      let begin = 0, room = width;
      for (let at = 0; at <= cuts.length; at++) {
        const end = at < cuts.length ? cuts[at] : clauses.length, piece = clauses.slice(begin, end).join('');
        if (Array.from(piece).length < 4) return;
        room = Math.min(room, width - measureText(piece, size));
        pieces.push(piece);
        begin = end;
      }
      const ends = pieces.slice(0, -1).filter(piece => '。！？'.includes(piece.replace(/[”’）】》]+$/, '').slice(-1))).length;
      if (room > 2 && (!best.length || pieces.length < best[0].length || pieces.length === best[0].length && (ends > bestEnds || ends === bestEnds && room > bestRoom))) { best[0] = pieces; bestRoom = room; bestEnds = ends; }
    };
    const place = (count: number, from: number) => {
      if (cuts.length === count - 1) { taken(); return; }
      for (let cut = from; cut <= clauses.length - (count - 1 - cuts.length); cut++) { cuts.push(cut); place(count, cut + 1); cuts.pop(); }
    };
    for (let count = least; count <= lines && count <= clauses.length; count++) place(count, 1);
    return best.length ? best[0].join('\n') : text;
  }
  // A text that wraps is broken where atMarks breaks it; where atMarks leaves it whole though it wraps, by its clauses, in as
  // many lines as its box holds (from 055).
  private byClauses(text: string, size: number, width: number, lines: number): string {
    const one = this.atMarks(text, size, width);
    return one !== text ? one : this.atClauses(text, size, width, lines, 2);
  }
  // The reminder in its band and in the panel of orders, where its box is 112 high: three lines of 35 at 25. It is broken at 26,
  // the size two lines are drawn at there — where atMarks breaks it, else by its clauses in two or three —; where nothing has room
  // at 26, by its clauses in three lines at 25, 24 and 23. The engine draws the largest size at which the lines fit, one above the
  // written size at most, and a line that does not fit at that size is broken by its filling there. Three lines made below 26 are
  // drawn at the size they were made at: one larger, a line of them does not fit, and the four lines do not fill the box. Two made
  // below 26 are not given: one larger they may still fill the box, as three lines, and a line is broken by the filling there.
  private reminder(text: string, width: number): string {
    const broken = this.byClauses(text, 26, width, 3);
    if (broken !== text) return broken;
    for (let size = 25; size >= 23; size--) {
      const three = this.atClauses(text, size, width, 3, 3);
      if (three !== text) return three;
    }
    return text;
  }
  // From 056: the reason under the button of the server campaign, where the page stands before it is connected — the sentence of the
  // client, or the page's own where there is none —. Its box is 684 wide and 110 high: three lines of 34 at 24, and a text is drawn at
  // 25 where its lines fit at 25. So its lines are made at 25 — where atMarks breaks it, else by its clauses in two or three —: made at
  // 24, two lines would be drawn at 25, and a line of them that does not fit there is broken by the engine's filling, as three lines
  // they still fill the box. Where nothing has room at 25, three lines are made at 24: drawn at 25 where they fit there, and where one
  // does not, four lines do not fill the box, and they are drawn at 24, as they were made. Read on the 055 build: the sentence of the
  // full library was filled “本机联机身份容量已满，暂不能创建新身份。已有身份请保留” / “原浏览器数据后连接。也可返回家园进行本地练习。”.
  private connectNote(text: string): string {
    const at = this.byClauses(text, 25, 684, 3);
    return at !== text ? at : this.atClauses(text, 24, 684, 3, 3);
  }
  private render() {
    if (!this.ready) return;
    if (this.root) { this.root.active = false; this.root.destroy(); }
    this.root = new Node('ShanheUI'); this.root.layer = this.node.layer; this.node.addChild(this.root);
    this.hits = []; this.makeLayer('Page'); this.rect(0, 0, W, H, C.bg);
    this.header();
    if (this.tab === 'home') this.home();
    else if (this.tab === 'world') this.world();
    else if (this.tab === 'army') this.army();
    else if (this.tab === 'archives') this.archives();
    else if (this.tab === 'network') this.networkPage();
    else this.chronicle();
    this.footer();
    const archiveFeedback = this.tab === 'archives' && !!this.selectedArchive();
    const reminder = this.online && !!this.netError;
    const reminderText = this.saveError ? `${this.saveError}\n${this.netError}` : this.netError;
    // A line of 712 holds 32 characters at 22, and the messages of the storage run to 74: drawn in the one line
    // this band had, the engine shrank them to 15 (read on the 047 build). The band takes the lines its message
    // needs — one to 32 characters, two to 60, three beyond — and at most two on an archive page, where the two
    // actions begin at 1292; it grows downwards, into the room the notice has above the footer. A message that
    // needs fewer lines than its band has is drawn one above its size, as a wrapped text is in a box with a line
    // to spare.
    if (this.saveError && !(reminder && this.networkReminder())) {
      const y = archiveFeedback ? 1218 : 1320, length = this.saveError.length;
      const lines = Math.min(length <= 32 ? 1 : length <= 60 ? 2 : 3, archiveFeedback ? 2 : 3);
      this.makeLayer('SaveWarning'); this.rect(20, y, 740, lines === 1 ? 58 : lines * 28 + 12, '#f4dfc7', 10);
      // From 055: a message that wraps is broken after a mark or by its clauses — the engine's filling drew “档案存在非有限数” / “字。” and began a
      // line with “：” (read on the 054 build). A message of one line is left as it is.
      this.text(lines === 1 ? this.saveError : this.byClauses(this.saveError, 22, 712, lines), 34, y + 6, 22, C.ink, 712, 'left', lines === 1 ? 44 : lines * 28);
    }
    if (this.toast && !this.saveError && !this.modal && !this.paused && !reminder) {
      // From 052: a finished match too. Its card ends at 1354, and the notice drawn here at 1320 lay over the bottom of it and hung
      // out below (“已认输。” on the 051 build).
      const y = archiveFeedback ? 1218 : this.tab === 'network' && this.serverView?.room?.battle ? 1374 : 1320;
      // Two lines at 23 hold 58 characters, and the longest message of the storage has 74: an imported campaign with
      // the sentence of a legacy save behind it was drawn at 18. Where the notice begins at 1320 it takes a third
      // line for such a message.
      const lines = this.toast.length > 58 && y === 1320 ? 3 : 2;
      // From 054: on a battlefield the band stood on the row of orders above it and on the footer under it, with no pixel row of page
      // between on either side (read on the 052 build's pictures). The room between them, from 1374 to 1442, is 68: the band takes
      // 62 of it from 1377 — three units of page over it and under it —, and its text three inside it at the top and at the bottom.
      const wedged = y === 1374, top = wedged ? y + 3 : y;
      this.makeLayer('Notice'); this.rect(32, top, 716, lines === 2 ? (wedged ? 62 : 68) : 96, C.deep, 12);
      // From 055: broken after a mark or by its clauses — the engine's filling drew “统一档案上限为24” / “份，不会自动删除。” (read on the 054 build).
      this.text(this.byClauses(this.toast, 23, 684, lines), 48, top + (wedged ? 3 : 6), 23, C.paper, 684, 'center', lines * 28);
    }
    if (this.busy && !this.paused) this.battleOverlay();
    if (this.modal || this.paused) this.dialog();
    if (this.netBusy) { this.makeLayer('NetworkPending'); this.hits = []; this.rect(20, 1480, 740, 70, C.deep, 12); this.text('正在等待服务器确认…', 40, 1487, 25, C.paper, 700, 'center', 54); }
    else if (this.netError && this.online) {
      this.makeLayer('NetworkError');
      if (this.modal === 'battle-orders') {
        const y = (H - ORDER_PANEL_HEIGHT) / 2 + ORDER_FEEDBACK_Y;
        // From 054: the reminder is broken after its marks at the size the engine draws it at, and its box is 470 wide where it was
        // 406 — there the longest sentence of the network client, of fifty characters, took four lines and was shrunk to 23 —; the
        // retry beside it is narrower, 44 CSS pixels wide still.
        // From 055, written here in 056: given to reminder() — broken after a mark where one has room, else by its clauses in two or three lines —.
        this.rect(72, y, 636, 120, C.paper, 10); this.text(this.reminder(reminderText, 470), 84, y + 4, 25, C.ink, 470, 'left', 112);
        this.button('network-retry', '重试', 574, y + 2, 126, 120, () => void this.retryServer(), 'primary', true, 32);
      } else if (archiveFeedback) {
        // The archive views are full from navigation to their two actions, so the
        // reminder is text only here; the page's second action becomes the retry.
        this.rect(20, 1218, 740, 68, C.paper, 10); this.text(this.atMarks(reminderText, 21, 708), 36, 1222, 21, C.ink, 708, 'left', 60);
      } else {
        // The text takes the one line its longest reminder needs at 26 — the engine draws a wrapped text one above the
        // written size when the box has lines to spare. From 054: the reminder is broken after its marks at that size, where it has
        // to break — the engine's filling cut “同一指令” and “原指令” in two —; and the retry takes the room the text box leaves
        // it and closes the band: its top, its height and its right edge are the band's (it ended 20 short of the band's right
        // edge and 16 short of the row of buttons under it), which is drawn with the retry's corners.
        // From 055, written here in 056: given to reminder() — after a mark where one has room, else by its clauses in two or three lines —.
        this.rect(20, 1320, 740, 120, C.paper, 12); this.text(this.reminder(reminderText, 508), 36, 1324, 25, C.ink, 508, 'left', 112);
        this.button('network-retry', '重试/同步', 556, 1320, 204, 120, () => void this.retryServer(), 'primary', true, 30);
      }
    }
    if (this.windowSmall && !this.windowDismissed) this.windowNotice();
  }
  private header() {
    this.rect(0, 0, W, 158, C.deep);
    this.rect(30, 32, 58, 72, C.red, 4);
    this.text('山\n河', 37, 36, 22, C.paper, 44, 'center', 62, true);
    this.text('山河起业', 108, 29, 40, C.paper, 300, 'left', 60, true);
    this.text('有限物资 · 四十二城起家', 110, 88, 21, '#c5d2bd', 380, 'left', 28);
    this.text(this.saveMode(), 110, 122, 21, '#c5d2bd', 640, 'left', 28);
    this.text(`开元 ${this.state.day} 日`, 515, 37, 25, C.paper, 220, 'right');
    this.text(`领地 ${Object.keys(this.state.owned).length} / 42`, 515, 80, 22, '#c5d2bd', 220, 'right');
    const field = this.tab === 'network' ? this.serverView?.room?.battle : null;
    const daily = income(this.state);
    RESOURCE_KEYS.forEach((key, i) => {
      const x = 20 + i * 150;
      this.rect(x, 176, 140, 100, C.paper, 10);
      // From 054: the icon and the three boxes were set from the card's top, and the box of the rate ran from 255 to 281 — five past the
      // card's bottom —, its foot drawn on the card's last pixel row, on every screen (read on the 052 build's pictures). The four are
      // eight up: the boxes lie three inside the card at its top and at its bottom.
      this.resourceIcon(key, x + 17, 187);
      this.text(RESOURCE_NAMES[key], x + 40, 179, 21, C.muted, 90);
      this.text(short(field ? field.resources[key] : this.state.resources[key]), x + 12, 209, 31, C.ink, 118, 'center', 40, true);
      this.text(field ? '战场库存' : `${daily[key] >= 0 ? '+' : ''}${f(daily[key])}/日`, x + 5, 247, 20, C.muted, 130, 'center', 26);
    });
  }
  private resourceIcon(key: string, x: number, y: number) {
    if (key === 'food') { this.line([[x, y + 17], [x + 7, y - 3]], C.gold, 3); for (let i = 0; i < 3; i++) this.poly([[x + 4, y + i * 5], [x - 3, y - 5 + i * 5], [x - 4, y + 3 + i * 5]], C.gold); }
    else if (key === 'wood') { this.poly([[x, y - 7], [x - 10, y + 11], [x + 10, y + 11]], C.green); this.rect(x - 2, y + 9, 4, 10, '#907d55'); }
    else if (key === 'gold') { this.circle(x, y + 5, 10, C.gold); this.rect(x - 3, y + 2, 6, 6, C.paper); }
    else this.poly([[x - 10, y + 12], [x - 7, y - 2], [x + 4, y - 7], [x + 12, y + 10]], key === 'iron' ? '#647c7c' : '#a7a996');
  }
  private section(title: string, subtitle: string, width = 720) { this.text(title, 30, 306, 34, C.ink, 390, 'left', 48, true); this.text(subtitle, 30, 358, 22, C.muted, width); }
  private saveMode() {
    if (this.saveError) return '存档异常 · 详见页面下方提示';
    return this.online ? '本机服务器模式 · 公共战场不随菜单/后台暂停' : '本地模式 · 档案未经服务器认证';
  }
  private objective() {
    const owned = Object.keys(this.state.owned).length;
    if (this.state.won) return this.profileDurable && (this.online ? this.profile.archives.length > 0 : this.profile.archives.some(a => a.campaignId === this.profile.active.campaignId))
      ? '四十二城已统一 · 前往档案配置远征编队' : '统一完成但尚未安全封存 · 请重试保存';
    if (this.state.buildings.farm < 2) return '初建家园：升级农田，让军粮供应更充足';
    if (owned === 0) return '初次出征：招募乡勇，攻下青岚州第一座山寨';
    if (!this.state.owned['r1-city']) return '立足青岚：沿商道推进，拿下第一座州城';
    return `逐鹿六州：已占领 ${owned} 处据点，向帝都推进`;
  }
  // The reasons of the note as one paragraph, for what the list cannot hold — the note as 046 to 049 drew it when it had
  // more reasons than lines —, its reasons closed with the marks the engine carries down to the next line ("，" and
  // "。"), not with "；" and "：", which it leaves at the start of one; the hint, if there is one, in a paragraph of its own.
  private mergedNote(named: string[], hint: string, hinted: boolean): string {
    return named.map(part => part.replace('：', '，')).join('。') + '。' + (hinted ? '\n' + hint + '。' : '');
  }
  // The note of the home card when it has more reasons than its four lines (050): the short resources two to a
  // line behind one heading — "来源不足：木材缺3750、石料缺3000；", or in the other form of the rules
  // "库存不足，可采补足：木材缺40、石料缺30；" —, each with the amount it is short of what the heading counts; the
  // other reasons a line each; the hint last with what the heading left out — that stock and what can be collected
  // were both counted. Until 050 such a note stayed one paragraph, and on the 049 build the engine cut "… 石料来源不" /
  // "足，库存0 …", "缺" / "2000。" and "银" / "两来源不足", and in the other form "… 石料库存不" / "足，需…".
  // A reason before the shortage is counted a line and measured, and the caller writes it first. Every line ends
  // with a mark and is whole where the engine draws it: a note that leaves a line of its box unused is drawn one
  // size larger, so a line is measured at that size then. What does not hold in the lines of the box is given
  // back as '', and the caller leaves the reasons to the engine as one paragraph. The numbers are those of the
  // note's box: 22 written, a line of 28, 114 high and 684 wide.
  private listedNote(named: string[], lead: string, hint: string, hinted: boolean, size: number, line: number, height: number, width: number): string {
    // What the rules write of a resource that cannot be paid (Rules.ts): short of what can be collected too, or
    // short in stock alone — then what can be collected makes it up, and the note does not need its amounts.
    // From 062: the rules write the amounts with their thousands separator; the digits are read back without it, and what a resource is
    // short of is written as the page writes every amount.
    const SHORT = /^(\S+?)(来源不足：库存[\d,]+、可采[\d,]+，缺([\d,]+)|库存不足：需([\d,]+)，现有([\d,]+)，可采[\d,]+)$/,
      HEADING: Record<string, string> = { 来源不足: '来源不足：', 库存不足: '库存不足，可采补足：' }, kindOf = (found: RegExpExecArray) => found[2].slice(0, 4);
    const amount = (digits: string) => Number(digits.replace(/,/g, '')),
      short = named.map(part => SHORT.exec(part)), shortBy = (found: RegExpExecArray) => found[3] ? amount(found[3]) : amount(found[4]) - amount(found[5]);
    if (!short.some(Boolean)) return '';
    const rows: { text: string, kind: string, count: number }[] = [];
    // The short resources kind by kind, two to a row behind the heading of their kind; the other reasons a line each.
    // The kinds in the order they are met; a Set is not walked with for…of (the engine's build would read it as an array).
    const kinds = Array.from(new Set(short.flatMap(found => found ? [kindOf(found)] : [])));
    for (const kind of kinds) {
      for (const found of short) {
        if (!found || kindOf(found) !== kind) continue;
        const row = rows[rows.length - 1], said = found[1] + '缺' + f(shortBy(found));
        if (row?.kind === kind && row.count === 1) { row.text += '、' + said; row.count = 2; }
        else rows.push({ text: (row?.kind === kind ? '' : HEADING[kind]) + said, kind, count: 1 });
      }
    }
    named.forEach((part, at) => { if (!short[at]) rows.push({ text: part, kind: '', count: 1 }); });
    const lines = rows.map((row, at) => row.text + (at < rows.length - 1 || hinted ? '；' : '。')).concat(hinted ? ['库存加可采仍不够；' + hint + '。'] : []),
      count = lines.length + (lead ? 1 : 0);
    const drawn = count * line * (size + 1) / size <= height ? size + 1 : size;
    return count <= Math.floor(height / line) && lines.concat(lead ? [lead] : []).every(item => measureText(item, drawn) <= width) ? lines.join('\n') : '';
  }
  private home() {
    this.section('青禾村', `议事厅 ${this.state.buildings.hall} 级  /  ${['初聚烟火', '村落渐兴', '商旅云集', '城郭初成', '一方重镇', '王业之基', '山河都府'][Math.min(6, this.state.buildings.hall - 1)]}`, 590);
    this.button('help', '玩法', 632, 290, 124, 120, () => { this.modal = 'help'; this.render(); }, 'plain');
    this.village();
    this.text(this.objective(), 32, 890, 23, C.green, 716, 'left', 50, true);
    const b = BUILDINGS.find(item => item.id === this.selected)!;
    const level = this.state.buildings[b.id];
    const cost = buildingCost(this.state, b.id), reason = buildReason(this.state, b.id), budget = budgetWarning(this.state, cost);
    // The shortage message repeats its checkpoint hint after every resource; the card says it once.
    const hint = '未占领储备不计入，可回退检查点', parts = budget.replace(/。$/, '').split('；');
    // Array.from, not a spread: the engine's script build compiles a spread of a Set as if it were an array.
    const named = Array.from(new Set(parts.filter(part => part !== hint))), hinted = parts.includes(hint);
    // The hint is a paragraph at the end: the rules write it only behind a resource that is short, never alone.
    // What comes before the shortage: a reason of one line, by the rules — not under work in progress, where
    // the crew is named beside the title.
    const listed = [...named, ...(hinted ? [hint] : [])], lead = this.state.construction || reason === budget ? '' : reason;
    // A paragraph a reason where the four lines of the note hold them all: three resources short were one
    // paragraph, and the engine left its last reserve alone on a third line ("… 现有0，可采" / "7048。"). More
    // reasons than lines — four resources short and the hint, with a reason before them — are listed two to a
    // line behind one heading (listedNote, from 050: until then they stayed one paragraph, and on the 049 build
    // the engine cut "… 石料来源不" / "足，库存0 …", "缺" / "2000。" and "银" / "两来源不足"). What that cannot
    // hold in four lines stays one paragraph as before, its reasons closed with the marks the engine carries
    // down to the next line ("，" and "。"), not with "；" and "：", which it leaves at the start of one.
    const apart = !!budget && (lead ? 1 : 0) + listed.length <= 4, listedWell = apart ? '' : this.listedNote(named, lead, hint, hinted, 22, 28, 114, 684);
    const shortage = budget ? apart ? listed.join('；\n') + '。' : listedWell
      || this.mergedNote(named, hint, hinted) : '';
    const work = this.state.construction, done = this.state.won || level >= b.maxLevel, verb = level ? '升级' : '修建';
    // Why the button is grey is said once, below it, where four lines fit at full size: the
    // shortage and any other blocking reason before it. Work in progress is named beside the title.
    const note = work ? shortage || `施工期间不开新工程 · 竣工后可${verb}${b.name}`
      // A reason before the shortage has the first line whenever the shortage keeps its lines.
      : done ? reason : ((apart || listedWell) && lead ? lead + '\n' : lead) + shortage || '工匠待命 · 资源充足，可开工';
    this.rect(24, 932, 732, 380, C.paper, 16);
    this.text(`${b.name}  Lv.${level}`, 48, 944, 31, C.ink, 300, 'left', 40, true);
    if (work) this.text(`施工中：${BUILDINGS.find(item => item.id === work.id)?.name} · 剩余 ${work.remaining} 日`, 352, 944, 22, C.muted, 376, 'right', 40);
    this.text(b.description, 48, 986, 22, C.muted, 680, 'left', 34);
    this.text(level >= b.maxLevel ? '已达当前最高等级' : this.costs(cost), 48, 1024, 23, C.ink, 680, 'left', 32);
    this.button('build', level ? `升级${b.name}` : `修建${b.name}`, 48, 1062, 684, 120, () => this.doAction(() => build(this.state, b.id), true, { type: 'campaign', action: 'build', id: b.id }), 'primary', !reason && !this.paused && !this.state.won, 30);
    this.text(note, 48, 1190, 22, shortage && !done ? C.red : C.muted, 684, 'left', 114);
  }
  private village() {
    this.rect(24, 410, 732, 466, '#dce2c8', 20);
    this.poly([[24, 500], [24, 430], [70, 410], [150, 454], [255, 418], [348, 470], [450, 413], [550, 455], [650, 415], [756, 445], [756, 535]], '#c2cfb0');
    this.poly([[24, 493], [95, 455], [177, 497], [246, 465], [320, 511], [425, 460], [520, 496], [612, 449], [756, 501], [756, 550], [24, 550]], '#a0b695');
    this.line([[714, 480], [675, 540], [716, 605], [676, 672], [720, 735], [700, 804], [741, 875]], C.river, 32);
    this.line([[711, 480], [672, 540], [713, 605], [673, 672], [717, 735], [697, 804], [738, 875]], '#b6d4c9', 3);
    this.line([[70, 870], [130, 826], [330, 826], [540, 730], [500, 590], [330, 520]], '#ded0ad', 30);
    this.line([[110, 583], [610, 583]], '#ded0ad', 17);
    this.line([[105, 716], [609, 716]], '#ded0ad', 18);
    for (let i = 0; i < 18; i++) { const x = 42 + (i * 107 % 690), y = i < 9 ? 456 + i % 3 * 14 : 834 + i % 3 * 7; this.tree(x, y, 0.75 + (i % 3) * 0.15); }
    BUILDINGS.forEach((b, i) => {
      const x = 125 + i % 4 * 162, y = 535 + Math.floor(i / 4) * 130;
      const level = this.state.buildings[b.id];
      if (this.selected === b.id) { this.g.fillColor = this.color('#f2ebc9'); this.g.ellipse(x - W / 2, H / 2 - y - 10, 69, 38); this.g.fill(); }
      this.house(x, y, b.id, level, this.selected === b.id);
      this.rect(x - 65, y + 37, 130, 30, level ? C.paper : '#e6e6d5', 6);
      this.text(`${b.name}${level ? ` ${level}` : ' ＋'}`, x - 64, y + 36, 21, C.ink, 130, 'center', 30);
      this.hit(`building:${b.id}`, x - 73, y - 53, 146, 123, () => { this.selected = b.id; this.render(); });
    });
    this.text('点选建筑 · 安排建设', 46, 418, 21, C.deep, 300, 'left', 30);
    // From 052: on the grass right of the granary. It stood at 645, and its pole ran down through the name “粮仓 ＋” (seen on the 051 build).
    this.flag(700, 870, true);
    // From 052: on the paths, between the names of the buildings — two of the three stood on the names of the farm and of the barracks.
    for (const [x, y] of [[206, 591], [368, 725], [367, 818]]) { this.circle(x, y - 8, 4, '#ac7a57'); this.rect(x - 4, y - 3, 8, 12, C.red, 3); }
  }
  private tree(x: number, y: number, scale = 1) {
    this.rect(x - 2 * scale, y, 4 * scale, 12 * scale, '#817852');
    this.poly([[x, y - 25 * scale], [x - 14 * scale, y + 4 * scale], [x + 14 * scale, y + 4 * scale]], C.hill);
    this.poly([[x, y - 25 * scale], [x, y + 4 * scale], [x + 14 * scale, y + 4 * scale]], '#5e8167');
  }
  // From 060: the pole's height is given — 55 as everywhere else. The tents of a map fly 34: at 55 their pennants began 13 units
  // above the lower edge of the name tag of the place in the row over them, and only a sliver of the flag showed under it (two of the
  // four, the same two in every region; read on the 058 build's pictures). At 34 the pennant begins 2 units under the tag.
  private flag(x: number, y: number, own: boolean, height = 55) { this.line([[x, y], [x, y - height]], '#675d49', 3); this.poly([[x + 1, y - height], [x + 29, y - height + 6], [x + 20, y - height + 23], [x + 1, y - height + 19]], own ? C.owned : C.red); }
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
      const x = 24 + i * 123;
      const count = SITES.filter(s => s.region === i && this.state.owned[s.id] !== undefined).length;
      this.button(`region:${i}`, `${r.name}\n${count}/7`, x, 410, 117, 120, () => { this.region = i; this.siteId = SITES.find(s => s.region === i)!.id; this.render(); }, this.region === i ? 'primary' : 'secondary', true, 21);
    });
    this.regionMap();
    const site = SITES.find(s => s.id === this.siteId)!;
    const own = this.state.owned[site.id] !== undefined;
    this.rect(24, 954, 732, 358, C.paper, 16);
    this.text(`${site.name} · ${KIND_NAMES[site.kind]}`, 46, 968, 28, C.ink, 250, 'left', 42, true);
    if (own) {
      this.text(`已归附  /  治安 ${this.state.owned[site.id]}%`, 306, 972, 23, C.green, 428, 'left', 36);
      // From 061: the card of the capital no longer tells the player to take every place once the land is ours — “占领全部四十二处
      // 地点才能统一。” stood there at 42 / 42 (read on the 058 build's picture); the map's own sentence was set right in 060.
      this.text(this.state.won && site.kind === 'capital' ? '山河帝都，天下之都；六州四十二地已归一统。' : site.description, 46, 1014, 22, C.muted, 688, 'left', 40);
      this.text(`领地储量有限 · 安抚提高开采效率，需 ${f(pacifyCost(this.state, site.id))} 银`, 46, 1057, 22, C.muted, 688, 'left', 34);
      this.button('pacify', '安抚百姓 · 提升治安', 46, 1176, 688, 120, () => this.doAction(() => pacify(this.state, site.id), true, { type: 'campaign', action: 'pacify', id: site.id }), 'primary', this.state.owned[site.id] < 100 && !this.state.won, 30);
    } else {
      const est = forecast(this.state, site.id, this.tactic);
      this.text(`我军 ${f(est.attack)}  /  守军 ${f(est.defense)}  /  军粮 ${f(est.food)}`, 306, 970, 23, C.ink, 428, 'left', 40);
      TACTICS.forEach((t, i) => this.button(`tactic:${t.id}`, t.name, 46 + i * 234, 1014, 220, 120, () => { this.tactic = t.id; this.render(); }, this.tactic === t.id ? 'primary' : 'secondary', true, 26));
      const reason = attackReason(this.state, site.id, this.tactic);
      const risk = est.ratio >= 1.3 ? '优势明显' : est.ratio >= 1 ? '可胜，仍有伤亡' : '兵力不足，可能战败';
      // The verdict is coloured by its risk so it can be told at a glance; the words carry it too.
      // A clear win takes the brighter green of owned places: the button green is too close to the ink.
      this.text(reason || `${risk} · ${site.description}`, 46, 1138, 20, reason ? C.muted : est.ratio >= 1.3 ? C.owned : est.ratio >= 1 ? C.ink : C.red, 688, 'left', 32);
      this.button('attack', '出兵征讨', 46, 1176, 688, 120, () => { this.busy = { siteId: site.id, tactic: this.tactic, elapsed: 0 }; this.clock = 0; this.render(); }, 'danger', !reason && !this.state.won, 32);
    }
  }
  // From 060: the description of a region (REGIONS in Rules.ts) as the header of its map draws it — 266 wide, written at 20, in as
  // many lines as the box holds —, broken after a mark where the engine's filling cut a word: “云谷开疆：先修农田，整军剿” / “匪，拿下
  // 州城打开东路。”, “…骑兵减” / “20%，…”, “…粮木采集更快；弓” / “手提高20%…”, “…银税征收更快，城” / “防增10%；…” (read on the
  // 058 build's pictures). The lines make the sentence of the rules character for character (pages.test.mjs reads it), and each
  // leaves the box an em.
  private regionLines(region: number): string[] {
    return [
      ['云谷开疆：先修农田，', '整军剿匪，拿下州城', '打开东路。'],
      ['赤水沃野：粮税收集更快，', '乡勇战力提高10%。'],
      ['北原驰马：铁矿丰富，', '骑兵在无城防地点', '提高25%战力。'],
      ['苍山重关：石铁丰富；', '骑兵减20%，', '攻城车攻坚增15%。'],
      ['泽国粮仓：粮木采集更快；', '弓手提高20%，', '骑兵减弱10%。'],
      ['玄京重防：银税征收更快，', '城防增10%；', '须占全部42点。'],
    ][region];
  }
  private regionMap() {
    const x0 = 24, y0 = 542, width = 732, height = 366;
    this.rect(x0, y0, width, height, '#e0e3c9', 16);
    for (let i = 0; i < 6; i++) {
      const x = 65 + i * 123;
      this.poly([[x - 55, 668], [x + 5, 552 + i % 2 * 16], [x + 78, 668]], '#c0cbb1');
      this.poly([[x + 5, 552 + i % 2 * 16], [x + 32, 668], [x + 78, 668]], '#aaba9c');
    }
    this.line([[48, 700], [150, 714], [285, 692], [410, 726], [535, 800], [718, 810], [756, 838]], C.river, 22);
    this.line([[48, 698], [150, 712], [285, 690], [410, 724], [535, 798], [718, 808]], '#c2d9c6', 3);
    for (let i = 0; i < 24; i++) this.tree(50 + i * 139 % 676, 586 + i * 63 % 296, 0.6);
    const sites = SITES.filter(s => s.region === this.region);
    const xy = (s: typeof sites[number]) => [80 + s.x * 620, s.y > 0.7 ? 824 : s.y > 0.3 ? 716 : 606];
    for (const site of sites) for (const neighbor of site.neighbors) {
      const other = sites.find(s => s.id === neighbor); if (!other || site.id > other.id) continue;
      this.line([xy(site), xy(other)], '#c6b58d', 10); this.line([xy(site), xy(other)], '#eee3c7', 4);
    }
    // From 060: the description in lines of the page's own (regionLines) — and once every place of the region is ours it no longer
    // tells the player to take it: it says that the region is ours. “拿下州城打开东路” stood over the first region's seven places
    // taken, and “须占全部42点” over the land unified (read on the 058 build's pictures).
    const whole = sites.every(site => this.state.owned[site.id] !== undefined);
    const note = whole ? [this.state.won ? '四十二城已归一统。' : `${REGIONS[this.region].name}已全境归附。`] : this.regionLines(this.region);
    // From 064: on a backing of paper, as the tags of the places are. The lines stood over the mountains and the trees of the map's
    // corner and were hard to read — the first line at the map's top edge, the others across a tree (read on the 063 build's
    // pictures; the reader of 058's had it too). The box is as high as its lines, so the engine draws them at 20: in a box of three,
    // one line or two were drawn at 21, and one line stood in the middle of the box.
    this.rect(36, 548, 264, note.length * 28 + 8, C.paper, 10);
    this.text(note.join('\n'), 44, 552, 20, C.deep, 266, 'left', note.length * 28);
    for (const site of sites) {
      const [x, y] = xy(site), own = this.state.owned[site.id] !== undefined, available = canAttack(this.state, site.id);
      if (site.id === this.siteId) this.circle(x, y - 7, 42, '#f9f0cc', C.gold);
      if (['city', 'capital', 'fort', 'pass'].includes(site.kind)) this.castle(x, y, own, site.kind === 'capital');
      else if (site.kind === 'mine') this.house(x, y, 'mine', 1);
      else if (site.kind === 'village') this.house(x, y, 'homes', 1);
      else { this.poly([[x - 31, y + 13], [x, y - 33], [x + 31, y + 13]], '#9d7950'); this.poly([[x - 9, y + 13], [x, y - 12], [x + 10, y + 13]], '#4f5541'); this.flag(x + 27, y + 10, own, 34); } // from 060: a tent's flag, under the tag of the row above it at 55
      this.rect(x - 73, y + 28, 146, 50, C.paper, 7, site.id === this.siteId ? C.gold : undefined);
      this.text(site.name, x - 70, y + 27, 21, C.ink, 140, 'center', 28, true);
      this.text(own ? '✓ 已归附' : available ? `可征讨 · ${site.power}` : `未通路 · ${site.power}`, x - 70, y + 52, 21, C.muted, 144, 'center', 26);
      this.hit(`site:${site.id}`, x - 73, y - 42, 146, 121, () => { this.siteId = site.id; this.render(); });
    }
    this.text('✓ 已归附     旗帜：敌军据点     浅色道路：进军路线', 42, 912, 20, C.ink, 708, 'center', 28);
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
    this.text('驻军不按日扣粮；招募与出征消耗有限物资，先留好行军粮。', 36, 533, 22, C.muted, 710, 'left', 34);
    UNITS.forEach((unit, i) => {
      const x = 24 + i % 2 * 374, y = 580 + Math.floor(i / 2) * 368;
      this.rect(x, y, 358, 356, C.paper, 14);
      this.soldier(x + 44, y + 56, i);
      this.text(`${unit.name}  ${this.state.army[unit.id]}`, x + 92, y + 16, 28, C.ink, 246, 'left', 40, true);
      this.text(this.atMarks(unit.description, 22, 318), x + 20, y + 100, 22, C.muted, 318, 'left', 62); // from 054: “占1” was left at the end of a line
      // What five soldiers cost, on two lines cut after a separator, so no amount is
      // wrapped away from its resource.
      const five = this.costs(Object.fromEntries(RESOURCE_KEYS.map(k => [k, (unit.cost[k] || 0) * 5]))).split(' · '), half = Math.ceil(five.length / 2);
      this.text(`每队5名：${five.slice(0, half).join(' · ')}\n${five.slice(half).join(' · ')}`, x + 20, y + 164, 20, C.muted, 318, 'left', 54);
      const reason = recruitReason(this.state, unit.id, 5);
      this.button(`recruit:${unit.id}`, reason ? `招募 +5\n${reason}` : '招募 +5', x + 20, y + 222, 318, 120, () => this.doAction(() => recruit(this.state, unit.id, 5), true, { type: 'campaign', action: 'recruit', id: unit.id, count: 5 }), 'primary', !reason, reason ? 20 : 30);
    });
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
    this.rect(24, 412, 732, 84, C.paper, 14);
    this.text(this.objective(), 46, 418, 24, C.green, 688, 'left', 38, true);
    this.text(`仓储上限 ${f(capacity(this.state))} / 每种资源    战役 ${this.state.battles} 场`, 46, 456, 21, C.muted, 688, 'left', 32);
    this.button('chronicle:regions', '六州发展', 24, 508, 356, 120, () => { this.chroniclePage = 'regions'; this.render(); }, this.chroniclePage === 'regions' ? 'primary' : 'secondary', true, 28);
    this.button('chronicle:logs', '征程记录', 400, 508, 356, 120, () => { this.chroniclePage = 'logs'; this.render(); }, this.chroniclePage === 'logs' ? 'primary' : 'secondary', true, 28);
    if (this.chroniclePage === 'regions') {
      REGIONS.forEach((region, i) => {
        const x = 24 + i % 2 * 374, y = 640 + Math.floor(i / 2) * 180;
        const owned = SITES.filter(s => s.region === i && this.state.owned[s.id] !== undefined).length;
        const policy = this.state.policies[String(i)];
        const open = !policyReason(this.state, i, 'civil');
        this.button(`policy:${i}`, `${region.name}  ${owned}/7\n${policy ? `${policy === 'civil' ? '民生优先' : '军备优先'} · 本次路线已定` : open ? '州城已定 · 请选择发展方向' : '夺取州城后选择发展方向'}`,
          x, y, 358, 168, () => { this.region = i; this.policyChoice = policy || 'civil'; this.modal = 'policy'; this.render(); }, open ? 'primary' : 'secondary', true, 22);
      });
    } else {
      // From 052: the six latest entries. Eight were drawn, and the last two reached into the three buttons under the list (seen on the 051 build).
      const logs = this.state.logs.slice(-6).reverse();
      logs.forEach((log, i) => {
        const y = 648 + i * 82; this.circle(44, y + 24, 4, C.gold);
        if (i < logs.length - 1) this.line([[44, y + 31], [44, y + 101]], C.line);
        this.text(this.atMarks(log, 24, 665), 66, y, 24, C.ink, 665, 'left', 68);
      });
    }
    const checkpoint = checkpointInfo(this.state);
    this.button('rewind', `回退检查点\n第${checkpoint.day}日 / ${checkpoint.ownedCount}地`, 24, 1192, 236, 120, () => { this.modal = 'rewind'; this.render(); }, 'secondary', !this.state.won, 22);
    this.button('instructions', '玩法说明', 272, 1192, 236, 120, () => { this.modal = 'help'; this.render(); }, 'secondary', true, 26);
    this.button('reset', '重新开局', 520, 1192, 236, 120, () => { this.modal = 'reset'; this.render(); }, 'secondary', true, 26);
  }
  private footer() {
    if (this.online && this.serverView?.room) {
      this.button('go-battle', '返回共享战场', 24, 1442, 560, 120, () => this.switchTab('network'), 'primary', true, 30);
      this.button('pause', '菜单', 590, 1442, 166, 120, () => { this.paused = true; this.render(); }, 'secondary', true, 28);
    } else {
    // The day advance is separated from the automatic toggle by the harmless pause menu.
    this.button('next-day', this.state.won ? '起家战役已完成' : '推进一日 →', 24, 1442, 294, 120, () => { this.clock = 0; this.doAction(() => endDay(this.state), false, { type: 'campaign', action: 'day' }); }, 'primary', !this.busy && !this.paused && !this.state.won, 28);
    this.button('pause', '暂停', 324, 1442, 140, 120, () => { this.paused = true; this.render(); }, 'secondary', true, 24);
    this.button('auto', this.saveError ? '重试保存' : this.auto ? '自动：开' : '自动：关', 470, 1442, 140, 120, () => {
      if (this.saveError) { this.persist(); this.render(); return; }
      this.auto = !this.auto; this.clock = 0; this.render();
    }, 'secondary', !this.busy && (!this.state.won || !!this.saveError), 22);
    this.button('ledger', '物资账本', 616, 1442, 140, 120, () => { this.modal = 'ledger'; this.render(); }, 'secondary', true, 24);
    }
    this.rect(0, 1570, W, 118, C.paper);
    const tabs: { id: Tab; name: string; glyph: string }[] = [{ id: 'home', name: '家园', glyph: '舍' }, { id: 'world', name: '天下', glyph: '舆' }, { id: 'army', name: '军备', glyph: '武' }, { id: 'chronicle', name: '纪事', glyph: '录' }, { id: 'archives', name: '档案', glyph: '策' }, { id: 'network', name: '逐鹿', glyph: '战' }];
    tabs.forEach((t, i) => {
      const x = 6 + i * 129;
      if (this.tab === t.id) this.rect(x, 1579, 122, 95, C.mint, 14);
      this.text(t.glyph, x, 1581, 29, C.ink, 122, 'center', 41, true); this.text(t.name, x, 1625, 22, C.ink, 122, 'center', 37);
      this.hit(`tab:${t.id}`, x, 1570, 122, 118, () => this.switchTab(t.id));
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
    const y = this.overlay('旌旗出征', SITES.find(s => s.id === this.busy!.siteId)!.name, 570);
    const progress = Math.min(1, this.busy!.elapsed / 1.7);
    this.line([[100, y + 329], [680, y + 329]], C.sand, 8);
    for (let i = 0; i < 3; i++) { this.soldier(138 + i * 53 + progress * 90, y + 270, i); this.soldier(642 - i * 53 - progress * 90, y + 270, i, false); }
    this.text(progress < 0.4 ? '穿过山道，接近敌营……' : progress < 0.8 ? '两军交锋，旌旗相望……' : '战事将定，传令归营……', 72, y + 370, 26, C.ink, 636, 'center', 50);
    this.button('pause', '暂停战事', 240, y + 432, 300, 120, () => { this.paused = true; this.render(); }, 'secondary', true, 28);
  }
  private dialog() {
    if (this.paused) {
      const y = this.overlay('暂歇片刻', this.online && this.serverView?.room ? '这里只暂停本地菜单。共享战场持续推进，断线超过宽限会结算，请尽快返回。' : '日期、施工与单人战役动画已暂停。返回后不补算时间。', 400);
      this.button('resume', '继续山河之旅', 80, y + 186, 620, 120, () => { this.paused = false; this.clock = 0; this.render(); }, 'primary', true, 30);
      this.text(this.online ? '已确认行动由服务器保存；未知指令请返回重试' : '所有已完成行动均已尝试保存至本机', 80, y + 322, 22, C.muted, 620, 'center', 44); return;
    }
    if (this.modal === 'surrender') {
      const y = this.overlay('撤出此战？', '确认后本场判负，远征部队撤出。原统一档案与保存配置仍保留，可再约战。', 580);
      this.button('cancel-surrender', '继续战斗', 80, y + 230, 620, 120, () => { this.modal = ''; this.render(); }, 'secondary', true, 32);
      this.button('confirm-surrender', '确认撤军', 80, y + 390, 620, 120, () => { this.modal = ''; void this.battleOrder({ type: 'surrender' }); }, 'danger', true, 32); return;
    }
    if (this.modal === 'reset') {
      const y = this.overlay('另起山河', '替换当前未完成战役，回到青禾村。已安全封存的统一档案与出征配置保留；旧版存档不改。', 552);
      if (this.unreadable) this.text('无法读取的旧存档会先备份；备份失败则不重开。', 80, y + 185, 23, C.red, 620, 'left', 70);
      this.button('cancel', '保留当前征程', 80, y + 270, 620, 120, () => { this.modal = ''; this.render(); }, 'secondary', true, 28);
      this.button('confirm-reset', '确认重新开局', 80, y + 402, 620, 120, () => {
        if (this.online) { this.modal = ''; void this.sendServer({ type: 'campaign', action: 'new' }).then(ok => { if (ok) { this.tab = 'home'; this.draft = null; this.auto = false; this.render(); } }); return; }
        const result = this.storage.startNewCampaign();
        if (!result.ok || !result.profile) { this.modal = ''; this.notice(result.message); return; }
        this.profile = result.profile; this.profileDurable = true; this.state = result.profile.active.state; this.draft = null;
        this.unreadable = false; this.saveError = ''; this.auto = false; this.busy = null; this.clock = 0; this.tab = 'home'; this.selected = 'farm'; this.region = 0; this.siteId = 'r1-bandit'; this.tactic = 'steady'; this.modal = ''; this.toast = ''; this.render();
      }, 'danger', true, 28); return;
    }
    if (this.modal === 'ledger') { this.ledgerDialog(); return; }
    if (this.modal === 'policy') { this.policyDialog(); return; }
    if (this.modal === 'rewind') {
      const checkpoint = checkpointInfo(this.state);
      const y = this.overlay('回到州级检查点', `恢复到第${checkpoint.day}日、已占${checkpoint.ownedCount}处据点的完整状态。`, 668);
      // From 061: a sentence to a line, made at 25. Left to the engine at 26, the first line was filled to “… 治安与战报全部撤”
      // and the second began with “回。不能保留 …” (read on the 058 build's picture): the first sentence is 24 em, four more
      // than the 620 of the box at 26, and a line at 25. The box is two lines high (70), as the subtitle of a dialog: in one of
      // three lines (110) the engine draws a text of two lines one size above what it is written at — at 26 there — and breaks
      // its first line as before. The middle of the box is where the middle of the old one was (186 + 55).
      this.text(this.atMarks('此后建设、军队、库存、矿藏、治安与战报全部撤回。不能保留后续战利品，也不会额外发放资源。', 25, 620), 80, y + 206, 25, C.ink, 620, 'left', 70);
      this.text(`已回退 ${this.state.rewinds} 次 · 旧版v1存档不受影响`, 80, y + 306, 23, C.muted, 620, 'left', 44);
      this.button('cancel-rewind', '继续当前征程', 80, y + 386, 620, 120, () => { this.modal = ''; this.render(); }, 'secondary', true, 28);
      this.button('confirm-rewind', '确认回退 · 替换后续进度', 80, y + 522, 620, 120, () => {
        if (this.online) { this.modal = ''; this.auto = false; void this.sendServer({ type: 'campaign', action: 'rewind' }); return; }
        const restored = decodeSave(encodeSave(this.state));
        const action = restoreCheckpoint(restored);
        if (!action.ok) { this.modal = ''; this.notice(action.message); return; }
        const saved = this.storage.saveCampaign(restored);
        if (!saved.ok || !saved.profile) { this.saveError = saved.message; this.modal = ''; this.notice('保存失败，当前进度未回退。'); return; }
        this.profile = saved.profile; this.profileDurable = true;
        this.state = restored; this.auto = false; this.clock = 0; this.modal = ''; this.saveError = ''; this.notice(action.message);
      }, 'danger', true, 28); return;
    }
    if (this.modal === 'battle-orders') {
      this.battleOrders(); return;
    }
    if (this.modal === 'battle-help') {
      const y = this.overlay('逐鹿战场 · 操作与规则', '', 1200);
      this.text('共享战场不会因帮助、菜单或后台暂停。\n对局中请尽快返回。', 80, y + 105, 30, C.muted, 620, 'left', 90);
      const tips = [
        ['壹 · 配置与开战', '服务器成长完成42点后，到档案选择兵员和补给并保存。创建或加入六位码房间，双方准备开战。'],
        ['贰 · 行军与撤回', '先点己方部队，再点相邻地点并行军。途中选择出发点可撤回；部队交会时会自动交战。'],
        ['叁 · 分兵与补兵', `点「编队 / 补兵」：每方最多${BATTLE_RULES.squadSlots}队。可分兵5名、合并同地停驻队。补兵数量可切换1/5名；需己方连通营地、已解锁兵种和足额物资。`],
        ['肆 · 补给与视野', '据点连到本营，并留有粮食。断供降低战力，持续30秒开始损耗；粮铁储量有限。灰色地点未侦察。'],
        ['伍 · 怎样获胜', `持续控制中城可得分，达到${BATTLE_RULES.scoreTarget}分、攻破敌本营或让敌无法续战，即获胜。最长${BATTLE_RULES.timeLimit / 60}分钟，比积分，相同则平局。`],
        ['陆 · 断线与原档', '断线宽限累计，重连不清零。未知指令请保留页面重试；撤军判负。战损只影响远征副本，不扣原档。'],
      ];
      tips.slice(this.battleHelpPage * 2, this.battleHelpPage * 2 + 2).forEach(([title, text], i) => {
        this.text(title, 80, y + 200 + i * 334, 36, C.green, 620, 'left', 54, true);
        // From 063: broken by the page, at the size the engine draws it at (39: four lines in a box of five) — after a mark where one
        // has room, else by its clauses, in five lines at most. Left to the engine, every tip cut a word (“…到档案选” / “择兵员…”, “…并行” /
        // “军。…”, “…即获” / “胜。…”; read on the 057 build's pictures). The fifth has a comma more: without it one clause is seventeen
        // characters, longer than a line at 39, and no line can be made of it.
        this.text(this.byClauses(text, 39, 620, 5), 80, y + 254 + i * 334, 38, C.ink, 620, 'left', 280);
      });
      this.button('battle-help-prev', '上一页', 80, y + 910, 190, 120, () => { this.battleHelpPage--; this.render(); }, 'secondary', this.battleHelpPage > 0, 32);
      this.text(`${this.battleHelpPage + 1} / 3`, 280, y + 940, 32, C.muted, 220, 'center', 54);
      this.button('battle-help-next', '下一页', 510, y + 910, 190, 120, () => { this.battleHelpPage++; this.render(); }, 'secondary', this.battleHelpPage < 2, 32);
      this.button('close-battle-help', '返回逐鹿', 80, y + 1048, 620, 120, () => { this.modal = ''; this.render(); }, 'primary', true, 32); return;
    }
    if (this.modal === 'help') {
      const y = this.overlay('从一村，到天下', '不必急着出征。让田里有粮，营中有兵，再争万里山河。', 906);
      const tips = [
        ['壹 · 有限家底', '五种资源都有剩余储量。升级建筑提高开采速度，不会凭空增加矿藏；仓满暂停采集。'],
        ['贰 · 从容经营', '推进一日结算施工和采集。驻军不每日扣粮，招募和出征才消耗军粮；无离线推进。'],
        ['叁 · 六州取舍', '完整征服42点。夺取州城后，到纪事选择重民生或重军备；选择影响本次发展路线。'],
        ['肆 · 留有退路', '新州开始前自动保存完整检查点。重大失误可从纪事回退，不能叠加已撤回的战利品。'],
        ['伍 · 统一封存', '42点归一后封存档案。服务器模式完成的档案可配置编队、到逐鹿约战；本地练习档不兑换联机战力。'],
      ];
      tips.forEach(([title, text], i) => { this.text(title, 80, y + 186 + i * 113, 26, C.green, 620, 'left', 38, true); this.text(text, 80, y + 225 + i * 113, 23, C.ink, 620, 'left', 65); });
      this.button('close', '开始经营', 80, y + 766, 620, 120, () => { this.modal = ''; this.render(); }, 'primary', true, 30); return;
    }
    const battle = this.state.lastBattle;
    const won = this.modal === 'victory';
    const y = this.overlay(won ? '山河一统' : battle?.won ? '捷报传来' : '暂退整军', won ? this.saveError ? '六州统一，但本次封存尚未安全保存。请勿关闭页面，返回后重试保存。' : this.online ? '六州归一，服务器已记录本次统一。到档案配置兵员与补给，再进入逐鹿创建或加入房间。' : '六州归一，本地档案已封存。可配置练习编队；联机必须在服务器模式独立完成成长。' : this.atMarks(battle?.text || '', 25, 636), 668);
    // From 060: the castle of a lost report is the enemy's — it stood there as ours, roofs and flag green, under “暂退整军” (read on
    // the 058 build's picture).
    this.castle(390, y + 245, won || !!battle?.won, won);
    if (battle) {
      this.text(`我军战力 ${f(battle.attack)}   /   敌军 ${f(battle.defense)}`, 80, y + 310, 26, C.ink, 620, 'center', 45);
      this.text(`本次损失 ${battle.losses} 名兵员`, 80, y + 362, 24, C.muted, 620, 'center', 42);
      // The loot on two lines cut after a separator, as what five soldiers cost is on the recruit page: with
      // amounts of three digits the one line was wider than its box, and the engine left the last amount alone
      // on the second line ("… 铁锭 10 · 银两" / "65") or cut the name of its resource ("… 铁锭 100 · 银" / "两 160").
      const loot = battle.won ? this.costs(battle.reward).split(' · ') : [], cut = Math.ceil(loot.length / 2);
      this.text(battle.won ? `缴获：${loot.slice(0, cut).join(' · ')}${loot.length > cut ? `\n${loot.slice(cut).join(' · ')}` : ''}` : '兵败非终局。建设农田、补充兵员，再择战术出征。', 80, y + 416, 23, C.ink, 620, 'center', 80);
    }
    this.button('close-result', won ? '查看统一成果' : '收下战报', 80, y + 528, 620, 120, () => { this.modal = ''; this.render(); }, 'primary', true, 30);
  }
  private networkPage() {
    const field = this.serverView?.room?.battle;
    this.section('双人逐鹿', field ? '绿己方 · 红敌方 · 灰迷雾；先选部队和地点，再行军' : '分兵争路，凭险守城。共享战场由服务器统一推进。', 590);
    this.button('battle-help', '战场规则', 632, 290, 124, 120, () => { this.battleHelpPage = 0; this.modal = 'battle-help'; this.render(); }, 'plain');
    if (!this.online) {
      this.rect(24, 414, 732, 580, C.paper, 18);
      this.castle(390, 540, true, true);
      this.text('连接权威服务器', 50, 620, 34, C.ink, 680, 'center', 56, true);
      // From 063: the second paragraph is written in two lines, after its first sentence — left to the engine, it cut “身份” in two
      // (“……当前为本机演示身” / “份，…”; read on the 057 build's picture). Written out, not given to byClauses: the tests of the battle
      // draw this page without the page's helpers (test/battle.test.mjs), and the sentence is fixed. The first paragraph is left to the
      // engine: its break leaves the amount at the head of the second line with its word (054).
      this.text('联机成长与本地练习分开：必须先在服务器记录下完成42点，再用自己的远征档案参战。\n\n已有本地档不会上传、扣除或覆盖。\n当前为本机演示身份，不是公开账号服务。', 58, 700, 26, C.muted, 664, 'left', 210);
      this.button('connect-online', '进入服务器战役', 48, 1060, 684, 120, () => void this.connectOnline(), 'primary', true, 32);
      this.text(this.connectNote(this.netError || '需要从同源联机预览地址打开，普通静态预览没有服务器。'), 48, 1200, 24, C.muted, 684, 'left', 110);
      return;
    }
    const room = this.serverView!.room;
    if (!room) {
      const archive = this.selectedArchive();
      this.rect(24, 414, 732, 276, C.paper, 16);
      this.text(`服务器战役：${Object.keys(this.state.owned).length} / 42`, 48, 432, 30, C.ink, 680, 'left', 54, true);
      this.text('房间只接受这台服务器保存的本人档案。\n先在档案页保存满足预算的出征配置。', 48, 496, 25, C.muted, 680, 'left', 95);
      const loadout = archive ? this.profile.loadouts[archive.id] : null;
      const ready = !!archive && !!loadout && assessLoadout(archive, loadout).ready;
      this.text(ready ? '✓ 已有可用编队，准备约战' : '尚无就绪编队：完成战役后到档案配置', 48, 616, 24, C.ink, 680, 'left', 48);
      this.button('room-create', '创建双人房间', 24, 716, 732, 120, () => { if (archive) void this.sendServer({ type: 'create-room', archiveId: archive.id }); }, 'primary', ready, 32);
      this.rect(24, 850, 732, 120, C.paper, 14, C.line);
      this.codeInput(44, 850, 692, 120);
      const code = this.roomCode.trim().toUpperCase();
      const validCode = /^[A-Z]{6}$/.test(code);
      this.button('room-join', !ready ? '先保存可用出征编队' : validCode ? '加入此房间' : '请输入6位英文字母房间码', 24, 984, 732, 120, () => { if (archive) void this.sendServer({ type: 'join-room', code, archiveId: archive.id }); }, 'primary', ready && validCode, 32);
      this.button('room-configure', '去档案配置 / 查看成长', 24, 1118, 732, 120, () => this.switchTab(archive ? 'archives' : 'world'), 'secondary', true, 30);
      this.text('双方准备后锁定档案与配置。\n战损仅作用于远征副本，完成后可再次约战。', 40, 1246, 24, C.muted, 700, 'left', 70); // from 054: “可再” was left at the end of a line
      return;
    }
    if (room.phase === 'waiting') {
      this.rect(24, 414, 732, 500, C.paper, 18);
      this.text('房间码', 48, 440, 25, C.muted, 684, 'center', 50);
      this.text(room.code, 48, 505, 58, C.ink, 684, 'center', 100, true);
      this.text('将房间码告诉另一位玩家', 48, 615, 23, C.muted, 684, 'center', 45);
      for (let i = 0; i < 2; i++) {
        const side = i === 0 ? 'a' : 'b', player = room.players.find(p => p.side === side);
        // A side the server has not heard from lately is said to be away, whatever it had prepared.
        this.text(`${side === room.side ? '你' : '对手'} · ${player ? !player.connected ? '连接中断' : player.ready ? '已准备' : '等待准备' : '尚未加入'}`, 66, 715 + i * 80, 30, C.ink, 648, 'left', 60, true);
      }
      const ready = !!room.players.find(p => p.side === room.side)?.ready;
      this.button('room-ready', ready ? '取消准备' : '确认编队 · 准备', 24, 948, 732, 120, () => void this.sendServer({ type: 'ready', ready: !ready }), 'primary', true, 32);
      this.button('room-leave', '离开房间', 24, 1090, 732, 120, () => void this.sendServer({ type: 'leave-room' }), 'secondary', true, 32);
      this.text('对手看不到你的完整成长档案与储备。\n对局开始前请双方确认网络状态。', 48, 1224, 24, C.muted, 684, 'left', 88);
      return;
    }
    const battle = room.battle;
    if (!battle) {
      if (room.result) {
        this.rect(24, 414, 732, 300, C.paper, 18);
        this.text(room.result.winner === 'draw' ? '此战平局' : room.result.winner === room.side ? '此战告捷' : '整军再来', 48, 450, 36, C.ink, 684, 'center', 60, true);
        this.text(`${this.battleReason(room.result.reason, room.result.winner, room.side)}\n已恢复服务器保存的终局结果。\n原统一档案与物资没有被消耗。`, 48, 540, 24, C.muted, 684, 'center', 140);
      } else if (room.reason === 'server restart') {
        // The reason the server gives for a room it lost already says that the match was interrupted.
        this.text(`${this.battleReason(room.reason)}\n没有可恢复的终局记录，不自动授予胜利。`, 48, 470, 29, C.ink, 684, 'left', 200);
      } else {
        // From 057: a room the server did not lose and that has neither a battle nor a result never began a match — the server keeps
        // the result of every match it ends. Until 056 this spoke of a match cut short to a player whose room had ended while they
        // waited in it alone (the run 478 of 056 read it on the lobby page).
        const ended: Record<string, string> = { 'both-disconnected': '双方都断开了连接' };
        this.text(`房间已结束：${ended[room.reason || ''] || this.battleReason(room.reason || '服务器会话结束')}\n没有开过对局，不判胜负。`, 48, 470, 29, C.ink, 684, 'left', 200);
      }
      this.button('room-leave', '返回房间大厅', 24, 780, 732, 120, () => void this.sendServer({ type: 'leave-room' }), 'primary', true, 32); return;
    }
    this.battleMap();
    if (battle.status === 'ended') {
      // From 054: with the network reminder shown its band takes 1320 to 1440, and the card, drawn to 1354, lay under it for its
      // last 34 units. The card is 42 shorter then, its three parts ten higher: it ends eight above the band.
      const lift = this.networkReminder() ? 10 : 0;
      this.rect(24, 1044, 732, lift ? 268 : 310, C.paper, 16);
      this.text(battle.winner === 'draw' ? '此战平局' : battle.winner === room.side ? '此战告捷' : '整军再来', 48, 1058 - lift, 36, C.ink, 684, 'center', 52, true);
      this.text(`${this.battleReason(battle.reason, battle.winner, room.side)}\n原统一档案与物资没有被消耗。`, 48, 1116 - lift, 24, C.muted, 684, 'center', 72);
      this.button('room-leave', '返回大厅 · 再次约战', 48, 1196 - lift, 684, 120, () => void this.sendServer({ type: 'leave-room' }), 'primary', true, 32); return;
    }
    const squads = battle.squads.filter(s => s.side === room.side);
    if (!squads.some(s => s.id === this.selectedSquad)) this.selectedSquad = squads[0]?.id || '';
    // Each button also says where the squad stands or where it is marching. The map gives one
    // figure a side for each place, so the buttons are where a player finds a particular squad.
    squads.forEach((s, i) => {
      const heading = s.moving ? s.moving.to : s.nodeId;
      const where = (s.moving ? '往' : '在') + (BATTLE_NODES.find(n => n.id === heading)?.name || '未知地点');
      this.button(`squad:${s.id}`, `${squadLabel(s.id)} · ${Object.values(s.units).reduce((a, b) => a + b, 0)}兵\n${where}`, 24 + i * 246, 1040, 234, 120, () => { this.selectedSquad = s.id; this.render(); }, s.id === this.selectedSquad ? 'primary' : 'secondary', true, 32);
    });
    const squad = squads.find(s => s.id === this.selectedSquad);
    const node = BATTLE_NODES.find(n => n.id === this.battleNode)!;
    const observed = battle.nodes.find(n => n.id === node.id)!;
    const detail = !observed.visible ? '未侦察' : observed.homeHp !== null ? `城防 ${observed.homeHp}` : observed.stock !== null ? `储量 ${observed.stock}` : '战略据点';
    const trouble = this.networkReminder(), orders = trouble ? 1198 : 1254;
    const status = squad ? squad.moving ? `行军 ${squad.moving.remaining}秒，可选择出发地撤回` : squad.supplied ? '补给畅通 · 只能选择相邻地点' : '补给中断 · 尽快连通己方道路' : '暂无部队，选择己方本营尝试招募';
    this.text(trouble ? `目标：${node.name} · ${detail}` : `目标：${node.name} · ${detail}\n${status}`, 34, trouble ? 1162 : 1164, trouble ? 24 : 30, C.ink, 710, 'left', trouble ? 34 : 84);
    // These hints use only our filtered view; the server still validates every order.
    const moveReason = !squad ? '请选择己方部队' : squad.moving
      ? node.id === squad.moving.from ? '' : node.id === squad.moving.to ? '已在前往该地' : '途中只能撤回出发点'
      : node.id === squad.nodeId ? '部队已在此地' : BATTLE_NODES.find(n => n.id === squad.nodeId)!.neighbors.includes(node.id) ? '' : '请选择相邻地点';
    this.button('battle-move', moveReason || (squad?.moving ? '撤回出发点' : '向目标行军'), 24, orders, 356, 120, () => { if (squad) void this.battleOrder({ type: 'move', squadId: squad.id, to: node.id }); }, 'primary', !moveReason, 32);
    this.button('battle-orders', '编队 / 补兵', 400, orders, 356, 120, () => { this.modal = 'battle-orders'; this.render(); }, 'secondary', true, 32);
    // While the other side is away, the line under the map says so instead of the latest event.
    if (!trouble) this.text(foeAwayNotice(room.players, room.side) || battle.events.slice(-1).join(''), 32, 1374, 24, C.muted, 716, 'left', 48);
  }
  private battleOrders() {
    const room = this.serverView?.room, battle = room?.battle;
    const y = this.overlay('编队与补兵', battle ? `战斗持续推进。${homeStatus(battle).text}` : '战斗持续推进。请同步战场状态。', ORDER_PANEL_HEIGHT);
    if (!room || !battle || battle.status !== 'playing') {
      this.text('战场已结束，请返回查看结算。', 80, y + 240, 32, C.ink, 620, 'center', 100);
      this.button('close-battle-orders', '返回战场', 80, y + 1240, 620, 120, () => { this.modal = ''; this.render(); }, 'primary', true, 32); return;
    }
    const squads = battle.squads.filter(s => s.side === room.side);
    const squad = squads.find(s => s.id === this.selectedSquad);
    const node = BATTLE_NODES.find(n => n.id === this.battleNode)!;
    this.text(`部队：${squad ? squadLabel(squad.id) : '暂无'} · 目标：${node.name}`, 80, y + 180, 32, C.ink, 620, 'left', 52, true);
    const selectedStatus = ownSquadStatus(battle, this.selectedSquad);
    if (selectedStatus) {
      this.text(selectedStatus.composition, 80, y + 232, 32, C.ink, 620, 'left', 90);
      this.text(`${selectedStatus.position}\n${selectedStatus.supply}`, 80, y + 324, 28, C.muted, 620, 'left', 86);
    } else this.text('暂无所选己方部队；返回地图重新选择，或在营地补兵。', 80, y + 232, 30, C.muted, 620, 'left', 176);
    this.text(`战场库存：粮${battle.resources.food} 木${battle.resources.wood} 铁${battle.resources.iron} 银${battle.resources.gold}`, 80, y + 416, 28, C.ink, 620, 'left', 58);
    const mergeTarget = squad && !squad.moving ? squads.find(s => s.id !== squad.id && s.nodeId === squad.nodeId && !s.moving) : undefined;
    this.button('battle-merge', mergeTarget ? '合并同地部队' : '需同地停驻两队', 402, y + 616, 298, 120, () => {
      if (mergeTarget && squad) void this.battleOrder({ type: 'merge', squadId: squad.id, targetId: mergeTarget.id });
    }, 'secondary', !!mergeTarget, 32);
    const index = Math.max(0, UNITS.findIndex(u => u.id === this.battleUnit));
    this.button('battle-unit', `兵种：${UNITS[index].name}\n点击切换`, 80, y + 484, 298, 120, () => { this.battleUnit = UNITS[(index + 1) % UNITS.length].id; this.render(); }, 'secondary', true, 30);
    this.button('battle-recruit-count', `补兵：${this.battleRecruitCount}名\n点击切换1 / 5`, 402, y + 484, 298, 120, () => { this.battleRecruitCount = this.battleRecruitCount === 5 ? 1 : 5; this.render(); }, 'secondary', true, 30);
    const splitReason = !squad ? '请选择部队' : squad.moving ? '行军中不可分兵'
      : squads.length >= BATTLE_RULES.squadSlots ? '队伍已满'
      : squad.units[this.battleUnit] < 5 ? `${UNITS[index].name}不足5名`
      : Object.values(squad.units).reduce((sum, count) => sum + count, 0) <= 5 ? '需保留原队兵员' : '';
    this.button('battle-split', splitReason || '分兵 5', 80, y + 616, 298, 120, () => { if (squad) void this.battleOrder({ type: 'split', squadId: squad.id, unit: this.battleUnit, count: 5 }); }, 'secondary', !splitReason, 32);
    const unit = UNITS[index];
    const count = this.battleRecruitCount;
    const recruitReason = battleRecruitReason(battle, node.id, unit.id, count);
    this.button('battle-recruit', recruitReason || `补充${count}${unit.name}`, 80, y + 816, 620, 120, () => void this.battleOrder({ type: 'recruit', unit: unit.id, count, nodeId: node.id }), 'primary', !recruitReason, 32);
    const recruitCost = RESOURCE_KEYS.filter(key => unit.cost[key]).map(key => `${RESOURCE_NAMES[key][0]}${unit.cost[key]! * count}`).join('  ');
    this.text(`补充${count}${unit.name}：${recruitCost}`, 80, y + 748, 30, C.ink, 620, 'left', 60);
    this.text(this.toast || foeAwayNotice(room.players, room.side) || battle.events.slice(-1).join(''), 80, y + ORDER_FEEDBACK_Y, 28, C.muted, 620, 'left', 120);
    this.button('battle-surrender', '撤出此战（判负，保留原档）', 80, y + 1092, 620, 120, () => { this.modal = 'surrender'; this.render(); }, 'secondary', true, 30);
    this.button('close-battle-orders', '返回地图', 80, y + 1240, 620, 120, () => { this.modal = ''; this.render(); }, 'primary', true, 32);
  }
  private codeInput(x: number, y: number, w: number, h: number) {
    // Configure labels before __preload; attaching an active EditBox first creates
    // default labels which remain visible after assigning replacement labels.
    const node = new Node('RoomCodeInput'); node.active = false; node.layer = this.node.layer; this.layer.addChild(node);
    node.setPosition(x - W / 2 + w / 2, H / 2 - y - h / 2); node.addComponent(UITransform).setContentSize(w, h);
    // From 054: the engine's own flag for capitals (InputFlag.INITIAL_CAPS_ALL_CHARACTERS). It keeps the label in capitals and, on
      // the web, shows its own HTML input in capitals while the input has the focus (edit-box-impl.ts, _updateInputType: text-transform),
      // so a code typed in small letters is seen in capitals as it is typed, not only once the focus leaves the input. What is typed
      // is not changed by it; the page keeps uppercasing what it keeps.
      const edit = node.addComponent(EditBox); edit.maxLength = 6; edit.string = this.roomCode; edit.inputFlag = EditBox.InputFlag.INITIAL_CAPS_ALL_CHARACTERS;
    const labelNode = new Node('Value'); labelNode.layer = this.node.layer; node.addChild(labelNode);
    const labelTransform = labelNode.addComponent(UITransform); labelTransform.setContentSize(w - 20, h); labelTransform.setAnchorPoint(0, 1);
    const label = labelNode.addComponent(Label); label.string = ''; label.fontSize = 32; label.color = this.color(C.ink); label.horizontalAlign = Label.HorizontalAlign.CENTER; label.verticalAlign = Label.VerticalAlign.CENTER;
    // From 052: a label keeps the box the engine gives the labels of an edit box — the box of the input — and centres its text in
    // it. Left to the engine's default (None) a label takes the size of its text where the engine sets it, the top-left corner of
    // the input: so the code stood from 012 to 051.
    label.overflow = Label.Overflow.CLAMP;
    const placeholderNode = new Node('Placeholder'); placeholderNode.layer = this.node.layer; node.addChild(placeholderNode);
    const placeholderTransform = placeholderNode.addComponent(UITransform); placeholderTransform.setContentSize(w - 20, h); placeholderTransform.setAnchorPoint(0, 1);
    const placeholder = placeholderNode.addComponent(Label); placeholder.string = '点击输入6位房间码'; placeholder.fontSize = 27; placeholder.color = this.color(C.muted); placeholder.horizontalAlign = Label.HorizontalAlign.CENTER; placeholder.verticalAlign = Label.VerticalAlign.CENTER; placeholder.overflow = Label.Overflow.CLAMP;
    edit.textLabel = label; edit.placeholderLabel = placeholder; edit.inputMode = EditBox.InputMode.SINGLE_LINE;
      // From 053: the label of the code is set to the middle again. The engine sets a text label to the top when it is given to an
      // edit box whose input mode is still ANY — the mode an edit box is made with — and a mode set later only turns wrapping
      // off: until 052 the placeholder was centred and the code typed stood at the top of the input.
      label.verticalAlign = Label.VerticalAlign.CENTER;
    node.on('text-changed', (box: EditBox) => { this.roomCode = box.string.toUpperCase(); }, this);
    node.on('editing-did-began', () => { this.editingCode = true; }, this);
    node.on('editing-did-ended', () => {
      this.editingCode = false; this.roomCode = edit.string.toUpperCase();
      // Tab traversal resumes after this callback. Rebuilding synchronously would
      // register the replacement as the next input and focus it before layout.
      this.scheduleOnce(() => { if (node.isValid && !this.editingCode) this.render(); }, 0);
    }, this);
    node.active = true;
  }
  private async battleOrder(order: BattleCommand) { await this.sendServer({ type: 'battle', order }); }
  private battleMap() {
    const room = this.serverView!.room!, battle = room.battle!;
    this.rect(24, 412, 732, 120, C.deep, 14);
    this.text(`积分 ${battle.scores[room.side]} : ${battle.scores[room.side === 'a' ? 'b' : 'a']}`, 44, 427, 31, C.paper, 365, 'left', 48, true);
    this.text(`${Math.floor(battle.tick / 60)}:${String(battle.tick % 60).padStart(2, '0')} / ${Math.floor(battle.timeLimit / 60)}分`, 435, 430, 25, C.paper, 290, 'right', 44);
    const status = homeStatus(battle), urgent = ['occupied', 'nearby', 'destroyed'].includes(status.warning);
    if (urgent) this.rect(36, 477, 708, 45, C.red, 8);
    this.text(status.text, 44, 480, 27, C.paper, 688, 'left', 38, urgent);
    this.rect(24, 532, 732, 502, '#e0e3c9', 16);
    // Spread the same authoritative graph into four spacious mobile rows;
    // presentation positions never change roads, distance costs, or vision.
    const xy = (id: string) => {
      if (id === 'center') return [390, 815];
      const [kind, side] = id.split('-');
      const base: Record<string, number[]> = { home: [105, 815], food: [105, 691], iron: [105, 939], pass: [247, 691], ford: [247, 939], tower: [247, 567], camp: [247, 815] };
      const point = base[kind]; return [side === 'a' ? point[0] : W - point[0], point[1]];
    };
    for (const n of BATTLE_NODES) for (const other of n.neighbors) if (n.id < other) this.line([xy(n.id), xy(other)], '#b5b59d', 4);
    for (const n of BATTLE_NODES) {
      const [x, y] = xy(n.id), observed = battle.nodes.find(s => s.id === n.id)!;
      const selected = n.id === this.battleNode;
      this.circle(x, y, selected ? 28 : 24, !observed.visible ? '#a5afa2' : observed.owner === room.side ? C.owned : observed.owner ? C.red : C.gold, selected ? C.paper : undefined);
      this.text(n.kind === 'home' ? '营' : n.kind === 'city' ? '城' : n.kind === 'camp' ? '屯' : n.kind === 'tower' ? '望' : n.kind === 'food' ? '粮' : n.kind === 'iron' ? '铁' : '关', x - 22, y - 22, 26, C.paper, 44, 'center', 44, true);
      this.rect(x - 58, y + 31, 116, 32, C.paper, 5);
      this.text(n.name, x - 58, y + 31, 22, C.ink, 116, 'center', 32);
      // One figure a side, every squad standing here added up. The line is "我400/敌400"
      // at its widest (three squads a side, 400 soldiers an army) and keeps its size in a
      // 132 box; squads listed one by one ("我115/我115/敌200/敌50") were shrunk to about half.
      const strength = (side: string) => battle.squads.filter(s => s.nodeId === n.id && s.side === side).reduce((sum, s) => sum + Object.values(s.units).reduce((a, b) => a + b, 0), 0);
      const mine = strength(room.side), foe = strength(room.side === 'a' ? 'b' : 'a');
      const line = [mine ? `我${mine}` : '', foe ? `敌${foe}` : ''].filter(Boolean).join('/');
      // From 054: the roads are drawn first, and the upright roads of each side pass behind the figure of the place above; the
      // name has a plate of its own and the figure had none, so the road showed between “我” and “45” and over and under them (read
      // on the 052 build's pictures). The figure is drawn on a plate the colour of the panel, as wide as its text and six on either
      // side, one under the name's plate and one above the next row: the road is seen to reach it and to leave it.
      if (line) { const plate = Math.ceil(measureText(line, 22)) + 12; this.rect(x - plate / 2, y + 67, plate, 28, '#e0e3c9'); this.text(line, x - 66, y + 66, 22, C.ink, 132, 'center', 30, true); }
      // 120 design pixels = ~45 CSS pixels on 360×640 SHOW_ALL. Rows are
      // 124 apart, so the enlarged hit regions never overlap neighbouring nodes.
      this.hit(`battle-node:${n.id}`, x - 60, y - 28, 120, 120, () => { this.battleNode = n.id; this.render(); });
    }
  }
  private selectedArchive(): Archive | undefined {
    if (!this.profileDurable) return undefined;
    const archives = this.profile.archives;
    if (!archives.length) return undefined;
    const selected = archives.find(a => a.id === this.profile.selectedArchiveId);
    return selected || archives[Math.min(this.archiveIndex, archives.length - 1)];
  }
  private changeArchive(direction: number) {
    const archive = this.selectedArchive();
    if (!archive) return;
    const archives = this.profile.archives;
    const index = (archives.findIndex(a => a.id === archive.id) + direction + archives.length) % archives.length;
    this.persist();
    if (this.saveError) { this.render(); return; }
    if (this.online) { this.profile.selectedArchiveId = archives[index].id; this.archiveIndex = index; this.draft = null; this.render(); return; }
    const result = this.storage.selectArchive(archives[index].id);
    if (!result.ok || !result.profile) { this.notice(result.message); return; }
    this.profile = result.profile; this.archiveIndex = index; this.draft = null; this.render();
  }
  private editDraft(archive: Archive, kind: 'army' | 'resources', id: string, step: number) {
    const lockReason = this.online ? loadoutLockReason(this.serverView?.room || null) : '';
    if (lockReason) { this.notice(lockReason); return; }
    const draft = this.draft || emptyLoadout(archive);
    const current = kind === 'army' ? draft.army[id] : draft.resources[id as keyof Resources];
    const owned = kind === 'army' ? archive.army[id] : archive.resources[id as keyof Resources];
    const amount = Math.min(owned, Math.max(0, current + step));
    try { this.draft = setLoadoutAmount(archive, draft, kind, id, amount); this.render(); }
    catch { this.notice('配置无效：只能携带当前档案拥有的兵种与物资。'); }
  }
  private archives() {
    this.section('统一档案', '完整42地才封存。每份家底独立，远征副本不消耗原档。');
    const archive = this.selectedArchive();
    if (!archive) {
      this.rect(24, 418, 732, 450, C.paper, 18);
      this.castle(390, 555, true, true);
      this.text('尚无已保存的统一档案', 52, 620, 31, C.ink, 676, 'center', 55, true);
      // From 064: the progress and the hint under it were one text of three lines — of one colour and one spacing — and read as one
      // sentence, “本次进度 0/42 拿下最后一个据点后，自动保存…” (read on the 058 build's pictures by a reader that looks at
      // pictures only; still on 063's). The progress is a line of its own, in ink; the hint a text of two lines under it.
      if (this.saveError) this.text('当前保存异常，档案不会被标为安全封存。\n请返回重试保存或保留原档后重新开局。', 60, 695, 25, C.muted, 660, 'center', 126);
      else {
        this.text(`本次进度 ${Object.keys(this.state.owned).length}/42`, 60, 695, 25, C.ink, 660, 'center', 35, true);
        this.text('拿下最后一个据点后，\n自动保存本次资源、军队、建筑和政策。', 60, 742, 25, C.muted, 660, 'center', 70);
      }
      this.text(`没有统一期限，也没有统一后的额外发展期。\n${this.online ? '完成这场服务器成长后，即可配置编队参加本机约战。' : '本地练习档不能兑换联机战力；联机需独立成长。'}`, 48, 935, 25, C.muted, 684, 'center', 110);
      this.button('archive-return', '返回天下 · 继续征程', 24, 1130, 732, 120, () => this.switchTab('world'), 'primary', true, 30);
      return;
    }
    const archives = this.profile.archives;
    const index = archives.findIndex(a => a.id === archive.id);
    const indexText = `第 ${index + 1} / ${archives.length} 份 · 第${archive.day}日统一`;
    // Archive and view navigation share one row so every control on this page keeps a
    // 120 design pixel target (44 CSS pixels at 360×640). Page content ends by 1212,
    // leaving 1218-1286 for feedback and 1292-1412 for the two primary actions.
    const reminder = this.networkReminder();
    this.button('archive-prev', '‹ 上一份', 24, 414, 138, 120, () => this.changeArchive(-1), 'secondary', archives.length > 1);
    this.button('archive-summary', '封存成果', 174, 414, 210, 120, () => { this.archiveView = 'summary'; this.render(); }, this.archiveView === 'summary' ? 'primary' : 'secondary');
    this.button('archive-loadout', '出征配置', 396, 414, 210, 120, () => { this.archiveView = 'loadout'; this.render(); }, this.archiveView === 'loadout' ? 'primary' : 'secondary');
    this.button('archive-next', '下一份 ›', 618, 414, 138, 120, () => this.changeArchive(1), 'secondary', archives.length > 1);
    if (this.archiveView === 'summary') {
      this.rect(24, 546, 732, 666, C.paper, 16);
      this.text(indexText, 48, 560, 23, C.ink, 684, 'left', 40, true);
      this.text(this.online ? '六州归一 · 服务器封存' : '六州归一 · 本地封存', 48, 606, 31, C.ink, 660, 'left', 48, true);
      this.text(this.online ? '本机服务器记录的完成战役 / 非生产账号认证' : '未认证 / 不可直接用于正式联机', 48, 660, 23, C.muted, 660, 'left', 38);
      RESOURCE_KEYS.forEach((key, i) => {
        const x = 48 + i * 140; this.resourceIcon(key, x + 20, 738);
        this.text(RESOURCE_NAMES[key], x + 37, 721, 22, C.muted, 95, 'left', 30);
        this.text(f(archive.resources[key]), x, 765, 27, C.ink, 130, 'center', 42, true);
      });
      UNITS.forEach((unit, i) => {
        const y = 826 + i * 54; this.text(unit.name, 48, y, 25, C.ink, 290, 'left', 42);
        this.text(`${archive.army[unit.id]} 名`, 420, y, 27, C.ink, 285, 'right', 42, true);
      });
      const civil = Object.values(archive.policies).filter(p => p === 'civil').length;
      const military = Object.values(archive.policies).filter(p => p === 'military').length;
      this.text(`民生 ${civil} 州 / 军备 ${military} 州 · 议事厅 ${archive.buildings.hall} 级`, 48, 1056, 24, C.ink, 660, 'left', 44);
      this.text(`场景 ${archive.seed} · ${archive.rulesVersion}\n仅当前库存可携带，未开采储量不兑换出征物资。`, 48, 1108, 22, C.muted, 660, 'left', 90);
      this.button('archive-start-loadout', '选择本档案 · 配置远征', 24, 1292, 472, 120, () => { this.archiveView = 'loadout'; this.render(); }, 'primary', true, 30);
      if (reminder) this.button('network-retry', '重试/同步', 508, 1292, 248, 120, () => void this.retryServer(), 'primary', true, 30); // from 054: the retry is green wherever it is, as in its other three places
      else this.button('archive-new-campaign', '另开成长路线\n（保留已有档案）', 508, 1292, 248, 120, () => { this.modal = 'reset'; this.render(); }, 'secondary', true, 24);
      return;
    }
    if (!this.draft || this.draft.archiveId !== archive.id) this.draft = this.profile.loadouts[archive.id] || emptyLoadout(archive);
    const draft = this.draft;
    const assessment = assessLoadout(archive, draft);
    const lockReason = this.online ? loadoutLockReason(this.serverView?.room || null) : '';
    this.rect(24, 542, 732, 96, C.deep, 14);
    // From 054: the two labels and the two lines under them were set from the banner's top, and the second line ended its box two units
    // above the banner's bottom, its foot one pixel row above the edge (read on the 052 build's pictures). The four are four up: nine
    // above the first and eight under the last.
    // From 067: the amounts carry their thousands separator, as the cards of the header over this banner write theirs (“6,500”, from
    // 058) and as a battle report writes its strengths (from 061). Until 066 the banner wrote “军力价值 2429 / 4000” under cards that
    // read “3,704” and “6,500” (read on the 066 build's pictures: the archive of the online run). A day and the seed of a scene stay
    // as they are, as everywhere in the game. A label with six digits and their two commas is drawn as it was without them.
    this.text(`载重 ${f(assessment.weight)} / ${f(assessment.weightLimit)}`, 44, 544, 26, C.paper, 345, 'left', 40, true);
    this.text(`军力价值 ${f(assessment.value)} / ${f(assessment.valueLimit)}`, 390, 544, 26, C.paper, 345, 'left', 40, true);
    // Two lines, each its own sentence: the archive with the day and the strength, then the sentence that the limits
    // are not a standard of matchmaking. On one line of 700 at 19 the sentence was within two digits of the edge of
    // its box, and from the tenth archive on, or with a fourth digit in the day before a strength of five digits,
    // the engine drew it at 18 (read on the 048 build).
    this.text(`${indexText} · 基础战力 ${f(assessment.power)}\n上限为调试参数，非正式匹配标准`, 42, 584, 19, '#c5d2bd', 700, 'left', 48);
    // From 064: the two were each as wide as the column under it and began where it begins, and read as the headers of two
    // columns — “兵种” over 粮食、石料、银两 while the supplies were shown (read on the 058 build's pictures by a reader that
    // looks at pictures only, its first finding of the local game; still so on 063's). A pair in the middle of the row now,
    // narrower than a column.
    this.button('loadout:army', '兵种', 134, 646, 248, 120, () => { this.draftPage = 'army'; this.render(); }, this.draftPage === 'army' ? 'primary' : 'secondary');
    this.button('loadout:resources', '补给', 398, 646, 248, 120, () => { this.draftPage = 'resources'; this.render(); }, this.draftPage === 'resources' ? 'primary' : 'secondary');
    const kind = this.draftPage, step = kind === 'army' ? 5 : 50;
    const rows = kind === 'army' ? UNITS.map(u => ({ id: u.id, name: u.name })) : RESOURCE_KEYS.map(key => ({ id: key, name: RESOURCE_NAMES[key] }));
    // Two columns of full-height steppers. Each +/- button fills its cell, so the hit
    // area is exactly what is drawn; amounts and ownership stay beside their controls.
    rows.forEach((row, i) => {
      const x = 24 + (i % 2) * 374, y = 774 + Math.floor(i / 2) * 124;
      const amount = kind === 'army' ? draft.army[row.id] : draft.resources[row.id as keyof Resources];
      const owned = kind === 'army' ? archive.army[row.id] : archive.resources[row.id as keyof Resources];
      this.rect(x, y, 358, 120, C.paper, 9);
      this.text(row.name, x + 12, y + 6, 23, C.ink, 102, 'left', 32, true);
      this.text(f(amount), x + 12, y + 38, 30, C.ink, 102, 'left', 44, true);
      // From 058: what the player owns is written as the header of the page writes the same amount — with its thousands separator —
      // where that fits the 104 of this line: the largest storehouse holds 11,400 of a kind, and “拥有 11,400” is 105.5 wide at 20 in Noto
      // Sans SC — the engine would draw it at 19 —; from ten thousand on the digits stand as they are. Until 057 the line was plain.
      const ownedText = measureText(`拥有 ${f(owned)}`, 20) <= 104 ? f(owned) : `${owned}`;
      this.text(`拥有 ${ownedText}`, x + 12, y + 87, 20, C.muted, 104, 'left', 28);
      this.button(`loadout:${row.id}:minus`, `－${step}`, x + 114, y, 120, 120, () => this.editDraft(archive, kind, row.id, -step), 'secondary', !lockReason && amount > 0, 30);
      this.button(`loadout:${row.id}:plus`, `＋${step}`, x + 234, y, 120, 120, () => this.editDraft(archive, kind, row.id, step), 'secondary', !lockReason && amount < owned, 30);
    });
    // The remaining cell (or row) explains the step without touching any control.
    if (rows.length % 2) {
      this.rect(398, 1022, 358, 120, C.paper, 9);
      this.text('每点一次 ±50。\n所有携带的物资都\n计入载重与军力价值。', 412, 1032, 22, C.muted, 332, 'left', 100); // from 054: the term 军力价值 was cut in two
    } else {
      this.rect(24, 1022, 732, 120, C.paper, 9);
      this.text('每点一次 ±5 名。兵员合计决定载重与军力价值；至少携带 1 名兵，粮食不少于兵数的一半。\n带不走的兵员与物资仍留在原档，不会损失。', 40, 1028, 22, C.muted, 704, 'left', 108);
    }
    const verdict = this.atMarks(lockReason || (assessment.ready ? '✓ 配置符合本地预算，可保存；不代表已进入对战。' : assessment.reasons.join('；')), 23, 708);
    // From 060: the reasons are in red, as the note of the home card is when a resource is short. They were in ink like the line that
    // says the loadout can be saved: over the budget the banner, the reasons and the button were drawn as ever, only the button grey
    // (read on the 058 build's picture).
    this.text(verdict, 36, 1156, 23, !lockReason && !assessment.ready ? C.red : C.ink, 708, 'left', 56);
    this.button('save-loadout', lockReason ? this.serverView?.room?.phase === 'waiting' ? '先取消准备再保存' : '对局结束后可保存' : '保存出征配置', 24, 1292, 472, 120, () => {
      const currentLock = this.online ? loadoutLockReason(this.serverView?.room || null) : '';
      if (currentLock) { this.notice(currentLock); return; }
      this.persist();
      if (this.saveError) { this.render(); return; }
      if (this.online) { void this.sendServer({ type: 'loadout', archiveId: archive.id, loadout: draft }); return; }
      const result = this.storage.saveLoadout(draft);
      if (!result.ok || !result.profile) { this.notice(result.message); return; }
      this.profile = result.profile; this.profileDurable = true;
      this.notice('练习配置已保存，原档物资未扣除。联机需独立完成服务器成长。');
    }, 'primary', assessment.ready && !lockReason, 30);
    if (reminder) this.button('network-retry', '重试/同步', 508, 1292, 248, 120, () => void this.retryServer(), 'primary', true, 30); // from 054: the retry is green wherever it is, as in its other three places
    else if (this.online) this.button('loadout-to-room', lockReason ? this.serverView?.room?.phase === 'waiting' ? '返回房间\n取消准备后可编辑' : '返回战场\n本场编队已锁定' : '前往逐鹿\n创建或加入房间', 508, 1292, 248, 120, () => this.switchTab('network'), 'secondary', true, 24);
    else this.text(`规则 ${EXPEDITION_RULES.version}\n本地档案不能兑换联机战力`, 506, 1298, 20, C.muted, 252, 'center', 104);
  }
  private ledgerDialog() {
    const y = this.overlay('山河物资账本', '库存是已采集物资；储量是仍可开采的家底。建设提速，不增加源头总量。', 1346);
    this.button('ledger:home', '家园', 72, y + 176, 146, 120, () => { this.ledgerRegion = -1; this.render(); }, this.ledgerRegion === -1 ? 'primary' : 'secondary', true, 26);
    REGIONS.forEach((region, i) => this.button(`ledger:region:${i}`, region.name, 226 + i % 3 * 154, y + 176 + Math.floor(i / 3) * 124, 146, 120, () => { this.ledgerRegion = i; this.render(); }, this.ledgerRegion === i ? 'primary' : 'secondary', true, 24));
    const available = reserveSummary(this.state);
    // From 060: the heading was one text, left-aligned, its three words set apart by spaces — “当前库存” stood over the empty
    // left of its column, whose numbers end at 419, and “已开放地点剩余可采” began over the stock column (read on the 058 build's
    // pictures). Three texts now, each over its own column as the numbers of the rows stand: the name at the left of its column,
    // the two amounts where they end.
    this.text('资源', 121, y + 452, 23, C.muted, 120, 'left', 40);
    this.text('当前库存', 249, y + 452, 23, C.muted, 170, 'right', 40);
    this.text('已开放地点剩余可采', 445, y + 452, 23, C.muted, 235, 'right', 40);
    RESOURCE_KEYS.forEach((key, i) => {
      const row = y + 506 + i * 66;
      this.resourceIcon(key, 96, row + 11);
      this.text(RESOURCE_NAMES[key], 121, row, 25, C.ink, 120, 'left', 40);
      this.text(f(this.state.resources[key]), 249, row, 26, C.ink, 170, 'right', 40, true);
      this.text(f(available[key]), 445, row, 26, C.ink, 235, 'right', 40);
      this.line([[80, row + 54], [700, row + 54]], C.line);
    });
    const rows = reserveRows(this.state).filter(row => row.region === this.ledgerRegion);
    // Three amounts on the first line and two on the second, each a line of its own: left to the engine, the
    // line broke where the amounts put it, inside one of them ("…银两 7," / "048").
    const totals = RESOURCE_KEYS.map(key => `${RESOURCE_NAMES[key]} ${f(rows.reduce((sum, row) => sum + row.remaining[key], 0))}`);
    // From 060: “（含未占领地点）” is said while some place of what the tab lists is not ours — after the land was unified the title
    // of the home tab still said it (read on the 058 build's picture).
    const scope = this.ledgerRegion < 0 ? SITES : SITES.filter(site => site.region === this.ledgerRegion);
    this.text(`${this.ledgerRegion < 0 ? '家园' : REGIONS[this.ledgerRegion].name} · 尚存储量${scope.some(site => this.state.owned[site.id] === undefined) ? '（含未占领地点）' : ''}`, 80, y + 856, 25, C.ink, 620, 'left', 45, true);
    this.text(`${totals.slice(0, 3).join(' / ')}\n${totals.slice(3).join(' / ')}`, 80, y + 910, 23, C.ink, 620, 'left', 75);
    this.text(rows.map(row => `${row.unlocked ? '✓' : '未占'} ${row.name}`).join(' · '), 80, y + 994, 22, C.muted, 620, 'left', 104);
    this.text('仓满停采，不浪费储量；储量耗尽后停产。新领地的物资需要先占领，不能预支。', 80, y + 1110, 23, C.muted, 620, 'left', 85);
    this.button('close-ledger', '返回经营', 80, y + 1206, 620, 120, () => { this.modal = ''; this.render(); }, 'primary', true, 30);
  }
  private policyDialog() {
    const current = this.state.policies[String(this.region)];
    const y = this.overlay(`${REGIONS[this.region].name} · 发展方略`, '夺取州城后选择。当前战役内不可随意切换；回退会连同整州进度一起撤销。', 816);
    this.button('policy:civil', '重民生', 80, y + 186, 298, 120, () => { this.policyChoice = 'civil'; this.render(); }, this.policyChoice === 'civil' ? 'primary' : 'secondary', true, 30);
    this.button('policy:military', '重军备', 402, y + 186, 298, 120, () => { this.policyChoice = 'military'; this.render(); }, this.policyChoice === 'military' ? 'primary' : 'secondary', true, 30);
    // A paragraph a sentence: as one paragraph the civil policy's first line ran a third of an em past its box in
    // the font the game is played in, and its second began with the semicolon, which the engine does not carry down.
    this.text(policyDescription(this.policyChoice).replace('；', '；\n'), 80, y + 318, 27, C.ink, 620, 'left', 120);
    this.text(current ? `本州已选择：${current === 'civil' ? '重民生' : '重军备'}` : policyReason(this.state, this.region, this.policyChoice) || '可以选择；请先比较两条路线。', 80, y + 450, 24, C.muted, 620, 'left', 78);
    this.button('confirm-policy', '确认本州方略', 80, y + 544, 620, 120, () => {
      this.modal = ''; this.doAction(() => choosePolicy(this.state, this.region, this.policyChoice), true, { type: 'campaign', action: 'policy', region: this.region, policy: this.policyChoice });
    }, 'primary', !policyReason(this.state, this.region, this.policyChoice) && !this.state.won, 30);
    this.button('cancel-policy', '暂不决定 / 返回', 80, y + 676, 620, 120, () => { this.modal = ''; this.render(); }, 'secondary', true, 28);
  }
  // Drawn in sheet units and so large here: at the scale of a phone held sideways (about a
  // quarter) the title is still about 30 CSS pixels. The whole sheet takes every touch except
  // the one on going on.
  private windowNotice() {
    this.makeLayer('WindowNotice');
    this.rect(0, 0, W, H, C.deep);
    this.hit('window-notice', 0, 0, W, H, () => {});
    this.text('画面太小', 40, 430, 132, C.paper, 700, 'center', 190, true);
    // From 059: the engine centres a line by its advance, and the full-width mark each line of the three texts below ends with keeps its
    // ink in the left third of its em — their ink stood 16 to 19 design units left of the title's and of the button's (read on the 058
    // build at the four sizes too small for the sheet). Their boxes are moved right by three tenths of their size — 18 and 17 —, and
    // still end inside the sheet.
    this.text('字会小到看不清。', 58, 650, 60, C.paper, 700, 'center', 90);
    this.text('手机请转回竖屏，\n或退出分屏；\n电脑请把窗口拉大。', 58, 770, 60, C.paper, 700, 'center', 252);
    this.text('游戏不会因此暂停。', 57, 1050, 56, C.mint, 700, 'center', 84);
    this.button('window-continue', '仍然继续', 70, 1190, 640, 240, () => { this.windowDismissed = true; this.render(); }, 'secondary', true, 60);
  }
  /** Read-only observability for browser acceptance. No mutation/debug actions are exposed. */
  getSnapshot() {
    return JSON.parse(JSON.stringify({
      ...this.state, tab: this.tab, selected: this.selected, region: this.region, siteId: this.siteId,
      tactic: this.tactic, paused: this.paused, auto: this.auto, modal: this.modal,
      phase: this.busy ? 'battle' : this.state.won ? 'won' : 'playing', saveError: this.saveError,
      income: income(this.state), armySize: armySize(this.state), armyCapacity: armyCapacity(this.state),
      reserveSummary: reserveSummary(this.state), checkpointInfo: checkpointInfo(this.state),
      legacyPresent: this.legacyPresent, saveKey: SAVE, multiplayerAvailable: this.online,
      online: this.online, netBusy: this.netBusy, netError: this.netError,
      battleSelection: { nodeId: this.battleNode, squadId: this.selectedSquad, unit: this.battleUnit, recruitCount: this.battleRecruitCount },
      server: this.serverView ? { playerId: this.serverView.playerId, revision: this.serverView.revision, room: this.serverView.room, verifiedCampaigns: this.serverView.verifiedCampaigns } : null,
      archiveCount: this.profileDurable ? this.profile.archives.length : 0,
      archives: this.profileDurable ? this.profile.archives.map(({ id, campaignId, verification, resources, army, policies, day }) => ({ id, campaignId, verification, resources, army, policies, day })) : [],
      activeCampaignId: this.profile.active.campaignId, selectedArchiveId: this.selectedArchive()?.id || null,
      savedLoadouts: this.profileDurable ? this.profile.loadouts : {}, draft: this.draft,
      assessment: this.draft && this.selectedArchive() ? assessLoadout(this.selectedArchive()!, this.draft) : null,
      toast: this.toast, buttons: this.hits.map(({ id, x, y, w, h, enabled }) => ({ id, x: x + w / 2, y: y + h / 2, w, h, enabled })),
      window: { small: this.windowSmall, dismissed: this.windowDismissed },
        htmlInputRighted: this.htmlInputRighted,
    }));
  }
}
