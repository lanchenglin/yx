// Run with Bun from any directory. Only this file owns the generated Markdown index.
import { readFileSync, writeFileSync } from 'node:fs';
import { courses } from '../../src/renderer/ops-academy/catalog.js';
import { kubectlReference } from '../../src/renderer/ops-academy/kubectl-reference.js';
const dest = new URL('../../docs/ops-academy/curriculum.md', import.meta.url);
const rows = courses.flatMap(c => c.lessons);
const output = ['# 运维学堂 · 课程手册', '',
  `共 ${courses.length} 门大关、${rows.length} 个小关、${rows.reduce((n,l)=>n+l.questions.length,0)} 道单选题。每道都有四个选项及逐项解释。`, '',
  '本页从当前题库生成，可直接当成学习笔记。不需要登录学堂，也不用接触生产环境；章节末的链接用于核对文档和版本差异。', '',
  ...courses.flatMap((c,i) => [`## ${i+1}. ${c.title}`, '', c.intro, '', ...c.lessons.flatMap((l,j)=>[
    `### ${i+1}.${j+1} ${l.title}`, '', l.goal, '', ...(l.notes??[]).map(v=>`- ${v}`), '',
    `**练什么（${l.questions.length} 题）：**`, ...l.questions.map(q=>`- ${q.stem}`), '',
    '参考：'+l.sources.map(s=>`[${s.label}](${s.url})`).join(' · '), '',
  ])]),
].join('\n');
const effectLabels = {read:'只读观察',preview:'变更预演',change:'写入变更'} as const;
const commands = ['# kubectl 命令速查', '',
  `共 ${kubectlReference.length} 张卡片。命令仅用于教学和人工核对，不在学堂内执行。`, '',
  '第一次学回滚，建议先读[恢复到 revision 12 的完整步骤](rollout.md)。也可以打开[本机可搜索手册](http://127.0.0.1:43123/?view=kubectl)。', '',
  ...[...new Set(kubectlReference.map(c => c.group))].flatMap(group=>[`## ${group}`, '', ...kubectlReference.filter(c=>c.group===group).flatMap(c=>[
    `### ${c.task} · ${effectLabels[c.effect]}`, '', '```bash', c.command, '```', '', c.detail, '', `[官方参考](${c.source})`, '',
  ])]),
].join('\n');
for (const [file, text] of [[dest,output], [new URL('../../docs/ops-academy/kubectl.md', import.meta.url), commands]] as const) {
  if (process.argv.includes('--check')) {
    if (readFileSync(file,'utf8') !== text) { console.error('手册落后于课程或命令卡：运行 bun run academy:catalog'); process.exitCode=1; }
  } else writeFileSync(file,text);
}
