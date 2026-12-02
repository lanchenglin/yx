import linux from './courses/linux.js';
import network from './courses/network.js';
import docker from './courses/docker.js';
import kubernetes from './courses/kubernetes.js';
import components from './courses/components.js';
import troubleshooting from './courses/troubleshooting.js';
import { rolloutLessons } from './courses/rollout.js';
import { kubectlDailyLessons } from './courses/kubectl-daily.js';
import { componentAddons } from './component-addons.js';
import type { Course, Lesson } from './types.js';

const practice: Course = {
  ...kubernetes,
  lessons: [...kubernetes.lessons.flatMap<Lesson>(lesson => lesson.id === 'rollout' ? [lesson, ...rolloutLessons] : [lesson]), ...kubectlDailyLessons],
};
export const courses: Course[] = [linux, network, docker, practice, { ...components, lessons: [...components.lessons, ...componentAddons] }, troubleshooting];
