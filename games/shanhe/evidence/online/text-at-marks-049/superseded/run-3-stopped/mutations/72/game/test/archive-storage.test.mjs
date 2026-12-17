import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ArchiveStorage, ARCHIVE_SAVE_KEY, MAX_ARCHIVES, PROFILE_TEXT_LIMIT, encodeProfile, decodeProfile,
} from '../assets/ArchiveStorage.ts';
import { newGame, endDay, encodeSave, decodeSave, restoreCheckpoint } from '../assets/Rules.ts';
import { sealArchive, emptyLoadout, assessLoadout } from '../assets/Archives.ts';
import { completeCampaign } from './campaign-helper.mjs';

const V2 = 'shanhe.campaign.v2';
const V1 = 'shanhe.campaign.v1';
const backup = index => `${ARCHIVE_SAVE_KEY}.backup.${index}`;
const clone = value => structuredClone(value);
const denied = () => { throw new Error('QuotaExceededError'); };
function ok(result) { assert.equal(result.ok, true, result.message); return result; }
function failure(result) {
  assert.equal(result.ok, false);
  assert.ok(result.message.length);
  assert.equal(Object.hasOwn(result, 'profile'), false, 'failed write must not publish candidate');
}
function fixture(entries = [], makeId) {
  const data = new Map(entries);
  const calls = [];
  const hooks = { read: () => {}, write: () => {} };
  let index = 0;
  const freshId = makeId || (() => `campaign-${++index}`);
  const storage = {
    getItem(key) { calls.push(['read', key]); hooks.read(key); return data.get(key) ?? null; },
    setItem(key, value) { calls.push(['write', key, value]); hooks.write(key, value); data.set(key, value); },
  };
  return { data, calls, hooks, storage, freshId, adapter: new ArchiveStorage(storage, freshId) };
}
function writes(f) { return f.calls.filter(([op]) => op === 'write'); }
let completed;
let penultimate;
function won() {
  if (!completed) completed = completeCampaign({ observe(state) {
    if (Object.keys(state.owned).length === 41) penultimate = clone(state);
  } });
  return clone(completed);
}
function beforeFinal() { won(); return clone(penultimate); }
function withArchive() {
  const f = fixture();
  f.adapter.load();
  const saved = ok(f.adapter.saveCampaign(won()));
  return { ...f, saved: saved.profile, archive: saved.profile.archives[0] };
}
function fullProfile(count = MAX_ARCHIVES) {
  const finalState = won();
  const archives = Array.from({ length: count }, (_, index) => sealArchive(finalState, `old-${index}`));
  return { version: 1, active: { campaignId: 'next-campaign', state: beforeFinal() }, archives,
    loadouts: Object.fromEntries(archives.map(archive => [archive.id, emptyLoadout(archive)])),
    selectedArchiveId: archives[0].id };
}

test('profile API is read-only on load and every public result is detached', () => {
  assert.equal(ARCHIVE_SAVE_KEY, 'shanhe.profile.v1');
  const f = fixture();
  assert.equal(f.adapter.getProfile(), undefined);
  const loaded = f.adapter.load();
  assert.equal(loaded.status, 'new');
  assert.equal(loaded.legacyPresent, false);
  assert.equal(loaded.message, '');
  assert.equal(loaded.profile.version, 1);
  assert.deepEqual(loaded.profile.active.state, newGame());
  assert.equal(loaded.profile.selectedArchiveId, null);
  assert.deepEqual(writes(f), []);
  const initial = f.adapter.getProfile();
  loaded.profile.active.state.resources.food = 0;
  assert.deepEqual(f.adapter.getProfile(), initial);
  const state = clone(initial.active.state);
  ok(endDay(state));
  const saved = ok(f.adapter.saveCampaign(state));
  const expected = clone(saved.profile);
  state.logs.push('caller edit');
  saved.profile.active.state.resources.food = 0;
  f.adapter.getProfile().active.state.day = 999;
  assert.deepEqual(f.adapter.getProfile(), expected);
  const other = new ArchiveStorage(f.storage, f.freshId);
  assert.equal(other.load().status, 'loaded');
  assert.deepEqual(other.getProfile(), expected);
  assert.equal(writes(f).length, 1);
});

test('all writes reject before initial load without even accessing storage', () => {
  const f = fixture();
  failure(f.adapter.saveCampaign(newGame()));
  failure(f.adapter.startNewCampaign());
  failure(f.adapter.saveLoadout({}));
  failure(f.adapter.selectArchive('anything'));
  assert.deepEqual(f.calls, []);
});

