import { useEffect, useRef, useState } from "react";
import { K8sFieldNotes } from "./K8sFieldNotes.js";
import { CommandDesk } from "./CommandDesk.js";
import { courses } from "./catalog.js";
import {
  allQuestions, dailyPractice, loadProgress, orderedChoices, recordAnswer, saveProgress,
  type Progress, type QuestionRef,
} from "./study.js";
import type { Course, Lesson, Question } from "./types.js";
import "./academy.css";

const kinds: Record<Question["kind"], string> = { case: "情境判断", output: "读输出", command: "选命令" };
const number = (n: number) => String(n).padStart(2, "0");
const letter = (n: number) => String.fromCharCode(65 + n);
type Mode = "lesson" | "daily" | "review";
type Run = { mode: Mode; queue: QuestionRef[]; index: number; count: number; correct: number };
type Page = "catalog" | "review" | "search" | "quiz" | "summary" | "kubectl";

function Sources({ lesson }: { lesson: Lesson }) {
  if (!lesson.sources.length) return null;
  return <details className="oa-sources">
    <summary>参考资料（{lesson.sources.length}）</summary>
    <ul>{lesson.sources.map(({ label, url }) => <li key={url}><a href={url} target="_blank" rel="noreferrer">{label}</a></li>)}</ul>
  </details>;
}

function LessonReading({ lesson }: { lesson: Lesson }) {
  if (!lesson.notes?.length && !lesson.sources.length) return null;
  return <details className="oa-reading-notes">
    <summary>先读懂：{lesson.title}</summary>
    {lesson.notes?.length ? <ul>{lesson.notes.map((note) => <li key={note}>{note}</li>)}</ul> : null}
    <K8sFieldNotes lessonId={lesson.id} />
    <Sources lesson={lesson} />
  </details>;
}

