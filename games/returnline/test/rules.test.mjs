import test from 'node:test';
import assert from 'node:assert/strict';
import { ARENA, ARMORED_STATS, BACKSTAB_MULTIPLIER, ENEMY_TURN_RATE, REWIND_LOOKBACK_SECONDS, LIMITS, ReturnlineGame, UPGRADES } from '../assets/Rules.ts';

const DT = 1 / 30;
const still = { x: 0, y: 0 };
// How far back the moving return target looks. Tests derive timings from it.
const LOOKBACK = REWIND_LOOKBACK_SECONDS;

function game(seed = 17, mode = 'drill', runId = 'test-run') {
  const result = new ReturnlineGame(mode, seed, runId);
  result.enemies = [];
  result.player.invulnerable = 0; // Controlled collision fixtures bypass only spawn protection.
  return result;
}

function enemy(id, x, y, patch = {}) {
  return {
    id, kind: 'chaser', x, y, hp: 100, maxHp: 100, r: 5,
    windup: 0, aimX: 180, aimY: 320, cooldown: 100, dash: 0,
    // Most existing rewind fixtures enter from screen-right: that is the front.
    vx: 0, vy: 0, spawnGrace: 1000, attack: 0, bossRound: 0, facing: 0,
    ...patch,
  };
}

function bullet(id, x, y, patch = {}) {
  return { id, x, y, enemy: true, r: 5, vx: 0, vy: 0, damage: 12, ttl: 6, ...patch };
}

function stepFor(g, seconds, input = still) {
  for (let i = 0; i < Math.ceil(seconds / DT); i++) g.step(DT, input);
}

function line(g, points) {
  g.time = Math.max(g.time, 3);
  g.player.x = points.at(-1).x;
  g.player.y = points.at(-1).y;
  g.trail = points.map((point, index) => ({ ...point, t: g.time - 2 + index * 2 / (points.length - 1) }));
}

function snapshot(g) {
  return JSON.stringify(g);
}

function combatSnapshot(g) {
  const result = JSON.parse(JSON.stringify(g));
  delete result.identity;
  return result;
}

function collect(g, value = g.xpNext) {
  g.pickups.push({ id: 9000, x: g.player.x, y: g.player.y, value });
  g.step(DT, still);
}

function killPlayer(g) {
  g.player.hp = 1;
  g.player.invulnerable = 0;
  g.bullets.push(bullet(9999, g.player.x, g.player.y));
  g.step(DT, still);
  assert.equal(g.phase, 'dead');
}

test('initial state, seeded safe spawns, arena and public upgrade contract', () => {
  const a = new ReturnlineGame('drill', 123, 'same');
  const b = new ReturnlineGame('drill', 123, 'same');
  assert.deepEqual(combatSnapshot(a), combatSnapshot(b));
  assert.equal(a.phase, 'playing');
  assert.deepEqual(a.player, { x: 180, y: 320, hp: 100, maxHp: 100, invulnerable: 3 });
  assert.equal(a.stage, 1);
  assert.equal(a.speed, 110);
  assert.equal(a.nextBossIn, 50);
  assert.equal(new ReturnlineGame().nextBossIn, 300);
  assert.equal(ARENA.width, 360);
  assert.equal(ARENA.height, 500);
  assert.ok(a.enemies.every((e) => Math.hypot(e.x - 180, e.y - 320) >= 150));
  assert.ok(UPGRADES.length >= 12);
  assert.equal(new Set(UPGRADES.map((u) => u.id)).size, UPGRADES.length);
  assert.ok(UPGRADES.every((u) => u.name && u.description));
  assert.ok(Object.isFrozen(UPGRADES));
  assert.ok(Object.isFrozen(UPGRADES[0]));
});

test('held movement is normalized, finite even at enormous input, and arena bounded', () => {
  const a = game();
  const b = game();
  const c = game();
  a.step(DT, { x: 1, y: 0 });
  b.step(DT, { x: 100, y: 100 });
  c.step(DT, { x: Number.MAX_VALUE, y: Number.MAX_VALUE });
  assert.ok(Math.abs(Math.hypot(a.player.x - 180, a.player.y - 320) - 110 * DT) < 1e-8);
  assert.ok(Math.abs(Math.hypot(b.player.x - 180, b.player.y - 320) - 110 * DT) < 1e-8);
  assert.deepEqual(b.player, c.player);
  stepFor(a, 2, { x: 100, y: 0 });
  assert.equal(a.player.x, 351);
  assert.equal(a.player.y, 320);
  const analog = game();
  analog.step(DT, { x: 0.5, y: 0 });
  assert.ok(Math.abs(analog.player.x - 180 - 55 * DT) < 1e-8);
});

test('large dt is capped and nonfinite/negative/zero dt or input is rejected without mutation', () => {
  const a = game();
  const b = game();
  a.step(10000, { x: 1, y: 0 });
  b.step(DT, { x: 1, y: 0 });
  assert.deepEqual(combatSnapshot(a), combatSnapshot(b));
  const before = snapshot(a);
  for (const dt of [0, -1, NaN, Infinity, -Infinity]) a.step(dt, still);
  for (const input of [{ x: NaN, y: 0 }, { x: 0, y: Infinity }, null, undefined]) a.step(DT, input);
  assert.equal(snapshot(a), before);
});

test('history retains the lookback window at30Hz with bounded samples independent of width upgrades', () => {
  const g = game();
  g.player.invulnerable = 100;
  for (let i = 0; i < 1200; i++) g.step(1 / 120, { x: i % 300 < 150 ? 1 : -1, y: 0 });
  assert.ok(g.trail.length <= LOOKBACK * 30 + 3);
  assert.ok(g.trail[0].t >= g.time - LOOKBACK - 1e-8);
  assert.ok(g.trail.at(-1).t <= g.time);
  g.upgrades.long_memory = 3;
  for (let i = 0; i < 1800; i++) g.step(1 / 120, { x: i % 300 < 150 ? 1 : -1, y: 0 });
  assert.ok(g.trail.length <= LIMITS.trail);
  assert.ok(g.trail[0].t >= g.time - LOOKBACK - 1e-8);
});

test('continuous rewind hits between samples, once per enemy and never off-line', () => {
  const g = game();
  const onLine = enemy(100, 185, 200, { r: 1 });
  const offLine = enemy(101, 185, 240, { r: 1 });
  g.enemies = [onLine, offLine];
  line(g, [{ x: 50, y: 200 }, { x: 210, y: 200 }]);
  assert.equal(g.triggerRewind(), true);
  assert.equal(g.triggerRewind(), false);
  assert.equal(onLine.hp, 100, 'no damage before the ship traverses the line');
  g.step(DT, still);
  assert.equal(onLine.hp, 100 - g.rewindDamage, 'swept segment, not only endpoints');
  stepFor(g, 0.3);
  assert.equal(onLine.hp, 64);
  assert.equal(offLine.hp, 100);
  assert.equal(g.player.x, 50);
  assert.equal(g.player.y, 200);
  assert.equal(g.rewind.active, false);
  assert.equal(g.rewindCount, 1);
  assert.equal(g.bestCombo, 1);
  assert.ok(g.rewind.cooldown > 4);
  assert.equal(g.triggerRewind(), false);
  assert.ok(g.player.invulnerable > 0);
  assert.ok(g.trail.length > 1, 'ordinary arrival retains real history');
});

test('straight flash hits the chord, never the historical bend or its self-crossings', () => {
  const g = game();
  const bend = enemy(100, 100, 200, { r: 1 });
  const chord = enemy(101, 180, 250, { r: 1 });
  g.enemies = [bend, chord];
  line(g, [{ x: 100, y: 300 }, { x: 100, y: 200 }, { x: 260, y: 200 }, { x: 100, y: 200 }, { x: 260, y: 200 }]);
  assert.deepEqual(g.getRewindPath(), [{ x: 260, y: 200 }, { x: 100, y: 300 }]);
  assert.equal(g.triggerRewind(), true);
  finishRewind(g);
  assert.equal(chord.hp, 64);
  assert.equal(bend.hp, 100);
  assert.equal(g.bestCombo, 1);
});

test('empty, stationary and tiny paths do not spend rewind; cooldown must elapse', () => {
  const g = game();
  const before = snapshot(g);
  assert.equal(g.triggerRewind(), false);
  assert.equal(snapshot(g), before);
  g.trail = [];
  assert.equal(g.triggerRewind(), false);
  stepFor(g, 1);
  assert.equal(g.triggerRewind(), false);
  line(g, [{ x: 180, y: 320 }, { x: 185, y: 320 }]);
  assert.equal(g.triggerRewind(), false);
  assert.equal(g.rewind.cooldown, 0);
  line(g, [{ x: 100, y: 200 }, { x: 200, y: 200 }]);
  assert.equal(g.triggerRewind(), true);
  stepFor(g, 0.2);
  assert.equal(g.triggerRewind(), false);
  stepFor(g, 5, { x: 0, y: 1 });
  assert.equal(g.rewind.cooldown, 0);
  assert.notDeepEqual(g.returnAnchor, { x: g.player.x, y: g.player.y }, 'cooldown never captures current position');
  assert.equal(g.triggerRewind(), true);
});

