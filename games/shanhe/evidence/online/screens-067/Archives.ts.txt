import { RESOURCE_KEYS, SITES, UNITS, decodeSave, encodeSave, power } from './Rules.ts';
import type { Resources, State } from './Rules.ts';

/** Local structural validation is NOT authentication or proof of a played campaign.
 * Freezing prevents accidental edits in this process, not browser-owner tampering.
 * No history digest or cumulative casualties are invented from M1's last battle.
 */
export type Archive = {
  schemaVersion: 1;
  id: string;
  campaignId: string;
  verification: 'local-unverified';
  rulesVersion: string;
  seed: number;
  day: number;
  completedSites: string[];
  resources: Resources;
  army: Record<string, number>;
  buildings: Record<string, number>;
  policies: Record<string, 'civil' | 'military'>;
  finalState: State;
};
export type Loadout = {
  version: 1;
  archiveId: string;
  army: Record<string, number>;
  resources: Resources;
};

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const entry of Object.values(value)) deepFreeze(entry);
    Object.freeze(value);
  }
  return value;
}

/** Provisional local-only budgets, not a balanced or launchable PVP ruleset.
 * M1 technology and military policies increase BOTH military value and power.
 * Civil policies do not secretly increase transport limits or grant discounts.
 */
export const EXPEDITION_RULES: {
  version: string;
  weightLimit: number;
  valueLimit: number;
  unitWeights: Record<string, number>;
  resourceWeights: Resources;
  unitValues: Record<string, number>;
  resourceValues: Resources;
} = deepFreeze({
  version: 'm2-local-1', weightLimit: 800, valueLimit: 4000,
  unitWeights: { militia: 2, archer: 3, cavalry: 6, siege: 12 },
  resourceWeights: { food: 1, wood: 1, stone: 1, iron: 1, gold: 1 },
  unitValues: { militia: 8, archer: 13, cavalry: 24, siege: 50 },
  resourceValues: { food: 1, wood: 1, stone: 1, iron: 3, gold: 2 },
});
const UNIT_BUILDING: Record<string, string> = { militia: 'barracks', archer: 'archery', cavalry: 'stable', siege: 'workshop' };
const ARCHIVE_KEYS = ['schemaVersion', 'id', 'campaignId', 'verification', 'rulesVersion', 'seed', 'day',
  'completedSites', 'resources', 'army', 'buildings', 'policies', 'finalState'];
const COMPLETED_IDS = SITES.map(site => site.id).sort();

