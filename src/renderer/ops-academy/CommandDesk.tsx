import { useState } from 'react';
import { effectLabels, handbooks } from './references/index.js';

export function CommandDesk() {
  const [bookId, setBookId] = useState(() => new URLSearchParams(window.location.search).get('tool') ?? 'kubectl');
  const book = handbooks.find(b => b.id === bookId) ?? handbooks[0];
  const groups = [...new Set(book.cards.map(card => card.group))];
  const [query,setQuery] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '');
  const [group,setGroup] = useState('');
  const [effect,setEffect] = useState('');
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const cards = book.cards.filter(card => {
    const text=[card.task,card.command,card.detail,card.group,effectLabels[card.effect]].join(' ').toLowerCase();
    return (!group || group===card.group) && (!effect || effect===card.effect) && terms.every(q=>text.includes(q));
  });
  return <section className="oa-reading" aria-labelledby="oa-kubectl-heading">
    <p className="oa-eyebrow">值班手册 · 运维命令</p><h1 id="oa-kubectl-heading" data-page-heading tabIndex={-1}>{book.title} 命令手册</h1>
    <p>{book.context} 所有命令均为教学文本，页面不会执行。</p>
    {book.id === 'kubectl' && <details className="oa-reading-notes"><summary>先读示例：怎样安全理解回滚到 revision 12？</summary>
      <ol><li>确认当前 context 和命名空间，用 <code>rollout history … --revision=12</code> 核对保留的 Pod 模板、镜像及发布记录。</li>
      <li>有需要时先服务端预演。只有获批且确认目标无误，才使用 <code>rollout undo … --to-revision=12</code>。这不会恢复数据库或独立的 ConfigMap 内容。</li>
      <li><code>rollout status … --timeout=5m</code> 最多观察五分钟，完成即返回；超时不取消发布。多次并发发布时核实本次新 revision，再决定是否固定观察它。</li>
      <li>结合副本数、事件、最近日志与业务检查签收，不能以 <code>rolled back</code> 代替业务恢复。</li></ol>
    </details>}
    <div className="oa-search-panel">
      <label htmlFor="oa-product">选择产品手册</label>
      <select id="oa-product" value={book.id} onChange={e=>{setBookId(e.target.value);setQuery('');setGroup('');setEffect('');}}>{handbooks.map(b=><option key={b.id} value={b.id}>{b.title}（{b.cards.length} 张）</option>)}</select>
      <label htmlFor="oa-kubectl-query">搜索 {book.title} 命令及用途</label><input id="oa-kubectl-query" type="search" value={query} placeholder={book.id === "kubectl" ? "例如：rollout history、回滚、EndpointSlice" : "输入命令、参数或任务关键词"} onChange={e=>setQuery(e.target.value)} />
      <div className="oa-command-filters"><label>任务分类 <select value={group} onChange={e=>setGroup(e.target.value)}><option value="">全部分类</option>{groups.map(g=><option key={g}>{g}</option>)}</select></label>
      <label>操作性质 <select value={effect} onChange={e=>setEffect(e.target.value)}><option value="">全部性质</option>{Object.entries(effectLabels).map(([id,s])=><option key={id} value={id}>{s}</option>)}</select></label></div>
    </div>
    <p role="status" className="oa-meta">当前显示 {cards.length} / {book.cards.length} 张命令卡</p>
    {!cards.length && <p className="oa-empty">未匹配到命令。可清除筛选，或改用资源名、子命令或参数搜索。 <button type="button" className="oa-back" onClick={()=>{setQuery('');setGroup('');setEffect('');}}>清除筛选</button></p>}
    {cards.map(card=><article key={card.id} className="oa-result oa-command-card"><p className="oa-meta">{card.group} · <strong data-effect={card.effect}>{effectLabels[card.effect]}</strong></p><h2>{card.task}</h2>
      <pre className="oa-output" tabIndex={0}><code>{card.command}</code></pre><p>{card.detail}</p><a href={card.source} target="_blank" rel="noreferrer">官方命令参考</a></article>)}
  </section>;
}
