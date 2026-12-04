// Pure combat rules. Coordinates are logical pixels, with (0, 0) at the top left.
// Call step at 30–60 Hz: a call advances at most 1/30 s; excess wall time is discarded.
export type Mode = 'expedition' | 'drill' | 'tutorial';
export type TutorialStep = 'move' | 'rear' | 'done';
export type Phase = 'playing' | 'paused' | 'upgrade' | 'dead' | 'won';
export type Point = { x: number; y: number };
export type TrailPoint = Point & { t: number };
export type EnemyKind = 'chaser' | 'charger' | 'turret' | 'armored' | 'boss';
export type Enemy = Point & {
  id: number;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  r: number;
  windup: number;
  aimX: number;
  aimY: number;
  cooldown: number;
  dash: number;
  vx: number;
  vy: number;
  spawnGrace: number;
  attack: number;
  bossRound: number;
  // Radians in screen coordinates: 0 right, +π/2 down.
  facing: number;
};
export type RewindPrediction = { enemyId: number; backstab: boolean; damage: number };
export type Bullet = Point & {
  id: number;
  enemy: boolean;
  r: number;
  vx: number;
  vy: number;
  damage: number;
  ttl: number;
};
export type Pickup = Point & { id: number; value: number };
export type Field = {
  id: number;
  kind: 'electric' | 'echo';
  points: Point[];
  ttl: number;
  delay: number;
  tick: number;
  damage: number;
  width: number;
  hitIds: number[];
};
export type GameEvent = Point & { id: number; kind: string; value?: number };
export type Upgrade = {
  id: string;
  name: string;
  description: string;
  color?: string;
  maxRank: number;
};

export const BACKSTAB_MULTIPLIER = 2;
export const REWIND_LOOKBACK_SECONDS = 4;
export const ENEMY_TURN_RATE = 0.9;
export const ARMORED_STATS = Object.freeze({ baseHp: 60, hpPerStage: 5, speed: 18, turnRate: 0.55, radius: 15, firstSpawn: 12 });

export const ARENA = Object.freeze({ width: 360, height: 500, playerRadius: 9 });
export const LIMITS = Object.freeze({
  enemies: 40,
  bullets: 120,
  pickups: 80,
  trail: 256,
  fields: 4,
  events: 64,
  maxDt: 1 / 30,
});

// maxRank=0 denotes a repeatable, non-scaling supply. Three supplies guarantee
// three distinct legal choices even after every permanent upgrade is maxed.
export const UPGRADES: readonly Upgrade[] = Object.freeze([
  { id: 'quick_cycle', name: '短循环', description: '闪回冷却减少 0.7 秒。', maxRank: 3 },
  { id: 'long_memory', name: '宽幅回响', description: '直线闪回伤害半径增加 4，不增加冷却。', maxRank: 3 },
  { id: 'wide_line', name: '宽域切割', description: '闪回伤害半径增加 5。', maxRank: 3 },
  { id: 'overdrive', name: '闪回过载', description: '每次闪回伤害增加 12。', maxRank: 4 },
  { id: 'electric', name: '带电残迹', description: '闪回结束后留下 1.6 秒电痕，周期伤害随等级提高。', maxRank: 3 },
  { id: 'echo', name: '延迟回声', description: '闪回结束 0.45 秒后，沿原路线追加一次较弱打击。', maxRank: 2 },
  { id: 'thrusters', name: '轻量推进', description: '移动速度增加 12。', maxRank: 3 },
  { id: 'gun', name: '辅助炮芯', description: '自动炮弹伤害增加 2；闪回仍是主力。', maxRank: 3 },
  { id: 'rapid_fire', name: '快装弹匣', description: '自动射击间隔减少 0.12 秒。', maxRank: 3 },
  { id: 'hull', name: '加固船体', description: '最大生命增加 20，并修复 20。', maxRank: 3 },
  { id: 'magnet', name: '拾取磁环', description: '经验吸引半径增加 18。', maxRank: 3 },
  { id: 'afterglow', name: '脱离护盾', description: '闪回结束后的无敌时间增加 0.25 秒。', maxRank: 2 },
  { id: 'repair', name: '应急修复', description: '立即修复 30 生命，可重复选择。', maxRank: 0 },
  { id: 'recharge', name: '应急充能', description: '当前闪回冷却减少 2 秒，修复 10 生命。', maxRank: 0 },
  { id: 'supplies', name: '回收补给', description: '获得 100 分并修复 12 生命，可重复选择。', maxRank: 0 },
].map((upgrade) => Object.freeze(upgrade)));

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const EPS = 1e-9;

// Swept collision is necessary: a rewind can cross a small enemy between frames.
function segmentDistance(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 > EPS ? clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / length2, 0, 1) : 0;
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
}

