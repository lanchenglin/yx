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
  resources,
  sys,
  TTFFont,
  UITransform,
  Vec3,
  view,
} from "cc";
import {
  CutTable,
  fits,
  matches,
  patchRect,
  hasSun,
  readSeam,
} from "./CutTable";
import type { Piece, Point, Rect, Seam } from "./CutTable";
import { PATTERNS, PER_TIER, TIERS } from "./Orders";
import { BYTEDANCE, DEBUG } from "cc/env";
import { bookProgress } from "./BookProgress";
import { readFrame } from "./SafeFrame";
import type { FrameHost } from "./SafeFrame";
declare const tt: FrameHost | undefined;
import { drawAlley, drawSwatch } from "./TailorArt";
const { ccclass } = _decorator;
const W = 390,
  H = 820;
const ink = "#393043",
  cream = "#FFF0D4",
  plum = "#562F4B",
  gold = "#FFD694",
  berry = "#893F4F";
const homes = ["花房", "书屋", "阁楼"];
const dimension = (s: { w: number; h: number }) => `${s.w} × ${s.h}`;
const inside = (p: Point, r: Rect, pad = 0) =>
  p.x >= r.x - pad &&
  p.x <= r.x + r.w + pad &&
  p.y >= r.y - pad &&
  p.y <= r.y + r.h + pad;
const colors = new Map<string, Color>();
function color(hex: string) {
  if (!colors.has(hex)) colors.set(hex, new Color(hex));
  return colors.get(hex)!;
}
const covers = [
  "认格裁布，给第一扇窗挂上晚霞。",
  "看完三户的尺寸，给最后一户留整布。",
  "找出订落日的窗，把完整的太阳留给它。",
];
const tabRect = (i: number): Rect => ({
  x: 24 + 116 * i,
  y: 380,
  w: 110,
  h: 47,
});
const cardRect = (i: number): Rect => ({
  x: 25,
  y: 448 + 55 * i,
  w: 340,
  h: 47,
});
const bookButton: Rect = { x: 249, y: 23, w: 118, h: 54 };
type Hit = {
  kind:
    | "piece"
    | "window"
    | "reset"
    | "next"
    | "close"
    | "book"
    | "tier"
    | "stage"
    | "resume";
  id: number;
};
type Gesture = { id: number; start: Point; hit: Hit; moved: boolean };

@ccclass("Sunpatch")
export class Sunpatch extends Component {
  private table = new CutTable();
  private deck!: Node;
  private ui!: Graphics;
  private transform!: UITransform;
  private labels = new Map<string, Label>();
  private used = new Set<string>();
  private font: TTFFont | null = null;
  private measure: number | null = null;
  private book = true;
  private browsing = 0;
  private started = false;
  private progress = bookProgress(sys.localStorage, PATTERNS.length);
  private get cleared() {
    return this.progress.cleared;
  }
  private frame!: Node;
  private visible = true;

