import { expect, it } from 'vitest';
import { kubectlReference } from '../src/renderer/ops-academy/kubectl-reference.js';
import { courses } from '../src/renderer/ops-academy/catalog.js';

it('labels real writes and previews differently and includes every rollout subcommand',()=>{
  expect(new Set(kubectlReference.map(c=>c.id)).size).toBe(kubectlReference.length);
  const verbs=new Set<string>();
  for (const card of kubectlReference) {
    expect(card.command.startsWith('kubectl ')).toBe(true); expect(new URL(card.source).hostname).toBe('kubernetes.io');
    const match=card.command.match(/\brollout (history|undo|status|restart|pause|resume)\b/);
    if (match) {
      verbs.add(match[1]);
      expect(card.effect).toBe(card.command.includes('--dry-run=server')?'preview':['history','status'].includes(match[1])?'read':'change');
    }
  }
  expect(verbs.size).toBe(6);
  const course=courses.find(c=>c.id==='kubernetes')!;
  expect(course.lessons.map(l=>l.id)).toEqual(expect.arrayContaining(['rollout','rollout-history','rollout-undo','rollout-wait','rollout-controls','api-discovery','wait-for-ready']));
  expect(course.lessons.findIndex(l=>l.id==='rollout-undo')).toBe(course.lessons.findIndex(l=>l.id==='rollout-history')+1);
});