// Earliest intersection with the swept strike radius, not the closest point or
// the segment endpoint. A segment crossing an enemy must retain its entry side.
function firstContact(enemy: Enemy, from: Point, to: Point, radius: number): Point | null {
  const ox = from.x - enemy.x;
  const oy = from.y - enemy.y;
  const c = ox * ox + oy * oy - radius * radius;
  if (c <= EPS) return { ...from };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length2 = dx * dx + dy * dy;
  if (length2 <= EPS) return null;
  const b = ox * dx + oy * dy;
  const discriminant = b * b - length2 * c;
  if (discriminant < -EPS) return null;
  const t = (-b - Math.sqrt(Math.max(0, discriminant))) / length2;
  if (t < -EPS || t > 1 + EPS) return null;
  return { x: from.x + dx * clamp(t, 0, 1), y: from.y + dy * clamp(t, 0, 1) };
}

// Identity, not gameplay randomness. A callback from another instance must never
// revive this one, including when a caller accidentally reuses the same runId.
let instanceSerial = 0;

export class ReturnlineGame {
  mode: Mode;
  runId: string;
  phase: Phase = 'playing';
  player = { x: 180, y: 320, hp: 100, maxHp: 100, invulnerable: 0 };
  time = 0;
  stage = 1;
  stageTime = 0;
  bossSpawned = false;
  kills = 0;
  score = 0;
  level = 1;
  xp = 0;
  xpNext = 6;
  reviveUsed = false;
  deathReason = '';
  bestCombo = 0;
  rewindCount = 0;
  backstabCount = 0;
  armorBreakKills = 0;
  tutorialStep: TutorialStep = 'move';
  tutorialHits = 0;
  tutorialDistance = 0;
  enemies: Enemy[] = [];
  bullets: Bullet[] = [];
  pickups: Pickup[] = [];
  trail: TrailPoint[] = [{ x: 180, y: 320, t: 0 }];
  fields: Field[] = [];
  events: GameEvent[] = [];
  choices: string[] = [];
  upgrades: Record<string, number> = {};
  rewind = { active: false, cooldown: 0, maxCooldown: 5, path: [] as Point[], cursor: 0, combo: 0 };

  private randomState: number;
  private identity: number;
  private deathSerial = 0;
  private deathToken = '';
  private nextEntityId = 1;
  private nextEventId = 1;
  private spawnTimer = 4;
  private firstArmoredSpawned = false;
  private shotTimer = 0.5;
  private rewindHits = new Set<number>();
  private nextHistoryTime = 1 / 30;
  private historyEndpointTransient = false;
  private lockedReturnAge = 0;
  private pendingBossTransition = false;

  constructor(mode: Mode = 'expedition', seed: number = Date.now(), runId: string = '') {
    this.mode = mode === 'tutorial' || mode === 'drill' ? mode : 'expedition';
    this.randomState = (Number.isFinite(seed) ? seed : 1) >>> 0;
    this.identity = ++instanceSerial;
    this.runId = runId || `returnline-${this.randomState}-${this.identity}`;
    if (this.mode === 'tutorial') {
      this.rewind.maxCooldown = 1.3;
      this.enemies.push({
        id: this.nextEntityId++, kind: 'armored', x: 180, y: 190, hp: 60, maxHp: 60,
        r: ARMORED_STATS.radius, facing: Math.PI / 2, windup: 0, aimX: 180, aimY: 320,
        cooldown: 0, dash: 0, vx: 0, vy: 0, spawnGrace: 0, attack: 0, bossRound: 0,
      });
    } else {
      this.player.invulnerable = 3;
      for (let i = 0; i < 2; i++) this.spawnEnemy('chaser');
    }
  }

  get stageDuration(): number { return this.mode === 'tutorial' ? 0 : this.mode === 'drill' ? 50 : 300; }
  get nextBossIn(): number { return this.mode === 'tutorial' ? 0 : Math.max(0, this.stage * this.stageDuration - this.time); }
  get armoredCap(): number { return this.mode === 'tutorial' ? 1 : this.stage === 3 ? 3 : 2; }
  get spawnInterval(): number {
    if (this.mode === 'tutorial') return 0;
    if (this.time < 15) return 4;
    return 3.6 - 1.2 * clamp(this.stageTime / this.stageDuration, 0, 1) - 0.25 * (this.stage - 1);
  }
  get speed(): number { return 110 + 12 * this.rank('thrusters'); }
  get trailDuration(): number { return REWIND_LOOKBACK_SECONDS; }
  get rewindDamage(): number { return 36 + 12 * this.rank('overdrive'); }
  get rewindWidth(): number { return 14 + 5 * this.rank('wide_line') + 4 * this.rank('long_memory'); }
  get magnetRadius(): number { return 60 + 18 * this.rank('magnet'); }
  get reviveOpportunityId(): string {
    return this.mode !== 'tutorial' && this.phase === 'dead' && !this.reviveUsed ? this.deathToken : '';
  }