test('weak automatic shots target nearest enemy and cannot pierce unrelated enemies', () => {
  const g = game();
  const near = enemy(100, 220, 320);
  const far = enemy(101, 280, 320);
  g.enemies = [far, near];
  stepFor(g, 0.8);
  assert.equal(near.hp, 95);
  assert.equal(far.hp, 100);
  assert.ok(g.rewindDamage > 5 * 5);
  assert.ok(g.events.some((event) => event.kind === 'shot'));
});

test('XP magnet pulls from 60 pixels, pauses exactly at threshold and offers seeded unique valid choices', () => {
  const a = game(77);
  const b = game(77);
  for (const g of [a, b]) {
    g.pickups = [{ id: 100, x: g.player.x + 59, y: g.player.y, value: g.xpNext }];
    stepFor(g, 0.25);
    assert.equal(g.phase, 'upgrade');
    assert.equal(g.level, 2);
    assert.equal(g.xp, 0);
    assert.equal(g.choices.length, 3);
    assert.equal(new Set(g.choices).size, 3);
    assert.ok(g.choices.every((id) => UPGRADES.some((u) => u.id === id)));
  }
  assert.deepEqual(a.choices, b.choices);
  const before = snapshot(a);
  assert.equal(a.chooseUpgrade('not-an-upgrade'), false);
  a.step(DT, { x: 1, y: 0 });
  a.pause();
  a.resume();
  assert.equal(a.triggerRewind(), false);
  assert.equal(snapshot(a), before);
  const chosen = a.choices[0];
  assert.equal(a.chooseUpgrade(chosen), true);
  assert.equal(a.upgrades[chosen], 1);
  assert.equal(a.phase, 'playing');
  assert.equal(a.chooseUpgrade(chosen), false);
  assert.equal(a.upgrades[chosen], 1);
});

test('XP overflow offers each threshold and maxed upgrades always retain three legal supplies', () => {
  const g = game();
  for (const upgrade of UPGRADES) if (upgrade.maxRank) g.upgrades[upgrade.id] = upgrade.maxRank;
  collect(g, 6 + 10 + 14 + 2);
  for (let level = 2; level <= 4; level++) {
    assert.equal(g.phase, 'upgrade');
    assert.equal(g.level, level);
    assert.deepEqual([...g.choices].sort(), ['recharge', 'repair', 'supplies']);
    assert.equal(g.chooseUpgrade('repair'), true);
  }
  assert.equal(g.phase, 'playing');
  assert.equal(g.xp, 2);
  assert.equal(g.upgrades.repair, 3);
});

test('permanent upgrades, wide echo replacement and repeatable supplies apply their documented effects', () => {
  const g = game();
  const apply = (id) => {
    g.phase = 'upgrade';
    g.choices = [id];
    assert.equal(g.chooseUpgrade(id), true);
  };
  apply('quick_cycle');
  assert.equal(g.rewind.maxCooldown, 4.3);
  apply('long_memory');
  assert.equal(g.trailDuration, LOOKBACK);
  assert.equal(g.rewind.maxCooldown, 4.3);
  assert.equal(g.rewindWidth, 18);
  apply('wide_line');
  apply('overdrive');
  apply('thrusters');
  apply('magnet');
  assert.equal(g.rewindWidth, 23);
  assert.equal(g.rewindDamage, 48);
  assert.equal(g.speed, 122);
  assert.equal(g.magnetRadius, 78);
  g.player.hp = 20;
  apply('hull');
  assert.equal(g.player.maxHp, 120);
  assert.equal(g.player.hp, 40);
  apply('repair');
  assert.equal(g.player.hp, 70);
  g.rewind.cooldown = 4;
  apply('recharge');
  assert.equal(g.player.hp, 80);
  assert.equal(g.rewind.cooldown, 2);
  apply('supplies');
  assert.equal(g.player.hp, 92);
  assert.equal(g.score, 100);
});

test('echo is a delayed single repeated strike; electric fields expire and do not hit off-line', () => {
  const g = game();
  g.upgrades.echo = 1;
  g.upgrades.electric = 1;
  const hit = enemy(100, 180, 200, { hp: 1000, maxHp: 1000 });
  const miss = enemy(101, 180, 260, { hp: 1000, maxHp: 1000 });
  g.enemies = [hit, miss];
  line(g, [{ x: 100, y: 200 }, { x: 260, y: 200 }]);
  g.triggerRewind();
  stepFor(g, 0.2);
  assert.equal(g.fields.length, 2);
  assert.equal(hit.hp, 964);
  assert.equal(miss.hp, 1000);
  stepFor(g, 0.3);
  assert.equal(g.fields.some((field) => field.kind === 'echo'), true);
  stepFor(g, 0.25);
  assert.equal(g.fields.some((field) => field.kind === 'echo'), false);
  assert.ok(hit.hp < 964 - 36 * 0.44);
  assert.equal(miss.hp, 1000);
  stepFor(g, 1.4);
  assert.equal(g.fields.length, 0);
  assert.equal(g.bestCombo, 1, 'secondary fields do not fabricate rewind combo');
});

test('pause freezes every state field, including active rewind, bullets, events and timers', () => {
  const g = game();
  line(g, [{ x: 100, y: 200 }, { x: 260, y: 200 }]);
  g.triggerRewind();
  g.pause();
  const before = snapshot(g);
  stepFor(g, 10, { x: 1, y: 1 });
  g.pause();
  g.triggerRewind();
  g.chooseUpgrade('repair');
  g.revive('wrong');
  assert.equal(snapshot(g), before);
  g.resume();
  assert.equal(g.phase, 'playing');
  g.step(DT, still);
  assert.ok(g.player.x < 260);
  const active = snapshot(g);
  g.resume();
  assert.equal(snapshot(g), active);
});

test('contacts damage once per invulnerability window; rewind is safe and lethal damage stops the tick', () => {
  const g = game();
  g.enemies = [enemy(100, 180, 320, { spawnGrace: 0 }), enemy(101, 180, 320, { spawnGrace: 0 })];
  g.step(DT, still);
  assert.equal(g.player.hp, 88);
  stepFor(g, 0.5);
  assert.equal(g.player.hp, 88);
  stepFor(g, 0.4);
  assert.equal(g.player.hp, 76);
  line(g, [{ x: 150, y: 320 }, { x: 180, y: 320 }]);
  g.player.invulnerable = 0;
  g.triggerRewind();
  g.step(DT, still);
  assert.equal(g.player.hp, 76);
  const fatal = game();
  fatal.enemies = [enemy(100, 180, 320, { spawnGrace: 0 })];
  fatal.player.hp = 1;
  fatal.pickups.push({ id: 1, x: 180, y: 320, value: 100 });
  fatal.step(DT, still);
  assert.equal(fatal.phase, 'dead');
  assert.equal(fatal.xp, 0);
  assert.equal(fatal.level, 1);
  assert.ok(fatal.deathReason);
});

test('charger has a locked visible windup; player can dodge before its dash', () => {
  const g = game();
  g.player.x = 180;
  g.player.y = 250;
  const charger = enemy(100, 180, 90, { kind: 'charger', facing: Math.PI / 2, spawnGrace: 0, cooldown: 0 });
  g.enemies = [charger];
  g.step(DT, still);
  assert.ok(charger.windup >= 0.8);
  assert.equal(charger.aimX, 180);
  assert.equal(charger.aimY, 250);
  stepFor(g, 0.7, { x: 1, y: 0 });
  assert.equal(charger.y, 90);
  assert.equal(charger.aimX, 180, 'telegraph must not track the dodging player');
  stepFor(g, 0.7, { x: 1, y: 0 });
  assert.ok(charger.y > 90);
  assert.equal(g.player.hp, 100);
});

test('turret telegraphs a fixed aim for a second, projectile is dodgeable, collision is swept', () => {
  const g = game();
  g.player.x = 180;
  g.player.y = 300;
  const turret = enemy(100, 180, 100, { kind: 'turret', facing: Math.PI / 2, spawnGrace: 0, cooldown: 0 });
  g.enemies = [turret];
  g.step(DT, still);
  assert.equal(turret.windup, 1);
  assert.equal(g.bullets.filter((b) => b.enemy).length, 0);
  stepFor(g, 0.8, { x: 1, y: 0 });
  assert.ok(turret.windup > 0);
  assert.equal(turret.aimX, 180);
  assert.equal(turret.aimY, 300);
  assert.equal(g.bullets.filter((b) => b.enemy).length, 0);
  stepFor(g, 0.3, { x: 1, y: 0 });
  assert.equal(g.bullets.filter((b) => b.enemy).length, 1);
  stepFor(g, 2);
  assert.equal(g.player.hp, 100);
  const collision = game();
  collision.bullets = [bullet(100, 100, 320, { vx: 6000 })];
  collision.step(DT, still);
  assert.equal(collision.player.hp, 88);
  assert.equal(collision.bullets.length, 0);
});

