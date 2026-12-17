// Pure, deterministic rules. Only explicit actions advance the campaign; no clocks,
// storage, engine, random source or platform globals are consulted here.
export const RESOURCE_KEYS = ['food', 'wood', 'stone', 'iron', 'gold'] as const;
export type ResourceKey = typeof RESOURCE_KEYS[number];
export type Resources = Record<ResourceKey, number>;
export type Tactic = 'steady' | 'assault' | 'ambush';
export type SiteKind = 'bandit' | 'village' | 'mine' | 'pass' | 'city' | 'capital' | 'fort';
export interface Building {
  id: string;
  name: string;
  description: string;
  maxLevel: number;
  baseCost: Partial<Resources>;
  days: number;
}
export interface Unit {
  id: string;
  name: string;
  description: string;
  power: number;
  cost: Partial<Resources>;
  hall: number;
}
export interface Site {
  id: string;
  name: string;
  region: number;
  kind: SiteKind;
  x: number;
  y: number;
  power: number;
  neighbors: string[];
  description: string;
}
export interface Battle {
  siteId: string;
  won: boolean;
  attack: number;
  defense: number;
  losses: number;
  reward: Partial<Resources>;
  text: string;
}
export type Policy = 'civil' | 'military';
export interface Ledger {
  initial: Resources;
  sources: Record<string, { budget: Resources; remaining: Resources }>;
  loot: Record<string, Resources>;
  consumed: Resources;
  discarded: Resources;
}
export interface CampaignSnapshot {
  version: 2;
  rulesVersion: string;
  seed: number;
  ledger: Ledger;
  policies: Record<string, Policy>;
  day: number;
  resources: Resources;
  buildings: Record<string, number>;
  army: Record<string, number>;
  owned: Record<string, number>;
  construction: null | { id: string; remaining: number };
  logs: string[];
  won: boolean;
  battles: number;
  lastBattle: Battle | null;
}
export interface State extends CampaignSnapshot {
  checkpoint: { region: number; snapshot: CampaignSnapshot };
  rewinds: number;
}
export interface ActionResult { ok: boolean; message: string }

export const BUILDINGS: Building[] = [
  { id: 'hall', name: '议事厅', description: '开放高级设施；每级增加16军额，其他建筑最多高于议事厅一级。', maxLevel: 6, baseCost: { wood: 90, stone: 65, gold: 50 }, days: 3 },
  { id: 'farm', name: '农田', description: '每级提高每日收粮24；只提速，不增加有限收获额度。', maxLevel: 6, baseCost: { wood: 45, stone: 15, gold: 10 }, days: 1 },
  { id: 'lumber', name: '伐木场', description: '每级提高每日采木18；林地耗尽后停产。', maxLevel: 6, baseCost: { wood: 35, stone: 10, gold: 10 }, days: 1 },
  { id: 'quarry', name: '采石场', description: '每级每日产石16，支撑城镇扩建。', maxLevel: 6, baseCost: { wood: 50, gold: 25 }, days: 2 },
  { id: 'mine', name: '铁矿', description: '议事厅二级开放；每级每日产铁10。', maxLevel: 6, baseCost: { wood: 70, stone: 35, gold: 35 }, days: 2 },
  { id: 'homes', name: '民居', description: '每级增加30军额、每日征税速度4；税额有限。', maxLevel: 6, baseCost: { wood: 40, stone: 20, gold: 20 }, days: 2 },
  { id: 'barracks', name: '兵营', description: '训练乡勇；每级提高乡勇战力6%。', maxLevel: 6, baseCost: { wood: 65, stone: 35, gold: 40 }, days: 2 },
  { id: 'archery', name: '弓坊', description: '议事厅二级开放弓手；每级提高弓手战力6%。', maxLevel: 6, baseCost: { wood: 85, stone: 40, iron: 20, gold: 55 }, days: 2 },
  { id: 'stable', name: '马厩', description: '议事厅三级开放骑兵；每级提高骑兵战力6%。', maxLevel: 6, baseCost: { wood: 110, stone: 65, iron: 45, gold: 75 }, days: 3 },
  { id: 'workshop', name: '攻城工坊', description: '议事厅四级开放攻城车；每级提高器械战力6%。', maxLevel: 6, baseCost: { wood: 150, stone: 120, iron: 80, gold: 100 }, days: 3 },
  { id: 'market', name: '市场', description: '议事厅二级开放；每级每日银两14。', maxLevel: 6, baseCost: { wood: 75, stone: 50, gold: 70 }, days: 2 },
  { id: 'warehouse', name: '粮仓', description: '每级增加各项库存上限1500；满仓停采，战利品溢出丢弃。', maxLevel: 6, baseCost: { wood: 55, stone: 35, gold: 20 }, days: 1 },
];
export const UNITS: Unit[] = [
  { id: 'militia', name: '乡勇', description: '廉价守备兵；仅招募和出征耗粮，占1军额。', power: 8, cost: { food: 15, wood: 5, gold: 8 }, hall: 1 },
  { id: 'archer', name: '弓手', description: '需弓坊；无驻军日耗，占1军额，适合持久征战。', power: 13, cost: { food: 22, wood: 15, gold: 12 }, hall: 2 },
  { id: 'cavalry', name: '骑兵', description: '需马厩；无驻军日耗，占1军额，朔原旷野机动占优。', power: 24, cost: { food: 35, iron: 15, gold: 25 }, hall: 3 },
  { id: 'siege', name: '攻城车', description: '需攻城工坊；无驻军日耗，占1军额，城防额外战力30。', power: 38, cost: { food: 45, wood: 35, iron: 25, gold: 40 }, hall: 4 },
];
export const REGIONS = [
  { id: 0, name: '青岚州', description: '云谷开疆：先修农田，整军剿匪，拿下州城打开东路。' },
  { id: 1, name: '赤川州', description: '赤水沃野：粮税收集更快，乡勇战力提高10%。' },
  { id: 2, name: '朔原州', description: '北原驰马：铁矿丰富，骑兵在无城防地点提高25%战力。' },
  { id: 3, name: '苍岳州', description: '苍山重关：石铁丰富；骑兵减20%，攻城车攻坚增15%。' },
  { id: 4, name: '云泽州', description: '泽国粮仓：粮木采集更快；弓手提高20%，骑兵减弱10%。' },
  { id: 5, name: '玄京州', description: '玄京重防：银税征收更快，城防增10%；须占全部42点。' },
];

