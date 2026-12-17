import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NetworkClient, NETWORK_TOKEN_KEY, NETWORK_PENDING_KEY, PENDING_REMINDER } from '../assets/NetworkClient.ts';
import { newGame } from '../assets/Rules.ts';

const player = (revision = 0) => ({ playerId: 'player-a', revision, campaign: newGame(), archives: [], loadouts: {}, room: null, verifiedCampaigns: [], identity: 'localhost-demo' });
const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
function store() {
  const data = new Map(); let queue = Promise.resolve();
  return { data, getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v),
    withSessionLock: work => { const result = queue.then(work); queue = result.catch(() => {}); return result; } };
}

test('session token is saved, sent only as bearer and absent from visible snapshot', async () => {
  const storage = store(), calls = [];
  const client = new NetworkClient(async (path, options) => { calls.push([path, options]); return path === '/api/session' ? response({ token: 't'.repeat(64), playerId: 'player-a' }) : response(player()); }, storage, () => 'action');
  await client.connect();
  assert.equal(storage.getItem(NETWORK_TOKEN_KEY), 't'.repeat(64));
  assert.equal(calls[1][1].headers.Authorization, `Bearer ${'t'.repeat(64)}`);
  assert.equal(JSON.stringify(client.snapshot).includes('t'.repeat(64)), false);
  assert.equal(calls.every(([url]) => !url.includes('t'.repeat(64))), true);
  const copy = client.snapshot; copy.campaign.resources.food = 0;
  assert.notEqual(client.snapshot.campaign.resources.food, 0);
});

test('full local identity capacity is explained without storing a bearer or fetching a campaign', async () => {
  const storage = store(), paths = [];
  const client = new NetworkClient(async path => {
    paths.push(path); return response({ ok: false, message: 'Local session capacity reached' }, 503);
  }, storage, () => 'unused');
  await assert.rejects(client.connect(), /联机身份容量已满.*保留原浏览器数据.*本地练习/);
  assert.deepEqual(paths, ['/api/session']);
  assert.equal(storage.getItem(NETWORK_TOKEN_KEY), null);
  assert.equal(client.snapshot, null);
  await assert.rejects(client.poll(), /尚未连接/);
  await assert.rejects(client.action({ type: 'campaign', action: 'day' }), /尚未连接/);
  assert.deepEqual(paths, ['/api/session']);
});
test('session creation failures distinguish throttling from unknown errors without reflecting server text', async () => {
  for (const [status, message, expected] of [
    [429, 'Rate limit exceeded', /创建身份请求过于频繁/],
    [503, '<untrusted-server-message>', /暂时无法创建联机身份/],
    [503, 'Local session capacity reached extra', /暂时无法创建联机身份/],
    [400, 'Local session capacity reached', /没有可用的联机服务器/],
  ]) {
    const storage = store();
    const client = new NetworkClient(async () => response({ ok: false, message }, status), storage, () => 'unused');
    await assert.rejects(client.connect(), error => {
      assert.match(error.message, expected);
      assert.ok(!error.message.includes(message), 'never reflect an unrecognized server response');
      return true;
    });
    assert.equal(storage.getItem(NETWORK_TOKEN_KEY), null);
  }
});

test('uncertain action retries exact identity and payload, blocks new action until acknowledgement', async () => {
  const storage = store(), bodies = []; let count = 0;
  storage.setItem(NETWORK_TOKEN_KEY, 'a'.repeat(64));
  const client = new NetworkClient(async (path, options) => {
    if (path === '/api/state') return response(player());
    bodies.push(options.body);
    if (count++ === 0) throw new Error('network lost after commit');
    return response({ ok: true, message: '已结算', state: player(1) });
  }, storage, () => 'unique');
  await client.connect();
  await assert.rejects(client.action({ type: 'campaign', action: 'day' }));
  assert.equal(client.hasPending, true);
  // From 056: refused with the client's one sentence of a command whose result is not known.
  await assert.rejects(client.action({ type: 'campaign', action: 'new' }), { message: PENDING_REMINDER });
  const reply = await client.retry();
  assert.equal(reply.ok, true); assert.equal(bodies[0], bodies[1]); assert.equal(client.hasPending, false);
  assert.equal(client.snapshot.revision, 1);
});