test('the actual 42nd conquest and its archive commit in exactly one key write', () => {
  const f = fixture();
  f.adapter.load();
  const prior = ok(f.adapter.saveCampaign(beforeFinal())).profile;
  assert.equal(Object.keys(prior.active.state.owned).length, 41);
  assert.equal(prior.active.state.won, false);
  assert.deepEqual(prior.archives, []);
  f.calls.length = 0;
  const result = ok(f.adapter.saveCampaign(won()));
  assert.equal(writes(f).length, 1);
  assert.equal(writes(f)[0][1], ARCHIVE_SAVE_KEY);
  const stored = decodeProfile(f.data.get(ARCHIVE_SAVE_KEY));
  assert.equal(stored.active.state.won, true);
  assert.equal(stored.archives.length, 1);
  assert.deepEqual(stored.archives[0].finalState, stored.active.state);
  assert.equal(stored.archives[0].campaignId, prior.active.campaignId);
  assert.equal(stored.archives[0].verification, 'local-unverified');
  assert.deepEqual(result.profile, stored);
  assert.deepEqual(stored.loadouts[stored.archives[0].id], emptyLoadout(stored.archives[0]));
  assert.equal(stored.selectedArchiveId, stored.archives[0].id);
  assert.deepEqual([...f.data.keys()], [ARCHIVE_SAVE_KEY]);
});

test('quota failure commits neither final campaign nor archive and retry retains identity', () => {
  const f = fixture();
  f.adapter.load();
  const prior = ok(f.adapter.saveCampaign(beforeFinal())).profile;
  const previousRaw = f.data.get(ARCHIVE_SAVE_KEY);
  f.hooks.write = denied;
  const rejected = f.adapter.saveCampaign(won());
  failure(rejected);
  assert.match(rejected.message, /均未提交/);
  assert.equal(f.data.get(ARCHIVE_SAVE_KEY), previousRaw);
  assert.deepEqual(f.adapter.getProfile(), prior);
  assert.equal(decodeProfile(previousRaw).archives.length, 0);
  f.hooks.write = () => {};
  const retry = ok(f.adapter.saveCampaign(won())).profile;
  assert.equal(retry.archives.length, 1);
  assert.equal(retry.archives[0].id, `local:${prior.active.campaignId}`);
});

test('repeated final commit and reload never duplicate rewards, archives, or drafts', () => {
  const f = withArchive();
  const before = clone(f.saved);
  const draft = clone(before.loadouts[f.archive.id]);
  draft.resources.food = 2;
  ok(f.adapter.saveLoadout(draft));
  for (let index = 0; index < 3; index++) {
    const result = ok(f.adapter.saveCampaign(won())).profile;
    assert.equal(result.archives.length, 1);
    assert.deepEqual(result.archives, before.archives);
    assert.deepEqual(result.active, before.active);
    assert.deepEqual(result.loadouts[f.archive.id], draft);
  }
  const other = new ArchiveStorage(f.storage, f.freshId);
  other.load();
  assert.deepEqual(ok(other.saveCampaign(won())).profile, f.adapter.getProfile());
});

test('sealed final payload cannot be changed, replaced by another route, or rewound', () => {
  const f = withArchive();
  const changed = won();
  changed.logs.push('different but structurally legal final text');
  changed.logs = changed.logs.slice(-80);
  assert.doesNotThrow(() => encodeSave(changed));
  const previous = f.data.get(ARCHIVE_SAVE_KEY);
  failure(f.adapter.saveCampaign(changed));
  failure(f.adapter.saveCampaign(beforeFinal()));
  failure(f.adapter.saveCampaign(newGame()));
  assert.equal(f.data.get(ARCHIVE_SAVE_KEY), previous);
  assert.deepEqual(f.adapter.getProfile(), f.saved);
});

test('normal checkpoint restore remains savable for an unsealed campaign', () => {
  const f = fixture();
  f.adapter.load();
  const state = beforeFinal();
  ok(f.adapter.saveCampaign(state));
  const oldDay = state.day;
  ok(restoreCheckpoint(state));
  assert.ok(state.day < oldDay);
  const saved = ok(f.adapter.saveCampaign(state)).profile;
  assert.deepEqual(saved.active.state, state);
  assert.deepEqual(saved.archives, []);
});