const SITE_NAMES = [
  ['竹影寨', '稻溪村', '青石矿', '枯松寨', '岚口关', '青岚城', '望溪堡'],
  ['赤芦寨', '桑渡镇', '铜泉矿', '断桥寨', '赤水关', '赤川城', '盘河堡'],
  ['风沙寨', '牧云镇', '黑岩矿', '夜狼寨', '朔风关', '朔原城', '望北堡'],
  ['石鹰寨', '栈岭村', '寒铁矿', '绝壁寨', '云梯关', '苍岳城', '天梁堡'],
  ['雾舟寨', '莲汀镇', '泽心矿', '苇影寨', '长堤关', '云泽城', '水镜堡'],
  ['灰羽寨', '望京镇', '玄金矿', '落日寨', '天阙关', '玄京城', '山河帝都'],
];
const SUFFIXES = ['bandit', 'village', 'mine', 'raiders', 'pass', 'city', 'fort'];
const KINDS: SiteKind[] = ['bandit', 'village', 'mine', 'bandit', 'pass', 'city', 'fort'];
const POSITIONS = [[0.08, 0.90], [0.49, 0.90], [0.90, 0.90], [0.76, 0.48], [0.26, 0.48], [0.49, 0.06], [0.90, 0.06]];
const REGION_POWER = [55, 190, 430, 800, 1300, 1950];
const SITE_POWER = [1, 1.2, 1.4, 1.65, 1.8, 2.15, 2.5];
const SITE_DESCRIPTIONS: Record<SiteKind, string> = {
  bandit: '山林匪寨，奇袭占优；占领后提供粮木与银两。',
  village: '富庶村镇，骑兵与奇袭占优；主要提供粮食与木材。',
  mine: '矿区守军，奇袭占优；主要提供石料与铁锭。',
  pass: '险要关隘，有城防；攻城车有额外战力，奇袭不利。',
  city: '一州首府，有城防；攻克后开启下一州，提供综合收入。',
  fort: '坚固要塞，重装守军；推荐稳进与攻城车。',
  capital: '山河帝都，最强城防；占领全部四十二处地点才能统一。',
};
function siteId(region: number, index: number): string {
  return `r${region + 1}-${region === 5 && index === 6 ? 'capital' : SUFFIXES[index]}`;
}
function makeSites(): Site[] {
  const sites: Site[] = [];
  for (const region of REGIONS) {
    for (let index = 0; index < 7; index++) {
      const kind = region.id === 5 && index === 6 ? 'capital' : KINDS[index];
      sites.push({ id: siteId(region.id, index), name: SITE_NAMES[region.id][index], region: region.id,
        kind, x: POSITIONS[index][0], y: POSITIONS[index][1],
        power: Math.round(REGION_POWER[region.id] * SITE_POWER[index]), neighbors: [],
        description: SITE_DESCRIPTIONS[kind] });
    }
  }
  function connect(a: string, b: string): void {
    sites.find(site => site.id === a)!.neighbors.push(b);
    sites.find(site => site.id === b)!.neighbors.push(a);
  }
  for (const region of REGIONS) {
    for (const [a, b] of [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [4, 5], [5, 6]]) {
      connect(siteId(region.id, a), siteId(region.id, b));
    }
    if (region.id > 0) connect(siteId(region.id - 1, 5), siteId(region.id, 0));
  }
  return sites;
}
export const SITES: Site[] = makeSites();
// Definitions cannot be changed by a consumer and thereby alter save validation.
Object.freeze(RESOURCE_KEYS);
for (const building of BUILDINGS) { Object.freeze(building.baseCost); Object.freeze(building); }
for (const unit of UNITS) { Object.freeze(unit.cost); Object.freeze(unit); }
for (const region of REGIONS) Object.freeze(region);
for (const site of SITES) { Object.freeze(site.neighbors); Object.freeze(site); }
Object.freeze(BUILDINGS); Object.freeze(UNITS); Object.freeze(REGIONS); Object.freeze(SITES);

const RULES_VERSION = 'm1-finite-1';
const DEFAULT_SEED = 4242;
const INITIAL: Resources = { food: 220, wood: 220, stone: 110, iron: 50, gold: 150 };
const HOME_BUDGET: Resources = { food: 20000, wood: 18000, stone: 14000, iron: 9000, gold: 16000 };
const COMPLETED = '四十二地已统一，经济已冻结；请到档案页查看成果与出征配置。';
const LOG_LIMIT = 80;
const TEXT_LIMIT = 400;
const SAVE_LIMIT = 100_000;
const BUILDING_HALL: Record<string, number> = { mine: 2, archery: 2, stable: 3, workshop: 4, market: 2 };
const UNIT_BUILDING: Record<string, string> = { militia: 'barracks', archer: 'archery', cavalry: 'stable', siege: 'workshop' };
const RESOURCE_NAMES: Record<ResourceKey, string> = { food: '粮食', wood: '木材', stone: '石料', iron: '铁锭', gold: '银两' };
const SITE_INCOME: Record<SiteKind, Partial<Resources>> = {
  bandit: { food: 6, wood: 6, gold: 5 }, village: { food: 24, wood: 8, gold: 8 },
  mine: { stone: 14, iron: 12, gold: 7 }, pass: { food: 8, gold: 12 },
  city: { food: 22, wood: 12, stone: 8, iron: 6, gold: 20 },
  fort: { food: 10, stone: 8, iron: 5, gold: 14 },
  capital: { food: 30, wood: 15, stone: 15, iron: 12, gold: 35 },
};
const SITE_REWARD: Record<SiteKind, Resources> = {
  bandit: { food: 60, wood: 40, stone: 10, iron: 5, gold: 50 },
  village: { food: 100, wood: 70, stone: 40, iron: 10, gold: 65 },
  mine: { food: 30, wood: 30, stone: 100, iron: 80, gold: 80 },
  pass: { food: 65, wood: 60, stone: 80, iron: 35, gold: 100 },
  city: { food: 160, wood: 130, stone: 100, iron: 60, gold: 160 },
  fort: { food: 120, wood: 100, stone: 130, iron: 100, gold: 180 },
  capital: { food: 300, wood: 250, stone: 250, iron: 200, gold: 400 },
};
function zeroResources(): Resources { return { food: 0, wood: 0, stone: 0, iron: 0, gold: 0 }; }
function owns(state: CampaignSnapshot, id: string): boolean { return Object.prototype.hasOwnProperty.call(state.owned, id); }
function getSite(id: string): Site | undefined { return SITES.find(site => site.id === id); }
function getBuilding(id: string): Building | undefined { return BUILDINGS.find(building => building.id === id); }
function log(state: State, text: string): void {
  state.logs.push(`第${state.day}日 · ${text}`);
  if (state.logs.length > LOG_LIMIT) state.logs.splice(0, state.logs.length - LOG_LIMIT);
}
function success(message: string): ActionResult { return { ok: true, message }; }
// From 061: an amount in the sentence of a battle is written as the report's own line writes it — “我军战力 7,128” —, with its
// thousands separator; until 060 the sentence under the title read “战力7128对5766” (read on the 058 build's pictures). By a rule
// of the digits, not by the locale: the server and the tests read the same digits as the page does.
const grouped = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
function failure(message: string): ActionResult { return { ok: false, message }; }
function costReason(state: State, cost: Partial<Resources>): string {
  const missing = RESOURCE_KEYS.filter(key => state.resources[key] < (cost[key] || 0));
  return missing.length ? budgetWarning(state, cost) : '';
}
function pay(state: State, cost: Partial<Resources>): void {
  for (const key of RESOURCE_KEYS) {
    const amount = cost[key] || 0;
    state.resources[key] -= amount;
    state.ledger.consumed[key] += amount;
  }
}
function requiredHall(id: string): number {
  return Object.prototype.hasOwnProperty.call(BUILDING_HALL, id) ? BUILDING_HALL[id] : 1;
}
function constructionDays(state: CampaignSnapshot, building: Building): number {
  return building.days + Math.floor(state.buildings[building.id] / 2);
}