test('transient 503 with state cannot erase an uncertain committed action', async () => {
  const storage = store(), bodies = []; let attempt = 0;
  storage.setItem(NETWORK_TOKEN_KEY, 'a'.repeat(64));
  const client = new NetworkClient(async (path, options) => {
    if (path === '/api/state') return response(player());
    bodies.push(options.body);
    if (++attempt === 1) throw new Error('response lost after commit');
    if (attempt === 2) return response({ ok: false, message: 'Authority unavailable', state: player(1) }, 503);
    return response({ ok: true, message: 'Original receipt', receiptRevision: 1, state: player(1) });
  }, storage, () => 'stable-id');
  await client.connect();
  await assert.rejects(client.action({ type: 'campaign', action: 'new' }));
  await assert.rejects(client.retry(), /结果未知/);
  assert.equal(client.hasPending, true);
  await assert.rejects(client.action({ type: 'campaign', action: 'new' }), /上一条/);
  const reply = await client.retry();
  assert.equal(reply.ok, true);
  assert.equal(client.hasPending, false);
  assert.equal(new Set(bodies).size, 1, 'all attempts keep identical id, revision and payload');
  assert.equal(client.snapshot.revision, 1);
});

test('cached semantic 503 with a receipt is definitive, not an endless retry', async () => {
  const storage = store(); storage.setItem(NETWORK_TOKEN_KEY, 'a'.repeat(64));
  const client = new NetworkClient(async path => path === '/api/state' ? response(player()) :
    response({ ok: false, message: 'Room limit reached', receiptRevision: 0, state: player() }, 503), storage, () => 'id');
  await client.connect();
  const reply = await client.action({ type: 'create-room', archiveId: 'local:example' });
  assert.equal(reply.ok, false);
  assert.equal(client.hasPending, false);
});

test('semantic revision conflict consumes pending request and updates state', async () => {
  const storage = store(); storage.setItem(NETWORK_TOKEN_KEY, 'a'.repeat(64));
  const client = new NetworkClient(async path => path === '/api/state' ? response(player()) : response({ ok: false, message: '版本冲突', state: player(2) }, 409), storage, () => 'id');
  await client.connect(); const reply = await client.action({ type: 'campaign', action: 'day' });
  assert.equal(reply.ok, false); assert.equal(client.snapshot.revision, 2); assert.equal(client.hasPending, false);
});

test('invalid existing identity is not silently replaced with a new account', async () => {
  const storage = store(); storage.setItem(NETWORK_TOKEN_KEY, 'old-token'); const paths = [];
  const client = new NetworkClient(async path => { paths.push(path); return response({ message: 'invalid' }, 401); }, storage, () => 'id');
  await assert.rejects(client.connect(), /失效/); assert.deepEqual(paths, ['/api/state']); assert.equal(storage.getItem(NETWORK_TOKEN_KEY), 'old-token');
});

test('overlapping first connections share one durable identity under a session lock', async () => {
  const storage = store(), waiting = []; let created = 0;
  const request = async (path, options) => {
    if (path === '/api/session') {
      const index = ++created;
      return new Promise(resolve => waiting.push(() => resolve(response({ token: String(index).repeat(64) }))));
    }
    return response({ ...player(), playerId: options.headers.Authorization });
  };
  const first = new NetworkClient(request, storage, () => 'first');
  const second = new NetworkClient(request, storage, () => 'second');
  const a = first.connect(), b = second.connect();
  await Promise.resolve();
  assert.equal(waiting.length, 1, 'second creation must wait for the shared lock');
  waiting[0](); await Promise.all([a, b]);
  assert.equal(first.snapshot.playerId, second.snapshot.playerId);
  const reloaded = new NetworkClient(request, storage, () => 'reload');
  await reloaded.connect();
  assert.equal(reloaded.snapshot.playerId, first.snapshot.playerId);
  assert.equal(created, 1);
});

test('first connection requires a cross-tab lock but existing identities remain usable', async () => {
  const storage = store(); delete storage.withSessionLock; let calls = 0;
  const client = new NetworkClient(async () => { calls++; return response(player()); }, storage, () => 'id');
  await assert.rejects(client.connect(), /安全.*身份/);
  assert.equal(calls, 0, 'no unsafely created identity');
  storage.setItem(NETWORK_TOKEN_KEY, 'a'.repeat(64));
  await client.connect();
  assert.equal(client.snapshot.playerId, 'player-a');
});