function Catalog({ course, selectCourse, progress, resume, startLesson, startDaily, hasQuestions }: {
  course?: Course; selectCourse: (course: Course) => void; progress: Progress; resume?: QuestionRef;
  startLesson: (course: Course, lesson: Lesson, key?: string) => void; startDaily: () => void; hasQuestions: boolean;
}) {
  const index = courses.findIndex((item) => item.id === course?.id);
  useEffect(() => {
    if (!course) return;
    const id = window.location.hash.slice(1);
    if (course.lessons.some(l => id === `lesson-${course.id}-${l.id}`)) document.getElementById(id)?.scrollIntoView?.();
  }, [course]);
  return <>
    <header className="oa-intro">
      <div><p className="oa-eyebrow">运维自学手册</p><h1 data-page-heading tabIndex={-1}>从现场线索，学会排查问题。</h1>
        <p>选一小关，先读组件与命令的要点，再用现场材料做判断。每关按知识点设置题量，可以分几次做；「练三题」只是快速抽练。不限时，不执行真实命令。</p>
      </div>
      <div className="oa-quick">
        <p className="oa-eyebrow">随手练习 · 跨课程抽题</p>
        <button type="button" className="oa-primary" disabled={!hasQuestions} onClick={startDaily}>练三题</button>
        {resume ? <><button type="button" className="oa-secondary" onClick={() => startLesson(resume.course, resume.lesson, resume.key)}>继续上次</button>
          <p>课程书签：{resume.course.title} · {resume.lesson.title}，第 {resume.lesson.questions.findIndex((q) => q.id === resume.question.id) + 1} 题</p></>
          : <p>{hasQuestions ? "还没有进行中的小关。任选一关开始，离开后可在这里继续。" : "暂时没有可练习的题目。"}</p>}
      </div>
    </header>
    <section className="oa-section" aria-labelledby="oa-catalog-title">
      <div className="oa-line"><h2 id="oa-catalog-title">课程目录</h2><span className="oa-meta">{courses.length} 个大关 · 自由选学</span></div>
      {!course ? <p className="oa-empty">暂无课程。</p> : <div className="oa-directory">
        <nav className="oa-course-list" aria-label="选择大关">{courses.map((item, i) =>
          <button type="button" key={item.id} aria-current={item.id === course.id ? "true" : undefined} onClick={() => selectCourse(item)}>
            <span className="oa-number" aria-hidden="true">{number(i + 1)}</span>{item.title}
          </button>)}
        </nav>
        <div className="oa-mobile-course"><label htmlFor="oa-course-picker">选择大关</label>
          <select id="oa-course-picker" value={course.id} onChange={(event) => { const item = courses.find((c) => c.id === event.target.value); if (item) selectCourse(item); }}>
            {courses.map((item, i) => <option key={item.id} value={item.id}>{number(i + 1)} · {item.title}</option>)}
          </select>
        </div>
        <section className="oa-chapter" aria-labelledby="oa-chapter-title">
          <p className="oa-eyebrow">大关 {number(index + 1)} / {number(courses.length)}</p><h3 id="oa-chapter-title">{course.title}</h3><p>{course.intro}</p>
          {!course.lessons.length && <p className="oa-empty">这个大关暂时没有小关，可选择其他大关。</p>}
          <ol className="oa-lessons">{course.lessons.map((lesson, i) => {
            const done = lesson.questions.filter((q) => progress.answered[`${course.id}/${lesson.id}/${q.id}`]?.attempts > 0).length;
            const firstNew = done > 0 && done < lesson.questions.length
              ? lesson.questions.find(q => !progress.answered[`${course.id}/${lesson.id}/${q.id}`]) : undefined;
            const entryKey = firstNew ? `${course.id}/${lesson.id}/${firstNew.id}` : undefined;
            return <li key={lesson.id} id={`lesson-${course.id}-${lesson.id}`}><div><p className="oa-meta">小关 {number(i + 1)} · {lesson.questions.length ? `已练 ${done} / ${lesson.questions.length} 题` : "暂无题目"}</p>
              <h4>{lesson.title}</h4><p>{lesson.goal}</p><LessonReading lesson={lesson} /></div>
              <button type="button" className="oa-secondary" disabled={!lesson.questions.length} aria-label={`练习小关：${lesson.title}`} onClick={() => startLesson(course, lesson, entryKey)}>{firstNew ? `从第 ${lesson.questions.indexOf(firstNew) + 1} 题续练` : done && done === lesson.questions.length ? "重练本关" : "进入小关"}</button>
            </li>;
          })}</ol>
        </section>
      </div>}
    </section>
  </>;
}

function matches(terms: string[], fields: string[]) {
  const text = fields.join("\n").toLowerCase();
  return terms.every((term) => text.includes(term));
}

