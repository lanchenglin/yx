import type { Course, Lesson, Question } from './types.js';

export interface QuestionRef { key: string; course: Course; lesson: Lesson; question: Question }
export interface Progress {
  version: 1;
  answered: Record<string, {attempts: number; correct: number; lastCorrect: boolean}>;
  resume: string | null;
}
export const STORAGE_KEY = 'yx.ops-academy.progress.v1';
const keyPattern = /^[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+$/;
const empty = (): Progress => ({version: 1, answered: {}, resume: null});
export function allQuestions(courses: Course[]): QuestionRef[] {
  return courses.flatMap(course => course.lessons.flatMap(lesson => lesson.questions.map(question => ({
    key: `${course.id}/${lesson.id}/${question.id}`, course, lesson, question,
  }))));
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function valid(value: unknown): value is Progress {
  return record(value) && value.version === 1 && (value.resume === null || (typeof value.resume === 'string' && keyPattern.test(value.resume)))
    && record(value.answered) && Object.entries(value.answered).every(([k, a]) => keyPattern.test(k) && record(a)
      && typeof a.attempts === 'number' && Number.isSafeInteger(a.attempts) && a.attempts > 0
      && typeof a.correct === 'number' && Number.isSafeInteger(a.correct) && a.correct >= 0 && a.correct <= a.attempts
      && typeof a.lastCorrect === 'boolean' && (a.lastCorrect ? a.correct > 0 : a.correct < a.attempts));
}
function decode(raw: string): Progress {
  const x: unknown = JSON.parse(raw);
  if (!valid(x)) throw Error('Unrecognized academy progress');
  return x;
}
export function loadProgress(): Progress {
  try { const raw = localStorage.getItem(STORAGE_KEY); return raw === null ? empty() : decode(raw); }
  catch { return empty(); }
}
export function saveProgress(p: Progress): boolean {
  try {
    if (!valid(p)) return false;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) decode(raw); // Never overwrite an unreadable or newer format.
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
    return true;
  } catch { return false; }
}
export function recordAnswer(p: Progress, key: string, isCorrect: boolean): Progress {
  if (!keyPattern.test(key)) throw Error('Invalid question key');
  const old = p.answered[key];
  return {...p, answered: {...p.answered, [key]: {attempts: (old?.attempts ?? 0) + 1,
    correct: (old?.correct ?? 0) + Number(isCorrect), lastCorrect: isCorrect}}};
}
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function orderedChoices(ref: QuestionRef, p: Progress): number[] {
  const indices = ref.question.choices.map((_, i) => i);
  let h = hash(ref.key + ':choices');
  for (let i = indices.length - 1; i > 0; --i) {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    const j = h % (i + 1); [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const rotate = (p.answered[ref.key]?.attempts ?? 0) % indices.length;
  return indices.slice(rotate).concat(indices.slice(0, rotate));
}
export function dailyPractice(refs: QuestionRef[], p: Progress, date = new Date()): QuestionRef[] {
  const day = `${date.getFullYear()}-${date.getMonth()+1}-${date.getDate()}`;
  const priority=(r: QuestionRef) => !p.answered[r.key] ? 1 : p.answered[r.key].lastCorrect ? 2 : 0;
  return [...refs].sort((a,b) => priority(a)-priority(b) || hash(day+a.key)-hash(day+b.key) || a.key.localeCompare(b.key)).slice(0,3);
}
