/** Permission-filtered feedback metadata returned by the feedback API. */
export type Feedback = {
  id: string;
  type: string;
  description: string;
  expected: string;
  page: string;
  createdAt: string;
  createdBy: string;
  serverVersion: string;
  status: string;
  adminNote: string;
  hasScreenshot: boolean;
  updatedAt?: string;
  updatedBy?: string;
};
