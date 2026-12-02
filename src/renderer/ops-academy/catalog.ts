import linux from './courses/linux.js';
import network from './courses/network.js';
import docker from './courses/docker.js';
import kubernetes from './courses/kubernetes.js';
import components from './courses/components.js';
import troubleshooting from './courses/troubleshooting.js';
import { rolloutLessons } from './courses/rollout.js';
import { kubectlDailyLessons } from './courses/kubectl-daily.js';
import { componentAddons } from './component-addons.js';
import mysql from './courses/mysql.js';
import nginx from './courses/nginx.js';
import redis from './courses/redis.js';
import kafka from './courses/kafka.js';
import zookeeper from './courses/zookeeper.js';
import { dockerExtraLessons, kubernetesExtraLessons } from './courses/container-extras.js';
import { incidentCases } from './courses/incident-cases.js';
import type { Course, Lesson } from './types.js';

const practice: Course = {
  ...kubernetes,
  lessons: [...kubernetes.lessons.flatMap<Lesson>(lesson => lesson.id === 'rollout' ? [lesson, ...rolloutLessons] : [lesson]), ...kubectlDailyLessons, ...kubernetesExtraLessons],
};
export const courses: Course[] = [
  linux, network, {...docker, lessons:[...docker.lessons,...dockerExtraLessons]}, practice,
  {...components, lessons:[...components.lessons,...componentAddons]},
  mysql, nginx, redis, kafka, zookeeper,
  {...troubleshooting, lessons:[...troubleshooting.lessons,...incidentCases]},
];
