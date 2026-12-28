// Two flat portraits for the front page, drawn to sit inside the arch.
export const DoctorPortrait = () => (
  <svg viewBox="0 0 300 300" className="portrait" aria-hidden="true">
    <path d="M150 22c-52 0-82 34-82 84 0 40 6 82 14 108h136c8-26 14-68 14-108 0-50-30-84-82-84Z" fill="#1d1512" />
    <path d="M122 170h56v52c0 16-56 16-56 0Z" fill="#7a4a2e" />
    <path d="M24 300c2-52 34-76 98-88 10 22 46 22 56 0 64 12 96 36 98 88Z" fill="#fff" />
    <path d="M122 212c10 22 46 22 56 0l12 3-40 62-40-62Z" fill="#2f9e8f" />
    <path d="m110 215-22 6 22 40-12 8 44 31h16l44-31-12-8 22-40-22-6-40 72Z" fill="#e4eeed" />
    <ellipse cx="150" cy="120" rx="52" ry="64" fill="#96603d" />
    <path d="M96 112c4-46 34-60 60-56 26 2 46 20 48 56-22-6-42-18-54-34-12 18-32 30-54 34Z" fill="#1d1512" />
    <path d="M118 112q10-7 20 0M162 112q10-7 20 0" stroke="#1d1512" strokeWidth="4" strokeLinecap="round" fill="none" />
    <circle cx="128" cy="124" r="5" fill="#1d1512" /><circle cx="172" cy="124" r="5" fill="#1d1512" />
    <path d="M150 126v16q-1 5-7 5" stroke="#6e4128" strokeWidth="4" strokeLinecap="round" fill="none" />
    <path d="M130 156q20 18 40 0Z" fill="#fff" stroke="#6b2a22" strokeWidth="4" strokeLinejoin="round" />
    <circle cx="97" cy="140" r="5" fill="#ffc24b" /><circle cx="203" cy="140" r="5" fill="#ffc24b" />
    <path d="M100 218c-8 34 2 52 24 54M200 218c8 26 6 40-2 52" stroke="#0b4a4d" strokeWidth="7" strokeLinecap="round" fill="none" />
    <circle cx="196" cy="278" r="11" fill="#ffc24b" stroke="#0b4a4d" strokeWidth="6" />
  </svg>
);

export const PatientPortrait = () => (
  <svg viewBox="0 0 120 140" className="portrait" aria-hidden="true">
    <rect width="120" height="140" fill="#ffe6b0" />
    <circle cx="60" cy="54" r="37" fill="#e9e4de" /><circle cx="60" cy="18" r="15" fill="#e9e4de" />
    <path d="M48 84h24v26H48Z" fill="#5f3822" />
    <path d="M8 140c2-28 18-36 40-40 6 10 18 10 24 0 22 4 38 12 40 40Z" fill="#7a5cc0" />
    <ellipse cx="60" cy="64" rx="25" ry="30" fill="#784a2e" />
    <path d="M35 60c2-20 12-26 25-26s23 6 25 26c-14-3-20-9-25-15-5 6-11 12-25 15Z" fill="#e9e4de" />
    <g fill="none" stroke="#0b2b2e" strokeWidth="2.500"><circle cx="49" cy="66" r="8" /><circle cx="71" cy="66" r="8" /><path d="M57 65q3-2 6 0" /></g>
    <circle cx="49" cy="66" r="2.500" fill="#1d1512" /><circle cx="71" cy="66" r="2.500" fill="#1d1512" />
    <path d="M51 80q9 8 18 0" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" />
  </svg>
);
