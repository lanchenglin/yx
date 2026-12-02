import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localProgress, SAVE_KEY, ROUTES } from '../../../games/echo-gates-cocos/assets/RelayProgress.ts';

const store = (initial = null) => { let value=initial; return { getItem: () => value, setItem: (k,v) => { assert.equal(k,SAVE_KEY); value=v; } }; };
test('three routes have distinct sequences and only valid targets',()=>{
  assert.deepEqual(ROUTES[0],[1,0,2]);assert.deepEqual(ROUTES.map(s=>s.length),[3,4,5]);
  assert.ok(ROUTES.every(s=>s.every(x=>x===0 || x===1 || x===2)));
});
test('winning unlocks one station; restarting cannot unlock a further one',()=>{
  const db=store(), a=localProgress(db);assert.equal(a.advance(),false);
  a.clearStation(); a.clearStation(); assert.equal(a.cleared,1); assert.ok(a.advance());
  const b=localProgress(db);assert.equal(b.station,1);assert.equal(b.cleared,1);assert.equal(b.advance(),false);
  b.clearStation();b.advance();b.clearStation();b.advance();assert.equal(b.station,0);assert.equal(b.cleared,3);
  assert.deepEqual(JSON.parse(db.getItem()),{version:1,station:0,cleared:3});
});
test('damaged/future saves stay untouched; a new game still plays in memory',()=>{
  for(const original of ['{','null','{"version":2,"station":1,"cleared":2}','{"version":1,"station":2,"cleared":0}']) {
    const db=store(original),g=localProgress(db); assert.equal(g.station,0);g.clearStation();assert.ok(g.advance());assert.equal(db.getItem(),original);
  }
});
test('unavailable or full storage never blocks gameplay',()=>{
  for(const read of [()=>null,()=>{throw Error('disabled')}]) {
    const g=localProgress({getItem:read,setItem(){throw Error('quota')}});g.clearStation();assert.ok(g.advance());assert.equal(g.station,1);
  }
});