function invalid(message: string): never { throw new Error(`本地档案或编队无效：${message}`); }
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) invalid('必须为普通对象');
  return value as Record<string, unknown>;
}
// Inspect descriptors before reading any untrusted field, including unknown and
// non-enumerable fields. JSON serialization alone would invoke accessors/toJSON.
function safeTree(value: unknown, depth = 0, budget = { nodes: 0, text: 0 }, seen = new Set<object>()): void {
  if (++budget.nodes > 20000 || depth > 16) invalid('数据过大或嵌套过深');
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'string') {
    budget.text += value.length;
    if (budget.text > 200000) invalid('文本过长');
    return;
  }
  if (typeof value === 'number') { if (!Number.isFinite(value)) invalid('存在非有限数字'); return; }
  if (typeof value !== 'object') invalid('存在非JSON字段');
  if (seen.has(value)) invalid('存在循环引用');
  seen.add(value);
  const array = Array.isArray(value);
  if (array) {
    if (Object.getPrototypeOf(value) !== Array.prototype) invalid('数组原型无效');
  } else record(value);
  const keys = Reflect.ownKeys(value);
  if (array) {
    const length = Object.getOwnPropertyDescriptor(value, 'length')!.value as number;
    if (keys.length !== length + 1) invalid('数组不得稀疏或附加字段');
    for (let index = 0; index < length; index++) {
      if (!Object.prototype.hasOwnProperty.call(value, String(index))) invalid('数组不得稀疏');
    }
  }
  for (const key of keys) {
    if (typeof key !== 'string' || ['__proto__', 'constructor', 'prototype'].includes(key)) invalid('存在危险字段');
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    if (!('value' in descriptor)) invalid('存在访问器字段');
    if (!descriptor.enumerable && !(array && key === 'length')) invalid('存在隐藏字段');
    safeTree(descriptor.value, depth + 1, budget, seen);
  }
  seen.delete(value);
}
function exactRecord(value: unknown, keys: readonly string[]): Record<string, unknown> {
  const source = record(value);
  if (Object.keys(source).length !== keys.length || keys.some(key => !Object.prototype.hasOwnProperty.call(source, key))) invalid('字段不完整或含未知字段');
  return source;
}
function campaignId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value)) invalid('战役标识须为1至64位ASCII字母、数字、下划线或连字符，且以字母或数字开头');
  return value;
}
function completedState(value: State): State {
  const state = decodeSave(encodeSave(value));
  if (!state.won || Object.keys(state.owned).length !== 42
    || COMPLETED_IDS.some(id => !Object.prototype.hasOwnProperty.call(state.owned, id))) invalid('必须完成全部42处据点才能封存');
  return state;
}
function archiveFrom(state: State, id: string): Archive {
  return deepFreeze({
    schemaVersion: 1, id: `local:${id}`, campaignId: id, verification: 'local-unverified',
    rulesVersion: state.rulesVersion, seed: state.seed, day: state.day,
    completedSites: [...COMPLETED_IDS], resources: { ...state.resources }, army: { ...state.army },
    buildings: { ...state.buildings }, policies: { ...state.policies }, finalState: state,
  });
}
/** Deterministic identity; storage owns atomic publication and conflict detection. */
export function sealArchive(state: State, id: string): Archive {
  const checkedId = campaignId(id);
  return archiveFrom(completedState(state), checkedId);
}
function matchingRecord(value: unknown, expected: Record<string, unknown>): void {
  const source = exactRecord(value, Object.keys(expected));
  for (const key of Object.keys(expected)) if (source[key] !== expected[key]) invalid('摘要与最终战役状态不一致');
}
/** Rebuild from a validated M1 state; never trust or merge independently edited summaries. */
export function validateArchive(value: unknown): Archive {
  safeTree(value);
  const source = exactRecord(value, ARCHIVE_KEYS);
  if (source.schemaVersion !== 1 || source.verification !== 'local-unverified') invalid('不支持的档案版本或验证标记');
  const id = campaignId(source.campaignId);
  if (source.id !== `local:${id}`) invalid('档案标识与战役不一致');
  const state = completedState(source.finalState as State);
  for (const key of ['rulesVersion', 'seed', 'day'] as const) {
    if (source[key] !== state[key]) invalid('摘要与最终战役状态不一致');
  }
  const sites = source.completedSites;
  if (!Array.isArray(sites) || sites.length !== COMPLETED_IDS.length
    || COMPLETED_IDS.some((id, index) => sites[index] !== id)) invalid('据点摘要须为排序后的全部42个合法标识');
  for (const key of ['resources', 'army', 'buildings', 'policies'] as const) matchingRecord(source[key], state[key]);
  return archiveFrom(state, id);
}
function amount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) invalid('数量必须为非负安全整数');
  return value === 0 ? 0 : value;
}
function ownedAmounts(value: unknown, owned: Record<string, number>): Record<string, number> {
  const source = exactRecord(value, Object.keys(owned));
  const result: Record<string, number> = {};
  for (const id of Object.keys(owned)) {
    result[id] = amount(source[id]);
    if (result[id] > owned[id]) invalid(`${id}超过本档案拥有量`);
  }
  return result;
}
function checkedLoadout(archive: Archive, value: unknown): Loadout {
  safeTree(value);
  const source = exactRecord(value, ['version', 'archiveId', 'army', 'resources']);
  if (source.version !== 1) invalid('不支持的编队版本');
  if (source.archiveId !== archive.id) invalid('编队不属于此档案，不能跨档混用');
  return deepFreeze({ version: 1, archiveId: archive.id,
    army: ownedAmounts(source.army, archive.army),
    resources: ownedAmounts(source.resources, archive.resources) as Resources });
}
export function emptyLoadout(archive: Archive): Loadout {
  const checked = validateArchive(archive);
  return deepFreeze({ version: 1, archiveId: checked.id,
    army: Object.fromEntries(UNITS.map(unit => [unit.id, 0])),
    resources: { food: 0, wood: 0, stone: 0, iron: 0, gold: 0 } });
}
// From 067: an amount with its thousands separator, by the rule of the digits the rules give the strengths of a report (061).
const grouped = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/** Owned over-budget drafts remain editable; readiness is assessed separately. */
export function validateLoadout(archive: Archive, value: unknown): Loadout {
  return checkedLoadout(validateArchive(archive), value);
}
export function assessLoadout(archive: Archive, loadout: Loadout): {
  ready: boolean; weight: number; weightLimit: number; value: number; valueLimit: number; power: number; reasons: string[];
} {
  const checked = validateArchive(archive);
  const draft = checkedLoadout(checked, loadout);
  let weight = 0;
  let resourceValue = 0;
  let militaryNumerator = 0;
  let troops = 0;
  const policyPercent = 100 + 4 * Object.values(checked.policies).filter(policy => policy === 'military').length;
  for (const unit of UNITS) {
    const count = draft.army[unit.id];
    troops += count;
    weight += count * EXPEDITION_RULES.unitWeights[unit.id];
    // Exact integer percentages avoid floating-point ceil errors at budget edges.
    militaryNumerator += count * EXPEDITION_RULES.unitValues[unit.id]
      * (100 + 6 * checked.buildings[UNIT_BUILDING[unit.id]]) * policyPercent;
  }
  for (const key of RESOURCE_KEYS) {
    weight += draft.resources[key] * EXPEDITION_RULES.resourceWeights[key];
    resourceValue += draft.resources[key] * EXPEDITION_RULES.resourceValues[key];
  }
  const value = Math.ceil(militaryNumerator / 10000) + resourceValue;
  const { weightLimit, valueLimit } = EXPEDITION_RULES;
  const reasons: string[] = [];
  if (troops < 1) reasons.push('至少选择1名兵员。');
  // From 067: the amounts of a reason carry their thousands separator, by the rule of the digits — as the rules write the strengths of
  // a report (061) and the page writes the amounts of the loadout page —, not by the locale: the server and the tests read the same
  // digits as the page does. Until 066 a reason read “运输重量1388超过上限800。” under a banner that read “军力价值 2429 / 4000”.
  if (draft.resources.food < Math.ceil(troops / 2)) reasons.push(`行军粮草不足，至少需要${grouped(Math.ceil(troops / 2))}粮食。`);
  if (!Number.isSafeInteger(weight) || weight <= 0 || !Number.isSafeInteger(value) || value <= 0) reasons.push('运输重量和出征价值必须为有限正整数。');
  if (weight > weightLimit) reasons.push(`运输重量${grouped(weight)}超过上限${grouped(weightLimit)}。`);
  if (value > valueLimit) reasons.push(`出征价值${grouped(value)}超过上限${grouped(valueLimit)}。`);
  return { ready: reasons.length === 0, weight, weightLimit, value, valueLimit,
    power: power({ ...checked.finalState, army: draft.army }), reasons };
}
/** Replace one amount in a new draft; never reserve, spend or mutate archive stock. */
export function setLoadoutAmount(archive: Archive, loadout: Loadout, kind: 'army' | 'resources', id: string, value: number): Loadout {
  const checked = validateArchive(archive);
  const draft = checkedLoadout(checked, loadout);
  if (kind !== 'army' && kind !== 'resources') invalid('未知编队类别');
  if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(draft[kind], id)) invalid('未知兵种或资源');
  const next = { ...draft, [kind]: { ...draft[kind], [id]: amount(value) } };
  return checkedLoadout(checked, next);
}
