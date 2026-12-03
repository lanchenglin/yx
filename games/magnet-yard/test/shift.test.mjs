import test from "node:test";
import assert from "node:assert/strict";
import { Shift, RED_LINE, CORE_Y, REACH, WAVES } from "../assets/Shift.ts";
const fresh = () => {
  const s = new Shift();
  s.start();
  return s;
};
function dummy(id, x, y, kind = "mite", hp = 15) {
  return {
    id,
    x,
    y,
    kind,
    hp,
    maxHp: hp,
    rail: 1,
    speed: 0,
    crack: 0,
    slow: 0,
    taps: 0,
    windup: 0,
    surges: 0,
  };
}
function play(plan, strategy = "move") {
  const s = fresh(),
    clears = [];
  let n = 0;
  for (let i = 0; i < 8000; i++) {
    if (s.mode === "choose") {
      clears.push({ wave: s.wave, time: s.elapsed, hull: s.hull });
      assert.ok(s.choose(plan[n++]));
    }
    if (s.mode !== "run") break;
    if (strategy === "move") {
      const e = s.enemies.slice().sort((a, b) => b.y - a.y)[0];
      if (e) s.aim(e.x, Math.max(e.y + 52, 326));
      if (s.enemies.some((e) => e.y > 570)) s.overload();
    } else if (strategy === "avoid") s.aim(32, 232);
    s.step(0.05);
  }
  return { s, clears };
}
test("three integrity cells, empty field and finite, bounded movement", () => {
  const s = fresh();
  assert.equal(s.hull, 3);
  assert.equal(s.wave, 1);
  s.aim(NaN, 50);
  assert.equal(s.tx, s.x);
  s.aim(-200, 1000);
  const { x, y } = s;
  s.step(0.05);
  assert.ok(Math.hypot(s.x - x, s.y - y) < 18);
  assert.ok(s.ty < CORE_Y);
  assert.equal(REACH, 132);
});
test("a remaining attacker prevents end-of-wave even long after the final spawn", () => {
  const s = fresh();
  s.spawned = s.waveSize;
  s.enemies = [dummy(1, 27, 226)];
  for (let i = 0; i < 300; i++) s.step(0.1);
  assert.equal(s.mode, "run");
  s.enemies = [];
  s.step(0.05);
  assert.equal(s.mode, "choose");
  const t = s.elapsed;
  s.step(0.1);
  assert.equal(s.elapsed, t);
  assert.deepEqual(s.choices, [0, 2, 4]);
  assert.equal(s.scrap, 3);
  assert.equal(s.choose(1), false);
  assert.ok(s.choose(0));
  assert.equal(s.wave, 2);
  assert.equal(s.scrap, 0);
});
test("an unused overload is held; firing is local and a last-second release returns +25 charge", () => {
  for (const [y, charge] of [
    [RED_LINE + 2, 0],
    [CORE_Y - 40, 25],
  ]) {
    const s = fresh();
    s.charge = 100;
    assert.equal(s.overload(), false);
    assert.equal(s.charge, 100);
    s.enemies = [
      dummy(1, 86, y, "armor", 120),
      dummy(2, 195, 300, "armor", 120),
    ];
    assert.ok(s.overload());
    assert.equal(s.charge, charge);
    assert.deepEqual(
      s.enemies.map((e) => e.hp),
      [76, 120],
    );
    assert.ok(s.enemies[0].y < y);
    assert.equal(s.uses, 1);
    assert.equal(s.overload(), false);
  }
});
test("coil + arc links nearby units; hammer + shards pierces and splashes distant neighbors; coolant punishes slowed targets", () => {
  const fire = (parts, enemies, ticks = 1) => {
    const s = fresh();
    s.x = s.tx = 195;
    s.y = s.ty = 410;
    s.enemies = enemies;
    parts.forEach((n) => s.parts.add(n));
    for (let i = 0; i < ticks; i++) s.step(0.05);
    return s;
  };
  const a = dummy(1, 195, 440),
    b = dummy(2, 260, 420);
  fire([0, 1], [a, b]);
  assert.ok(b.hp < 15 && b.x < 260);
  const t = dummy(1, 195, 445, "armor", 120),
    m = dummy(2, 290, 442, "mite", 20);
  fire([2, 3], [t, m]);
  assert.ok(t.crack > 0 && m.hp === 2);
  const f = dummy(1, 195, 446, "armor", 120),
    g = dummy(2, 245, 434, "mite", 100);
  fire([4, 5], [f, g], 10);
  assert.ok(f.slow > 0 && g.hp < 100);
});
test("boss windup is visible: three hits interrupt it, ignoring it causes a surge, a boss leak ends a full-health run", () => {
  const boss = () => dummy(1, 195, 386, "boss", 380);
  const s = fresh(),
    b = boss();
  s.enemies = [b];
  s.x = s.tx = 195;
  s.y = s.ty = 420;
  s.step(0.05);
  assert.ok(b.windup > 0 && b.taps === 1);
  for (let i = 0; i < 18; i++) s.step(0.05);
  assert.equal(b.windup, 0);
  assert.equal(b.taps, 3);
  assert.ok(b.y < 400);
  const q = fresh(),
    c = boss();
  q.x = q.tx = 23;
  q.y = q.ty = 230;
  q.enemies = [c];
  for (let i = 0; i < 50; i++) q.step(0.05);
  assert.ok(c.y > 450);
  c.y = CORE_Y;
  c.surges = 2;
  q.step(0.05);
  assert.equal(q.mode, "lost");
  assert.equal(q.hull, 0);
  assert.equal(q.leaks, "炉王");
});
test("two different builds actually win five waves; inefficient spending and avoiding engagement can lose", () => {
  const storm = play([0, 1, 4, 5]),
    shards = play([2, 3, 4, 5]);
  assert.equal(fresh().waveLimit, 5);
  for (const { s, clears } of [storm, shards]) {
    assert.equal(s.mode, "won");
    assert.equal(s.wave, 5);
    assert.equal(clears.length, 4);
    assert.ok(s.hull > 0);
    assert.ok(s.bestCombo >= 3);
  }
  assert.ok(shards.clears[2].time < storm.clears[2].time);
  assert.equal(play([0, 1, 6, 6]).s.mode, "lost");
  const afk = play([], "avoid").s;
  assert.equal(afk.mode, "lost");
  afk.start();
  assert.deepEqual(
    [afk.wave, afk.hull, afk.parts.size, afk.total, afk.uses],
    [1, 3, 0, 0, 0],
  );
});

