import linux from './courses/linux.js';
import network from './courses/network.js';
import docker from './courses/docker.js';
import kubernetes from './courses/kubernetes.js';
import components from './courses/components.js';
import troubleshooting from './courses/troubleshooting.js';
import { componentAddons } from './component-addons.js';
import type { Course } from './types.js';

export const courses: Course[] = [linux, network, docker, kubernetes, { ...components, lessons: [...components.lessons, ...componentAddons] }, troubleshooting];
