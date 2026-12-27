import { useState } from 'react';
import { CalendarDays, CalendarX, Check, FileCheck, MapPin, MessageSquareText, Star, Video, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../api.js';
import { useCall } from '../call.jsx';
import { useSession, useSocketEvent } from '../session.jsx';
import { MODES, relativeDay, showTime } from '../lib.js';
import { Avatar, Button, Chips, Choices, Dialog, Empty, Field, FormError, Loading, Page, Status, useAct, useForm, useSay } from '../ui.jsx';

const ICONS = { video: Video, chat: MessageSquareText, 'in-person': MapPin };

export default function Visits() {
  const { user } = useSession();
  const state = useApi('/appointments');
  const [finishing, setFinishing] = useState(null);
  const [reviewing, setReviewing] = useState(null);
  useSocketEvent('notify', ({ kind }) => { if (kind === 'appointment') state.reload(); });
  const doctor = user.role === 'doctor';
  const props = { doctor, reload: state.reload, onFinish: setFinishing, onReview: setReviewing };
  return (
    <Page title="Visits" actions={!doctor && <Button to="/doctors">Book a visit</Button>}>
      <Loading of={state}>{({ upcoming, past }) => (
        <>
          <section aria-labelledby="next"><h2 id="next">Coming up</h2>
            {upcoming.length ? <ul className="cards">{upcoming.map((a) => <Visit key={a.id} a={a} {...props} />)}</ul>
              : <Empty icon={CalendarDays} title="Nothing planned" action={!doctor && <Button to="/doctors" kind="outline">Find a doctor</Button>} />}
          </section>
          {past.length > 0 && <section aria-labelledby="past"><h2 id="past">Earlier</h2><ul className="cards">{past.map((a) => <Visit key={a.id} a={a} past {...props} />)}</ul></section>}
        </>
      )}</Loading>
      <Dialog open={Boolean(finishing)} onClose={() => setFinishing(null)} title="Finish this visit">
        {finishing && <Finish a={finishing} onDone={() => { setFinishing(null); state.reload(); }} />}
      </Dialog>
      <Dialog open={Boolean(reviewing)} onClose={() => setReviewing(null)} title="How was your visit?">
        {reviewing && <ReviewForm a={reviewing} onDone={() => { setReviewing(null); state.reload(); }} />}
      </Dialog>
    </Page>
  );
}

export function Visit({ a, past, doctor, reload, onFinish, onReview }) {
  const calls = useCall();
  const act = useAct();
  const { ask } = useSay();
  const other = doctor ? a.patient : a.doctor;
  const Icon = ICONS[a.mode];
  const change = (status, done) => act(async () => { await api(`/appointments/${a.id}`, { method: 'PATCH', body: { status } }); reload(); }, done);
  const cancel = async () => { if (await ask({ title: 'Cancel this visit?', body: `${relativeDay(a.startsAt)} at ${showTime(a.startsAt)} with ${other.name}. They will be told straight away.`, yes: 'Cancel visit', no: 'Keep it', danger: true })) change('cancelled', 'Visit cancelled.'); };
  const started = new Date(a.startsAt) <= new Date(Date.now() + 15 * 60_000);
  const talk = a.conversationId && a.status === 'confirmed' && !past;
  return (
    <li className={`card visit ${past ? 'is-past' : ''}`}>
      <div className="visit-when"><strong>{showTime(a.startsAt)}</strong><span>{relativeDay(a.startsAt)}</span></div>
      <div className="grow stack-s">
        <h3 className="with-avatar"><Avatar name={other?.name ?? '?'} size="sm" /> {doctor ? <Link to={['confirmed', 'completed'].includes(a.status) ? `/patients/${other.id}` : '#'} onClick={(e) => !['confirmed', 'completed'].includes(a.status) && e.preventDefault()}>{other.name}</Link> : other.name}</h3>
        <p className="facts"><span><Icon aria-hidden="true" size="1.1em" /> {MODES[a.mode]}</span><Status value={a.status} /></p>
        {a.reason && <p>{a.reason}</p>}
        {doctor && !past && <Chips label="Prefers" items={other.communication} />}
        <div className="row">
          {talk && a.mode === 'video' && <Button icon={Video} disabled={calls.inCall} onClick={() => calls.start({ id: a.conversationId, with: other })}>Start video call</Button>}
          {talk && <Button icon={MessageSquareText} kind={a.mode === 'chat' ? 'primary' : 'outline'} to={`/messages/${a.conversationId}`}>Open chat</Button>}
          {doctor && !past && a.status === 'requested' && <><Button icon={Check} onClick={() => change('confirmed', 'Visit confirmed.')}>Confirm</Button><Button kind="outline" icon={X} onClick={() => change('declined', 'Visit declined.')}>Decline</Button></>}
          {doctor && a.status === 'confirmed' && started && <Button kind="outline" icon={FileCheck} onClick={() => onFinish(a)}>Finish and write notes</Button>}
          {!past && (a.status === 'confirmed' || (!doctor && a.status === 'requested')) && <Button kind="quiet" icon={CalendarX} onClick={cancel}>Cancel</Button>}
          {!doctor && a.status === 'completed' && !a.reviewed && <Button kind="outline" icon={Star} onClick={() => onReview(a)}>Leave a review</Button>}
          {!doctor && a.status === 'completed' && <Button kind="quiet" to="/health">See visit notes</Button>}
        </div>
      </div>
    </li>
  );
}

function Finish({ a, onDone }) {
  const f = useForm({ symptoms: '', diagnosis: '', advice: '' }, async (body) => { await api(`/appointments/${a.id}/complete`, { method: 'POST', body }); onDone(); });
  return (
    <form {...f.form} className="stack">
      <p className="muted">{a.patient.name} will be able to read these notes, so plain words help.</p>
      <Field as="textarea" label="Symptoms" dictate {...f.field('symptoms')} />
      <Field as="textarea" label="Your assessment" dictate {...f.field('diagnosis')} />
      <Field as="textarea" label="Advice and next steps" dictate {...f.field('advice')} />
      <FormError>{f.message}</FormError>
      <Button type="submit" busy={f.busy}>Save notes and finish</Button>
    </form>
  );
}

const RATINGS = [[5, '5, excellent'], [4, '4, good'], [3, '3, okay'], [2, '2, poor'], [1, '1, bad']];
function ReviewForm({ a, onDone }) {
  const f = useForm({ rating: null, comment: '' }, async ({ rating, comment }) => {
    if (!rating) throw Object.assign(new Error('Choose a rating first.'), { fields: { rating: 'Choose a rating.' } });
    await api(`/appointments/${a.id}/review`, { method: 'POST', body: { rating, comment } });
    onDone();
  });
  return (
    <form {...f.form} className="stack">
      <Choices legend={`Your rating of ${a.doctor.name}`} options={RATINGS} value={f.values.rating} onChange={(v) => f.set('rating', v)} error={f.errors.rating} />
      <Field as="textarea" label="Anything to add?" hint="Other patients see this without your name." optional dictate {...f.field('comment')} />
      <FormError>{f.message}</FormError>
      <Button type="submit" busy={f.busy}>Send review</Button>
    </form>
  );
}
