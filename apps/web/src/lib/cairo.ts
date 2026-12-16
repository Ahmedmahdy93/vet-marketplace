/**
 * Cairo calendar days, as the API and its people count them: the day of an instant, the instant a
 * day starts and the day after. Egypt keeps summer time (UTC+3) some years, so offsets are asked
 * of the time zone database, never assumed. Nothing here touches Next.js.
 */

const CAIRO = 'Africa/Cairo';

/** The Cairo calendar day of an instant, yyyy-mm-dd. */
export function cairoDay(at: Date): string {
  // en-CA writes dates as yyyy-mm-dd.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CAIRO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** Minutes Cairo is ahead of UTC at an instant: 120 in winter, 180 in summer time. */
function cairoOffsetMinutes(at: Date): number {
  const name =
    new Intl.DateTimeFormat('en-US', { timeZone: CAIRO, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';
  const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(name);
  if (match === null) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

/** The instant a Cairo calendar day starts, as the API takes times (ISO 8601, UTC). */
export function cairoMidnight(day: string): string {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  const utcMidnight = Date.UTC(year, month - 1, date);
  const guess = utcMidnight - cairoOffsetMinutes(new Date(utcMidnight)) * 60_000;
  // Near a change of clocks the offset at the guess decides.
  const instant = utcMidnight - cairoOffsetMinutes(new Date(guess)) * 60_000;
  return new Date(instant).toISOString();
}

/** The day after a Cairo calendar day, yyyy-mm-dd. */
export function nextDay(day: string): string {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10);
}
