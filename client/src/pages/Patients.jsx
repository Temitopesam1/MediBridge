import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MessageSquareText, Pill, Plus, Users } from 'lucide-react';
import { api, useApi } from '../api.js';
import { localDate, showClock, showDate } from '../lib.js';
import { useSession } from '../session.jsx';
import { MedicineForm, Week } from '../medicine-form.jsx';
import { Notes } from '../records.jsx';
import { Avatar, Button, Chips, Dialog, Empty, Loading, Page, useAct, useSay } from '../ui.jsx';

export function Patients() {
  const state = useApi('/patients');
  return (
    <Page title="Patients" lead="People whose visits you have accepted.">
      <Loading of={state}>{({ patients }) => (patients.length ? <ul className="cards">{patients.map((p) => <li key={p.id} className="card person"><Avatar name={p.name} /><div className="grow"><h2><Link to={`/patients/${p.id}`}>{p.name}</Link></h2><Chips label="Prefers" items={p.communication} /></div></li>)}</ul>
        : <Empty icon={Users} title="No patients yet">When you confirm a visit, the patient appears here.</Empty>)}</Loading>
    </Page>
  );
}

export function Patient() {
  const { id } = useParams();
  const { user } = useSession();
  const record = useApi(`/patients/${id}`);
  const meds = useApi(`/patients/${id}/medications?date=${localDate()}`);
  const [adding, setAdding] = useState(false);
  const act = useAct();
  const { ask } = useSay();
  const stop = async (m) => { if (await ask({ title: `Stop ${m.name}?`, body: 'It leaves the patient\'s list and they will be told.', yes: 'Stop medicine', danger: true })) act(async () => { await api(`/patients/${id}/medications/${m.id}`, { method: 'DELETE' }); meds.reload(); }, `${m.name} stopped.`); };
  return (
    <Loading of={record}>{({ patient: p, notes, conversationId }) => (
      <Page title={p.name} actions={conversationId && <Button to={`/messages/${conversationId}`} icon={MessageSquareText}>Message</Button>}>
        <section className="card stack-s" aria-labelledby="facts"><h2 id="facts">At a glance</h2>
          <dl className="details">
            <div><dt>Date of birth</dt><dd>{showDate(`${p.dateOfBirth}T12:00:00`)}</dd></div>
            <div><dt>Allergies</dt><dd>{p.allergies.join(', ') || 'None recorded'}</dd></div>
            <div><dt>Conditions</dt><dd>{p.conditions.join(', ') || 'None recorded'}</dd></div>
            <div><dt>Emergency contact</dt><dd>{[p.emergencyContact?.name, p.emergencyContact?.relationship, p.emergencyContact?.phone].filter(Boolean).join(', ') || 'None recorded'}</dd></div>
          </dl>
          {p.communication.length > 0 && <><h3 className="h-small">Prefers</h3><Chips items={p.communication} /></>}
        </section>
        <section aria-labelledby="meds"><div className="section-head"><h2 id="meds">Medicines</h2><Button icon={Plus} onClick={() => setAdding(true)}>Prescribe</Button></div>
          <Loading of={meds}>{({ medications, week }) => (medications.length ? (
            <div className="split"><ul className="cards">{medications.map((m) => <li key={m.id} className="card stack-s"><h3>{m.name} <span className="muted">{m.dose}</span></h3><p>{m.asNeeded ? 'Only when needed' : m.times.map(showClock).join(', ')}{m.instructions && `. ${m.instructions}`}</p><p className="muted">{m.prescribedBy ? `Prescribed by ${m.prescribedBy.name}` : 'Added by the patient'}</p>{m.prescribedBy?.id === user.id && <Button kind="quiet" onClick={() => stop(m)} aria-label={`Stop this medicine: ${m.name}`}>Stop this medicine</Button>}</li>)}</ul>
              <div className="card"><h3>Taken this week</h3><Week week={week} /></div></div>
          ) : <Empty icon={Pill} title="No medicines recorded" />)}</Loading>
        </section>
        <section aria-labelledby="notes"><h2 id="notes">Visit notes</h2><Notes notes={notes} /></section>
        <Dialog open={adding} onClose={() => setAdding(false)} title={`Prescribe for ${p.name}`}>
          {adding && <>{p.allergies.length > 0 && <p className="alert-line"><strong>Allergies:</strong> {p.allergies.join(', ')}</p>}<MedicineForm forPatient path={`/patients/${id}/medications`} onDone={() => { setAdding(false); meds.reload(); }} /></>}
        </Dialog>
      </Page>
    )}</Loading>
  );
}