test('boss rounds have distinct telegraphed attack patterns and finite speed', () => {
  const counts = [];
  for (let round = 1; round <= 3; round++) {
    const g = game();
    const boss = enemy(100, 180, 80, {
      kind: 'boss', bossRound: round, r: 22, spawnGrace: 0, cooldown: 0,
      hp: 10000, maxHp: 10000,
    });
    g.enemies = [boss];
    g.step(DT, still);
    assert.equal(boss.windup, 1.05);
    stepFor(g, 1.1, { x: 1, y: 0 });
    counts.push(g.bullets.filter((b) => b.enemy).length);
    if (round !== 2) assert.ok(boss.dash > 0);
    else assert.equal(boss.dash, 0);
    assert.equal(g.player.hp, 100);
  }
  assert.deepEqual(counts, [0, 5, 0]);
  for (const [round, count] of [[1, 3], [3, 7]]) {
    const g = game();
    g.enemies = [enemy(100, 180, 80, { kind: 'boss', bossRound: round, attack: 1, spawnGrace: 0, cooldown: 0 })];
    stepFor(g, 1.15);
    assert.equal(g.bullets.filter((b) => b.enemy).length, count);
  }
});

test('boss deadlines are active-time based in both modes and waiting cannot skip a living boss', () => {
  for (const [mode, deadline] of [['drill', 50], ['expedition', 300]]) {
    const g = game(17, mode);
    g.time = deadline - DT;
    g.step(DT, still);
    const boss = g.enemies.find((e) => e.kind === 'boss');
    assert.ok(boss);
    assert.equal(g.stage, 1);
    assert.equal(g.bossSpawned, true);
    boss.hp = boss.maxHp = 100000;
    boss.spawnGrace = 10000;
    g.player.invulnerable = 10000;
    g.time = deadline * 3 + 100;
    stepFor(g, 4);
    assert.equal(g.stage, 1);
    assert.equal(g.phase, 'playing');
    assert.equal(g.enemies.filter((e) => e.kind === 'boss').length, 1);
    assert.equal(g.bossSpawned, true);
  }
});

test('all three boss rounds end-to-end via real gun/rewind damage, deterministic final win', () => {
  const play = (seed) => {
    const g = new ReturnlineGame('drill', seed, 'full-run');
    const bosses = new Set();
    const bossDeaths = [];
    let previousStage = 1;
    for (let frame = 0; frame < 9000 && g.phase !== 'won'; frame++) {
      if (g.phase === 'upgrade') {
        assert.equal(g.chooseUpgrade(g.choices.find((id) => ['overdrive', 'gun', 'echo', 'electric'].includes(id)) || g.choices[0]), true);
      }
      assert.equal(g.phase, 'playing');
      // Isolate progression from AI survival: remove ordinary mobs and freeze the
      // real boss at a firing-range target. Never alter its HP, call private damage,
      // advance the clock manually, or force a result. Only real attacks can win.
      g.enemies = g.enemies.filter((e) => e.kind === 'boss');
      const boss = g.enemies[0];
      if (boss) {
        bosses.add(boss.bossRound);
        boss.x = 180;
        boss.y = 250;
        boss.spawnGrace = 1000;
      }
      const input = { x: Math.floor(g.time / 1.3) % 2 === 0 ? -1 : 1, y: g.player.y > 250 ? -1 : g.player.y < 247 ? 1 : 0 };
      if (boss && g.rewind.cooldown <= 0) g.triggerRewind();
      g.step(DT, input);
      if (g.stage !== previousStage) { bossDeaths.push(g.time); previousStage = g.stage; }
    }
    assert.deepEqual([...bosses], [1, 2, 3]);
    assert.equal(g.phase, 'won');
    assert.equal(g.stage, 3);
    assert.equal(g.kills, 3);
    assert.ok(g.rewindCount >= 3);
    assert.ok(g.time >= 150 && g.time < 210, `active seconds: ${g.time}`);
    assert.ok(bossDeaths[0] >= 50 && bossDeaths[1] >= 100);
    assert.ok(g.score >= 3000);
    assert.ok(g.events.some((event) => event.kind === 'won'));
    const won = snapshot(g);
    stepFor(g, 5, { x: 1, y: 1 });
    g.pause(); g.resume(); g.triggerRewind(); g.chooseUpgrade('repair'); g.revive('invalid');
    assert.equal(snapshot(g), won);
    return combatSnapshot(g);
  };
  assert.deepEqual(play(2026), play(2026));
});

test('death freezes every field and revival rejects cancellation, wrong IDs and stale cross-run callbacks', () => {
  const a = game(7, 'drill', 'reused-run-id');
  assert.equal(a.reviveOpportunityId, '');
  assert.equal(a.revive(''), false);
  killPlayer(a);
  const token = a.reviveOpportunityId;
  assert.ok(token);
  const before = snapshot(a);
  stepFor(a, 20, { x: 1, y: 1 });
  a.pause(); a.resume(); a.triggerRewind(); a.chooseUpgrade('repair');
  assert.equal(a.revive(''), false);
  assert.equal(a.revive('cancelled'), false);
  assert.equal(snapshot(a), before, 'no rewards or time advancement while cancelled/awaiting adapter');
  const b = game(7, 'drill', 'reused-run-id');
  killPlayer(b);
  assert.notEqual(b.reviveOpportunityId, token);
  const secondBefore = snapshot(b);
  assert.equal(b.revive(token), false);
  assert.equal(snapshot(b), secondBefore);
  assert.equal(a.revive(token), true);
  assert.equal(a.revive(token), false);
  killPlayer(a);
  assert.equal(a.reviveOpportunityId, '');
  assert.equal(a.revive(token), false);
});

test('one completed revive restores 60%, clears nearby threats without rewards, preserves boss and upgrades', () => {
  const g = game();
  g.player.maxHp = 140;
  g.upgrades.overdrive = 2;
  const boss = enemy(100, 180, 320, { kind: 'boss', hp: 77, maxHp: 150 });
  const near = enemy(101, 190, 320);
  const far = enemy(102, 20, 20);
  g.enemies = [boss, near, far];
  killPlayer(g);
  g.bullets = [bullet(111, 200, 320), bullet(112, 20, 20)];
  const [score, kills, xp] = [g.score, g.kills, g.xp];
  const token = g.reviveOpportunityId;
  assert.equal(g.revive(token), true);
  assert.equal(g.phase, 'playing');
  assert.equal(g.player.hp, 84);
  assert.equal(g.player.invulnerable, 3);
  assert.equal(g.reviveUsed, true);
  assert.equal(g.deathReason, '');
  assert.equal(g.reviveOpportunityId, '');
  assert.deepEqual([g.score, g.kills, g.xp], [score, kills, xp]);
  assert.deepEqual(g.enemies.map((e) => e.id), [100, 102]);
  assert.equal(boss.hp, 77);
  assert.equal(g.upgrades.overdrive, 2);
  assert.deepEqual(g.bullets.map((b) => b.id), [112]);
  assert.equal(g.trail.length, 1);
  assert.equal(g.trail[0].x, g.player.x);
  assert.equal(g.rewind.active, false);
});

test('seeded inputs produce identical active combat, choices and RNG without global randomness', () => {
  const play = () => {
    const g = new ReturnlineGame('drill', 981, 'deterministic');
    g.player.invulnerable = 1000;
    for (let frame = 0; frame < 6000; frame++) {
      if (g.phase === 'upgrade') g.chooseUpgrade(g.choices[0]);
      if (frame % 170 === 0) g.triggerRewind();
      const angle = frame / 50;
      g.step(DT, { x: Math.cos(angle), y: Math.sin(angle) });
    }
    return combatSnapshot(g);
  };
  const original = Math.random;
  Math.random = () => { throw new Error('unseeded randomness'); };
  try { assert.deepEqual(play(), play()); } finally { Math.random = original; }
});

test('enemy, bullet, pickup, trail, field and recent-event arrays remain capped under sustained pressure', () => {
  const g = game();
  g.player.invulnerable = 10000;
  g.upgrades.electric = 3;
  g.upgrades.echo = 2;
  g.upgrades.long_memory = 3;
  g.enemies = Array.from({ length: LIMITS.enemies }, (_, i) => enemy(1000 + i, 25 + i % 8 * 42, 25, {
    kind: 'turret', spawnGrace: 0, cooldown: 0, hp: 100000, maxHp: 100000,
  }));
  g.pickups = Array.from({ length: LIMITS.pickups }, (_, i) => ({ id: 2000 + i, x: 9, y: 9, value: 1 }));
  for (let frame = 0; frame < 5000; frame++) {
    if (g.phase === 'upgrade') g.chooseUpgrade(g.choices[0]);
    if (frame % 180 === 0) g.triggerRewind();
    g.step(DT, { x: Math.cos(frame / 40), y: Math.sin(frame / 40) });
    for (const key of ['enemies', 'bullets', 'pickups', 'trail', 'fields', 'events']) {
      assert.ok(g[key].length <= LIMITS[key], `${key} overflow at ${frame}`);
    }
    assert.ok(g.fields.every((field) => field.points.length <= LIMITS.trail));
    assert.ok(g.rewind.path.length <= LIMITS.trail);
  }
  assert.ok(g.events.length > 0);
  assert.ok(g.events.every((event, index) => index === 0 || event.id > g.events[index - 1].id));
});

