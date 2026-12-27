import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { Accessibility } from 'lucide-react';
import { api } from '../api.js';
import { useComfort } from '../comfort.jsx';
import { useSession } from '../session.jsx';
import { BLANK_DOCTOR, DoctorPractice, DoctorProfile, doctorPayload } from '../doctor-form.jsx';
import { FACILITIES, SUPPORTS } from '../lib.js';
import { Button, Choices, Dialog, Field, FormError, Page, Status, useForm, useSay } from '../ui.jsx';

export default function Settings() {
  const { user } = useSession();
  const { open } = useComfort();
  return (
    <Page title="Settings" className="narrow">
      <section className="card stack-s"><h2>Comfort</h2><p>Text size, colours, sounds, captions and more.</p><div className="row"><Button icon={Accessibility} onClick={open}>Open comfort settings</Button></div></section>
      {user.role === 'doctor' ? <DoctorDetails /> : <Person />}
      {user.role === 'hospital' && <Hospital />}
      <Password />
      {['patient', 'doctor'].includes(user.role) && <Remove />}
    </Page>
  );
}

function useSaved() {
  const { setUser } = useSession();
  const { toast } = useSay();
  return async (body) => { setUser((await api('/me', { method: 'PATCH', body })).user); toast('Saved.', 'good'); };
}

function Person() {
  const { user } = useSession();
  const save = useSaved();
  const f = useForm({ name: user.name, phone: user.phone ?? '', communication: user.communication }, save);
  return (
    <form {...f.form} className="card stack"><h2>Your details</h2>
      <Field label="Full name" autoComplete="name" {...f.field('name')} />
      <Field label="Phone" type="tel" autoComplete="tel" optional {...f.field('phone')} />
      {user.role === 'patient' && <Choices legend="What makes a visit easier for you?" hint="Your doctors see this." multiple options={SUPPORTS} value={f.values.communication} onChange={(v) => f.set('communication', v)} />}
      <FormError>{f.message}</FormError><Button type="submit" busy={f.busy}>Save details</Button>
    </form>
  );
}

function DoctorDetails() {
  const { user } = useSession();
  const save = useSaved();
  const d = Object.fromEntries(Object.keys(BLANK_DOCTOR).map((k) => [k, user.doctor[k] ?? '']));
  const f = useForm({ ...d, fee: String(d.fee), name: user.name, phone: user.phone ?? '', communication: user.communication, hospitalId: user.hospital?.id ?? '' }, ({ name, phone, communication, hospitalId, ...doctor }) => save({ name, phone, communication, hospitalId: hospitalId || null, doctor: doctorPayload(doctor) }));
  return (
    <form {...f.form} className="card stack"><h2>Your details <Status value={user.doctor.status} /></h2>
      <p className="muted">If you change your specialty, licence number or hospital, we check your details again before patients can book you.</p>
      <Field label="Full name" autoComplete="name" {...f.field('name')} />
      <Field label="Phone" type="tel" autoComplete="tel" optional {...f.field('phone')} />
      <DoctorProfile f={f} />
      <h2>Your visits</h2>
      <DoctorPractice f={f} />
      <FormError>{f.message}</FormError><Button type="submit" busy={f.busy}>Save details</Button>
    </form>
  );
}

function Hospital() {
  const { user, setUser } = useSession();
  const { toast } = useSay();
  const h = user.hospital;
  const keys = ['name', 'registrationNumber', 'type', 'about', 'address', 'city', 'country', 'phone', 'website'];
  const f = useForm({ ...Object.fromEntries(keys.map((k) => [k, h[k] ?? ''])), facilities: h.facilities }, async (body) => {
    const { hospital } = await api('/hospital', { method: 'PATCH', body });
    setUser((u) => ({ ...u, hospital })); toast('Saved.', 'good');
  });
  return (
    <form {...f.form} className="card stack"><h2>Hospital details <Status value={h.status} /></h2>
      <p className="muted">If you change the name or registration number, we check the hospital again.</p>
      <Field label="Hospital name" {...f.field('name')} /><Field label="Registration number" {...f.field('registrationNumber')} /><Field label="Type" optional {...f.field('type')} />
      <Field label="Address" {...f.field('address')} /><div className="pair"><Field label="City" {...f.field('city')} /><Field label="Country" {...f.field('country')} /></div>
      <Field label="Phone" type="tel" {...f.field('phone')} /><Field label="Website" type="url" optional {...f.field('website')} /><Field label="About" as="textarea" optional dictate {...f.field('about')} />
      <Choices legend="Accessible facilities" multiple options={FACILITIES} value={f.values.facilities} onChange={(v) => f.set('facilities', v)} />
      <FormError>{f.message}</FormError><Button type="submit" busy={f.busy}>Save hospital</Button>
    </form>
  );
}

function Password() {
  const { toast } = useSay();
  const f = useForm({ current: '', password: '' }, async (body) => { await api('/me/password', { method: 'PUT', body }); f.setValues({ current: '', password: '' }); toast('Password changed. Other devices are signed out.', 'good'); });
  return (
    <form {...f.form} className="card stack"><h2>Change your password</h2>
      <Field label="Current password" type="password" autoComplete="current-password" {...f.field('current')} />
      <Field label="New password" type="password" autoComplete="new-password" hint="At least 10 characters." {...f.field('password')} />
      <FormError>{f.message}</FormError><Button type="submit" kind="outline" busy={f.busy}>Change password</Button>
    </form>
  );
}

function Remove() {
  const { user, setUser } = useSession();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const f = useForm({ password: '' }, async (body) => { await api('/me', { method: 'DELETE', body }); navigate('/'); setUser(null); });
  return (
    <section className="card stack-s"><h2>Delete your account</h2>
      <p>{user.role === 'patient' ? 'This removes your details, medicines, visit notes and messages for good.' : 'This cancels your upcoming visits and removes your profile. Past patients keep their visit notes.'}</p>
      <div className="row"><Button kind="quiet" onClick={() => setOpen(true)}>Delete my account</Button></div>
      <Dialog open={open} onClose={() => setOpen(false)} title="Delete your account?">
        <form {...f.form} className="stack"><p>This can't be undone.</p><Field label="Enter your password to confirm" type="password" autoComplete="current-password" {...f.field('password')} /><FormError>{f.message}</FormError>
          <div className="row"><Button kind="quiet" onClick={() => setOpen(false)}>Keep my account</Button><Button type="submit" kind="danger" busy={f.busy}>Delete for good</Button></div></form>
      </Dialog>
    </section>
  );
}
