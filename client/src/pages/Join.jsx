import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Building2, HeartPulse, Stethoscope } from 'lucide-react';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { FACILITIES, SUPPORTS } from '../lib.js';
import { BLANK_DOCTOR, DoctorPractice, DoctorProfile, doctorPayload } from '../doctor-form.jsx';
import { Button, Choices, Field, FormError, ListInput, Page, useForm } from '../ui.jsx';

export function Login() {
  const { user, setUser } = useSession();
  const { state } = useLocation();
  const f = useForm({ email: '', password: '' }, async (body) => setUser((await api('/auth/login', { method: 'POST', body })).user));
  if (user) return <Navigate to={state?.from ?? '/home'} replace />;
  return (
    <Page title="Welcome back" className="narrow">
      <form {...f.form} className="card stack">
        <Field label="Email" type="email" autoComplete="email" {...f.field('email')} />
        <PasswordField label="Password" autoComplete="current-password" {...f.field('password')} />
        <FormError>{f.message}</FormError>
        <Button type="submit" busy={f.busy} className="btn-big">Sign in</Button>
      </form>
      <p className="center">New here? <Link to="/join">Create an account</Link></p>
    </Page>
  );
}

function PasswordField(props) {
  const [show, setShow] = useState(false);
  return <div><Field {...props} type={show ? 'text' : 'password'} /><label className="tick"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show password</label></div>;
}

export function JoinChoice() {
  const options = [
    ['/join/patient', HeartPulse, 'I want care', 'Meet doctors, track medicine and keep your health notes together.'],
    ['/join/doctor', Stethoscope, "I'm a doctor", 'Offer visits by video, chat or in person.'],
    ['/join/hospital', Building2, 'I represent a hospital', 'List your hospital and approve its doctors.'],
  ];
  return (
    <Page title="Who is joining?" lead="Choose one to begin. It takes a few minutes.">
      <ul className="offers offers-3">{options.map(([to, Icon, title, text], i) => (
        <li key={to} className={`offer tint-${i}`}><span className="arch-icon"><Icon aria-hidden="true" /></span><h2><Link to={to}>{title}</Link></h2><p>{text}</p></li>
      ))}</ul>
      <p>Already have an account? <Link to="/login">Sign in</Link></p>
    </Page>
  );
}

const ACCOUNT = { name: '', email: '', phone: '', password: '', communication: [] };
const About = ({ f, nameHint }) => (
  <>
    <Field label="Your full name" hint={nameHint} autoComplete="name" {...f.field('name')} />
    <Field label="Email" type="email" autoComplete="email" {...f.field('email')} />
    <Field label="Phone" type="tel" autoComplete="tel" optional {...f.field('phone')} />
    <PasswordField label="Choose a password" hint="At least 10 characters. A few words together work well." autoComplete="new-password" {...f.field('password')} />
  </>
);

const FLOWS = {
  patient: {
    title: 'Create your account',
    initial: { ...ACCOUNT, dateOfBirth: '', conditions: [], allergies: [] },
    payload: ({ dateOfBirth, conditions, allergies, ...rest }) => ({ ...rest, patient: { dateOfBirth, conditions, allergies } }),
    steps: [
      { title: 'About you', fields: ['name', 'email', 'phone', 'password', 'dateOfBirth'], Body: ({ f }) => <><About f={f} /><Field label="Date of birth" type="date" autoComplete="bday" {...f.field('dateOfBirth')} /></> },
      { title: 'How we can help', fields: ['communication', 'conditions', 'allergies'], Body: ({ f }) => (
        <>
          <Choices legend="What makes a visit easier for you?" hint="Doctors see this before they call. Skip it if you don't need anything." multiple optional options={SUPPORTS} value={f.values.communication} onChange={(v) => f.set('communication', v)} />
          <ListInput label="Health conditions" optional hint="Such as asthma or high blood pressure." value={f.values.conditions} onChange={(v) => f.set('conditions', v)} />
          <ListInput label="Allergies" optional hint="Such as penicillin or nuts." value={f.values.allergies} onChange={(v) => f.set('allergies', v)} />
        </>) },
    ],
  },
  doctor: {
    title: 'Join as a doctor',
    initial: { ...ACCOUNT, ...BLANK_DOCTOR, hospitalId: '' },
    payload: ({ name, email, phone, password, communication, hospitalId, ...doctor }) => ({ name, email, phone, password, communication, hospitalId: hospitalId || undefined, doctor: doctorPayload(doctor) }),
    steps: [
      { title: 'About you', fields: ['name', 'email', 'phone', 'password'], Body: ({ f }) => <About f={f} nameHint="As patients should see it, such as Dr Amara Nwosu." /> },
      { title: 'Your work', fields: ['specialty', 'licenseNumber', 'hospitalId', 'experienceYears', 'education', 'languages', 'bio'], Body: ({ f }) => <DoctorProfile f={f} /> },
      { title: 'Your visits', fields: ['modes', 'fee', 'currency', 'timezone', 'availability', 'communication'], Body: ({ f }) => <DoctorPractice f={f} /> },
    ],
  },
  hospital: {
    title: 'Register a hospital',
    initial: { ...ACCOUNT, hospitalName: '', registrationNumber: '', type: '', address: '', city: '', country: '', hospitalPhone: '', website: '', about: '', facilities: [] },
    payload: ({ name, email, phone, password, communication, hospitalName, hospitalPhone, ...h }) => ({ name, email, phone, password, communication, hospital: { ...h, name: hospitalName, phone: hospitalPhone } }),
    rename: { 'hospital.name': 'hospitalName', 'hospital.phone': 'hospitalPhone' },
    steps: [
      { title: 'About you', fields: ['name', 'email', 'phone', 'password'], Body: ({ f }) => <About f={f} nameHint="The person who will look after this account." /> },
      { title: 'About the hospital', fields: ['hospitalName', 'registrationNumber', 'type', 'about', 'address', 'city', 'country', 'hospitalPhone', 'website'], Body: ({ f }) => (
        <>
          <Field label="Hospital name" autoComplete="organization" {...f.field('hospitalName')} />
          <Field label="Registration number" hint="From your health authority. Patients don't see this." {...f.field('registrationNumber')} />
          <Field label="Type" optional placeholder="General hospital, clinic, specialist centre" {...f.field('type')} />
          <Field label="Address" autoComplete="street-address" {...f.field('address')} />
          <div className="pair"><Field label="City" {...f.field('city')} /><Field label="Country" autoComplete="country-name" {...f.field('country')} /></div>
          <Field label="Hospital phone" type="tel" {...f.field('hospitalPhone')} />
          <Field label="Website" type="url" optional placeholder="https://" {...f.field('website')} />
          <Field label="About the hospital" as="textarea" dictate optional {...f.field('about')} />
        </>) },
      { title: 'Accessible facilities', fields: ['facilities'], Body: ({ f }) => <Choices legend="What does the hospital offer?" multiple optional options={FACILITIES} value={f.values.facilities} onChange={(v) => f.set('facilities', v)} /> },
    ],
  },
};

