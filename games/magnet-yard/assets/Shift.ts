// Standalone rules. Coordinates use the same top-left 390×844 space as the touch surface.
export const W = 390,
  H = 844,
  TOP = 210,
  BOTTOM = 665,
  CORE_Y = 623,
  REACH = 132,
  RED_LINE = CORE_Y - 166;
export const LANES = [86, 195, 304] as const;
export const PARTS = [
  ["聚磁线圈", "命中会聚拢附近小机，短暂拖住它们"],
  ["链式电弧", "电流向邻机跳两次；聚在一起更强"],
  ["破壳锤", "击穿重甲，破口使后续电击增伤"],
  ["碎甲飞轮", "命中溅射；打中破甲目标范围翻倍"],
  ["减速带", "命中后整条同轨减速，争取转线时间"],
  ["冷凝脆裂", "打击慢速目标会迸裂，波及邻机"],
] as const;
export const DUTIES = ["night", "freight", "forge", "service"] as const;
export type Duty = (typeof DUTIES)[number];
export const ROSTER: Record<
  Duty,
  { name: string; pitch: string; tactic: string; hint: string }
> = {
  night: {
    name: "守炉夜班",
    pitch: "原版三轨守炉，自由搭配装备。",
    tactic: "先看下一波情报，再决定守哪一轨。",
    hint: "夜班 · 常规值守",
  },
  freight: {
    name: "晨运班",
    pitch: "每波追加两台蓝标快机。",
    tactic: "拆掉蓝标车，同轨敌机减速 3 秒。",
    hint: "蓝标快机 · 拆掉可减速全轨",
  },
  forge: {
    name: "锻压班",
    pitch: "重甲加班进场，带着三枚铆钉。",
    tactic: "同一台重甲每挨三发直击，向四周炸裂。",
    hint: "重甲铆钉 · 三发直击触发碎震",
  },
  service: {
    name: "检修班",
    pitch: "每波一座蓝色十字维修台。",
    tactic: "停驻 1.2 秒修一格炉心；满血补 35% 电。",
    hint: "蓝色十字台 · 可修炉，错过不扣血",
  },
};
export const REPAIR_HOLD = 1.2;
export type Kind = "mite" | "runner" | "armor" | "boss";
type Pack = readonly [number, Kind, number, number, number]; // arrival time, kind, count, starting rail, spacing seconds
export const WAVES: ReadonlyArray<{
  name: string;
  intel: string;
  packs: readonly Pack[];
}> = [
  {
    name: "试车警报",
    intel: "中轨先到，随后左右各来一队。靠近即自动开火。",
    packs: [
      [0.5, "mite", 4, 1, 0.95],
      [3.9, "mite", 3, 0, 0.65],
      [7, "runner", 2, 2, 0.8],
    ],
  },
  {
    name: "废铁成潮",
    intel: "左轨密集小机，右轨有快车。连锁或减速都能拦住。",
    packs: [
      [0.4, "mite", 7, 0, 0.35],
      [3.1, "runner", 3, 2, 0.55],
      [6.8, "mite", 6, 1, 0.37],
      [10, "mite", 6, 2, 0.4],
    ],
  },
  {
    name: "装甲破门",
    intel: "两台装甲机分轨压进。破壳快杀，或减速拖住换线。",
    packs: [
      [0.5, "armor", 1, 0, 0],
      [1.5, "mite", 5, 1, 0.5],
      [4, "armor", 1, 2, 0],
      [6.7, "runner", 4, 1, 0.55],
      [9, "mite", 6, 0, 0.4],
    ],
  },
  {
    name: "双轨抢炉",
    intel: "左右轨交替突袭；留意快车，别在单一路口久留。",
    packs: [
      [0.4, "runner", 5, 2, 0.54],
      [1.8, "mite", 6, 0, 0.43],
      [5.6, "armor", 2, 1, 1.3],
      [8.1, "runner", 5, 0, 0.43],
      [10, "mite", 8, 2, 0.3],
      [12, "runner", 3, 1, 0.33],
    ],
  },
  {
    name: "炉王冲门",
    intel: "炉王蓄力时命中三次可打断；撞炉直接熄火。",
    packs: [
      [0.4, "boss", 1, 1, 0],
      [1.8, "mite", 7, 0, 0.36],
      [4.2, "runner", 4, 2, 0.62],
      [7.5, "armor", 1, 0, 0],
      [9.7, "mite", 8, 2, 0.33],
      [12.3, "runner", 5, 0, 0.4],
      [14.2, "armor", 1, 2, 0],
    ],
  },
  {
    name: "双轨汇流",
    intel: "本波无阀警。两股轻机挤向中段汇流口，靠近接点打连拆。",
    packs: [
      [0.6, "mite", 9, 0, 0.32],
      [0.6, "mite", 9, 2, 0.32],
      [4.8, "mite", 10, 0, 0.28],
      [4.8, "mite", 10, 2, 0.28],
      [9.6, "mite", 12, 0, 0.24],
      [9.6, "mite", 12, 2, 0.24],
    ],
  },
  {
    name: "最后一道闸",
    intel: "右侧中段已有装甲待发；左阀将报警。先封阀留过载，或抢拆重甲。",
    packs: [
      [0.9, "armor", 1, 2, 0],
      [3.0, "armor", 1, 2, 0],
      [3.85, "armor", 1, 2, 0],
      [1.4, "mite", 5, 1, 0.48],
      [4.4, "runner", 4, 2, 0.53],
      [8.4, "armor", 2, 0, 0.65],
      [10.1, "mite", 8, 1, 0.34],
      [13.4, "runner", 5, 0, 0.37],
    ],
  },
];
// Redline contracts: time, rail, footprint y. Each breach is telegraphed for several seconds.
export const PAD_RADIUS = 34,
  PAD_HOLD = 0.72;
