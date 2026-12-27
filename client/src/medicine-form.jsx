import { Plus, Trash2 } from 'lucide-react';
import { api } from './api.js';
import { DAYS, localDate } from './lib.js';
import { Button, Choices, Field, FormError, IconButton, Notice, Switch, useForm } from './ui.jsx';

const number = (v) => (v === '' || v == null ? null : Number(v));
const NEXT = ['08:00', '20:00', '14:00', '11:00', '17:00', '22:00'];

// Used by patients for their own medicines and by doctors when prescribing.
export function MedicineForm({ medicine, path, onDone, forPatient }) {
  const prescribed = Boolean(medicine?.prescribedBy) && !forPatient;
  const blank = { name: '', dose: '', form: '', instructions: '', asNeeded: false, times: ['08:00'], days: [], startDate: localDate(), endDate: '', unitsPerDose: 1, unitsLeft: '' };
  const start = medicine ? { ...blank, ...Object.fromEntries(Object.entries(medicine).filter(([k, v]) => k in blank && v != null)) } : blank;
  const f = useForm(start, async (v) => {
    const saved = await api(path, { method: medicine ? 'PUT' : 'POST', body: { ...v, times: v.asNeeded ? [] : v.times, unitsPerDose: number(v.unitsPerDose) ?? 1, unitsLeft: number(v.unitsLeft) } });
    onDone(saved.medication);
  });
  const { times, asNeeded } = f.values;
  const timeError = Object.entries(f.errors).find(([k]) => k.startsWith('times'))?.[1];
  return (
    <form {...f.form} className="stack">
      {prescribed && <Notice title={`${medicine.prescribedBy.name} prescribed this`}><p>You can change what time you take it and how much you have left. Message your doctor about anything else.</p></Notice>}
      {!prescribed && (
        <>
          <Field label="Medicine" autoComplete="off" {...f.field('name')} />
          <Field label="Dose" placeholder="5 mg, or 1 tablet" {...f.field('dose')} />
          <Field label="Type" as="select" optional options={[['', 'Choose one'], 'Tablet', 'Capsule', 'Liquid', 'Drops', 'Inhaler', 'Injection', 'Cream', 'Patch']} {...f.field('form')} />
          <Field label="Instructions" optional placeholder="With food" {...f.field('instructions')} />
          <Switch label="Only when needed" hint="No set times and no reminders." checked={asNeeded} onChange={(v) => { f.set('asNeeded', v); if (!v && !times.length) f.set('times', ['08:00']); }} />
        </>
      )}
      {!asNeeded && (
        <fieldset className="field"><legend>Times to take it</legend>
          <ul className="hours">{times.map((t, i) => (
            <li key={i}><input type="time" aria-label={`Time ${i + 1}`} value={t} onChange={(e) => f.set('times', times.map((x, j) => (j === i ? e.target.value : x)))} />
              {!prescribed && times.length > 1 && <IconButton icon={Trash2} label={`Remove time ${i + 1}`} onClick={() => f.set('times', times.filter((_, j) => j !== i))} />}</li>))}</ul>
          {timeError && <p className="field-error">{timeError}</p>}
          {!prescribed && times.length < 6 && <Button kind="quiet" icon={Plus} onClick={() => f.set('times', [...times, NEXT.find((n) => !times.includes(n)) ?? '12:00'])}>Add a time</Button>}
        </fieldset>
      )}
      {!prescribed && !asNeeded && (
        <>
          <Choices legend="Days" hint="Leave these empty for every day." multiple optional options={DAYS.map((d, i) => [i, d])} value={f.values.days} onChange={(v) => f.set('days', v)} />
          <div className="pair"><Field label="First day" type="date" {...f.field('startDate')} /><Field label="Last day" type="date" optional {...f.field('endDate')} /></div>
        </>
      )}
      <div className="pair">
        <Field label="How many are left?" type="number" min="0" optional hint="We warn you before you run out." {...f.field('unitsLeft')} />
        {!prescribed && <Field label="How many each time?" type="number" min="0.5" step="0.5" {...f.field('unitsPerDose')} />}
      </div>
      <FormError>{f.message}</FormError>
      <Button type="submit" busy={f.busy}>{medicine ? 'Save changes' : forPatient ? 'Prescribe' : 'Add medicine'}</Button>
    </form>
  );
}

export function Week({ week }) {
  return (
    <ol className="week" aria-label="The last seven days">
      {week.map(({ date, due, taken }) => {
        const day = new Date(`${date}T12:00:00`);
        const share = due ? taken / due : 0;
        const words = due ? `${taken} of ${due} taken` : 'Nothing due';
        return (
          <li key={date}>
            <span aria-hidden="true" className="week-day">{day.toLocaleDateString(undefined, { weekday: 'short' })}</span>
            <span aria-hidden="true" className={`week-bar ${due ? '' : 'is-empty'}`}><i style={{ height: `${share * 100}%` }} /></span>
            <span aria-hidden="true" className="week-count">{due ? `${taken}/${due}` : '–'}</span>
            <span className="sr-only">{day.toLocaleDateString(undefined, { weekday: 'long' })}: {words}</span>
          </li>);
      })}
    </ol>
  );
}

export const dosesLeft = (m) => (m.unitsLeft == null ? null : Math.floor(m.unitsLeft / m.unitsPerDose));
// About a week of doses, worked out from how often it is taken.
export const runningLow = (m) => { const left = dosesLeft(m); return left != null && (m.asNeeded ? left <= 3 : left <= Math.max(1, Math.ceil(m.times.length * (m.days.length || 7)))); };