test('new campaign preserves archives, drafts, and selection only after successful write', () => {
  const f = withArchive();
  const draft = clone(emptyLoadout(f.archive));
  draft.resources.food = 4;
  ok(f.adapter.saveLoadout(draft));
  const prior = f.adapter.getProfile();
  const previousRaw = f.data.get(ARCHIVE_SAVE_KEY);
  f.hooks.write = denied;
  failure(f.adapter.startNewCampaign());
  assert.equal(f.data.get(ARCHIVE_SAVE_KEY), previousRaw);
  assert.deepEqual(f.adapter.getProfile(), prior);
  f.hooks.write = () => {};
  const next = ok(f.adapter.startNewCampaign()).profile;
  assert.notEqual(next.active.campaignId, prior.active.campaignId);
  assert.deepEqual(next.active.state, newGame());
  assert.deepEqual(next.archives, prior.archives);
  assert.deepEqual(next.loadouts, prior.loadouts);
  assert.equal(next.selectedArchiveId, prior.selectedArchiveId);
  const second = ok(f.adapter.saveCampaign(won())).profile;
  assert.equal(second.archives.length, 2);
  assert.deepEqual(second.archives[0], prior.archives[0]);
  assert.notEqual(second.archives[0].id, second.archives[1].id);
  assert.ok(writes(f).every(([, key]) => key === ARCHIVE_SAVE_KEY));
});

test('v2 imports read-only, without replay or writes to v1/v2, then persists one envelope', () => {
  for (const state of [beforeFinal(), won()]) {
    const v2 = ` \n${encodeSave(state)}\n`;
    const legacy = '\u0000legacy invalid raw';
    const f = fixture([[V2, v2], [V1, legacy]]);
    const loaded = f.adapter.load();
    assert.equal(loaded.status, 'imported-v2');
    assert.equal(loaded.legacyPresent, true);
    assert.match(loaded.message, /尚未写入/);
    assert.deepEqual(writes(f), []);
    assert.deepEqual(loaded.profile.active.state, state);
    assert.deepEqual(loaded.profile.active.state.ledger, decodeSave(v2).ledger);
    assert.equal(loaded.profile.archives.length, state.won ? 1 : 0);
    const result = ok(f.adapter.saveCampaign(loaded.profile.active.state));
    assert.deepEqual(result.profile, loaded.profile);
    assert.equal(writes(f).length, 1);
    assert.equal(f.data.get(V2), v2);
    assert.equal(f.data.get(V1), legacy);
    assert.equal(f.adapter.load().status, 'loaded');
    assert.equal(f.adapter.getProfile().archives.length, state.won ? 1 : 0);
  }
});

test('imported completed candidate keeps session identity on quota retry without claiming durability', () => {
  const v2 = encodeSave(won());
  const f = fixture([[V2, v2]]);
  const loaded = f.adapter.load();
  const id = loaded.profile.archives[0].id;
  f.hooks.write = denied;
  failure(f.adapter.saveCampaign(loaded.profile.active.state));
  assert.equal(f.data.has(ARCHIVE_SAVE_KEY), false);
  assert.equal(f.data.get(V2), v2);
  assert.deepEqual(f.adapter.getProfile(), loaded.profile);
  f.hooks.write = () => {};
  assert.equal(ok(f.adapter.saveCampaign(loaded.profile.active.state)).profile.archives[0].id, id);
});

test('v1 is never imported even when it resembles a valid v2 completion', () => {
  for (const legacy of [encodeSave(won()), '', '{invalid']) {
    const f = fixture([[V1, legacy]]);
    const result = f.adapter.load();
    assert.equal(result.status, 'new');
    assert.equal(result.legacyPresent, true);
    assert.deepEqual(result.profile.active.state, newGame());
    assert.deepEqual(result.profile.archives, []);
    assert.match(result.message, /不导入/);
    ok(f.adapter.saveCampaign(result.profile.active.state));
    ok(f.adapter.startNewCampaign());
    assert.equal(f.data.get(V1), legacy);
    assert.ok(writes(f).every(([, key]) => key === ARCHIVE_SAVE_KEY));
  }
});

