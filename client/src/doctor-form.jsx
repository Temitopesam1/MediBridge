import { useMemo } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { useApi } from './api.js';
import { CURRENCIES, DAYS, MODES, SPECIALTIES, SUPPORTS } from './lib.js';
import { Button, Choices, Field, IconButton, ListInput } from './ui.jsx';

export const BLANK_DOCTOR = {
  specialty: '', licenseNumber: '', education: '', experienceYears: '', bio: '', languages: ['English'], modes: ['video', 'chat'], fee: '0', currency: 'NGN',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, availability: [1, 2, 3, 4, 5].map((day) => ({ day, from: '09:00', to: '17:00' })),
};
export const doctorPayload = ({ fee, experienceYears, ...rest }) => ({ ...rest, fee: fee === '' ? undefined : Number(fee), experienceYears: experienceYears === '' || experienceYears == null ? undefined : Number(experienceYears) });

export function DoctorProfile({ f }) {
  const { data } = useApi('/hospitals');
  const hospitals = data?.hospitals ?? [];
  return (
    <>
      <Field label="Specialty" as="select" options={[['', 'Choose one'], ...SPECIALTIES]} {...f.field('specialty')} />
      <Field label="Medical licence number" hint="We use this to check your registration. Patients don't see it." {...f.field('licenseNumber')} />
      <Field label="Hospital" as="select" hint="If you choose one, that hospital approves you. If not, MediBridge does." options={[['', 'I work independently'], ...hospitals.map((h) => [h.id, `${h.name}, ${h.city}`])]} {...f.field('hospitalId')} />
      <Field label="Years of experience" type="number" min="0" max="80" optional {...f.field('experienceYears')} />
      <Field label="Qualifications" optional placeholder="MBBS, Fellowship in Cardiology" {...f.field('education')} />
      <ListInput label="Languages you consult in" value={f.values.languages} onChange={(v) => f.set('languages', v)} error={f.errors.languages} />
      <Field label="About you" as="textarea" hint="Help patients feel at ease. Plain words work best." optional dictate {...f.field('bio')} />
    </>
  );
}

export function DoctorPractice({ f }) {
  const zones = useMemo(() => { const all = Intl.supportedValuesOf?.('timeZone') ?? []; return all.includes(f.values.timezone) ? all : [f.values.timezone, ...all]; }, [f.values.timezone]);
  const { availability } = f.values;
  const change = (i, patch) => f.set('availability', availability.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const nextDay = availability.length ? (availability.at(-1).day + 1) % 7 : 1;
  const problem = Object.entries(f.errors).find(([k]) => k.includes('availability'))?.[1];
  return (
    <>
      <Choices legend="How do you want to see patients?" multiple options={Object.entries(MODES)} value={f.values.modes} onChange={(v) => f.set('modes', v)} error={f.errors.modes} />
      <Choices legend="What can you offer patients who need it?" hint="Patients can search for these." multiple optional options={SUPPORTS} value={f.values.communication} onChange={(v) => f.set('communication', v)} />
      <div className="pair"><Field label="Fee for each visit" type="number" min="0" hint="Use 0 for free visits." {...f.field('fee')} /><Field label="Currency" as="select" options={CURRENCIES} {...f.field('currency')} /></div>
      <Field label="Your time zone" as="select" options={zones.map((z) => [z, z.replaceAll('_', ' ')])} {...f.field('timezone')} />
      <fieldset className="field">
        <legend>Your weekly hours</legend>
        <p className="hint">Patients can book 30-minute visits inside these hours.</p>
        <ul className="hours">
          {availability.map((a, i) => (
            <li key={i}>
              <select aria-label="Day" value={a.day} onChange={(e) => change(i, { day: Number(e.target.value) })}>{DAYS.map((d, n) => <option key={d} value={n}>{d}</option>)}</select>
              <input type="time" aria-label={`${DAYS[a.day]} from`} value={a.from} onChange={(e) => change(i, { from: e.target.value })} />
              <span>to</span>
              <input type="time" aria-label={`${DAYS[a.day]} until`} value={a.to} onChange={(e) => change(i, { to: e.target.value })} />
              <IconButton icon={Trash2} label={`Remove ${DAYS[a.day]} hours`} onClick={() => f.set('availability', availability.filter((_, j) => j !== i))} />
            </li>
          ))}
        </ul>
        {problem && <p className="field-error" role="alert">{problem}</p>}
        <Button kind="quiet" icon={availability.length ? Copy : Plus} onClick={() => f.set('availability', [...availability, { from: '09:00', to: '17:00', ...availability.at(-1), day: nextDay }])}>Add {DAYS[nextDay]}</Button>
      </fieldset>
    </>
  );
}
