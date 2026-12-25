import { type Task } from '../types/api';

export const isLeaf = (task: Task) => Number(task.level ?? 3) >= 3;
