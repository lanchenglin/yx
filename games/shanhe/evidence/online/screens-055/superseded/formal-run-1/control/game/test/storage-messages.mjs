// Every message the storage can hand the page, composed as its code composes them and copied from nowhere.
//
//   atOpening  what the page keeps in the band that warns of a failed save from its opening until a new
//               campaign is saved: the message of a load that ends unreadable or unavailable
//   ofASave    what comes into that band afterwards: before the first read, what block() returns, the message
//               of a refused write, and what failure(error, fallback) makes of the fallback of a save with a reason
//   notice     what the page shows in the notice: the sentence of a legacy save — alone after a good load,
//               behind the message of an imported v2 campaign —, what block() returns when a new campaign is
//               asked for, and what failure(error, fallback) makes of the fallback of a new campaign or of a draft
//
// The messages of a load are had by loading the real storage over ports that hold what a browser can hold. The
// rest is read from the storage's own source: the reasons are what invalid() throws in ArchiveStorage.ts, and in
// Archives.ts behind the prefix it gives them. A new campaign that was saved says so in a message the page
// never shows; it is not here.
//
//   met  the ones a player can meet, chosen from the three lists by how they arise: the others pair a fallback
//        with a reason its own code cannot throw (a draft's reason behind the fallback of a new campaign, for
//        one), and are read for their size alone.
import { readFileSync } from 'node:fs';
import { ArchiveStorage, MAX_ARCHIVES, ARCHIVE_SAVE_KEY } from '../assets/ArchiveStorage.ts';
import { newGame, encodeSave, UNITS, RESOURCE_KEYS } from '../assets/Rules.ts';

const source = name => readFileSync(new URL(`../assets/${name}`, import.meta.url), 'utf8');
const ARCHIVE = source('ArchiveStorage.ts'), ARCHIVES = source('Archives.ts');
// A string with Chinese in it, in single quotes or between backticks, as the one argument of a call.
const argument = call => new RegExp(`${call}\\((?:'([^'\\n]*[一-鿿][^'\\n]*)'|\`([^\`\\n]*[一-鿿][^\`\\n]*)\`)\\)`, 'g');
const strings = (text, pattern) => [...text.matchAll(pattern)].map(match => match[1] ?? match[2]);
const own = (text, pattern) => text.match(pattern)?.[1];
const LONGEST_ID = [...UNITS.map(unit => unit.id), ...RESOURCE_KEYS].sort((a, b) => b.length - a.length)[0];
const fill = text => text.replace('${MAX_ARCHIVES}', String(MAX_ARCHIVES)).replace('${id}', LONGEST_ID);

// What invalid() throws: bare in ArchiveStorage.ts; in Archives.ts behind "本地档案或编队无效：".
const PREFIX = own(ARCHIVES, /function invalid\(message: string\): never \{ throw new Error\(`([^`]*)\$\{message\}`\); \}/);
const reasons = [...new Set([
  ...strings(ARCHIVE, argument('invalid')),
  ...strings(ARCHIVES, argument('invalid')).map(reason => PREFIX + reason),
].map(fill))];
for (const reason of reasons) if (!/[一-鿿]/.test(reason) || /\$\{/.test(reason)) throw new Error(`a reason not as expected: ${reason}`);

// The messages of a load, from the storage itself.
const key = name => own(ARCHIVE, new RegExp(`const ${name} = '([^']+)'`));
const port = (entries, denied = false) => ({
  getItem: name => { if (denied) throw new Error('SecurityError: The operation is insecure.'); return entries[name] ?? null; },
  setItem() { throw new Error('QuotaExceededError'); },
});
const legacy = entries => ({ ...entries, [key('LEGACY_SAVE_KEY')]: '{}' });
const broken = { [ARCHIVE_SAVE_KEY]: '{"version":1,"active":null}' };
const v2 = { [key('CAMPAIGN_SAVE_KEY')]: encodeSave(newGame()) };
const load = (entries, { denied = false, freshId = () => 'campaign-1' } = {}) => new ArchiveStorage(port(entries, denied), freshId).load();
const loads = {
  new: load({}),
  'new with a legacy save': load(legacy({})),
  unreadable: load(broken),
  'unreadable with a legacy save': load(legacy(broken)),
  unavailable: load({}, { denied: true }),
  'no id': load({}, { freshId: () => '' }),
  'no id with a legacy save': load(legacy({}), { freshId: () => '' }),
  imported: load(v2),
  'imported with a legacy save': load(legacy(v2)),
};
const LEGACY = own(ARCHIVE, /if \(legacyPresent\) message \+= '([^']+)';/);

const blocks = strings(ARCHIVE, /this\.block\('([^'\n]+)'\)/g);
const beforeLoad = own(ARCHIVE, /private blockedMessage = '([^']+)';/);
const failedWrite = own(ARCHIVE, /catch \{ return \{ ok: false, message: '([^'\n]+)' \}; \}/);
const fallbacks = strings(ARCHIVE, /failure\(error, '([^'\n]+)'\)/g);
const notSelected = own(ARCHIVE, /return \{ ok: false, message: '([^'\n]+)' \}; \n/);
const shown = names => names.map(name => loads[name].message);

export function storageMessages() {
  const behind = begin => fallbacks.filter(fallback => fallback.startsWith(begin)).flatMap(fallback => reasons.map(reason => fallback + reason));
  const atOpening = shown(['unreadable', 'unreadable with a legacy save', 'unavailable', 'no id', 'no id with a legacy save']);
  const ofASave = [...new Set([beforeLoad, ...blocks, failedWrite, ...behind('战役与统一档案未写入'), ...behind('档案编码失败')])];
  const notice = [...new Set([...shown(['new with a legacy save', 'imported', 'imported with a legacy save']),
    beforeLoad, ...blocks, notSelected, ...behind('新建战役已取消'), ...behind('出征草案未保存')])].filter(text => text);
  // How each arises is in the comment at the top of this file.
  // Of a save: the final state of a campaign that cannot be sealed because the library is full, and a profile
  // larger than the limit, behind each fallback that can carry them.
  const sealed = /^统一档案已满（\d+份）；本次最终状态/, tooBig = /^档案文本超过本机保存上限/;
  const reasonOf = text => text.slice(text.indexOf('：') + 1);
  const met = {
    atOpening,
    ofASave: ofASave.filter(text => blocks.includes(text) || text === failedWrite
      || /^(战役与统一档案未写入：|档案编码失败，未写入：)/.test(text) && [sealed, tooBig].some(shape => shape.test(reasonOf(text)))),
    notice: notice.filter(text => shown(['new with a legacy save', 'imported', 'imported with a legacy save']).includes(text)
      || blocks.includes(text) || text === notSelected
      || /^(新建战役已取消，原档案与当前进度未更改：统一档案已满，已有\d+份；不能|新建战役已取消，原档案与当前进度未更改：无法生成不重复的战役标识|新建战役已取消，原档案与当前进度未更改：安全备份位置已满|出征草案未保存：不能保存)/.test(text)),
  };
  // No list may be empty — a selector that finds nothing is a message nobody reads; how many each holds is for
  // the page tests to say.
  for (const [name, list] of Object.entries({ atOpening, ofASave, notice, 'met.atOpening': met.atOpening, 'met.ofASave': met.ofASave, 'met.notice': met.notice }))
    if (!list.length) throw new Error(`the storage's messages of ${name} are none`);
  return { atOpening, ofASave, notice, met, reasons, loads, failedWrite, blocks };
}