export const RED_INTEL = [
  "首个旁路在左轨。把车开进白圈停稳，抢回阀门。",
  "右轨阀门报警时左路不停兵。封阀会清扫该轨。",
  "重甲正面有盾：去侧后方打。左轨随后出现旁路。",
  "左右阀先后跳闸，两翼都有快机。别把车钉在炉口。",
  "炉王正面扛伤。右、左接连跳闸，留电容救炉前。",
  WAVES[5].intel,
  WAVES[6].intel,
] as const;
const TRIPS: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
  [[3, 0, 295]],
  [[3.5, 2, 277]],
  [[4.4, 0, 308]],
  [
    [2.5, 0, 276],
    [9.8, 2, 308],
  ],
  [
    [2.8, 2, 278],
    [11.7, 0, 297],
  ],
  [],
  [[3.9, 0, 292]],
];
const EXTRA: ReadonlyArray<readonly Pack[]> = [
  [],
  [[6.2, "runner", 2, 0, 0.48]],
  [[7.5, "mite", 3, 2, 0.42]],
  [
    [4.1, "runner", 4, 0, 0.4],
    [3, "armor", 1, 2, 0],
    [10.2, "runner", 4, 0, 0.32],
  ],
  [
    [8.3, "runner", 4, 2, 0.4],
    [5, "armor", 1, 2, 0],
    [12, "runner", 5, 1, 0.38],
    [13.5, "runner", 3, 2, 0.4],
  ],
  [],
  [],
];
export interface Bypass {
  x: number;
  y: number;
  rail: number;
  left: number;
  limit: number;
  hold: number;
}
export const rearAngle = (
  e: { x: number; y: number },
  car: { x: number; y: number },
) =>
  car.y < e.y - 15 || Math.abs(car.x - e.x) > Math.max(36, (car.y - e.y) * 0.8);
