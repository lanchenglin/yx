import { newGame, decodeSave, encodeSave } from './Rules.ts';
import type { State } from './Rules.ts';
import { sealArchive, validateArchive, emptyLoadout, validateLoadout } from './Archives.ts';
import type { Archive, Loadout } from './Archives.ts';

export const ARCHIVE_SAVE_KEY = 'shanhe.profile.v1';
export const MAX_ARCHIVES = 24;
export const PROFILE_TEXT_LIMIT = 2_000_000;
const CAMPAIGN_SAVE_KEY = 'shanhe.campaign.v2';
const LEGACY_SAVE_KEY = 'shanhe.campaign.v1';
const ID_ATTEMPTS = 32;
const BACKUP_ATTEMPTS = 64;
const CAMPAIGN_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export interface Profile {
  version: 1;
  active: { campaignId: string; state: State };
  archives: Archive[];
  loadouts: Record<string, Loadout>;
  selectedArchiveId: string | null;
}
export interface ProfileLoadResult {
  profile: Profile;
  status: 'new' | 'loaded' | 'imported-v2' | 'unreadable' | 'unavailable';
  legacyPresent: boolean;
  message: string;
}
export interface ProfileSaveResult { ok: boolean; message: string; profile?: Profile }

function invalid(message: string): never { throw new Error(message); }
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) invalid('档案字段必须为普通对象。');
  return value as Record<string, unknown>;
}
// Check descriptors before reading fields or serializing: neither getters nor
// toJSON hooks supplied by a caller may run during validation.
function safeTree(value: unknown, depth = 0, budget = { count: 0, text: 0 }, seen = new Set<object>()): void {
  if (++budget.count > 250_000 || depth > 20) invalid('档案数据过大或嵌套过深。');
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'string') {
    budget.text += value.length;
    if (budget.text > PROFILE_TEXT_LIMIT) invalid('档案文本过长。');
    return;
  }
  if (typeof value === 'number') { if (!Number.isFinite(value)) invalid('档案存在非有限数字。'); return; }
  if (typeof value !== 'object') invalid('档案存在非JSON字段。');
  if (seen.has(value)) invalid('档案存在循环引用。');
  seen.add(value);
  const array = Array.isArray(value);
  if (array) {
    if (Object.getPrototypeOf(value) !== Array.prototype) invalid('档案数组原型无效。');
  } else record(value);
  const keys = Reflect.ownKeys(value);
  if (array) {
    const length = Object.getOwnPropertyDescriptor(value, 'length')!.value as number;
    if (keys.length !== length + 1) invalid('档案数组不得稀疏或附加字段。');
    for (let index = 0; index < length; index++) {
      if (!Object.prototype.hasOwnProperty.call(value, String(index))) invalid('档案数组不得稀疏。');
    }
  }
  for (const key of keys) {
    if (typeof key !== 'string' || ['__proto__', 'constructor', 'prototype'].includes(key)) invalid('档案存在危险字段。');
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    if (!('value' in descriptor)) invalid('档案存在访问器字段。');
    if (!descriptor.enumerable && !(array && key === 'length')) invalid('档案存在隐藏字段。');
    safeTree(descriptor.value, depth + 1, budget, seen);
  }
  seen.delete(value);
}
function fields(value: unknown, keys: string[]): Record<string, unknown> {
  const source = record(value);
  if (Object.keys(source).length !== keys.length || keys.some(key => !Object.prototype.hasOwnProperty.call(source, key))) invalid('档案字段缺失或未知。');
  return source;
}
function campaignId(value: unknown): string {
  if (typeof value !== 'string' || !CAMPAIGN_ID.test(value)) invalid('战役标识无效。');
  return value;
}
function detached<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }
function strictState(value: unknown): State { return decodeSave(encodeSave(value as State)); }
// Object insertion order is not part of the immutable archive payload.
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const left = Object.keys(a);
  const right = Object.keys(b);
  return left.length === right.length && left.every(key => Object.prototype.hasOwnProperty.call(b, key)
    && sameValue((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}
function validatedProfile(value: unknown): Profile {
  safeTree(value);
  const source = fields(value, ['version', 'active', 'archives', 'loadouts', 'selectedArchiveId']);
  if (source.version !== 1) invalid('不支持的档案版本，原文必须保留。');
  const active = fields(source.active, ['campaignId', 'state']);
  const id = campaignId(active.campaignId);
  const state = strictState(active.state);
  if (!Array.isArray(source.archives) || source.archives.length > MAX_ARCHIVES) invalid(`统一档案上限为${MAX_ARCHIVES}份，不会自动删除。`);
  const archives = Array.from(source.archives, value => validateArchive(value));
  if (new Set(archives.map(archive => archive.id)).size !== archives.length
    || new Set(archives.map(archive => archive.campaignId)).size !== archives.length) invalid('存在重复的统一档案或战役标识。');
  const final = archives.find(archive => archive.campaignId === id);
  if (state.won ? !final || !sameValue(final.finalState, state) : !!final) invalid('当前战役与已封存的最终状态不一致。');
  const drafts = record(source.loadouts);
  if (Object.keys(drafts).length > archives.length) invalid('出征草案数量超出拥有的档案。');
  const loadouts: Record<string, Loadout> = {};
  for (const key of Object.keys(drafts)) {
    const archive = archives.find(entry => entry.id === key);
    if (!archive) invalid('出征草案引用了不属于本档案库的档案。');
    loadouts[key] = validateLoadout(archive, drafts[key]);
  }
  const selectedArchiveId = source.selectedArchiveId;
  if (selectedArchiveId !== null && (typeof selectedArchiveId !== 'string' || !archives.some(archive => archive.id === selectedArchiveId))) invalid('选中的档案不属于本档案库。');
  return { version: 1, active: { campaignId: id, state }, archives, loadouts, selectedArchiveId };
}
export function decodeProfile(raw: string): Profile {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > PROFILE_TEXT_LIMIT) invalid('档案文本长度无效。');
  return validatedProfile(JSON.parse(raw));
}
export function encodeProfile(profile: Profile): string {
  const raw = JSON.stringify(validatedProfile(profile));
  if (raw.length > PROFILE_TEXT_LIMIT) invalid('档案文本超过本机保存上限，不会删除旧档案。');
  return raw;
}
function emptyProfile(id: string, state = newGame()): Profile {
  return { version: 1, active: { campaignId: id, state }, archives: [], loadouts: {}, selectedArchiveId: null };
}
function sealFinal(profile: Profile): void {
  const { state, campaignId } = profile.active;
  const previous = profile.archives.find(archive => archive.campaignId === campaignId);
  if (!state.won) {
    if (previous) invalid('已封存战役不能改写或回退；请新建战役。');
    return;
  }
  const archive = sealArchive(state, campaignId);
  if (previous) {
    if (!sameValue(previous, archive)) invalid('同一战役已有不同的最终档案，拒绝覆盖。');
    return;
  }
  if (profile.archives.length >= MAX_ARCHIVES) invalid(`统一档案已满（${MAX_ARCHIVES}份）；本次最终状态与档案均未保存，旧档案未删除。请勿关闭页面。`);
  if (profile.archives.some(entry => entry.id === archive.id)) invalid('统一档案标识冲突，拒绝覆盖。');
  profile.archives.push(archive);
  profile.loadouts[archive.id] = emptyLoadout(archive);
  profile.selectedArchiveId = archive.id;
}
function failure(error: unknown, fallback: string): ProfileSaveResult {
  return { ok: false, message: error instanceof Error && error.message ? `${fallback}${error.message}` : fallback };
}

/** One localStorage key is the transaction boundary. The port must leave its
 * previous value unchanged if setItem throws. Compare-before-write detects
 * stale tabs; it is not a cross-process lock or a server-authoritative save.
 * Returned profiles are detached. Only successful mutation results are durable.
 */
export class ArchiveStorage {
  private storage: StoragePort;
  private freshId: () => string;
  private profile?: Profile;
  private initialized = false;
  private writable = false;
  private conflicted = false;
  private expected: string | null | undefined;
  private importedV2: string | undefined;
  private blockedMessage = '请先读取档案，再尝试保存或新建战役。';
  private backupIndex = 0;
  private usedIds = new Set<string>();

  constructor(storage: StoragePort, freshId: () => string) {
    this.storage = storage;
    this.freshId = freshId;
  }

  getProfile(): Profile | undefined { return this.profile ? detached(this.profile) : undefined; }

  load(): ProfileLoadResult {
    this.initialized = true;
    this.writable = false;
    this.conflicted = false;
    this.expected = undefined;
    this.importedV2 = undefined;
    let legacyPresent = false;
    let status: ProfileLoadResult['status'] = 'new';
    let message = '';
    let candidate: Profile | undefined;
    try {
      legacyPresent = this.storage.getItem(LEGACY_SAVE_KEY) !== null;
      const raw = this.storage.getItem(ARCHIVE_SAVE_KEY);
      this.expected = raw;
      if (raw !== null) {
        try { candidate = decodeProfile(raw); status = 'loaded'; }
        catch { status = 'unreadable'; message = '档案无法读取或版本不受支持，已保留原文；当前仅临时游玩。明确新建须先安全备份，不能自动覆盖。'; }
      } else {
        const v2 = this.storage.getItem(CAMPAIGN_SAVE_KEY);
        if (v2 !== null) {
          try {
            const state = decodeSave(v2);
            candidate = emptyProfile(this.nextId(), state);
            sealFinal(candidate);
            this.importedV2 = v2;
            status = 'imported-v2';
            message = '已读取有限资源v2战役副本；原v2存档不变。档案与战役尚未写入新存储，须保存成功后才算封存。';
          } catch {
            candidate = undefined;
            status = 'unreadable';
            message = 'v2战役无法导入，原存档原样保留；当前仅临时游玩。请明确新建战役，不会覆盖来源存档。';
          }
        }
      }
    } catch {
      status = 'unavailable';
      message = '无法访问本机存储；当前仅临时游玩，未覆盖任何存档。请重试读取。';
    }
    if (!candidate) {
      try { candidate = emptyProfile(this.nextId()); }
      catch {
        // No fabricated durable identity when the injected UUID source fails.
        candidate = emptyProfile('');
        // A storage that could not be read is the trouble to name, though no id was made either.
        if (status !== 'unavailable') {
          status = 'unavailable';
          message = '无法取得不重复的战役标识，当前仅临时游玩；请重试读取，未保存任何数据。';
        }
      }
    }
    this.profile = candidate;
    this.rememberIds(candidate);
    this.writable = status === 'new' || status === 'loaded' || status === 'imported-v2';
    if (legacyPresent) message += '检测到旧版v1单机存档，已原样保留，不导入、不兑换档案。';
    this.blockedMessage = this.writable ? '' : message;
    return { profile: detached(candidate), status, legacyPresent, message };
  }

  saveCampaign(state: State): ProfileSaveResult {
    if (!this.writable || !this.profile) return { ok: false, message: this.blockedMessage };
    try {
      const candidate = detached(this.profile);
      candidate.active.state = strictState(state);
      sealFinal(candidate);
      return this.persist(candidate);
    } catch (error) { return failure(error, '战役与统一档案未写入：'); }
  }

  startNewCampaign(): ProfileSaveResult {
    if (!this.initialized || this.conflicted) return { ok: false, message: this.blockedMessage };
    let previous: string | null;
    try { previous = this.storage.getItem(ARCHIVE_SAVE_KEY); }
    catch { return this.block('无法核对当前档案，已取消新建；请重新读取。'); }
    if (this.expected !== undefined && previous !== this.expected) return this.block('本机档案已被其他会话更改，已取消新建；请重新读取以保留全部档案。');
    let candidate: Profile;
    let raw: string;
    let backupKey = '';
    try {
      // If the original read was unavailable, recover any readable archives
      // instead of throwing them away. Unknown bytes require a backup below.
      let base = this.writable ? this.profile : undefined;
      if (!base && previous !== null) {
        try { base = decodeProfile(previous); } catch { /* Explicit unreadable reset. */ }
      }
      if (base && base.archives.length >= MAX_ARCHIVES) invalid(`统一档案已满，已有${MAX_ARCHIVES}份；不能开始无法封存的新战役。`);
      if (base) this.rememberIds(base);
      candidate = base ? detached(base) : emptyProfile('');
      candidate.active = { campaignId: this.nextId(), state: newGame() };
      raw = encodeProfile(candidate);
      if (!this.writable && previous !== null) backupKey = this.backup(previous);
    } catch (error) { return failure(error, '新建战役已取消，原档案与当前进度未更改：'); }
    const conflict = this.checkCurrent(previous);
    if (conflict) return conflict;
    const result = this.write(candidate, raw);
    if (result.ok) result.message = backupKey
      ? `新战役已保存；原档案已安全备份至 ${backupKey}。原文未导入，请保留备份。`
      : '新战役已保存，已有统一档案和出征草案均保留；v1/v2来源存档未更改。';
    return result;
  }

  saveLoadout(loadout: Loadout): ProfileSaveResult {
    if (!this.writable || !this.profile) return { ok: false, message: this.blockedMessage };
    try {
      safeTree(loadout);
      const source = fields(loadout, ['version', 'archiveId', 'army', 'resources']);
      const archive = this.profile.archives.find(entry => entry.id === source.archiveId);
      if (!archive) invalid('不能保存其他档案库的出征配置。');
      const candidate = detached(this.profile);
      candidate.loadouts[archive.id] = validateLoadout(archive, loadout);
      return this.persist(candidate);
    } catch (error) { return failure(error, '出征草案未保存：'); }
  }

  selectArchive(id: string): ProfileSaveResult {
    if (!this.writable || !this.profile) return { ok: false, message: this.blockedMessage };
    if (typeof id !== 'string' || !this.profile.archives.some(archive => archive.id === id)) return { ok: false, message: '所选档案不属于本档案库，未保存。' };
    const candidate = detached(this.profile);
    candidate.selectedArchiveId = id;
    return this.persist(candidate);
  }

  private nextId(): string {
    for (let attempt = 0; attempt < ID_ATTEMPTS; attempt++) {
      const id = this.freshId();
      if (typeof id === 'string' && CAMPAIGN_ID.test(id) && !this.usedIds.has(id) && !this.usedIds.has(`local:${id}`)) {
        this.usedIds.add(id);
        return id;
      }
    }
    invalid('无法生成不重复的战役标识，请重试；未覆盖任何已有档案。');
  }

  private rememberIds(profile: Profile): void {
    this.usedIds.add(profile.active.campaignId);
    for (const archive of profile.archives) { this.usedIds.add(archive.id); this.usedIds.add(archive.campaignId); }
  }

  private backup(raw: string): string {
    for (let attempt = 0; attempt < BACKUP_ATTEMPTS; attempt++) {
      const key = `${ARCHIVE_SAVE_KEY}.backup.${++this.backupIndex}`;
      if (this.storage.getItem(key) !== null) continue;
      this.storage.setItem(key, raw);
      return key;
    }
    invalid('安全备份位置已满，未覆盖任何备份；请先保留原始数据。');
  }

  private persist(candidate: Profile): ProfileSaveResult {
    let raw: string;
    try { raw = encodeProfile(candidate); }
    catch (error) { return failure(error, '档案编码失败，未写入：'); }
    const conflict = this.checkCurrent(this.expected);
    if (conflict) return conflict;
    return this.write(candidate, raw);
  }

  private write(candidate: Profile, raw: string): ProfileSaveResult {
    try { this.storage.setItem(ARCHIVE_SAVE_KEY, raw); }
    catch { return { ok: false, message: '本机存储写入失败；战役、统一档案与草案均未提交。请勿关闭页面，可重试保存；旧存档未更改，已有备份会保留。' }; }
    this.expected = raw;
    this.profile = candidate;
    this.rememberIds(candidate);
    this.importedV2 = undefined;
    this.writable = true;
    this.blockedMessage = '';
    return { ok: true, message: '', profile: detached(candidate) };
  }

  private checkCurrent(expected: string | null | undefined): ProfileSaveResult | null {
    try {
      if (this.storage.getItem(ARCHIVE_SAVE_KEY) !== expected) return this.block('本机档案已被其他会话更改，已停止写入；请重新读取，不会覆盖其他会话的档案。');
      if (this.importedV2 !== undefined && this.storage.getItem(CAMPAIGN_SAVE_KEY) !== this.importedV2) return this.block('待导入的v2战役已被其他会话更改，已停止写入；请重新读取。');
    } catch { return this.block('无法核对本机存档，已停止写入；请重新读取后再保存。'); }
    return null;
  }

  private block(message: string): ProfileSaveResult {
    this.writable = false;
    this.conflicted = true;
    this.blockedMessage = message;
    return { ok: false, message };
  }
}
