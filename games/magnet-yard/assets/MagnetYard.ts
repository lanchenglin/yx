import {
  _decorator,
  Color,
  Component,
  EventTouch,
  Game,
  game,
  Graphics,
  Label,
  Node,
  ResolutionPolicy,
  sys,
  UITransform,
  Vec3,
  view,
} from "cc";
import { DouyinSidebar } from "./DouyinSidebar";
import {
  BOTTOM,
  CORE_Y,
  H,
  LANES,
  DUTIES,
  ROSTER,
  REPAIR_HOLD,
  type Duty,
  PARTS,
  PAD_HOLD,
  PAD_RADIUS,
  LEVELS,
  LEVEL_NAME,
  type Difficulty,
  rearAngle,
  RED_LINE,
  REACH,
  Shift,
  TOP,
  W,
  WAVES,
} from "./Shift";

const { ccclass } = _decorator;
const deep = "#0C1D29",
  navy = "#152D39",
  steel = "#244351",
  edge = "#486673";
const muted = "#B4C5C3",
  paper = "#FCF2DC",
  lime = "#D7F475",
  orange = "#FFA06C";
const blue = "#99DDEC",
  rust = "#A65A45",
  soot = "#352F31",
  cold = "#2D5562";
const palette = new Map<string, Color>();
function color(s: string) {
  let c = palette.get(s);
  if (!c) {
    c = new Color(s);
    palette.set(s, c);
  }
  return c;
}
const recordKey = (d: Difficulty, duty: Duty) =>
  duty !== "night"
    ? `magnet-yard.roster.${duty}.${d}.best-score.v1`
    : d === "normal"
      ? "magnet-yard.furnace-defense.best-score.v1"
      : `magnet-yard.${d}.seven-wave.best-score.v1`;
const diffBox = (i: number): Box => ({
  x: 22 + i * 117,
  y: 548,
  w: 112,
  h: 48,
});
const dutyBox = (i: number): Box => ({
  x: 22 + (i % 2) * 176,
  y: 203 + Math.floor(i / 2) * 64,
  w: 170,
  h: 55,
});
const sidebarKey: Box = { x: 258, y: 150, w: 110, h: 45 };
const dutyColors = [lime, blue, orange, paper];
const levelMenu: Box = { x: 22, y: 681, w: 346, h: 43 };
const digits = (n: number) => String(n).padStart(2, "0");
type Kind = Shift["enemies"][number]["kind"];
type Box = { x: number; y: number; w: number; h: number };
const primary: Box = { x: 22, y: 734, w: 346, h: 58 };
const pauseKey: Box = { x: 308, y: 55, w: 60, h: 46 };
const resumeKey: Box = { x: 47, y: 481, w: 296, h: 58 };
const cardBox = (i: number): Box => ({
  x: 22,
  y: 352 + i * 108,
  w: 346,
  h: 90,
});
const inside = (b: Box, x: number, y: number) =>
  x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const routeColor = (id: number) =>
  id === 6 ? paper : [blue, orange, lime][Math.floor(id / 2)];
const routeName = (id: number) =>
  id === 6 ? "检修" : ["聚磁", "破甲", "控轨"][Math.floor(id / 2)];
const laneNames = ["左轨", "中轨", "右轨"];
const CLUTCH_LINE = CORE_Y - 55;

