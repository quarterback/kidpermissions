// Dates and times for people to read, in AP style.
const MONTHS = ["Jan.", "Feb.", "March", "April", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."];

/** A date such as Sept. 8, 2026, from an ISO 8601 string. */
export function apDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** A date and time in UTC, such as Dec. 15, 2026, 9:03 a.m. UTC. A date alone gets no time. */
export function apDateTime(iso: string): string {
  if (iso.length <= 10) return apDate(iso);
  const t = new Date(iso);
  const h = t.getUTCHours();
  const min = t.getUTCMinutes();
  const hour = h % 12 === 0 ? 12 : h % 12;
  const time = min === 0 ? `${hour}` : `${hour}:${String(min).padStart(2, "0")}`;
  const clock = h === 12 && min === 0 ? "noon" : h === 0 && min === 0 ? "midnight" : `${time} ${h < 12 ? "a.m." : "p.m."}`;
  return `${apDate(t.toISOString())}, ${clock} UTC`;
}
