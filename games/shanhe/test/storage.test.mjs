import test from 'node:test';
import assert from 'node:assert/strict';
import { CampaignStorage, CURRENT_SAVE_KEY, LEGACY_SAVE_KEY } from '../assets/CampaignStorage.ts';

const fresh = () => ({ version: 2, day: 1 });
const codec = {
  encode: JSON.stringify,
  decode(raw) {
    const state = JSON.parse(raw);
    if (state?.version !== 2 || !Number.isSafeInteger(state.day) || state.day < 1) throw new Error('Unsupported save');
    return state;
  },
};
const raw = day => codec.encode({ version: 2, day });
const backup = index => `${CURRENT_SAVE_KEY}.backup.${index}`;
function fixture(entries = [], customCodec = codec, makeFresh = fresh) {
  const data = new Map(entries);
  const calls = [];
  const hooks = { read: () => {}, write: () => {} };
  const storage = {
    getItem(key) { calls.push(['read', key]); hooks.read(key); return data.get(key) ?? null; },
    setItem(key, value) { calls.push(['write', key, value]); hooks.write(key, value); data.set(key, value); },
  };
  return { data, calls, hooks, storage, adapter: new CampaignStorage(storage, customCodec, makeFresh) };
}
function failure(result) {
  assert.equal(result.ok, false);
  assert.ok(result.message.length, 'failure must be visible');
  assert.equal(Object.hasOwn(result, 'state'), false, 'failure must not replace live state');
}
function writes(f) { return f.calls.filter(([operation]) => operation === 'write'); }
const denied = () => { throw new Error('SecurityError'); };

test('new/load/roundtrip stays read-only until save and tracks successive writes', () => {
  assert.equal(CURRENT_SAVE_KEY, 'shanhe.campaign.v2');
  assert.equal(LEGACY_SAVE_KEY, 'shanhe.campaign.v1');
  const f = fixture();
  const loaded = f.adapter.load();
  assert.deepEqual(loaded, { state: fresh(), status: 'new', legacyPresent: false, message: '' });
  assert.deepEqual(writes(f), []);
  loaded.state.day = 4;
  assert.equal(f.adapter.save(loaded.state).ok, true);
  loaded.state.day = 5;
  assert.equal(f.adapter.save(loaded.state).ok, true);
  const next = new CampaignStorage(f.storage, codec, fresh).load();
  assert.equal(next.status, 'loaded');
  assert.deepEqual(next.state, loaded.state);
  assert.notEqual(next.state, loaded.state);
  assert.equal(writes(f).length, 2, 'loading did not rewrite serialized data');
});

test('save and reset cannot write before the first load', () => {
  const f = fixture([[CURRENT_SAVE_KEY, 'unknown existing save']]);
  failure(f.adapter.save(fresh()));
  failure(f.adapter.reset());
  assert.deepEqual(f.calls, []);
});

test('legacy v1 bytes, including invalid and empty data, are never decoded or changed', () => {
  for (const legacy of [' {"version":1,"day":999} \n', '\u0000not JSON\n旧存档', '']) {
    let decodes = 0;
    const f = fixture([[LEGACY_SAVE_KEY, legacy]], { ...codec, decode(value) { decodes++; return codec.decode(value); } });
    const loaded = f.adapter.load();
    assert.equal(loaded.status, 'new');
    assert.equal(loaded.legacyPresent, true);
    assert.ok(loaded.message.length);
    assert.equal(decodes, 0);
    assert.deepEqual(writes(f), []);
    assert.equal(f.adapter.save({ version: 2, day: 8 }).ok, true);
    assert.equal(f.adapter.load().status, 'loaded');
    assert.equal(f.adapter.reset().ok, true);
    assert.equal(f.data.get(LEGACY_SAVE_KEY), legacy);
    assert.ok(writes(f).every(([, key]) => key === CURRENT_SAVE_KEY));
  }
});