test("difficulty curves: same driver and build, no free win for camping; hell can be beaten by responding to valves and flanking", () => {
  function run(level, policy) {
    const s = new Shift(level);
    s.start();
    const result = [];
    for (let i = 0; i < 12000; i++) {
      if (s.mode === "choose") {
        result.push([s.wave, s.hull]);
        assert.ok(s.choose([0, 1, 4, 5, 2, 3][s.wave - 1]));
      }
      if (s.mode !== "run") break;
      if (policy !== "idle" && i % 5 === 0) {
        const e = s.enemies
          .filter((e) => e.hp > 0)
          .sort((a, b) => b.y - a.y)[0];
        if (policy === "flank" && s.pad) s.aim(s.pad.x, s.pad.y);
        else if (e) {
          const rear = policy === "flank" && ["armor", "boss"].includes(e.kind);
          s.aim(
            e.x + (rear ? (e.x > 195 ? -54 : 54) : 0),
            rear ? Math.max(236, e.y - 32) : Math.max(320, e.y + 50),
          );
        }
        if (e && e.y > 562) s.overload();
      }
      s.step(0.05);
    }
    return s;
  }
  const normal = run("normal", "chase");
  assert.equal(normal.mode, "won");
  assert.equal(normal.sealed + normal.faults, 0);
  for (const level of ["hard", "hell"]) {
    assert.equal(run(level, "idle").mode, "lost");
    assert.equal(run(level, "chase").mode, "lost");
    const adaptive = run(level, "flank");
    assert.equal(adaptive.mode, "won");
    assert.ok(adaptive.flankShots > 0);
    assert.equal(adaptive.faults, 0);
    assert.equal(adaptive.wave, 7);
    assert.equal(adaptive.sealed, level === "hard" ? 8 : 14);
  }
});
test("leaving a valve breaks the hold; expiry costs exactly one cell, and a fresh game restores the chosen capacity", () => {
  const s = new Shift("hell");
  s.start();
  assert.deepEqual([s.hull, s.charge], [2, 25]);
  s.elapsed = 3;
  s.step(0.05);
  const p = s.pad;
  assert.ok(p);
  s.x = s.tx = p.x;
  s.y = s.ty = p.y;
  s.step(0.1);
  assert.ok(p.hold > 0);
  s.x = s.tx = 195;
  s.y = s.ty = 490;
  s.step(0.05);
  assert.equal(p.hold, 0);
  p.left = 0.02;
  s.step(0.05);
  assert.deepEqual([s.hull, s.faults, s.pad], [1, 1, null]);
  s.step(0.05);
  assert.equal(s.hull, 1);
});

