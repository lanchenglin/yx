// Run with Bun from any directory. Only this file owns the generated Markdown index.
import { readFileSync, writeFileSync } from 'node:fs';
import { courses } from '../../src/renderer/ops-academy/catalog.js';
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
if (process.argv.includes('--check')) {
  if (readFileSync(dest,'utf8') !== output) { console.error('课程手册落后于题库：运行 bun run academy:catalog'); process.exitCode=1; }
} else writeFileSync(dest,output);