test('pickup overflow merges earned XP rather than discarding or increasing entity count', () => {
  const g = game();
  g.pickups = Array.from({ length: LIMITS.pickups }, (_, i) => ({ id: i, x: 20, y: 20, value: 1 }));
  g.enemies = [enemy(1000, 180, 200, { hp: 1 })];
  line(g, [{ x: 100, y: 200 }, { x: 260, y: 200 }]);
  g.triggerRewind();
  stepFor(g, 0.2);
  assert.equal(g.kills, 1);
  assert.equal(g.pickups.length, LIMITS.pickups);
  assert.equal(g.pickups.reduce((sum, pickup) => sum + pickup.value, 0), LIMITS.pickups + 1);
});

function finishRewind(g) {
  for (let i = 0; i < 40 && g.rewind.active; i++) g.step(DT, still);
  assert.equal(g.rewind.active, false);
}

function radialStrike(angle, facing = 0) {
  const g = game();
  const target = enemy(100, 180, 250, { facing, hp: 1000, maxHp: 1000 });
  g.enemies = [target];
  const point = (r) => ({ x: 180 + Math.cos(angle) * r, y: 250 + Math.sin(angle) * r });
  line(g, [point(5), point(50)]);
  return { g, target };
}

test('rewind rear 120-degree cone doubles damage; front, side, and outside boundary stay normal', () => {
  assert.equal(BACKSTAB_MULTIPLIER, 2);
  for (const [angle, backstab] of [
    [Math.PI, true], [0, false], [Math.PI / 2, false], [-Math.PI / 2, false],
    [2 * Math.PI / 3, true], [-2 * Math.PI / 3, true],
    [2 * Math.PI / 3 - 1e-5, false], [-2 * Math.PI / 3 + 1e-5, false],
    [2 * Math.PI / 3 + 1e-5, true],
  ]) {
    const { g, target } = radialStrike(angle);
    const damage = g.rewindDamage * (backstab ? 2 : 1);
    assert.deepEqual(g.previewRewind(), [{ enemyId: target.id, backstab, damage }]);
    assert.equal(g.triggerRewind(), true);
    finishRewind(g);
    assert.equal(target.hp, 1000 - damage, `entry angle ${angle}`);
    assert.equal(g.backstabCount, backstab ? 1 : 0);
    const events = g.events.filter((event) => event.kind === 'backstab');
    assert.equal(events.length, backstab ? 1 : 0);
    if (backstab) assert.deepEqual({ ...events[0], id: 0 }, { id: 0, kind: 'backstab', x: 180, y: 250, value: damage });
    assert.equal(g.events.filter((event) => event.kind === 'hit')[0].value, damage);
  }
  const rotated = radialStrike(0, Math.PI);
  assert.equal(rotated.g.previewRewind()[0].backstab, true, 'cone follows enemy facing, not world axes');
});

test('first contact decides rear damage even when one segment crosses both front and back', () => {
  for (const rearFirst of [true, false]) {
    const g = game();
    const target = enemy(100, 180, 250, { r: 0, hp: 1000, maxHp: 1000 });
    g.enemies = [target];
    // Entire 28-pixel strike diameter is crossed in one 30-pixel simulation step.
    line(g, rearFirst ? [{ x: 195, y: 250 }, { x: 165, y: 250 }] : [{ x: 165, y: 250 }, { x: 195, y: 250 }]);
    const expected = g.rewindDamage * (rearFirst ? 2 : 1);
    assert.deepEqual(g.previewRewind(), [{ enemyId: 100, backstab: rearFirst, damage: expected }]);
    g.triggerRewind();
    g.step(DT, still);
    assert.equal(target.hp, 1000 - expected);
    assert.equal(g.rewind.active, false);
  }
});

test('first-contact overlap uses actual start point, centre has no rear and tangency is deterministic', () => {
  for (const [start, end, backstab] of [
    [{ x: 170, y: 250 }, { x: 200, y: 250 }, true],
    [{ x: 190, y: 250 }, { x: 160, y: 250 }, false],
    [{ x: 180, y: 250 }, { x: 150, y: 250 }, false],
    [{ x: 150, y: 269 }, { x: 210, y: 269 }, false],
  ]) {
    const g = game();
    const target = enemy(100, 180, 250, { hp: 1000, maxHp: 1000 });
    g.enemies = [target];
    line(g, [end, start]);
    const prediction = g.previewRewind();
    assert.equal(prediction.length, 1);
    assert.equal(prediction[0].backstab, backstab);
    g.triggerRewind();
    finishRewind(g);
    assert.equal(target.hp, 1000 - prediction[0].damage);
  }
});

test('self-crossing history cannot add hits to straight rear-first or front-first flashes', () => {
  for (const rearFirst of [true, false]) {
    const g = game();
    const target = enemy(100, 180, 250, { hp: 1000, maxHp: 1000 });
    g.enemies = [target];
    const left = { x: 130, y: 250 };
    const right = { x: 230, y: 250 };
    line(g, rearFirst ? [right, left, right, left] : [left, right, left, right]);
    assert.equal(g.previewRewind().length, 1);
    assert.equal(g.previewRewind()[0].backstab, rearFirst);
    g.triggerRewind();
    finishRewind(g);
    assert.equal(target.hp, 1000 - g.rewindDamage * (rearFirst ? 2 : 1));
    assert.equal(g.bestCombo, 1);
    assert.equal(g.backstabCount, rearFirst ? 1 : 0);
    assert.equal(g.events.filter((event) => event.kind === 'hit').length, 1);
  }
});

test('preview is pure in playing/paused/upgrade states, ignores cooldown, and matches stationary strikes', () => {
  const g = game();
  g.enemies = [
    enemy(100, 130, 250, { facing: Math.PI }),
    enemy(101, 180, 250, { facing: 0 }),
    enemy(102, 220, 250, { facing: Math.PI / 2 }),
    enemy(103, 180, 310),
  ];
  line(g, [{ x: 80, y: 250 }, { x: 260, y: 250 }]);
  const original = snapshot(g);
  const prediction = g.previewRewind();
  assert.equal(snapshot(g), original);
  assert.equal(prediction.length, 3);
  for (const phase of ['playing', 'paused', 'upgrade']) {
    g.phase = phase;
    g.rewind.cooldown = 2;
    const before = snapshot(g);
    for (let i = 0; i < 20; i++) assert.deepEqual(g.previewRewind(), prediction);
    assert.equal(snapshot(g), before, 'preview must not mutate paths, RNG, counters or effects');
  }
  g.phase = 'playing';
  g.rewind.cooldown = 0;
  const targets = [...g.enemies];
  assert.equal(g.triggerRewind(), true);
  assert.deepEqual(g.previewRewind(), [], 'an active rewind is not a new available path');
  finishRewind(g);
  for (const hit of prediction) assert.equal(targets.find((e) => e.id === hit.enemyId).hp, 100 - hit.damage);
  assert.equal(targets[3].hp, 100);
  assert.equal(g.backstabCount, prediction.filter((hit) => hit.backstab).length);
});

test('preview rejects absent, stationary or short history without mutating samples', () => {
  const g = game();
  g.enemies = [enemy(100, 180, 320)];
  for (const trail of [[], [{ x: 180, y: 320, t: 0 }], [{ x: 180, y: 320, t: -100 }],
    [{ x: 175, y: 320, t: -1 }, { x: 180, y: 320, t: 0 }]]) {
    g.trail = trail;
    const before = snapshot(g);
    assert.deepEqual(g.previewRewind(), []);
    assert.equal(snapshot(g), before);
    assert.equal(g.triggerRewind(), false);
    assert.equal(snapshot(g), before);
  }
  line(g, [{ x: 100, y: 320 }, { x: 200, y: 320 }]);
  const before = snapshot(g);
  const prediction = g.previewRewind();
  assert.equal(snapshot(g), before);
  g.triggerRewind();
  finishRewind(g);
  assert.equal(g.enemies[0].hp, 100 - prediction[0].damage);
});

