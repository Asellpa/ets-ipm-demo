/** Versioned workflow-settings response consumed by the catalogue editor. */
import { type Config, type WorkflowProfile } from './workflow';

export type Settings = {
  config: Config;
  version?: string;
  profiles?: WorkflowProfile[];
  types?: Config['projectTypes'];
};
