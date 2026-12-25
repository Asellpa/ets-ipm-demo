export const owners = { me: 'Me', team: 'Team', stephan: 'Stephan' };
export const statuses = { todo: 'To do', doing: 'In progress', blocked: 'On hold', done: 'Done' };
export const priorities = ['P0', 'P1', 'P2'] as const;

export type RoadmapItem = {
  id: string;
  title: string;
  notes: string;
  owner: keyof typeof owners;
  status: keyof typeof statuses;
  priority: (typeof priorities)[number];
  due: string;
};
