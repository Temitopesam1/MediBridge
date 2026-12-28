import { useState } from 'react';
import { Building2, CalendarDays, Check, FileText, MessagesSquare, PenLine, Pill, Stethoscope, Users, Video, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api, useApi } from '../api.js';
import { useComfort } from '../comfort.jsx';
import { useSession, useSocketEvent } from '../session.jsx';
import { DOSES_CHANGED } from '../reminders.jsx';
import { firstName, greeting, localDate, relativeDay, showTime } from '../lib.js';
import { Avatar, Button, Chips, Dialog, Empty, Field, FormError, Loading, Notice, Page, Status, useAct, useForm } from '../ui.jsx';
import { DoseList } from './Medicines.jsx';
import { Visit } from './Visits.jsx';

export default function Home() {
  const { user } = useSession();
  const View = { patient: PatientHome, doctor: DoctorHome, hospital: HospitalHome, admin: AdminHome }[user.role];
  return <View user={user} />;
}

const Big = ({ to, icon: Icon, title, text, tint }) => <li className={`offer tint-${tint}`}><span className="arch-icon"><Icon aria-hidden="true" /></span><h2><Link to={to}>{title}</Link></h2>{text && <p>{text}</p>}</li>;

function PatientHome({ user }) {
  const { settings } = useComfort();
  const date = localDate();
  const visits = useApi('/appointments');
  const meds = useApi(`/medications?date=${date}`);
  const chats = useApi('/conversations');
  const act = useAct();
  useSocketEvent('message', chats.reload);
  useSocketEvent('notify', () => { visits.reload(); meds.reload(); });
  const mark = (id, time, status) => act(async () => { await api(`/medications/${id}/doses`, { method: 'PUT', body: { date, time, status } }); meds.reload(); window.dispatchEvent(new Event(DOSES_CHANGED)); });
  const next = visits.data?.upcoming[0];
  const left = meds.data?.today.filter((d) => !d.status).length;
  const unread = chats.data?.conversations.reduce((n, c) => n + c.unread, 0);
  const title = `${greeting()}, ${firstName(user.name)}`;

  if (settings.view === 'simple') {
    return (
      <Page title={title} lead="What would you like to do?">
        <ul className="offers offers-2">
          <Big to="/medicines" icon={Pill} tint={2} title="Take my medicine" text={left ? `${left} still to take today` : 'All done for today'} />
          <Big to="/messages" icon={MessagesSquare} tint={1} title="Talk to my doctor" text={unread ? `${unread} new` : 'Send a message or call'} />
          <Big to="/visits" icon={CalendarDays} tint={0} title="My visits" text={next ? `Next: ${relativeDay(next.startsAt)}, ${showTime(next.startsAt)}` : 'Nothing planned'} />
          <Big to="/doctors" icon={Stethoscope} tint={3} title="Find a doctor" text="Book a new visit" />
        </ul>
      </Page>);
  }
  return (
    <Page title={title}>
      <div className="split split-wide">
        <section className="card" aria-labelledby="today">
          <div className="section-head"><h2 id="today">Today's medicines</h2><Link to="/medicines">See all</Link></div>
          <Loading of={meds}>{({ medications, today }) => (today.length ? <DoseList doses={today} byId={Object.fromEntries(medications.map((m) => [m.id, m]))} mark={mark} isToday />
            : <Empty icon={Pill} title={medications.length ? 'Nothing to take today' : 'Keep track of your medicine'} action={!medications.length && <Button to="/medicines" kind="outline">Add a medicine</Button>} />)}</Loading>
        </section>
        <div className="stack">
          <section aria-labelledby="next"><h2 id="next" className="sr-only">Your next visit</h2>
            <Loading of={visits}>{() => (next ? <NextVisit a={next} /> : <div className="next next-empty"><p className="next-when">No visits planned</p><Button to="/doctors" kind="light" icon={Stethoscope}>Find a doctor</Button></div>)}</Loading>
          </section>
          <section className="card" aria-labelledby="chats"><div className="section-head"><h2 id="chats">Messages</h2><Link to="/messages">See all</Link></div>
            <Loading of={chats}>{({ conversations }) => (conversations.length ? <ul className="rows">{conversations.slice(0, 3).map((c) => <li key={c.id}><Avatar name={c.with.name} size="sm" online={c.with.online} /><span className="grow"><Link to={`/messages/${c.id}`}>{c.with.name}</Link><span className="clip muted">{c.lastMessageText}</span></span>{c.unread > 0 && <span className="count">{c.unread}<span className="sr-only"> unread</span></span>}</li>)}</ul> : <p className="muted">Your chats with doctors will be here.</p>)}</Loading>
          </section>
        </div>
      </div>
    </Page>
  );
}

