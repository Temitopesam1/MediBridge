import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, Check } from 'lucide-react';
import { api } from './api.js';
import { useSession } from './session.jsx';
import { chime } from './speech.js';
import { localDate, localTime, showClock } from './lib.js';
import { Button, useAct } from './ui.jsx';

export const DOSES_CHANGED = 'medibridge:doses';

// Reminds a patient, on screen and with sound, while MediBridge is open.
export function Reminders() {
  const { user } = useSession();
  const [due, setDue] = useState([]);
  const told = useRef(new Set());
  const later = useRef(new Map());
  const act = useAct();
  const isPatient = user?.role === 'patient';

  const check = useCallback(async () => {
    const date = localDate();
    const now = localTime();
    let data;
    try { data = await api(`/medications?date=${date}`); } catch { return; }
    const names = Object.fromEntries(data.medications.map((m) => [m.id, m]));
    const list = data.today.filter((d) => !d.status && d.time <= now).map((d) => ({ ...d, date, key: `${d.medicationId}|${date}|${d.time}`, medicine: names[d.medicationId] }))
      .filter((d) => (later.current.get(d.key) ?? 0) < Date.now());
    setDue(list);
    const fresh = list.filter((d) => !told.current.has(d.key));
    if (!fresh.length) return;
    fresh.forEach((d) => told.current.add(d.key));
    chime([523, 659, 784]);
    if (document.hidden && window.Notification?.permission === 'granted') new Notification('Time for your medicine', { body: 'Open MediBridge to see what is due.', tag: 'medicine' });
  }, []);

  useEffect(() => {
    if (!isPatient) { setDue([]); return undefined; }
    check();
    const t = setInterval(check, 30_000);
    window.addEventListener(DOSES_CHANGED, check);
    return () => { clearInterval(t); window.removeEventListener(DOSES_CHANGED, check); };
  }, [isPatient, check]);

  if (!due.length) return null;
  const [first] = due;
  const snooze = () => { due.forEach((d) => { later.current.set(d.key, Date.now() + 10 * 60_000); told.current.delete(d.key); }); setDue([]); };
  const taken = () => act(async () => {
    await api(`/medications/${first.medicationId}/doses`, { method: 'PUT', body: { date: first.date, time: first.time, status: 'taken' } });
    window.dispatchEvent(new Event(DOSES_CHANGED));
  }, `${first.medicine.name} marked as taken.`);
  return (
    <aside className="reminder" role="alert" aria-label="Medicine reminder">
      <BellRing aria-hidden="true" />
      <div className="grow">
        <p className="strong">{first.medicine.name}, {first.medicine.dose}</p>
        <p>Due at {showClock(first.time)}. {due.length > 1 && <Link to="/medicines">See {due.length - 1} more</Link>}</p>
      </div>
      <div className="row"><Button kind="quiet" onClick={snooze}>In 10 minutes</Button><Button icon={Check} onClick={taken}>Taken</Button></div>
    </aside>
  );
}
