// Run with Bun from any directory. Only this file owns the generated Markdown index.
import { readFileSync, writeFileSync } from 'node:fs';
import { courses } from '../../src/renderer/ops-academy/catalog.js';
import { handbooks, effectLabels, type Handbook } from '../../src/renderer/ops-academy/references/index.js';
const dest = new URL('../../docs/ops-academy/curriculum.md', import.meta.url);
const rows = courses.flatMap(c => c.lessons);
const output = ['# 运维学堂 · 课程手册', '',
  `共 ${courses.length} 门大关、${rows.length} 个小关、${rows.reduce((n,l)=>n+l.questions.length,0)} 道单选题。每道都有四个选项及逐项解释。`, '',
  '本页从当前题库生成，可直接当成学习笔记。不需要登录学堂，也不用接触生产环境；小关题量随知识点深度变化，「练三题」不限制完整小关。章节末的链接用于核对文档和版本差异。', '',
  ...courses.flatMap((c,i) => [`## ${i+1}. ${c.title}`, '', c.intro, '', ...c.lessons.flatMap((l,j)=>[
    `### ${i+1}.${j+1} ${l.title}`, '', l.goal, '', ...(l.notes??[]).map(v=>`- ${v}`), '',
    `**练什么（${l.questions.length} 题）：**`, ...l.questions.map(q=>`- ${q.stem}`), '',
    '参考：'+l.sources.map(s=>`[${s.label}](${s.url})`).join(' · '), '',
  ])]),
].join('\n');
function commandPage(book: Handbook) {
  const groups = [...new Set(book.cards.map(c => c.group))];
  return [`# ${book.title} 命令速查`, '', `共 ${book.cards.length} 张卡片。${book.context}`, '',
    `仅用于教学和人工核对，学堂不执行命令。[打开网页手册](http://127.0.0.1:43123/?view=commands&tool=${book.id})。`, '',
    ...(book.id === 'kubectl' ? ['第一次学回滚，建议先读[恢复到 revision 12 的完整步骤](rollout.md)。', ''] : []),
    ...groups.flatMap(group => [`## ${group}`, '', ...book.cards.filter(c => c.group === group).flatMap(c => [
      `### ${c.task} · ${effectLabels[c.effect]}`, '', '```text', c.command, '```', '', c.detail, '', `[官方参考](${c.source})`, '',
    ])]),
  ].join('\n');
}
const manuals: [URL, string][] = handbooks.map(b => [new URL(`../../docs/ops-academy/${b.id}.md`, import.meta.url), commandPage(b)]);
for (const [file, text] of [[dest, output] as const, ...manuals]) {
  if (process.argv.includes('--check')) {
    if (readFileSync(file,'utf8') !== text) { console.error('手册落后于课程或命令卡：运行 bun run academy:catalog'); process.exitCode=1; }
  } else writeFileSync(file,text);
}