test('rear bonus scales upgraded rewind damage but never gun, echo or electric damage', () => {
  const { g, target } = radialStrike(Math.PI);
  g.upgrades.overdrive = 3;
  assert.equal(g.previewRewind()[0].damage, (36 + 12 * 3) * 2);
  g.triggerRewind();
  finishRewind(g);
  assert.equal(target.hp, 1000 - 144);

  const gun = game();
  gun.enemies = [enemy(100, 220, 320, { facing: 0 })];
  gun.upgrades.gun = 2;
  stepFor(gun, 0.8);
  assert.equal(gun.enemies[0].hp, 91, 'gun hitting from behind is not doubled');
  assert.equal(gun.backstabCount, 0);
  assert.equal(gun.events.some((event) => event.kind === 'backstab'), false);

  const secondary = (facing) => {
    const result = game();
    result.upgrades.echo = 1;
    result.upgrades.electric = 1;
    const target = enemy(100, 180, 250, { facing, hp: 1000, maxHp: 1000 });
    result.enemies = [target];
    line(result, [{ x: 100, y: 250 }, { x: 260, y: 250 }]);
    result.triggerRewind();
    finishRewind(result);
    const afterStrike = target.hp;
    const count = result.backstabCount;
    stepFor(result, 1.8);
    assert.equal(result.backstabCount, count);
    assert.equal(result.events.filter((event) => event.kind === 'backstab').length, count);
    assert.ok(result.events.some((event) => event.kind === 'hit' && Math.abs(event.value - 16.2) < 1e-8));
    assert.ok(result.events.some((event) => event.kind === 'hit' && event.value === 5));
    return afterStrike - target.hp;
  };
  assert.equal(secondary(0), secondary(Math.PI), 'all delayed and gun damage is identical regardless of rear facing');
});

test('enemy spawns face player and idle/pursuit facing turns by at most 0.9 radians per second', () => {
  const initial = new ReturnlineGame('drill', 123);
  for (const target of initial.enemies) assert.equal(target.facing, Math.atan2(320 - target.y, 180 - target.x));
  initial.time = 50;
  initial.step(DT, still);
  const boss = initial.enemies.find((e) => e.kind === 'boss');
  assert.equal(boss.facing, Math.atan2(initial.player.y - boss.y, initial.player.x - boss.x));

  for (const kind of ['chaser', 'charger', 'turret', 'boss']) {
    const g = game();
    const target = enemy(100, 100, 100, { kind, bossRound: 2, facing: 0, spawnGrace: 0, cooldown: 10 });
    g.enemies = [target];
    g.player.x = 100;
    g.player.y = 320;
    g.step(DT, still);
    assert.ok(Math.abs(target.facing - ENEMY_TURN_RATE * DT) < 1e-8, kind);
    g.player.x = 10;
    const before = target.facing;
    g.step(DT, still);
    assert.ok(Math.abs(target.facing - before) <= ENEMY_TURN_RATE * DT + 1e-8, kind);
  }
  const g = game();
  const wrap = enemy(100, 180, 250, { kind: 'turret', facing: Math.PI - 0.01, spawnGrace: 0 });
  g.enemies = [wrap];
  g.player.x = 20;
  g.player.y = 249;
  g.step(DT, still);
  assert.ok(Math.abs(Math.atan2(Math.sin(wrap.facing - Math.PI), Math.cos(wrap.facing - Math.PI))) < 0.02, 'shortest turn across ±pi');
});

test('facing locks to attack telegraph during windup and dash without tracking player', () => {
  const g = game();
  const target = enemy(100, 180, 80, { kind: 'charger', facing: 0, spawnGrace: 0, cooldown: 0 });
  g.enemies = [target];
  g.step(DT, still);
  assert.ok(Math.abs(target.facing - ENEMY_TURN_RATE * DT) < 1e-8);
  const facing = target.facing;
  const aim = [target.aimX, target.aimY];
  stepFor(g, 0.7, { x: 1, y: 0 });
  assert.equal(target.facing, facing);
  assert.deepEqual([target.aimX, target.aimY], aim);
  stepFor(g, 0.2, { x: 1, y: 0 });
  assert.ok(target.dash > 0);
  assert.equal(target.facing, facing);
  stepFor(g, 0.3, { x: -1, y: 0 });
  assert.equal(target.facing, facing);
  assert.ok(Math.abs(Math.atan2(target.vy, target.vx) - facing) < 1e-8);
});

test('facing cannot follow a rewinding player, including attack start and playback final frame', () => {
  for (const kind of ['chaser', 'charger', 'turret', 'boss']) {
    const g = game();
    const target = enemy(100, 180, 80, { kind, bossRound: 1, facing: 0.37, spawnGrace: 0, cooldown: 0 });
    g.enemies = [target];
    line(g, [{ x: 100, y: 320 }, { x: 260, y: 320 }]);
    g.triggerRewind();
    while (g.rewind.active) {
      g.step(DT, still);
      assert.equal(target.facing, 0.37, kind);
    }
    if (kind !== 'chaser') {
      assert.ok(target.windup > 0);
      assert.ok(Math.abs(Math.atan2(target.aimY - target.y, target.aimX - target.x) - target.facing) < 1e-8);
    } else {
      g.step(DT, still);
      assert.notEqual(target.facing, 0.37, 'ordinary bounded turn resumes after playback');
    }
  }
});

test('backstab counters accumulate once per rewind, survive pause/revive and reset only in new runs', () => {
  const { g, target } = radialStrike(Math.PI);
  const runStrike = () => {
    line(g, [{ x: 210, y: 250 }, { x: 130, y: 250 }]);
    g.rewind.cooldown = 0;
    g.triggerRewind();
    finishRewind(g);
  };
  runStrike();
  assert.equal(g.backstabCount, 1);
  g.pause();
  const before = snapshot(g);
  stepFor(g, 5, { x: 1, y: 0 });
  g.previewRewind();
  assert.equal(snapshot(g), before);
  g.resume();
  runStrike();
  assert.equal(g.backstabCount, 2);
  assert.equal(target.hp, 1000 - 144);
  killPlayer(g);
  assert.equal(g.revive(g.reviveOpportunityId), true);
  assert.equal(g.backstabCount, 2);
  assert.equal(new ReturnlineGame('drill', 17).backstabCount, 0);
  assert.ok(UPGRADES.every((upgrade) => !`${upgrade.name}${upgrade.description}`.includes('回线')));
  assert.ok(UPGRADES.some((upgrade) => upgrade.description.includes('闪回')));
});

function spawnedArmored(stage = 1, upgrades = {}) {
  const g = game();
  g.stage = stage;
  Object.assign(g.upgrades, upgrades);
  g.time = 12 - DT;
  g.step(DT, still);
  const target = g.enemies.find((enemy) => enemy.kind === 'armored');
  assert.ok(target);
  g.enemies = [target];
  target.x = 180;
  target.y = 250;
  target.facing = 0;
  target.spawnGrace = 1000;
  return { g, target };
}

test('armored HP is fixed at 60/65/70: front survives, rear kills, upgrades do not inflate health', () => {
  for (let stage = 1; stage <= 3; stage++) {
    const { g, target } = spawnedArmored(stage);
    assert.equal(target.hp, 60 + (stage - 1) * 5);
    assert.equal(target.maxHp, target.hp);
    assert.equal(target.r, 15);
    const upgraded = spawnedArmored(stage, { overdrive: 4, gun: 3, echo: 2 });
    assert.equal(upgraded.target.maxHp, target.maxHp);
    line(g, [{ x: 100, y: 250 }, { x: 260, y: 250 }]);
    g.triggerRewind();
    finishRewind(g);
    assert.equal(target.hp, target.maxHp - 36);
    assert.equal(g.kills, 0);
    assert.equal(g.armorBreakKills, 0);
    assert.equal(g.events.filter((event) => event.kind === 'armored-hit').length, 1);
    assert.equal(g.events.find((event) => event.kind === 'armored-hit').value, 36);
    const rear = spawnedArmored(stage);
    line(rear.g, [{ x: 260, y: 250 }, { x: 100, y: 250 }]);
    rear.g.triggerRewind();
    finishRewind(rear.g);
    assert.equal(rear.target.hp, 0);
    assert.equal(rear.g.kills, 1);
    assert.equal(rear.g.armorBreakKills, 1);
    assert.equal(rear.g.backstabCount, 1);
    assert.equal(rear.g.events.some((event) => event.kind === 'armored-hit'), false);
    stepFor(rear.g, 0.2);
    assert.equal(rear.g.armorBreakKills, 1);
  }
});

test('armored is slow, turns at 0.55 radians per second, never dashes or fires and is killable by gun', () => {
  const { g, target } = spawnedArmored();
  target.spawnGrace = 0;
  target.cooldown = 0;
  target.x = 180;
  target.y = 100;
  const y = target.y;
  g.step(DT, still);
  assert.ok(Math.abs(target.facing - ARMORED_STATS.turnRate * DT) < 1e-8);
  assert.ok(Math.abs(target.y - y - ARMORED_STATS.speed * DT) < 1e-8);
  for (let i = 0; i < 900 && target.hp > 0; i++) {
    g.enemies = [target];
    g.step(DT, still);
    assert.equal(target.windup, 0);
    assert.equal(target.dash, 0);
    assert.equal(g.bullets.some((bullet) => bullet.enemy), false);
    if (g.phase === 'upgrade') g.chooseUpgrade(g.choices[0]);
  }
  assert.equal(target.hp, 0);
  assert.equal(g.kills, 1);
  assert.equal(g.armorBreakKills, 0);
  assert.equal(g.backstabCount, 0);
});

