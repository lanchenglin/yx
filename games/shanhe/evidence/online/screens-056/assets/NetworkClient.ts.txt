import type { State } from './Rules.ts';
import type { Archive, Loadout } from './Archives.ts';
import type { BattleCommand, BattleView, Side } from './Battle.ts';

export const NETWORK_TOKEN_KEY = 'shanhe.server-session.v1';
export const NETWORK_PENDING_KEY = 'shanhe.pending-action.v1';
// From 056: the one sentence of a command whose result is not known. The client throws it where a new command is asked for while one is pending, and
// the page shows it from its poll for as long as the command stays pending. Until 055 they were two sentences — thrown: “上一条指令结果未知，请先重试
// 同一指令。”; shown from the poll: “上一条指令结果未知，请重试原指令确认。” —, and within a second the page replaced the first by the second.
export const PENDING_REMINDER = '上一条指令结果未知，请重试原指令确认。';
type PendingAction = { actionId: string; expectedRevision: number; command: ServerCommand };
interface PendingStore { getItem(key: string): string | null; setItem(key: string, value: string): void }
const PENDING_LIMIT = 64000;
function decodePending(raw: string, playerId: string): PendingAction {
  if (raw.length > PENDING_LIMIT) throw new Error('待确认指令记录过大，原记录已保留。');
  const data = JSON.parse(raw);
  const keys = (value: unknown, expected: string[]) => value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).sort().join(',') === [...expected].sort().join(',');
  if (!keys(data, ['version', 'playerId', 'request']) || data.version !== 1 || data.playerId !== playerId
    || !keys(data.request, ['actionId', 'expectedRevision', 'command'])
    || typeof data.request.actionId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9:_-]{0,95}$/.test(data.request.actionId)
    || !Number.isSafeInteger(data.request.expectedRevision) || data.request.expectedRevision < 0
    || !data.request.command || typeof data.request.command !== 'object' || Array.isArray(data.request.command)
    || !['campaign', 'attack', 'loadout', 'create-room', 'join-room', 'ready', 'leave-room', 'battle'].includes(data.request.command.type)) {
    throw new Error('待确认指令格式或所属身份不一致，原记录已保留。');
  }
  // Restored commands are never executed automatically. The authority validates
  // their full schema again on explicit retry; no snapshot/state is uploaded.
  return data.request as PendingAction;
}
export interface RoomView {
  code: string; phase: 'waiting' | 'playing' | 'ended'; side: Side;
  players: Array<{ side: Side; ready: boolean; connected: boolean }>;
  battle: BattleView | null; reason?: string;
  result?: { winner: Side | 'draw'; reason: string };
}
/** Presentation guard only; the authority rechecks readiness on every save. */
export function loadoutLockReason(room: RoomView | null): string {
  if (!room || room.phase === 'ended') return '';
  if (room.phase === 'playing') return '对战中编队已锁定，请等待对局结束';
  const member = room.players.find(player => player.side === room.side);
  if (!member) return '房间状态待同步，暂不可修改编队';
  return member.ready ? '编队已锁定，请先回房间取消准备' : '';
}

export interface PlayerView {
  playerId: string; revision: number; campaign: State; archives: Archive[];
  loadouts: Record<string, Loadout>; selectedArchiveId?: string | null;
  room: RoomView | null; verifiedCampaigns: string[]; identity: 'localhost-demo';
}
export type ServerCommand =
  | { type: 'campaign'; action: 'build' | 'recruit' | 'day' | 'pacify' | 'policy' | 'rewind' | 'new'; id?: string; count?: number; region?: number; policy?: 'civil' | 'military' }
  | { type: 'attack'; siteId: string; tactic: 'steady' | 'assault' | 'ambush' }
  | { type: 'loadout'; archiveId: string; loadout: Loadout }
  | { type: 'create-room'; archiveId: string }
  | { type: 'join-room'; code: string; archiveId: string }
  | { type: 'ready'; ready: boolean }
  | { type: 'leave-room' }
  | { type: 'battle'; order: BattleCommand };