function Search({ refs, startLesson }: { refs: QuestionRef[]; startLesson: (course: Course, lesson: Lesson, key?: string) => void }) {
  const [query, setQuery] = useState("");
  const [lookup, setLookup] = useState(false);
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const lessons = !terms.length || lookup ? [] : courses.flatMap((course) => course.lessons.flatMap((lesson) => {
    const fields = [course.title, course.intro, lesson.title, lesson.goal, ...(lesson.notes ?? [])];
    if (matches(terms, fields)) return [{ course, lesson, hit: undefined as Question | undefined }];
    const hit = lesson.questions.find((q) => matches(terms, [...fields, q.stem, q.evidence ?? "", ...q.choices.flat()]));
    return hit ? [{ course, lesson, hit }] : [];
  }));
  const entries = !terms.length || !lookup ? [] : refs.flatMap((ref) => {
    const context = [ref.course.title, ref.lesson.title, ref.question.stem, ref.question.evidence ?? ""];
    const choices = ref.question.choices.flatMap(([text, why], index) => matches(terms, [...context, text, why]) ? [{ text, why, index }] : []);
    return choices.length ? [{ ref, choices }] : [];
  });
  return <section className="oa-reading">
    <p className="oa-eyebrow">自学工具</p><h1 data-page-heading tabIndex={-1}>搜索与速查</h1>
    <p>搜课程可以从命中的小关开始练。查命令会显示匹配选项的适用条件，不代表可以直接执行。</p>
    <div className="oa-search-panel">
      <fieldset className="oa-switch"><legend>检索范围</legend>
        <label><input type="radio" name="oa-search-mode" checked={!lookup} onChange={() => setLookup(false)} />课程搜索</label>
        <label><input type="radio" name="oa-search-mode" checked={lookup} onChange={() => setLookup(true)} />命令速查</label>
      </fieldset>
      <label htmlFor="oa-search">{lookup ? "搜索命令、场景或选项解释" : "搜索课程、题目或选项"}</label>
      <input type="search" id="oa-search" value={query} placeholder="例如：磁盘、日志、df -h" onChange={(event) => setQuery(event.target.value)} />
    </div>
    <p role="status" className="oa-meta">{!terms.length ? "输入关键词开始检索。" : lookup ? `匹配到 ${entries.length} 道题的选项` : `匹配到 ${lessons.length} 个小关`}</p>
    {terms.length > 0 && !entries.length && !lessons.length && <p className="oa-empty">没有找到匹配内容。试试缩短关键词，或切换检索范围。</p>}
    {lessons.map(({ course, lesson, hit }) => <article className="oa-result" key={`${course.id}/${lesson.id}`}>
      <p className="oa-meta">{course.title}</p><h2>{lesson.title}</h2><p>{lesson.goal}</p>{hit && <p>匹配题目：{hit.stem}</p>}
      <LessonReading lesson={lesson} />
      <button type="button" className="oa-secondary" disabled={!lesson.questions.length} onClick={() => startLesson(course, lesson, hit && `${course.id}/${lesson.id}/${hit.id}`)}>{hit ? "从匹配题练起" : "练习这个小关"}</button>
    </article>)}
    {entries.map(({ ref, choices }) => <article className="oa-result" key={ref.key}>
      <p className="oa-meta">{ref.course.title} / {ref.lesson.title} · {kinds[ref.question.kind]}</p>
      <h2>{ref.question.stem}</h2>{ref.question.evidence && <pre className="oa-output" tabIndex={0}>{ref.question.evidence}</pre>}
      <dl>{choices.map(({ text, why, index }) => <div key={index}><dt><span className="oa-tag">{index === ref.question.answer ? "本题适用" : "非本题答案"}</span> {text}</dt><dd>{why}</dd></div>)}</dl>
    </article>)}
  </section>;
}

function Quiz({ run, progress, onAnswer, onNext, back }: { run: Run; progress: Progress; onAnswer: (correct: boolean) => void; onNext: () => void; back: () => void }) {
  const ref = run.queue[run.index];
  const { question, course, lesson } = ref;
  // Freeze the order for this attempt, including the explanation after progress changes.
  const [order] = useState(() => orderedChoices(ref, progress));
  const [chosen, setChosen] = useState<number | null>(null);
  const locked = useRef(false);
  const verdict = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (chosen !== null) verdict.current?.focus(); }, [chosen]);
  function choose(index: number) {
    if (locked.current) return;
    locked.current = true;
    setChosen(index);
    onAnswer(index === question.answer);
  }
  return <section className="oa-reading" aria-labelledby="oa-question">
    <button type="button" className="oa-back" onClick={back}>返回课程目录</button>
    <p className="oa-eyebrow">{run.mode === "lesson" ? "小关练习" : run.mode === "daily" ? "练三题" : "错题复习"} · 第 {run.index + 1} / {run.queue.length} 题</p>
    <p className="oa-meta">{course.title} / {lesson.title}</p>
    <article className="oa-question">
      <span className="oa-tag">{kinds[question.kind]}</span><h1 data-page-heading id="oa-question" tabIndex={-1}>{question.stem}</h1>
      <p className="oa-meta">本关目标：{lesson.goal}</p><LessonReading lesson={lesson} />
      {question.evidence && <figure><figcaption>现场材料</figcaption><pre className="oa-output" tabIndex={0}>{question.evidence}</pre></figure>}
      {chosen === null ? <p className="oa-hint">选择一个答案，提交后即可阅读四项解析。</p> : <div className="oa-verdict" data-correct={chosen === question.answer}>
        <h2 tabIndex={-1} ref={verdict}>{chosen === question.answer ? "答对了" : "答错了"} · 四项解析</h2>
        <p>你选了 {letter(order.indexOf(chosen))}，正确答案是 {letter(order.indexOf(question.answer))}。</p>
      </div>}
      <ol className="oa-choices" aria-label={chosen === null ? "答案选项" : "选项与解析"}>
        {order.map((index, pos) => {
          const [text, why] = question.choices[index];
          const selected = chosen === index;
          const correct = chosen !== null && question.answer === index;
          return <li key={index} data-result={correct ? "correct" : selected ? "incorrect" : undefined}>
            <button type="button" disabled={chosen !== null} onClick={() => choose(index)}><span className="oa-letter">{letter(pos)}</span><span>{text}</span></button>
            {chosen !== null && <div className="oa-explanation">
              {(selected || correct) && <strong>{[selected && "你的选择", correct && "正确选项"].filter(Boolean).join(" · ")}</strong>}
              <p>{why}</p>
            </div>}
          </li>;
        })}
      </ol>
      {chosen !== null && <div className="oa-quiz-actions"><button type="button" className="oa-primary" onClick={onNext}>{run.index + 1 < run.queue.length ? "下一题" : "查看结算"}</button></div>}
    </article>
  </section>;
}

