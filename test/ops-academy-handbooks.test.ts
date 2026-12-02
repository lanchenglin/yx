import { expect, it } from 'vitest';
import { handbooks } from '../src/renderer/ops-academy/references/index.js';
import { incidentCases } from '../src/renderer/ops-academy/courses/incident-cases.js';

it('each product has distinct usable examples, with per-card scope and official references',()=>{
  expect(handbooks.map(b=>b.id)).toEqual(['kubectl','docker','mysql','nginx','redis','kafka','zookeeper']);
  const ids=new Set<string>();
  for (const b of handbooks) {
    expect(b.cards.length).toBeGreaterThanOrEqual(12);
    expect(new Set(b.cards.map(c=>c.command.trim())).size).toBe(b.cards.length);
    for (const c of b.cards) {
      expect(c.id).toMatch(/^[a-z0-9-]+$/);expect(ids.has(c.id)).toBe(false);ids.add(c.id);
      expect(c.group.trim() && c.task.trim() && c.detail.trim() && c.command.trim()).toBeTruthy();
      expect(['read','preview','change']).toContain(c.effect);expect(new URL(c.source).protocol).toBe('https:');
    }
  }
  expect(handbooks[0].cards.length).toBeGreaterThan(43);
  expect(incidentCases.map(x=>x.id)).toEqual(expect.arrayContaining(['fd-exhaustion','cpu-quota','oom-evidence','creating-pod']));
});