test('invalid v2 remains untouched and requires explicit new campaign, not automatic overwrite', () => {
  for (const raw of ['', '{broken', '{"version":99}']) {
    const f = fixture([[V2, raw], [V1, 'original v1']]);
    const loaded = f.adapter.load();
    assert.equal(loaded.status, 'unreadable');
    assert.match(loaded.message, /v2/);
    failure(f.adapter.saveCampaign(loaded.profile.active.state));
    assert.deepEqual(writes(f), []);
    ok(f.adapter.startNewCampaign());
    assert.equal(f.data.get(V2), raw);
    assert.equal(f.data.get(V1), 'original v1');
    assert.deepEqual(decodeProfile(f.data.get(ARCHIVE_SAVE_KEY)).archives, []);
  }
});

test('unknown or malformed profile is retained and explicit reset must back it up first', () => {
  for (const raw of [' {"version":99,"future":true}\n', '', '{broken']) {
    const f = fixture([[ARCHIVE_SAVE_KEY, raw], [V2, encodeSave(won())], [V1, 'old']]);
    const loaded = f.adapter.load();
    assert.equal(loaded.status, 'unreadable');
    assert.deepEqual(loaded.profile.archives, [], 'invalid envelope must not fall back to import and lose data');
    failure(f.adapter.saveCampaign(loaded.profile.active.state));
    failure(f.adapter.selectArchive('foreign'));
    assert.deepEqual(writes(f), []);
    const result = ok(f.adapter.startNewCampaign());
    assert.match(result.message, /备份/);
    assert.equal(f.data.get(backup(1)), raw);
    assert.deepEqual(writes(f).map(([, key]) => key), [backup(1), ARCHIVE_SAVE_KEY]);
    assert.deepEqual(result.profile.archives, []);
    assert.deepEqual(result.profile.loadouts, {});
    assert.equal(f.data.get(V2), encodeSave(won()));
    assert.equal(f.data.get(V1), 'old');
  }
});

test('backup read/write failures and occupied slots never replace unknown profile', () => {
  for (const which of ['read', 'write']) {
    const f = fixture([[ARCHIVE_SAVE_KEY, 'unknown']]);
    const before = f.adapter.load().profile;
    f.hooks[which] = key => { if (key.startsWith(`${ARCHIVE_SAVE_KEY}.backup.`)) denied(); };
    failure(f.adapter.startNewCampaign());
    assert.equal(f.data.get(ARCHIVE_SAVE_KEY), 'unknown');
    assert.deepEqual(f.adapter.getProfile(), before);
    assert.ok(writes(f).every(([, key]) => key !== ARCHIVE_SAVE_KEY));
  }
  const entries = Array.from({ length: 64 }, (_, index) => [backup(index + 1), index ? `historical-${index}` : '']);
  const f = fixture([[ARCHIVE_SAVE_KEY, 'unknown'], ...entries]);
  f.adapter.load();
  failure(f.adapter.startNewCampaign());
  assert.deepEqual(writes(f), []);
  assert.equal(f.data.get(ARCHIVE_SAVE_KEY), 'unknown');
  for (const [key, value] of entries) assert.equal(f.data.get(key), value);
});

test('reset quota retry preserves every existing snapshot and probes a new backup key', () => {
  const f = fixture([[ARCHIVE_SAVE_KEY, 'unknown'], [backup(1), ''], [backup(2), 'historical']]);
  const before = f.adapter.load().profile;
  f.hooks.write = key => { if (key === ARCHIVE_SAVE_KEY) denied(); };
  failure(f.adapter.startNewCampaign());
  assert.equal(f.data.get(backup(3)), 'unknown');
  assert.equal(f.data.get(ARCHIVE_SAVE_KEY), 'unknown');
  assert.deepEqual(f.adapter.getProfile(), before);
  f.hooks.write = () => {};
  ok(f.adapter.startNewCampaign());
  assert.equal(f.data.get(backup(1)), '');
  assert.equal(f.data.get(backup(2)), 'historical');
  assert.equal(f.data.get(backup(3)), 'unknown');
  assert.equal(f.data.get(backup(4)), 'unknown');
});

test('storage unavailable gives temporary play and later explicit recovery preserves readable archives', () => {
  const f = withArchive();
  const before = f.adapter.getProfile();
  f.hooks.read = denied;
  const loaded = f.adapter.load();
  assert.equal(loaded.status, 'unavailable');
  failure(f.adapter.saveCampaign(newGame()));
  f.hooks.read = () => {};
  const result = ok(f.adapter.startNewCampaign());
  assert.deepEqual(result.profile.archives, before.archives);
  assert.deepEqual(result.profile.loadouts, before.loadouts);
  assert.ok(f.data.has(backup(1)));
});

