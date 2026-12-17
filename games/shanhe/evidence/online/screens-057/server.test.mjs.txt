import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, stat, mkdir, symlink, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request as httpRequest } from 'node:http';
import { createConnection } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';
import { createGameServer } from '../server/main.mjs';
import { serverPlayer, completeServerCampaign } from './server-campaign-helper.mjs';

async function fixture(t, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'shanhe-http-'));
  const dataFile = join(directory, 'private', 'state.json');
  let now = 1700000000000;
  let app;
  const config = { dataFile, port: 0, clock: () => now, autoTick: false, actionRateLimit: 100000, sessionRateLimit: 1000, ...options };
  const f = {
    directory, dataFile, config, get app() { return app; }, base: '',
    async start() { app = await createGameServer(config); const address = await app.listen(); f.base = `http://127.0.0.1:${address.port}`; },
    async restart() { await app.close(); await f.start(); },
    jump(seconds) { now += seconds * 1000; },
    async advance(seconds) { now += seconds * 1000; await app.step(); },
  };
  t.after(async () => { if (app) await app.close(); await rm(directory, { recursive: true, force: true }); });
  await f.start(); return f;
}
function raw(base, path, { method = 'GET', headers = {}, body = '' } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(base);
    const request = httpRequest({ hostname: url.hostname, port: url.port, path, method, headers }, response => {
      const chunks = []; response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, text: Buffer.concat(chunks).toString() }));
    });
    request.on('error', reject); request.end(body);
  });
}
async function readyPair(a, b) {
  await a.poll(); await b.poll();
  if (a.state.room) await a.action({ type: 'leave-room' });
  if (b.state.room) await b.action({ type: 'leave-room' });
  await a.action({ type: 'create-room', archiveId: a.state.archives[0].id });
  const code = a.state.room.code;
  await b.action({ type: 'join-room', archiveId: b.state.archives[0].id, code });
  await a.poll(); await b.poll();
  await a.action({ type: 'ready', ready: true }); await b.action({ type: 'ready', ready: true });
  await a.poll(); await b.poll();
  assert.equal(a.state.room.phase, 'playing'); assert.equal(b.state.room.phase, 'playing');
}