// The seed identifies a deterministic scenario. M1 deliberately uses one fixed map
// and budget table for every accepted seed; no random or time-based resource rolls.
function regionYield(region: number, key: ResourceKey): number {
  const bonuses: Partial<Resources>[] = [
    { wood: 1.25 }, { food: 1.4, gold: 1.15 }, { iron: 1.3 },
    { stone: 1.4, iron: 1.2 }, { food: 1.5, wood: 1.2 }, { gold: 1.4 },
  ];
  return bonuses[region][key] || 1;
}
function sourceBudget(id: string): Resources {
  if (id === 'home') return { ...HOME_BUDGET };
  const site = getSite(id)!;
  const result = zeroResources();
  for (const key of RESOURCE_KEYS) result[key] = Math.floor((SITE_INCOME[site.kind][key] || 0) * (70 + site.region * 10) * regionYield(site.region, key));
  return result;
}
function initialLedger(): Ledger {
  const sources: Ledger['sources'] = {};
  for (const id of ['home', ...SITES.map(site => site.id)]) {
    const budget = sourceBudget(id);
    sources[id] = { budget, remaining: { ...budget } };
  }
  return { initial: { ...INITIAL }, sources, loot: {}, consumed: zeroResources(), discarded: zeroResources() };
}
function snapshot(state: CampaignSnapshot): CampaignSnapshot {
  // Explicit field selection prevents checkpoint recursion and detached branches
  // sharing mutable source/army/history objects.
  const { version, rulesVersion, seed, day, resources, buildings, army, owned,
    construction, logs, won, battles, lastBattle, ledger, policies } = state;
  return JSON.parse(JSON.stringify({ version, rulesVersion, seed, day, resources, buildings,
    army, owned, construction, logs, won, battles, lastBattle, ledger, policies })) as CampaignSnapshot;
}
export function newGame(seed = DEFAULT_SEED): State {
  integer(seed, 0, 0xffffffff, '种子');
  const buildings: Record<string, number> = {};
  const army: Record<string, number> = {};
  for (const building of BUILDINGS) buildings[building.id] = ['hall', 'farm', 'lumber', 'homes', 'barracks'].includes(building.id) ? 1 : 0;
  for (const unit of UNITS) army[unit.id] = unit.id === 'militia' ? 12 : 0;
  const campaign: CampaignSnapshot = { version: 2, rulesVersion: RULES_VERSION, seed,
    day: 1, resources: { ...INITIAL }, buildings, army, owned: {}, construction: null,
    ledger: initialLedger(), policies: {},
    logs: ['第1日 · 有限资源起家：建设只提速，驻军无日耗；留足征战物资，可回退州级检查点。'],
    won: false, battles: 0, lastBattle: null };
  return { ...campaign, checkpoint: { region: 0, snapshot: snapshot(campaign) }, rewinds: 0 };
}
function storageCapacity(state: CampaignSnapshot): number { return 1200 + state.buildings.hall * 200 + state.buildings.warehouse * 1500; }
function troopCount(state: CampaignSnapshot): number { return UNITS.reduce((total, unit) => total + state.army[unit.id], 0); }
function troopCapacity(state: CampaignSnapshot): number { return 40 + state.buildings.hall * 16 + state.buildings.homes * 30 + Object.keys(state.owned).length * 5; }
export function capacity(state: State): number { return storageCapacity(state); }
export function armySize(state: State): number { return troopCount(state); }
export function armyCapacity(state: State): number { return troopCapacity(state); }
export function reserveRows(state: State): Array<{ id: string; name: string; region: number; remaining: Resources; unlocked: boolean }> {
  return ['home', ...SITES.map(site => site.id)].map(id => {
    const site = getSite(id);
    return { id, name: site ? site.name : '家园储备', region: site ? site.region : -1,
      remaining: { ...state.ledger.sources[id].remaining }, unlocked: id === 'home' || owns(state, id) };
  });
}
export function reserveSummary(state: State): Resources {
  const total = zeroResources();
  for (const row of reserveRows(state)) if (row.unlocked) {
    for (const key of RESOURCE_KEYS) total[key] += row.remaining[key];
  }
  return total;
}
export function budgetWarning(state: State, cost: Partial<Resources>): string {
  try {
    safeTree(cost);
    const input = record(cost, '费用');
    for (const key of Object.keys(input)) {
      if (!RESOURCE_KEYS.includes(key as ResourceKey)) return '费用含未知资源。';
      integer(input[key], 0, Number.MAX_SAFE_INTEGER, '费用');
    }
  } catch { return '费用必须为非负整数资源。'; }
  const reserves = reserveSummary(state);
  const messages: string[] = [];
  for (const key of RESOURCE_KEYS) {
    const amount = cost[key] || 0;
    if (!amount) continue;
    const available = state.resources[key] + reserves[key];
    // From 062: the amounts with their thousands separator, as the header writes the capacity and the ledger its reserves — “可采17944”
    // stood under the button of the home card while the line over the button read “仓储上限 1,400” (read on the 058 build's picture).
    if (amount > capacity(state)) messages.push(`${RESOURCE_NAMES[key]}费用${grouped(amount)}超过仓储上限${grouped(capacity(state))}，先扩仓`);
    if (amount > available) messages.push(`${RESOURCE_NAMES[key]}来源不足：库存${grouped(state.resources[key])}、可采${grouped(reserves[key])}，缺${grouped(amount - available)}；未占领储备不计入，可回退检查点`);
    else if (amount > state.resources[key]) messages.push(`${RESOURCE_NAMES[key]}库存不足：需${grouped(amount)}，现有${grouped(state.resources[key])}，可采${grouped(reserves[key])}`);
    else if (amount === available) messages.push(`${RESOURCE_NAMES[key]}将耗尽当前可用预算`);
  }
  return messages.length ? `${messages.join('；')}。` : '';
}
function sourceRate(state: State, id: string): Resources {
  const site = getSite(id);
  const result: Resources = site ? zeroResources() : {
    food: 30 + state.buildings.farm * 24, wood: 10 + state.buildings.lumber * 18,
    stone: 3 + state.buildings.quarry * 16, iron: 2 + state.buildings.mine * 10,
    gold: 8 + state.buildings.homes * 4 + state.buildings.market * 14,
  };
  const region = site ? site.region : 0;
  for (const key of RESOURCE_KEYS) {
    if (site) result[key] = (SITE_INCOME[site.kind][key] || 0) * (1 + site.region * 0.25) * state.owned[id] / 100 * regionYield(region, key);
    if (state.policies[String(region)] === 'civil') result[key] *= key === 'food' || key === 'gold' ? 1.5 : 1.25;
    result[key] = Math.floor(result[key]);
  }
  return result;
}
function harvestPlan(state: State): Record<string, Resources> {
  const room = zeroResources();
  for (const key of RESOURCE_KEYS) room[key] = capacity(state) - state.resources[key];
  const plan: Record<string, Resources> = {};
  if (state.won) return plan;
  for (const row of reserveRows(state)) {
    if (!row.unlocked) continue;
    const rate = sourceRate(state, row.id);
    plan[row.id] = zeroResources();
    for (const key of RESOURCE_KEYS) {
      const amount = Math.min(room[key], row.remaining[key], rate[key]);
      plan[row.id][key] = amount;
      room[key] -= amount;
    }
  }
  return plan;
}
/** Actual next-day harvest: finite sources, capped storage, no idle army upkeep. */
export function income(state: State): Resources {
  const result = zeroResources();
  for (const amounts of Object.values(harvestPlan(state))) {
    for (const key of RESOURCE_KEYS) result[key] += amounts[key];
  }
  return result;
}
function militaryBonus(state: State): number {
  return Object.values(state.policies).filter(policy => policy === 'military').length * 0.04;
}
export function policyDescription(policy: Policy): string {
  return policy === 'civil' ? '民生：本州粮税+50%，其他采集也+25%；青岚政策亦影响家园。不增加储量或仓容。'
    : policy === 'military' ? '军备：全军基础战力+4%，六州最多24%；不发放物资，不增加军额或仓容。' : '未知政策。';
}
export function policyReason(state: State, region: number, policy: Policy): string {
  if (state.won) return COMPLETED;
  if (!Number.isInteger(region) || region < 0 || region >= REGIONS.length || (policy !== 'civil' && policy !== 'military')) return '未知州或政策。';
  if (!owns(state, siteId(region, 5))) return '占领本州州城后才能选择政策。';
  if (Object.prototype.hasOwnProperty.call(state.policies, String(region))) return '本州政策已确定，不能更改；仅可整局回退检查点。';
  return '';
}
export function choosePolicy(state: State, region: number, policy: Policy): ActionResult {
  return atomic(state, draft => {
    const reason = policyReason(draft, region, policy);
    if (reason) return failure(reason);
    draft.policies[String(region)] = policy;
    const message = `${REGIONS[region].name}施行${policy === 'civil' ? '民生' : '军备'}政策。${policyDescription(policy)}`;
    log(draft, message);
    return success(message);
  });
}
export function checkpointInfo(state: State): { region: number; day: number; ownedCount: number } {
  return { region: state.checkpoint.region, day: state.checkpoint.snapshot.day, ownedCount: Object.keys(state.checkpoint.snapshot.owned).length };
}
export function restoreCheckpoint(state: State): ActionResult {
  return atomic(state, draft => {
    if (draft.rewinds === Number.MAX_SAFE_INTEGER) return failure('回退次数已达安全数值上限。');
    const rewinds = draft.rewinds + 1;
    Object.assign(draft, snapshot(draft.checkpoint.snapshot));
    draft.rewinds = rewinds;
    return success('已完整恢复州级检查点；后续军队、物资、战利品、政策与纪事均已撤销。');
  });
}
export function power(state: State): number {
  return Math.floor(UNITS.reduce((total, unit) => total + state.army[unit.id] * unit.power * (1 + state.buildings[UNIT_BUILDING[unit.id]] * 0.06), 0) * (1 + militaryBonus(state)));
}
export function buildingCost(state: State, id: string): Partial<Resources> {
  const building = getBuilding(id);
  if (!building || state.buildings[id] >= building.maxLevel) return {};
  const cost: Partial<Resources> = {};
  for (const key of RESOURCE_KEYS) {
    if (building.baseCost[key]) cost[key] = building.baseCost[key]! * (state.buildings[id] + 1) ** 2;
  }
  return cost;
}
/** Reason helpers return an empty string when the action is available. */
export function buildReason(state: State, id: string): string {
  if (state.won) return COMPLETED;
  const building = getBuilding(id);
  if (!building) return '未知建筑。';
  if (state.construction) return '施工队忙碌，请先推进日期完成当前工程。';
  if (state.buildings[id] >= building.maxLevel) return '建筑已达到最高等级。';
  const hall = Math.max(requiredHall(id), id === 'hall' ? 1 : state.buildings[id]);
  if (state.buildings.hall < hall) return `需要议事厅${hall}级。`;
  return costReason(state, buildingCost(state, id));
}
export function recruitReason(state: State, id: string, count: number): string {
  if (state.won) return COMPLETED;
  const unit = UNITS.find(entry => entry.id === id);
  if (!unit) return '未知兵种。';
  if (!Number.isSafeInteger(count) || count <= 0) return '征兵数量必须为正整数。';
  if (state.buildings.hall < unit.hall || state.buildings[UNIT_BUILDING[id]] < 1) return `需要议事厅${unit.hall}级及${getBuilding(UNIT_BUILDING[id])!.name}。`;
  if (count > armyCapacity(state) - armySize(state)) return '军额不足：扩建民居、议事厅或占领属地。';
  const cost: Partial<Resources> = {};
  for (const key of RESOURCE_KEYS) cost[key] = (unit.cost[key] || 0) * count;
  return costReason(state, cost);
}

