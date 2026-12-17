import { BUILDINGS, UNITS, SITES } from '../assets/Rules.ts';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function demand(condition, message, status = 400) {
  if (!condition) throw new HttpError(status, message);
}
export function record(value) {
  demand(value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.getPrototypeOf(value) === Object.prototype, 'Expected a plain object');
  return value;
}
export function fields(value, required, optional = []) {
  record(value);
  demand(required.every(key => Object.hasOwn(value, key))
    && Object.keys(value).every(key => required.includes(key) || optional.includes(key)), 'Missing or unknown fields');
  return value;
}
export function safeTree(value, depth = 0, budget = { nodes: 0 }) {
  demand(++budget.nodes <= 1000000 && depth <= 32, 'Data is too large or deeply nested');
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'number') { demand(Number.isFinite(value), 'Non-finite number'); return; }
  if (typeof value === 'string') { demand(value.length <= 200000, 'String is too long'); return; }
  demand(typeof value === 'object', 'Non-JSON data');
  if (!Array.isArray(value)) record(value);
  for (const [key, entry] of Object.entries(value)) {
    demand(!['__proto__', 'constructor', 'prototype'].includes(key), 'Unsafe object key');
    safeTree(entry, depth + 1, budget);
  }
}
export function integer(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  demand(Number.isSafeInteger(value) && value >= min && value <= max, 'Invalid integer');
}
export function text(value, pattern = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,95}$/) {
  demand(typeof value === 'string' && pattern.test(value), 'Invalid identifier');
}
function choice(value, values) { demand(values.includes(value), 'Unknown command value'); }
function unit(id) { choice(id, UNITS.map(entry => entry.id)); }
function site(id) { choice(id, SITES.map(entry => entry.id)); }
export function commandSchema(command) {
  record(command);
  switch (command.type) {
    case 'campaign': {
      const variants = { build: ['id'], recruit: ['id', 'count'], day: [], pacify: ['id'], policy: ['region', 'policy'], rewind: [], new: [] };
      demand(typeof command.action === 'string' && Object.hasOwn(variants, command.action), 'Unknown campaign action');
      fields(command, ['type', 'action', ...variants[command.action]]);
      if (command.action === 'build') choice(command.id, BUILDINGS.map(entry => entry.id));
      if (command.action === 'recruit') { unit(command.id); integer(command.count, 1, 10000); }
      if (command.action === 'pacify') site(command.id);
      if (command.action === 'policy') { integer(command.region, 0, 5); choice(command.policy, ['civil', 'military']); }
      break;
    }
    case 'attack':
      fields(command, ['type', 'siteId', 'tactic']); site(command.siteId); choice(command.tactic, ['steady', 'assault', 'ambush']); break;
    case 'loadout':
      fields(command, ['type', 'archiveId', 'loadout']); text(command.archiveId); record(command.loadout); break;
    case 'create-room':
      fields(command, ['type', 'archiveId']); text(command.archiveId); break;
    case 'join-room':
      fields(command, ['type', 'archiveId', 'code']); text(command.archiveId); text(command.code, /^[A-Z]{6}$/); break;
    case 'ready':
      fields(command, ['type', 'ready']); demand(typeof command.ready === 'boolean', 'Ready must be boolean'); break;
    case 'leave-room': fields(command, ['type']); break;
    case 'battle': {
      fields(command, ['type', 'order']); record(command.order);
      const order = command.order;
      const variants = { move: ['squadId', 'to'], split: ['squadId', 'unit', 'count'], merge: ['squadId', 'targetId'], recruit: ['unit', 'count', 'nodeId'], surrender: [] };
      demand(typeof order.type === 'string' && Object.hasOwn(variants, order.type), 'Unknown battle order');
      fields(order, ['type', ...variants[order.type]]);
      for (const key of ['squadId', 'targetId', 'to', 'nodeId']) if (Object.hasOwn(order, key)) text(order[key]);
      if (Object.hasOwn(order, 'unit')) unit(order.unit);
      if (Object.hasOwn(order, 'count')) integer(order.count, 1, 10000);
      break;
    }
    default: throw new HttpError(400, 'Unknown command type');
  }
}
export function actionSchema(body) {
  fields(body, ['actionId', 'expectedRevision', 'command']);
  text(body.actionId); integer(body.expectedRevision); commandSchema(body.command);
}
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