test('HTTP authority: two genuine 42-site campaigns, rooms, battle, privacy, persistence and disconnects', { timeout: 180000 }, async t => {
  const f = await fixture(t, { maxRooms: 1, autoTick: true });
  let a = await serverPlayer(f.base), b = await serverPlayer(f.base);
  const sessionA = a.token, sessionB = b.token;
  assert.match(sessionA, /^[a-f0-9]{64}$/); assert.notEqual(sessionA, sessionB);
  assert.equal(a.state.identity, 'localhost-demo'); assert.deepEqual(a.state.verifiedCampaigns, []);
  assert.equal(a.state.archives.length, 0); assert.equal(a.state.campaign.won, false);

  await t.test('never accepts submitted campaigns, completion, final archives, foreign identity or room code as auth', async () => {
    for (const command of [
      { type: 'campaign', action: 'new', state: { won: true } },
      { type: 'complete', completedSites: 42 }, { type: 'archive', archive: {} },
      { type: 'campaign', action: 'day', playerId: b.state.playerId },
      { type: 'campaign', action: 'recruit', id: 'militia', count: -1 },
      { type: 'attack', siteId: 'r6-capital', tactic: 'invented' },
    ]) {
      const result = await a.action(command, { ok: false }); assert.equal(result.status, 400);
    }
    await a.poll(); assert.equal(a.state.revision, 0);
    assert.equal((await a.action({ type: 'create-room', archiveId: 'local:invented' }, { ok: false })).status, 403);
    assert.equal(a.state.revision, 1);
    assert.equal((await a.request('/api/state', { token: 'ABCDEF' })).status, 401);
    assert.equal((await a.request('/api/state', { token: '' })).status, 401);
    assert.equal((await a.request('/api/state', { headers: { origin: 'http://evil.invalid' } })).status, 403);
    await a.poll(); assert.equal(a.state.revision, 1); assert.equal(a.state.archives.length, 0);
  });

  await t.test('idempotent receipts, semantic failure, fingerprint and revision conflict', async () => {
    const body = { actionId: 'day-once', expectedRevision: a.state.revision, command: { type: 'campaign', action: 'day' } };
    const first = await a.request('/api/action', { method: 'POST', body }); assert.equal(first.body.ok, true);
    const repeat = await a.request('/api/action', { method: 'POST', body });
    assert.equal(repeat.body.receiptRevision, first.body.receiptRevision);
    assert.equal(repeat.body.state.campaign.day, first.body.state.campaign.day);
    assert.equal((await a.request('/api/action', { method: 'POST', body: { ...body, command: { type: 'campaign', action: 'new' } } })).status, 409);
    assert.equal((await a.request('/api/action', { method: 'POST', body: { ...body, actionId: 'stale-revision' } })).status, 409);
    await a.poll();
    const before = a.state.campaign, revision = a.state.revision;
    const command = { type: 'attack', siteId: 'r6-capital', tactic: 'steady' };
    const invalid = await a.action(command, { actionId: 'rejected-attack', ok: false });
    assert.equal(invalid.status, 200); assert.equal(invalid.body.ok, false);
    assert.equal(invalid.body.receiptRevision, revision + 1); assert.equal(a.state.revision, revision + 1);
    assert.deepEqual(a.state.campaign, before);
    const repeated = await a.action(command, { actionId: 'rejected-attack', expectedRevision: revision, ok: false });
    assert.equal(repeated.body.receiptRevision, revision + 1); assert.equal(a.state.revision, revision + 1);
    assert.deepEqual(a.state.campaign, before);
  });

  let archiveA, archiveB;
  await t.test('replays all campaigns using only real HTTP commands and seals on exactly 42', async () => {
    // Restart a new attempt after the idempotency probe; this is a normal server action.
    await a.action({ type: 'campaign', action: 'new' });
    archiveA = await completeServerCampaign(a, async player => {
      assert.equal(player.state.archives.length, 0);
      assert.equal(player.state.verifiedCampaigns.length, 0);
    });
    archiveB = await completeServerCampaign(b);
    assert.notEqual(archiveA.id, archiveB.id);
    assert.match(archiveA.campaignId, /^[a-f0-9]{32}$/);
    assert.equal(archiveA.verification, 'local-unverified');
    assert.deepEqual(a.state.verifiedCampaigns, [archiveA.campaignId]);
    const snapshot = structuredClone(archiveA);
    const blocked = await a.action({ type: 'campaign', action: 'day' }, { ok: false });
    assert.equal(blocked.body.ok, false); assert.deepEqual(a.state.archives[0], snapshot);
    const finalReceipt = JSON.parse(await readFile(f.dataFile, 'utf8')).players.find(player => player.token === sessionB).receipts.at(-1);
    assert.equal(finalReceipt.ok, true);
    await b.action({ type: 'attack', siteId: 'r6-capital', tactic: 'steady' }, {
      actionId: finalReceipt.actionId, expectedRevision: finalReceipt.revision - 1,
    });
    assert.equal(b.state.revision, finalReceipt.revision); assert.equal(b.state.archives.length, 1);
    assert.deepEqual(b.state.archives[0], archiveB);
    assert.equal((await stat(f.dataFile)).mode & 0o777, 0o600);
  });

  const loadout = archive => ({ version: 1, archiveId: archive.id,
    army: { militia: 0, archer: 10, cavalry: 0, siege: 5 }, resources: { food: 500, wood: 30, stone: 0, iron: 10, gold: 20 } });
  await t.test('ownership, bounded draft, readiness, two seats and lock rules', async () => {
    assert.equal((await a.action({ type: 'loadout', archiveId: archiveB.id, loadout: loadout(archiveB) }, { ok: false })).status, 403);
    assert.equal((await a.action({ type: 'create-room', archiveId: archiveB.id }, { ok: false })).status, 403);
    const oversized = loadout(archiveA); oversized.army.siege = 999999;
    assert.equal((await a.action({ type: 'loadout', archiveId: archiveA.id, loadout: oversized }, { ok: false })).status, 400);
    await a.action({ type: 'create-room', archiveId: archiveA.id });
    const rejectedRevision = a.state.revision;
    assert.equal((await a.action({ type: 'ready', ready: true }, { actionId: 'empty-draft-ready', ok: false })).status, 409);
    const overBudget = loadout(archiveA); overBudget.resources.food = 1000;
    await a.action({ type: 'loadout', archiveId: archiveA.id, loadout: overBudget });
    assert.equal((await a.action({ type: 'ready', ready: true }, { ok: false })).status, 409);
    await a.action({ type: 'loadout', archiveId: archiveA.id, loadout: loadout(archiveA) });
    await b.action({ type: 'loadout', archiveId: archiveB.id, loadout: loadout(archiveB) });
    assert.equal((await b.action({ type: 'create-room', archiveId: archiveB.id }, { ok: false })).status, 503);
    const replayRejected = await a.action({ type: 'ready', ready: true }, { actionId: 'empty-draft-ready', expectedRevision: rejectedRevision, ok: false });
    assert.equal(replayRejected.status, 409);
    assert.equal(a.state.room.players.find(member => member.side === 'a').ready, false);
    const code = a.state.room.code; assert.match(code, /^[A-Z]{6}$/);
    assert.notEqual(code, sessionA);
    assert.equal((await a.action({ type: 'join-room', code, archiveId: archiveA.id }, { ok: false })).status, 409);
    await b.action({ type: 'join-room', code, archiveId: archiveB.id });
    assert.equal(a.state.room.battle, null);
    const third = await serverPlayer(f.base);
    assert.equal((await third.action({ type: 'join-room', code, archiveId: archiveA.id }, { ok: false })).status, 403);
    await a.action({ type: 'ready', ready: true });
    assert.equal((await a.action({ type: 'loadout', archiveId: archiveA.id, loadout: loadout(archiveA) }, { ok: false })).status, 409);
    assert.equal((await a.action({ type: 'campaign', action: 'new' }, { ok: false })).status, 409);
    await b.action({ type: 'ready', ready: true }); await a.poll();
    assert.equal(a.state.room.phase, 'playing');
    assert.equal((await a.action({ type: 'ready', ready: false }, { ok: false })).status, 409);
  });

  await t.test('only per-side filtered battle views leave the server; normal paired HTTP commands reach score victory', async () => {
    await a.poll(); await b.poll();
    assert.equal(a.state.room.side, 'a'); assert.equal(b.state.room.side, 'b');
    for (const [self, enemy] of [[a, b], [b, a]]) {
      const wire = JSON.stringify(self.state);
      assert.equal(wire.includes(enemy.token), false);
      assert.equal(wire.includes(enemy.state.playerId), false);
      assert.equal(wire.includes(enemy.state.archives[0].id), false);
      assert.deepEqual(Object.keys(self.state.room.players[0]).sort(), ['connected', 'ready', 'side']);
      assert.ok(self.state.room.battle.squads.every(squad => squad.side === self.state.room.side));
      assert.equal(self.state.room.battle.nodes.find(node => node.id === `home-${enemy.state.room.side}`).homeHp, null);
      assert.equal(self.state.room.battle.players, undefined);
    }
    const beforeRevision = a.state.revision;
    const wrong = await a.action({ type: 'battle', order: { type: 'move', squadId: 'b1', to: 'food-b' } }, { ok: false });
    assert.equal(wrong.body.ok, false); assert.equal(a.state.revision, beforeRevision + 1);
    await b.action({ type: 'battle', order: { type: 'move', squadId: 'b1', to: 'iron-b' } });
    for (const to of ['food-a', 'pass-a', 'camp-a', 'center']) {
      await a.action({ type: 'battle', order: { type: 'move', squadId: 'a1', to } });
      for (let safety = 0; a.state.room.battle.squads.find(squad => squad.id === 'a1')?.moving; safety++) {
        assert.ok(safety < 100); await f.advance(1); await a.poll(); await b.poll();
      }
    }
    for (let safety = 0; a.state.room.phase === 'playing'; safety++) {
      assert.ok(safety < 1200); await f.advance(4); await a.poll(); await b.poll();
    }
    assert.equal(a.state.room.battle.winner, 'a'); assert.equal(b.state.room.battle.winner, 'a');
    assert.equal(a.state.room.battle.reason, 'score');
    assert.equal(a.state.room.battle.tick, b.state.room.battle.tick);
    assert.deepEqual(a.state.archives[0], archiveA); assert.deepEqual(b.state.archives[0], archiveB);
  });

  await t.test('completed score and surrender results survive restart without hidden battle state', async () => {
    const score = { winner: 'a', reason: 'score' };
    assert.deepEqual(a.state.room.result, score); assert.deepEqual(b.state.room.result, score);
    const saved = JSON.parse(await readFile(f.dataFile, 'utf8'));
    assert.deepEqual(saved.players.find(player => player.token === sessionA).room.result, score);
    await f.restart();
    a = await serverPlayer(f.base, sessionA); b = await serverPlayer(f.base, sessionB);
    for (const player of [a, b]) {
      assert.equal(player.state.room.phase, 'ended'); assert.equal(player.state.room.battle, null);
      assert.deepEqual(player.state.room.result, score);
    }
    await readyPair(a, b);
    await a.action({ type: 'battle', order: { type: 'surrender' } }); await b.poll();
    const surrender = { winner: 'b', reason: 'surrender' };
    assert.deepEqual(a.state.room.result, surrender); assert.deepEqual(b.state.room.result, surrender);
    await f.restart();
    a = await serverPlayer(f.base, sessionA); b = await serverPlayer(f.base, sessionB);
    for (const player of [a, b]) {
      assert.equal(player.state.room.phase, 'ended'); assert.equal(player.state.room.battle, null);
      assert.deepEqual(player.state.room.result, surrender);
    }
  });

  await t.test('evicting rejection receipts cannot make an old surrender execute after the opponent starts battle', async () => {
    await a.action({ type: 'leave-room' }); await b.action({ type: 'leave-room' });
    await a.action({ type: 'create-room', archiveId: archiveA.id });
    await a.action({ type: 'ready', ready: true });
    const command = { type: 'battle', order: { type: 'surrender' } };
    const body = { actionId: 'rejected-waiting-surrender', expectedRevision: a.state.revision, command };
    const rejected = await a.action(command, { actionId: body.actionId, ok: false });
    assert.equal(rejected.status, 409); assert.equal(a.state.revision, body.expectedRevision + 1);
    for (let index = 0; index < 256; index++) {
      const result = await a.action(command, { actionId: `evict-rejection-${index}`, ok: false });
      assert.equal(result.status, 409);
    }
    const saved = JSON.parse(await readFile(f.dataFile, 'utf8')).players.find(player => player.token === sessionA);
    assert.equal(saved.receipts.length, 256);
    assert.equal(saved.receipts.some(receipt => receipt.actionId === body.actionId), false);
    await b.action({ type: 'join-room', code: a.state.room.code, archiveId: archiveB.id });
    await b.action({ type: 'ready', ready: true }); await a.poll();
    assert.equal(a.state.room.phase, 'playing');
    const revision = a.state.revision;
    const replay = await a.request('/api/action', { method: 'POST', body });
    assert.equal(replay.status, 409); assert.match(replay.body.message, /Revision conflict/);
    assert.equal(replay.body.receiptRevision, undefined); assert.equal(replay.body.state.revision, revision);
    assert.equal(replay.body.state.room.phase, 'playing'); assert.equal(replay.body.state.room.battle.winner, null);
    const stored = JSON.parse(await readFile(f.dataFile, 'utf8')).players.find(player => player.token === sessionA);
    assert.equal(stored.revision, revision); assert.equal(stored.receipts.some(receipt => receipt.actionId === body.actionId), false);
    await a.action(command);
    assert.equal(a.state.room.battle.winner, 'b');
  });

  await t.test('terminal result is published only after its command and marker commit together', async () => {
    await readyPair(a, b);
    const command = { type: 'battle', order: { type: 'surrender' } };
    const actionId = 'surrender-after-storage-recovery', expectedRevision = a.state.revision;
    await rename(f.dataFile, `${f.dataFile}.backup`); await mkdir(f.dataFile);
    const unavailable = await a.action(command, { actionId, ok: false });
    assert.equal(unavailable.status, 503); assert.equal(unavailable.body.receiptRevision, undefined);
    assert.equal(a.state.revision, expectedRevision); assert.equal(a.state.room.phase, 'playing');
    assert.equal(a.state.room.battle.winner, null); assert.equal(a.state.room.result, undefined);
    await b.poll(); assert.equal(b.state.room.phase, 'playing'); assert.equal(b.state.room.result, undefined);
    await rm(f.dataFile, { recursive: true }); await rename(`${f.dataFile}.backup`, f.dataFile);
    await a.action(command, { actionId, expectedRevision });
    assert.equal(a.state.revision, expectedRevision + 1);
    assert.deepEqual(a.state.room.result, { winner: 'b', reason: 'surrender' });
    await f.restart();
    a = await serverPlayer(f.base, sessionA); b = await serverPlayer(f.base, sessionB);
    const replay = await a.action(command, { actionId, expectedRevision });
    assert.equal(replay.body.receiptRevision, expectedRevision + 1); assert.equal(a.state.revision, expectedRevision + 1);
    for (const player of [a, b]) {
      assert.equal(player.state.room.battle, null);
      assert.deepEqual(player.state.room.result, { winner: 'b', reason: 'surrender' });
    }
  });

  await t.test('repeated reconnects cannot reset grace and polling does not freeze the opponent', async () => {
    await readyPair(a, b);
    const beginTick = b.state.room.battle.tick;
    for (let cycle = 0; cycle < 2; cycle++) {
      for (let elapsed = 0; elapsed < 30; elapsed += 3) { await f.advance(3); await b.poll(); }
      assert.equal(b.state.room.players.find(member => member.side === 'a').connected, false);
      assert.equal((await a.action({ type: 'battle', order: { type: 'surrender' } }, { ok: false })).status, 409);
      await a.poll(); assert.equal(a.state.room.phase, 'playing');
    }
    for (let elapsed = 0; elapsed < 18; elapsed += 3) { await f.advance(3); await b.poll(); }
    assert.equal(b.state.room.phase, 'ended'); assert.equal(b.state.room.battle.winner, 'b');
    assert.equal(b.state.room.battle.reason, 'disconnect'); assert.ok(b.state.room.battle.tick > beginTick);
    await a.poll(); assert.equal(a.state.room.battle.winner, 'b');
    const endedTick = a.state.room.battle.tick;
    await f.advance(100); await a.poll(); assert.equal(a.state.room.battle.tick, endedTick);
    await readyPair(a, b);
    // No HTTP poll and no manual step: prove the actual 1s authority interval settles.
    f.jump(66);
    await wait(1150);
    const timedStore = JSON.parse(await readFile(f.dataFile, 'utf8'));
    assert.equal(timedStore.players.find(player => player.token === sessionA).room.reason, 'both-disconnected');
    await a.poll(); await b.poll();
    assert.equal(a.state.room.battle.winner, 'draw'); assert.equal(a.state.room.battle.reason, 'both-disconnected');
    assert.deepEqual(a.state.room.result, { winner: 'draw', reason: 'both-disconnected' });
    await f.restart();
    a = await serverPlayer(f.base, sessionA); b = await serverPlayer(f.base, sessionB);
    for (const player of [a, b]) {
      assert.equal(player.state.room.battle, null);
      assert.deepEqual(player.state.room.result, { winner: 'draw', reason: 'both-disconnected' });
    }
    await readyPair(a, b);
    await a.action({ type: 'battle', order: { type: 'surrender' } }); await b.poll();
    assert.equal(a.state.room.battle.winner, 'b'); assert.equal(b.state.room.battle.reason, 'surrender');
    assert.equal((await a.action({ type: 'battle', order: { type: 'surrender' } }, { ok: false })).status, 409);
  });

  // From 057: the page says of a room that is not lost in a restart and has neither a battle nor a result that no match began in it
  // (ShanheGame.ts): this is what it stands on.
  await t.test('a room that ends before a match begins has neither a battle nor a result, before and after a restart', async () => {
    await a.action({ type: 'leave-room' }); await b.action({ type: 'leave-room' });
    await a.action({ type: 'create-room', archiveId: archiveA.id });
    assert.equal(a.state.room.phase, 'waiting'); assert.equal(a.state.room.battle, null); assert.equal(a.state.room.result, undefined);
    f.jump(66);
    await wait(1150);
    await a.poll();
    assert.deepEqual([a.state.room.phase, a.state.room.reason, a.state.room.battle, a.state.room.result], ['ended', 'both-disconnected', null, undefined]);
    const saved = JSON.parse(await readFile(f.dataFile, 'utf8')).players.find(player => player.token === sessionA).room;
    assert.deepEqual([saved.phase, saved.reason, saved.result], ['ended', 'both-disconnected', undefined]);
    await f.restart();
    a = await serverPlayer(f.base, sessionA); b = await serverPlayer(f.base, sessionB);
    assert.deepEqual([a.state.room.phase, a.state.room.reason, a.state.room.battle, a.state.room.result], ['ended', 'both-disconnected', null, undefined]);
    assert.equal(b.state.room, null);
  });

  await t.test('two sides that only ask for the view once a second are heard the whole time, and a side that stops keeps the whole of its grace', async () => {
    await readyPair(a, b);
    // No order from either side for two and a half minutes: only what a page does once a second,
    // frames or no frames. Each side is heard from the other's all along, and nobody's grace runs.
    for (let elapsed = 1; elapsed <= 150; elapsed++) {
      await f.advance(1); await a.poll(); await b.poll();
      if (elapsed % 30 === 0) assert.deepEqual([a.state.room.phase, ...[a, b].map(player => player.state.room.players.map(member => member.connected))], ['playing', [true, true], [true, true]], `${elapsed}s on`);
    }
    // Then one side falls silent while the other keeps asking: taken for gone after five seconds, and lost
    // a minute after that — not sooner, for its grace is whole — to the side that stayed.
    let ended = 0;
    for (let elapsed = 3; elapsed <= 90 && !ended; elapsed += 3) {
      await f.advance(3); await b.poll();
      if (b.state.room.phase === 'ended') ended = elapsed;
      else {
        assert.equal(b.state.room.players.find(member => member.side === 'a').connected, elapsed < 6, `${elapsed}s of silence`);
        assert.equal(b.state.room.players.find(member => member.side === 'b').connected, true, `${elapsed}s: the side that asks is heard`);
      }
    }
    assert.deepEqual([ended, b.state.room.phase, b.state.room.battle.winner, b.state.room.battle.reason], [66, 'ended', 'b', 'disconnect'], 'lost a minute after its five seconds, not before');
  });
  await t.test('restart restores campaigns, sessions, drafts and receipts; active matches are interrupted, never awarded', async () => {
    await readyPair(a, b);
    const revision = a.state.revision;
    const draft = a.state.loadouts;
    await f.restart();
    a = await serverPlayer(f.base, sessionA); b = await serverPlayer(f.base, sessionB);
    assert.equal(a.state.revision, revision); assert.deepEqual(a.state.loadouts, draft);
    assert.deepEqual(a.state.archives[0], archiveA); assert.deepEqual(b.state.archives[0], archiveB);
    assert.equal(a.state.room.phase, 'ended'); assert.equal(a.state.room.battle, null); assert.equal(a.state.room.reason, 'server restart');
    assert.equal(a.state.room.result, undefined); assert.equal(b.state.room.result, undefined);
    await a.action({ type: 'leave-room' });
    const oldArchive = a.state.archives[0];
    const id = 'new-preserving-archive'; const expectedRevision = a.state.revision;
    await a.action({ type: 'campaign', action: 'new' }, { actionId: id });
    assert.equal(a.state.campaign.won, false); assert.deepEqual(a.state.archives[0], oldArchive);
    await f.restart(); a = await serverPlayer(f.base, sessionA);
    const response = await a.action({ type: 'campaign', action: 'new' }, { actionId: id, expectedRevision });
    assert.equal(response.body.receiptRevision, expectedRevision + 1);
    assert.equal(a.state.revision, expectedRevision + 1); assert.deepEqual(a.state.archives[0], oldArchive);
    const saved = JSON.parse(await readFile(f.dataFile, 'utf8'));
    assert.ok(saved.players.every(player => player.receipts.length <= 256));
  });
});