test('armored kill count only increments for lethal rear rewind, not upgraded frontal kills or other enemies', () => {
  const { g, target } = spawnedArmored(1, { overdrive: 4 });
  line(g, [{ x: 100, y: 250 }, { x: 260, y: 250 }]);
  g.triggerRewind();
  finishRewind(g);
  assert.equal(target.hp, 0);
  assert.equal(g.armorBreakKills, 0);
  assert.equal(g.events.some((event) => event.kind === 'armored-hit'), false);
  const normal = radialStrike(Math.PI);
  normal.target.hp = 1;
  normal.g.triggerRewind();
  finishRewind(normal.g);
  assert.equal(normal.g.kills, 1);
  assert.equal(normal.g.backstabCount, 1);
  assert.equal(normal.g.armorBreakKills, 0);
});

test('first armored spawns at twelve active seconds; both modes have identical approachable opening', () => {
  const opening = (mode) => {
    const g = new ReturnlineGame(mode, 101, 'opening');
    assert.equal(g.enemies.length, 2);
    assert.equal(g.spawnInterval, 4);
    assert.equal(g.player.invulnerable, 3);
    const initialIds = new Set(g.enemies.map((enemy) => enemy.id));
    for (let i = 0; i < 359; i++) {
      g.enemies = g.enemies.filter((enemy) => enemy.kind === 'armored');
      g.step(DT, still);
      assert.equal(g.enemies.some((enemy) => enemy.kind === 'armored'), false);
    }
    g.step(DT, still);
    assert.ok(Math.abs(g.time - 12) < 1e-8);
    const armored = g.enemies.find((enemy) => enemy.kind === 'armored');
    assert.ok(armored);
    assert.equal(initialIds.has(armored.id), false);
    assert.ok(Math.hypot(armored.x - g.player.x, armored.y - g.player.y) >= 150);
    return { x: armored.x, y: armored.y, hp: armored.hp, time: g.time };
  };
  assert.deepEqual(opening('drill'), opening('expedition'));
  const g = game();
  for (let stage = 1; stage <= 3; stage++) {
    g.stage = stage;
    g.time = 50 * stage;
    g.stageTime = 0;
    assert.equal(g.spawnInterval, 3.6 - 0.25 * (stage - 1));
    g.stageTime = 50;
    assert.ok(Math.abs(g.spawnInterval - (2.4 - 0.25 * (stage - 1))) < 1e-8);
    g.stageTime = 5000;
    assert.ok(Math.abs(g.spawnInterval - (2.4 - 0.25 * (stage - 1))) < 1e-8, 'rate stops ramping at the stage limit');
  }
});

test('armored spawn caps are two/two/three and seeded spawning remains globally bounded', () => {
  for (let stage = 1; stage <= 3; stage++) {
    const g = game(1234, 'expedition');
    g.stage = stage;
    g.player.invulnerable = 1000;
    for (let i = 0; i < 8400; i++) {
      g.enemies = g.enemies.filter((enemy) => enemy.kind === 'armored');
      for (const enemy of g.enemies) enemy.spawnGrace = 1000;
      // Keep player outside gun range without altering enemy health.
      for (const enemy of g.enemies) { enemy.x = 16; enemy.y = 16; }
      g.player.x = 340;
      g.player.y = 480;
      g.step(DT, still);
      assert.ok(g.enemies.filter((enemy) => enemy.kind === 'armored').length <= (stage === 3 ? 3 : 2));
      assert.ok(g.enemies.length <= LIMITS.enemies);
    }
    assert.equal(g.enemies.filter((enemy) => enemy.kind === 'armored').length, stage === 3 ? 3 : 2);
  }
});

function moveTo(g, x, y) {
  for (let i = 0; i < 200; i++) {
    const dx = x - g.player.x;
    const dy = y - g.player.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.01) return;
    const amount = Math.min(1, d / (g.speed * DT));
    g.step(DT, { x: dx / d * amount, y: dy / d * amount });
  }
  assert.fail(`did not reach ${x},${y}`);
}

function tutorialRear(g) {
  moveTo(g, 260, 320);
  moveTo(g, 260, 140);
  moveTo(g, 180, 140);
  assert.ok(g.time < LOOKBACK, 'real path fits in the startup history window');
  assert.equal(g.tutorialStep, 'rear');
  const destination = g.getRewindPath()[1];
  assert.deepEqual(destination, { x: 180, y: 320 });
  assert.equal(g.previewRewind()[0].backstab, true);
  assert.equal(g.triggerRewind(), true);
  finishRewind(g);
  assert.deepEqual({ x: g.player.x, y: g.player.y }, destination);
}

test('tutorial is explicit production mode with one stationary locked dummy and no autonomous combat/deadlines', () => {
  const g = new ReturnlineGame('tutorial', 5, 'onboarding');
  assert.equal(g.mode, 'tutorial');
  assert.equal(g.tutorialStep, 'move');
  assert.equal(g.tutorialHits, 0);
  assert.equal(g.enemies.length, 1);
  const target = g.enemies[0];
  assert.deepEqual([target.kind, target.x, target.y, target.hp, target.maxHp, target.facing], ['armored', 180, 190, 60, 60, Math.PI / 2]);
  assert.equal(g.rewind.maxCooldown, 1.3);
  assert.equal(g.stageDuration, 0);
  assert.equal(g.nextBossIn, 0);
  stepFor(g, 180);
  assert.equal(g.enemies.length, 1);
  assert.equal(target.hp, 60);
  assert.equal(target.x, 180);
  assert.equal(target.y, 190);
  assert.equal(target.facing, Math.PI / 2);
  assert.equal(g.bullets.length, 0);
  assert.equal(g.phase, 'playing');
  assert.equal(g.bossSpawned, false);
  assert.equal(g.level, 1);
  assert.equal(g.xp, 0);
  assert.equal(g.score, 0);
  assert.equal(g.reviveOpportunityId, '');
  assert.equal(g.revive('any'), false);
  assert.equal(g.chooseUpgrade('repair'), false);
  moveTo(g, 180, 280);
  assert.equal(g.tutorialStep, 'move');
  moveTo(g, 180, 270);
  assert.equal(g.tutorialStep, 'rear');
  assert.ok(g.tutorialDistance >= 45);
  moveTo(g, 180, 190);
  stepFor(g, 4);
  assert.equal(g.player.hp, 100, 'training dummy never contact-damages');
});

test('tutorial full onboarding uses actual lookback-window motion and a rear straight flash, deterministic no rewards', () => {
  const play = () => {
    const g = new ReturnlineGame('tutorial', 45, 'tutorial-full');
    tutorialRear(g);
    assert.equal(g.phase, 'won');
    assert.equal(g.tutorialStep, 'done');
    assert.equal(g.tutorialHits, 1);
    assert.equal(g.enemies.length, 0);
    assert.equal(g.rewind.active, false);
    assert.deepEqual([g.score, g.kills, g.xp, g.rewindCount, g.backstabCount, g.bestCombo, g.armorBreakKills], [0, 0, 0, 0, 0, 0, 0]);
    assert.equal(g.level, 1);
    assert.deepEqual(g.upgrades, {});
    assert.ok(g.events.some((event) => event.kind === 'backstab' && event.value === 72));
    const before = snapshot(g);
    stepFor(g, 5, { x: 1, y: 0 });
    g.pause(); g.resume(); g.triggerRewind(); g.revive('any');
    assert.equal(snapshot(g), before);
    return combatSnapshot(g);
  };
  assert.deepEqual(play(), play());
});

test('tutorial repeated front attempts reset target without victory or synthetic history', () => {
  const g = new ReturnlineGame('tutorial', 45);
  for (let i = 0; i < 3; i++) {
    stepFor(g, LOOKBACK + 0.1); // Real idle history at the lower starting point.
    moveTo(g, 180, 215);
    assert.equal(g.previewRewind()[0].backstab, false);
    const destination = g.getRewindPath()[1];
    assert.deepEqual(destination, { x: 180, y: 320 });
    g.triggerRewind();
    finishRewind(g);
    assert.equal(g.enemies[0].hp, 60);
    assert.equal(g.tutorialStep, 'rear');
    assert.equal(g.phase, 'playing');
    assert.ok(g.trail.length > 1);
    assert.deepEqual(g.returnAnchor, destination);
  }
  assert.equal(g.tutorialHits, 3);
  assert.equal(g.events.filter((event) => event.kind === 'armored-hit').length, 3);
  assert.equal(g.events.filter((event) => event.kind === 'tutorial-reset').length, 3);
  assert.equal(g.events.some((event) => event.kind === 'tutorial-anchor'), false);
  stepFor(g, LOOKBACK + 0.1);
  moveTo(g, 260, 320);
  moveTo(g, 260, 140);
  moveTo(g, 180, 140);
  assert.equal(g.previewRewind()[0].backstab, true);
  g.triggerRewind();
  finishRewind(g);
  assert.equal(g.phase, 'won');
  assert.equal(g.tutorialHits, 4);
  assert.equal(g.kills, 0);
});