test('unreadable and unknown v2 are retained during temporary play, then backed up on explicit reset', () => {
  for (const unknown of [' {"version":99,"future":true}\n', '{broken', '']) {
    const f = fixture([[CURRENT_SAVE_KEY, unknown], [LEGACY_SAVE_KEY, 'untouched v1']]);
    const loaded = f.adapter.load();
    assert.equal(loaded.status, 'unreadable');
    assert.equal(loaded.legacyPresent, true);
    assert.ok(loaded.message.length);
    assert.deepEqual(loaded.state, fresh());
    loaded.state.day = 99;
    failure(f.adapter.save(loaded.state));
    failure(f.adapter.save(loaded.state));
    assert.equal(f.data.get(CURRENT_SAVE_KEY), unknown);
    assert.deepEqual(writes(f), []);
    const reset = f.adapter.reset();
    assert.equal(reset.ok, true);
    assert.deepEqual(reset.state, fresh());
    assert.equal(loaded.state.day, 99, 'adapter does not mutate the live state');
    assert.equal(f.data.get(backup(1)), unknown);
    assert.deepEqual(writes(f).map(([, key]) => key), [backup(1), CURRENT_SAVE_KEY]);
    assert.equal(f.data.get(CURRENT_SAVE_KEY), raw(1));
    assert.equal(f.data.get(LEGACY_SAVE_KEY), 'untouched v1');
    assert.equal(f.adapter.save({ version: 2, day: 2 }).ok, true);
  }
});

test('backup write failure aborts reset before changing current save', () => {
  const f = fixture([[CURRENT_SAVE_KEY, 'unknown']]);
  f.adapter.load();
  f.hooks.write = key => { if (key !== CURRENT_SAVE_KEY) throw new Error('QuotaExceededError'); };
  failure(f.adapter.reset());
  failure(f.adapter.save(fresh()));
  assert.deepEqual([...f.data], [[CURRENT_SAVE_KEY, 'unknown']]);
  assert.ok(writes(f).every(([, key]) => key !== CURRENT_SAVE_KEY));
});

test('backup probe access failure aborts without writing anything', () => {
  const f = fixture([[CURRENT_SAVE_KEY, 'unknown']]);
  f.adapter.load();
  f.hooks.read = key => { if (key.startsWith(`${CURRENT_SAVE_KEY}.backup.`)) denied(); };
  failure(f.adapter.reset());
  assert.equal(f.data.get(CURRENT_SAVE_KEY), 'unknown');
  assert.deepEqual(writes(f), []);
});

test('storage read failures produce unavailable temporary play; reset rereads and backs up unseen data', () => {
  for (const failedKey of [LEGACY_SAVE_KEY, CURRENT_SAVE_KEY]) {
    const f = fixture([[CURRENT_SAVE_KEY, raw(10)], [LEGACY_SAVE_KEY, 'v1']]);
    f.hooks.read = key => { if (key === failedKey) denied(); };
    const loaded = f.adapter.load();
    assert.equal(loaded.status, 'unavailable');
    assert.equal(loaded.legacyPresent, failedKey === CURRENT_SAVE_KEY);
    assert.ok(loaded.message.length);
    assert.deepEqual(loaded.state, fresh());
    failure(f.adapter.save(fresh()));
    f.hooks.read = denied;
    failure(f.adapter.reset());
    assert.deepEqual(writes(f), []);
    f.hooks.read = () => {};
    assert.equal(f.adapter.reset().ok, true);
    assert.equal(f.data.get(backup(1)), raw(10), 'unseen readable data also needs a backup');
    assert.equal(f.data.get(CURRENT_SAVE_KEY), raw(1));
    assert.equal(f.data.get(LEGACY_SAVE_KEY), 'v1');
  }
});

