import { useState } from 'react';
import { Bell, Check, ChevronLeft, ChevronRight, Pencil, Pill, Plus, SkipForward, Trash2, Undo2 } from 'lucide-react';
import { api, useApi } from '../api.js';
import { DAYS, localDate, localTime, plural, relativeDay, fromLocalDate, shiftDate, showClock } from '../lib.js';
import { DOSES_CHANGED } from '../reminders.jsx';
import { MedicineForm, Week, dosesLeft, runningLow } from '../medicine-form.jsx';
import { Button, Dialog, Empty, IconButton, Loading, Notice, Page, useAct, useSay } from '../ui.jsx';

export default function Medicines() {
  const [date, setDate] = useState(localDate());
  const state = useApi(`/medications?date=${date}`);
  const [editing, setEditing] = useState(null); // A medicine, or {} for a new one.
  const act = useAct();
  const { ask } = useSay();
  const changed = () => { state.reload(); window.dispatchEvent(new Event(DOSES_CHANGED)); };
  const mark = (medicationId, time, status) => act(async () => { await api(`/medications/${medicationId}/doses`, { method: 'PUT', body: { date, time, status } }); changed(); });
  const remove = async (m) => { if (await ask({ title: `Stop tracking ${m.name}?`, body: "It will leave your list and we won't remind you again. Check with your doctor before you stop taking a medicine.", yes: 'Stop tracking', danger: true })) act(async () => { await api(`/medications/${m.id}`, { method: 'DELETE' }); changed(); }, `${m.name} removed.`); };
  const isToday = date === localDate();
  return (
    <Page title="Medicines" actions={<Button icon={Plus} onClick={() => setEditing({})}>Add a medicine</Button>}>
      <Loading of={state}>{({ medications, today, extra, week }) => {
        if (!medications.length) return <Empty icon={Pill} title="No medicines yet" action={<Button icon={Plus} onClick={() => setEditing({})}>Add your first medicine</Button>}>Add what you take, and we'll remind you when it's time.</Empty>;
        const byId = Object.fromEntries(medications.map((m) => [m.id, m]));
        const low = medications.filter(runningLow);
        return (
          <>
            <AskNotifications />
            {low.length > 0 && <Notice kind="warn" title="Time to refill"><p>{low.map((m) => `${m.name}: ${plural(dosesLeft(m), 'dose')} left`).join('. ')}.</p></Notice>}
            <div className="split">
              <section className="card" aria-labelledby="day">
                <div className="day-nav"><IconButton icon={ChevronLeft} label="Day before" onClick={() => setDate(shiftDate(date, -1))} /><h2 id="day" aria-live="polite">{relativeDay(fromLocalDate(date))}</h2><IconButton icon={ChevronRight} label="Day after" onClick={() => setDate(shiftDate(date, 1))} /></div>
                {today.length ? <DoseList {...{ doses: today, byId, mark, isToday }} /> : <p className="muted center">Nothing to take on this day.</p>}
              </section>
              <section className="card" aria-labelledby="week"><h2 id="week">Your week</h2><Week week={week} /></section>
            </div>
            <section aria-labelledby="all"><h2 id="all">All your medicines</h2>
              <ul className="cards">{medications.map((m) => (
                <li key={m.id} className="card stack-s">
                  <h3>{m.name} <span className="muted">{m.dose}</span></h3>
                  <p>{m.asNeeded ? 'Only when needed' : `${m.days.length ? m.days.map((d) => DAYS[d]).join(', ') : 'Every day'} at ${m.times.map(showClock).join(', ')}`}{m.instructions && `. ${m.instructions}`}</p>
                  <p className="facts muted">{m.prescribedBy && <span>Prescribed by {m.prescribedBy.name}</span>}{m.unitsLeft != null && <span>{m.unitsLeft} left</span>}</p>
                  {m.asNeeded && extra.filter((e) => e.medicationId === m.id).map((e) => <p key={e.time} className="facts"><Check aria-hidden="true" size="1.1em" /> Taken at {showClock(e.time)} <Button kind="quiet" icon={Undo2} onClick={() => mark(m.id, e.time, null)}>Undo</Button></p>)}
                  <div className="row">
                    {m.asNeeded && isToday && <Button icon={Check} onClick={() => mark(m.id, localTime(), 'taken')}>I took one now</Button>}
                    <Button kind="outline" icon={Pencil} onClick={() => setEditing(m)} aria-label={`Edit ${m.name}`}>Edit</Button>
                    <Button kind="quiet" icon={Trash2} onClick={() => remove(m)} aria-label={`Stop tracking ${m.name}`}>Stop tracking</Button>
                  </div>
                </li>))}</ul>
            </section>
          </>);
      }}</Loading>
      <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.id ? `Edit ${editing.name}` : 'Add a medicine'}>
        {editing && <MedicineForm medicine={editing.id ? editing : undefined} path={editing.id ? `/medications/${editing.id}` : '/medications'} onDone={() => { setEditing(null); changed(); }} />}
      </Dialog>
    </Page>
  );
}

export function DoseList({ doses, byId, mark, isToday }) {
  const now = localTime();
  return (
    <ul className="doses">{doses.map(({ medicationId, time, status }) => {
      const m = byId[medicationId];
      const what = `${m.name} at ${showClock(time)}`;
      return (
        <li key={medicationId + time} className={`dose ${status ? `is-${status}` : isToday && time <= now ? 'is-due' : ''}`}>
          <time>{showClock(time)}</time>
          <div className="grow"><p className="strong">{m.name}</p><p className="muted">{[m.dose, m.instructions].filter(Boolean).join('. ')}</p></div>
          <div className="dose-do">{status ? (
            <><span className="dose-state">{status === 'taken' ? <Check aria-hidden="true" /> : <SkipForward aria-hidden="true" />}{status === 'taken' ? 'Taken' : 'Skipped'}</span><IconButton icon={Undo2} label={`Undo ${what}`} onClick={() => mark(medicationId, time, null)} /></>
          ) : (
            <><Button icon={Check} onClick={() => mark(medicationId, time, 'taken')} aria-label={`Take ${what}`}>Take</Button><Button kind="quiet" onClick={() => mark(medicationId, time, 'skipped')} aria-label={`Skip ${what}`}>Skip</Button></>
          )}</div>
        </li>);
    })}</ul>
  );
}

function AskNotifications() {
  const [state, setState] = useState(window.Notification?.permission ?? 'unsupported');
  if (state !== 'default') return null;
  return <Notice title="Want reminders on this device?" action={<Button kind="outline" icon={Bell} onClick={async () => setState(await Notification.requestPermission())}>Turn on</Button>}><p>They work while MediBridge is open in your browser.</p></Notice>;
}