test('tutorial pause freezes movement/attempts/cooldown, and restart is a fresh learning sequence', () => {
  const g = new ReturnlineGame('tutorial', 45);
  moveTo(g, 180, 215);
  g.triggerRewind();
  g.pause();
  const before = snapshot(g);
  stepFor(g, 3, { x: 1, y: 0 });
  g.previewRewind();
  assert.equal(snapshot(g), before);
  g.resume();
  finishRewind(g);
  assert.equal(g.tutorialStep, 'rear');
  assert.ok(g.rewind.cooldown > 0 && g.rewind.cooldown <= 1.3);
  const restart = new ReturnlineGame('tutorial', 45);
  assert.equal(restart.tutorialStep, 'move');
  assert.equal(restart.tutorialHits, 0);
  assert.equal(restart.tutorialDistance, 0);
  assert.equal(restart.enemies[0].hp, 60);
  assert.equal(restart.rewind.cooldown, 0);
  assert.equal(restart.player.x, 180);
  assert.equal(restart.player.y, 320);
});

test('armored cleanup on revival grants no kill reward and preserves boss HP/upgrades', () => {
  const { g, target } = spawnedArmored(3, { overdrive: 2 });
  const boss = enemy(999, 180, 320, { kind: 'boss', hp: 123, maxHp: 280 });
  target.x = g.player.x;
  target.y = g.player.y;
  g.enemies.push(boss);
  killPlayer(g);
  const token = g.reviveOpportunityId;
  assert.equal(g.revive(token), true);
  assert.equal(g.enemies.includes(target), false);
  assert.equal(g.enemies.includes(boss), true);
  assert.equal(boss.hp, 123);
  assert.equal(g.upgrades.overdrive, 2);
  assert.deepEqual([g.armorBreakKills, g.kills, g.score, g.xp], [0, 0, 0, 0]);
  assert.equal(g.revive(token), false);
});





test('locked destination and visible marker stay fixed throughout active flash and fields use exactly that chord', () => {
  const g = game();
  g.upgrades.electric = 1;
  g.upgrades.echo = 1;
  line(g, [{ x: 50, y: 250 }, { x: 50, y: 80 }, { x: 310, y: 80 }, { x: 310, y: 250 }]);
  const locked = g.getRewindPath();
  assert.equal(g.triggerRewind(), true);
  assert.deepEqual(g.rewind.path, locked);
  while (g.rewind.active) {
    assert.deepEqual(g.returnAnchor, locked[1]);
    const path = g.getRewindPath();
    assert.deepEqual(path, [{ x: g.player.x, y: g.player.y }, locked[1]]);
    path[1].x = -1;
    assert.deepEqual(g.rewind.path, locked);
    g.step(DT, { x: 0, y: -1 });
    assert.equal(g.player.y, 250, 'held input cannot curve the flash');
  }
  assert.deepEqual(g.returnAnchor, locked[1]);
  assert.equal(g.fields.length, 2);
  for (const field of g.fields) assert.deepEqual(field.points, locked);
  assert.deepEqual(g.getRewindPath(), []);
});



test('revive and boss region transitions reset anchor to current ship location', () => {
  const g = game();
  moveTo(g, 250, 250);
  killPlayer(g);
  assert.equal(g.revive(g.reviveOpportunityId), true);
  assert.deepEqual(g.returnAnchor, { x: g.player.x, y: g.player.y });
  assert.equal(g.rewind.cooldown, 1);
  assert.deepEqual(g.getRewindPath(), []);
  const region = game();
  region.enemies = [enemy(100, 180, 250, { kind: 'boss', hp: 1, maxHp: 150 })];
  line(region, [{ x: 100, y: 250 }, { x: 260, y: 250 }]);
  region.triggerRewind();
  while (region.phase === 'playing') region.step(DT, still);
  assert.equal(region.phase, 'upgrade');
  assert.equal(region.stage, 2);
  assert.deepEqual(region.returnAnchor, { x: region.player.x, y: region.player.y });
  assert.equal(region.rewind.active, false);
  assert.deepEqual(region.getRewindPath(), []);
});

test('windup threshold cannot snap 180 degrees to a player directly behind any attack-capable enemy', () => {
  for (const kind of ['charger', 'turret', 'boss']) {
    const g = game();
    const target = enemy(100, 180, 250, { kind, bossRound: 1, facing: 0, spawnGrace: 0, cooldown: 0 });
    g.enemies = [target];
    g.player.x = 80;
    g.player.y = 250;
    g.step(DT, still);
    assert.ok(Math.abs(target.facing) <= ENEMY_TURN_RATE * DT + 1e-8, kind);
    assert.ok(target.aimX > target.x, 'enemy must telegraph forward, not behind');
    assert.ok(Math.abs(Math.atan2(target.aimY - target.y, target.aimX - target.x) - target.facing) < 1e-8);
    const facing = target.facing;
    const aim = { x: target.aimX, y: target.aimY };
    g.player.y = 100;
    for (let i = 0; i < 20; i++) g.step(DT, still);
    assert.equal(target.facing, facing);
    assert.deepEqual({ x: target.aimX, y: target.aimY }, aim);
  }
  const near = game();
  near.player.x = 160;
  near.player.y = 250;
  const target = enemy(100, 180, 250, { kind: 'turret', spawnGrace: 0, cooldown: 0 });
  near.enemies = [target];
  near.step(DT, still);
  assert.ok(Math.abs(Math.hypot(target.aimX - target.x, target.aimY - target.y) - 80) < 1e-8);
});



test('boss kill defers region upgrade or final win until the marked flash destination at normal speed', () => {
  for (const stage of [1, 3]) {
    const g = game();
    g.stage = stage;
    g.bossSpawned = true;
    g.enemies = [enemy(100, 260, 250, { kind: 'boss', r: 22, hp: 1, maxHp: 200 })];
    line(g, [{ x: 50, y: 250 }, { x: 310, y: 250 }]);
    // These would immediately level the player if collection continued after
    // the boss death instead of letting its remaining flash reach the marker.
    g.pickups = [{ id: 999, x: 280, y: 250, value: 100 }];
    g.triggerRewind();
    g.step(DT, still);
    assert.equal(g.kills, 1);
    assert.equal(g.enemies.length, 0);
    assert.equal(g.player.x, 280);
    assert.equal(g.phase, 'playing');
    assert.equal(g.rewind.active, true);
    assert.equal(g.stage, stage);
    assert.equal(g.bossSpawned, true, 'deadline cannot spawn replacement before transition');
    assert.deepEqual(g.choices, []);
    assert.deepEqual(g.returnAnchor, { x: 50, y: 250 });
    g.pause();
    const paused = snapshot(g);
    stepFor(g, 2);
    assert.equal(snapshot(g), paused);
    g.resume();
    while (g.rewind.active) {
      const x = g.player.x;
      g.step(DT, { x: 1, y: 1 });
      assert.ok(x - g.player.x > 0 && x - g.player.x <= 900 * DT + 1e-8);
      assert.equal(g.player.y, 250);
      if (g.player.x > 50) {
        assert.equal(g.phase, 'playing');
        assert.equal(g.stage, stage);
      }
    }
    assert.equal(g.player.x, 50);
    assert.equal(g.phase, stage === 3 ? 'won' : 'upgrade');
    assert.equal(g.stage, stage === 3 ? 3 : 2);
    assert.deepEqual(g.returnAnchor, { x: 50, y: 250 });
    assert.equal(g.kills, 1);
    assert.equal(g.xp, 0);
    assert.equal(g.events.filter((event) => event.kind === 'kill').length, 1);
    const final = snapshot(g);
    stepFor(g, 2);
    assert.equal(snapshot(g), final);
  }
});


function quietStep(g, dt, input = still) {
  g.enemies = [];
  g.bullets = [];
  g.pickups = [];
  g.step(dt, input);
}

