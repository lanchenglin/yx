import test from 'node:test';
import assert from 'node:assert/strict';
import { freshProfile, readProfile, updateBest, finishRun } from '../assets/Profile.ts';
test('first launch accepts null/empty but protects corrupt/future records', () => {
  for (const raw of [null, '']) assert.equal(readProfile(raw).writable, true);
  for (const raw of ['broken', '{}', 'null', JSON.stringify({...freshProfile(),version:2}), JSON.stringify({...freshProfile(),wins:1}), JSON.stringify({...freshProfile(),bestSeconds:-1}), JSON.stringify({...freshProfile(),bestCombo:1.2})]) assert.equal(readProfile(raw).writable, false);
});
test('old v1 saves migrate tutorial completion without losing records', () => {
  const old = { ...freshProfile(), bestScore: 430, runs: 3 }; delete old.tutorialDone;
  const migrated = readProfile(JSON.stringify(old));
  assert.equal(migrated.writable, true); assert.equal(migrated.value.bestScore, 430); assert.equal(migrated.value.runs, 3); assert.equal(migrated.value.tutorialDone, false);
  assert.equal(readProfile(JSON.stringify({ ...old, tutorialDone: true })).value.tutorialDone, true);
  assert.equal(readProfile(JSON.stringify({ ...old, tutorialDone: 'yes' })).writable, false);
});
test('round trip and immutable best/finished run records', () => {
  const p = freshProfile();
  const result={score:230,time:81.4,bestCombo:8,phase:'dead'};
  const best=updateBest(p,result); assert.equal(best.runs,0); assert.equal(p.bestScore,0);
  const done=finishRun(best,result); assert.equal(done.runs,1); assert.equal(done.wins,0);
  const won=finishRun(done,{...result,score:600,phase:'won'}); assert.equal(won.wins,1); assert.equal(won.runs,2);
  assert.deepEqual(readProfile(JSON.stringify(won)),{value:won,writable:true});
});
