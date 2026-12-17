import { createServer } from 'node:http';
import { randomBytes, randomInt, createHash } from 'node:crypto';
import { realpath, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { newGame, build, recruit, endDay, pacify, choosePolicy, restoreCheckpoint, attack } from '../assets/Rules.ts';
import { sealArchive, emptyLoadout, validateLoadout, assessLoadout } from '../assets/Archives.ts';
import { createBattle, submitOrder, advanceBattle, getBattleView, endBattle } from '../assets/Battle.ts';
import { openStore, MAX_ARCHIVES, RECEIPT_LIMIT } from './store.mjs';
import { demand, fields, actionSchema, canonical, HttpError, integer } from './validation.mjs';
import { json, requestPath, bodyJson, staticFile, within } from './http.mjs';

const randomId = () => randomBytes(16).toString('hex');
const roomCode = () => Array.from({ length: 6 }, () => String.fromCharCode(65 + randomInt(26))).join('');
const other = side => side === 'a' ? 'b' : 'a';
const success = message => ({ ok: true, message });

/** Local anonymous demo authority, not an account service or production verification.
 * Test-only knobs are constructor options, never HTTP endpoints or browser commands.
 * Revision sequences persisted command outcomes, while battle.tick sequences the clock.
 */
export async function createGameServer({ dataFile, webRoot, host = '127.0.0.1', port = 43146,
  maxSessions = 64, maxRooms = 32, actionRateLimit = 600, sessionRateLimit = 20,
  rateWindowMs = 60000, heartbeatMs = 5000, disconnectGraceMs = 60000,
  clock = Date.now, autoTick = true } = {}) {
  demand(typeof dataFile === 'string' && dataFile.length > 0, 'dataFile is required');
  demand(['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes(host), 'Use a loopback host (or 0.0.0.0 inside an isolated container)');
  integer(port, 0, 65535); integer(maxSessions, 1, 256); integer(maxRooms, 1, 128);
  integer(actionRateLimit, 1, 100000); integer(sessionRateLimit, 1, 10000);
  integer(rateWindowMs, 1, 3600000); integer(heartbeatMs, 1, 60000); integer(disconnectGraceMs, 1, 60000);
  let root = null;
  if (webRoot) {
    root = await realpath(webRoot);
    demand((await stat(root)).isDirectory(), 'webRoot must be a directory');
    const parent = await realpath(resolve(dataFile, '..')).catch(() => resolve(dataFile, '..'));
    demand(!within(root, resolve(dataFile)) && !within(root, parent), 'Keep server data outside the public web root');
  }
  const storage = await openStore(dataFile, maxSessions);
  let store = storage.value;
  let rooms = new Map();
  let lastStep = clock();
  let closed = false;
  let timer;
  let queue = Promise.resolve();
  const rates = new Map();
  const serial = work => {
    const result = queue.then(work);
    queue = result.catch(() => {});
    return result;
  };
  const playerById = (db, id) => db.players.find(player => player.id === id);
  function roomFor(player, registry = rooms) {
    const room = player.room ? registry.get(player.room.code) : null;
    return room?.members.some(member => member.playerId === player.id) ? room : null;
  }
  function connected(member, now) { return now - member.lastSeen <= heartbeatMs; }
  function roomResult(room) {
    return room.battle?.status === 'ended' ? { winner: room.battle.winner, reason: room.battle.reason } : null;
  }
  function view(player, now = clock()) {
    let roomView = null;
    if (player.room) {
      const room = roomFor(player);
      const result = room ? roomResult(room) : player.room.result;
      roomView = room ? { code: room.code, phase: room.phase, side: player.room.side,
        players: room.members.map(member => ({ side: member.side, ready: member.ready, connected: connected(member, now) })),
        battle: room.battle ? getBattleView(room.battle, player.room.side) : null,
        ...(room.reason ? { reason: room.reason } : {}) }
        : { code: player.room.code, phase: 'ended', side: player.room.side,
          players: player.room.players.map(member => ({ ...member, connected: false })), battle: null, reason: player.room.reason || 'server restart' };
      if (result) roomView.result = result;
    }
    return { playerId: player.id, identity: 'localhost-demo', revision: player.revision,
      campaign: player.campaign, archives: player.archives, loadouts: player.loadouts,
      ...(player.selectedArchiveId ? { selectedArchiveId: player.selectedArchiveId } : {}),
      verifiedCampaigns: player.archives.map(archive => archive.campaignId), room: roomView };
  }
  function syncRoom(db, room) {
    const result = roomResult(room);
    for (const member of room.members) {
      const player = playerById(db, member.playerId);
      player.room = { code: room.code, side: member.side, phase: room.phase,
        players: room.members.map(({ side, ready }) => ({ side, ready })), reason: room.reason || '',
        ...(result ? { result } : {}) };
    }
  }
  function finishRoom(room, winner, reason) {
    if (room.phase === 'ended') return;
    if (room.battle) endBattle(room.battle, winner, reason);
    room.phase = 'ended'; room.reason = reason;
  }
  function absorbBattleResult(room) {
    if (room.battle?.status === 'ended') { room.phase = 'ended'; room.reason = room.battle.reason; }
  }
  async function step(now = clock()) {
    demand(Number.isFinite(now) && now >= lastStep, 'Authority clock must be monotonic');
    if (now === lastStep) return;
    const nextRooms = structuredClone(rooms);
    let diskChanged = false;
    for (const room of nextRooms.values()) {
      if (room.phase === 'ended') continue;
      // Charge actual offline time BEFORE any new heartbeat, including repeated reconnects.
      for (const member of room.members) {
        member.offlineMs += Math.max(0, now - Math.max(member.accountedAt, member.lastSeen + heartbeatMs));
        member.accountedAt = now;
      }
      const disconnected = room.members.filter(member => !connected(member, now));
      const exhausted = disconnected.filter(member => member.offlineMs >= disconnectGraceMs);
      if (exhausted.length) {
        const bothGone = disconnected.length === room.members.length;
        finishRoom(room, bothGone ? 'draw' : other(exhausted[0].side), bothGone ? 'both-disconnected' : 'disconnect');
      } else if (room.phase === 'playing') {
        const seconds = Math.floor((now - room.tickAt) / 1000);
        for (let remaining = seconds; remaining > 0 && room.battle.status === 'playing'; remaining -= 60) advanceBattle(room.battle, Math.min(60, remaining));
        room.tickAt += seconds * 1000;
        absorbBattleResult(room);
      }
      if (room.phase === 'ended') diskChanged = true;
    }
    if (diskChanged) {
      const next = structuredClone(store);
      for (const room of nextRooms.values()) syncRoom(next, room);
      await storage.save(next); store = next;
    }
    rooms = nextRooms; lastStep = now;
  }
  function heartbeat(player, now) {
    const room = roomFor(player);
    if (room) room.members.find(member => member.playerId === player.id).lastSeen = now;
  }
  function rate(key, limit, now) {
    let bucket = rates.get(key);
    if (!bucket || now - bucket.start >= rateWindowMs) { bucket = { start: now, count: 0 }; rates.set(key, bucket); }
    demand(++bucket.count <= limit, 'Rate limit exceeded', 429);
  }
  function authenticate(request) {
    const match = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.authorization || '');
    const player = match && store.players.find(entry => entry.token === match[1]);
    demand(player, 'A valid anonymous local bearer session is required', 401);
    return player;
  }
  function ownedArchive(player, id) {
    const archive = player.archives.find(entry => entry.id === id);
    demand(archive, 'Archive does not belong to this player', 403);
    return archive;
  }
  function readyLoadout(player, id) {
    const archive = ownedArchive(player, id);
    const loadout = player.loadouts[id];
    const assessment = assessLoadout(archive, loadout);
    demand(assessment.ready, assessment.reasons.join(' '), 409);
    return { army: loadout.army, resources: loadout.resources, buildings: archive.buildings, policies: archive.policies };
  }
  function detach(db, registry, player) {
    const room = roomFor(player, registry);
    if (room) {
      if (room.phase === 'playing') finishRoom(room, other(player.room.side), 'leave');
      room.members = room.members.filter(member => member.playerId !== player.id);
      syncRoom(db, room);
      if (!room.members.length) registry.delete(room.code);
    }
    player.room = null;
  }
  function apply(db, registry, player, command, now) {
    const room = roomFor(player, registry);
    const member = room?.members.find(entry => entry.playerId === player.id);
    const active = room && room.phase !== 'ended';
    if (command.type === 'campaign' || command.type === 'attack') {
      demand(!active, 'Leave the active room before changing campaign', 409);
      let result;
      if (command.type === 'attack') result = attack(player.campaign, command.siteId, command.tactic);
      else switch (command.action) {
        case 'new':
          demand(player.archives.length < MAX_ARCHIVES, 'Archive limit reached (24); retained archives are not overwritten', 409);
          player.campaign = newGame(randomInt(1, 0x7fffffff)); player.campaignId = randomId(); result = success('New server campaign started'); break;
        case 'build': result = build(player.campaign, command.id); break;
        case 'recruit': result = recruit(player.campaign, command.id, command.count); break;
        case 'day': result = endDay(player.campaign); break;
        case 'pacify': result = pacify(player.campaign, command.id); break;
        case 'policy': result = choosePolicy(player.campaign, command.region, command.policy); break;
        case 'rewind': result = restoreCheckpoint(player.campaign); break;
      }
      if (result.ok && player.campaign.won && !player.archives.some(entry => entry.campaignId === player.campaignId)) {
        demand(player.archives.length < MAX_ARCHIVES, 'Archive capacity reached', 409);
        const archive = sealArchive(player.campaign, player.campaignId);
        player.archives.push(archive); player.loadouts[archive.id] = emptyLoadout(archive); player.selectedArchiveId = archive.id;
      }
      return result;
    }
    switch (command.type) {
      case 'loadout': {
        demand(!active || (room.phase === 'waiting' && !member.ready), 'Loadout is locked after ready', 409);
        const archive = ownedArchive(player, command.archiveId);
        try { player.loadouts[archive.id] = validateLoadout(archive, command.loadout); }
        catch (error) { throw new HttpError(400, error.message); }
        player.selectedArchiveId = archive.id;
        if (active) { member.archiveId = archive.id; syncRoom(db, room); }
        return success('Loadout saved');
      }
      case 'create-room': case 'join-room': {
        demand(!active, 'Already in an active room', 409);
        ownedArchive(player, command.archiveId);
        if (command.type === 'join-room') {
          const target = registry.get(command.code);
          demand(target && target.phase === 'waiting' && target.members.length < 2, 'Room is unavailable or full', 409);
          detach(db, registry, player);
          const side = target.members.some(entry => entry.side === 'a') ? 'b' : 'a';
          target.members.push({ playerId: player.id, archiveId: command.archiveId, side, ready: false, lastSeen: now, accountedAt: now, offlineMs: 0 });
          syncRoom(db, target);
        } else {
          detach(db, registry, player);
          demand(registry.size < maxRooms, 'Room limit reached', 503);
          let code; do { code = roomCode(); } while (registry.has(code));
          const created = { code, phase: 'waiting', reason: '', battle: null, tickAt: now,
            members: [{ playerId: player.id, archiveId: command.archiveId, side: 'a', ready: false, lastSeen: now, accountedAt: now, offlineMs: 0 }] };
          registry.set(code, created); syncRoom(db, created);
        }
        player.selectedArchiveId = command.archiveId;
        return success(command.type === 'create-room' ? 'Room created' : 'Room joined');
      }
      case 'ready': {
        demand(room?.phase === 'waiting' && member, 'No waiting room', 409);
        demand(connected(member, now), 'Reconnect with GET /api/state before sending orders', 409);
        if (command.ready) readyLoadout(player, member.archiveId);
        member.ready = command.ready;
        if (room.members.length === 2 && room.members.every(entry => entry.ready)) {
          demand(room.members.every(entry => connected(entry, now)), 'Both players must be connected to start', 409);
          const input = side => { const entry = room.members.find(entry => entry.side === side); return readyLoadout(playerById(db, entry.playerId), entry.archiveId); };
          room.battle = createBattle(input('a'), input('b')); room.phase = 'playing'; room.tickAt = now;
          // The fixed per-match grace budget starts here; readiness cannot replenish it later.
          for (const entry of room.members) { entry.offlineMs = 0; entry.accountedAt = now; }
        }
        syncRoom(db, room); return success(command.ready ? 'Ready' : 'Not ready');
      }
      case 'leave-room':
        demand(player.room, 'Not in a room', 409); detach(db, registry, player); return success('Room left');
      case 'battle': {
        demand(room?.phase === 'playing' && member, 'No active battle', 409);
        demand(connected(member, now), 'Reconnect with GET /api/state before sending orders', 409);
        const result = submitOrder(room.battle, member.side, command.order);
        absorbBattleResult(room); syncRoom(db, room); return result;
      }
    }
    throw new HttpError(400, 'Unknown command');
  }
  async function action(player, body, now) {
    actionSchema(body);
    const fingerprint = createHash('sha256').update(canonical(body)).digest('hex');
    const cached = player.receipts.find(entry => entry.actionId === body.actionId);
    if (cached) {
      demand(cached.fingerprint === fingerprint, 'actionId was already used with a different payload', 409);
      return { status: cached.status || 200,
        body: { ok: cached.ok, message: cached.message, receiptRevision: cached.revision, state: view(player, now) } };
    }
    demand(body.expectedRevision === player.revision, 'Revision conflict; poll state and send a new actionId', 409);
    rate(player.id, actionRateLimit, now);
    let next = structuredClone(store);
    const nextRooms = structuredClone(rooms);
    let changed = playerById(next, player.id);
    let result, status = 200;
    try { result = apply(next, nextRooms, changed, body.command, now); }
    catch (error) {
      if (!(error instanceof HttpError)) throw error;
      status = error.status; result = { ok: false, message: error.message };
    }
    // Failed rule commands cannot leak partial mutation from a rule implementation.
    if (!result.ok) { next = structuredClone(store); changed = playerById(next, player.id); }
    // Every persisted outcome consumes its revision, including semantic rejection.
    // After receipt eviction, the old expectedRevision still prevents execution.
    changed.revision++;
    changed.receipts.push({ actionId: body.actionId, fingerprint, ok: result.ok, message: result.message, revision: changed.revision,
      ...(status !== 200 ? { status } : {}) });
    if (changed.receipts.length > RECEIPT_LIMIT) changed.receipts.shift();
    await storage.save(next);
    store = next;
    if (result.ok) rooms = nextRooms;
    return { status, body: { ...result, receiptRevision: changed.revision, state: view(changed, now) } };
  }
  const server = createServer({ maxHeaderSize: 16384, requestTimeout: 15000, headersTimeout: 10000 }, async (request, response) => {
    let playerId;
    try {
      const path = requestPath(request);
      if (!path.startsWith('/api/')) { await staticFile(request, response, root, path); return; }
      demand(!closed, 'Server is closing', 503);
      const session = path === '/api/session';
      demand((session && ['POST', 'DELETE'].includes(request.method)) || (path === '/api/state' && request.method === 'GET')
        || (path === '/api/action' && request.method === 'POST'), 'Unknown API route or method', 404);
      // Reject unauthorized requests before spending time parsing their body.
      if (!session || request.method === 'DELETE') playerId = authenticate(request).id;
      const body = request.method === 'POST' ? await bodyJson(request) : null;
      await serial(async () => {
        const now = clock();
        await step(now);
        if (session && request.method === 'DELETE') {
          // A browser gives back an identity it created and did not keep. Only one that never
          // carried a command is taken: whatever a player did is kept.
          demand(!request.headers['content-length'] || request.headers['content-length'] === '0', 'A given back identity request carries no body', 413);
          const player = playerById(store, playerId);
          demand(player, 'A valid anonymous local bearer session is required', 401);
          demand(player.revision === 0, 'Only an identity that was never used can be given back', 409);
          const next = structuredClone(store);
          next.players = next.players.filter(entry => entry.id !== player.id);
          await storage.save(next); store = next;
          json(response, 200, { ok: true });
        } else if (session) {
          fields(body, []); rate('session', sessionRateLimit, now);
          demand(store.players.length < maxSessions, 'Local session capacity reached', 503);
          const next = structuredClone(store);
          const player = { id: `demo_${randomId()}`, token: randomBytes(32).toString('hex'), revision: 0, campaignId: randomId(),
            campaign: newGame(randomInt(1, 0x7fffffff)), archives: [], loadouts: {}, selectedArchiveId: null, receipts: [], room: null };
          next.players.push(player); await storage.save(next); store = next;
          json(response, 201, { token: player.token, playerId: player.id });
        } else {
          const player = playerById(store, playerId);
          if (path === '/api/state') { heartbeat(player, now); json(response, 200, view(player, now)); }
          else { const result = await action(player, body, now); json(response, result.status, result.body); }
        }
      });
    } catch (error) {
      if (response.headersSent) { response.destroy(); return; }
      const status = error instanceof HttpError ? error.status : 503;
      // Never emit exception stacks, disk paths, bearer tokens, or hidden battle data.
      const message = error instanceof HttpError ? error.message : 'Server persistence or authority unavailable; no command success was acknowledged';
      const player = playerId && playerById(store, playerId);
      json(response, status, { ok: false, message, ...(player ? { state: view(player) } : {}) });
    }
  });
  server.maxConnections = 256;
  server.keepAliveTimeout = 5000;
  // Keep Node's native parser handling: 408 for request/header timeouts, 431
  // for oversized headers, 400 for malformed requests, and guarded socket close.
  // A blanket clientError->400 turns idle browser preconnect expiry into a
  // misleading fatal navigation error. Do not log raw packets or credentials.
  async function listen(listenPort = port, listenHost = host) {
    demand(!closed && !server.listening, 'Server is closed or already listening');
    demand(['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes(listenHost), 'Invalid listening host'); integer(listenPort, 0, 65535);
    await new Promise((resolveListen, reject) => {
      server.once('error', reject);
      server.listen(listenPort, listenHost, () => { server.off('error', reject); resolveListen(); });
    });
    if (autoTick) {
      timer = setInterval(() => { serial(() => step()).catch(() => {}); }, 1000);
      timer.unref();
    }
    return server.address();
  }
  async function close() {
    closed = true; clearInterval(timer);
    const shutdown = server.listening ? new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose())) : Promise.resolve();
    server.closeIdleConnections();
    await shutdown; await queue;
  }
  return { server, listen, close, step: () => serial(() => step()) };
}