function nearPoint(actual, expected, tolerance = 1e-6) {
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`);
}

test('startup target is earliest real position, then continuously moves at the lookback window while waiting', () => {
  const g = game();
  assert.equal(REWIND_LOOKBACK_SECONDS, LOOKBACK);
  assert.equal(g.returnAgeSeconds, 0);
  assert.deepEqual(g.trail, [{ x: 180, y: 320, t: 0 }]);
  for (let i = 0; i < 30; i++) quietStep(g, DT, { x: 1, y: 0 });
  nearPoint(g.player, { x: 290, y: 320 });
  nearPoint(g.returnAnchor, { x: 180, y: 320 });
  assert.ok(Math.abs(g.returnAgeSeconds - 1) < 1e-8);
  // Idle up to the window edge keeps the start point; afterwards it slides along the walk.
  for (let i = 0; i < (LOOKBACK - 1) * 30; i++) quietStep(g, DT);
  nearPoint(g.returnAnchor, { x: 180, y: 320 });
  for (let i = 0; i < 15; i++) quietStep(g, DT);
  nearPoint(g.returnAnchor, { x: 235, y: 320 });
  assert.equal(g.returnAgeSeconds, LOOKBACK);
  for (let i = 0; i < 20; i++) quietStep(g, DT);
  nearPoint(g.returnAnchor, g.player);
  assert.deepEqual(g.getRewindPath(), []);
  const before = snapshot(g);
  assert.equal(g.triggerRewind(), false);
  assert.equal(snapshot(g), before);
});

test('variable dt history interpolates the lookback position, stays chronological and has no gaps/future samples', () => {
  const g = game();
  const steps = [0.007, 0.023, 0.011, 0.029, 0.017, 0.031];
  let index = 0;
  while (g.time < LOOKBACK + 1.317) {
    quietStep(g, steps[index++ % steps.length], { x: 0.1, y: 0 });
    assert.ok(g.trail.length <= LIMITS.trail);
    assert.ok(g.trail.every((point, i) => point.t <= g.time &&
      (i === 0 || point.t > g.trail[i - 1].t && point.t - g.trail[i - 1].t <= DT + 1e-8)));
    assert.equal(g.trail.at(-1).t, g.time);
  }
  nearPoint(g.returnAnchor, { x: 180 + 11 * (g.time - LOOKBACK), y: 320 });
  assert.ok(Math.abs(g.trail[0].t - (g.time - LOOKBACK)) < 1e-8);
  assert.equal(g.returnAgeSeconds, LOOKBACK);
  const before = snapshot(g);
  const anchor = g.returnAnchor;
  const path = g.getRewindPath();
  anchor.x = -500;
  path[0].x = -500;
  path[1].x = -500;
  g.previewRewind();
  assert.equal(snapshot(g), before, 'all public geometry accessors return copies and are pure');
});

test('cooldown expiry and recharge upgrades never capture position or erase the moving history', () => {
  const a = game();
  const b = game();
  a.rewind.cooldown = 0.1;
  for (let i = 0; i < 240; i++) {
    quietStep(a, DT, { x: 0.1, y: 0 });
    quietStep(b, DT, { x: 0.1, y: 0 });
    assert.deepEqual(a.returnAnchor, b.returnAnchor);
    assert.deepEqual(a.trail, b.trail);
  }
  assert.equal(a.rewind.cooldown, 0);
  assert.notDeepEqual(a.returnAnchor, { x: a.player.x, y: a.player.y });
  assert.equal(a.events.some((event) => event.kind === 'anchor-ready'), false);
  a.rewind.cooldown = 1;
  collect(a);
  a.choices = ['recharge'];
  const history = JSON.stringify(a.trail);
  const anchor = a.returnAnchor;
  assert.equal(a.chooseUpgrade('recharge'), true);
  assert.equal(a.rewind.cooldown, 0);
  assert.equal(JSON.stringify(a.trail), history);
  assert.deepEqual(a.returnAnchor, anchor);
});

test('flight locks historical destination/age despite advancing timeline and retains actual flash motion after arrival', () => {
  const g = game();
  // 16.5 units/s: the lookback chord is long enough for several real flight frames.
  for (let i = 0; i < 300; i++) quietStep(g, DT, { x: 0.15, y: 0 });
  const destination = g.returnAnchor;
  const started = g.time;
  const age = g.returnAgeSeconds;
  const oldPoint = { ...g.trail[20] };
  const path = g.getRewindPath();
  assert.equal(age, LOOKBACK);
  assert.equal(g.triggerRewind(), true);
  while (g.rewind.active) {
    assert.deepEqual(g.returnAnchor, destination);
    assert.equal(g.returnAgeSeconds, age);
    assert.deepEqual(g.getRewindPath()[1], destination);
    quietStep(g, DT);
  }
  nearPoint(g.player, destination);
  assert.ok(g.trail.some((point) => point.t === oldPoint.t && point.x === oldPoint.x));
  const flight = g.trail.filter((point) => point.t >= started);
  assert.ok(flight.length >= 3);
  assert.ok(flight.every((point) => Math.abs(point.y - 320) < 1e-8));
  assert.ok(flight.some((point) => point.x < path[0].x && point.x > destination.x));
  assert.ok(g.returnAnchor.x > destination.x, 'idle target resumes true advancing timeline, not the landed marker');
  assert.equal(g.trail.at(-1).t, g.time);
  assert.ok(g.trail.length > LOOKBACK * 30 - 3, 'ordinary arrival must not reset the lookback history');
});

test('repeated real flashes target the intervening lookback trajectory, not a new cooldown checkpoint', () => {
  const g = game();
  for (let i = 0; i < 30; i++) quietStep(g, DT, { x: 1, y: 0 });
  const first = g.returnAnchor;
  const triggeredAt = g.time;
  g.triggerRewind();
  while (g.rewind.active) quietStep(g, DT);
  nearPoint(g.player, first);
  assert.ok(g.trail.some((point) => point.x > 270));
  // Walk on, then drift away until the cooldown has fully elapsed.
  for (let i = 0; i < 15; i++) quietStep(g, DT, { x: 1, y: 0 });
  for (let i = 0; i < 15; i++) quietStep(g, DT, { x: 0, y: 1 });
  const remaining = Math.ceil((triggeredAt + g.rewind.maxCooldown - g.time) / DT) + 4;
  for (let i = 0; i < remaining; i++) quietStep(g, DT, { x: -0.3, y: 0 });
  assert.equal(g.rewind.cooldown, 0);
  const second = g.returnAnchor;
  assert.ok(second.x > first.x + 30);
  assert.ok(Math.hypot(second.x - g.player.x, second.y - g.player.y) >= 12);
  const historySize = g.trail.length;
  assert.equal(g.triggerRewind(), true);
  while (g.rewind.active) quietStep(g, DT);
  nearPoint(g.player, second);
  assert.ok(g.trail.length >= historySize - 2);
  assert.equal(g.rewindCount, 2);
});

test('long variable-rate simulation keeps the full lookback window bounded and freezes it outside playing', () => {
  const g = game();
  for (let i = 0; i < 20000; i++) {
    quietStep(g, i % 2 ? 1 / 120 : 1 / 45, { x: Math.sin(i / 200), y: Math.cos(i / 200) });
    assert.ok(g.trail.length <= LIMITS.trail);
    assert.equal(g.trail.at(-1).t, g.time);
    if (g.time > LOOKBACK) assert.ok(Math.abs(g.trail[0].t - (g.time - LOOKBACK)) < 1e-7);
  }
  assert.ok(g.trail.length >= LOOKBACK * 30 - 1 && g.trail.length <= LOOKBACK * 30 + 3);
  for (const phase of ['paused', 'upgrade', 'dead', 'won']) {
    g.phase = phase;
    const before = snapshot(g);
    const anchor = g.returnAnchor;
    const age = g.returnAgeSeconds;
    stepFor(g, 10, { x: 1, y: 1 });
    assert.equal(snapshot(g), before);
    assert.deepEqual(g.returnAnchor, anchor);
    assert.equal(g.returnAgeSeconds, age);
  }
});

test('revival and region transitions reset real history and honest marker age, then resume sampling', () => {
  const g = game();
  moveTo(g, 250, 250);
  killPlayer(g);
  assert.equal(g.revive(g.reviveOpportunityId), true);
  assert.equal(g.returnAgeSeconds, 0);
  assert.deepEqual(g.trail, [{ x: g.player.x, y: g.player.y, t: g.time }]);
  const revivedAt = g.time;
  quietStep(g, 0.017, { x: 1, y: 0 });
  assert.ok(Math.abs(g.returnAgeSeconds - 0.017) < 1e-8);
  assert.equal(g.trail[0].t, revivedAt);
  const region = game();
  region.enemies = [enemy(100, 180, 250, { kind: 'boss', hp: 1, maxHp: 150 })];
  line(region, [{ x: 100, y: 250 }, { x: 260, y: 250 }]);
  region.triggerRewind();
  while (region.phase === 'playing') region.step(DT, still);
  assert.equal(region.phase, 'upgrade');
  assert.equal(region.returnAgeSeconds, 0);
  assert.deepEqual(region.trail, [{ x: 100, y: 250, t: region.time }]);
});

test('tutorial uses identical real history as combat and completes only after historical destination arrival', () => {
  const tutorial = new ReturnlineGame('tutorial', 20);
  const combat = game(20);
  assert.deepEqual(tutorial.trail, combat.trail);
  assert.deepEqual(tutorial.returnAnchor, { x: 180, y: 320 });
  assert.equal(tutorial.returnAgeSeconds, 0);
  for (const [x, y] of [[260, 320], [260, 140], [180, 140]]) {
    moveTo(tutorial, x, y);
    moveTo(combat, x, y);
    assert.deepEqual(tutorial.trail, combat.trail);
    assert.deepEqual(tutorial.returnAnchor, combat.returnAnchor);
  }
  const destination = tutorial.returnAnchor;
  tutorial.triggerRewind();
  while (tutorial.tutorialStep !== 'done') tutorial.step(DT, still);
  assert.equal(tutorial.phase, 'playing');
  assert.equal(tutorial.rewind.active, true);
  assert.ok(tutorial.player.y < destination.y);
  finishRewind(tutorial);
  assert.equal(tutorial.phase, 'won');
  nearPoint(tutorial.player, destination);
  assert.ok(tutorial.trail.length > 1);
  assert.equal(tutorial.events.some((event) => ['tutorial-anchor', 'anchor-ready'].includes(event.kind)), false);
});
