/** Application capability-profile shapes, separate from object and field policies. */
export type Profile = {
  id: string;
  name: string;
  description: string;
  permissions: Record<string, boolean>;
};

export type Response = { profiles: Profile[]; permissions: string[] };