  step(dt: number, input: Point): void {
    if (this.phase !== 'playing' || !Number.isFinite(dt) || dt <= 0 ||
        !input || !Number.isFinite(input.x) || !Number.isFinite(input.y)) return;
    dt = Math.min(dt, LIMITS.maxDt);
    const previousPosition = { x: this.player.x, y: this.player.y, t: this.time };
    this.time += dt;
    this.stageTime += dt;
    this.player.invulnerable = Math.max(0, this.player.invulnerable - dt);
    this.rewind.cooldown = Math.max(0, this.rewind.cooldown - dt);

    const rewindingThisStep = this.rewind.active;
    if (this.rewind.active) {
      this.stepRewind(dt);
    } else {
      // Scale first to avoid overflow for very large but finite held inputs.
      const scale = Math.max(1, Math.abs(input.x), Math.abs(input.y));
      let x = input.x / scale;
      let y = input.y / scale;
      const magnitude = Math.hypot(x, y);
      if (magnitude > 1) { x /= magnitude; y /= magnitude; }
      const previous = { x: this.player.x, y: this.player.y };
      this.player.x = clamp(this.player.x + x * this.speed * dt, 9, ARENA.width - 9);
      this.player.y = clamp(this.player.y + y * this.speed * dt, 9, ARENA.height - 9);
      if (this.mode === 'tutorial' && this.tutorialStep === 'move') {
        this.tutorialDistance += distance(previous, this.player);
        if (this.tutorialDistance >= 45 - EPS) {
          this.tutorialStep = 'rear';
          this.emit('tutorial-rear', this.player.x, this.player.y);
        }
      }
    }
    this.recordTrail(previousPosition, rewindingThisStep);
    if (this.phase !== 'playing') return;
    if (this.mode === 'tutorial' || this.pendingBossTransition) return;

    if (!this.bossSpawned && this.nextBossIn <= EPS) this.spawnBoss();
    if (!this.firstArmoredSpawned && this.time >= ARMORED_STATS.firstSpawn - EPS && this.enemies.length < LIMITS.enemies) {
      this.spawnEnemy('armored');
      this.firstArmoredSpawned = true;
    }
    this.spawnTimer -= dt;
    if (this.spawnTimer <= EPS) {
      const mobLimit = this.bossSpawned ? 12 : 18 + this.stage * 4;
      if (this.enemies.length < mobLimit) {
        const roll = this.random();
        const armoredAvailable = this.time > ARMORED_STATS.firstSpawn + EPS && this.enemies.filter((enemy) => enemy.kind === 'armored').length < this.armoredCap;
        this.spawnEnemy(armoredAvailable && roll < 0.15 ? 'armored' : roll < 0.60 ? 'chaser' : roll < 0.85 ? 'charger' : 'turret');
      }
      this.spawnTimer = this.spawnInterval;
    }

    this.stepEnemies(dt, rewindingThisStep);
    if (this.phase !== 'playing') return;
    this.stepShots(dt);
    this.stepBullets(dt);
    if (this.phase !== 'playing') return;
    this.stepFields(dt);
    if (this.phase !== 'playing') return;
    this.stepPickups(dt);
  }

  // Predict against current positions/facings, not future enemy motion. Available
  // during cooldown and pause for planning; never advances RNG, timers or effects.
  previewRewind(): RewindPrediction[] {
    if (this.rewind.active || this.phase === 'dead' || this.phase === 'won') return [];
    const path = this.getRewindPath();
    const predictions: RewindPrediction[] = [];
    const hits = new Set<number>();
    for (let i = 1; i < path.length; i++) {
      for (const enemy of this.enemies) {
        if (hits.has(enemy.id) || enemy.hp <= 0) continue;
        const strike = this.rewindStrike(enemy, path[i - 1], path[i]);
        if (strike) { hits.add(enemy.id); predictions.push(strike); }
      }
    }
    return predictions;
  }

  triggerRewind(): boolean {
    if (this.phase !== 'playing' || this.rewind.active || this.rewind.cooldown > EPS) return false;
    const path = this.getRewindPath();
    // Standing still is not an area attack and never spends the cooldown.
    if (path.length === 0) return false;
    this.lockedReturnAge = this.returnAgeSeconds;
    this.rewind.active = true;
    this.rewind.cooldown = this.rewind.maxCooldown;
    this.rewind.path = path;
    this.rewind.cursor = 1;
    this.rewind.combo = 0;
    this.rewindHits.clear();
    if (this.mode !== 'tutorial') this.rewindCount++;
    this.emit('rewind', this.player.x, this.player.y);
    return true;
  }

  chooseUpgrade(id: string): boolean {
    if (this.mode === 'tutorial' || this.phase !== 'upgrade' || !this.choices.includes(id)) return false;
    const upgrade = UPGRADES.find((entry) => entry.id === id);
    if (!upgrade || (upgrade.maxRank > 0 && this.rank(id) >= upgrade.maxRank)) return false;
    this.upgrades[id] = (this.upgrades[id] || 0) + 1;
    if (id === 'hull') { this.player.maxHp += 20; this.heal(20); }
    if (id === 'repair') this.heal(30);
    if (id === 'supplies') { this.score += 100; this.heal(12); }
    if (id === 'recharge') { this.rewind.cooldown = Math.max(0, this.rewind.cooldown - 2); this.heal(10); }
    this.rewind.maxCooldown = Math.max(2.5, 5 - 0.7 * this.rank('quick_cycle'));
    this.rewind.cooldown = Math.min(this.rewind.cooldown, this.rewind.maxCooldown);
    this.choices = [];
    this.phase = 'playing';
    this.emit('upgrade', this.player.x, this.player.y);
    this.checkLevel(); // Large XP collections offer one choice per threshold, without losing overflow.
    return true;
  }