test('a late session response cannot overwrite an identity already persisted', async () => {
  const storage = store(); let header;
  const client = new NetworkClient(async (path, options) => {
    if (path === '/api/session') {
      storage.setItem(NETWORK_TOKEN_KEY, 'b'.repeat(64));
      return response({ token: 'a'.repeat(64) });
    }
    header = options.headers.Authorization; return response(player());
  }, storage, () => 'id');
  await client.connect();
  assert.equal(storage.getItem(NETWORK_TOKEN_KEY), 'b'.repeat(64));
  assert.equal(header, `Bearer ${'b'.repeat(64)}`);
});

test('unsavable session does not silently start a long volatile campaign', async () => {
  let calls = 0;
  const client = new NetworkClient(async () => { calls++; return response({ token: 'a'.repeat(64), playerId: 'player-a' }); }, { getItem: () => null, setItem: () => { throw new Error('storage unavailable'); }, withSessionLock: work => work() }, () => 'id');
  await assert.rejects(client.connect()); assert.equal(calls, 1); assert.equal(client.snapshot, null);
});

test('silent session storage loss cannot publish an unsaved identity', async t => {
  for (const mode of ['ignored-write', 'changed-write', 'unreadable-after-write']) {
    await t.test(mode, async () => {
      let wrote = false;
      const paths = [];
      const storage = {
        getItem() {
          if (!wrote) return null;
          if (mode === 'unreadable-after-write') throw new Error('storage unavailable');
          return mode === 'changed-write' ? 'different-value' : null;
        },
        setItem() { wrote = true; },
        withSessionLock: work => work(),
      };
      const client = new NetworkClient(async path => {
        paths.push(path);
        return path === '/api/session' ? response({ token: 'a'.repeat(64) }) : response(player());
      }, storage, () => 'id');
      await assert.rejects(client.connect());
      assert.deepEqual(paths, ['/api/session'], 'no campaign fetched with an unsaved token');
      assert.equal(client.snapshot, null);
      await assert.rejects(client.poll(), /尚未连接/);
      await assert.rejects(client.action({ type: 'campaign', action: 'day' }), /尚未连接/);
      assert.deepEqual(paths, ['/api/session'], 'no progression allowed after failed identity persistence');
    });
  }
});

test('late same-revision poll cannot rewind a newer battle snapshot', async () => {
  const storage = store(); storage.setItem(NETWORK_TOKEN_KEY, 'a'.repeat(64));
  let calls = 0, firstResolve;
  const client = new NetworkClient(async () => {
    calls++;
    if (calls === 1) return response(player());
    if (calls === 2) return new Promise(resolve => { firstResolve = resolve; });
    return response({ ...player(), room: { code:'ABCDEF', phase:'playing', side:'a', players:[], battle:{tick:20} } });
  }, storage, () => 'id');
  await client.connect();
  const oldPoll = client.poll();
  await client.poll();
  firstResolve(response({ ...player(), room: { code:'ABCDEF', phase:'playing', side:'a', players:[], battle:{tick:10} } }));
  await oldPoll;
  assert.equal(client.snapshot.room.battle.tick,20);
});

test('unknown action survives reload with original id/body and never retries automatically', async () => {
  const tokens = store(), journal = store(), bodies = [];
  tokens.setItem(NETWORK_TOKEN_KEY, 'a'.repeat(64));
  let committed = false;
  const request = async (path, options) => {
    if (path === '/api/state') return response(player(committed ? 1 : 0));
    bodies.push(options.body);
    assert.ok(journal.getItem(NETWORK_PENDING_KEY), 'journal written before sending');
    if (!committed) { committed = true; throw new Error('lost response'); }
    return response({ ok: true, message: 'original receipt', receiptRevision: 1, state: player(1) });
  };
  const first = new NetworkClient(request, tokens, () => 'first-id', journal);
  await first.connect(); await assert.rejects(first.action({ type:'campaign', action:'day' }));
  const raw = journal.getItem(NETWORK_PENDING_KEY);
  assert.equal(raw.includes('a'.repeat(64)), false, 'journal never copies bearer');
  const reloaded = new NetworkClient(request, tokens, () => 'different-id', journal);
  await reloaded.connect();
  assert.equal(reloaded.hasPending, true); assert.equal(bodies.length, 1, 'reload does not execute');
  await assert.rejects(reloaded.action({ type:'campaign', action:'new' }), /上一条/);
  await reloaded.retry();
  assert.equal(bodies[0], bodies[1]); assert.equal(reloaded.hasPending, false);
  const after = new NetworkClient(request, tokens, () => 'third-id', journal);
  await after.connect(); assert.equal(after.hasPending, false);
});

