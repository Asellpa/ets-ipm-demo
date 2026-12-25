export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const shift = (key: string, days: number) => {
  const d = new Date(key + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return dayKey(d);
};

export const monday = () => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayKey(d);
};

export const n = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 1 });

export const displayDate = (key: string) =>
  new Date(key + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export const weekend = (key: string) => [0, 6].includes(new Date(key + 'T12:00:00').getDay());
