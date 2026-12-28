import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Building2, CalendarCheck, Languages, MapPin, MessageSquareText, Phone, Search, SearchX } from 'lucide-react';
import { api, useApi } from '../api.js';
import { useSession } from '../session.jsx';
import { MODES, SUPPORTS, localDate, plural, relativeDay, showDate, showDay, showFee, showShortDay, showTime } from '../lib.js';
import { Avatar, Button, Chips, Choices, Empty, Field, FormError, Loading, Notice, Page, Stars, useAct, useForm } from '../ui.jsx';

// Search boxes that live in the address bar, so results can be shared and "back" works.
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const set = (key, value) => setParams((p) => { const n = new URLSearchParams(p); if (value) n.set(key, value); else n.delete(key); if (key !== 'page') n.delete('page'); return n; }, { replace: true });
  return { params, set, clear: () => setParams({}, { replace: true }) };
}

export function SearchBox({ label, params, set, placeholder }) {
  const [q, setQ] = useState(params.get('q') ?? '');
  useEffect(() => { setQ(params.get('q') ?? ''); }, [params]);
  return (
    <form role="search" className="search" onSubmit={(e) => { e.preventDefault(); set('q', q.trim()); }}>
      <Search aria-hidden="true" /><input type="search" aria-label={label} placeholder={placeholder} value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) set('q', ''); }} /><Button type="submit">Search</Button>
    </form>
  );
}

export const Pages = ({ pages, params, set }) => {
  const page = Number(params.get('page') ?? 1);
  if (pages < 2) return null;
  return <nav className="row center" aria-label="Pages"><Button kind="quiet" disabled={page <= 1} onClick={() => set('page', String(page - 1))}>Previous</Button><span>Page {page} of {pages}</span><Button kind="quiet" disabled={page >= pages} onClick={() => set('page', String(page + 1))}>Next</Button></nav>;
};

export function Doctors() {
  const { user } = useSession();
  const { params, set, clear } = useFilters();
  const state = useApi(`/doctors?${params}`);
  const needs = user?.role === 'patient' ? user.communication : [];
  const hospital = useApi(params.get('hospital') ? `/hospitals/${params.get('hospital')}` : null);
  return (
    <Page title={hospital.data ? `Doctors at ${hospital.data.hospital.name}` : 'Find a doctor'} lead="Every doctor here has had their licence checked.">
      <SearchBox label="Search doctors" placeholder="Name, specialty, language or city" {...{ params, set }} />
      <div className="filters">
        <Field label="Specialty" as="select" value={params.get('specialty') ?? ''} onChange={(v) => set('specialty', v)} options={[['', 'Any'], ...(state.data?.specialties ?? [])]} />
        <Field label="How to meet" as="select" value={params.get('mode') ?? ''} onChange={(v) => set('mode', v)} options={[['', 'Any'], ...Object.entries(MODES)]} />
        <Field label="Support offered" as="select" value={params.get('support') ?? ''} onChange={(v) => set('support', v)} options={[['', 'Any'], ...SUPPORTS]} />
      </div>
      <Loading of={state}>{({ doctors, total, pages }) => (
        <>
          <p role="status" className="muted">{total ? `${plural(total, 'doctor')} found` : ''}</p>
          {total ? (
            <ul className="cards">{doctors.map((d) => (
              <li key={d.id} className="card person">
                <Avatar name={d.name} size="lg" />
                <div className="grow">
                  <h2><Link to={`/doctors/${d.id}`}>{d.name}</Link></h2>
                  <p>{d.specialty}{d.hospital && <> · {d.hospital.name}</>}</p>
                  <p className="facts"><Stars value={d.ratingAverage} count={d.ratingCount} /><span>{showFee(d.fee, d.currency)}</span><span>{d.modes.map((m) => MODES[m]).join(', ')}</span></p>
                  <Chips label="Support offered" items={d.communication} highlight={needs} />
                </div>
              </li>))}</ul>
          ) : <Empty icon={SearchX} title="No doctors match" action={<Button kind="outline" onClick={clear}>Clear the search</Button>}>Try a different word or fewer filters.</Empty>}
          <Pages {...{ pages, params, set }} />
        </>
      )}</Loading>
    </Page>
  );
}

export function Doctor() {
  const { id } = useParams();
  const { user } = useSession();
  const state = useApi(`/doctors/${id}`);
  const navigate = useNavigate();
  const act = useAct();
  const message = () => act(async () => { const { conversation } = await api('/conversations', { method: 'POST', body: { doctorId: id } }); navigate(`/messages/${conversation.id}`); });
  return (
    <Loading of={state}>{({ doctor: d, reviews }) => (
      <Page title={d.name} hideTitle>
        <section className="card profile">
          <Avatar name={d.name} size="xl" />
          <div className="grow stack-s">
            <p className="profile-name" aria-hidden="true">{d.name}</p>
            <p className="lead">{[d.specialty, d.experienceYears && `${plural(d.experienceYears, 'year')} of experience`].filter(Boolean).join(' · ')}</p>
            <p className="facts"><Stars value={d.ratingAverage} count={d.ratingCount} /><span>{showFee(d.fee, d.currency)} a visit</span></p>
            {d.bio && <p>{d.bio}</p>}
            <ul className="lines">
              {d.hospital && <li><Building2 aria-hidden="true" /> {d.hospital.name}, {d.hospital.city}</li>}
              <li><Languages aria-hidden="true" /> {d.languages.join(', ')}</li>
            </ul>
            {d.communication.length > 0 && <><h2 className="h-small">Support offered</h2><Chips items={d.communication} highlight={user?.role === 'patient' ? user.communication : []} /></>}
            {user?.role === 'patient' && d.modes.includes('chat') && <div className="row"><Button kind="outline" icon={MessageSquareText} onClick={message}>Send a message</Button></div>}
          </div>
        </section>
        {(!user || user.role === 'patient') && <Booking doctor={d} signedIn={Boolean(user)} />}
        <section aria-labelledby="reviews"><h2 id="reviews">What patients say</h2>
          {reviews.length ? <ul className="cards">{reviews.map((r) => <li key={r.id} className="card"><p className="facts"><Stars value={r.rating} count="1 visit" /></p>{r.comment && <p>{r.comment}</p>}<p className="muted">{showDate(r.createdAt)}</p></li>)}</ul> : <p className="muted">No reviews yet.</p>}
        </section>
      </Page>
    )}</Loading>
  );
}