test('a storage method accessor may throw without escaping the adapter', () => {
  const f = fixture([[CURRENT_SAVE_KEY, raw(3)]]);
  const reader = f.storage.getItem;
  Object.defineProperty(f.storage, 'getItem', { configurable: true, get: denied });
  assert.equal(f.adapter.load().status, 'unavailable');
  failure(f.adapter.reset());
  Object.defineProperty(f.storage, 'getItem', { value: reader });
  assert.equal(f.adapter.load().status, 'loaded');
  Object.defineProperty(f.storage, 'setItem', { get: denied });
  failure(f.adapter.save(fresh()));
  failure(f.adapter.reset());
  assert.equal(f.data.get(CURRENT_SAVE_KEY), raw(3));
});

test('save comparison read failure blocks writes until reload, even after access recovers', () => {
  const f = fixture([[CURRENT_SAVE_KEY, raw(3)]]);
  f.adapter.load();
  f.hooks.read = denied;
  failure(f.adapter.save(fresh()));
  f.hooks.read = () => {};
  failure(f.adapter.save(fresh()));
  assert.deepEqual(writes(f), []);
  assert.equal(f.adapter.load().status, 'loaded');
  assert.equal(f.adapter.save(fresh()).ok, true);
});

test('quota failure reports a warning without advancing expected bytes; save can retry', () => {
  const f = fixture([[CURRENT_SAVE_KEY, raw(3)]]);
  const loaded = f.adapter.load();
  loaded.state.day = 4;
  f.hooks.write = () => { throw new Error('QuotaExceededError'); };
  failure(f.adapter.save(loaded.state));
  assert.equal(f.data.get(CURRENT_SAVE_KEY), raw(3));
  assert.equal(loaded.state.day, 4);
  f.hooks.write = () => {};
  assert.equal(f.adapter.save(loaded.state).ok, true);
  assert.equal(f.data.get(CURRENT_SAVE_KEY), raw(4));
});

test('new and normal loaded reset failures never publish a fresh in-memory state', () => {
  for (const entries of [[], [[CURRENT_SAVE_KEY, raw(12)]]]) {
    const f = fixture(entries);
    const loaded = f.adapter.load();
    loaded.state.day = 18;
    f.hooks.write = denied;
    failure(f.adapter.reset());
    assert.deepEqual([...f.data], entries);
    assert.equal(loaded.state.day, 18);
    f.hooks.write = () => {};
    assert.equal(f.adapter.save(loaded.state).ok, true);
    const result = f.adapter.reset();
    assert.equal(result.ok, true);
    assert.deepEqual(result.state, fresh());
    assert.equal(f.data.get(CURRENT_SAVE_KEY), raw(1));
    assert.ok(writes(f).every(([, key]) => key === CURRENT_SAVE_KEY), 'known readable data needs no backup');
  }
});

test('reset write failure retains original and backup; retry never overwrites earlier backup', () => {
  const f = fixture([[CURRENT_SAVE_KEY, 'unreadable']]);
  f.adapter.load();
  f.hooks.write = key => { if (key === CURRENT_SAVE_KEY) denied(); };
  failure(f.adapter.reset());
  assert.equal(f.data.get(CURRENT_SAVE_KEY), 'unreadable');
  assert.equal(f.data.get(backup(1)), 'unreadable');
  failure(f.adapter.save(fresh()));
  f.hooks.write = () => {};
  assert.equal(f.adapter.reset().ok, true);
  assert.equal(f.data.get(backup(1)), 'unreadable');
  assert.equal(f.data.get(backup(2)), 'unreadable');
});

test('backup suffix probes skip occupied keys, including empty bytes and another instance backups', () => {
  const f = fixture([[CURRENT_SAVE_KEY, 'unknown'], [backup(1), ''], [backup(2), 'historical']]);
  f.adapter.load();
  assert.equal(f.adapter.reset().ok, true);
  assert.equal(f.data.get(backup(1)), '');
  assert.equal(f.data.get(backup(2)), 'historical');
  assert.equal(f.data.get(backup(3)), 'unknown');
  f.data.set(CURRENT_SAVE_KEY, 'new unknown');
  const another = new CampaignStorage(f.storage, codec, fresh);
  another.load();
  assert.equal(another.reset().ok, true);
  assert.equal(f.data.get(backup(3)), 'unknown');
  assert.equal(f.data.get(backup(4)), 'new unknown');
});