export const LEVELS = ["normal", "hard", "hell"] as const;
export type Difficulty = (typeof LEVELS)[number];
export const LEVEL_NAME: Record<Difficulty, string> = {
  normal: "普通",
  hard: "困难",
  hell: "地狱",
};
const HELL_TRIPS: typeof TRIPS = [
  [[3, 0, 285]],
  [
    [2.8, 2, 275],
    [7.4, 0, 325],
  ],
  [
    [3, 0, 302],
    [7.7, 2, 280],
  ],
  [
    [2.6, 0, 284],
    [6.1, 2, 304],
    [12.6, 0, 293],
  ],
  [
    [2, 2, 300],
    [6.1, 0, 282],
    [12, 2, 297],
    [15.8, 0, 333],
  ],
  [],
  [
    [3.1, 0, 286],
    [10.5, 2, 298],
  ],
];
const HELL_EXTRA: ReadonlyArray<readonly Pack[]> = [
  [],
  [],
  [[4.8, "runner", 3, 0, 0.4]],
  [
    [4.7, "runner", 3, 2, 0.42],
    [12.8, "armor", 1, 0, 0],
  ],
  [
    [5.4, "runner", 4, 0, 0.36],
    [11, "armor", 1, 2, 0],
    [16.8, "runner", 4, 1, 0.43],
  ],
  [],
  [
    [4.1, "runner", 3, 2, 0.36],
    [9.6, "armor", 1, 0, 0],
  ],
];
const HELL_INTEL = [
  "首阀在左。只有两格炉心，封阀可整轨放电。",
  "先右后左连续跳阀，转线时别漏掉快机。",
  "左、右各跳一次；侧击装甲可速拆。",
  "左 → 右 → 左三连阀，第二阀紧跟第一阀。",
  "右 → 左两轮换阀；炉王冲刺能直接熄炉。",
  WAVES[5].intel,
  "右侧中段重甲逼炉、左阀报警；后半场换边，右阀对左重甲。",
];
const STATS = {
  mite: [15, 32],
  runner: [13, 54],
  armor: [120, 28],
  boss: [380, 21],
} as const;
const NAMES: Record<Kind, string> = {
  mite: "铁屑群",
  runner: "冲刺机",
  armor: "装甲机",
  boss: "炉王",
};
export const clamp = (n: number, a: number, b: number) =>
  Math.min(b, Math.max(a, n));