// Native print primitives. Geometry and input share the same top-left portrait space.
class Ink {
  constructor(readonly g: Graphics) {}
  rect(x: number, y: number, w: number, h: number, c: string) {
    if (w <= 0 || h <= 0) return;
    this.g.fillColor = color(c);
    this.g.fillRect(x - W / 2, H / 2 - y - h, w, h);
  }
  dot(x: number, y: number, r: number, c: string) {
    this.g.fillColor = color(c);
    this.g.circle(x - W / 2, H / 2 - y, r);
    this.g.fill();
  }
  ring(x: number, y: number, r: number, c: string, width = 1) {
    this.g.strokeColor = color(c);
    this.g.lineWidth = width;
    this.g.circle(x - W / 2, H / 2 - y, r);
    this.g.stroke();
  }
  path(p: number[], c: string, width = 1, fill = false) {
    const g = this.g;
    g.moveTo(p[0] - W / 2, H / 2 - p[1]);
    for (let i = 2; i < p.length; i += 2)
      g.lineTo(p[i] - W / 2, H / 2 - p[i + 1]);
    if (fill) {
      g.close();
      g.fillColor = color(c);
      g.fill();
    } else {
      g.strokeColor = color(c);
      g.lineWidth = width;
      g.stroke();
    }
  }
  plate(x: number, y: number, w: number, h: number, c: string, notch = 8) {
    this.path(
      [
        x,
        y,
        x + w - notch,
        y,
        x + w,
        y + notch,
        x + w,
        y + h,
        x + notch,
        y + h,
        x,
        y + h - notch,
      ],
      c,
      1,
      true,
    );
  }
  bolt(x: number, y: number, s: number, c: string) {
    this.path(
      [
        x + 2 * s,
        y - 9 * s,
        x - 6 * s,
        y + s,
        x - s,
        y + s,
        x - 2 * s,
        y + 9 * s,
        x + 6 * s,
        y - s,
        x + s,
        y - s,
      ],
      c,
      1,
      true,
    );
  }
  heart(x: number, y: number, on: boolean) {
    this.path(
      [
        x - 8,
        y - 2,
        x - 8,
        y - 5,
        x - 5,
        y - 8,
        x - 2,
        y - 8,
        x,
        y - 5,
        x + 2,
        y - 8,
        x + 5,
        y - 8,
        x + 8,
        y - 5,
        x + 8,
        y - 2,
        x,
        y + 7,
      ],
      on ? orange : edge,
      1,
      true,
    );
    if (!on) this.path([x - 3, y, x + 3, y], deep, 2);
  }
  cart(x: number, y: number, a: number, hot: boolean) {
    this.plate(x - 21, y - 15, 42, 36, deep, 5);
    for (const dx of [-20, 13]) {
      this.rect(x + dx, y - 14, 7, 29, steel);
      for (let i = 0; i < 4; i++)
        this.rect(x + dx, y - 12 + i * 7, 7, 2, muted);
    }
    this.plate(x - 14, y - 17, 28, 34, lime, 5);
    this.rect(x - 9, y + 9, 18, 3, steel);
    this.dot(x, y - 2, 9, deep);
    this.ring(x, y - 2, 7, edge, 2);
    const dx = Math.cos(a),
      dy = Math.sin(a);
    this.path([x, y - 2, x + dx * 21, y - 2 + dy * 21], deep, 8);
    this.path([x, y - 2, x + dx * 19, y - 2 + dy * 19], hot ? paper : blue, 4);
    this.dot(x, y - 2, 4, navy);
  }
  machine(kind: Kind, x: number, y: number, gait = 0) {
    if (kind === "mite") {
      const d = Math.sin(gait) * 2;
      for (const h of [-1, 1]) {
        this.path([x + h * 6, y - 2, x + h * 11, y - 5 + d], orange, 2);
        this.path([x + h * 6, y + 2, x + h * 12, y + 6 - d], rust, 2);
      }
      this.plate(x - 7, y - 8, 14, 17, rust, 4);
      this.rect(x - 4, y - 5, 8, 4, paper);
      this.path([x - 3, y + 3, x, y + 6, x + 3, y + 3], orange, 2);
    } else if (kind === "runner") {
      this.path(
        [x - 4, y - 12, x - 9, y - 5, x - 11, y + 5, x - 4, y + 1],
        rust,
        1,
        true,
      );
      this.path(
        [x + 4, y - 12, x + 9, y - 5, x + 11, y + 5, x + 4, y + 1],
        rust,
        1,
        true,
      );
      this.path(
        [x, y - 9, x + 7, y - 1, x, y + 14, x - 7, y - 1],
        orange,
        1,
        true,
      );
      this.path([x - 8, y - 16, x - 7, y - 11, x - 5, y - 9], muted, 1.5);
      this.path([x + 8, y - 16, x + 7, y - 11, x + 5, y - 9], muted, 1.5);
      this.rect(x - 3, y - 2, 6, 3, deep);
    } else {
      const big = kind === "boss",
        w = big ? 24 : 14,
        h = big ? 23 : 15;
      for (const d of [-1, 1]) {
        const tx = x + d * (w - 1) - 4;
        this.rect(tx, y - h + 2, 8, h * 2, deep);
        for (let k = 0; k < (big ? 6 : 4); k++)
          this.rect(tx, y - h + 4 + k * 7, 8, 3, rust);
      }
      this.plate(x - w + 3, y - h, w * 2 - 6, h * 2, orange, big ? 9 : 5);
      this.plate(x - w + 6, y - h + 4, w * 2 - 12, h * 2 - 10, soot, 4);
      this.path(
        [x - w + 6, y - 3, x, y + 4, x + w - 6, y - 3],
        paper,
        big ? 4 : 3,
      );
      this.rect(x - 3, y + 4, 6, h - 7, rust);
      if (big) {
        this.path(
          [
            x - 13,
            y - 17,
            x - 12,
            y - 27,
            x - 6,
            y - 22,
            x,
            y - 30,
            x + 6,
            y - 22,
            x + 12,
            y - 27,
            x + 13,
            y - 17,
          ],
          orange,
          1,
          true,
        );
        this.rect(x - 6, y - 13, 12, 4, orange);
      }
    }
  }
  // A single refractory furnace, with an inspection window and separate induction coils.
  furnace(x: number, y: number, s: number, broken: boolean) {
    const r = (dx: number, dy: number, w: number, h: number, c: string) =>
      this.rect(x + dx * s, y + dy * s, w * s, h * s, c);
    const hot = broken ? edge : orange;
    for (const side of [-1, 1]) {
      const ox = side < 0 ? -52 : 32;
      r(ox, -18, 20, 43, steel);
      r(ox + 4, -25, 12, 10, edge);
      for (let i = 0; i < 3; i++)
        r(ox - 2, -12 + i * 10, 24, 5, broken ? edge : rust);
    }
    this.plate(x - 37 * s, y - 27 * s, 74 * s, 60 * s, edge, 10 * s);
    this.plate(x - 32 * s, y - 24 * s, 64 * s, 52 * s, steel, 8 * s);
    this.ring(x, y, 21 * s, deep, 6 * s);
    this.dot(x, y, 18 * s, hot);
    this.dot(x, y, 13 * s, broken ? navy : soot);
    if (broken)
      this.path(
        [
          x - 2 * s,
          y - 17 * s,
          x + 4 * s,
          y - 6 * s,
          x - 3 * s,
          y,
          x + 5 * s,
          y + 6 * s,
          x + 2 * s,
          y + 17 * s,
        ],
        muted,
        2 * s,
      );
    else this.bolt(x, y, 1.05 * s, paper);
    r(-38, 29, 76, 5, deep);
    r(-44, 34, 88, 4, edge);
    for (const side of [-1, 1])
      this.dot(x + side * 24 * s, y + 18 * s, 1.8 * s, muted);
  }
  tool(id: number, x: number, y: number, c: string) {
    switch (id) {
      case 0:
        this.path(
          [
            x - 10,
            y - 9,
            x - 10,
            y + 4,
            x - 6,
            y + 9,
            x + 6,
            y + 9,
            x + 10,
            y + 4,
            x + 10,
            y - 9,
          ],
          c,
          5,
        );
        break;
      case 1:
        this.bolt(x, y, 1.25, c);
        this.dot(x - 11, y + 7, 2, c);
        this.dot(x + 11, y - 7, 2, c);
        break;
      case 2:
        this.path([x - 9, y + 10, x + 5, y - 6], c, 4);
        this.path([x - 2, y - 11, x + 11, y + 1], c, 7);
        break;
      case 3:
        this.ring(x, y, 10, c, 3);
        this.dot(x, y, 3, c);
        this.path([x - 9, y - 9, x - 3, y - 9, x - 5, y - 3], c, 2);
        break;
      case 4:
        for (let i = -1; i <= 1; i++)
          this.path(
            [x - 10, y + i * 7 - 2, x, y + i * 7 + 2, x + 10, y + i * 7 - 2],
            c,
            2.5,
          );
        break;
      case 5:
        this.path(
          [x, y - 12, x + 9, y, x, y + 12, x - 9, y, x, y - 12],
          c,
          2.5,
        );
        this.path([x + 1, y - 7, x - 2, y, x + 2, y + 2, x - 1, y + 7], c, 2);
        break;
      default:
        this.rect(x - 3, y - 10, 6, 20, c);
        this.rect(x - 10, y - 3, 20, 6, c);
    }
  }
}

type Action =
  | "sidebar"
  | "duty"
  | "difficulty"
  | "menu"
  | "start"
  | "pause"
  | "resume"
  | "overload"
  | "choose";
type Key = { action: Action; box: Box; option?: number };
type Press = Key & { id: number; x: number; y: number; cancelled: boolean };