export function JoinForm() {
  const { role } = useParams();
  const { user } = useSession();
  if (user) return <Navigate to="/home" replace />;
  if (!FLOWS[role]) return <Navigate to="/join" replace />;
  return <Wizard key={role} role={role} flow={FLOWS[role]} />;
}

const REQUIRED = {
  name: 'Enter your full name.', email: 'Enter your email.', password: 'Choose a password.', dateOfBirth: 'Choose your date of birth.', specialty: 'Choose your specialty.', licenseNumber: 'Enter your licence number.',
  languages: 'Add at least one language.', modes: 'Choose at least one way to consult.', hospitalName: 'Enter the hospital name.', registrationNumber: 'Enter the registration number.', address: 'Enter the address.', city: 'Enter the city.', country: 'Enter the country.', hospitalPhone: 'Enter a phone number.',
};
const missing = (values, fields) => Object.fromEntries(fields.filter((k) => REQUIRED[k] && !(Array.isArray(values[k]) ? values[k].length : String(values[k]).trim())).map((k) => [k, REQUIRED[k]]));

function Wizard({ role, flow }) {
  const { setUser } = useSession();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const heading = useRef(null);
  const moved = useRef(false);
  const last = step === flow.steps.length - 1;
  const { title, fields, Body } = flow.steps[step];

  const f = useForm(flow.initial, async (values) => {
    const gaps = missing(values, fields);
    if (values.password && fields.includes('password') && values.password.length < 10) gaps.password = 'Use at least 10 characters.';
    if (Object.keys(gaps).length) throw Object.assign(new Error('Some details need another look.'), { fields: gaps });
    if (!last) { moved.current = true; setStep(step + 1); return; }
    try {
      const { user } = await api('/auth/register', { method: 'POST', body: { role, ...flow.payload(values) } });
      navigate('/home', { replace: true });
      setUser(user);
    } catch (err) {
      const renamed = Object.fromEntries(Object.entries(err.fields ?? {}).map(([k, v]) => [flow.rename?.[k] ?? k, v]));
      // Go back to the first step that has a problem, so the message sits next to its field.
      const names = Object.keys(renamed).map((k) => (k in flow.initial ? k : k.split('.')[1]));
      const at = flow.steps.findIndex((s) => s.fields.some((x) => names.includes(x)));
      if (at >= 0) setStep(at);
      throw Object.assign(err, { fields: renamed });
    }
  });
  useEffect(() => { if (moved.current) { heading.current?.focus(); window.scrollTo(0, 0); moved.current = false; } }, [step]);

  return (
    <Page title={flow.title} className="narrow">
      <ol className="steps" aria-label="Steps">{flow.steps.map((s, i) => <li key={s.title} aria-current={i === step ? 'step' : undefined} className={i < step ? 'is-done' : ''}><span>{i + 1}</span>{s.title}</li>)}</ol>
      <form {...f.form} className="card stack">
        <h2 ref={heading} tabIndex={-1}>{title}</h2>
        <Body f={f} />
        <FormError>{f.message}</FormError>
        <div className="row row-ends">
          {step > 0 ? <Button kind="quiet" onClick={() => { moved.current = true; setStep(step - 1); }}>Back</Button> : <Button kind="quiet" to="/join">Back</Button>}
          <Button type="submit" busy={f.busy}>{last ? 'Create account' : 'Continue'}</Button>
        </div>
      </form>
      {role !== 'patient' && last && <p className="muted">We check every {role} before patients can see them. You can sign in and finish setting up while you wait.</p>}
    </Page>
  );
}