const NextVisit = ({ a }) => (
  <div className="next">
    <p>{a.status === 'confirmed' ? 'Your next visit' : 'Waiting for the doctor to confirm'}</p>
    <p className="next-when">{relativeDay(a.startsAt)}, {showTime(a.startsAt)}</p>
    <p className="with-avatar"><Avatar name={a.doctor.name} /> <span><strong>{a.doctor.name}</strong><br />{a.doctor.specialty}</span></p>
    <Button to="/visits" kind="light" icon={a.mode === 'video' ? Video : CalendarDays}>Open visit</Button>
  </div>
);

const Waiting = ({ status, note, what }) => (status === 'rejected'
  ? <Notice kind="warn" title="Your application needs a change" action={<Button to="/settings">Update details</Button>}><p>{note}</p></Notice>
  : <Notice title={`We're checking ${what}`} action={<Button kind="outline" to="/settings">Review my details</Button>}><p>Patients will be able to find you as soon as this is done. You don't need to do anything.</p></Notice>);

function DoctorHome({ user }) {
  const navigate = useNavigate();
  const approved = user.doctor.status === 'approved';
  const visits = useApi('/appointments');
  useSocketEvent('notify', visits.reload);
  return (
    <Page title={greeting()} lead={user.name} actions={approved && <Button kind="outline" icon={PenLine} to="/articles/new">Write an article</Button>}>
      {!approved && <Waiting status={user.doctor.status} note={user.doctor.statusNote} what="your licence" />}
      <Loading of={visits}>{({ upcoming }) => {
        const asked = upcoming.filter((a) => a.status === 'requested');
        const planned = upcoming.filter((a) => a.status === 'confirmed').slice(0, 5);
        return (
          <>
            {asked.length > 0 && <section aria-labelledby="asked"><h2 id="asked">Waiting for your answer</h2><ul className="cards">{asked.map((a) => <Visit key={a.id} a={a} doctor reload={visits.reload} />)}</ul></section>}
            <section aria-labelledby="planned"><div className="section-head"><h2 id="planned">Your next visits</h2><Link to="/visits">See all</Link></div>
              {planned.length ? <ul className="cards">{planned.map((a) => <Visit key={a.id} a={a} doctor reload={visits.reload} onFinish={() => navigate('/visits')} />)}</ul> : <Empty icon={CalendarDays} title="Nothing planned">Visits you confirm will be listed here.</Empty>}
            </section>
          </>);
      }}</Loading>
    </Page>
  );
}

function HospitalHome({ user }) {
  const { hospital } = user;
  const state = useApi('/hospital/doctors');
  return (
    <Page title={hospital.name} lead="Check the doctors who say they work with you." actions={<Button kind="outline" to="/settings" icon={Building2}>Hospital details</Button>}>
      {hospital.status !== 'approved' && <Waiting status={hospital.status} note={hospital.statusNote} what="your hospital" />}
      <Loading of={state}>{({ doctors }) => {
        const waiting = doctors.filter((d) => d.status === 'pending');
        const rest = doctors.filter((d) => d.status !== 'pending');
        const list = (all) => <ul className="cards">{all.map((d) => <Applicant key={d.id} item={d} path={`/hospital/doctors/${d.id}/decision`} reload={state.reload} locked={hospital.status !== 'approved'} />)}</ul>;
        return (
          <>
            <section aria-labelledby="w"><h2 id="w">Waiting for you</h2>{waiting.length ? list(waiting) : <Empty icon={Users} title="No one is waiting">Doctors who choose {hospital.name} when they join will appear here.</Empty>}</section>
            {rest.length > 0 && <section aria-labelledby="t"><h2 id="t">Your doctors</h2>{list(rest)}</section>}
          </>);
      }}</Loading>
    </Page>
  );
}

function AdminHome() {
  const state = useApi('/admin/overview');
  return (
    <Page title="Approvals" lead="Check each registration with the official register before you approve it.">
      <Loading of={state}>{({ hospitals, doctors, totals }) => (
        <>
          <dl className="totals">{Object.entries(totals).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <section aria-labelledby="h"><h2 id="h">Hospitals</h2>{hospitals.length ? <ul className="cards">{hospitals.map((h) => <Applicant key={h.id} item={h} hospital path={`/admin/hospitals/${h.id}/decision`} reload={state.reload} />)}</ul> : <Empty icon={Building2} title="No hospitals waiting" />}</section>
          <section aria-labelledby="d"><h2 id="d">Independent doctors</h2>{doctors.length ? <ul className="cards">{doctors.map((d) => <Applicant key={d.id} item={d} path={`/admin/doctors/${d.id}/decision`} reload={state.reload} />)}</ul> : <Empty icon={Stethoscope} title="No doctors waiting" />}</section>
        </>
      )}</Loading>
    </Page>
  );
}

function Applicant({ item, hospital, path, reload, locked }) {
  const act = useAct();
  const [asking, setAsking] = useState(false);
  const decide = (body, done) => act(async () => { await api(path, { method: 'POST', body }); reload(); }, done);
  const facts = hospital
    ? [['Registration number', item.registrationNumber], ['Type', item.type], ['Address', [item.address, item.city, item.country].filter(Boolean).join(', ')], ['Phone', item.phone], ['Website', item.website]]
    : [['Specialty', item.specialty], ['Licence number', item.licenseNumber], ['Qualifications', item.education], ['Email', item.email], ['Phone', item.phone]];
  return (
    <li className="card stack-s">
      <h3 className="with-avatar"><Avatar name={item.name} size="sm" /> {item.name} <Status value={item.status} /></h3>
      <dl className="details">{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {hospital && <Chips items={item.facilities} />}
      {item.status === 'rejected' && <p><FileText aria-hidden="true" size="1.1em" /> {item.statusNote}</p>}
      <div className="row">
        {item.status !== 'approved' && <Button icon={Check} disabled={locked} onClick={() => decide({ status: 'approved' }, `${item.name} is approved.`)} aria-label={`Approve ${item.name}`}>Approve</Button>}
        {item.status !== 'rejected' && <Button kind="outline" icon={X} disabled={locked} onClick={() => setAsking(true)} aria-label={`${item.status === 'approved' ? 'Remove approval from' : 'Ask for changes from'} ${item.name}`}>{item.status === 'approved' ? 'Remove approval' : 'Ask for changes'}</Button>}
      </div>
      <Dialog open={asking} onClose={() => setAsking(false)} title={`What does ${item.name} need to fix?`}>
        {asking && <Reason onSend={async (note) => { await api(path, { method: 'POST', body: { status: 'rejected', note } }); setAsking(false); reload(); }} />}
      </Dialog>
    </li>
  );
}

function Reason({ onSend }) {
  const f = useForm({ note: '' }, ({ note }) => onSend(note));
  return <form {...f.form} className="stack"><Field as="textarea" label="Your note" hint="They will see this and can update their details." {...f.field('note')} /><FormError>{f.message}</FormError><Button type="submit" busy={f.busy}>Send</Button></form>;
}
