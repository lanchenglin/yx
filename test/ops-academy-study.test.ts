// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { courses } from '../src/renderer/ops-academy/catalog.js';
import { allQuestions, dailyPractice, loadProgress, orderedChoices, recordAnswer, saveProgress, STORAGE_KEY } from '../src/renderer/ops-academy/study.js';

const refs = allQuestions(courses);
beforeEach(() => localStorage.removeItem(STORAGE_KEY));

describe('real curriculum and local study data', () => {
  it('provides separate everyday Kubernetes and component learning with complete questions and source-backed notes', () => {
    expect(courses.map(c=>c.id)).toEqual(['linux','network','docker','kubernetes','components','mysql','nginx','redis','kafka','zookeeper','troubleshooting']);
    expect(courses.find(c=>c.id==='components')?.lessons.map(l=>l.id)).toEqual(expect.arrayContaining(['api-server','etcd','kubelet','container-runtime','service-proxy','cluster-dns','cni','csi','metrics-server','ingress-controller','cloud-controller']));
    const keys=new Set<string>();
    for (const c of courses) {
      expect(new Set(c.lessons.map(l=>l.id)).size).toBe(c.lessons.length);
      for (const l of c.lessons) {
        expect(l.questions.length).toBeGreaterThanOrEqual(2);
        expect(l.notes?.length).toBeGreaterThan(0); expect(l.sources.length).toBeGreaterThan(0);
        for (const source of l.sources) { expect(new URL(source.url).protocol).toBe('https:'); expect(source.label.trim()).toBeTruthy(); }
      }
    }
    for(const {key,question:q} of refs){
      expect(key).toMatch(/^[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+$/); expect(keys.has(key)).toBe(false); keys.add(key);
      expect(q.stem.trim()).toBeTruthy();expect(q.choices).toHaveLength(4); expect(new Set(q.choices.map(c=>c[0].trim())).size).toBe(4);
      expect(Number.isInteger(q.answer) && q.answer>=0 && q.answer<4).toBe(true);
      for(const [text,why] of q.choices) { expect(text.trim()).toBeTruthy(); expect(why.trim()).toBeTruthy(); }
      if(q.kind==='output') expect(q.evidence?.trim()).toBeTruthy();
    }
    expect(refs.length).toBeGreaterThanOrEqual(120);
  });
  it('keeps the canonical correct answer but changes its display position on a repeat',()=>{
    const r=refs[0], original=loadProgress(); const order=orderedChoices(r,original);
    expect(orderedChoices(r,original)).toEqual(order);
    const next=recordAnswer(original,r.key,false);
    expect(orderedChoices(r,next).slice().sort()).toEqual([0,1,2,3]);
    expect(orderedChoices(r,next).indexOf(r.question.answer)).not.toBe(order.indexOf(r.question.answer));
    expect(original.answered).toEqual({});
    const corrected=recordAnswer(next,r.key,true);expect(corrected.answered[r.key]).toEqual({attempts:2,correct:1,lastCorrect:true});
  });
  it('daily practice picks mistakes before unseen questions, without repeats or modifying the bookmark',()=>{
    const [a,b]=refs;let p={...loadProgress(),resume:a.key}; p={...p,answered:recordAnswer(p,b.key,false).answered};
    const day=new Date(2026,11,2);const set=dailyPractice(refs,p,day);
    expect(set[0].key).toBe(b.key);expect(new Set(set.map(r=>r.key)).size).toBe(3);expect(dailyPractice(refs,p,day)).toEqual(set);expect(p.resume).toBe(a.key);
  });
  it('persists a valid record but refuses to overwrite future and inconsistent progress',()=>{
    const ok=recordAnswer(loadProgress(),refs[0].key,true);expect(saveProgress(ok)).toBe(true);expect(loadProgress()).toEqual(ok);
    for(const raw of ['{"version":2}', '{',JSON.stringify({...ok,answered:{[refs[0].key]:{attempts:1,correct:2,lastCorrect:true}}})]){
      localStorage.setItem(STORAGE_KEY,raw);expect(loadProgress().answered).toEqual({});expect(saveProgress(ok)).toBe(false);expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
    }
  });
});

it('teaches depth selectively in every course, without capping full lessons or retiring old MySQL bookmarks',()=>{
  for(const course of courses) expect(Math.max(...course.lessons.map(l=>l.questions.length)),course.id).toBeGreaterThanOrEqual(6);
  const mysql=courses.find(c=>c.id==='mysql')!;
  for(const [id,old] of Object.entries({
    'replication-path':['vertical-status','apply-stall','async-read'], gtid:['gtid-gap','subset-order','checkpoint-limit'],
    lag:['lag-null','lag-zero','delayed'], backup:['readonly','seed-evidence','past-state'],
  })) {
    const lesson=mysql.lessons.find(l=>l.id===id)!;
    expect(lesson.questions.map(q=>q.id).slice(0,3)).toEqual(old);
    expect(lesson.questions.length).toBeGreaterThan(5);
  }
  const steps=refs.filter(r=>r.course.id==='mysql' && r.lesson.id==='replication-path');
  let p=loadProgress();for(const r of steps.slice(0,3)) p=recordAnswer(p,r.key,true);
  p={...p,resume:steps[3].key};expect(saveProgress(p)).toBe(true);
  expect(loadProgress().resume).toBe(steps[3].key);
  expect(dailyPractice(refs,loadProgress())).toHaveLength(3);
});

it('keeps the four termination paths and Linux Service mode and incident lessons reachable by their published links',()=>{
  const subjects={kubernetes:['deployment-terminating','pod-shutdown','termination-blockers','terminating-traffic'], components:['proxy-iptables-ipvs','proxy-mode-evidence','service-node-skew']};
  for (const [id,keys] of Object.entries(subjects)) {
    const c=courses.find(c=>c.id===id)!;const lessons=keys.map(k=>c.lessons.find(l=>l.id===k)!);
    expect(lessons.every(l=>l?.questions.length>=5)).toBe(true);
    expect(new Set(lessons.flatMap(l=>l.questions.map(q=>q.stem))).size).toBe(lessons.flatMap(l=>l.questions).length);
  }
});
