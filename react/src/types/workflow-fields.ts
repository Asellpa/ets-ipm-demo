/** Configured field definitions, optional register mappings and returned editability metadata. */
export type ObjectField = {
  permissions?: Record<string, string>;
  canEdit?: boolean;
  section?: string;
  id: string;
  label: string;
  type: 'text' | 'textarea' | 'date' | 'number' | 'select' | 'checkbox' | 'user' | 'users';
  required: boolean;
  dataGroup?: 'general' | 'commercial';
  options?: string[];
  projectField?: string;
  min?: number;
};
