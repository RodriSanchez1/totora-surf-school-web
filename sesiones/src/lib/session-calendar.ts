/** Represent an ISO civil date at UTC midnight for date arithmetic and formatting. */
export function utcDay(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

export function monthCells(month: string): (string | null)[] {
  const day = utcDay(`${month}-01`);
  const monthIndex = day.getUTCMonth();
  const leadingBlanks = (day.getUTCDay() + 6) % 7;
  const cells: (string | null)[] = Array(leadingBlanks).fill(null);

  while (day.getUTCMonth() === monthIndex) {
    cells.push(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function calendarRange(dates: string[], today: string): { homeMonth: string; months: string[] } {
  const sorted = [...dates].sort();
  const buildMonth = today.slice(0, 7);
  const firstMonth = sorted[0]?.slice(0, 7) ?? buildMonth;
  const homeMonth = sorted.at(-1)?.slice(0, 7) ?? buildMonth;
  const last = utcDay(`${buildMonth}-01`);
  const cursor = utcDay(`${firstMonth}-01`);
  const months: string[] = [];

  while (cursor <= last) {
    months.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return { homeMonth, months };
}