export interface Enemy {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  kind: Kind;
  slow: number;
  crack: number;
  rail: number;
  speed: number;
  windup: number;
  surges: number;
  taps: number;
  courier?: boolean;
  rivets?: number;
}
export interface Flash {
  x: number;
  y: number;
  ex: number;
  ey: number;
  kind: "shot" | "arc" | "burst" | "hit" | "push" | "pull";
  life: number;
  radius: number;
}
export type Mode = "ready" | "run" | "choose" | "won" | "lost";
const distance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);
const plate = (e: Enemy) => e.kind === "boss" || e.kind === "armor";
export class Shift {
  readonly difficulty: Difficulty;
  readonly duty: Duty;
  events = 0;
  repair: { x: number; y: number; hold: number } | null = null;
  constructor(difficulty: Difficulty = "normal", duty: Duty = "night") {
    this.duty = duty;
    this.difficulty = difficulty;
    this.hull = this.maxHull;
  }
  get redline() {
    return this.difficulty !== "normal";
  }
  get waveLimit() {
    return this.redline ? WAVES.length : 5;
  }
  get requiredTrips() {
    return !this.redline
      ? 0
      : (this.difficulty === "hell" ? HELL_TRIPS : TRIPS).reduce(
          (n, b) => n + b.length,
          0,
        );
  }
  get maxHull() {
    return this.difficulty === "hell" ? 2 : 3;
  }
  private get trips() {
    return (this.difficulty === "hell" ? HELL_TRIPS : TRIPS)[this.wave - 1];
  }
  waveIntel(i: number) {
    return this.difficulty === "hell"
      ? HELL_INTEL[i]
      : this.redline
        ? RED_INTEL[i]
        : WAVES[i].intel;
  }
  pad: Bypass | null = null;
  sealed = 0;
  faults = 0;
  flankShots = 0;
  private nextTrip = 0;
  get intel() {
    return this.waveIntel(this.wave - 1);
  }
  mode: Mode = "ready";
  wave = 1;
  hull = 3;
  x = 195;
  y = 490;
  tx = this.x;
  ty = this.y;
  elapsed = 0;
  kills = 0;
  total = 0;
  charge = 60;
  uses = 0;
  combo = 0;
  bestCombo = 0;
  parts = new Set<number>();
  choices: number[] = [];
  enemies: Enemy[] = [];
  flashes: Flash[] = [];
  note = "";
  noteTime = 0;
  leaks = "";
  waveKills = 0;
  spawned = 0;
  waveSize = 0;
  scrap = 0;
  private orders: {
    time: number;
    kind: Kind;
    rail: number;
    jitter: number;
    courier?: boolean;
  }[] = [];
  private nextId = 0;
  private shot = 0;
  private streak = 0;
  private lastLeakWave = 0;
  private nearWarned = new Set<number>();
  start() {
    if (!["ready", "lost", "won"].includes(this.mode)) return;
    this.hull = this.maxHull;
    this.wave = 1;
    this.x = this.tx = 195;
    this.y = this.ty = 490;
    this.charge = this.difficulty === "hell" ? 25 : 60;
    this.kills =
      this.total =
      this.uses =
      this.combo =
      this.bestCombo =
      this.scrap =
      this.nextId =
      this.lastLeakWave =
        0;
    this.sealed = this.faults = this.flankShots = this.events = 0;
    this.parts.clear();
    this.leaks = "";
    this.beginWave();
  }
  private beginWave() {
    this.mode = "run";
    this.elapsed =
      this.waveKills =
      this.spawned =
      this.shot =
      this.streak =
      this.combo =
        0;
    this.enemies = [];
    this.flashes = [];
    this.choices = [];
    this.pad = null;
    this.nextTrip = 0;
    this.nearWarned.clear();
    this.tx = this.x;
    this.ty = this.y;
    this.orders = [];
    for (const [t, kind, n, rail, gap] of WAVES[this.wave - 1].packs.concat(
      this.redline ? EXTRA[this.wave - 1] : [],
      this.difficulty === "hell" ? HELL_EXTRA[this.wave - 1] : [],
    ))
      for (let i = 0; i < n; i++)
        this.orders.push({
          time: t + i * gap,
          kind,
          rail,
          jitter: ((i % 3) - 1) * 10,
        });
    if (this.duty === "freight")
      [1.1, 6.4].forEach((time, i) =>
        this.orders.push({
          time,
          kind: "runner",
          rail: (this.wave + i) % 3,
          jitter: 0,
          courier: true,
        }),
      );
    if (this.duty === "forge" && this.wave !== 6)
      this.orders.push({
        time: this.wave === 1 ? 3.6 : 2.2,
        kind: "armor",
        rail: (this.wave + 1) % 3,
        jitter: 0,
      });
    this.repair =
      this.duty === "service"
        ? { x: LANES[(this.wave + 1) % 3], y: 518, hold: 0 }
        : null;
    if (this.duty === "freight") {
      // A courier has a convoy to slow even on a previously quiet rail.
      [1.1, 6.4].forEach((time, i) => {
        for (let j = 1; j <= 3; j++)
          this.orders.push({
            time: time + j * 0.17,
            kind: "mite",
            rail: (this.wave + i) % 3,
            jitter: (j - 2) * 9,
          });
      });
    }
    this.orders.sort((a, b) => a.time - b.time);
    this.waveSize = this.orders.length;
    this.say(
      this.wave === 1
        ? "拖车靠近来袭机器 · 自动开火"
        : WAVES[this.wave - 1].name,
    );
  }
  aim(x: number, y: number) {
    if (this.mode !== "run" || !Number.isFinite(x) || !Number.isFinite(y))
      return;
    this.tx = clamp(x, 23, W - 23);
    this.ty = clamp(y, TOP + 22, CORE_Y - 14);
  }
  private say(v: string) {
    this.note = v;
    this.noteTime = 1.65;
  }
  private fx(kind: Flash["kind"], a: { x: number; y: number }, b = a, r = 12) {
    this.flashes.push({
      kind,
      x: a.x,
      y: a.y,
      ex: b.x,
      ey: b.y,
      life: 1,
      radius: r,
    });
  }
  private hit(e: Enemy, power: number) {
    if (e.hp <= 0) return;
    e.hp = Math.max(0, e.hp - power);
    if (e.hp > 0) return;
    this.kills++;
    this.waveKills++;
    this.combo = this.streak > 0 ? this.combo + 1 : 1;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.streak = 1.4;
    this.charge = Math.min(100, this.charge + (plate(e) ? 16 : 6));
    this.total += (plate(e) ? 45 : 12) + Math.min(8, this.combo - 1) * 2;
    this.fx("hit", e, e, plate(e) ? 32 : 14);
    if (e.courier) {
      this.events++;
      this.total += 25;
      this.fx("burst", e, e, 60);
      for (const u of this.enemies)
        if (u !== e && u.hp > 0 && u.rail === e.rail) {
          u.slow = Math.max(u.slow, 3);
          this.fx("arc", e, u);
        }
      this.say("快机已截 · 同轨减速！");
    }
    if (this.combo === 3 || this.combo === 6 || this.combo === 9)
      this.say(`${this.combo} 连拆！`);
  }
  private nearby(e: Enemy, r: number) {
    return this.enemies.filter(
      (o) => o.hp > 0 && o !== e && distance(e, o) <= r,
    );
  }
  private trip(dt: number) {
    if (!this.redline) return;
    const schedule = this.trips,
      next = schedule[this.nextTrip];
    if (!this.pad && next && this.elapsed >= next[0]) {
      const limit =
        this.difficulty === "hell"
          ? this.wave === 1
            ? 3.75
            : 3.05
          : this.wave === 1
            ? 5.0
            : this.wave <= 3
              ? 4.15
              : 3.65;
      this.pad = {
        rail: next[1],
        x: LANES[next[1]],
        y: next[2],
        left: limit,
        limit,
        hold: 0,
      };
      this.nextTrip++;
    }
    const pad = this.pad;
    if (!pad) return;
    if (distance(this, pad) <= PAD_RADIUS) pad.hold += dt;
    else pad.hold = 0;
    if (pad.hold >= PAD_HOLD) {
      this.sealed++;
      this.total += 40;
      this.charge = Math.min(100, this.charge + 18);
      this.fx("burst", pad, pad, 65);
      for (const e of this.enemies)
        if (e.hp > 0 && e.rail === pad.rail) {
          this.fx("arc", pad, e);
          this.hit(e, plate(e) ? 12 : 16);
          e.slow = Math.max(e.slow, 1.5);
        }
      this.pad = null;
      this.say("旁路已封 · 同轨放电！");
    } else if ((pad.left -= dt) <= 0) {
      this.pad = null;
      this.faults++;
      this.hull = Math.max(0, this.hull - 1);
      this.lastLeakWave = this.wave;
      this.leaks = "旁路失压";
      this.say("阀门失压 · 炉心 -1");
      if (this.hull === 0) this.mode = "lost";
    }
  }
  private attack(e: Enemy) {
    const p = this.parts;
    const wasCold = e.slow > 0;
    this.fx("shot", this, e);
    if (p.has(2) && plate(e)) {
      if (e.crack <= 0) this.say("装甲破口！");
      e.crack = 1.5;
    }
    if (e.kind === "boss" && e.windup > 0 && ++e.taps >= 3) {
      e.windup = 0;
      e.slow = 1.5;
      this.say("连续命中 · 冲炉被打断！");
      this.fx("burst", e, e, 48);
    }
    const breached = e.crack > 0;
    let power = (plate(e) ? (breached ? 17 : 5.5) : 10) + (p.has(2) ? 2 : 0);
    if (this.redline && plate(e)) {
      if (rearAngle(e, this)) {
        this.flankShots++;
        power = power * 1.45 + 3;
      } else power *= p.has(2) ? 0.64 : 0.38;
    }
    this.hit(e, power);
    if (this.duty === "forge" && plate(e)) {
      e.rivets = ((e.rivets ?? 0) + 1) % 3;
      if (!e.rivets) {
        this.events++;
        this.fx("burst", e, e, 100);
        this.hit(e, 18);
        for (const o of this.nearby(e, 100)) this.hit(o, 20);
        this.say("三钉破裂 · 碎震！");
      }
    }
    if (p.has(0)) {
      for (const o of this.nearby(e, 112)) {
        if (plate(o)) continue;
        const dx = e.x - o.x,
          dy = e.y - o.y;
        o.x += dx * 0.32;
        o.y += Math.min(0, dy * 0.25);
        o.slow = Math.max(o.slow, 0.56);
        this.fx("pull", o, e);
      }
    }
    if (p.has(1)) {
      const seen = [e];
      let from = e;
      for (let i = 0; i < 2; i++) {
        const o = this.nearby(from, 99)
          .filter((c) => !seen.includes(c))
          .sort((a, b) => distance(a, from) - distance(b, from))[0];
        if (!o) break;
        this.fx("arc", from, o);
        this.hit(o, plate(o) && !o.crack ? 4 : 12);
        seen.push(o);
        from = o;
      }
    }
    if (p.has(3)) {
      const radius = breached ? 114 : 57;
      this.fx("burst", e, e, radius);
      for (const o of this.nearby(e, radius)) this.hit(o, breached ? 18 : 7);
    }
    if (p.has(4)) {
      for (const o of this.enemies)
        if (o.hp > 0 && o.rail === e.rail) o.slow = Math.max(o.slow, 1.45);
    }
    if (p.has(5)) {
      e.slow = Math.max(e.slow, 0.54);
      if (wasCold) {
        this.fx("burst", e, e, 79);
        this.hit(e, 9);
        for (const o of this.nearby(e, 79)) this.hit(o, 8);
      }
    }
  }
  overload() {
    if (
      this.mode !== "run" ||
      this.charge < 100 ||
      !this.enemies.some((e) => e.hp > 0 && e.y >= RED_LINE)
    )
      return false;
    this.charge = 0;
    this.uses++;
    this.fx("push", { x: W / 2, y: CORE_Y }, { x: W / 2, y: RED_LINE }, 166);
    let count = 0;
    const clutch = this.enemies.some((e) => e.hp > 0 && e.y >= CORE_Y - 55);
    for (const e of this.enemies) {
      if (e.hp <= 0 || e.y < RED_LINE) continue;
      count++;
      this.hit(e, plate(e) ? 44 : 30);
      if (e.hp > 0) {
        e.windup = 0;
        e.y -= plate(e) ? 52 : 82;
        e.slow = Math.max(e.slow, 1);
      }
    }
    if (clutch) {
      this.charge = Math.min(100, this.charge + 25);
      this.total += 50;
      this.say("极限泄压！返还 25% 充能");
    } else this.say(`炉前过载 · 震退 / 拆解 ${count} 台`);
    return true;
  }
  private offer() {
    // One branch continuation per route; use field service to fill a completed branch's slot.
    const ids = [0, 2, 4].map((i) =>
      !this.parts.has(i) ? i : !this.parts.has(i + 1) ? i + 1 : 6,
    );
    return Array.from(new Set(ids));
  }
  choose(id: number) {
    if (this.mode !== "choose" || !this.choices.includes(id) || this.scrap < 3)
      return false;
    this.scrap -= 3;
    if (id === 6) {
      if (this.hull < this.maxHull) this.hull++;
      else this.charge = Math.min(100, this.charge + 40);
    } else this.parts.add(id);
    this.wave++;
    this.beginWave();
    return true;
  }
  step(dt: number) {
    if (this.mode !== "run" || !Number.isFinite(dt) || dt <= 0) return;
    dt = Math.min(dt, 0.1);
    this.elapsed += dt;
    this.noteTime = Math.max(0, this.noteTime - dt);
    this.streak = Math.max(0, this.streak - dt);
    if (!this.streak) this.combo = 0;
    this.flashes.forEach((f) => (f.life -= dt * (f.kind === "shot" ? 6 : 2.6)));
    this.flashes = this.flashes.filter((f) => f.life > 0);
    const dx = this.tx - this.x,
      dy = this.ty - this.y,
      k = Math.min(1, (dt * 355) / (Math.hypot(dx, dy) || 1));
    this.x += dx * k;
    this.y += dy * k;
    for (
      ;
      this.spawned < this.orders.length &&
      this.orders[this.spawned].time <= this.elapsed;
      this.spawned++
    ) {
      const o = this.orders[this.spawned],
        [hp, speed] = STATS[o.kind];
      this.enemies.push({
        id: ++this.nextId,
        courier: o.courier,
        x: LANES[o.rail] + o.jitter,
        // The last contract previews two service hatches in mid-field. Only its heavy units use them.
        y: this.wave === 7 && o.kind === "armor" ? 418 : TOP + 8,
        hp,
        maxHp: hp,
        speed:
          speed *
          (this.redline
            ? this.wave === 1
              ? 1.05
              : this.wave < 4
                ? 1.14
                : 1.31
            : 1),
        kind: o.kind,
        rail: o.rail,
        slow: 0,
        crack: 0,
        windup: 0,
        surges: 0,
        taps: 0,
      });
    }
    this.trip(dt);
    if (this.mode === "run" && this.repair) {
      const r = this.repair;
      r.hold = distance(this, r) <= 30 ? r.hold + dt : 0;
      if (r.hold >= REPAIR_HOLD) {
        const damaged = this.hull < this.maxHull;
        if (damaged) this.hull++;
        else this.charge = Math.min(100, this.charge + 35);
        this.events++;
        this.total += 25;
        this.fx("burst", r, r, 48);
        this.say(damaged ? "检修完成 · 炉心 +1" : "检修完成 · 补充 35% 电");
        this.repair = null;
      }
    }

    if (this.mode !== "run") return;
    for (const e of this.enemies) {
      if (!e.hp) continue;
      e.crack = Math.max(0, e.crack - dt);
      e.slow = Math.max(0, e.slow - dt);
      if (
        e.kind === "boss" &&
        e.windup <= 0 &&
        e.surges < 2 &&
        e.y >= [385, 518][e.surges]
      ) {
        e.surges++;
        e.windup = this.difficulty === "hell" ? 1.7 : 2.2;
        e.taps = 0;
        this.say("炉王蓄力！贴近命中三次打断");
      }
      if (e.windup > 0) {
        e.windup = Math.max(0, e.windup - dt);
        if (!e.windup) {
          this.fx("push", e, { x: e.x, y: e.y + 82 }, 38);
          e.y += 82;
          this.say("炉王冲锋！");
        }
      } else
        e.y +=
          dt * e.speed * (e.slow > 0 ? (e.kind === "boss" ? 0.68 : 0.43) : 1);
      const railX = LANES[e.rail];
      const target =
        railX + (195 - railX) * clamp((e.y - 390) / 235, 0, 1) * 0.43;
      if (this.wave === 6) {
        // The outer conveyors bend toward a single junction; retain the source rail for gear effects.
        const merge = clamp((e.y - 248) / 100, 0, 1);
        const funnel = railX + (W / 2 - railX) * merge * 0.94;
        e.x += (funnel - e.x) * Math.min(1, dt * 4);
      } else e.x += (target - e.x) * dt * 0.65;
    }
    this.shot -= dt;
    if (this.shot <= 0) {
      const target = this.enemies
        .filter((e) => e.hp > 0 && distance(e, this) <= REACH)
        .sort((a, b) => b.y - a.y || a.hp - b.hp || a.id - b.id)[0];
      if (target) {
        this.attack(target);
        this.shot = 0.37;
      }
    }
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      if (e.y >= CORE_Y) {
        e.hp = 0;
        this.hull = Math.max(0, this.hull - (e.kind === "boss" ? 3 : 1));
        this.leaks = NAMES[e.kind];
        this.lastLeakWave = this.wave;
        this.say(`${this.leaks}撞炉 · 耐久 ${this.hull}/${this.maxHull}`);
        if (this.hull <= 0) {
          this.mode = "lost";
          break;
        }
      } else if (e.y > CORE_Y - 58 && !this.nearWarned.has(e.id)) {
        this.nearWarned.add(e.id);
        this.say(`${NAMES[e.kind]}逼近炉门！`);
      }
    }
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    if (
      this.mode === "run" &&
      this.spawned === this.waveSize &&
      !this.enemies.length &&
      (!this.redline || (!this.pad && this.nextTrip === this.trips.length))
    ) {
      this.total += this.lastLeakWave === this.wave ? 30 : 60;
      if (this.wave === this.waveLimit) {
        this.mode = "won";
        this.say("炉心保住了");
      } else {
        this.scrap += 3;
        this.choices = this.offer();
        this.mode = "choose";
        this.say("守线完成 · +3 废铁");
      }
    }
  }
}