test('owned empty and overbudget drafts are saved; foreign and over-owned drafts reject atomically', () => {
  const f = withArchive();
  const empty = emptyLoadout(f.archive);
  assert.equal(assessLoadout(f.archive, empty).ready, false);
  ok(f.adapter.saveLoadout(empty));
  const full = { version: 1, archiveId: f.archive.id, army: clone(f.archive.army), resources: clone(f.archive.resources) };
  assert.equal(assessLoadout(f.archive, full).ready, false);
  const saved = ok(f.adapter.saveLoadout(full)).profile;
  assert.deepEqual(saved.loadouts[f.archive.id], full);
  assert.deepEqual(saved.archives[0], f.archive);
  const prior = f.data.get(ARCHIVE_SAVE_KEY);
  failure(f.adapter.saveLoadout({ ...full, archiveId: 'local:foreign' }));
  failure(f.adapter.saveLoadout({ ...full, resources: { ...full.resources, food: f.archive.resources.food + 1 } }));
  failure(f.adapter.selectArchive('local:foreign'));
  assert.equal(f.data.get(ARCHIVE_SAVE_KEY), prior);
  assert.deepEqual(f.adapter.getProfile(), saved);
  full.resources.food = 0;
  assert.notEqual(f.adapter.getProfile().loadouts[f.archive.id].resources.food, 0);
});

test('selection and draft failures preserve the prior envelope and can retry', () => {
  const f = withArchive();
  ok(f.adapter.startNewCampaign());
  const saved = ok(f.adapter.saveCampaign(won())).profile;
  const first = saved.archives[0].id;
  assert.notEqual(saved.selectedArchiveId, first);
  f.hooks.write = denied;
  failure(f.adapter.selectArchive(first));
  failure(f.adapter.saveLoadout(emptyLoadout(saved.archives[0])));
  assert.deepEqual(f.adapter.getProfile(), saved);
  f.hooks.write = () => {};
  f.calls.length = 0;
  const result = ok(f.adapter.selectArchive(first)).profile;
  assert.equal(result.selectedArchiveId, first);
  assert.deepEqual(result.archives, saved.archives);
  assert.deepEqual(result.active, saved.active);
  assert.equal(writes(f).length, 1);
  assert.equal(writes(f)[0][1], ARCHIVE_SAVE_KEY);
});

test('a library too full for a new campaign says so once, in words the notice breaks well', () => {
  const f = fixture([[ARCHIVE_SAVE_KEY, encodeProfile(fullProfile())]]);
  assert.equal(f.adapter.load().status, 'loaded');
  const result = f.adapter.startNewCampaign();
  failure(result);
  // To 047 the reason was "统一档案已满（24份），不能开始无法封存的新战役；原档案与战役未更改。": behind the
  // fallback its second line began with the bracket, and its last clause said what the fallback says.
  assert.equal(result.message, '新建战役已取消，原档案与当前进度未更改：统一档案已满，已有24份；不能开始无法封存的新战役。');
  assert.deepEqual(writes(f), []);
});

test('a storage that cannot be read is the trouble named, though no id could be made either', () => {
  const both = new ArchiveStorage({ getItem: denied, setItem: denied }, () => '').load();
  assert.equal(both.status, 'unavailable');
  assert.equal(both.message, '无法访问本机存储；当前仅临时游玩，未覆盖任何存档。请重试读取。');
  const idAlone = new ArchiveStorage({ getItem: () => null, setItem: denied }, () => '').load();
  assert.equal(idAlone.status, 'unavailable');
  assert.equal(idAlone.message, '无法取得不重复的战役标识，当前仅临时游玩；请重试读取，未保存任何数据。');
});

test('capacity refuses graduation and fresh campaigns without deleting any archive or draft', () => {
  const profile = fullProfile();
  const raw = encodeProfile(profile);
  const f = fixture([[ARCHIVE_SAVE_KEY, raw]]);
  assert.equal(f.adapter.load().status, 'loaded');
  const result = f.adapter.saveCampaign(won());
  failure(result);
  assert.match(result.message, /24|已满|上限/);
  failure(f.adapter.startNewCampaign());
  assert.deepEqual(writes(f), []);
  assert.equal(f.data.get(ARCHIVE_SAVE_KEY), raw);
  assert.deepEqual(f.adapter.getProfile(), profile);
  assert.throws(() => encodeProfile(fullProfile(MAX_ARCHIVES + 1)), /上限/);
  const completedAtLimit = clone(profile);
  completedAtLimit.active = { campaignId: profile.archives[0].campaignId, state: won() };
  const g = fixture([[ARCHIVE_SAVE_KEY, encodeProfile(completedAtLimit)]]);
  assert.equal(g.adapter.load().status, 'loaded');
  assert.equal(ok(g.adapter.saveCampaign(won())).profile.archives.length, MAX_ARCHIVES);
});

