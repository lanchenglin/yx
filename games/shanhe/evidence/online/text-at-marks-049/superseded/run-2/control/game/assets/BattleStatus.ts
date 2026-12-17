import { BATTLE_NODES, BATTLE_RULES } from './Battle.ts';
import type { BattleView } from './Battle.ts';
import { UNITS, RESOURCE_KEYS } from './Rules.ts';

/** Selected own squad only; a stale or enemy ID never falls back to another army. */
export function ownSquadStatus(view: BattleView, squadId: string) {
  const squad = view.squads.find(item => item.id === squadId && item.side === view.side);
  if (!squad) return null;
  const name = (id: string) => BATTLE_NODES.find(node => node.id === id)?.name || '未知地点';
  const members = UNITS.map(unit => `${unit.name} ${squad.units[unit.id]}`);
  return {
    composition: `${members.slice(0, 2).join(' · ')}\n${members.slice(2).join(' · ')}`,
    position: squad.moving
      ? `行军：${name(squad.moving.from)} → ${name(squad.moving.to)} · ${squad.moving.remaining}秒`
      : `驻地：${name(squad.nodeId)}`,
    supply: squad.supplied ? '补给畅通' : '补给中断 · 尽快连通粮道',
  };
}

/** Recruitment hint from visible friendly roads only. Food/technology/costs are
 * separate checks; a selected squad's supply flag says nothing about another camp.
 * The authority revalidates connectivity and occupancy when the command arrives.
 */
export function campSupplyReason(view: BattleView, nodeId: string): string {
  const definitions = new Map(BATTLE_NODES.map(node => [node.id, node]));
  const target = definitions.get(nodeId);
  if (!target || (target.kind !== 'home' && target.kind !== 'camp')) return '请选择本营或前营';
  const visible = new Map(view.nodes.filter(node => node.visible).map(node => [node.id, node]));
  if (visible.get(nodeId)?.owner !== view.side) return '需要己方营地';
  const blocked = new Set(view.squads.filter(squad => squad.side !== view.side && !squad.moving
    && visible.has(squad.nodeId)).map(squad => squad.nodeId));
  if (blocked.has(nodeId)) return '营地有敌军，无法补兵';
  const homeId = `home-${view.side}`, home = visible.get(homeId);
  if (home?.owner !== view.side || home.homeHp === null || home.homeHp <= 0 || blocked.has(homeId)) {
    return '本营受阻，补给未连通';
  }
  const connected = new Set([homeId]), queue = [homeId];
  for (let i = 0; i < queue.length; i++) {
    for (const neighbor of definitions.get(queue[i])!.neighbors) {
      if (!connected.has(neighbor) && visible.get(neighbor)?.owner === view.side && !blocked.has(neighbor)) {
        connected.add(neighbor); queue.push(neighbor);
      }
    }
  }
  return connected.has(nodeId) ? '' : '未连通己方粮道';
}

/** Only the active expedition's own capability list is authoritative. Do not infer
 * technology from the currently browsed archive (which can be a different one).
 */
export function battleRecruitReason(view: BattleView, nodeId: string, unitId: string, count: number): string {
  if (view.status !== 'playing') return '战场已结束';
  const unit = UNITS.find(item => item.id === unitId);
  if (!unit) return '未知兵种';
  if (!Number.isSafeInteger(count) || count < 1 || count > BATTLE_RULES.armyCapacity) return '补兵数量无效';
  if (!view.unlockedUnits) return '请同步兵种科技';
  if (!view.unlockedUnits.includes(unit.id)) return '兵种尚未解锁';
  const supply = campSupplyReason(view, nodeId);
  if (supply) return supply;
  const squads = view.squads.filter(squad => squad.side === view.side);
  if (squads.length >= BATTLE_RULES.squadSlots) return '队伍已满，先合并';
  if (squads.reduce((sum, squad) => sum + Object.values(squad.units).reduce((n, amount) => n + amount, 0), 0)
    + count > BATTLE_RULES.armyCapacity) return '超过战场军额';
  return RESOURCE_KEYS.some(key => view.resources[key] < (unit.cost[key] || 0) * count) ? '战场物资不足' : '';
}

export type HomeStatus = {
  hp: number | null;
  warning: 'unknown' | 'destroyed' | 'occupied' | 'nearby' | 'damaged' | 'unseen';
  text: string;
};

/** Presentation only. Never receives private BattleState or infers unseen routes. */
export function homeStatus(view: BattleView): HomeStatus {
  const id = `home-${view.side}`;
  const home = view.nodes.find(node => node.id === id);
  const hp = home?.visible ? home.homeHp : null;
  if (hp === null || hp === undefined) return { hp: null, warning: 'unknown', text: '本营城防未知 · 请同步战场' };
  const prefix = `本营城防 ${hp}`;
  if (hp <= 0) return { hp, warning: 'destroyed', text: `${prefix} · 本营已失守` };

  const visible = new Set(view.nodes.filter(node => node.visible).map(node => node.id));
  const nearby = new Set([id, ...(BATTLE_NODES.find(node => node.id === id)?.neighbors || [])]);
  const enemies = view.squads.filter(squad => squad.side !== view.side && (squad.moving
    ? visible.has(squad.moving.from) && visible.has(squad.moving.to)
    : visible.has(squad.nodeId)));
  if (enemies.some(squad => !squad.moving && squad.nodeId === id)) {
    return { hp, warning: 'occupied', text: `${prefix} · 已见敌军进入本营` };
  }
  if (enemies.some(squad => squad.moving
    ? nearby.has(squad.moving.from) || nearby.has(squad.moving.to)
    : nearby.has(squad.nodeId))) {
    return { hp, warning: 'nearby', text: `${prefix} · 已见近营敌军` };
  }
  if (hp < 100) return { hp, warning: 'damaged', text: `${prefix} · 城防受损，留意回防` };
  // Absence in this filtered snapshot does not establish safety outside vision.
  return { hp, warning: 'unseen', text: `${prefix} · 当前视野未见近营敌军` };
}

/** What the page says while the server has not heard from the other side of a room for some
 * seconds. Its armies keep their orders and send none; a match it does not come back to within
 * the grace is ours. The server judges all of that; this only repeats what it reports of the
 * other side, and says nothing when there is none or when it is here. */
export function foeAwayNotice(players: ReadonlyArray<{ side: string; connected: boolean }>, side: string): string {
  const foe = players.find(player => player.side !== side);
  return foe && !foe.connected ? '对手连接中断：宽限内不回来，本战判你获胜。' : '';
}