  pause(): void { if (this.phase === 'playing') this.phase = 'paused'; }
  resume(): void { if (this.phase === 'paused') this.phase = 'playing'; }

  // This method grants nothing until an exact current opportunity is completed.
  // An adapter cancellation/error must simply not call it.
  revive(opportunityId: string): boolean {
    if (this.mode === 'tutorial' || this.phase !== 'dead' || this.reviveUsed || !opportunityId || opportunityId !== this.deathToken) return false;
    this.reviveUsed = true;
    this.deathToken = '';
    this.deathReason = '';
    this.player.hp = Math.ceil(this.player.maxHp * 0.6);
    this.player.invulnerable = 3;
    this.enemies = this.enemies.filter((enemy) => enemy.kind === 'boss' || distance(enemy, this.player) > 125);
    this.bullets = this.bullets.filter((bullet) => !bullet.enemy || distance(bullet, this.player) > 180);
    this.fields = [];
    this.resetRewind();
    this.rewind.cooldown = Math.min(this.rewind.maxCooldown, 1);
    this.spawnTimer = Math.max(this.spawnTimer, 2);
    this.phase = 'playing';
    this.emit('revive', this.player.x, this.player.y);
    return true;
  }

  private rank(id: string): number { return this.upgrades[id] || 0; }

  private random(): number {
    // Mulberry32: no wall clock, Math.random, or frame-rate-dependent entropy.
    this.randomState = (this.randomState + 0x6D2B79F5) >>> 0;
    let value = this.randomState;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }

  private emit(kind: string, x: number, y: number, value?: number): void {
    this.events.push({ id: this.nextEventId++, kind, x, y, ...(value === undefined ? {} : { value }) });
    if (this.events.length > LIMITS.events) this.events.splice(0, this.events.length - LIMITS.events);
  }

  private heal(amount: number): void { this.player.hp = Math.min(this.player.maxHp, this.player.hp + amount); }

  private recordTrail(previous: TrailPoint, rewinding: boolean): void {
    // Region transitions reset history at the current timestamp. Do not append
    // samples from the previous region after that reset.
    if (this.trail.length === 1 && this.trail[0].t === this.time) return;
    if (this.historyEndpointTransient && this.trail.length > 1) this.trail.pop();
    this.historyEndpointTransient = false;
    // Regular 30Hz samples plus an exact current endpoint keep arbitrary small dt
    // bounded without gaps. Every interpolated sample lies on actual frame motion.
    if (this.nextHistoryTime < previous.t - EPS) this.nextHistoryTime = previous.t;
    const elapsed = this.time - previous.t;
    const moved = distance(previous, this.player);
    while (this.nextHistoryTime <= this.time) {
      const at = this.nextHistoryTime;
      const ratio = rewinding && moved > EPS ? Math.min(1, 900 * (at - previous.t) / moved) :
        elapsed > 0 ? clamp((at - previous.t) / elapsed, 0, 1) : 1;
      const last = this.trail[this.trail.length - 1];
      if (!last || at > last.t) this.trail.push({
        x: previous.x + (this.player.x - previous.x) * ratio,
        y: previous.y + (this.player.y - previous.y) * ratio,
        t: at,
      });
      this.nextHistoryTime += 1 / 30;
    }
    const last = this.trail[this.trail.length - 1];
    if (!last || last.t < this.time) {
      this.trail.push({ x: this.player.x, y: this.player.y, t: this.time });
      this.historyEndpointTransient = true;
    }
    this.trimTrail();
  }