export function Academy() {
  const [refs] = useState(() => allQuestions(courses));
  const [progress, setProgress] = useState(loadProgress);
  const [page, setPage] = useState<Page>(() => ["commands", "kubectl"].includes(new URLSearchParams(window.location.search).get("view") ?? "") ? "kubectl" : "catalog");
  const [course, setCourse] = useState<Course | undefined>(() => courses.find((c) => c.id === new URLSearchParams(window.location.search).get("course")) ?? refs.find((r) => r.key === progress.resume)?.course ?? courses[0]);
  const [run, setRun] = useState<Run | null>(null);
  const [saved, setSaved] = useState(true);
  const main = useRef<HTMLElement>(null);
  const location = page === "quiz" && run ? `${page}/${run.queue[run.index].key}` : page;
  const previous = useRef(location);
  useEffect(() => {
    if (previous.current !== location) main.current?.querySelector<HTMLElement>("[data-page-heading]")?.focus();
    previous.current = location;
  }, [location]);
  // A link to another lesson of the same course changes only the fragment;
  // the browser does not remount the SPA when the learner is already in a quiz.
  useEffect(() => {
    function followLesson() {
      const fragment = window.location.hash.slice(1);
      const target = courses.find(c => c.lessons.some(l => fragment === `lesson-${c.id}-${l.id}`));
      if (target) { setCourse(target); setPage("catalog"); }
    }
    window.addEventListener("hashchange", followLesson);
    return () => window.removeEventListener("hashchange", followLesson);
  }, []);
  const mistakes = refs.filter(({ key }) => progress.answered[key]?.lastCorrect === false);
  const resume = refs.find(({ key }) => key === progress.resume);
  function update(next: Progress) {
    setProgress(next);
    setSaved(saveProgress(next));
  }
  function start(mode: Mode, queue: QuestionRef[], index = 0) {
    if (!queue[index]) return;
    if (mode === "lesson") {
      setCourse(queue[index].course);
      update({ ...progress, resume: queue[index].key });
    }
    setRun({ mode, queue, index, correct: 0, count: 0 });
    setPage("quiz");
  }
  function startLesson(c: Course, lesson: Lesson, key?: string) {
    const queue = refs.filter((r) => r.course.id === c.id && r.lesson.id === lesson.id);
    start("lesson", queue, Math.max(0, queue.findIndex((r) => r.key === key)));
  }
  function answer(correct: boolean) {
    if (!run) return;
    const next = recordAnswer(progress, run.queue[run.index].key, correct);
    update(run.mode === "lesson" ? { ...next, resume: run.queue[run.index + 1]?.key ?? null } : next);
    setRun({ ...run, count: run.count + 1, correct: run.correct + Number(correct) });
  }
  const here = run?.queue[run.index];
  const nextLesson = here?.course.lessons.slice(here.course.lessons.findIndex((l) => l.id === here.lesson.id) + 1).find((l) => l.questions.length > 0);
  const back = () => setPage("catalog");
  return <div className="ops-academy" lang="zh-CN">
    <a className="oa-skip" href="#oa-main">跳到学习内容</a>
    <header className="oa-bar"><div className="oa-shell oa-bar-inner">
      <span className="oa-brand"><span className="oa-mark" aria-hidden="true">学</span>运维学堂</span>
      <nav aria-label="学堂导航">{([["catalog", "课程目录"], ["review", "错题复习"], ["search", "搜索与速查"], ["kubectl", "命令手册"]] as const).map(([dest, title]) =>
        <button type="button" key={dest} aria-current={dest === page ? "page" : undefined} onClick={() => setPage(dest)}>{title}</button>)}
      </nav>
    </div></header>
    <main className="oa-shell" id="oa-main" ref={main} tabIndex={-1}>
      {!saved && <p role="alert" className="oa-storage">浏览器未能保存进度。本页仍可练习，关闭后可能无法恢复。</p>}
      {page === "catalog" && <Catalog course={course} selectCourse={setCourse} progress={progress} resume={resume} startLesson={startLesson} startDaily={() => start("daily", dailyPractice(refs, progress))} hasQuestions={!!refs.length} />}
      {page === "kubectl" && <CommandDesk />}
      {page === "search" && <Search refs={refs} startLesson={startLesson} />}
      {page === "review" && <section className="oa-reading"><p className="oa-eyebrow">个人练习册</p><h1 data-page-heading tabIndex={-1}>错题复习</h1>
        <p>只收录最近一次答错的题。再次答对后，就会移出错题本。复习不会移动你的课程书签。</p>
        {mistakes.length ? <><button type="button" className="oa-primary" onClick={() => start("review", mistakes)}>开始复习（{mistakes.length} 题）</button>
          <ol className="oa-review-list">{mistakes.map((r) => <li key={r.key}><p className="oa-meta">{r.course.title} / {r.lesson.title} · {kinds[r.question.kind]}</p><p>{r.question.stem}</p></li>)}</ol></>
          : <div className="oa-empty"><h2>暂无待复习的错题</h2><p>可以回目录选择小关，或先练三题。</p><button type="button" className="oa-secondary" onClick={back}>返回课程目录</button></div>}
      </section>}
      {page === "quiz" && run && here && <Quiz key={here.key} run={run} progress={progress} onAnswer={answer} onNext={() => { if (run.index + 1 === run.queue.length) setPage("summary"); else setRun({ ...run, index: run.index + 1 }); }} back={back} />}
      {page === "summary" && run && here && <section className="oa-reading oa-summary"><p className="oa-eyebrow">{run.mode === "lesson" ? `${here.course.title} / ${here.lesson.title}` : "个人练习册"}</p>
        <h1 data-page-heading tabIndex={-1}>{run.mode === "lesson" ? "小关结算" : run.mode === "daily" ? "练三题结算" : "错题复习结算"}</h1>
        <p>本次作答 {run.count} 题，答对 {run.correct} 题。{run.correct === run.count ? "本次题目全部答对。" : "答错的题已列入错题复习。"}</p>
        <div className="oa-actions"><button type="button" className="oa-primary" onClick={back}>返回课程目录</button>
          {run.mode === "lesson" && nextLesson && <button type="button" className="oa-secondary" onClick={() => startLesson(here.course, nextLesson)}>进入下一小关</button>}
          {run.mode === "lesson" && <button type="button" className="oa-secondary" onClick={() => startLesson(here.course, here.lesson)}>重练本关</button>}
          {mistakes.length > 0 && <button type="button" className="oa-secondary" onClick={() => setPage("review")}>查看错题本</button>}
        </div>{run.mode === "lesson" && <Sources lesson={here.lesson} />}
      </section>}
    </main>
    <footer className="oa-shell oa-footer">运维学堂 <span>进度仅保存在当前浏览器。</span></footer>
  </div>;
}

export default Academy;