test('journal write failure prevents sending; acknowledgement cleanup failure preserves retry', async () => {
  const tokens = store(), data = store(); tokens.setItem(NETWORK_TOKEN_KEY, 'a'.repeat(64));
  let fail = true, sent = 0;
  const journal = { getItem:key => data.getItem(key), setItem:(key,value) => { if (fail) throw new Error('quota'); data.setItem(key,value); } };
  const client = new NetworkClient(async path => {
    if (path === '/api/state') return response(player());
    sent++; fail = true;
    return response({ ok:true, message:'saved', receiptRevision:1, state:player(1) });
  }, tokens, () => 'id', journal);
  await client.connect();
  await assert.rejects(client.action({ type:'campaign', action:'day' }), /安全保存/);
  assert.equal(sent,0); assert.equal(client.hasPending,false);
  fail=false;
  await assert.rejects(client.action({ type:'campaign', action:'day' }), /安全保存/);
  assert.equal(sent,1); assert.equal(client.hasPending,true);
  const raw=data.getItem(NETWORK_PENDING_KEY); assert.ok(raw);
  const reloaded=new NetworkClient(async path => path==='/api/state' ? response(player(1)) :
    response({ok:true,message:'cached',receiptRevision:1,state:player(1)}),tokens,()=> 'reload',journal);
  fail=false; await reloaded.connect(); await reloaded.retry();
  assert.equal(reloaded.hasPending,false); assert.equal(data.getItem(NETWORK_PENDING_KEY),'');
});

test('silent initial journal write is detected before HTTP submission', async () => {
  const tokens=store();tokens.setItem(NETWORK_TOKEN_KEY,'a'.repeat(64));let sends=0;
  const journal={getItem:()=>null,setItem:()=>{}};
  const client=new NetworkClient(async path=>{if(path!=='/api/state')sends++;return response(player());},tokens,()=> 'id',journal);
  await client.connect();await assert.rejects(client.action({type:'campaign',action:'day'}));
  assert.equal(sends,0);
});

test('silently ignored acknowledgement cleanup keeps the exact command retryable', async () => {
  const tokens=store(),data=store();tokens.setItem(NETWORK_TOKEN_KEY,'a'.repeat(64));
  const bodies=[];let ignoreCleanup=true;
  const journal={getItem:key=>data.getItem(key),setItem:(key,value)=>{if(value===''&&ignoreCleanup)return;data.setItem(key,value);}};
  const request=async (path,options)=>{
    if(path==='/api/state')return response(player(bodies.length?1:0));
    bodies.push(options.body);
    return response({ok:true,message:'saved',receiptRevision:1,state:player(1)});
  };
  const client=new NetworkClient(request,tokens,()=> 'original',journal);
  await client.connect();
  await assert.rejects(client.action({type:'campaign',action:'day'}),/安全保存/);
  assert.equal(client.hasPending,true);
  const raw=data.getItem(NETWORK_PENDING_KEY);assert.ok(raw);
  await assert.rejects(client.action({type:'campaign',action:'new'}),/上一条/);
  assert.equal(bodies.length,1);
  ignoreCleanup=false;
  await client.retry();
  assert.equal(new Set(bodies).size,1,'only the original request can be retried');
  assert.equal(client.hasPending,false);assert.equal(data.getItem(NETWORK_PENDING_KEY),'');
  assert.equal(client.snapshot.revision,1);
});

test('invalid, foreign and changed pending records are preserved and block new sends', async () => {
  const tokens=store(); tokens.setItem(NETWORK_TOKEN_KEY,'a'.repeat(64));
  const valid={version:1,playerId:'player-a',request:{actionId:'once',expectedRevision:0,command:{type:'campaign',action:'day'}}};
  for (const raw of ['{broken',JSON.stringify({...valid,version:99}),JSON.stringify({...valid,playerId:'other'}),
    JSON.stringify({...valid,request:{...valid.request,expectedRevision:-1}}),JSON.stringify({...valid,unexpected:true}),'x'.repeat(64001)]) {
    const journal=store();journal.setItem(NETWORK_PENDING_KEY,raw);let sends=0;
    const client=new NetworkClient(async path => { if(path!='/api/state')sends++;return response(player()); },tokens,()=> 'id',journal);
    await assert.rejects(client.connect(),/安全恢复/);
    await assert.rejects(client.action({type:'campaign',action:'day'}),/安全保存/);
    assert.equal(journal.getItem(NETWORK_PENDING_KEY),raw);assert.equal(sends,0);
  }
  const journal=store();let sends=0;
  const client=new NetworkClient(async path=>{if(path!='/api/state')sends++;return response(player());},tokens,()=> 'id',journal);
  await client.connect();journal.setItem(NETWORK_PENDING_KEY,JSON.stringify(valid));
  await assert.rejects(client.action({type:'campaign',action:'day'}),/安全保存/);assert.equal(sends,0);
});

