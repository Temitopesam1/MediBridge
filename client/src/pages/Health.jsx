import { Trash2 } from 'lucide-react';
import { api, useApi } from '../api.js';
import { useSession } from '../session.jsx';
import { Notes } from '../records.jsx';
import { Button, Field, FormError, IconButton, ListInput, Loading, Page, useAct, useForm, useSay } from '../ui.jsx';

export default function Health() {
  const notes = useApi('/visit-notes');
  return (
    <Page title="My health" lead="Only you, and doctors who have accepted a visit with you, can see your details and visit notes.">
      <div className="split"><Details /><Goals /></div>
      <section aria-labelledby="notes"><h2 id="notes">Visit notes</h2><Loading of={notes}>{(d) => <Notes notes={d.notes} />}</Loading></section>
    </Page>
  );
}

function Details() {
  const { user, setUser } = useSession();
  const { toast } = useSay();
  const p = user.patient;
  const f = useForm({ conditions: p.conditions, allergies: p.allergies, contactName: p.emergencyContact?.name ?? '', contactRelationship: p.emergencyContact?.relationship ?? '', contactPhone: p.emergencyContact?.phone ?? '' }, async (v) => {
    const { user: next } = await api('/me', { method: 'PATCH', body: { patient: { conditions: v.conditions, allergies: v.allergies, emergencyContact: { name: v.contactName, relationship: v.contactRelationship, phone: v.contactPhone } } } });
    setUser(next); toast('Saved.', 'good');
  });
  return (
    <form {...f.form} className="card stack" aria-labelledby="about">
      <h2 id="about">About me</h2>
      <ListInput label="Health conditions" value={f.values.conditions} onChange={(v) => f.set('conditions', v)} />
      <ListInput label="Allergies" value={f.values.allergies} onChange={(v) => f.set('allergies', v)} />
      <h3>Who to call in an emergency</h3>
      <Field label="Name" optional {...f.field('contactName')} />
      <div className="pair"><Field label="Relationship" optional placeholder="Daughter" {...f.field('contactRelationship')} /><Field label="Their phone" type="tel" optional {...f.field('contactPhone')} /></div>
      <FormError>{f.message}</FormError>
      <Button type="submit" busy={f.busy}>Save</Button>
    </form>
  );
}

function Goals() {
  const { user, setUser } = useSession();
  const act = useAct();
  const { goals } = user.patient;
  const keep = ({ goals: next }) => setUser((u) => ({ ...u, patient: { ...u.patient, goals: next } }));
  const f = useForm({ title: '' }, async (body) => { keep(await api('/me/goals', { method: 'POST', body })); f.set('title', ''); });
  return (
    <section className="card stack" aria-labelledby="goals">
      <h2 id="goals">My goals</h2>
      {goals.length > 0 ? <ul className="goals">{goals.map((g) => (
        <li key={g._id}><label className="tick"><input type="checkbox" checked={g.done} onChange={(e) => act(async () => keep(await api(`/me/goals/${g._id}`, { method: 'PUT', body: { title: g.title, done: e.target.checked } })))} /> <span>{g.title}</span></label>
          <IconButton icon={Trash2} label={`Remove goal: ${g.title}`} onClick={() => act(async () => keep(await api(`/me/goals/${g._id}`, { method: 'DELETE' })))} /></li>))}</ul> : <p className="muted">Small steps count. Add something you want to work on.</p>}
      <form {...f.form} className="stack-s"><Field label="New goal" placeholder="Walk for 20 minutes" {...f.field('title')} /><Button type="submit" kind="outline" busy={f.busy}>Add goal</Button></form>
    </section>
  );
}
