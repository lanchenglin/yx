export interface Question {
  id: string;
  kind: 'command' | 'output' | 'case';
  stem: string;
  evidence?: string; // Synthetic terminal output or a short observation; never evaluated.
  choices: [string, string][]; // Option text and the reason this option does/does not fit.
  answer: number; // Index into the canonical choice list, not the shuffled display position.
}
export interface Lesson {
  id: string;
  title: string;
  goal: string;
  notes?: string[];
  sources: {label: string; url: string}[];
  questions: Question[];
}
export interface Course { id: string; title: string; intro: string; lessons: Lesson[] }