@ccclass("MagnetYard")
export class MagnetYard extends Component {
  private shift = new Shift();
  private readonly sidebar = new DouyinSidebar();
  private refreshSidebar() {
    void this.sidebar.check().then(() => {
      if (this.isValid && !this.hidden && this.board) this.draw();
    });
  }
  private board!: Node;
  private floor!: Node;
  private ui!: UITransform;
  private pen!: Ink;
  private labels = new Map<string, Label>();
  private used = new Set<string>();
  private steer: number | null = null;
  private press: Press | null = null;
  private hidden = false;
  private paused = false;
  private best = 0;
  private paintAt = 0;
  private workshopUnlockAt = 0;
  // Short-lived visual receipt. Do not extend the valve deadline or change movement.
  private valveReceipt: {
    x: number;
    y: number;
    ok: boolean;
    until: number;
  } | null = null;
  private angle = -Math.PI / 2;
  private hide = () => {
    this.hidden = true;
    this.sidebar.reset();
    this.clearInput();
    if (this.shift.mode === "run") this.paused = true;
  };
  private show = () => {
    this.hidden = false;
    this.refreshSidebar();
    this.paintAt = 0;
    this.draw();
  };
  protected onLoad() {
    view.setDesignResolutionSize(W, H, ResolutionPolicy.SHOW_ALL);
    this.readBest();
    const layer = (name: string) => {
      const n = new Node(name);
      n.layer = this.node.layer;
      this.node.addChild(n);
      n.addComponent(UITransform).setContentSize(W, H);
      return n;
    };
    this.floor = layer("Printed approach tracks");
    this.backdrop(new Ink(this.floor.addComponent(Graphics)));
    this.board = layer("Furnace controls");
    this.ui = this.board.getComponent(UITransform)!;
    this.pen = new Ink(this.board.addComponent(Graphics));
    this.board.on(Node.EventType.TOUCH_START, this.begin, this);
    this.board.on(Node.EventType.TOUCH_MOVE, this.move, this);
    this.board.on(Node.EventType.TOUCH_END, this.end, this);
    this.board.on(Node.EventType.TOUCH_CANCEL, this.cancel, this);
    game.on(Game.EVENT_HIDE, this.hide);
    game.on(Game.EVENT_SHOW, this.show);
    this.refreshSidebar();
    this.draw();
  }
  protected onDestroy() {
    this.sidebar.reset();
    game.off(Game.EVENT_HIDE, this.hide);
    game.off(Game.EVENT_SHOW, this.show);
    this.board?.targetOff(this);
  }
  private xy(e: EventTouch) {
    const p = e.getUILocation();
    const q = this.ui.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0));
    return { x: q.x + W / 2, y: H / 2 - q.y };
  }
  private clearInput() {
    this.press = null;
    this.steer = null;
    this.shift.aim(this.shift.x, this.shift.y);
  }
  private readBest() {
    this.best = 0;
    try {
      const v = Number(
        sys.localStorage.getItem(
          recordKey(this.shift.difficulty, this.shift.duty),
        ),
      );
      if (Number.isSafeInteger(v) && v > 0) this.best = v;
    } catch {
      /* optional */
    }
  }
  private keyAt(x: number, y: number): Key | null {
    const s = this.shift;
    if (this.paused)
      return inside(resumeKey, x, y)
        ? { action: "resume", box: resumeKey }
        : null;
    if (s.mode === "ready") {
      if (this.sidebar.available && inside(sidebarKey, x, y))
        return { action: "sidebar", box: sidebarKey };
      for (let i = 0; i < DUTIES.length; i++) {
        const b = dutyBox(i);
        if (inside(b, x, y)) return { action: "duty", option: i, box: b };
      }
      for (let i = 0; i < LEVELS.length; i++) {
        const b = diffBox(i);
        if (inside(b, x, y)) return { action: "difficulty", option: i, box: b };
      }
    }
    if ((s.mode === "lost" || s.mode === "won") && inside(levelMenu, x, y))
      return { action: "menu", box: levelMenu };
    if (s.mode === "run") {
      if (inside(pauseKey, x, y)) return { action: "pause", box: pauseKey };
      if (
        inside(primary, x, y) &&
        s.charge >= 100 &&
        s.enemies.some((e) => e.hp > 0 && e.y >= RED_LINE)
      )
        return { action: "overload", box: primary };
    } else if (s.mode === "choose") {
      // Do not turn a last steering tap into an upgrade when the overlay first appears.
      if (game.totalTime < this.workshopUnlockAt) return null;
      for (let i = 0; i < s.choices.length; i++) {
        const box = cardBox(i);
        if (inside(box, x, y)) return { action: "choose", box, option: i };
      }
    } else if (inside(primary, x, y)) return { action: "start", box: primary };
    return null;
  }
  private begin(e: EventTouch) {
    if (this.hidden) return;
    const p = this.xy(e),
      key = this.keyAt(p.x, p.y),
      id = e.getID();
    if (id === null) return;
    if (key && !this.press) {
      this.press = { ...key, id, ...p, cancelled: false };
      this.draw();
    } else if (
      !key &&
      this.steer === null &&
      !this.paused &&
      this.shift.mode === "run" &&
      p.y >= TOP &&
      p.y <= BOTTOM &&
      p.x >= 10 &&
      p.x <= W - 10
    ) {
      this.steer = id;
      this.shift.aim(p.x, p.y);
    }
  }
  private move(e: EventTouch) {
    if (this.hidden) return;
    const id = e.getID(),
      p = this.xy(e),
      k = this.press;
    if (id === null) return;
    if (
      k &&
      k.id === id &&
      !k.cancelled &&
      (!inside(k.box, p.x, p.y) || Math.hypot(p.x - k.x, p.y - k.y) > 24)
    ) {
      k.cancelled = true;
      this.draw();
    } else if (this.steer === id && !this.paused) this.shift.aim(p.x, p.y);
  }
  private cancel(e: EventTouch) {
    const id = e.getID();
    if (id === null) return;
    if (this.steer === id) {
      this.steer = null;
      this.shift.aim(this.shift.x, this.shift.y);
    }
    if (this.press?.id === id) {
      this.press = null;
      this.draw();
    }
  }
  private end(e: EventTouch) {
    const id = e.getID(),
      k = this.press;
    if (id === null) return;
    if (this.steer === id) {
      this.steer = null;
      return;
    }
    if (!k || k.id !== id) return;
    this.press = null;
    const p = this.xy(e),
      current = this.keyAt(p.x, p.y),
      s = this.shift;
    if (
      !this.hidden &&
      !k.cancelled &&
      current?.action === k.action &&
      current.option === k.option &&
      inside(k.box, p.x, p.y) &&
      Math.hypot(p.x - k.x, p.y - k.y) <= 24
    ) {
      switch (k.action) {
        case "sidebar":
          void this.sidebar.open().then(() => {
            if (this.isValid && !this.hidden) this.draw();
          });
          break;
        case "duty":
          this.shift = new Shift(s.difficulty, DUTIES[k.option!]);
          this.readBest();
          break;
        case "difficulty":
          this.shift = new Shift(LEVELS[k.option!], s.duty);
          this.readBest();
          break;
        case "menu":
          this.shift = new Shift(s.difficulty, s.duty);
          this.readBest();
          break;
        case "start":
          this.clearInput();
          this.angle = -Math.PI / 2;
          this.valveReceipt = null;
          s.start();
          break;
        case "pause":
          this.clearInput();
          this.paused = true;
          break;
        case "resume":
          this.clearInput();
          this.paused = false;
          break;
        case "choose":
          this.clearInput();
          this.valveReceipt = null;
          s.choose(s.choices[k.option!]);
          break;
        case "overload":
          s.overload();
          break;
      }
    }
    this.draw();
  }
  protected update(dt: number) {
    const s = this.shift;
    if (
      !this.pen ||
      this.hidden ||
      this.paused ||
      s.mode !== "run" ||
      !Number.isFinite(dt) ||
      dt <= 0
    )
      return;
    let remaining = Math.min(dt, 0.25);
    while (remaining > 0 && s.mode === "run") {
      const tick = Math.min(remaining, 1 / 30);
      const pad = s.pad,
        seals = s.sealed;
      s.step(tick);
      if (pad && !s.pad)
        this.valveReceipt = {
          x: pad.x,
          y: pad.y,
          ok: s.sealed > seals,
          until: s.elapsed + 1.15,
        };
      remaining -= tick;
    }
    if (!this.running()) {
      if ((s.mode as string) === "choose")
        this.workshopUnlockAt = game.totalTime + 350;
      this.clearInput();
      this.record();
      this.draw();
      this.paintAt = 0;
      return;
    }
    this.paintAt += dt;
    if (this.paintAt >= 1 / 30) {
      this.paintAt %= 1 / 30;
      this.draw();
    }
  }
  private running() {
    return this.shift.mode === "run";
  }
  private record() {
    const s = this.shift;
    if ((s.mode === "lost" || s.mode === "won") && s.total > this.best) {
      this.best = s.total;
      try {
        sys.localStorage.setItem(
          recordKey(s.difficulty, s.duty),
          String(this.best),
        );
      } catch {
        /* optional */
      }
    }
  }
  /** Detached values only: callers cannot change the simulation through a snapshot. */
  public getSnapshot() {
    const s = this.shift;
    return {
      mode: s.mode,
      difficulty: s.difficulty,
      duty: s.duty,
      events: s.events,
      repair: s.repair ? { ...s.repair } : null,
      maxHull: s.maxHull,
      waveLimit: s.waveLimit,
      wave: s.wave,
      hull: s.hull,
      x: s.x,
      y: s.y,
      elapsed: s.elapsed,
      charge: s.charge,
      kills: s.kills,
      total: s.total,
      uses: s.uses,
      combo: s.combo,
      bestCombo: s.bestCombo,
      parts: Array.from(s.parts),
      choices: [...s.choices],
      paused: this.paused,
      pad: s.pad ? { ...s.pad } : null,
      sealed: s.sealed,
      faults: s.faults,
      flankShots: s.flankShots,
      enemies: s.enemies.map(({ x, y, kind, hp, courier, rivets }) => ({
        x,
        y,
        kind,
        hp,
        courier,
        rivets,
      })),
      leaks: s.leaks,
      waveKills: s.waveKills,
      spawned: s.spawned,
      waveSize: s.waveSize,
      scrap: s.scrap,
      best: this.best,
    } as const;
  }
  // A label's position and typography are fixed for its role. Only content and ink vary during play.
  private text(
    key: string,
    txt: string,
    x: number,
    y: number,
    w: number,
    size: number,
    c = paper,
    bold = false,
    center = false,
  ) {
    this.used.add(key);
    let l = this.labels.get(key);
    if (!l) {
      const n = new Node(key);
      n.layer = this.board.layer;
      this.board.addChild(n);
      const t = n.addComponent(UITransform);
      l = n.addComponent(Label);
      l.overflow = Label.Overflow.CLAMP;
      l.enableWrapText = false;
      l.verticalAlign = Label.VerticalAlign.CENTER;
      l.horizontalAlign = center
        ? Label.HorizontalAlign.CENTER
        : Label.HorizontalAlign.LEFT;
      l.fontSize = size;
      l.lineHeight = Math.ceil(size * 1.22);
      l.isBold = bold;
      t.setContentSize(w, Math.ceil(size * 1.65));
      n.setPosition(x + w / 2 - W / 2, H / 2 - y);
      this.labels.set(key, l);
    }
    if (!l.node.active) l.node.active = true;
    if (!l.color.equals(color(c))) l.color = color(c);
    if (l.string !== txt) l.string = txt;
  }
  private paragraph(
    key: string,
    txt: string,
    x: number,
    y: number,
    w: number,
    size: number,
    c = muted,
  ) {
    // Explicit lines keep the Chinese briefing within the same measure on native and web fonts.
    const max = Math.floor(w / size),
      chars = Array.from(txt);
    let i = 0;
    while (chars.length) {
      let n = Math.min(max, chars.length);
      if (chars.length > max) {
        for (let j = n - 1; j >= Math.floor(n * 0.52); j--)
          if ("。；，、！".includes(chars[j])) {
            n = j + 1;
            break;
          }
        if ("。；，、！".includes(chars[n])) n--;
      }
      this.text(
        key + i,
        chars.splice(0, n).join(""),
        x,
        y + i * (size + 7),
        w,
        size,
        c,
      );
      i++;
    }
  }
  private top(tag: string) {
    const a = this.pen;
    a.plate(22, 21, 20, 20, lime, 4);
    a.bolt(32, 31, 0.75, deep);
    this.text("brand", "回收工业局  /  炉区值守", 50, 31, 206, 13, muted, true);
    this.text("folio", tag, 238, 31, 130, 12, lime, true, true);
    a.rect(22, 48, 346, 1, edge);
  }
  private foot(tag: string) {
    const a = this.pen;
    a.rect(22, 808, 346, 1, edge);
    this.text(
      "edition",
      "MY—07   /   磁暴回收站",
      22,
      825,
      185,
      11,
      muted,
      true,
    );
    this.text("stamp", tag, 205, 825, 163, 12, muted, false, true);
  }
  private pressed(action: Action, option?: number) {
    return (
      this.press?.action === action &&
      !this.press.cancelled &&
      this.press.option === option
    );
  }
  private button(
    b: Box,
    action: Action,
    cn: string,
    sub: string,
    c: string,
    fg = deep,
  ) {
    const a = this.pen,
      { x, y, w, h } = b,
      active = this.pressed(action),
      key = "key-" + action;
    a.plate(x, y, w, h, active && c !== steel ? paper : c, 9);
    a.rect(x + 9, y + 10, 3, h - 20, fg);
    this.text(key, cn, x + 27, y + h / 2, 155, 24, fg, true);
    this.text(
      key + "-sub",
      sub,
      x + 168,
      y + h / 2,
      w - 211,
      13,
      fg,
      true,
      true,
    );
    a.path(
      [
        x + w - 28,
        y + h / 2 - 6,
        x + w - 22,
        y + h / 2,
        x + w - 28,
        y + h / 2 + 6,
      ],
      fg,
      2.5,
    );
  }
  private backdrop(a: Ink) {
    a.rect(0, 0, W, H, deep);
    a.rect(11, TOP, W - 22, BOTTOM - TOP, navy);
    a.rect(11, RED_LINE, W - 22, CORE_Y - RED_LINE, soot);
    for (let y = TOP + 23; y < CORE_Y; y += 24)
      for (let x = 25; x < W - 16; x += 24) a.rect(x, y, 1.5, 1.5, edge);
    for (const x of LANES) {
      const railX = (y: number) =>
        x +
        (195 - x) * 0.48 * Math.max(0, Math.min(1, (y - 390) / (CORE_Y - 390)));
      for (const offset of [-23, 23]) {
        a.path(
          [x + offset, TOP, x + offset, 390, railX(CORE_Y) + offset, CORE_Y],
          deep,
          5,
        );
        a.path(
          [x + offset, TOP, x + offset, 390, railX(CORE_Y) + offset, CORE_Y],
          edge,
          1,
        );
      }
      for (let y = TOP + 20; y < CORE_Y - 3; y += 30) {
        const xx = railX(y);
        a.path(
          [xx - 7, y - 3, xx, y, xx + 7, y - 3],
          y < RED_LINE ? steel : "#58423B",
          1.7,
        );
      }
    }
    for (const x of [10, W - 13]) {
      a.rect(x, TOP, 3, BOTTOM - TOP, edge);
      for (let y = TOP + 8; y < BOTTOM; y += 24) a.rect(x - 1, y, 5, 2, muted);
    }
    for (let x = 13; x < W - 13; x += 16) a.rect(x, RED_LINE, 10, 2, rust);
    for (let x = 13; x < W - 13; x += 10) a.rect(x, CLUTCH_LINE, 3, 1, muted);
    a.rect(13, CORE_Y, 364, BOTTOM - CORE_Y, deep);
    a.path(
      [
        24,
        CORE_Y + 3,
        109,
        CORE_Y + 3,
        137,
        CORE_Y + 21,
        253,
        CORE_Y + 21,
        281,
        CORE_Y + 3,
        366,
        CORE_Y + 3,
      ],
      edge,
      4,
    );
    for (const x of [18, 286]) {
      a.rect(x, CORE_Y + 9, 86, 10, steel);
      for (let z = 6; z < 80; z += 10)
        a.path([x + z, CORE_Y + 17, x + z + 5, CORE_Y + 11], edge, 2);
    }
  }
  private draw() {
    const a = this.pen,
      s = this.shift;
    a.g.clear();
    this.used.clear();
    const play = s.mode === "run" && !this.paused;
    this.floor.active = play;
    if (!play) a.rect(0, 0, W, H, deep);
    // Each sheet owns all its labels; obscured HUD nodes are deactivated below.
    if (this.paused) this.pauseSheet();
    else if (s.mode === "ready") this.readySheet();
    else if (s.mode === "choose") this.workshop();
    else if (s.mode === "won" || s.mode === "lost")
      this.result(s.mode === "won");
    else this.battle();
    this.labels.forEach((l, k) => {
      if (l.node.active && !this.used.has(k)) l.node.active = false;
    });
  }
  private readySheet() {
    const a = this.pen;
    const s = this.shift;
    const lv = LEVEL_NAME[s.difficulty];
    this.top(`值守令   /   ${lv}模式`);
    this.text("title", "磁暴回收站", 22, 91, 290, 42, paper, true);
    this.text(
      "titlesub",
      "熔炉防卫战   /   MAGNET YARD",
      24,
      132,
      290,
      15,
      orange,
      true,
    );
    a.plate(315, 67, 53, 59, steel, 8);
    this.text("titlemark", lv, 315, 86, 53, 16, paper, true, true);
    this.text("titlecode", "F—05", 315, 111, 53, 12, blue, true, true);
    const duty = ROSTER[s.duty],
      selectedIdx = DUTIES.indexOf(s.duty),
      accent = dutyColors[selectedIdx];
    this.text("roster-title", "今日排班", 22, 173, 150, 22, paper, true);
    if (this.sidebar.available) {
      const b = sidebarKey;
      a.plate(b.x, b.y, b.w, b.h, this.pressed("sidebar") ? edge : steel, 7);
      this.text(
        "sidebar-go",
        "去侧边栏",
        b.x,
        b.y + b.h / 2,
        b.w,
        16,
        paper,
        true,
        true,
      );
    } else {
      this.text(
        "roster-index",
        "选一班值守   /   01—04",
        191,
        174,
        177,
        12,
        muted,
        true,
        true,
      );
    }
    DUTIES.forEach((id, i) => {
      const b = dutyBox(i),
        on = s.duty === id,
        ink = on ? deep : paper;
      a.plate(b.x, b.y, b.w, b.h, on ? dutyColors[i] : steel, 7);
      a.rect(b.x + 10, b.y + 12, 3, b.h - 24, on ? deep : dutyColors[i]);
      this.text(
        "duty-no-" + i,
        digits(i + 1),
        b.x + 19,
        b.y + 28,
        24,
        14,
        on ? deep : muted,
        true,
      );
      this.text(
        "duty-" + i,
        ROSTER[id].name,
        b.x + 47,
        b.y + 28,
        119,
        20,
        ink,
        true,
      );
    });
    a.plate(22, 342, 346, 149, navy, 9);
    a.rect(22, 342, 4, 126, accent);
    this.text(
      "shift-head",
      "当班任务   /   " + duty.name,
      38,
      369,
      307,
      18,
      accent,
      true,
    );
    this.text("shift-pitch", duty.pitch, 38, 410, 310, 16, paper, true);
    this.paragraph("shift-tactic", duty.tactic, 38, 449, 304, 15, muted);
    this.text("missionhead", "选择难度", 22, 525, 160, 20, paper, true);
    LEVELS.forEach((v, i) => {
      const selected = v === s.difficulty,
        b = diffBox(i),
        accent = [blue, lime, orange][i];
      a.plate(b.x, b.y, b.w, b.h, selected ? accent : steel, 6);
      this.text(
        "difficulty-" + i,
        (selected ? "◆  " : "") + LEVEL_NAME[v],
        b.x,
        b.y + 24,
        b.w,
        19,
        selected ? deep : paper,
        true,
        true,
      );
    });
    const copy =
      s.difficulty === "normal"
        ? [
            "5 波  /  炉心 3 格  /  无阀门",
            "拖车自动开火，五波之间自由配装。",
            "适合先熟悉电弧、破壳和过载。",
          ]
        : s.difficulty === "hard"
          ? [
              `7 波  /  炉心 3 格  /  ${s.requiredTrips} 次抢阀`,
              "点发光圈，或拖车进圈；车留圈内就能封阀。",
              "重甲正面有盾，绕侧后才有弱点加成。",
            ]
          : [
              `7 波  /  炉心 2 格  /  ${s.requiredTrips} 次抢阀`,
              "点圈或拖车过去封阀；后半场要连续换轨。",
              "炉王蓄力更短，转线时留心炉前快机。",
            ];
    this.text(
      "diff-summary",
      copy[0],
      22,
      624,
      346,
      18,
      s.difficulty === "hell" ? orange : lime,
      true,
    );
    this.text("diff-rule", copy[1], 22, 656, 346, 16, paper);
    this.text("diff-tip", copy[2], 22, 690, 346, 15, muted);
    this.button(primary, "start", "开始值守", lv + "模式", lime);
    this.foot(
      this.best ? `本站最高  ${this.best} 分` : "铸造一厂   ·   守炉组",
    );
  }
  // Follow the physical valve, not a HUD slot; normal mode never draws this layer.
  private valveGuide() {
    const s = this.shift,
      a = this.pen,
      pad = s.pad,
      done = this.valveReceipt;
    if (!pad && !(done && s.elapsed < done.until)) return;
    const point = pad ?? done!;
    const holding = !!pad && Math.hypot(s.x - pad.x, s.y - pad.y) <= PAD_RADIUS;
    const lesson = s.sealed === 0;
    const c = pad ? (holding ? lime : orange) : done!.ok ? lime : orange;
    let caption: string;
    if (pad && !holding) {
      caption = lesson ? "把车开进这个圈" : "进圈封阀";
      const dx = pad.x - s.x,
        dy = pad.y - s.y,
        d = Math.hypot(dx, dy);
      // Moving arrowheads start just ahead of the cart and stop at the outer ring.
      const ux = dx / d,
        uy = dy / d,
        stride = lesson ? 27 : 38;
      for (
        let t = 24 + ((s.elapsed * 45) % stride);
        t < d - PAD_RADIUS - 3;
        t += stride
      ) {
        const x = s.x + ux * t,
          y = s.y + uy * t,
          px = -uy * 5,
          py = ux * 5;
        a.path(
          [
            x - ux * 7 + px,
            y - uy * 7 + py,
            x,
            y,
            x - ux * 7 - px,
            y - uy * 7 - py,
          ],
          c,
          lesson ? 3 : 2,
        );
      }
    } else if (pad)
      caption = lesson ? "车留圈内 · 可以松手" : "封阀中 · 别出圈";
    else caption = done!.ok ? "已封好 · 可以离开" : "失压 −1 · 下次进圈";
    const w = lesson || !pad ? 160 : 138,
      h = pad && holding ? 38 : 30;
    const x = Math.min(W - w - 12, Math.max(12, point.x - w / 2));
    const y = point.y - 48 - h >= TOP + 3 ? point.y - 48 - h : point.y + 48;
    const lead = y < point.y ? y + h : y;
    a.path(
      [
        point.x,
        lead,
        point.x,
        point.y + (y < point.y ? -1 : 1) * (PAD_RADIUS + 3),
      ],
      c,
      2,
    );
    a.plate(x, y, w, h, c, 6);
    a.plate(x + 2, y + 2, w - 4, h - 4, deep, 5);
    if (pad && holding) {
      a.rect(x + 8, y + h - 8, w - 16, 4, edge);
      a.rect(
        x + 8,
        y + h - 8,
        (w - 16) * Math.min(1, pad.hold / PAD_HOLD),
        4,
        lime,
      );
    }
    // All text() nodes cache their first layout. This particular node follows valves across rails.
    this.text("valve-caption", caption, x, y + 15, 160, 16, c, true, true);
    this.labels
      .get("valve-caption")!
      .node.setPosition(x + w / 2 - W / 2, H / 2 - y - 15);
  }
  private battle() {
    const a = this.pen,
      s = this.shift;
    let danger = 0,
      clutch = false,
      chargingBoss = false;
    for (const e of s.enemies)
      if (e.hp > 0) {
        if (e.y >= RED_LINE) danger++;
        if (e.y >= CLUTCH_LINE) clutch = true;
        if (e.windup > 0) chargingBoss = true;
      }
    if (s.wave === 6) {
      for (const x of [LANES[0], LANES[2]]) {
        a.path([x, TOP + 14, x, 250, W / 2, 355, W / 2, 412], cold, 4);
        a.path(
          [
            x + (W / 2 - x) * 0.48 - 8,
            286,
            x + (W / 2 - x) * 0.48,
            299,
            x + (W / 2 - x) * 0.48 + 8,
            286,
          ],
          blue,
          2,
        );
      }
      a.ring(W / 2, 355, 24, blue, 2);
      this.text("junction", "汇流口", W / 2 + 29, 355, 65, 14, blue, true);
    } else if (s.wave === 7) {
      for (const i of [0, 2]) {
        const x = LANES[i];
        a.plate(x - 27, 397, 54, 40, steel, 6);
        a.path([x - 9, 409, x, 419, x + 9, 409], orange, 2);
      }
      const rail =
        s.elapsed < 5 ? 2 : s.elapsed >= 7 && s.elapsed < 11 ? 0 : -1;
      if (rail !== -1)
        this.text(
          "hatch-" + rail,
          "重甲出口",
          LANES[rail] - 40,
          382,
          80,
          13,
          orange,
          true,
          true,
        );
    }
    if (s.repair) {
      const r = s.repair;
      a.plate(r.x - 27, r.y - 27, 54, 54, navy, 8);
      a.ring(r.x, r.y, 30, blue, 2);
      a.rect(r.x - 4, r.y - 13, 8, 26, blue);
      a.rect(r.x - 13, r.y - 4, 26, 8, blue);
      a.rect(r.x - 22, r.y + 34, 44, 5, steel);
      a.rect(
        r.x - 22,
        r.y + 34,
        44 * Math.min(1, r.hold / REPAIR_HOLD),
        5,
        blue,
      );
      this.text(
        "repair-" + s.wave,
        "维修台",
        r.x - 45,
        r.y + 55,
        90,
        13,
        blue,
        true,
        true,
      );
    }
    if (clutch)
      for (let x = 13; x < W - 13; x += 10) a.rect(x, CLUTCH_LINE, 5, 2, paper);
    // The red-line zone spans all rails, not a circle around the player or a screen-wide attack.
    if (danger) {
      for (let x = 13; x < W - 13; x += 16) a.rect(x, RED_LINE, 10, 2, orange);
      for (const x of [14, 371])
        a.rect(x, RED_LINE, 5, CORE_Y - RED_LINE, rust);
    }
    // Draw beneath units: the pad is the physical place to go, not a second HUD button.
    const pad = s.pad;
    if (pad) {
      const inside = Math.hypot(s.x - pad.x, s.y - pad.y) <= PAD_RADIUS;
      const c = inside ? lime : orange;
      a.dot(pad.x, pad.y, PAD_RADIUS, inside ? cold : soot);
      a.ring(pad.x, pad.y, PAD_RADIUS, c, 3);
      for (let j = 0; j < 10; j++) {
        const theta = (j * Math.PI) / 5 - Math.PI / 2;
        const x = pad.x + Math.cos(theta) * 40,
          y = pad.y + Math.sin(theta) * 40;
        a.dot(x, y, 2.5, j < (pad.hold / PAD_HOLD) * 10 ? lime : edge);
      }
      a.path(
        [pad.x - 12, pad.y - 5, pad.x, pad.y + 6, pad.x + 12, pad.y - 5],
        c,
        3,
      );
      a.rect(pad.x - 16, pad.y + 15, 32, 4, deep);
      a.rect(
        pad.x - 16,
        pad.y + 15,
        32 * Math.min(1, pad.hold / PAD_HOLD),
        4,
        lime,
      );
    }
    a.ring(s.x, s.y, REACH, cold, 1.5);
    for (let i = 0; i < 8; i++) {
      const v = (i * Math.PI) / 4,
        dx = Math.cos(v),
        dy = Math.sin(v);
      a.path(
        [
          s.x + dx * (REACH - 4),
          s.y + dy * (REACH - 4),
          s.x + dx * REACH,
          s.y + dy * REACH,
        ],
        blue,
        2,
      );
    }
    a.furnace(W / 2, CORE_Y + 10, 0.76, false);
    if (this.steer !== null && Math.hypot(s.tx - s.x, s.ty - s.y) > 16) {
      a.ring(s.tx, s.ty, 8, paper, 1.5);
      a.dot(s.tx, s.ty, 2, paper);
    }
    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      const size = e.kind === "boss" ? 24 : e.kind === "armor" ? 16 : 11;
      if (e.kind === "boss" && e.windup > 0) {
        // Inward ring and three primer lamps telegraph the interrupt, independent of colour.
        a.ring(e.x, e.y, 32 + Math.min(e.windup / 2.2, 1) * 12, orange, 2.5);
        for (let j = 0; j < 3; j++)
          a.rect(e.x - 16 + j * 12, e.y + 30, 9, 5, j < e.taps ? lime : orange);
        for (const sign of [-1, 1])
          a.path(
            [
              e.x + sign * 39,
              e.y - 5,
              e.x + sign * 32,
              e.y,
              e.x + sign * 39,
              e.y + 5,
            ],
            paper,
            2.5,
          );
      }
      if (e.slow > 0) {
        a.path(
          [
            e.x - size,
            e.y + size - 4,
            e.x - size,
            e.y + size,
            e.x - 5,
            e.y + size,
          ],
          blue,
          2,
        );
        a.path(
          [
            e.x + size,
            e.y + size - 4,
            e.x + size,
            e.y + size,
            e.x + 5,
            e.y + size,
          ],
          blue,
          2,
        );
      }
      a.machine(e.kind, e.x, e.y, s.elapsed * 7 + e.id);
      if (e.courier) {
        a.path(
          [e.x - 14, e.y - 13, e.x, e.y - 20, e.x + 14, e.y - 13],
          blue,
          3,
        );
        a.ring(e.x, e.y, 16, blue, 2);
      }
      if (s.duty === "forge" && (e.kind === "armor" || e.kind === "boss")) {
        for (let j = 0; j < 3; j++)
          a.dot(
            e.x - 10 + j * 10,
            e.y + size + 11,
            3,
            j < (e.rivets ?? 0) ? lime : orange,
          );
      }

      if (s.redline && (e.kind === "armor" || e.kind === "boss")) {
        a.path(
          [
            e.x - size - 4,
            e.y + 6,
            e.x - size,
            e.y + size,
            e.x + size,
            e.y + size,
            e.x + size + 4,
            e.y + 6,
          ],
          blue,
          3,
        );
        const c = rearAngle(e, s) ? lime : muted;
        a.path(
          [
            e.x - 6,
            e.y - size - 4,
            e.x,
            e.y - size + 2,
            e.x + 6,
            e.y - size - 4,
          ],
          c,
          3,
        );
      }
      if (e.crack > 0)
        a.path(
          [
            e.x - 3,
            e.y - size + 2,
            e.x + 2,
            e.y - 6,
            e.x - 2,
            e.y - 2,
            e.x + 4,
            e.y + 5,
          ],
          lime,
          2.5,
        );
      if (e.kind === "armor" || e.kind === "boss" || e.hp < e.maxHp) {
        const y = e.y - size - (e.kind === "boss" ? 11 : 7);
        a.rect(e.x - size - 1, y - 1, size * 2 + 2, 5, deep);
        a.rect(e.x - size, y, size * 2, 3, rust);
        a.rect(e.x - size, y, (size * 2 * e.hp) / e.maxHp, 3, paper);
      }
    }
    let firing = false;
    for (const f of s.flashes) {
      const life = Math.min(1, Math.max(0, f.life)),
        t = 1 - life;
      if (f.kind === "shot") {
        a.path([f.x, f.y, f.ex, f.ey], life > 0.4 ? lime : edge, 1 + 2 * life);
        this.angle = Math.atan2(f.ey - f.y, f.ex - f.x);
        firing = true;
      } else if (f.kind === "arc") {
        const dx = f.ex - f.x,
          dy = f.ey - f.y,
          d = Math.hypot(dx, dy) || 1,
          nx = (dy / d) * 6,
          ny = (-dx / d) * 6;
        a.path(
          [
            f.x,
            f.y,
            f.x + dx * 0.32 + nx,
            f.y + dy * 0.32 + ny,
            f.x + dx * 0.66 - nx,
            f.y + dy * 0.66 - ny,
            f.ex,
            f.ey,
          ],
          blue,
          1 + life * 2,
        );
      } else if (f.kind === "pull") {
        a.path(
          [f.x + (f.ex - f.x) * t, f.y + (f.ey - f.y) * t, f.ex, f.ey],
          cold,
          2,
        );
      } else if (f.kind === "push" && f.ey > f.y) {
        // The boss's downward rush is local; only a furnace pulse spans all three tracks.
        const y = f.y + (f.ey - f.y) * t;
        for (const dx of [-15, 0, 15])
          a.path([f.x + dx, f.y, f.x + dx, y], rust, 3);
        a.path([f.x - 16, y - 6, f.x, y + 4, f.x + 16, y - 6], orange, 3);
      } else if (f.kind === "push") {
        const y = f.y + (f.ey - f.y) * t;
        a.path(
          [
            13,
            y + 7,
            84,
            y,
            151,
            y + 3,
            195,
            y - 4,
            239,
            y + 3,
            306,
            y,
            377,
            y + 7,
          ],
          orange,
          2 + life * 4,
        );
        for (const x of LANES)
          a.path([x - 9, y + 7, x, y - 1, x + 9, y + 7], paper, 3);
      } else {
        const r = Math.max(2, f.radius * (0.2 + t * 0.8));
        a.ring(f.x, f.y, r, f.kind === "burst" ? blue : orange, 1 + 2 * life);
        if (f.kind === "hit")
          for (let i = 0; i < 4; i++) {
            const angle = (i * Math.PI) / 2 + 0.6,
              dx = Math.cos(angle),
              dy = Math.sin(angle);
            a.path(
              [
                f.x + dx * (r + 2),
                f.y + dy * (r + 2),
                f.x + dx * (r + 6),
                f.y + dy * (r + 6),
              ],
              orange,
              2,
            );
          }
      }
    }
    a.cart(s.x, s.y, this.angle, firing);
    if (s.redline) this.valveGuide();
    // Mask overhanging range and effects before printing HUD text; no per-enemy UI nodes.
    a.rect(0, 0, W, TOP, deep);
    a.rect(0, BOTTOM, W, H - BOTTOM, deep);
    a.rect(0, TOP, 9, BOTTOM - TOP, deep);
    a.rect(W - 9, TOP, 9, BOTTOM - TOP, deep);
    a.rect(10, TOP, 370, 2, edge);
    a.rect(10, BOTTOM - 2, 370, 2, edge);
    this.top(
      `${ROSTER[s.duty].name} · ${LEVEL_NAME[s.difficulty]} / ${s.wave}`,
    );
    a.plate(22, 60, 48, 39, steel, 6);
    this.text("wave-no", digits(s.wave), 22, 80, 48, 24, blue, true, true);
    this.text(
      "wave-name",
      WAVES[s.wave - 1].name,
      82,
      78,
      215,
      28,
      paper,
      true,
    );
    a.plate(
      pauseKey.x,
      pauseKey.y,
      pauseKey.w,
      pauseKey.h,
      this.pressed("pause") ? edge : steel,
      6,
    );
    this.text(
      "pause",
      "暂停",
      pauseKey.x,
      78,
      pauseKey.w,
      17,
      paper,
      true,
      true,
    );
    this.text("hull", "炉心", 22, 128, 46, 16, paper, true);
    for (let i = 0; i < s.maxHull; i++) a.heart(79 + i * 23, 129, i < s.hull);
    this.text(
      "wave-stat",
      `第 ${s.wave} / ${s.waveLimit} 波    已到 ${s.spawned} / ${s.waveSize}`,
      157,
      128,
      211,
      15,
      muted,
      true,
      true,
    );
    a.rect(22, 149, 346, 1, edge);
    const message = pad
      ? `${laneNames[pad.rail]}阀 · ${pad.left.toFixed(1)} 秒　${pad.hold > 0 ? "保持在圈内" : "进圈封阀"}`
      : chargingBoss
        ? "炉王蓄力！靠近连中三发可打断"
        : s.noteTime > 0
          ? s.note
          : danger
            ? `炉前警戒区内有 ${danger} 台敌机`
            : s.wave === 1
              ? s.duty === "night"
                ? "拖动磁轨车 · 圆环内自动开火"
                : ROSTER[s.duty].hint
              : s.wave === 6
                ? "无阀警 · 守在中段汇流口打连拆"
                : s.wave === 7
                  ? "最后一道闸 · 看准对侧重甲与阀门"
                  : ROSTER[s.duty].hint;
    this.text(
      "radio",
      message,
      23,
      172,
      345,
      17,
      danger || chargingBoss || pad ? orange : paper,
      true,
    );
    for (let i = 0; i < 3; i++)
      this.text(
        "rail" + i,
        pad?.rail === i
          ? "▼ " + laneNames[i] + "阀"
          : laneNames[i] + "  0" + (i + 1),
        LANES[i] - 43,
        199,
        86,
        12,
        muted,
        true,
        true,
      );
    // Mark the boundary without placing text over enemy sprites.
    for (const x of [13, W - 21])
      a.path(
        [x, RED_LINE - 5, x + 8, RED_LINE, x, RED_LINE + 5],
        orange,
        1,
        true,
      );
    const full = s.charge >= 100,
      live = full && danger > 0;
    this.text("charge", "炉前电容", 22, 688, 106, 17, paper, true);
    this.text(
      "charge-pct",
      `${Math.floor(s.charge)}%`,
      124,
      688,
      72,
      17,
      full ? lime : blue,
      true,
    );
    this.text(
      "zone-count",
      `橙线以内   ${danger} 台`,
      210,
      688,
      158,
      15,
      danger ? orange : muted,
      true,
      true,
    );
    a.rect(22, 708, 346, 7, steel);
    a.rect(22, 708, 346 * Math.min(1, s.charge / 100), 7, full ? lime : blue);
    this.button(
      primary,
      "overload",
      live ? "释放过载" : "炉前过载",
      live
        ? clutch
          ? "贴炉返充 25%"
          : "点击震退敌机"
        : full
          ? "等待敌机入线"
          : "拆机充电中",
      live ? lime : steel,
      live ? deep : full ? lime : muted,
    );
    const jobMetric =
      s.duty === "freight"
        ? `截车 ${s.events}`
        : s.duty === "forge"
          ? `碎震 ${s.events}`
          : s.duty === "service"
            ? `检修 ${s.events}`
            : `封阀 ${s.sealed}`;
    this.foot(`${jobMetric}  /  连拆 ${s.combo}`);
  }
  private workshop() {
    const a = this.pen,
      s = this.shift,
      next = WAVES[s.wave];
    this.top(`${ROSTER[s.duty].name}  /  波间检修`);
    this.text("bay-title", "波间改装", 22, 91, 225, 37, paper, true);
    this.text(
      "bay-pay",
      `废铁  ${s.scrap}`,
      249,
      91,
      119,
      18,
      lime,
      true,
      true,
    );
    this.text(
      "bay-summary",
      `第 ${s.wave} 波守毕  ·  本波拆解 ${s.waveKills} 台  ·  炉心 ${s.hull}/${s.maxHull}`,
      23,
      136,
      345,
      15,
      muted,
    );
    a.plate(22, 161, 346, 133, navy, 9);
    a.rect(22, 161, 4, 113, orange);
    this.text(
      "next-head",
      `下一波  ${digits(s.wave + 1)}   /   ${next.name}`,
      39,
      188,
      313,
      21,
      orange,
      true,
    );
    this.paragraph("next-intel", s.waveIntel(s.wave), 39, 227, 310, 16, paper);
    this.text("pick-title", "选一项立即出站", 22, 325, 215, 21, paper, true);
    this.text(
      "pick-cost",
      "每项  3 废铁",
      237,
      326,
      131,
      15,
      muted,
      true,
      true,
    );
    s.choices.forEach((id, i) => {
      const b = cardBox(i),
        c = routeColor(id),
        x = b.x,
        y = b.y;
      a.plate(x, y, b.w, b.h, this.pressed("choose", i) ? edge : steel, 9);
      a.rect(x, y + 8, 3, b.h - 16, c);
      a.plate(x + 12, y + 15, 43, 41, deep, 6);
      a.tool(id, x + 33, y + 35, c);
      this.text(
        "route-" + i,
        routeName(id),
        x + 8,
        y + 72,
        52,
        13,
        c,
        true,
        true,
      );
      const name = id === 6 ? "现场检修" : PARTS[id][0];
      const desc =
        id === 6
          ? s.hull < s.maxHull
            ? "修复一格炉心，带着余温再出站"
            : "炉心已满，改为补充 40% 电容"
          : PARTS[id][1];
      this.text("part-" + i, name, x + 69, y + 27, 145, 20, paper, true);
      this.text(
        "part-class-" + i,
        id === 6 ? "补给" : id % 2 ? "联动件" : "基础件",
        x + 216,
        y + 27,
        89,
        14,
        c,
        true,
        true,
      );
      this.paragraph(
        "part-desc-" + i + "-",
        desc,
        x + 69,
        y + 59,
        262,
        15,
        muted,
      );
      a.path([x + 319, y + 20, x + 325, y + 26, x + 319, y + 32], c, 2);
    });
    this.text("kit-label", "已装配", 23, 701, 85, 15, blue, true);
    const names = Array.from(s.parts).map((id) => PARTS[id][0]);
    this.paragraph(
      "kit",
      names.length ? names.join("  /  ") : "标准磁轨炮 · 靠近目标自动开火",
      23,
      734,
      343,
      16,
      paper,
    );
    this.foot("检修期间   ·   波次冻结");
  }
  private pauseSheet() {
    const a = this.pen,
      s = this.shift;
    this.top("安 全 联 锁   /   HOLD");
    a.plate(22, 215, 346, 357, navy, 12);
    a.rect(22, 215, 346, 4, blue);
    a.ring(195, 284, 33, edge, 2);
    a.rect(183, 270, 8, 28, blue);
    a.rect(199, 270, 8, 28, blue);
    this.text("hold-title", "值守暂停", 42, 359, 306, 36, paper, true, true);
    this.text(
      "hold-wave",
      `第 ${s.wave} 波 · ${WAVES[s.wave - 1].name}   /   炉心 ${s.hull}/${s.maxHull}`,
      41,
      410,
      308,
      17,
      blue,
      true,
      true,
    );
    this.text(
      "hold-note",
      "输送轨已锁定，来袭机器不会推进。",
      41,
      447,
      308,
      15,
      muted,
      false,
      true,
    );
    this.button(resumeKey, "resume", "继续值守", "解除联锁", lime);
    this.foot("安全联锁   ·   等待复位");
  }
  private result(won: boolean) {
    const a = this.pen,
      s = this.shift,
      c = won ? lime : orange,
      key = won ? "win" : "loss";
    this.top(
      `${ROSTER[s.duty].name} · ${LEVEL_NAME[s.difficulty]} / ${won ? "交班" : "停炉"}`,
    );
    this.text(
      key + "-title",
      won ? "守炉成功" : "炉心熄灭",
      22,
      96,
      346,
      40,
      won ? paper : orange,
      true,
    );
    this.text(
      key + "-folio",
      won ? "终班封印   /   ALL CLEAR" : "停炉报告   /   LINE BREACH",
      24,
      142,
      340,
      14,
      c,
      true,
    );
    a.plate(22, 177, 346, 267, navy, 12);
    for (let i = 0; i < s.waveLimit; i++) {
      const x = 48 + i * (276 / (s.waveLimit - 1));
      a.path([x, 203, x + 18, 203, x + 25, 210], i < s.wave ? edge : steel, 2);
    }
    if (won) {
      a.ring(195, 302, 84, steel, 2);
      a.ring(195, 302, 70, edge);
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4,
          dx = Math.cos(ang),
          dy = Math.sin(ang);
        a.path(
          [195 + dx * 74, 302 + dy * 74, 195 + dx * 81, 302 + dy * 81],
          lime,
          2,
        );
      }
    } else {
      a.path([54, 256, 97, 256, 117, 274, 129, 274], rust, 2);
      a.path([251, 327, 262, 327, 280, 349, 336, 349], rust, 2);
      a.path([178, 255, 189, 243, 184, 235, 199, 220], edge, 2);
    }
    a.furnace(195, 303, 1.32, !won);
    this.text(
      key + "-badge",
      won ? `${s.waveLimit} 波防线已解除警戒` : `失守位置  /  第 ${s.wave} 波`,
      41,
      408,
      308,
      19,
      c,
      true,
      true,
    );
    this.text(
      key + "-reason",
      won
        ? `来袭机器已清空，炉心保住 ${s.hull} 格。`
        : s.leaks === "旁路失压"
          ? "阀门倒计时归零，炉心失压熄灭。"
          : `${s.leaks || "来袭机器"}撞入炉门，炉心耐久耗尽。`,
      22,
      480,
      346,
      18,
      paper,
      true,
    );
    this.text(
      key + "-reason2",
      won
        ? "炉火仍在燃烧，可以交班了。"
        : s.leaks === "旁路失压"
          ? "点亮圈让车开进去，等进度条走满再离开。"
          : s.leaks === "炉王"
            ? "炉王一次就能撞熄炉心，下一班优先拦截。"
            : "下次留一轮过载，等敌机越过橙线再放。",
      23,
      514,
      345,
      15,
      muted,
    );
    a.rect(22, 544, 346, 1, edge);
    this.text("score-label", "值守得分", 22, 583, 135, 20, paper, true);
    this.text("score", String(s.total), 156, 584, 209, 35, c, true, true);
    this.text(
      "result-kills",
      s.redline
        ? `拆机 ${s.kills}   /   封阀 ${s.sealed}   /   失压 ${s.faults}`
        : `拆机 ${s.kills}   /   最长连拆 ${s.bestCombo}`,
      23,
      637,
      345,
      17,
      paper,
    );
    this.text(
      "result-pulses",
      `炉前过载  ${s.uses} 次     /     本档最高  ${this.best} 分`,
      23,
      659,
      345,
      16,
      muted,
    );
    this.button(levelMenu, "menu", "重新排班", "班次 / 难度", steel, paper);
    this.button(
      primary,
      "start",
      won ? "再守一班" : "重新值守",
      ROSTER[s.duty].name,
      won ? lime : orange,
    );
    this.foot(won ? "交班状态   ·   炉火正常" : "交班状态   ·   待复炉");
  }
}
