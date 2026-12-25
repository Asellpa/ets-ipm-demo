/** Recurring department/task definitions and eligible role references stored in workflow templates. */
export type DefaultTask = { title: string; hours: number; roleId: string };

export type DepartmentTemplate = { name: string; tasks: DefaultTask[] };
