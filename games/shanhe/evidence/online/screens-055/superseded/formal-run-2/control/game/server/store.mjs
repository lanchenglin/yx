import { open, mkdir, rename, unlink } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { decodeSave, encodeSave } from '../assets/Rules.ts';
import { validateArchive, validateLoadout } from '../assets/Archives.ts';
import { fields, record, safeTree, text, integer, demand, canonical } from './validation.mjs';

export const MAX_ARCHIVES = 24;
export const RECEIPT_LIMIT = 256;
const STORE_LIMIT = 64 * 1024 * 1024;

function validateMarker(marker) {
  if (marker === null) return;
  fields(marker, ['code', 'side', 'phase', 'players', 'reason'], ['result']);
  text(marker.code, /^[A-Z]{6}$/);
  demand(['a', 'b'].includes(marker.side) && ['waiting', 'playing', 'ended'].includes(marker.phase), 'Invalid room marker');
  demand(typeof marker.reason === 'string' && marker.reason.length <= 160, 'Invalid room reason');
  // Version 1 markers written before terminal summaries remain readable without a result.
  if (Object.hasOwn(marker, 'result')) {
    fields(marker.result, ['winner', 'reason']);
    demand(marker.phase === 'ended' && ['a', 'b', 'draw'].includes(marker.result.winner), 'Invalid terminal room result');
    demand(typeof marker.result.reason === 'string' && marker.result.reason.length > 0
      && marker.result.reason.length <= 160 && marker.result.reason === marker.reason, 'Invalid terminal room reason');
  }
  demand(Array.isArray(marker.players) && marker.players.length >= 1 && marker.players.length <= 2, 'Invalid room members');
  const sides = new Set();
  for (const member of marker.players) {
    fields(member, ['side', 'ready']);
    demand(['a', 'b'].includes(member.side) && typeof member.ready === 'boolean' && !sides.has(member.side), 'Invalid room member');
    sides.add(member.side);
  }
  demand(sides.has(marker.side), 'Missing own room side');
}
function validateStore(store, maxSessions) {
  fields(store, ['version', 'players']);
  demand(store.version === 1 && Array.isArray(store.players) && store.players.length <= maxSessions, 'Unknown or oversized server store');
  const ids = new Set(), tokens = new Set(), campaigns = new Set();
  for (const player of store.players) {
    fields(player, ['id', 'token', 'revision', 'campaignId', 'campaign', 'archives', 'loadouts', 'selectedArchiveId', 'receipts', 'room']);
    text(player.id, /^demo_[a-f0-9]{32}$/); text(player.token, /^[a-f0-9]{64}$/); text(player.campaignId, /^[a-f0-9]{32}$/);
    demand(!ids.has(player.id) && !tokens.has(player.token) && !campaigns.has(player.campaignId), 'Duplicate server identity');
    ids.add(player.id); tokens.add(player.token); campaigns.add(player.campaignId);
    integer(player.revision);
    const checkedCampaign = decodeSave(encodeSave(player.campaign));
    demand(canonical(checkedCampaign) === canonical(player.campaign), 'Unknown campaign fields in server store');
    player.campaign = checkedCampaign;
    demand(Array.isArray(player.archives) && player.archives.length <= MAX_ARCHIVES, 'Invalid archive count');
    player.archives = player.archives.map(archive => {
      const checked = validateArchive(archive);
      demand(canonical(checked) === canonical(archive), 'Unknown archive state fields in server store');
      return checked;
    });
    const ownIds = new Set();
    for (const archive of player.archives) {
      text(archive.campaignId, /^[a-f0-9]{32}$/);
      demand(!ownIds.has(archive.id), 'Duplicate archive');
      if (archive.campaignId !== player.campaignId) {
        demand(!campaigns.has(archive.campaignId), 'Archive shared between players'); campaigns.add(archive.campaignId);
      }
      ownIds.add(archive.id);
    }
    const current = player.archives.find(archive => archive.campaignId === player.campaignId);
    demand(player.campaign.won === Boolean(current), 'Completion and server archive disagree');
    if (current) demand(encodeSave(current.finalState) === encodeSave(player.campaign), 'Current archive and campaign disagree');
    record(player.loadouts);
    demand(Object.keys(player.loadouts).length === ownIds.size && Object.keys(player.loadouts).every(id => ownIds.has(id)), 'Draft ownership mismatch');
    for (const archive of player.archives) player.loadouts[archive.id] = validateLoadout(archive, player.loadouts[archive.id]);
    demand(player.selectedArchiveId === null || ownIds.has(player.selectedArchiveId), 'Selected archive not owned');
    demand(Array.isArray(player.receipts) && player.receipts.length <= RECEIPT_LIMIT, 'Invalid receipt cache');
    const actionIds = new Set();
    for (const receipt of player.receipts) {
      fields(receipt, ['actionId', 'fingerprint', 'ok', 'message', 'revision'], ['status']);
      if (receipt.status !== undefined) integer(receipt.status, 400, 599);
      text(receipt.actionId); text(receipt.fingerprint, /^[a-f0-9]{64}$/); integer(receipt.revision, 0, player.revision);
      demand(typeof receipt.ok === 'boolean' && typeof receipt.message === 'string' && receipt.message.length <= 2000 && !actionIds.has(receipt.actionId), 'Invalid receipt');
      actionIds.add(receipt.actionId);
    }
    validateMarker(player.room);
  }
  return store;
}

export async function openStore(dataFile, maxSessions) {
  const path = resolve(dataFile);
  let value;
  try {
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const info = await file.stat();
      demand(info.isFile() && info.size <= STORE_LIMIT, 'Invalid server store file');
      value = JSON.parse(await file.readFile('utf8'));
    } finally { await file.close(); }
    safeTree(value);
    value = validateStore(value, maxSessions);
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Server store is invalid or unreadable; existing data was not replaced', { cause: error });
    value = { version: 1, players: [] };
  }
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  async function save(next) {
    // Keep writes within the same structural bounds that startup can restore.
    safeTree(next);
    const bytes = JSON.stringify(next);
    demand(Buffer.byteLength(bytes) <= STORE_LIMIT, 'Server store capacity exceeded', 503);
    const temporary = `${path}.${randomBytes(12).toString('hex')}.tmp`;
    let file;
    try {
      file = await open(temporary, 'wx', 0o600);
      await file.writeFile(bytes, 'utf8');
      await file.sync();
      await file.close(); file = undefined;
      await rename(temporary, path);
      // Rename is the commit point: never report failure after committing it.
    } catch (error) {
      if (file) await file.close().catch(() => {});
      await unlink(temporary).catch(() => {});
      throw new Error('Server persistence unavailable; command was not committed', { cause: error });
    }
  }
  // Interrupted matches cannot be resumed from a client snapshot or grant a win.
  let interrupted = false;
  for (const player of value.players) {
    if (player.room && player.room.phase !== 'ended') {
      player.room.phase = 'ended'; player.room.reason = 'server restart'; interrupted = true;
    }
  }
  if (interrupted) await save(value);
  return { value, save, path };
}