// Every mutation operates on a validated private draft. Rejected inputs leave
// even logs, references and the last battle untouched; battle defeat is success.
function atomic(state: State, action: (draft: State) => ActionResult): ActionResult {
  let draft: State;
  try { draft = validatedState(state); }
  catch (error) { return failure(`状态无效：${error instanceof Error ? error.message : '无法验证'}`); }
  for (const key of Object.keys(draft)) {
    if (!Object.getOwnPropertyDescriptor(state, key)?.writable) return failure('状态只读，无法执行操作。');
  }
  if (draft.won) return failure(COMPLETED);
  const result = action(draft);
  if (result.ok) Object.assign(state, draft);
  return result;
}
export function build(state: State, id: string): ActionResult {
  return atomic(state, draft => {
    const reason = buildReason(draft, id);
    if (reason) return failure(reason);
    const building = getBuilding(id)!;
    pay(draft, buildingCost(draft, id));
    draft.construction = { id, remaining: constructionDays(draft, building) };
    const message = `${building.name}${draft.buildings[id] + 1}级开工，需${draft.construction.remaining}日。`;
    log(draft, message);
    return success(message);
  });
}
export function recruit(state: State, id: string, count: number): ActionResult {
  return atomic(state, draft => {
    const reason = recruitReason(draft, id, count);
    if (reason) return failure(reason);
    const unit = UNITS.find(entry => entry.id === id)!;
    const cost: Partial<Resources> = {};
    for (const key of RESOURCE_KEYS) cost[key] = (unit.cost[key] || 0) * count;
    pay(draft, cost);
    draft.army[id] += count;
    const message = `${count}名${unit.name}入列；驻军无日耗，出征另需粮草。`;
    log(draft, message);
    return success(message);
  });
}
function removeTroops(state: State, losses: number): void {
  const total = armySize(state);
  if (!total || !losses) return;
  let remaining = losses;
  const shares = UNITS.map(unit => {
    const exact = state.army[unit.id] * losses / total;
    const count = Math.floor(exact);
    state.army[unit.id] -= count;
    remaining -= count;
    return { id: unit.id, remainder: exact - count };
  }).sort((a, b) => b.remainder - a.remainder);
  for (const share of shares) {
    if (remaining && state.army[share.id] > 0) { state.army[share.id]--; remaining--; }
  }
}
export function endDay(state: State): ActionResult {
  return atomic(state, draft => {
    if (draft.day === Number.MAX_SAFE_INTEGER) return failure('日期已达安全数值上限。');
    const plan = harvestPlan(draft);
    for (const [id, amounts] of Object.entries(plan)) {
      for (const key of RESOURCE_KEYS) {
        draft.resources[key] += amounts[key];
        draft.ledger.sources[id].remaining[key] -= amounts[key];
      }
    }
    draft.day++;
    const message = '已推进一日，结算有限采集、工程与治理；驻军不耗粮。';
    if (draft.construction) {
      draft.construction.remaining--;
      if (draft.construction.remaining === 0) {
        const id = draft.construction.id;
        draft.buildings[id]++;
        draft.construction = null;
        log(draft, `${getBuilding(id)!.name}升至${draft.buildings[id]}级。`);
      }
    }
    for (const id of Object.keys(draft.owned)) draft.owned[id] = Math.min(100, draft.owned[id] + 3);
    return success(message);
  });
}
export function pacifyCost(state: State, id: string): number {
  const site = getSite(id);
  if (!site || !owns(state, id) || state.owned[id] >= 100) return 0;
  return Math.ceil((20 + site.power * 0.025 + site.region * 15) * Math.min(25, 100 - state.owned[id]) / 25);
}
export function pacify(state: State, siteId: string): ActionResult {
  return atomic(state, draft => {
    const site = getSite(siteId);
    if (!site || !owns(draft, siteId)) return failure('只能安抚已占领的属地。');
    if (draft.owned[siteId] === 100) return failure('该属地已安定，无需再次安抚。');
    const cost = pacifyCost(draft, siteId);
    if (draft.resources.gold < cost) return failure(`安抚需要银两${cost}。`);
    pay(draft, { gold: cost });
    draft.owned[siteId] = Math.min(100, draft.owned[siteId] + 25);
    const message = `${site.name}治安升至${draft.owned[siteId]}，属地收入增加。`;
    log(draft, message);
    return success(message);
  });
}
function routeReason(state: CampaignSnapshot, id: string): string {
  const site = getSite(id);
  if (!site) return '未知地点。';
  if (owns(state, id)) return '该地点已占领，不能重复获取战利品。';
  if (site.region > 0 && !owns(state, siteId(site.region - 1, 5))) return '先攻克上一州的州城，才能进入此州。';
  if (id === SITES[0].id) return '';
  if (!site.neighbors.some(neighbor => owns(state, neighbor))) return '道路尚未连通，请先占领相邻地点。';
  return '';
}
/** Route/ownership only. Food and army checks belong to attackReason. */
export function canAttack(state: State, siteId: string): boolean { return routeReason(state, siteId) === ''; }
function fortified(site: Site): boolean { return ['pass', 'city', 'fort', 'capital'].includes(site.kind); }
function defense(site: Site): number {
  const multiplier = site.kind === 'capital' ? 1.5 : site.kind === 'fort' ? 1.35 : site.kind === 'city' ? 1.25 : site.kind === 'pass' ? 1.2 : 1;
  return Math.ceil(site.power * multiplier * (site.region === 5 && fortified(site) ? 1.1 : 1));
}
function isTactic(tactic: unknown): tactic is Tactic { return tactic === 'steady' || tactic === 'assault' || tactic === 'ambush'; }
export function forecast(state: State, siteId: string, tactic: Tactic): { attack: number; defense: number; food: number; ratio: number } {
  const site = getSite(siteId);
  if (!site || !isTactic(tactic)) throw new Error('未知地点或战术。');
  const walls = fortified(site);
  const bonus = walls ? state.army.siege * 30 : (site.kind === 'bandit' || site.kind === 'village') ? state.army.cavalry * 4 : 0;
  const factor = tactic === 'assault' ? 1.2 : tactic === 'ambush' ? (walls ? 0.78 : 1.16) : 1;
  const terrain = site.region === 1 ? state.army.militia * 8 * 0.1
    : site.region === 2 && !walls ? state.army.cavalry * 24 * 0.25
    : site.region === 3 ? -state.army.cavalry * 24 * 0.2 + (walls ? state.army.siege * 68 * 0.15 : 0)
    : site.region === 4 ? state.army.archer * 13 * 0.2 - state.army.cavalry * 24 * 0.1 : 0;
  const attack = Math.max(0, Math.floor((power(state) + bonus + terrain) * factor));
  const guarded = defense(site);
  const foodFactor = tactic === 'assault' ? 1.35 : tactic === 'ambush' ? 0.8 : 1;
  const food = Math.ceil(Math.max(8, armySize(state) * 0.5 + site.region * 5) * foodFactor);
  return { attack, defense: guarded, food, ratio: attack / guarded };
}
export function attackReason(state: State, siteId: string, tactic: Tactic = 'steady'): string {
  if (state.won) return COMPLETED;
  if (!isTactic(tactic)) return '未知战术。';
  const route = routeReason(state, siteId);
  if (route) return route;
  if (armySize(state) === 0) return '没有可出征的军队，请先征兵。';
  const food = forecast(state, siteId, tactic).food;
  if (state.resources.food < food) return `出征粮草不足，需要粮食${food}。`;
  if (state.battles === Number.MAX_SAFE_INTEGER) return '战役次数已达安全数值上限。';
  return '';
}
function nominalReward(site: Site): Resources {
  const result = zeroResources();
  for (const key of RESOURCE_KEYS) result[key] = Math.floor(SITE_REWARD[site.kind][key] * (1 + site.region * 0.5));
  return result;
}
export function attack(state: State, siteId: string, tactic: Tactic): ActionResult {
  return atomic(state, draft => {
    if (!isTactic(tactic)) return failure('未知战术。');
    const reason = attackReason(draft, siteId, tactic);
    if (reason) return failure(reason);
    const site = getSite(siteId)!;
    // Store before any marching, casualties or loot, even if entry is a defeat.
    // A retry/backtrack never replaces the same region's safety point.
    if (site.region > draft.checkpoint.region) draft.checkpoint = { region: site.region, snapshot: snapshot(draft) };
    const estimate = forecast(draft, siteId, tactic);
    const won = estimate.attack >= estimate.defense;
    const casualtyFactor = tactic === 'assault' ? 1.7 : tactic === 'ambush' ? (fortified(site) ? 1.35 : 0.85) : 1;
    const rate = won ? Math.min(0.24, 0.10 * casualtyFactor / estimate.ratio) : Math.min(0.65, (0.30 + (1 - estimate.ratio) * 0.25) * casualtyFactor);
    const losses = Math.min(armySize(draft), Math.max(1, Math.ceil(armySize(draft) * rate)));
    pay(draft, { food: estimate.food });
    removeTroops(draft, losses);
    draft.battles++;
    const reward: Partial<Resources> = {};
    if (won) {
      draft.owned[siteId] = 45;
      const nominal = nominalReward(site);
      draft.ledger.loot[siteId] = { ...nominal };
      for (const key of RESOURCE_KEYS) {
        reward[key] = Math.min(nominal[key], capacity(draft) - draft.resources[key]);
        draft.resources[key] += reward[key]!;
        draft.ledger.discarded[key] += nominal[key] - reward[key]!;
      }
    }
    const text = `${won ? '攻克' : '未能攻克'}${site.name}，战力${grouped(estimate.attack)}对${grouped(estimate.defense)}，损失${grouped(losses)}。${won ? '战利品已入库，溢出不保留；请安抚属地。' : '未获得战利品，可休养征兵后再战。'}`;
    draft.lastBattle = { siteId, won, attack: estimate.attack, defense: estimate.defense, losses, reward, text };
    log(draft, text);
    draft.won = Object.keys(draft.owned).length === SITES.length;
    if (draft.won) {
      log(draft, `六州四十二地尽归一统！${COMPLETED}`);
      return success(`${text}${COMPLETED}`);
    }
    return success(text);
  });
}