test('stale sessions cannot clobber newer saves and remain blocked until reload/reset', () => {
  const f = fixture([[CURRENT_SAVE_KEY, raw(2)]]);
  f.adapter.load();
  const other = new CampaignStorage(f.storage, codec, fresh);
  other.load();
  assert.equal(other.save({ version: 2, day: 9 }).ok, true);
  failure(f.adapter.save({ version: 2, day: 3 }));
  assert.equal(f.data.get(CURRENT_SAVE_KEY), raw(9));
  f.data.set(CURRENT_SAVE_KEY, raw(2));
  failure(f.adapter.save(fresh()));
  assert.equal(f.adapter.load().state.day, 2);
  assert.equal(f.adapter.save({ version: 2, day: 4 }).ok, true);
  // Explicit reset from a stale session preserves the foreign (even valid) save.
  assert.equal(other.reset().ok, true);
  assert.equal(f.data.get(backup(1)), raw(4));
  assert.equal(f.data.get(CURRENT_SAVE_KEY), raw(1));
});

test('creation or deletion by another session is also a conflict', () => {
  const f = fixture();
  f.adapter.load();
  f.data.set(CURRENT_SAVE_KEY, 'foreign future save');
  failure(f.adapter.save(fresh()));
  assert.equal(f.adapter.reset().ok, true);
  assert.equal(f.data.get(backup(1)), 'foreign future save');
  f.data.delete(CURRENT_SAVE_KEY);
  failure(f.adapter.save(fresh()));
  assert.equal(f.data.has(CURRENT_SAVE_KEY), false);
  assert.equal(f.adapter.reset().ok, true);
});

test('changes during encoding or backup are rechecked before writing current data', () => {
  const f = fixture([[CURRENT_SAVE_KEY, raw(2)]], { ...codec, encode(state) { f.data.set(CURRENT_SAVE_KEY, raw(20)); return codec.encode(state); } });
  f.adapter.load();
  failure(f.adapter.save(fresh()));
  assert.equal(f.data.get(CURRENT_SAVE_KEY), raw(20));
  const g = fixture([[CURRENT_SAVE_KEY, 'unknown']]);
  g.adapter.load();
  g.hooks.write = key => { if (key.startsWith(`${CURRENT_SAVE_KEY}.backup.`)) g.data.set(CURRENT_SAVE_KEY, 'changed during backup'); };
  failure(g.adapter.reset());
  assert.equal(g.data.get(CURRENT_SAVE_KEY), 'changed during backup');
  assert.equal(g.data.get(backup(1)), 'unknown');
  assert.ok(writes(g).every(([, key]) => key !== CURRENT_SAVE_KEY));
  g.hooks.write = () => {};
  assert.equal(g.adapter.reset().ok, true);
  assert.equal(g.data.get(backup(2)), 'changed during backup');
});

test('codec or fresh-state construction failures make no writes and return no reset state', () => {
  const f = fixture([[CURRENT_SAVE_KEY, raw(8)]], { ...codec, encode: denied });
  f.adapter.load();
  failure(f.adapter.save(fresh()));
  failure(f.adapter.reset());
  assert.deepEqual(writes(f), []);
  assert.equal(f.data.get(CURRENT_SAVE_KEY), raw(8));
  let failFresh = false;
  const g = fixture([], codec, () => { if (failFresh) denied(); return fresh(); });
  g.adapter.load();
  failFresh = true;
  failure(g.adapter.reset());
  assert.deepEqual(writes(g), []);
});