  private trimTrail(): void {
    const cutoff = this.time - this.trailDuration;
    while (this.trail.length > 1 && this.trail[1].t <= cutoff) this.trail.shift();
    if (this.trail.length > 1 && this.trail[0].t < cutoff) {
      const a = this.trail[0];
      const b = this.trail[1];
      const t = clamp((cutoff - a.t) / (b.t - a.t), 0, 1);
      this.trail[0] = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, t: cutoff };
    }
    if (this.trail.length > LIMITS.trail) this.trail.splice(0, this.trail.length - LIMITS.trail);
  }

  // Shared renderer/prediction/trigger geometry. Returned points are independent
  // copies. An active flash keeps rendering its locked destination, even <12px away.
  getRewindPath(): Point[] {
    const destination = this.rewind.active ? this.rewind.path[this.rewind.path.length - 1] : this.returnAnchor;
    if (!destination || (!this.rewind.active && distance(this.player, destination) < 12)) return [];
    return [{ x: this.player.x, y: this.player.y }, { x: destination.x, y: destination.y }];
  }

  // Continuous active-play lookback, independent of readiness and upgrades.
  // Startup/revive/new-region history may be younger than the lookback window.
  get returnAgeSeconds(): number {
    if (this.rewind.active) return this.lockedReturnAge;
    return Math.min(REWIND_LOOKBACK_SECONDS, Math.max(0, this.time - (this.trail[0]?.t ?? this.time)));
  }

  get returnAnchor(): Point {
    if (this.rewind.active && this.rewind.path.length) return { ...this.rewind.path[this.rewind.path.length - 1] };
    if (!this.trail.length) return { x: this.player.x, y: this.player.y };
    const at = this.time - REWIND_LOOKBACK_SECONDS;
    let previous = this.trail[0];
    if (at <= previous.t) return { x: previous.x, y: previous.y };
    for (let i = 1; i < this.trail.length; i++) {
      const next = this.trail[i];
      if (at <= next.t) {
        const ratio = clamp((at - previous.t) / (next.t - previous.t), 0, 1);
        return { x: previous.x + (next.x - previous.x) * ratio, y: previous.y + (next.y - previous.y) * ratio };
      }
      previous = next;
    }
    return { x: previous.x, y: previous.y };
  }

  private rewindStrike(enemy: Enemy, from: Point, to: Point): RewindPrediction | null {
    const contact = firstContact(enemy, from, to, this.rewindWidth + enemy.r);
    if (!contact) return null;
    const dx = contact.x - enemy.x;
    const dy = contact.y - enemy.y;
    const length = Math.hypot(dx, dy);
    // An initial overlap exactly at the centre has no meaningful rear direction.
    const dot = length > EPS ? (dx * Math.cos(enemy.facing) + dy * Math.sin(enemy.facing)) / length : 1;
    const backstab = dot <= -0.5 + EPS;
    return { enemyId: enemy.id, backstab, damage: this.rewindDamage * (backstab ? BACKSTAB_MULTIPLIER : 1) };
  }

  private stepRewind(dt: number): void {
    let remaining = 900 * dt;
    // cursor only advances: work per call and total playback memory are bounded.
    while (remaining > EPS && this.rewind.cursor < this.rewind.path.length) {
      const from = { x: this.player.x, y: this.player.y };
      const target = this.rewind.path[this.rewind.cursor];
      const length = distance(from, target);
      const travel = Math.min(length, remaining);
      const ratio = length > EPS ? travel / length : 1;
      this.player.x += (target.x - from.x) * ratio;
      this.player.y += (target.y - from.y) * ratio;
      remaining -= travel;
      if (travel >= length - EPS) this.rewind.cursor++;
      for (const enemy of [...this.enemies]) {
        if (this.rewindHits.has(enemy.id) || enemy.hp <= 0) continue;
        const strike = this.rewindStrike(enemy, from, this.player);
        if (strike) {
          this.rewindHits.add(enemy.id);
          if (this.mode === 'tutorial') {
            this.hitTutorial(enemy, strike);
          } else {
            this.rewind.combo++;
            this.bestCombo = Math.max(this.bestCombo, this.rewind.combo);
            if (strike.backstab) {
              this.backstabCount++;
              this.emit('backstab', enemy.x, enemy.y, strike.damage);
            }
            if (enemy.kind === 'armored') {
              if (strike.backstab && enemy.hp <= strike.damage) this.armorBreakKills++;
              else if (!strike.backstab && enemy.hp > strike.damage) this.emit('armored-hit', enemy.x, enemy.y, strike.damage);
            }
            this.hitEnemy(enemy, strike.damage, 'rewind');
          }
          if (this.phase !== 'playing') return;
          if (this.pendingBossTransition) break;
        }
      }
    }
    if (this.rewind.cursor >= this.rewind.path.length) {
      if (this.pendingBossTransition) {
        this.emit('rewind-end', this.player.x, this.player.y, this.rewind.combo);
        this.finishBossTransition();
        return;
      }
      const points = this.rewind.path.map((point) => ({ ...point }));
      if (this.rank('electric')) this.addField('electric', points);
      if (this.rank('echo')) this.addField('echo', points);
      this.rewind.active = false;
      this.player.invulnerable = Math.max(this.player.invulnerable, 0.35 + 0.25 * this.rank('afterglow'));
      this.emit('rewind-end', this.player.x, this.player.y, this.rewind.combo);
      if (this.mode === 'tutorial') {
        if (this.tutorialStep === 'done') {
          this.phase = 'won';
          this.emit('tutorial-done', this.player.x, this.player.y);
          this.emit('won', this.player.x, this.player.y, 0);
        }
      }
    }
  }

  private hitTutorial(enemy: Enemy, strike: RewindPrediction): void {
    this.tutorialHits++;
    this.emit('hit', enemy.x, enemy.y, strike.damage);
    if (strike.backstab) this.emit('backstab', enemy.x, enemy.y, strike.damage);
    if (this.tutorialStep === 'rear' && strike.backstab) {
      enemy.hp = 0;
      this.enemies = [];
      this.tutorialStep = 'done';
      // Finish the visible straight flight before entering the frozen won phase.
    } else {
      // Explicit practice reset: repeated front/side attempts cannot finish the
      // rear lesson. Training uses the same real lookback history as combat.
      enemy.hp = enemy.maxHp = 60;
      if (!strike.backstab) this.emit('armored-hit', enemy.x, enemy.y, strike.damage);
      this.emit('tutorial-reset', enemy.x, enemy.y, 60);
    }
  }

  private resetRewind(): void {
    this.rewind.active = false;
    this.rewind.path = [];
    this.rewind.cursor = 0;
    this.rewind.combo = 0;
    this.rewindHits.clear();
    // Revival and a new region deliberately start a safe new history window.
    this.trail = [{ x: this.player.x, y: this.player.y, t: this.time }];
    this.nextHistoryTime = this.time + 1 / 30;
    this.historyEndpointTransient = false;
    this.lockedReturnAge = 0;
  }

  private addField(kind: 'electric' | 'echo', points: Point[]): void {
    if (this.fields.length >= LIMITS.fields) this.fields.shift();
    this.fields.push({
      id: this.nextEntityId++, kind, points, ttl: kind === 'electric' ? 1.6 : 0.8,
      delay: kind === 'echo' ? 0.45 : 0.2, tick: 0,
      damage: kind === 'electric' ? 3 + 2 * this.rank('electric') : this.rewindDamage * (0.3 + 0.15 * this.rank('echo')),
      width: this.rewindWidth, hitIds: [],
    });
  }

  private stepFields(dt: number): void {
    for (const field of [...this.fields]) {
      field.ttl -= dt;
      field.delay -= dt;
      field.tick -= dt;
      if (field.delay <= EPS && field.tick <= EPS && field.ttl > 0) {
        field.tick = 0.4;
        if (field.kind === 'electric') field.hitIds = [];
        for (const enemy of [...this.enemies]) {
          if (field.hitIds.includes(enemy.id)) continue;
          let hit = false;
          for (let i = 1; i < field.points.length; i++) {
            if (segmentDistance(enemy, field.points[i - 1], field.points[i]) <= field.width + enemy.r) { hit = true; break; }
          }
          if (hit) {
            field.hitIds.push(enemy.id);
            this.hitEnemy(enemy, field.damage, field.kind);
            if (this.phase !== 'playing') return;
          }
        }
        if (field.kind === 'echo') field.ttl = 0;
      }
    }
    this.fields = this.fields.filter((field) => field.ttl > EPS);
  }

  private spawnPosition(): Point {
    for (let attempt = 0; attempt < 12; attempt++) {
      const edge = Math.floor(this.random() * 4);
      const u = this.random();
      const point = edge === 0 ? { x: 16 + u * 328, y: 16 } :
        edge === 1 ? { x: 344, y: 16 + u * 468 } :
        edge === 2 ? { x: 16 + u * 328, y: 484 } : { x: 16, y: 16 + u * 468 };
      if (distance(point, this.player) >= 150) return point;
    }
    return { x: this.player.x < 180 ? 344 : 16, y: this.player.y < 250 ? 484 : 16 };
  }

  private spawnEnemy(kind: EnemyKind): void {
    if (this.enemies.length >= LIMITS.enemies) return;
    if (kind === 'armored' && this.enemies.filter((enemy) => enemy.kind === 'armored').length >= this.armoredCap) return;
    const position = this.spawnPosition();
    const hp = kind === 'armored' ? ARMORED_STATS.baseHp + ARMORED_STATS.hpPerStage * (this.stage - 1) :
      (kind === 'chaser' ? 22 : kind === 'charger' ? 29 : 30) + 7 * (this.stage - 1);
    this.enemies.push({
      id: this.nextEntityId++, kind, ...position, hp, maxHp: hp, r: kind === 'armored' ? ARMORED_STATS.radius : kind === 'charger' ? 11 : 10,
      windup: 0, aimX: this.player.x, aimY: this.player.y,
      facing: Math.atan2(this.player.y - position.y, this.player.x - position.x),
      cooldown: 1.5 + this.random(), dash: 0, vx: 0, vy: 0, spawnGrace: 0.8, attack: 0, bossRound: 0,
    });
  }

  private spawnBoss(): void {
    // Reserve room even if a controlled scenario has filled the global cap.
    if (this.enemies.length >= LIMITS.enemies) this.enemies.pop();
    const position = this.spawnPosition();
    const hp = this.mode === 'drill' ? [0, 150, 210, 280][this.stage] : [0, 320, 440, 580][this.stage];
    this.enemies.push({
      id: this.nextEntityId++, kind: 'boss', ...position, hp, maxHp: hp, r: 22,
      windup: 0, aimX: this.player.x, aimY: this.player.y,
      facing: Math.atan2(this.player.y - position.y, this.player.x - position.x),
      cooldown: 1.5, dash: 0, vx: 0, vy: 0, spawnGrace: 1.5, attack: 0, bossRound: this.stage,
    });
    this.bossSpawned = true;
    this.emit('boss', position.x, position.y, this.stage);
  }

  private stepEnemies(dt: number, rewindingThisStep: boolean): void {
    for (const enemy of this.enemies) {
      if (enemy.spawnGrace > 0) { enemy.spawnGrace = Math.max(0, enemy.spawnGrace - dt); continue; }
      const previous = { x: enemy.x, y: enemy.y };
      const boss = enemy.kind === 'boss';
      if (enemy.dash > 0) {
        enemy.dash = Math.max(0, enemy.dash - dt);
        enemy.x = clamp(enemy.x + enemy.vx * dt, enemy.r, ARENA.width - enemy.r);
        enemy.y = clamp(enemy.y + enemy.vy * dt, enemy.r, ARENA.height - enemy.r);
      } else if (enemy.windup > 0) {
        enemy.windup = Math.max(0, enemy.windup - dt);
        if (enemy.windup <= EPS) this.releaseAttack(enemy);
      } else {
        if (!rewindingThisStep) {
          const target = Math.atan2(this.player.y - enemy.y, this.player.x - enemy.x);
          const delta = Math.atan2(Math.sin(target - enemy.facing), Math.cos(target - enemy.facing));
          const turn = (enemy.kind === 'armored' ? ARMORED_STATS.turnRate : ENEMY_TURN_RATE) * dt;
          const facing = enemy.facing + clamp(delta, -turn, turn);
          enemy.facing = Math.atan2(Math.sin(facing), Math.cos(facing));
        }
        enemy.cooldown -= dt;
        if (enemy.kind !== 'chaser' && enemy.kind !== 'armored' && enemy.cooldown <= EPS) {
          enemy.windup = boss ? 1.05 : enemy.kind === 'charger' ? 0.85 : 1;
          // Lock the actual bounded facing, never snap to the player at attack
          // start. A player who circled behind gets a genuine rear opening.
          const range = Math.max(80, distance(enemy, this.player));
          enemy.aimX = enemy.x + Math.cos(enemy.facing) * range;
          enemy.aimY = enemy.y + Math.sin(enemy.facing) * range;
          this.emit('windup', enemy.x, enemy.y, enemy.id);
        } else if (enemy.kind === 'chaser' || enemy.kind === 'charger' || enemy.kind === 'armored' || (boss && enemy.bossRound !== 2)) {
          const length = distance(enemy, this.player);
          const speed = enemy.kind === 'armored' ? ARMORED_STATS.speed : boss ? 18 : enemy.kind === 'charger' ? 22 : 26 + 4 * this.stage;
          if (length > EPS) {
            enemy.x += (this.player.x - enemy.x) / length * speed * dt;
            enemy.y += (this.player.y - enemy.y) / length * speed * dt;
          }
        }
      }
      if (segmentDistance(this.player, previous, enemy) <= enemy.r + ARENA.playerRadius) {
        this.hurtPlayer(boss ? 22 : enemy.kind === 'charger' ? 18 : 12, boss ? '首领撞击' : '敌机撞击');
        if (this.phase !== 'playing') return;
      }
    }
  }

  private releaseAttack(enemy: Enemy): void {
    // Snap the epsilon-complete telegraph to zero so a positive rounding residue
    // cannot release the same attack again on the following frame.
    enemy.windup = 0;
    const angle = Math.atan2(enemy.aimY - enemy.y, enemy.aimX - enemy.x);
    const isDash = enemy.kind === 'charger' || (enemy.kind === 'boss' && enemy.bossRound !== 2 && enemy.attack % 2 === 0);
    if (isDash) {
      const speed = enemy.kind === 'boss' ? 210 : 230;
      enemy.vx = Math.cos(angle) * speed;
      enemy.vy = Math.sin(angle) * speed;
      enemy.dash = 0.65;
    } else {
      const count = enemy.kind === 'turret' ? 1 : enemy.bossRound === 1 ? 3 : enemy.bossRound === 2 ? 5 : 7;
      for (let i = 0; i < count; i++) {
        const shotAngle = angle + (i - (count - 1) / 2) * 0.24;
        const speed = enemy.kind === 'turret' ? 95 : 100 + enemy.bossRound * 5;
        this.addBullet(enemy.x, enemy.y, Math.cos(shotAngle) * speed, Math.sin(shotAngle) * speed, true, 12, 6);
      }
    }
    enemy.attack++;
    enemy.cooldown = enemy.kind === 'boss' ? 2.1 : enemy.kind === 'charger' ? 3.6 : 3;
    this.emit(isDash ? 'dash' : 'enemy-shot', enemy.x, enemy.y);
  }

  private stepShots(dt: number): void {
    this.shotTimer -= dt;
    if (this.shotTimer > EPS || this.rewind.active) return;
    let target: Enemy | undefined;
    let nearest = 250;
    for (const enemy of this.enemies) {
      const d = distance(enemy, this.player);
      if (d < nearest) { target = enemy; nearest = d; }
    }
    if (!target) { this.shotTimer = 0; return; }
    const angle = Math.atan2(target.y - this.player.y, target.x - this.player.x);
    this.addBullet(this.player.x, this.player.y, Math.cos(angle) * 260, Math.sin(angle) * 260, false, 5 + 2 * this.rank('gun'), 1.1);
    this.shotTimer = 0.9 - 0.12 * this.rank('rapid_fire');
    this.emit('shot', this.player.x, this.player.y);
  }

  private addBullet(x: number, y: number, vx: number, vy: number, enemy: boolean, damage: number, ttl: number): void {
    if (this.bullets.length >= LIMITS.bullets) return;
    this.bullets.push({ id: this.nextEntityId++, x, y, vx, vy, enemy, damage, ttl, r: enemy ? 5 : 3 });
  }

  private stepBullets(dt: number): void {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const bullet = this.bullets[i];
      const previous = { x: bullet.x, y: bullet.y };
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      bullet.ttl -= dt;
      if (bullet.enemy) {
        if (segmentDistance(this.player, previous, bullet) <= bullet.r + ARENA.playerRadius) {
          this.bullets.splice(i, 1);
          this.hurtPlayer(bullet.damage, '敌方弹幕');
          if (this.phase !== 'playing') return;
          continue;
        }
      } else {
        let target: Enemy | undefined;
        let closest = Infinity;
        for (const enemy of this.enemies) {
          if (segmentDistance(enemy, previous, bullet) <= enemy.r + bullet.r) {
            const d = distance(previous, enemy);
            if (d < closest) { target = enemy; closest = d; }
          }
        }
        if (target) {
          this.bullets.splice(i, 1);
          this.hitEnemy(target, bullet.damage, 'shot');
          if (this.phase !== 'playing') return;
          continue;
        }
      }
      if (bullet.ttl <= 0 || bullet.x < -20 || bullet.x > 380 || bullet.y < -20 || bullet.y > 520) this.bullets.splice(i, 1);
    }
  }

  private hurtPlayer(damage: number, reason: string): void {
    if (this.mode === 'tutorial' || this.phase !== 'playing' || this.rewind.active || this.player.invulnerable > EPS) return;
    this.player.hp = Math.max(0, this.player.hp - damage);
    this.player.invulnerable = 0.85;
    this.emit('hurt', this.player.x, this.player.y, damage);
    if (this.player.hp <= 0) {
      this.deathReason = reason;
      this.deathSerial++;
      this.deathToken = `${this.runId}:${this.identity}:revive:${this.deathSerial}`;
      this.rewind.active = false;
      this.phase = 'dead';
      this.emit('dead', this.player.x, this.player.y);
    }
  }

  private hitEnemy(enemy: Enemy, damage: number, source: string): void {
    if (this.phase !== 'playing' || enemy.hp <= 0) return;
    enemy.hp = Math.max(0, enemy.hp - damage);
    this.emit('hit', enemy.x, enemy.y, damage);
    if (enemy.hp > 0) return;
    const index = this.enemies.indexOf(enemy);
    if (index >= 0) this.enemies.splice(index, 1);
    this.kills++;
    this.score += enemy.kind === 'boss' ? 500 * this.stage : source === 'rewind' ? 20 : 10;
    this.emit('kill', enemy.x, enemy.y, enemy.kind === 'boss' ? 1 : 0);
    if (enemy.kind === 'boss') {
      this.enemies = [];
      this.bullets = [];
      this.fields = [];
      // Killing a boss must not truncate the marked flash. Keep the remaining
      // flight at its normal speed; region/win transitions happen only on arrival.
      if (this.rewind.active) this.pendingBossTransition = true;
      else this.finishBossTransition();
    } else {
      if (this.pickups.length < LIMITS.pickups) {
        this.pickups.push({ id: this.nextEntityId++, x: enemy.x, y: enemy.y, value: 1 });
      } else {
        // Preserve earned XP without creating unbounded entities.
        let nearest = this.pickups[0];
        for (const pickup of this.pickups) if (distance(pickup, enemy) < distance(nearest, enemy)) nearest = pickup;
        nearest.value++;
      }
    }
  }

  private finishBossTransition(): void {
    this.pendingBossTransition = false;
    this.bossSpawned = false;
    this.resetRewind();
    if (this.stage === 3) {
      this.phase = 'won';
      this.emit('won', this.player.x, this.player.y, this.score);
    } else {
      this.stage++;
      this.stageTime = 0;
      this.spawnTimer = 2;
      this.heal(20);
      this.player.invulnerable = Math.max(this.player.invulnerable, 2);
      this.emit('region', this.player.x, this.player.y, this.stage);
      this.offerUpgrades();
    }
  }

  private stepPickups(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pickup = this.pickups[i];
      const d = distance(pickup, this.player);
      if (d > this.magnetRadius) continue;
      const travel = Math.min(d, 240 * dt);
      if (d > EPS) {
        pickup.x += (this.player.x - pickup.x) / d * travel;
        pickup.y += (this.player.y - pickup.y) / d * travel;
      }
      if (d - travel <= 12) {
        this.pickups.splice(i, 1);
        this.xp += pickup.value;
        this.score += pickup.value * 2;
        this.emit('xp', pickup.x, pickup.y, pickup.value);
        this.checkLevel();
        if (this.phase !== 'playing') return;
      }
    }
  }

  private checkLevel(): void {
    if (this.xp < this.xpNext) return;
    this.xp -= this.xpNext;
    this.level++;
    this.xpNext = Math.min(60, this.xpNext + 4);
    this.offerUpgrades();
  }

  private offerUpgrades(): void {
    const available = UPGRADES.filter((upgrade) => upgrade.maxRank === 0 || this.rank(upgrade.id) < upgrade.maxRank);
    this.choices = [];
    for (let i = 0; i < 3; i++) {
      const index = Math.floor(this.random() * available.length);
      this.choices.push(available[index].id);
      available.splice(index, 1);
    }
    this.phase = 'upgrade';
  }
}
