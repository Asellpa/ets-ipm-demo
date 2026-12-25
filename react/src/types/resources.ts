/** Backend capacity-board response shapes; booked/planned hours are distinct from actual logged work. */
export type Cell = {
  nonWorking?: boolean;
  date: string;
  booked: number;
  capacity: number;
  free: number;
  leave: string;
  allocations: { taskId: string; hours: number }[];
};

export type Row = { user: string; position?: string; capacity: number; cells: Cell[] };

export type Capacity = { start: string; days: number; rows: Row[] };