test('changed journal blocks stale in-memory retry and separate tabs keep independent pending commands', async () => {
  const tokens=store();tokens.setItem(NETWORK_TOKEN_KEY,'a'.repeat(64));
  const firstJournal=store(), secondJournal=store();let sends=0;
  const request=async path=>{if(path==='/api/state')return response(player());sends++;throw new Error('offline');};
  const first=new NetworkClient(request,tokens,()=> 'first',firstJournal);
  const second=new NetworkClient(request,tokens,()=> 'second',secondJournal);
  await first.connect();await second.connect();
  await assert.rejects(first.action({type:'campaign',action:'day'}));
  assert.equal(second.hasPending,false);assert.equal(secondJournal.getItem(NETWORK_PENDING_KEY),null);
  await assert.rejects(second.action({type:'campaign',action:'build',id:'farm'}));
  assert.notEqual(firstJournal.getItem(NETWORK_PENDING_KEY),secondJournal.getItem(NETWORK_PENDING_KEY));
  firstJournal.setItem(NETWORK_PENDING_KEY,'changed-by-another-client');
  await assert.rejects(first.retry(),/记录已变化/);assert.equal(sends,2);assert.equal(first.hasPending,true);
});

test('auth/schema rejection without state clears pending while malformed success stays uncertain', async () => {
  const storage = store(); storage.setItem(NETWORK_TOKEN_KEY, 'a'.repeat(64)); let mode = 'reject';
  const client = new NetworkClient(async path => path === '/api/state' ? response(player()) : mode === 'reject' ? response({ ok: false, message: '身份失效' }, 401) : response({ ok: true, message: 'missing state' }), storage, () => 'id');
  await client.connect(); await assert.rejects(client.action({ type: 'campaign', action: 'day' }), /身份失效/); assert.equal(client.hasPending, false);
  mode = 'broken'; await assert.rejects(client.action({ type: 'campaign', action: 'day' }), /回执不完整/); assert.equal(client.hasPending, true);
});
test('an identity created while another tab stored one is given back, whatever the server answers', async () => {
  for (const answer of [() => response({ ok: true }), () => response({ ok: false, message: 'refused' }, 409), () => { throw new Error('offline'); }]) {
    const storage = store(), calls = [];
    const client = new NetworkClient(async (path, options) => {
      calls.push([path, options.method, options.headers.Authorization]);
      if (options.method === 'DELETE') return answer();
      if (path === '/api/session') {
        storage.setItem(NETWORK_TOKEN_KEY, 'b'.repeat(64));
        return response({ token: 'a'.repeat(64), playerId: 'player-a' });
      }
      return response({ ...player(), playerId: options.headers.Authorization.slice(7) });
    }, storage, () => 'id');
    await client.connect();
    // The identity this tab created goes back; the campaign is read with the one the other tab stored.
    assert.deepEqual(calls.map(([path, method]) => `${method} ${path}`), ['POST /api/session', 'DELETE /api/session', 'GET /api/state']);
    assert.equal(calls[1][2], `Bearer ${'a'.repeat(64)}`);
    assert.equal(calls[2][2], `Bearer ${'b'.repeat(64)}`);
    assert.equal(storage.getItem(NETWORK_TOKEN_KEY), 'b'.repeat(64));
    assert.equal(client.snapshot.playerId, 'b'.repeat(64));
  }
});

test('a creation refused or lost is no error when another tab has stored an identity by then', async () => {
  const refusals = [
    () => response({ ok: false, message: 'Local session capacity reached' }, 503),
    () => response({ ok: false, message: 'Rate limit exceeded' }, 429),
    () => response({ ok: false, message: 'anything' }, 500),
    () => response({ token: 'too-short' }),
    () => { throw new Error('connection reset'); },
  ];
  for (const refuse of refusals) {
    const storage = store(), calls = [];
    const client = new NetworkClient(async (path, options) => {
      calls.push([path, options.method]);
      if (path === '/api/session') {
        storage.setItem(NETWORK_TOKEN_KEY, 'b'.repeat(64));
        return refuse();
      }
      return response({ ...player(), playerId: options.headers.Authorization.slice(7) });
    }, storage, () => 'id');
    await client.connect();
    assert.deepEqual(calls, [['/api/session', 'POST'], ['/api/state', 'GET']], 'nothing is given back when nothing was created');
    assert.equal(storage.getItem(NETWORK_TOKEN_KEY), 'b'.repeat(64));
    assert.equal(client.snapshot.playerId, 'b'.repeat(64));
  }
});

