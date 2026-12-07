/** Dates in ISO format 'YYYY-MM-DD'. */
export type IsoDate = string;

/** '2026-10-26' → '26/10' */
export function dayMonth(date: IsoDate): string {
  const [, m, d] = date.split('-');
  return `${d}/${m}`;
}

/** Today's date in a time zone, as 'YYYY-MM-DD'. */
export function todayIn(timeZone: string, now: Date = new Date()): IsoDate {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
