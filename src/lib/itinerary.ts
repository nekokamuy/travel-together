export const periods = [
  { label: '整日', time: '-1' },
  { label: '清晨', time: '05:00' }, { label: '上午', time: '08:00' },
  { label: '中午', time: '12:00' }, { label: '下午', time: '15:00' },
  { label: '晚上', time: '18:00' }, { label: '深夜', time: '23:00' },
] as const;
export type TimeFields = { start_time?: string | null; end_time?: string | null; time_period?: string | null };
export const timeMode = (item: TimeFields) => item.time_period ? 'period' : item.start_time || item.end_time ? 'exact' : 'unset';
export const timeLabel = (item: TimeFields) => item.time_period || item.start_time?.slice(0, 5) || (item.end_time ? `截至 ${item.end_time.slice(0, 5)}` : '未定');
export const dates = (start: string, end: string) => {
  const result: string[] = [];
  const d = new Date(start + 'T00:00:00Z');
  while (d.toISOString().slice(0, 10) <= end && result.length < 366) {
    result.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1);
  }
  return result;
};
export const sortTime = (item: TimeFields) => item.time_period
  ? periods.find(p => p.label === item.time_period)?.time || '99:99'
  : item.start_time || item.end_time || '99:99';
export const sorted = <T extends TimeFields & { id: string; position?: number }>(items: T[]): T[] => [...items].sort((a, b) => sortTime(a).slice(0,5).localeCompare(sortTime(b).slice(0,5)) || (a.position ?? 0)-(b.position ?? 0) || a.id.localeCompare(b.id));
