export const SUPPORTS = ['Live captions', 'Sign language', 'Text only', 'Large print', 'Audio description', 'Slower pace', 'Written summaries'];
export const SPECIALTIES = ['Family medicine', 'Children', 'Heart', 'Diabetes', 'Mental health', 'Eyes', 'Ears, nose and throat', "Women's health", 'Skin', 'Bones and joints', 'Teeth', 'Older adults', 'Cancer care', 'Surgery'];
export const FACILITIES = ['Step-free access', 'Sign language interpreter', 'Hearing loop', 'Braille signs', 'Large-print documents', 'Quiet waiting room', 'Wheelchair to borrow'];
export const CATEGORIES = ['Heart', 'Diabetes', 'Mind', 'Children', 'Older adults', 'Pregnancy', 'Medicines', 'Hearing and sight', 'Everyday health'];
export const MODES = { video: 'Video', chat: 'Chat', 'in-person': 'In person' };
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const CURRENCIES = ['NGN', 'GHS', 'KES', 'ZAR', 'USD', 'GBP', 'EUR', 'CAD', 'INR'];

const pad = (n) => String(n).padStart(2, '0');
// The person's own calendar day, not the UTC one.
export const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const localTime = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const fromLocalDate = (s) => new Date(`${s}T12:00:00`);
export const shiftDate = (s, days) => { const d = fromLocalDate(s); d.setDate(d.getDate() + days); return localDate(d); };

const format = (options) => { const f = new Intl.DateTimeFormat(undefined, options); return (d) => f.format(new Date(d)); };
export const showTime = format({ hour: 'numeric', minute: '2-digit' });
export const showDay = format({ weekday: 'long', day: 'numeric', month: 'long' });
export const showShortDay = format({ weekday: 'short', day: 'numeric', month: 'short' });
export const showDate = format({ day: 'numeric', month: 'long', year: 'numeric' });
export const showClock = (hhmm) => showTime(`2000-01-01T${hhmm}:00`);

export function relativeDay(d) {
  const days = Math.round((fromLocalDate(localDate(new Date(d))) - fromLocalDate(localDate())) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return showDay(d);
}

export const showFee = (fee, currency) => (fee ? new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(fee) : 'Free');
export const firstName = (name) => name.split(' ')[0];
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const greeting = (h = new Date().getHours()) => (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');
