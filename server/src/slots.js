// Turns a doctor's weekly hours, kept in the doctor's own time zone, into bookable UTC instants.
export const SLOT_MINUTES = 30;
const MINUTE = 60_000;

export function isTimezone(tz) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function offsetAt(instant, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(instant).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - Math.floor(instant / 1000) * 1000;
}

function zonedToUtc(year, month, day, minutes, timeZone) {
  const wall = Date.UTC(year, month, day, 0, minutes);
  const guess = wall - offsetAt(wall, timeZone);
  // Second pass settles times next to a daylight-saving change.
  return wall - offsetAt(guess, timeZone);
}

const toMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

export function slotsFor(doctor, days = 14, now = Date.now()) {
  const { availability = [], timezone = 'UTC' } = doctor;
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(now).split('-').map(Number);
  const slots = new Set();
  for (let i = 0; i <= days; i += 1) {
    const day = new Date(Date.UTC(y, m - 1, d + i));
    for (const hours of availability.filter((a) => a.day === day.getUTCDay())) {
      for (let t = toMinutes(hours.from); t + SLOT_MINUTES <= toMinutes(hours.to); t += SLOT_MINUTES) {
        const at = zonedToUtc(y, m - 1, d + i, t, timezone);
        if (at > now + 30 * MINUTE) slots.add(at);
      }
    }
  }
  return [...slots].sort((a, b) => a - b).map((t) => new Date(t).toISOString());
}