test("wave six physically converges opposite rails with no trips; wave seven puts active threats opposite a timed valve", () => {
  for (const level of ["hard", "hell"]) {
    const enter = (wave) => {
      const s = new Shift(level);
      s.start();
      s.wave = wave - 1;
      s.mode = "choose";
      s.scrap = 3;
      s.choices = [0];
      assert.ok(s.choose(0));
      return s;
    };
    const s = enter(6);
    s.aim(25, 609);
    let merged = false;
    for (let i = 0; i < 120; i++) {
      s.step(0.05);
      assert.equal(s.pad, null);
      const near = s.enemies.filter(
        (e) => Math.abs(e.x - 195) < 29 && e.y > 345,
      );
      if (near.some((e) => e.rail === 0) && near.some((e) => e.rail === 2))
        merged = true;
    }
    assert.ok(merged);
    assert.equal(s.waveSize, 62);
    assert.equal(
      WAVES[5].packs.every((p) => p[1] === "mite"),
      true,
    );
    const f = enter(7);
    f.aim(86, 292);
    while (!f.pad && f.elapsed < 5) f.step(0.05);
    assert.equal(f.pad.rail, 0);
    assert.ok(
      f.enemies.some((e) => e.kind === "armor" && e.rail === 2 && e.y >= 418),
    );
  }
});

test("freight intercept only slows the courier rail; the original shift has no extra convoy", () => {
  const s = new Shift("normal", "freight");
  s.start();
  assert.equal(s.waveSize, 17);
  assert.equal(fresh().waveSize, 9);
  s.x = s.tx = 195;
  s.y = s.ty = 405;
  const tag = { ...dummy(1, 195, 410, "runner", 1), courier: true },
    trailer = dummy(2, 195, 399),
    other = { ...dummy(3, 86, 370), rail: 0 };
  s.enemies = [tag, trailer, other];
  s.step(0.05);
  assert.equal(s.events, 1);
  assert.equal(trailer.slow, 3);
  assert.equal(other.slow, 0);
});
test("forge counts direct hits per heavy and the third hit damages neighboring units", () => {
  const s = new Shift("normal", "forge");
  s.start();
  s.x = s.tx = 195;
  s.y = s.ty = 403;
  const heavy = dummy(1, 195, 415, "armor", 120),
    other = dummy(2, 270, 404, "mite", 100);
  s.enemies = [heavy, other];
  s.step(0.05);
  assert.equal(heavy.rivets, 1);
  assert.equal(other.hp, 100);
  for (let i = 0; i < 16; i++) s.step(0.05);
  assert.equal(s.events, 1);
  assert.equal(heavy.rivets, 0);
  assert.equal(other.hp, 80);
});
test("service is optional, resets interrupted holds, repairs only once per wave, no overheal", () => {
  for (const damaged of [false, true]) {
    const s = new Shift("normal", "service");
    s.start();
    const r = s.repair;
    if (damaged) s.hull--;
    const charge = s.charge;
    s.x = s.tx = r.x;
    s.y = s.ty = r.y;
    s.step(0.1);
    s.x = s.tx = r.x + 80;
    s.step(0.1);
    assert.equal(r.hold, 0);
    s.x = s.tx = r.x;
    for (let i = 0; i < 13; i++) s.step(0.1);
    assert.equal(s.hull, 3);
    assert.equal(s.events, 1);
    assert.equal(s.repair, null);
    assert.equal(s.charge, charge + (damaged ? 0 : 35));
  }
});
test("all four duty rosters can finish on all three difficulties with autonomous rules and player-like steering", () => {
  for (const duty of ["night", "freight", "forge", "service"])
    for (const lv of ["normal", "hard", "hell"]) {
      const s = new Shift(lv, duty);
      s.start();
      const picks = [2, 3, 4, 5, 0, 1];
      for (let i = 0; i < 20000; i++) {
        if (s.mode === "choose") assert.ok(s.choose(picks[s.wave - 1]));
        if (s.mode !== "run") break;
        if (i % 4 === 0) {
          const e = s.enemies
            .filter((e) => e.hp > 0)
            .sort((a, b) => b.y - a.y)[0];
          if (s.pad) s.aim(s.pad.x, s.pad.y);
          else if (s.repair && s.elapsed < 2) s.aim(s.repair.x, s.repair.y);
          else if (e) {
            const heavy = lv !== "normal" && ["armor", "boss"].includes(e.kind);
            s.aim(
              e.x + (heavy ? (e.x > 195 ? -54 : 54) : 0),
              heavy ? Math.max(236, e.y - 32) : Math.max(326, e.y + 52),
            );
          }
          if (e && e.y > 535) s.overload();
        }
        s.step(0.05);
      }
      assert.equal(
        s.mode,
        "won",
        `${lv}/${duty}: wave ${s.wave} ended in ${s.mode}, ${s.hull} hull`,
      );
      assert.equal(s.wave, lv === "normal" ? 5 : 7);
      if (duty !== "night") assert.ok(s.events > 0, `${duty} never activated`);
    }
});
