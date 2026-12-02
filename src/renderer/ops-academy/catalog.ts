import linux from './courses/linux.js';
import network from './courses/network.js';
import docker from './courses/docker.js';
import kubernetes from './courses/kubernetes.js';
import components from './courses/components.js';
import troubleshooting from './courses/troubleshooting.js';
import { rolloutLessons } from './courses/rollout.js';
import { kubectlDailyLessons } from './courses/kubectl-daily.js';
import { terminationTriage, terminationTraffic } from './courses/termination-triage.js';
import { podShutdown } from './courses/pod-shutdown.js';
import { terminationBlockers } from './courses/termination-blockers.js';
import { proxyModes } from './courses/proxy-modes.js';
import { serviceNodeSkew } from './courses/service-node-skew.js';
import { componentAddons } from './component-addons.js';
import mysql from './courses/mysql.js';
import nginx from './courses/nginx.js';
import redis from './courses/redis.js';
import kafka from './courses/kafka.js';
import zookeeper from './courses/zookeeper.js';
import { dockerExtraLessons, kubernetesExtraLessons } from './courses/container-extras.js';
import { incidentCases } from './courses/incident-cases.js';
import { pathDrills, pathNotes, pathSources, gtidDrills, gtidNotes, gtidSources } from './courses/mysql-replication-inspection.js';
import { lagDrills, backupDrills, semisync } from './courses/mysql-replication-depth.js';
import { replicationShift } from './courses/mysql-replication-shift.js';
import { foundationDepth } from './courses/depth-foundations.js';
import { containerDepth, containerSources } from './courses/depth-containers.js';
import { middlewareDepth } from './courses/depth-middleware.js';
import type { Course, Lesson, Question } from './types.js';

const practice: Course = {
  ...kubernetes,
  lessons: [...kubernetes.lessons.flatMap<Lesson>(lesson => lesson.id === 'rollout' ? [lesson, ...rolloutLessons, terminationTriage, podShutdown, terminationBlockers, terminationTraffic] : [lesson]), ...kubectlDailyLessons, ...kubernetesExtraLessons],
};
const core: Course[] = [
  linux, network, {...docker, lessons:[...docker.lessons,...dockerExtraLessons]}, practice,
  {...components, lessons:[...components.lessons.flatMap<Lesson>(l => l.id === 'service-proxy' ? [l, ...proxyModes, serviceNodeSkew] : [l]), ...componentAddons]},
  { ...mysql, lessons:mysql.lessons.flatMap<Lesson>(lesson => lesson.id === 'replication-path'
    ? [lesson, semisync] : lesson.id === 'backup' ? [lesson, replicationShift] : [lesson]) },
  nginx, redis, kafka, zookeeper,
  {...troubleshooting, lessons:[...troubleshooting.lessons,...incidentCases]},
];

// Old question keys and question order are persistent bookmarks. Append, never renumber.
const moreQuestions: Record<string, Question[]> = {
  ...foundationDepth, ...containerDepth, ...middlewareDepth,
  'mysql/replication-path': pathDrills, 'mysql/gtid': gtidDrills,
  'mysql/lag': lagDrills, 'mysql/backup': backupDrills,
};
const moreNotes: Record<string, string[]> = {
  'mysql/replication-path':pathNotes, 'mysql/gtid':gtidNotes,
  'mysql/lag':['读趋势先对齐实例、通道、源文件及采样窗口；即使是同一文件，位置差也是字节数，不是积压事务数或剩余时间。'],
  'mysql/backup':['RPO 是能容许缺失的数据窗口，RTO 是恢复服务可容许的时间。用同一次恢复演练分别给出证据。'],
};
const moreSources: Record<string, Lesson['sources']> = {
  ...containerSources,
  'mysql/replication-path':pathSources, 'mysql/gtid':gtidSources,
  'mysql/backup':[{label:'MySQL 8.4：使用二进制日志进行时间点恢复',url:'https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/point-in-time-recovery.html'}],
};
export const courses: Course[] = core.map(course=>({...course,lessons:course.lessons.map(lesson=>{
  const key=`${course.id}/${lesson.id}`;
  return {...lesson,questions:[...lesson.questions,...(moreQuestions[key]??[])],
    notes:[...(lesson.notes??[]),...(moreNotes[key]??[])],
    sources:[...new Map([...lesson.sources,...(moreSources[key]??[])].map(s=>[s.url,s])).values()]};
})}));