test('stale tabs cannot clobber campaign, selection, draft, or start a destructive reset', () => {
  const f = withArchive();
  const other = new ArchiveStorage(f.storage, () => 'other-campaign');
  other.load();
  const newest = ok(other.startNewCampaign()).profile;
  const raw = f.data.get(ARCHIVE_SAVE_KEY);
  failure(f.adapter.saveLoadout(emptyLoadout(f.archive)));
  failure(f.adapter.selectArchive(f.archive.id));
  failure(f.adapter.saveCampaign(won()));
  failure(f.adapter.startNewCampaign());
  assert.equal(f.data.get(ARCHIVE_SAVE_KEY), raw);
  assert.deepEqual(f.adapter.load().profile, newest);
  ok(f.adapter.saveCampaign(newest.active.state));
});

test('creation, deletion, and import-source changes are compare-before-write conflicts', () => {
  for (const replacement of ['foreign', null]) {
    const f = fixture();
    f.adapter.load();
    ok(f.adapter.saveCampaign(newGame()));
    if (replacement === null) f.data.delete(ARCHIVE_SAVE_KEY);
    else f.data.set(ARCHIVE_SAVE_KEY, replacement);
    failure(f.adapter.startNewCampaign());
    failure(f.adapter.saveCampaign(newGame()));
    assert.equal(f.data.get(ARCHIVE_SAVE_KEY), replacement ?? undefined);
  }
  const fresh = fixture();
  fresh.adapter.load();
  fresh.data.set(ARCHIVE_SAVE_KEY, 'created by another tab');
  failure(fresh.adapter.saveCampaign(newGame()));
  const imported = fixture([[V2, encodeSave(beforeFinal())]]);
  imported.adapter.load();
  imported.data.set(V2, encodeSave(won()));
  failure(imported.adapter.saveCampaign(beforeFinal()));
  assert.equal(imported.data.has(ARCHIVE_SAVE_KEY), false);
});

test('throwing storage method accessors are contained and leave profile bytes unchanged', () => {
  const f = fixture();
  f.adapter.load();
  ok(f.adapter.saveCampaign(newGame()));
  const previous = f.data.get(ARCHIVE_SAVE_KEY);
  const reader = f.storage.getItem;
  Object.defineProperty(f.storage, 'getItem', { configurable: true, get: denied });
  assert.equal(f.adapter.load().status, 'unavailable');
  failure(f.adapter.saveCampaign(newGame()));
  failure(f.adapter.startNewCampaign());
  Object.defineProperty(f.storage, 'getItem', { value: reader });
  assert.equal(f.adapter.load().status, 'loaded');
  const profile = f.adapter.getProfile();
  Object.defineProperty(f.storage, 'setItem', { get: denied });
  failure(f.adapter.saveCampaign(newGame()));
  failure(f.adapter.startNewCampaign());
  assert.equal(f.data.get(ARCHIVE_SAVE_KEY), previous);
  assert.deepEqual(f.adapter.getProfile(), profile);
});

test('comparison read failure blocks subsequent writes until reload', () => {
  const f = fixture();
  f.adapter.load();
  ok(f.adapter.saveCampaign(newGame()));
  const previous = f.data.get(ARCHIVE_SAVE_KEY);
  f.hooks.read = denied;
  failure(f.adapter.saveCampaign(newGame()));
  f.hooks.read = () => {};
  failure(f.adapter.saveCampaign(newGame()));
  failure(f.adapter.startNewCampaign());
  assert.equal(f.data.get(ARCHIVE_SAVE_KEY), previous);
  f.adapter.load();
  ok(f.adapter.saveCampaign(newGame()));
});