test('an identity a browser gives back is removed for good; one that was used is kept', async t => {
  const f = await fixture(t, { maxSessions: 2 });
  const create = () => raw(f.base, '/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  const giveBack = (token, body = '') => raw(f.base, '/api/session', { method: 'DELETE',
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-length': String(Buffer.byteLength(body)) } : {}) }, body });
  const opens = async token => (await raw(f.base, '/api/state', { headers: { authorization: `Bearer ${token}` } })).status;
  const a = await serverPlayer(f.base), b = await serverPlayer(f.base);
  assert.equal((await create()).status, 503, 'both places are taken');
  // Only the bearer of the identity itself, and no body.
  assert.equal((await giveBack('')).status, 401);
  assert.equal((await giveBack('f'.repeat(64))).status, 401, 'a bearer the server never issued');
  assert.equal((await giveBack(b.token, '{}')).status, 413);
  for (const [path, method] of [['/api/session', 'GET'], ['/api/session', 'PUT'], ['/api/state', 'DELETE'], ['/api/action', 'DELETE']]) {
    assert.equal((await raw(f.base, path, { method, headers: { authorization: `Bearer ${b.token}` } })).status, 404, `${method} ${path}`);
  }
  // An identity that never carried a command is taken back, and only once.
  const answered = await giveBack(b.token);
  assert.equal(answered.status, 200); assert.deepEqual(JSON.parse(answered.text), { ok: true });
  assert.equal((await giveBack(b.token)).status, 401, 'it is gone the second time');
  assert.equal(await opens(b.token), 401);
  assert.equal(await opens(a.token), 200, 'the other identity is untouched');
  const c = await serverPlayer(f.base);
  assert.equal((await create()).status, 503, 'the place was used again');
  await giveBack(a.token);
  const d = await serverPlayer(f.base);
  // A command refused before it was carried is not use; one the rules refused is.
  assert.equal((await d.action({ type: 'campaign', action: 'recruit', id: 'militia', count: -1 }, { ok: false })).status, 400);
  await d.poll(); assert.equal(d.state.revision, 0);
  assert.equal((await giveBack(d.token)).status, 200);
  const e = await serverPlayer(f.base);
  assert.equal((await e.action({ type: 'create-room', archiveId: 'local:invented' }, { ok: false })).status, 403);
  await e.poll(); assert.equal(e.state.revision, 1);
  const kept = await giveBack(e.token);
  assert.equal(kept.status, 409); assert.equal(JSON.parse(kept.text).message, 'Only an identity that was never used can be given back');
  assert.equal(await opens(e.token), 200, 'a refused request does not take the identity away');
  assert.equal(await e.poll().then(state => state.revision), 1);
  await c.action({ type: 'campaign', action: 'day' });
  assert.equal((await giveBack(c.token)).status, 409);
  // On disk as well as in memory.
  await f.restart();
  for (const gone of [a.token, b.token, d.token]) assert.equal(await opens(gone), 401);
  for (const kept of [c.token, e.token]) assert.equal(await opens(kept), 200);
  assert.equal((await create()).status, 503, 'two identities are stored');
  assert.equal((await giveBack(e.token)).status, 409);
});

test('strict HTTP inputs, origins, limits and safe same-origin Cocos hosting', async t => {
  const root = await mkdtemp(join(tmpdir(), 'shanhe-web-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'index.html'), '<!doctype html><title>local test</title>');
  await writeFile(join(root, 'game.js'), 'export const local=true;');
  await writeFile(join(root, 'config.json'), '{}'); await writeFile(join(root, 'game.wasm'), Buffer.from([0, 97, 115, 109]));
  await writeFile(join(root, 'icon.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])); // a home-screen icon's signature (from 051)
  await mkdir(join(root, 'directory')); await writeFile(join(root, '.private'), 'hidden');
  const f = await fixture(t, { webRoot: root, maxSessions: 2, actionRateLimit: 2 });
  const a = await serverPlayer(f.base), b = await serverPlayer(f.base);
  await symlink(f.dataFile, join(root, 'escape.json'));
  assert.equal((await a.request('/api/session', { method: 'POST', body: {} })).status, 503);
  assert.equal((await a.request('/api/state', { headers: { origin: f.base } })).status, 200);
  for (const origin of ['null', 'https://127.0.0.1', 'http://localhost', `${f.base}.evil.invalid`]) {
    assert.equal((await a.request('/api/state', { headers: { origin } })).status, 403);
  }
  assert.equal((await raw(f.base, '/api/state', { headers: { host: 'evil.invalid', authorization: `Bearer ${a.token}` } })).status, 403);
  for (const path of ['/../private/state.json', '/%2e%2e/private/state.json', '/escape.json', '/.private', '/directory', '/%5c..%5cprivate']) {
    const result = await raw(f.base, path); assert.ok([403, 404].includes(result.status), `${path}: ${result.status}`);
    assert.equal(result.text.includes(a.token), false);
  }
  for (const [path, mime] of [['/', 'text/html'], ['/game.js', 'text/javascript'], ['/config.json', 'application/json'], ['/game.wasm', 'application/wasm'], ['/icon.png', 'image/png']]) {
    const result = await raw(f.base, path); assert.equal(result.status, 200); assert.ok(result.headers['content-type'].startsWith(mime));
    assert.equal(result.headers['access-control-allow-origin'], undefined);
  }
  assert.equal((await raw(f.base, '/game.js', { method: 'HEAD' })).text, '');
  assert.equal((await raw(f.base, '/game.js', { method: 'POST' })).status, 405);
  const auth = { authorization: `Bearer ${a.token}`, 'content-type': 'application/json' };
  for (const body of ['{"__proto__":{"polluted":true}}', '{"constructor":{}}', '{', '[]',
    JSON.stringify({ actionId: 'bad', expectedRevision: 0, command: { type: 'campaign', action: 'recruit', id: 'militia', count: 1.5 } })]) {
    assert.equal((await raw(f.base, '/api/action', { method: 'POST', headers: auth, body })).status, 400);
  }
  assert.equal({}.polluted, undefined);
  assert.equal((await raw(f.base, '/api/action', { method: 'POST', headers: auth, body: JSON.stringify({ large: 'x'.repeat(65536) }) })).status, 413);
  assert.equal((await raw(f.base, '/api/action', { method: 'POST', headers: { authorization: `Bearer ${a.token}` }, body: '{}' })).status, 415);
  const revision = a.state.revision;
  const commands = ['parallel-a', 'parallel-b'].map(actionId => a.request('/api/action', { method: 'POST', body: {
    actionId, expectedRevision: revision, command: { type: 'campaign', action: 'day' },
  } }));
  assert.deepEqual((await Promise.all(commands)).map(result => result.status).sort(), [200, 409]);
  await a.poll(); await a.action({ type: 'campaign', action: 'day' });
  const rateRevision = a.state.revision;
  const limited = await a.action({ type: 'campaign', action: 'day' }, { ok: false });
  assert.equal(limited.status, 429); assert.equal(limited.body.receiptRevision, undefined);
  assert.equal(a.state.revision, rateRevision);
  await b.action({ type: 'campaign', action: 'day' });
});

test('HTTP parser keeps native timeout/overflow status and closes without leaking diagnostics', async t => {
  const f = await fixture(t);
  async function parserReply(payload, timeout = false) {
    let serverSocket;
    const connected = new Promise(resolve => f.app.server.once('connection', socket => { serverSocket = socket; resolve(); }));
    const url = new URL(f.base);
    const client = createConnection({ host:url.hostname, port:Number(url.port) });
    t.after(() => client.destroy());
    const received = new Promise((resolve,reject) => {
      let text='';client.setEncoding('utf8');client.setTimeout(3000,()=>{client.destroy();reject(new Error('parser did not close'));});
      client.on('data',chunk=>{text+=chunk;});client.on('error',reject);client.on('end',()=>resolve(text));
    });
    await connected;
    if(timeout) {
      // Exercise the actual socket error route without a 30s connection sweep.
      const error = new Error('private diagnostic path and secret must not escape');
      error.code='ERR_HTTP_REQUEST_TIMEOUT';serverSocket.emit('error',error);
    } else client.write(payload);
    return received;
  }
  const timeout = await parserReply('',true);
  assert.match(timeout,/^HTTP\/1\.1 408 /);
  assert.equal(timeout.includes('private'),false);
  assert.match(await parserReply('GET / HTTP/1.1\r\nHost: localhost\r\nX-Large: '+'x'.repeat(17000)+'\r\n\r\n'),/^HTTP\/1\.1 431 /);
  assert.match(await parserReply('INVALID REQUEST\r\n\r\n'),/^HTTP\/1\.1 400 /);
  const player=await serverPlayer(f.base);assert.equal(player.state.campaign.day,1,'server remains usable');
});

test('failed atomic persistence never publishes memory or succeeds, and retry commits once', async t => {
  const f = await fixture(t); const a = await serverPlayer(f.base);
  const original = await readFile(f.dataFile, 'utf8');
  const before = structuredClone(a.state);
  await rename(f.dataFile, `${f.dataFile}.backup`); await mkdir(f.dataFile);
  const actionId = 'retry-after-disk-failure';
  const result = await a.action({ type: 'campaign', action: 'day' }, { actionId, ok: false });
  assert.equal(result.status, 503); await a.poll(); assert.deepEqual(a.state, before);
  await rm(f.dataFile, { recursive: true }); await rename(`${f.dataFile}.backup`, f.dataFile);
  assert.equal(await readFile(f.dataFile, 'utf8'), original);
  await a.action({ type: 'campaign', action: 'day' }, { actionId });
  assert.equal(a.state.campaign.day, before.campaign.day + 1);
  await f.restart(); const reloaded = await serverPlayer(f.base, a.token);
  assert.equal(reloaded.state.campaign.day, before.campaign.day + 1);
});

test('semantic rejections consume a revision only after persistence and remain idempotent after restart', async t => {
  const f = await fixture(t); let a = await serverPlayer(f.base);
  const command = { type: 'leave-room' }, actionId = 'persist-rejected-leave';
  const before = structuredClone(a.state), expectedRevision = before.revision;
  await rename(f.dataFile, `${f.dataFile}.backup`); await mkdir(f.dataFile);
  const unavailable = await a.action(command, { actionId, ok: false });
  assert.equal(unavailable.status, 503); assert.equal(unavailable.body.receiptRevision, undefined);
  assert.deepEqual(a.state, before);
  await rm(f.dataFile, { recursive: true }); await rename(`${f.dataFile}.backup`, f.dataFile);
  const rejected = await a.action(command, { actionId, expectedRevision, ok: false });
  assert.equal(rejected.status, 409); assert.equal(rejected.body.receiptRevision, expectedRevision + 1);
  assert.deepEqual(a.state.campaign, before.campaign);
  await f.restart(); a = await serverPlayer(f.base, a.token);
  const replay = await a.action(command, { actionId, expectedRevision, ok: false });
  assert.equal(replay.status, 409); assert.equal(replay.body.message, rejected.body.message);
  assert.equal(replay.body.receiptRevision, expectedRevision + 1); assert.equal(a.state.revision, expectedRevision + 1);
});

test('terminal marker validation accepts legacy records and rejects malformed or nonterminal results', async t => {
  const f = await fixture(t); const a = await serverPlayer(f.base); await f.app.close();
  const saved = JSON.parse(await readFile(f.dataFile, 'utf8'));
  const marker = { code: 'ABCDEF', side: 'a', phase: 'ended', players: [{ side: 'a', ready: true }, { side: 'b', ready: true }], reason: 'surrender' };
  for (const room of [marker, { ...marker, result: { winner: 'b', reason: 'surrender' } }, { ...marker, phase: 'playing', reason: '' }]) {
    saved.players[0].room = room;
    await writeFile(f.dataFile, JSON.stringify(saved)); await f.start();
    const reloaded = await serverPlayer(f.base, a.token);
    assert.equal(reloaded.state.room.phase, 'ended'); assert.equal(reloaded.state.room.battle, null);
    assert.deepEqual(reloaded.state.room.result, room.result);
    assert.equal(reloaded.state.room.reason, room.phase === 'playing' ? 'server restart' : room.reason);
    await f.app.close();
  }
  for (const room of [
    { ...marker, result: null },
    { ...marker, result: { winner: 'unknown', reason: 'surrender' } },
    { ...marker, result: { winner: 'b', reason: 'score' } },
    { ...marker, result: { winner: 'b', reason: 'surrender', hidden: {} } },
    { ...marker, phase: 'playing', result: { winner: 'b', reason: 'surrender' } },
    { ...marker, phase: 'waiting', result: { winner: 'b', reason: 'surrender' } },
    { ...marker, reason: '', result: { winner: 'b', reason: '' } },
  ]) {
    saved.players[0].room = room;
    const bytes = JSON.stringify(saved); await writeFile(f.dataFile, bytes);
    await assert.rejects(createGameServer({ dataFile: f.dataFile, autoTick: false }), /invalid or unreadable/);
    assert.equal(await readFile(f.dataFile, 'utf8'), bytes);
  }
});

test('invalid persistent JSON/schema/state fails closed and preserves the exact existing bytes', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'shanhe-bad-store-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const dataFile = join(directory, 'state.json');
  for (const bytes of ['{not-json', '{"version":999,"players":[]}', '{"version":1,"players":[],"extra":true}', '{"version":1,"players":[{"id":"forged"}]}', '{"version":1,"players":[],"__proto__":{}}']) {
    await writeFile(dataFile, bytes);
    await assert.rejects(createGameServer({ dataFile, autoTick: false }), /invalid or unreadable/);
    assert.equal(await readFile(dataFile, 'utf8'), bytes);
  }
  const f = await fixture(t); await serverPlayer(f.base); await f.app.close();
  const saved = JSON.parse(await readFile(f.dataFile, 'utf8'));
  const extra = structuredClone(saved); extra.players[0].campaign.unrecognizedFutureField = true;
  for (const bad of [extra, { ...saved, players: [{ ...saved.players[0], campaign: { ...saved.players[0].campaign,
    resources: { ...saved.players[0].campaign.resources, food: 9999999 } } }] }]) {
    const badState = JSON.stringify(bad); await writeFile(f.dataFile, badState);
    await assert.rejects(createGameServer({ dataFile: f.dataFile, autoTick: false }), /invalid or unreadable/);
    assert.equal(await readFile(f.dataFile, 'utf8'), badState);
  }
});

test('default authority close releases the HTTP listener and interval', async t => {
  const f = await fixture(t, { autoTick: true, clock: Date.now });
  const a = await serverPlayer(f.base);
  await a.action({ type: 'campaign', action: 'day' });
  await f.app.close();
  assert.equal(f.app.server.listening, false);
});