export interface ActionReply { ok: boolean; message: string; state: PlayerView }
type RequestPort = (path: string, options: { method: string; headers: Record<string, string>; body?: string; signal: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
interface TokenStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  withSessionLock?: (work: () => Promise<void>) => Promise<void>;
}

/** Same-origin local-server client, not a production login system.
 * An uncertain action retains exactly the same id/body until explicit retry.
 * Tokens never appear in observable PlayerView or in logs/URLs.
 */
export class NetworkClient {
  private token = '';
  private view: PlayerView | null = null;
  private pending: PendingAction | null = null;
  private pendingStore?: PendingStore;
  private expectedPending: string | null = null;
  private sequence = 0;
  private requestOrder = 0;
  private acceptedOrder = 0;
  private busy = false;
  private request: RequestPort;
  private tokens: TokenStore;
  private nonce: () => string;
  constructor(request: RequestPort, tokens: TokenStore, nonce: () => string, pendingStore?: PendingStore) {
    this.request = request; this.tokens = tokens; this.nonce = nonce; this.pendingStore = pendingStore;
  }
  private restorePending(playerId: string): void {
    if (!this.pendingStore) return;
    try {
      const raw = this.pendingStore.getItem(NETWORK_PENDING_KEY);
      const pending = raw ? decodePending(raw, playerId) : null;
      this.pending = pending; this.expectedPending = raw;
    } catch { throw new Error('无法安全恢复待确认指令；原记录未覆盖，请保留本标签并检查浏览器存储。'); }
  }
  private savePending(pending: PendingAction | null): void {
    if (this.pendingStore) {
      try {
        if (this.pendingStore.getItem(NETWORK_PENDING_KEY) !== this.expectedPending) throw new Error('journal changed');
        const raw = pending ? JSON.stringify({ version: 1, playerId: this.view!.playerId, request: pending }) : '';
        if (raw.length > PENDING_LIMIT) throw new Error('journal too large');
        this.pendingStore.setItem(NETWORK_PENDING_KEY, raw);
        if (this.pendingStore.getItem(NETWORK_PENDING_KEY) !== raw) throw new Error('journal write not confirmed');
        this.expectedPending = raw;
      } catch { throw new Error('待确认指令记录无法安全保存；未发送新指令。已有结果请保留页面重试。'); }
    }
    this.pending = pending;
  }
  get hasPending(): boolean { return this.pending !== null; }
  get snapshot(): PlayerView | null { return this.view ? JSON.parse(JSON.stringify(this.view)) as PlayerView : null; }
  private accept(value: unknown, order: number): PlayerView {
    const data = value as PlayerView;
    if (!data || typeof data.playerId !== 'string' || !Number.isSafeInteger(data.revision) || data.revision < 0
      || !data.campaign || !Array.isArray(data.archives) || !data.loadouts || !('room' in data)) throw new Error('服务器状态格式不兼容，请勿继续发指令。');
    if (this.view && data.playerId !== this.view.playerId) throw new Error('服务器身份不一致，请重新连接。');
    if (!this.view || data.revision > this.view.revision || (data.revision === this.view.revision && order > this.acceptedOrder)) {
      this.view = JSON.parse(JSON.stringify(data)) as PlayerView;
      this.acceptedOrder = order;
    }
    return this.snapshot!;
  }
  private async call(path: string, method = 'GET', body?: unknown): Promise<{ status: number; ok: boolean; data: unknown; order: number }> {
    const order = ++this.requestOrder;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (this.token) headers.Authorization = `Bearer ${this.token}`;
      const response = await this.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal });
      const data = await response.json();
      return { status: response.status, ok: response.ok, data, order };
    } catch { throw new Error('连接中断或服务器不可用；不确定的指令已保留，请重试，勿重复开新局。'); }
    finally { clearTimeout(timer); }
  }
  // An identity this tab created and does not keep is given back, so that it does not hold one of
  // the server's places. The server takes back only one that never carried a command. If the
  // request fails there is nothing more to do here: the tab goes on with the identity it keeps.
  private async giveBack(token: string): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      await this.request('/api/session', { method: 'DELETE', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, signal: controller.signal });
    } catch { /* the server keeps this identity until its data is reset */ }
    finally { clearTimeout(timer); }
  }
  async connect(): Promise<PlayerView> {
    if (this.busy) throw new Error('正在连接，请稍候。');
    this.busy = true;
    try {
      this.token = this.tokens.getItem(NETWORK_TOKEN_KEY) || '';
      if (!this.token) {
        if (!this.tokens.withSessionLock) throw new Error('无法安全创建联机身份：请使用支持 Web Locks 的现代浏览器；本地练习不受影响。');
        await this.tokens.withSessionLock(async () => {
          this.token = this.tokens.getItem(NETWORK_TOKEN_KEY) || '';
          if (this.token) return;
          let answer: { ok: boolean; token: string } | undefined;
          let failure: unknown;
          try {
            const response = await this.call('/api/session', 'POST', {});
            const data = response.data as { token?: string; message?: unknown };
            answer = { ok: response.ok, token: typeof data?.token === 'string' ? data.token : '' };
            if (!response.ok) {
              // Translate only known public failures; never render arbitrary response text.
              if (response.status === 503 && data?.message === 'Local session capacity reached') {
                // From 054: two sentences, a full stop for the semicolon — in the box of the orders panel the engine's filling began a line with it.
                failure = new Error('本机联机身份容量已满，暂不能创建新身份。已有身份请保留原浏览器数据后连接。也可返回家园进行本地练习。');
              } else if (response.status === 429) failure = new Error('创建身份请求过于频繁，请稍后重试；本地练习不受影响。');
              else if (response.status === 503) failure = new Error('服务器暂时无法创建联机身份，请稍后重连。不要清除原浏览器数据，本地练习不会受影响。');
            }
          } catch (error) { failure = error; }
          // Read again before judging the answer. Another tab of this browser may have stored an
          // identity while the request was away: a tab sees what another tab writes a few
          // milliseconds late, later than the lock it waited for, so the reading above can miss it.
          // The identity that is stored is kept; the one this tab created is given back.
          const stored = this.tokens.getItem(NETWORK_TOKEN_KEY) || '';
          if (stored) {
            if (answer?.ok && answer.token.length >= 32 && answer.token !== stored) await this.giveBack(answer.token);
            this.token = stored;
            return;
          }
          if (failure) throw failure;
          if (!answer || answer.token.length < 32) throw new Error('此地址没有可用的联机服务器，请使用联机预览地址。');
          // Some platform storage adapters silently ignore writes. Do not use
          // a new bearer until an immediate read confirms the exact value.
          try {
            this.tokens.setItem(NETWORK_TOKEN_KEY, answer.token);
            if (this.tokens.getItem(NETWORK_TOKEN_KEY) !== answer.token) throw new Error('identity write not confirmed');
          } catch {
            throw new Error('联机身份无法确认保存；未进入服务器战役。请检查浏览器存储后重新连接。');
          }
          this.token = answer.token;
        });
      }
      const response = await this.call('/api/state');
      if (!response.ok) throw new Error(response.status === 401 ? '服务器身份已失效；原凭据未删除，请检查服务器数据是否恢复。' : '无法取得服务器战役，请稍后重连。');
      const state = this.accept(response.data, response.order);
      this.restorePending(state.playerId);
      return state;
    } finally { this.busy = false; }
  }
  async poll(): Promise<PlayerView> {
    if (!this.token || this.busy) { if (this.view) return this.snapshot!; throw new Error('尚未连接。'); }
    const result = await this.call('/api/state');
    if (!result.ok) throw new Error('同步失败，请检查连接；共享战场不暂停。');
    return this.accept(result.data, result.order);
  }
  async action(command: ServerCommand): Promise<ActionReply> {
    if (this.pending) throw new Error(PENDING_REMINDER);
    if (!this.view || this.busy) throw new Error('尚未连接或正在提交。');
    this.savePending({ actionId: `${this.nonce()}-${++this.sequence}`, expectedRevision: this.view.revision, command: JSON.parse(JSON.stringify(command)) as ServerCommand });
    return this.retry();
  }
  async retry(): Promise<ActionReply> {
    if (!this.pending || this.busy) throw new Error('没有待重试指令，或正在提交。');
    this.busy = true;
    try {
      if (this.pendingStore) {
        try {
          if (this.pendingStore.getItem(NETWORK_PENDING_KEY) !== this.expectedPending) throw new Error('journal changed');
        } catch { throw new Error('待确认指令记录已变化或不可读，请重新连接；未发送指令。'); }
      }
      const response = await this.call('/api/action', 'POST', this.pending);
      const reply = response.data as ActionReply & { receiptRevision?: number };
      // A server-wide failure may include current state but no command receipt
      // (for example, persistence failed before the retry reached its cache).
      // Only a recorded semantic rejection makes a 5xx action definitive.
      if (response.status >= 500 && (!Number.isSafeInteger(reply?.receiptRevision)
        || reply.receiptRevision! < 0 || !reply.state
        || reply.receiptRevision! > reply.state.revision)) {
        throw new Error('服务器暂不可用，指令结果未知；已保留原指令，请稍后重试。');
      }
      if (!reply || typeof reply.ok !== 'boolean' || typeof reply.message !== 'string' || !reply.state) {
        if (!response.ok && response.status >= 400 && response.status < 500) {
          this.savePending(null);
          throw new Error(typeof reply?.message === 'string' ? reply.message : '服务器拒绝指令，请重新同步身份。');
        }
        throw new Error('指令回执不完整，结果未知，请保留页面并重试。');
      }
      const state = this.accept(reply.state, response.order);
      this.savePending(null);
      return { ok: reply.ok, message: reply.message, state };
    } finally { this.busy = false; }
  }
}
