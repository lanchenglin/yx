import { useState } from 'react';
import { kubectlReference, type CommandCard } from './kubectl-reference.js';

const effects: Record<CommandCard['effect'], string> = {read:'只读观察',preview:'变更预演',change:'写入变更'};
const groups = [...new Set(kubectlReference.map(card => card.group))];

export function KubectlDesk() {
  const [query,setQuery] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '');
  const [group,setGroup] = useState('');
  const [effect,setEffect] = useState('');
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const cards = kubectlReference.filter(card => {
    const text=[card.task,card.command,card.detail,card.group,effects[card.effect]].join(' ').toLowerCase();
    return (!group || group===card.group) && (!effect || effect===card.effect) && terms.every(q=>text.includes(q));
  });
  return <section className="oa-reading" aria-labelledby="oa-kubectl-heading">
    <p className="oa-eyebrow">值班手册 · Kubernetes</p><h1 id="oa-kubectl-heading" data-page-heading tabIndex={-1}>kubectl 命令手册</h1>
    <p>按任务浏览或输入关键词（如「回滚」「rollout」「--previous」）。所有命令均为教学文本，页面不会执行；写入操作需单独确认权限、目标和变更窗口。</p>
    <details className="oa-reading-notes"><summary>先读示例：怎样安全理解回滚到 revision 12？</summary>
      <ol><li>确认当前 context 和命名空间，用 <code>rollout history … --revision=12</code> 核对保留的 Pod 模板、镜像及发布记录。</li>
      <li>有需要时先服务端预演。只有获批且确认目标无误，才使用 <code>rollout undo … --to-revision=12</code>。这不会恢复数据库或独立的 ConfigMap 内容。</li>
      <li><code>rollout status … --timeout=5m</code> 最多观察五分钟，完成即返回；超时不取消发布。多次并发发布时核实本次新 revision，再决定是否固定观察它。</li>
      <li>结合副本数、事件、最近日志与业务检查签收，不能以 <code>rolled back</code> 代替业务恢复。</li></ol>
    </details>
    <div className="oa-search-panel">
      <label htmlFor="oa-kubectl-query">搜索 kubectl 命令及用途</label><input id="oa-kubectl-query" type="search" value={query} placeholder="例如：rollout history、回滚、EndpointSlice" onChange={e=>setQuery(e.target.value)} />
      <div className="oa-command-filters"><label>任务分类 <select value={group} onChange={e=>setGroup(e.target.value)}><option value="">全部分类</option>{groups.map(g=><option key={g}>{g}</option>)}</select></label>
      <label>操作性质 <select value={effect} onChange={e=>setEffect(e.target.value)}><option value="">全部性质</option>{Object.entries(effects).map(([id,s])=><option key={id} value={id}>{s}</option>)}</select></label></div>
    </div>
    <p role="status" className="oa-meta">当前显示 {cards.length} / {kubectlReference.length} 张命令卡</p>
    {!cards.length && <p className="oa-empty">未匹配到命令。可清除筛选，或改用资源名、子命令或参数搜索。 <button type="button" className="oa-back" onClick={()=>{setQuery('');setGroup('');setEffect('');}}>清除筛选</button></p>}
    {cards.map(card=><article key={card.id} className="oa-result oa-command-card"><p className="oa-meta">{card.group} · <strong data-effect={card.effect}>{effects[card.effect]}</strong></p><h2>{card.task}</h2>
      <pre className="oa-output" tabIndex={0}><code>{card.command}</code></pre><p>{card.detail}</p><a href={card.source} target="_blank" rel="noreferrer">官方命令参考</a></article>)}
  </section>;
}