// Saves are untrusted. Require every known field; discard harmless unknown
// fields only by rebuilding, never by filling defaults, clamping or migrating.
function invalid(message: string): never { throw new Error(`存档无效：${message}`); }
function record(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) invalid(`${name}必须为普通对象`);
  return value as Record<string, unknown>;
}
function integer(value: unknown, min: number, max: number, name: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) invalid(`${name}超出整数范围`);
  return value;
}
function text(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > TEXT_LIMIT) invalid(`${name}文本无效`);
  return value;
}
function boolean(value: unknown, name: string): boolean {
  if (typeof value !== 'boolean') invalid(`${name}必须为布尔值`);
  return value;
}
function safeTree(value: unknown, depth = 0, budget = { count: 0 }, seen = new Set<object>()): void {
  if (++budget.count > 10000 || depth > 12) invalid('数据过大或嵌套过深');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') { if (!Number.isFinite(value)) invalid('存在非有限数字'); return; }
  if (typeof value !== 'object') invalid('存在非JSON字段');
  if (seen.has(value)) invalid('存在循环引用');
  seen.add(value);
  if (Array.isArray(value)) {
    if (Object.getPrototypeOf(value) !== Array.prototype) invalid('数组原型无效');
  } else record(value, '字段');
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || key === '__proto__' || key === 'constructor' || key === 'prototype') invalid('存在危险字段');
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    if (!('value' in descriptor)) invalid('存在访问器字段');
    safeTree(descriptor.value, depth + 1, budget, seen);
  }
  seen.delete(value);
}
function validatedSnapshot(value: unknown): CampaignSnapshot {
  const source = record(value, '状态');
  if (source.version !== 2 || source.rulesVersion !== RULES_VERSION) throw new Error('不支持的存档或规则版本；旧版不迁移。');
  const buildingsSource = record(source.buildings, '建筑');
  const armySource = record(source.army, '军队');
  const ownedSource = record(source.owned, '属地');
  const resourcesSource = record(source.resources, '资源');
  const buildings: Record<string, number> = {};
  for (const building of BUILDINGS) {
    const min = ['hall', 'farm', 'lumber', 'homes', 'barracks'].includes(building.id) ? 1 : 0;
    buildings[building.id] = integer(buildingsSource[building.id], min, building.maxLevel, building.id);
  }
  for (const building of BUILDINGS) {
    if (building.id !== 'hall' && buildings[building.id] > buildings.hall + 1) invalid('建筑超出议事厅等级限制');
    if (buildings[building.id] > 0 && buildings.hall < requiredHall(building.id)) invalid('建筑尚未解锁');
  }
  const owned: Record<string, number> = {};
  for (const id of Object.keys(ownedSource)) {
    if (!getSite(id)) invalid('存在未知属地');
    owned[id] = integer(ownedSource[id], 0, 100, '治安');
  }
  // A legal conquest history is connected to the first bandit and each later
  // region has its preceding city. Order within those constraints is flexible.
  if (Object.keys(owned).length) {
    if (!Object.prototype.hasOwnProperty.call(owned, SITES[0].id)) invalid('属地缺少起始道路');
    const reached = new Set<string>();
    const queue = [SITES[0].id];
    while (queue.length) {
      const id = queue.pop()!;
      if (reached.has(id)) continue;
      reached.add(id);
      const site = getSite(id)!;
      if (site.region > 0 && !Object.prototype.hasOwnProperty.call(owned, siteId(site.region - 1, 5))) invalid('属地跨越未开启州界');
      for (const neighbor of site.neighbors) if (Object.prototype.hasOwnProperty.call(owned, neighbor) && !reached.has(neighbor)) queue.push(neighbor);
    }
    if (reached.size !== Object.keys(owned).length) invalid('属地道路不连通');
  }
  const state: CampaignSnapshot = { version: 2, rulesVersion: RULES_VERSION, seed: integer(source.seed, 0, 0xffffffff, '种子'), ledger: initialLedger(), policies: {}, day: integer(source.day, 1, Number.MAX_SAFE_INTEGER, '日期'),
    resources: zeroResources(), buildings, army: {}, owned, construction: null, logs: [],
    won: boolean(source.won, '胜利'), battles: integer(source.battles, 0, Number.MAX_SAFE_INTEGER, '战役次数'), lastBattle: null };
  for (const key of RESOURCE_KEYS) state.resources[key] = integer(resourcesSource[key], 0, storageCapacity(state), key);
  for (const unit of UNITS) {
    state.army[unit.id] = integer(armySource[unit.id], 0, troopCapacity(state), unit.id);
    if (state.army[unit.id] > 0 && (buildings.hall < unit.hall || buildings[UNIT_BUILDING[unit.id]] === 0)) invalid('军队含未解锁兵种');
  }
  if (troopCount(state) > troopCapacity(state)) invalid('军队超过军额');
  if (source.construction !== null) {
    const construction = record(source.construction, '工程');
    const building = typeof construction.id === 'string' ? getBuilding(construction.id) : undefined;
    if (!building || buildings[building.id] >= building.maxLevel) invalid('施工建筑无效');
    if (buildings.hall < requiredHall(building.id) || (building.id !== 'hall' && buildings[building.id] > buildings.hall)) invalid('施工建筑未解锁');
    state.construction = { id: building.id, remaining: integer(construction.remaining, 1, constructionDays(state, building), '施工天数') };
  }
  if (!Array.isArray(source.logs) || source.logs.length < 1 || source.logs.length > LOG_LIMIT) invalid('纪事数量无效');
  state.logs = Array.from(source.logs, entry => text(entry, '纪事'));
  if (state.won !== (Object.keys(owned).length === SITES.length)) invalid('统一标记与属地不一致');
  if (state.battles < Object.keys(owned).length || (state.battles === 0) !== (source.lastBattle === null)) invalid('战役历史不一致');
  if (source.lastBattle !== null) {
    const battle = record(source.lastBattle, '战报');
    const site = typeof battle.siteId === 'string' ? getSite(battle.siteId) : undefined;
    if (!site) invalid('战报地点无效');
    const won = boolean(battle.won, '战报胜负');
    const attack = integer(battle.attack, 1, 100000, '战报攻击');
    const guarded = integer(battle.defense, 1, 100000, '战报防御');
    if (guarded !== defense(site) || won !== (attack >= guarded) || won !== owns(state, site.id)) invalid('战报胜负与属地或攻防不一致');
    if (!won && state.battles <= Object.keys(owned).length) invalid('失败战役未计入历史');
    if (!won && routeReason(state, site.id) !== '') invalid('战报地点道路不通');
    const rewardSource = record(battle.reward, '战利品');
    const reward: Partial<Resources> = {};
    const nominal = nominalReward(site);
    for (const key of RESOURCE_KEYS) {
      if (Object.prototype.hasOwnProperty.call(rewardSource, key)) reward[key] = integer(rewardSource[key], 0, won ? nominal[key] : 0, '战利品');
    }
    state.lastBattle = { siteId: site.id, won, attack, defense: guarded,
      losses: integer(battle.losses, 1, troopCapacity(state), '战报损失'), reward, text: text(battle.text, '战报') };
  }
  const policies = record(source.policies, '政策');
  for (const [region, policy] of Object.entries(policies)) {
    if (!REGIONS.some(entry => String(entry.id) === region) || (policy !== 'civil' && policy !== 'military') || !owns(state, siteId(Number(region), 5))) invalid('政策未解锁或无效');
    state.policies[region] = policy;
  }
  state.ledger = validatedLedger(source.ledger, state);
  if (state.lastBattle?.won) {
    const nominal = nominalReward(getSite(state.lastBattle.siteId)!);
    for (const key of RESOURCE_KEYS) {
      const received = state.lastBattle.reward[key];
      if (received === undefined || state.ledger.discarded[key] < nominal[key] - received) invalid('战报入库与溢出账本不一致');
    }
  }
  return state;
}
function resourceRecord(value: unknown, name: string, expected?: Resources): Resources {
  const source = record(value, name);
  const result = zeroResources();
  if (Object.keys(source).length !== RESOURCE_KEYS.length) invalid(`${name}资源字段不完整`);
  for (const key of RESOURCE_KEYS) {
    result[key] = integer(source[key], 0, 10_000_000, name);
    if (expected && result[key] !== expected[key]) invalid(`${name}与固定预算不符`);
  }
  return result;
}
function validatedLedger(value: unknown, state: CampaignSnapshot): Ledger {
  const source = record(value, '账本');
  const ledger: Ledger = { initial: resourceRecord(source.initial, '初始库存', INITIAL), sources: {}, loot: {},
    consumed: resourceRecord(source.consumed, '累计消耗'), discarded: resourceRecord(source.discarded, '累计丢弃') };
  const sources = record(source.sources, '资源来源');
  const ids = ['home', ...SITES.map(site => site.id)];
  if (Object.keys(sources).length !== ids.length) invalid('资源来源数量不符');
  const harvested = zeroResources();
  const rewards = zeroResources();
  for (const id of ids) {
    const entry = record(sources[id], '资源来源');
    const budget = resourceRecord(entry.budget, '来源预算', sourceBudget(id));
    const remaining = resourceRecord(entry.remaining, '剩余储备');
    for (const key of RESOURCE_KEYS) {
      if (remaining[key] > budget[key] || (id !== 'home' && !owns(state, id) && remaining[key] !== budget[key])) invalid('储备超预算或未占领来源已开采');
      harvested[key] += budget[key] - remaining[key];
    }
    ledger.sources[id] = { budget, remaining };
  }
  const loot = record(source.loot, '已领取战利品');
  if (Object.keys(loot).length !== Object.keys(state.owned).length) invalid('战利品与属地数量不符');
  for (const id of Object.keys(loot)) {
    const site = getSite(id);
    if (!site || !owns(state, id)) invalid('未占领地点领取战利品');
    ledger.loot[id] = resourceRecord(loot[id], '战利品预算', nominalReward(site));
    for (const key of RESOURCE_KEYS) rewards[key] += ledger.loot[id][key];
  }
  for (const key of RESOURCE_KEYS) {
    if (ledger.discarded[key] > rewards[key]) invalid('只能丢弃溢出战利品');
    if (state.resources[key] + ledger.consumed[key] + ledger.discarded[key] !== INITIAL[key] + harvested[key] + rewards[key]) invalid('资源账本不守恒');
  }
  // A structural save check, not server proof: at least all extant construction
  // and recruited survivors must have been paid for. Casualties may cost more.
  const minimum = zeroResources();
  for (const building of BUILDINGS) {
    const initial = ['hall', 'farm', 'lumber', 'homes', 'barracks'].includes(building.id) ? 1 : 0;
    const final = state.buildings[building.id] + (state.construction?.id === building.id ? 1 : 0);
    for (let level = initial + 1; level <= final; level++) {
      for (const key of RESOURCE_KEYS) minimum[key] += (building.baseCost[key] || 0) * level ** 2;
    }
  }
  for (const unit of UNITS) {
    const recruited = Math.max(0, state.army[unit.id] - (unit.id === 'militia' ? 12 : 0));
    for (const key of RESOURCE_KEYS) minimum[key] += recruited * (unit.cost[key] || 0);
  }
  for (const key of RESOURCE_KEYS) if (ledger.consumed[key] < minimum[key]) invalid('建设或军队缺少支出');
  if (state.battles > Math.floor((ledger.consumed.food - minimum.food) / 7)) invalid('出征缺少粮食支出');
  return ledger;
}
function validatedState(value: unknown): State {
  safeTree(value);
  const source = record(value, '状态');
  const campaign = validatedSnapshot(source);
  const checkpoint = record(source.checkpoint, '检查点');
  const region = integer(checkpoint.region, 0, REGIONS.length - 1, '检查点州');
  const raw = record(checkpoint.snapshot, '检查点快照');
  if (Object.prototype.hasOwnProperty.call(raw, 'checkpoint') || Object.prototype.hasOwnProperty.call(raw, 'rewinds')) invalid('检查点不得递归或回退计数');
  const saved = validatedSnapshot(raw);
  if (saved.seed !== campaign.seed || saved.won || saved.day > campaign.day || saved.battles > campaign.battles) invalid('检查点与当前分支不一致');
  if (region === 0) {
    if (JSON.stringify(saved) !== JSON.stringify(validatedSnapshot(newGame(campaign.seed)))) invalid('初始检查点被改写');
  } else {
    if (!owns(saved, siteId(region - 1, 5)) || Object.keys(saved.owned).some(id => getSite(id)!.region >= region)) invalid('检查点不是入州前状态');
  }
  if (Object.keys(campaign.owned).some(id => getSite(id)!.region > region)
    || (campaign.lastBattle && getSite(campaign.lastBattle.siteId)!.region > region)) invalid('缺少入州检查点');
  for (const id of Object.keys(saved.owned)) if (!owns(campaign, id) || campaign.owned[id] < saved.owned[id]) invalid('检查点属地与分支不一致');
  for (const [id, policy] of Object.entries(saved.policies)) if (campaign.policies[id] !== policy) invalid('检查点政策被改变');
  for (const building of BUILDINGS) if (campaign.buildings[building.id] < saved.buildings[building.id]) invalid('检查点建筑被撤销');
  if (saved.construction && campaign.buildings[saved.construction.id] === saved.buildings[saved.construction.id]
    && (campaign.construction?.id !== saved.construction.id || campaign.construction.remaining > saved.construction.remaining)) invalid('检查点工程丢失');
  for (const key of RESOURCE_KEYS) {
    if (campaign.ledger.consumed[key] < saved.ledger.consumed[key] || campaign.ledger.discarded[key] < saved.ledger.discarded[key]) invalid('检查点支出被撤销');
    for (const id of Object.keys(saved.ledger.sources)) {
      if (campaign.ledger.sources[id].remaining[key] > saved.ledger.sources[id].remaining[key]) invalid('检查点来源被补充');
    }
  }
  return { ...campaign, checkpoint: { region, snapshot: saved }, rewinds: integer(source.rewinds, 0, Number.MAX_SAFE_INTEGER, '回退次数') };
}
export function decodeSave(raw: string): State {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > SAVE_LIMIT) invalid('存档文本长度无效');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { invalid('JSON格式错误'); }
  return validatedState(value);
}
export function encodeSave(state: State): string {
  const raw = JSON.stringify(validatedState(state));
  if (raw.length > SAVE_LIMIT) invalid('存档文本过长');
  return raw;
}
