export const CURRENT_SAVE_KEY = 'shanhe.campaign.v2';
// M1 deliberately keeps the published v1 namespace; never migrate it implicitly.
export const LEGACY_SAVE_KEY = 'shanhe.campaign.v1';

export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export interface CampaignCodec<T> {
  encode(state: T): string;
  decode(raw: string): T;
}
export interface LoadResult<T> {
  state: T;
  status: 'new' | 'loaded' | 'unreadable' | 'unavailable';
  legacyPresent: boolean;
  message: string;
}
export interface SaveResult { ok: boolean; message: string }
export interface ResetResult<T> extends SaveResult { state?: T }

/** Local persistence only. Storage writes must be atomic on failure.
 * Compare-before-write detects stale sessions, not a distributed transaction.
 * Callers replace their live state only after a successful reset.
 */
export class CampaignStorage<T> {
  private storage: StoragePort;
  private codec: CampaignCodec<T>;
  private fresh: () => T;
  private initialized = false;
  private writable = false;
  private expected: string | null | undefined;
  private blockedMessage = '请先读取存档，再尝试保存或重新开局。';
  private backupIndex = 0;

  constructor(storage: StoragePort, codec: CampaignCodec<T>, fresh: () => T) {
    this.storage = storage;
    this.codec = codec;
    this.fresh = fresh;
  }

  load(): LoadResult<T> {
    const initial = this.fresh();
    this.initialized = true;
    this.writable = false;
    this.expected = undefined;
    let legacyPresent = false;
    let raw: string | null;
    try {
      legacyPresent = this.storage.getItem(LEGACY_SAVE_KEY) !== null;
      raw = this.storage.getItem(CURRENT_SAVE_KEY);
    } catch {
      this.blockedMessage = '无法访问本机存储；当前仅临时游玩，未覆盖任何存档。请重试读取或明确重新开局。';
      return { state: initial, status: 'unavailable', legacyPresent, message: this.blockedMessage };
    }
    this.expected = raw;
    let state = initial;
    if (raw !== null) {
      try { state = this.codec.decode(raw); }
      catch {
        this.blockedMessage = '新版存档无法读取，已保留原文；当前仅临时游玩。重新开局须先安全备份。';
        return { state: initial, status: 'unreadable', legacyPresent, message: this.blockedMessage };
      }
    }
    this.writable = true;
    this.blockedMessage = '';
    return {
      state, status: raw === null ? 'new' : 'loaded', legacyPresent,
      message: legacyPresent ? '检测到旧版单机存档，已原样保留；新版战役使用独立存档。' : '',
    };
  }

  save(state: T): SaveResult {
    if (!this.writable) return { ok: false, message: this.blockedMessage };
    let raw: string;
    try { raw = this.codec.encode(state); }
    catch { return { ok: false, message: '存档编码失败，未写入；请勿关闭页面，进度仍在当前会话。' }; }
    const conflict = this.checkCurrent(this.expected);
    if (conflict) return conflict;
    try { this.storage.setItem(CURRENT_SAVE_KEY, raw); }
    catch { return { ok: false, message: '存档写入失败，请勿关闭页面；进度仍在当前会话。' }; }
    this.expected = raw;
    return { ok: true, message: '' };
  }

  reset(): ResetResult<T> {
    if (!this.initialized) return { ok: false, message: this.blockedMessage };
    let previous: string | null;
    try { previous = this.storage.getItem(CURRENT_SAVE_KEY); }
    catch { return this.block('无法读取当前存档，已取消重新开局；原存档与当前进度未更改。'); }
    let state: T;
    let raw: string;
    try { state = this.fresh(); raw = this.codec.encode(state); }
    catch { return { ok: false, message: '无法创建新战役，原存档与当前进度未更改。' }; }

    let backupKey = '';
    // Unknown, unreadable, or another session's data must be preserved first.
    if (previous !== null && (!this.writable || previous !== this.expected)) {
      try {
        do { backupKey = `${CURRENT_SAVE_KEY}.backup.${++this.backupIndex}`; }
        while (this.storage.getItem(backupKey) !== null);
        this.storage.setItem(backupKey, previous);
      } catch {
        return { ok: false, message: '原存档备份失败，已取消重新开局；原存档与当前进度未更改。' };
      }
    }
    // Check again after codec/backup work, before replacing the current key.
    const conflict = this.checkCurrent(previous);
    if (conflict) return conflict;
    try { this.storage.setItem(CURRENT_SAVE_KEY, raw); }
    catch { return { ok: false, message: '新开局保存失败，原存档与当前进度未更改；已写入的备份会保留。' }; }
    this.expected = raw;
    this.writable = true;
    this.blockedMessage = '';
    return { ok: true, state, message: backupKey ? `新战役已保存；原存档已备份至 ${backupKey}。` : '新战役已保存。' };
  }

  private checkCurrent(expected: string | null | undefined): SaveResult | null {
    try {
      if (this.storage.getItem(CURRENT_SAVE_KEY) !== expected) {
        return this.block('本机存档已被其他会话更改，已停止写入；请重新读取或明确重新开局。');
      }
    } catch {
      return this.block('无法核对本机存档，已停止写入；请勿关闭页面，请重试读取或明确重新开局。');
    }
    return null;
  }

  private block(message: string): SaveResult {
    this.writable = false;
    this.blockedMessage = message;
    return { ok: false, message };
  }
}