test('changes during backup or ID generation are rechecked before replacing the profile', () => {
  const f = fixture([[ARCHIVE_SAVE_KEY, 'unknown']]);
  f.adapter.load();
  f.hooks.write = key => { if (key.startsWith(`${ARCHIVE_SAVE_KEY}.backup.`)) f.data.set(ARCHIVE_SAVE_KEY, 'changed during backup'); };
  failure(f.adapter.startNewCampaign());
  assert.equal(f.data.get(ARCHIVE_SAVE_KEY), 'changed during backup');
  assert.equal(f.data.get(backup(1)), 'unknown');
  let change = false;
  let id = 0;
  const g = fixture([], () => {
    if (change) g.data.set(ARCHIVE_SAVE_KEY, 'other tab wrote');
    return `id-${++id}`;
  });
  g.adapter.load();
  change = true;
  failure(g.adapter.startNewCampaign());
  assert.equal(g.data.get(ARCHIVE_SAVE_KEY), 'other tab wrote');
});

test('ID allocation is bounded, skips active and archived IDs, and never reuses failed candidates', () => {
  const f = withArchive();
  const profile = f.adapter.getProfile();
  let calls = 0;
  const ids = [profile.active.campaignId, profile.archives[0].id, '__proto__', 'new-uuid'];
  const adapter = new ArchiveStorage(f.storage, () => { calls++; return ids.shift() || 'new-uuid'; });
  adapter.load();
  const next = ok(adapter.startNewCampaign()).profile;
  assert.equal(next.active.campaignId, 'new-uuid');
  assert.equal(calls, 4);
  calls = 0;
  failure(adapter.startNewCampaign());
  assert.equal(calls, 32);
  assert.deepEqual(adapter.getProfile(), next);
  const unavailable = fixture([], denied);
  const loaded = unavailable.adapter.load();
  assert.equal(loaded.status, 'unavailable');
  failure(unavailable.adapter.saveCampaign(newGame()));
  failure(unavailable.adapter.startNewCampaign());
  assert.deepEqual(writes(unavailable), []);
});

test('profile decoder rejects active/archive disagreement, duplicate IDs and foreign drafts', () => {
  const f = withArchive();
  const valid = f.adapter.getProfile();
  const cases = [
    p => { p.active.state = beforeFinal(); },
    p => { p.active.state.logs[0] = 'changed final'; },
    p => { p.active.campaignId = 'other'; },
    p => { p.archives = []; p.loadouts = {}; p.selectedArchiveId = null; },
    p => { p.archives.push(clone(p.archives[0])); },
    p => { p.selectedArchiveId = 'local:foreign'; },
    p => { p.loadouts['local:foreign'] = p.loadouts[p.archives[0].id]; },
    p => { p.loadouts[p.archives[0].id].archiveId = 'local:foreign'; },
    p => { p.active = null; },
    p => { p.version = 99; },
    p => { p.unexpected = true; },
  ];
  for (const mutate of cases) {
    const value = clone(valid);
    mutate(value);
    assert.throws(() => decodeProfile(JSON.stringify(value)));
  }
});

test('strict envelope limits and hostile keys/accessors are rejected without invoking getters', () => {
  const f = fixture();
  const valid = f.adapter.load().profile;
  assert.throws(() => decodeProfile(' '.repeat(PROFILE_TEXT_LIMIT + 1)));
  assert.throws(() => decodeProfile(''));
  assert.throws(() => decodeProfile('null'));
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    const value = clone(valid);
    Object.defineProperty(value.loadouts, key, { value: {}, enumerable: true });
    assert.throws(() => encodeProfile(value));
    assert.throws(() => decodeProfile(JSON.stringify(value)));
  }
  let getters = 0;
  const hostile = clone(valid);
  Object.defineProperty(hostile.active, 'state', { get() { getters++; return newGame(); }, enumerable: true });
  assert.throws(() => encodeProfile(hostile));
  const state = newGame();
  Object.defineProperty(state, 'day', { get() { getters++; return 1; }, enumerable: true });
  failure(f.adapter.saveCampaign(state));
  const loadout = { version: 1, army: {}, resources: {} };
  Object.defineProperty(loadout, 'archiveId', { get() { getters++; return 'foreign'; }, enumerable: true });
  failure(f.adapter.saveLoadout(loadout));
  assert.equal(getters, 0);
  const cyclic = clone(valid);
  cyclic.active.state.extra = cyclic;
  assert.throws(() => encodeProfile(cyclic));
  const sparse = clone(valid);
  sparse.archives.length = 1;
  assert.throws(() => encodeProfile(sparse));
  assert.equal({}.polluted, undefined);
  assert.deepEqual(writes(f), []);
});