  private gesture: Gesture | null = null;
  private seam: Seam | null = null;
  private note = "";
  private debugSequence = 0;
  private traceState() {
    // The official IDE's execute-js context is outside the Cocos game runtime.
    // Log only local gameplay state in debug builds; no account or launch data.
    if (DEBUG && BYTEDANCE) {
      const size = view.getFrameSize();
      console.info(
        "[SUNPATCH_STATE] " +
          JSON.stringify({
            sequence: ++this.debugSequence,
            screen: { width: size.width, height: size.height },
            ...this.getSnapshot(),
          }),
      );
    }
  }
  private layer(name: string) {
    const n = new Node(name);
    n.layer = this.node.layer;
    this.frame.addChild(n);
    n.addComponent(UITransform).setContentSize(W, H);
    return n;
  }
  protected onLoad() {
    view.setDesignResolutionSize(W, H, ResolutionPolicy.SHOW_ALL);
    this.frame = new Node("Safe play area");
    this.frame.layer = this.node.layer;
    this.frame.addComponent(UITransform).setContentSize(W, H);
    this.node.addChild(this.frame);
    drawAlley(this.layer("晚霞巷").addComponent(Graphics));
    this.deck = this.layer("裁布台");
    this.transform = this.deck.getComponent(UITransform)!;
    this.ui = this.deck.addComponent(Graphics);
    this.deck.on(Node.EventType.TOUCH_START, this.begin, this);
    this.deck.on(Node.EventType.TOUCH_MOVE, this.move, this);
    this.deck.on(Node.EventType.TOUCH_END, this.end, this);
    this.deck.on(Node.EventType.TOUCH_CANCEL, this.cancel, this);
    game.on(Game.EVENT_HIDE, this.hide, this);
    game.on(Game.EVENT_SHOW, this.show, this);
    view.on("canvas-resize", this.fitFrame, this);
    this.fitFrame();
    this.draw();
    resources.load("SunpatchType", TTFFont, (err, font) => {
      if (!err && font && this.isValid && this.deck.isValid) {
        this.font = font;
        for (const label of this.labels.values()) label.font = font;
        this.draw();
      }
    });
  }
  protected onDestroy() {
    this.deck?.targetOff(this);
    game.off(Game.EVENT_HIDE, this.hide, this);
    game.off(Game.EVENT_SHOW, this.show, this);
    view.off("canvas-resize", this.fitFrame, this);
  }
  private hide() {
    this.visible = false;
    this.clearGesture();
  }
  private show() {
    this.visible = true;
    this.fitFrame();
    this.clearGesture();
  }
  private fitFrame() {
    if (!this.frame) return;
    const inset = readFrame(
      BYTEDANCE && typeof tt !== "undefined" ? tt : undefined,
    );
    const f = view.getFrameSize(),
      fit = Math.min(f.width / W, f.height / H);
    if (!Number.isFinite(fit) || fit <= 0) return;
    // Intersect physical safe bounds with SHOW_ALL's letterboxed playfield.
    // Transform artwork and hit-testing together; never move just the labels.
    const pw = f.width / fit,
      ph = f.height / fit;
    const left = Math.max(-W / 2, -pw / 2 + pw * inset.left),
      right = Math.min(W / 2, pw / 2 - pw * inset.right);
    const bottom = Math.max(-H / 2, -ph / 2 + ph * inset.bottom),
      top = Math.min(H / 2, ph / 2 - ph * inset.top);
    const scale = Math.min((right - left) / W, (top - bottom) / H, 1);
    if (scale > 0) {
      this.frame.setScale(scale, scale, 1);
      this.frame.setPosition((left + right) / 2, (bottom + top) / 2, 0);
    }
    this.clearGesture();
  }
  private rect(x: number, y: number, w: number, h: number, hex: string) {
    this.ui.fillColor = color(hex);
    this.ui.fillRect(x - W / 2, H / 2 - y - h, w, h);
  }
  private line(
    x: number,
    y: number,
    xx: number,
    yy: number,
    hex: string,
    width = 1,
  ) {
    const g = this.ui;
    g.lineWidth = width;
    g.strokeColor = color(hex);
    g.moveTo(x - W / 2, H / 2 - y);
    g.lineTo(xx - W / 2, H / 2 - yy);
    g.stroke();
  }
  private outline(r: Rect, hex: string, width = 2) {
    const g = this.ui;
    g.lineWidth = width;
    g.strokeColor = color(hex);
    g.rect(r.x - W / 2, H / 2 - r.y - r.h, r.w, r.h);
    g.stroke();
  }
  private text(
    key: string,
    value: string,
    x: number,
    y: number,
    width: number,
    size: number,
    hex: string,
    bold = false,
    left = false,
  ) {
    this.used.add(key);
    let label = this.labels.get(key);
    if (!label) {
      const n = new Node(key);
      n.layer = this.deck.layer;
      this.deck.addChild(n);
      n.addComponent(UITransform);
      label = n.addComponent(Label);
      this.labels.set(key, label);
      label.overflow = Label.Overflow.CLAMP;
      label.enableWrapText = false;
      label.verticalAlign = Label.VerticalAlign.CENTER;
      if (this.font) label.font = this.font;
    }
    label.node.active = true;
    label.node.setPosition(x - W / 2, H / 2 - y);
    label.fontSize = size;
    label.lineHeight = Math.ceil(size * 1.25);
    label.isBold = bold;
    label.horizontalAlign = left
      ? Label.HorizontalAlign.LEFT
      : Label.HorizontalAlign.CENTER;
    label.node
      .getComponent(UITransform)!
      .setContentSize(width, Math.ceil(size * 1.7));
    label.color = color(hex);
    label.string = value;
  }
  private swatch(r: Rect, p: Piece, rotate = false) {
    const s = this.table.pattern;
    drawSwatch(
      this.ui,
      r.x,
      r.y,
      r.w,
      r.h,
      p.x,
      p.y,
      p.w,
      p.h,
      s.w,
      s.h,
      rotate,
    );
  }
  private window(i: number) {
    const t = this.table,
      o = t.pattern.orders[i],
      cx = 75 + i * 120,
      cy = 193;
    if (!o) {
      this.rect(cx - 17, cy - 20, 34, 40, "#393542");
      this.outline({ x: cx - 17, y: cy - 20, w: 34, h: 40 }, "#71616A");
      for (let j = 0; j < 4; j++)
        this.line(
          cx - 14,
          cy - 13 + j * 8,
          cx + 14,
          cy - 13 + j * 8,
          "#63545D",
          2,
        );
      return;
    }
    const scale = Math.min(19, 58 / o.w, 62 / o.h),
      w = o.w * scale,
      h = o.h * scale;
    const r = { x: cx - w / 2, y: cy - h / 2, w, h },
      hung = t.hung[i],
      active = i === t.hung.length;
    this.rect(
      r.x - 5,
      r.y - 5,
      w + 10,
      h + 10,
      active ? cream : hung ? gold : "#A28F94",
    );
    this.rect(r.x - 2, r.y - 2, w + 4, h + 4, ink);
    if (hung) {
      this.swatch(r, hung, hung.w !== o.w);
      this.line(r.x - 5, r.y - 4, r.x + w + 5, r.y - 4, gold, 3);
      for (let j = 1; j < 4; j++)
        this.line(
          r.x + (w * j) / 4,
          r.y + 2,
          r.x + (w * j) / 4 - 1,
          r.y + h - 2,
          "#E8BB9C",
          1,
        );
    } else {
      this.rect(r.x, r.y, w, h, active ? "#624B61" : "#413C53");
      for (let j = 1; j < o.w; j++)
        this.line(r.x + j * scale, r.y, r.x + j * scale, r.y + h, "#877389");
      for (let j = 1; j < o.h; j++)
        this.line(r.x, r.y + j * scale, r.x + w, r.y + j * scale, "#877389");
    }
    this.rect(cx - 46, 235, 92, 43, active ? cream : "#3D3449");
    this.text(
      "home" + i,
      `${homes[i]} · ${hung ? "已亮" : active ? "待挂" : "预约"}`,
      cx,
      246,
      90,
      12,
      active ? ink : cream,
    );
    this.text(
      "size" + i,
      (o.sun ? "落日 · " : "") + dimension(o),
      cx,
      264,
      89,
      o.sun ? 13 : 16,
      active ? berry : gold,
      true,
    );
  }
  private grid(r: Rect, p: { w: number; h: number }) {
    for (let j = 1; j < p.w; j++)
      this.line(
        r.x + (r.w * j) / p.w,
        r.y,
        r.x + (r.w * j) / p.w,
        r.y + r.h,
        "#564556",
        1.5,
      );
    for (let j = 1; j < p.h; j++)
      this.line(
        r.x,
        r.y + (r.h * j) / p.h,
        r.x + r.w,
        r.y + (r.h * j) / p.h,
        "#564556",
        1.5,
      );
  }
  private chalk(r: Rect, p: Piece, s: Seam) {
    const vert = s.axis === "x",
      x = vert ? r.x + (r.w * s.at) / p.w : r.x,
      y = vert ? r.y : r.y + (r.h * s.at) / p.h;
    const length = vert ? r.h : r.w;
    for (let j = 0; j < length; j += 12) {
      const end = Math.min(length, j + 7);
      this.line(
        x + (vert ? 0 : j),
        y + (vert ? j : 0),
        x + (vert ? 0 : end),
        y + (vert ? end : 0),
        cream,
        4,
      );
    }
  }
  private work() {
    const t = this.table;
    for (const p of t.pieces) {
      const r = patchRect(t.pattern, p);
      this.rect(r.x + 2, r.y + 3, r.w, r.h, "#886D66");
      this.swatch(r, p);
      this.grid(r, p);
      this.outline(r, ink, 1.6);
      if (this.seam && this.gesture?.hit.id === p.id)
        this.chalk(r, p, this.seam);
      else if (!this.seam && t.stage === 0 && !t.cuts)
        this.chalk(r, p, { axis: "x", at: 1 });
    }
  }
  private comparison() {
    const t = this.table,
      index = this.measure!,
      order = t.pattern.orders[index],
      best = t.compare(order);
    this.rect(25, 407, 340, 253, "#F7E8D0");
    this.outline({ x: 25, y: 407, w: 340, h: 253 }, "#967C72", 1);
    this.text(
      "measureLabel",
      `${homes[index]}的纸样   /   ${dimension(order)} 格`,
      195,
      428,
      320,
      17,
      plum,
      true,
    );
    if (!best) return;
    const { piece: p, frame, offset } = best,
      w = Math.max(p.w, frame.w),
      h = Math.max(p.h, frame.h);
    const cell = Math.min(258 / w, 144 / h, 51),
      x = 195 - (w * cell) / 2,
      y = 531 - (h * cell) / 2;
    const r = { x, y, w: p.w * cell, h: p.h * cell };
    this.swatch(r, p);
    this.grid(r, p);
    // Paper corners share the cloth origin so even a one-row overhang is visible.
    this.outline(
      {
        x: x + offset.x * cell,
        y: y + offset.y * cell,
        w: frame.w * cell,
        h: frame.h * cell,
      },
      berry,
      3,
    );
    this.text(
      "measureFoot",
      best.usable
        ? order.sun
          ? "纸样内有完整落日 · 可裁"
          : "纸样放得下 · 横竖都能挂"
        : order.sun && fits(p, order)
          ? "尺寸放得下 · 但没有完整落日"
          : "纸样伸出了布边 · 碎布不能拼接",
      195,
      636,
      324,
      15,
      berry,
      true,
    );
  }
  private receipt() {
    const t = this.table;
    this.rect(38, 435, 314, 198, "#CAB39D");
    this.rect(34, 430, 314, 198, "#FFF0D7");
    this.outline({ x: 43, y: 439, w: 296, h: 180 }, "#C8A082", 1);
    this.text(
      "receiptTag",
      "S U N P A T C H     /     收 工 单",
      191,
      468,
      293,
      13,
      berry,
    );
    this.text(
      "receiptTitle",
      ((this.cleared >> (t.tier * PER_TIER)) & ((1 << PER_TIER) - 1)) ===
        (1 << PER_TIER) - 1
        ? `${TIERS[t.tier]}册收工`
        : t.hung.length === 3
          ? "整条巷子都亮了"
          : "晚霞挂好了",
      191,
      515,
      287,
      28,
      plum,
      true,
    );
    this.text(
      "receiptBody",
      this.progress.persisted
        ? `本匹 ${t.cuts} 刀   ·   点亮 ${t.hung.length} 户`
        : "已完成 · 通关章仅保留在本次游戏",
      191,
      558,
      290,
      17,
      ink,
    );
    this.line(128, 590, 254, 590, "#C8A082");
  }
  private drawBook() {
    const tier = this.browsing;
    this.rect(20, 305, 350, 390, "#F7E8D0");
    this.text(
      "bookTag",
      "S U N P A T C H   /   委 托 簿",
      140,
      326,
      206,
      13,
      berry,
      false,
      true,
    );
    this.text("bookTitle", "挑一匹布开工", 132, 353, 190, 23, plum, true, true);
    const total = PATTERNS.filter((_, i) => this.cleared & (1 << i)).length;
    this.text(
      "stampCount",
      `已盖章 ${total} / ${PATTERNS.length}`,
      296,
      353,
      111,
      13,
      berry,
    );
    TIERS.forEach((name, i) => {
      const r = tabRect(i),
        selected = tier === i;
      this.rect(r.x, r.y, r.w, r.h, selected ? plum : "#E8D4B9");
      this.text(
        "tab" + i,
        name,
        r.x + r.w / 2,
        r.y + 23,
        r.w,
        18,
        selected ? cream : ink,
        true,
      );
    });
    this.text("bookIntro", covers[tier], 195, 436, 344, 13, ink);
    for (let i = 0; i < PER_TIER; i++) {
      const stage = tier * PER_TIER + i,
        pattern = PATTERNS[stage],
        r = cardRect(i),
        done = !!(this.cleared & (1 << stage));
      this.rect(r.x, r.y, r.w, r.h, "#FFF2DC");
      this.rect(r.x, r.y, 4, r.h, done ? berry : "#BD9679");
      this.text("cardNo" + i, `0${i + 1}`, 54, r.y + 23, 39, 17, berry, true);
      this.text(
        "cardName" + i,
        pattern.title,
        170,
        r.y + 23,
        176,
        18,
        plum,
        true,
        true,
      );
      this.text(
        "cardMark" + i,
        done ? "已盖章" : `${pattern.orders.length} 户`,
        316,
        r.y + 23,
        70,
        13,
        ink,
      );
    }
    this.text(
      "bookHint",
      this.started && !this.table.finished
        ? "换题会重铺；返回当前布匹可保留裁片。"
        : "三册都可直接翻开，不必按顺序解锁。",
      195,
      697,
      350,
      14,
      ink,
    );
    if (this.started && !this.table.finished) {
      this.rect(24, 723, 342, 55, plum);
      this.text("resume", "返回当前布匹", 195, 750, 320, 19, cream, true);
    } else
      this.text("pick", "点一张委托，开始裁布", 195, 750, 320, 18, plum, true);
  }
  private draw() {
    this.ui.clear();
    this.used.clear();
    const t = this.table,
      n = t.number,
      m = this.measure !== null;
    this.text(
      "logo",
      "S U N P A T C H     /     暮 色 手 作",
      122,
      26,
      212,
      11,
      gold,
      false,
      true,
    );
    this.text("title", "晚霞裁缝铺", 125, 62, 218, 31, cream, true, true);
    this.rect(bookButton.x, 32, bookButton.w, 36, "#4E4159");
    this.text(
      "edition",
      this.book ? "十二匹晚霞" : "委托簿 · 选关",
      308,
      50,
      115,
      15,
      cream,
      true,
    );
    if (this.book) {
      this.drawBook();
      for (const [k, label] of this.labels)
        if (!this.used.has(k)) label.node.active = false;
      this.traceState();
      return;
    }
    for (let i = 0; i < 3; i++) this.window(i);
    this.text(
      "tag",
      `${TIERS[t.tier]} ${n}/${PER_TIER}   ·   ${t.pattern.title}`,
      123,
      330,
      213,
      15,
      berry,
      true,
      true,
    );
    this.text(
      "inventory",
      `原布 ${dimension(t.pattern)}`,
      307,
      330,
      120,
      14,
      ink,
    );
    const objective = t.finished
      ? "今日的窗帘已交齐"
      : `给${homes[t.hung.length]}裁 ${dimension(t.order!)} 格`;
    this.text("objective", objective, 195, 367, 342, 24, plum, true);
    this.text(
      "sub",
      m
        ? "窗框比对中"
        : t.finished
          ? "窗上的晚霞，就是你选中的那一片。"
          : t.order?.sun
            ? "落日委托 · 整轮太阳必须留在同一片布上"
            : "沿格线划裁 · 轻点合尺寸的布挂帘",
      195,
      392,
      335,
      13,
      ink,
    );
    if (m) this.comparison();
    else if (t.finished) this.receipt();
    else this.work();
    const impossible = t.order && !t.compare(t.order)?.usable;
    const hint = m
      ? "红框是窗的纸样，底下是一整块余布。"
      : t.finished
        ? "收工单已盖章，抬头看看亮起的窗。"
        : this.note ||
          (impossible
            ? t.order?.sun
              ? "余布留不出整轮太阳，可以重铺再试。"
              : "没有整块布能放下窗框，点暗窗比一比。"
            : t.stage === 0
              ? t.cuts
                ? "点一下合尺寸的布，给花房挂帘。"
                : "试试顺着白色虚线，向下划一刀。"
              : t.stage === 1
                ? "先看看隔壁的窗，再决定从哪儿下剪。"
                : t.tier === 2
                  ? "先看哪家订了落日，再把剪刀放上去。"
                  : "三家都在等。第一刀，留给你决定。");
    this.text("hint", hint, 195, 690, 354, 15, ink);
    this.rect(24, 723, 342, 55, plum);
    this.outline({ x: 30, y: 729, w: 330, h: 43 }, "#9C748B", 1);
    this.text(
      "action",
      m
        ? "收起纸样"
        : t.finished
          ? n === PER_TIER
            ? "翻开委托簿 · 自选下一题"
            : "展开下一匹布"
          : "重铺这匹布",
      195,
      750,
      324,
      19,
      cream,
      true,
    );
    this.text(
      "footer",
      "晚 霞 巷     ·     手 工 布 记",
      195,
      799,
      290,
      11,
      berry,
    );
    for (const [k, label] of this.labels)
      if (!this.used.has(k)) label.node.active = false;
    this.traceState();
  }
  private point(e: EventTouch): Point {
    const p = e.getUILocation(),
      q = this.transform.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0));
    return { x: q.x + W / 2, y: H / 2 - q.y };
  }
  private hit(p: Point): Hit | null {
    const t = this.table;
    if (this.book) {
      for (let i = 0; i < TIERS.length; i++)
        if (inside(p, tabRect(i))) return { kind: "tier", id: i };
      for (let i = 0; i < PER_TIER; i++)
        if (inside(p, cardRect(i)))
          return { kind: "stage", id: this.browsing * PER_TIER + i };
      if (
        this.started &&
        !t.finished &&
        inside(p, { x: 24, y: 720, w: 342, h: 61 })
      )
        return { kind: "resume", id: 0 };
      return null;
    }
    if (inside(p, bookButton)) return { kind: "book", id: 0 };
    if (inside(p, { x: 24, y: 720, w: 342, h: 61 }))
      return {
        kind: this.measure !== null ? "close" : t.finished ? "next" : "reset",
        id: 0,
      };
    if (!t.finished) {
      for (let i = t.hung.length; i < t.pattern.orders.length; i++) {
        if (inside(p, { x: 25 + i * 120, y: 151, w: 100, h: 129 }))
          return { kind: "window", id: i };
      }
      if (this.measure !== null) return { kind: "close", id: 0 };
      for (const piece of t.pieces)
        if (inside(p, patchRect(t.pattern, piece), 2))
          return { kind: "piece", id: piece.id };
    }
    return null;
  }
  private begin(e: EventTouch) {
    const id = e.getID(),
      start = this.point(e),
      hit = this.hit(start);
    if (!this.visible || id === null || this.gesture || !hit) return;
    this.gesture = { id, start, hit, moved: false };
    this.seam = null;
  }
  private candidate(g: Gesture, pt: Point) {
    const p = this.table.pieces.find((v) => v.id === g.hit.id);
    return g.hit.kind === "piece" && p
      ? readSeam(p, patchRect(this.table.pattern, p), g.start, pt)
      : null;
  }
  private move(e: EventTouch) {
    const g = this.gesture;
    if (!g || e.getID() !== g.id) return;
    const pt = this.point(e);
    if (Math.hypot(pt.x - g.start.x, pt.y - g.start.y) > 10) g.moved = true;
    const next = this.candidate(g, pt);
    if (next?.axis !== this.seam?.axis || next?.at !== this.seam?.at) {
      this.seam = next;
      this.draw();
    }
  }
  private clearGesture() {
    this.gesture = null;
    this.seam = null;
    this.draw();
  }
  private cancel(e: EventTouch) {
    if (e.getID() === this.gesture?.id) this.clearGesture();
  }
  private end(e: EventTouch) {
    const g = this.gesture;
    if (!g || e.getID() !== g.id) return;
    const t = this.table,
      pt = this.point(e),
      h = g.hit,
      seam = this.candidate(g, pt);
    if (DEBUG && BYTEDANCE)
      console.info(
        "[SUNPATCH_INPUT] " +
          JSON.stringify({
            id: g.id,
            start: g.start,
            end: pt,
            hit: h,
            moved: g.moved,
            seam,
          }),
      );
    this.gesture = null;
    this.seam = null;
    const moved =
      g.moved || Math.hypot(pt.x - g.start.x, pt.y - g.start.y) > 10;
    if (h.kind === "piece" && moved) {
      if (seam && t.cut(h.id, seam))
        this.note = t.pieces.some((p) => t.order && t.accepts(p, t.order))
          ? "尺寸合了。轻点那块布，挂到亮框里。"
          : "";
      else this.note = "从布内的格线起笔，横着或竖着划。";
    } else if (
      !moved &&
      this.hit(pt)?.kind === h.kind &&
      this.hit(pt)?.id === h.id
    ) {
      this.note = "";
      if (h.kind === "piece") {
        const piece = t.pieces.find((p) => p.id === h.id)!;
        if (!t.hang(h.id))
          this.note =
            t.order?.sun && matches(piece, t.order) && !hasSun(piece, t.pattern)
              ? "尺寸正好，但这户要有完整落日的那一块。"
              : `这块尺寸不合，需要 ${dimension(t.order!)} 格。`;
        else if (t.finished) {
          this.progress.complete(t.stage);
        }
      }
      if (h.kind === "book") {
        this.book = true;
        this.browsing = t.tier;
        this.measure = null;
      }
      if (h.kind === "tier") this.browsing = h.id;
      if (h.kind === "resume") this.book = false;
      if (h.kind === "stage") {
        if (!this.started || t.stage !== h.id || t.finished) t.select(h.id);
        this.started = true;
        this.book = false;
        this.measure = null;
      }
      if (h.kind === "window")
        this.measure = this.measure === h.id ? null : h.id;
      if (h.kind === "close") this.measure = null;
      if (h.kind === "next" && !t.next()) {
        this.book = true;
        this.browsing = Math.min(t.tier + 1, TIERS.length - 1);
      }
      if (h.kind === "reset") t.reset();
    }
    this.draw();
  }
  // Read-only browser smoke probe; tests still send actual pointer input to play.
  public getSnapshot() {
    const t = this.table;
    return {
      book: this.book,
      browsing: this.browsing,
      cleared: this.cleared,
      note: this.note,
      stage: t.stage,
      order: t.order ? { ...t.order } : null,
      sheet: { w: t.pattern.w, h: t.pattern.h },
      cuts: t.cuts,
      hung: t.hung.length,
      finished: t.finished,
      measure: this.measure,
      fontReady: !!this.font,
      visible: this.visible,
      frame: {
        x: this.frame.position.x,
        y: this.frame.position.y,
        scale: this.frame.scale.x,
      },
      persisted: this.progress.persisted,
      pieces: t.pieces.map((p) => ({ ...p, rect: patchRect(t.pattern, p) })),
    };
  }
}