function Booking({ doctor, signedIn }) {
  const state = useApi(`/doctors/${doctor.id}/slots`);
  const [booked, setBooked] = useState(null);
  const [day, setDay] = useState(null);
  const f = useForm({ mode: doctor.modes[0], startsAt: '', reason: '' }, async ({ mode, startsAt, reason }) => {
    if (!startsAt) throw Object.assign(new Error('Choose a time for your visit.'), { fields: { startsAt: 'Choose a time.' } });
    try {
      setBooked((await api('/appointments', { method: 'POST', body: { doctorId: doctor.id, mode, startsAt, reason } })).appointment);
    } catch (err) { if (err.status === 409) { f.set('startsAt', ''); state.reload(); } throw err; }
  });
  const days = useMemo(() => {
    const groups = new Map();
    for (const s of state.data?.slots ?? []) { const k = localDate(new Date(s)); groups.set(k, [...(groups.get(k) ?? []), s]); }
    return [...groups];
  }, [state.data]);
  if (booked) return <Notice kind="good" title="Your visit is requested" action={<Button to="/visits">See my visits</Button>}><p>{showDay(booked.startsAt)} at {showTime(booked.startsAt)}. We will tell you as soon as {doctor.name} confirms.</p></Notice>;
  const chosen = days.find(([k]) => k === day) ?? days[0];
  return (
    <section className="card stack" aria-labelledby="book"><h2 id="book">Book a visit</h2>
      <Loading of={state}>{() => (!chosen ? <Empty icon={CalendarCheck} title="No free times in the next two weeks">Check again soon, or look for another doctor.</Empty> : (
        <form {...f.form} className="stack">
          <Choices legend="How would you like to meet?" options={doctor.modes.map((m) => [m, MODES[m]])} value={f.values.mode} onChange={(v) => f.set('mode', v)} error={f.errors.mode} />
          <div className="days" role="group" aria-label="Day">{days.map(([k, slots]) => <button key={k} type="button" aria-pressed={k === chosen[0]} onClick={() => { setDay(k); f.set('startsAt', ''); }}><strong>{showShortDay(slots[0])}</strong><span>{slots.length} free</span></button>)}</div>
          <Choices legend={`Times on ${showDay(chosen[1][0])}`} hint="Shown in your own time zone." name="slot" options={chosen[1].map((s) => [s, showTime(s)])} value={f.values.startsAt} onChange={(v) => f.set('startsAt', v)} error={f.errors.startsAt} />
          {signedIn && <Field label="What would you like help with?" as="textarea" optional dictate {...f.field('reason')} />}
          <FormError>{f.message}</FormError>
          {signedIn ? <Button type="submit" className="btn-big" busy={f.busy}>{f.values.startsAt ? `Ask for ${relativeDay(f.values.startsAt)}, ${showTime(f.values.startsAt)}` : 'Ask for this visit'}</Button>
            : <Button to="/join/patient" className="btn-big">Create an account to book</Button>}
        </form>))}</Loading>
    </section>
  );
}

export function Hospitals() {
  const { params, set } = useFilters();
  const state = useApi(`/hospitals?${params}`);
  return (
    <Page title="Hospitals and clinics">
      <SearchBox label="Search hospitals" placeholder="Name, city or country" {...{ params, set }} />
      <Loading of={state}>{({ hospitals, pages }) => (
        <>
          {hospitals.length ? <ul className="cards">{hospitals.map((h) => (
            <li key={h.id} className="card stack-s"><h2>{h.name}</h2><p>{h.type}</p>{h.about && <p>{h.about}</p>}
              <ul className="lines"><li><MapPin aria-hidden="true" /> {[h.address, h.city, h.country].filter(Boolean).join(', ')}</li><li><Phone aria-hidden="true" /> <a href={`tel:${h.phone.replace(/[^+\d]/g, '')}`}>{h.phone}</a></li></ul>
              <Chips label="Accessible facilities" items={h.facilities} />
              {h.doctors > 0 && <p><Link to={`/doctors?hospital=${h.id}`}>See {plural(h.doctors, 'doctor')} at {h.name}</Link></p>}
            </li>))}</ul> : <Empty icon={SearchX} title="No hospitals match">Try a different word.</Empty>}
          <Pages {...{ pages, params, set }} />
        </>)}</Loading>
    </Page>
  );
}
