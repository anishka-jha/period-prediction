// Dates are calendar days. UTC arithmetic avoids daylight-saving jumps.
const DAY = 86400000;
export const shift = (date, days) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);

export function estimate(logs, today) {
  const starts = logs.filter(log => log.start && log.date <= today).sort((a,b)=>a.date.localeCompare(b.date)).slice(-7);
  const intervals = starts.slice(1).flatMap((log,index) => starts[index].exclude ? [] : [(Date.parse(log.date) - Date.parse(starts[index].date)) / DAY]);
  const result = {intervals, excluded: Math.max(0,starts.length-1-intervals.length), status: 'insufficient'};
  if (intervals.length < 3) return result;
  if (intervals.some(days => days < 15 || days > 90)) return {...result, status: 'irregular'};
  const ordered = [...intervals].sort((a,b) => a-b);
  const middle = Math.floor(ordered.length / 2);
  const center = Math.round((ordered[middle] + ordered[Math.floor((ordered.length-1)/2)]) / 2);
  const buffer = Math.max(intervals.length < 5 ? 7 : 4, ...intervals.map(days => Math.abs(days-center)));
  const earliest = shift(starts.at(-1).date, Math.max(1,center-buffer));
  const latest = shift(starts.at(-1).date, center+buffer);
  return {...result, status: latest < today ? 'stale' : 'ready', earliest, latest, center, buffer};
}