test('an identity a tab keeps is never given back', async () => {
  for (const stored of [null, 'b'.repeat(64)]) {
    const storage = store(), calls = [];
    if (stored) storage.setItem(NETWORK_TOKEN_KEY, stored);
    const client = new NetworkClient(async (path, options) => {
      calls.push([path, options.method]);
      return path === '/api/session' ? response({ token: 'b'.repeat(64), playerId: 'player-a' }) : response(player());
    }, storage, () => 'id');
    await client.connect();
    assert.equal(calls.some(([path, method]) => method === 'DELETE'), false, 'an identity already stored, or one this tab keeps, stays');
    assert.equal(storage.getItem(NETWORK_TOKEN_KEY), 'b'.repeat(64));
  }
});


test('the sentence of a command whose result is not known is one: the client throws it, and the page shows the same from its poll', async () => {
  // From 056. Until 055 the client threw “上一条指令结果未知，请先重试同一指令。” where a new command was asked for while one was pending, and the page
  // showed “上一条指令结果未知，请重试原指令确认。” from its poll for as long as the command stayed pending: within a second the page replaced the first by
  // the second. Read in the receipts of the online runs: of four runs of 054 and 055 one read the first sentence on the screen of a refused command, the
  // other three the second. The sentence is kept in one name of the client now, and the client and the page both read it there.
  const code = name => readFileSync(new URL(name, import.meta.url), 'utf8').split('\n').filter(line => !line.trim().startsWith('//')).join('\n');
  const client = code('../assets/NetworkClient.ts'), page = code('../assets/ShanheGame.ts');
  assert.equal(PENDING_REMINDER, '上一条指令结果未知，请重试原指令确认。');
  assert.deepEqual([(client.match(/上一条指令结果未知/g) ?? []).length, client.match(/^export const PENDING_REMINDER = ('[^']*');$/m)?.[1]],
    [1, `'${PENDING_REMINDER}'`], 'the client keeps the sentence once, in the name PENDING_REMINDER');
  assert.deepEqual([client.includes('请先重试同一指令'), page.includes('请先重试同一指令'), page.includes('上一条指令结果未知')],
    [false, false, false], 'the sentence thrown until 055 is gone, and the page keeps no copy of the other');
  assert.match(client, /if \(this\.pending\) throw new Error\(PENDING_REMINDER\);/, 'thrown where a new command is asked for while one is pending');
  assert.match(page, /this\.netError = this\.network!\.hasPending \? PENDING_REMINDER : '';/, 'shown from the poll while a command stays pending, and then not');
  assert.match(page, /import \{ NetworkClient, NETWORK_TOKEN_KEY, loadoutLockReason, PENDING_REMINDER \} from '\.\/NetworkClient';/, 'which the page has from the client');
  // As it behaves: a command whose answer is lost stays pending; a new one is refused with that sentence and nothing is sent for it; the retry sends the
  // first again, body for body.
  const storage = store(), bodies = []; let count = 0;
  storage.setItem(NETWORK_TOKEN_KEY, 'a'.repeat(64));
  const clientAtWork = new NetworkClient(async (path, options) => {
    if (path === '/api/state') return response(player());
    bodies.push(options.body);
    if (count++ === 0) throw new Error('network lost after commit');
    return response({ ok: true, message: '已结算', state: player(1) });
  }, storage, () => 'unique');
  await clientAtWork.connect();
  await assert.rejects(clientAtWork.action({ type: 'campaign', action: 'day' }), error => error.message !== PENDING_REMINDER);
  assert.equal(clientAtWork.hasPending, true);
  await assert.rejects(clientAtWork.action({ type: 'campaign', action: 'new' }), { message: PENDING_REMINDER });
  assert.equal(bodies.length, 1, 'nothing is sent for the new command');
  const reply = await clientAtWork.retry();
  assert.deepEqual([reply.ok, bodies[0] === bodies[1], clientAtWork.hasPending, clientAtWork.snapshot.revision], [true, true, false, 1]);
});
