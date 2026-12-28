import { Router } from 'express';
import { z } from 'zod';
import { Appointment, Attachment, Conversation, Dose, Hospital, Medication, Message, Session, User, VisitNote } from '../models.js';
import { HttpError, f, objectId, parse } from '../http.js';
import { checkPassword, endSession, hashPassword, requireRole, startSession } from '../auth.js';
import { isTimezone } from '../slots.js';
import * as view from '../views.js';

export const accounts = Router();

const password = z.string({ error: 'Choose a password.' }).min(10, 'Use at least 10 characters.')
  .refine((p) => Buffer.byteLength(p) <= 72, 'Use a shorter password.');
const person = {
  name: f.text(100, 'your full name'),
  email: z.string({ error: 'Enter your email.' }).trim().toLowerCase().pipe(z.email('Enter an email such as name@example.com.')),
  phone: z.string().trim().max(30).regex(/^[+\d\s()-]*$/, 'Use digits only, such as +234 801 234 5678.').optional(),
  communication: f.list(),
};

const availability = z.array(z.object({ day: z.int().min(0).max(6), from: f.time, to: f.time })
  .refine((a) => a.from < a.to, 'The finish time must be after the start time.')).max(21);

const patientFields = {
  dateOfBirth: f.date.refine((d) => d <= new Date().toISOString().slice(0, 10) && d > '1900-01-01', 'Check the date of birth.'),
  conditions: f.list(),
  allergies: f.list(),
  emergencyContact: z.object({ name: f.optional(100), relationship: f.optional(50), phone: f.optional(30) }).optional(),
};
const doctorFields = {
  specialty: f.text(80, 'your specialty'),
  licenseNumber: f.text(60, 'your licence number'),
  bio: f.optional(1500),
  education: f.optional(300),
  experienceYears: z.number().int().min(0).max(80).optional(),
  fee: z.number({ error: 'Enter a fee, or 0 if free.' }).min(0).max(100_000_000),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Use a three-letter currency such as NGN.'),
  languages: z.array(z.string().trim().min(1).max(40)).min(1, 'Add at least one language.').max(20),
  modes: z.array(z.enum(['video', 'chat', 'in-person'])).min(1, 'Choose at least one way to consult.'),
  timezone: z.string().refine(isTimezone, 'Choose a time zone.'),
  availability,
};
const hospitalFields = {
  name: f.text(150, 'the hospital name'),
  registrationNumber: f.text(80, 'the registration number'),
  type: f.optional(60),
  address: f.text(200, 'the address'),
  city: f.text(80, 'the city'),
  country: f.text(80, 'the country'),
  phone: f.text(30, 'a phone number'),
  website: z.union([z.literal(''), z.url({ protocol: /^https?$/, error: 'Enter a full web address, starting with https://.' })]).optional(),
  about: f.optional(1500),
  facilities: f.list(),
};

const signUp = z.discriminatedUnion('role', [
  z.object({ role: z.literal('patient'), ...person, password, patient: z.object(patientFields) }),
  z.object({ role: z.literal('doctor'), ...person, password, hospitalId: z.string().optional(), doctor: z.object(doctorFields) }),
  z.object({ role: z.literal('hospital'), ...person, password, hospital: z.object(hospitalFields) }),
]);

const duplicate = (err) => {
  if (err.code !== 11000) throw err;
  const key = Object.keys(err.keyPattern ?? {})[0] ?? '';
  if (key === 'email') throw new HttpError(409, 'That email already has an account. Try signing in.', { email: 'This email is already in use.' });
  if (key.endsWith('licenseNumber')) throw new HttpError(409, 'That licence number is already registered.', { 'doctor.licenseNumber': 'Already registered.' });
  throw new HttpError(409, 'That hospital is already registered.', { 'hospital.registrationNumber': 'Already registered.' });
};

async function approvedHospital(id) {
  if (!id) return undefined;
  const hospital = await Hospital.findOne({ _id: objectId(id, 'hospital'), status: 'approved' });
  if (!hospital) throw new HttpError(400, 'Choose a hospital from the list.', { hospitalId: 'Choose a hospital from the list.' });
  return hospital._id;
}

accounts.post('/auth/register', async (req, res) => {
  const { password: plain, hospitalId, hospital: hospitalData, ...data } = parse(signUp, req.body);
  const passwordHash = await hashPassword(plain);
  if (await User.exists({ email: data.email })) duplicate({ code: 11000, keyPattern: { email: 1 } });

  let hospital;
  if (data.role === 'doctor') {
    hospital = await approvedHospital(hospitalId);
    data.doctor.status = 'pending';
  }
  if (data.role === 'hospital') hospital = await Hospital.create(hospitalData).catch(duplicate);

  let user;
  try {
    user = await User.create({ ...data, passwordHash, hospital });
  } catch (err) {
    if (data.role === 'hospital') await Hospital.deleteOne({ _id: hospital._id });
    duplicate(err);
  }
  await startSession(res, user);
  res.status(201).json({ user: view.me(await user.populate('hospital')) });
});

accounts.post('/auth/login', async (req, res) => {
  const { email, password: plain } = parse(z.object({ email: person.email, password: z.string({ error: 'Enter your password.' }).min(1, 'Enter your password.').max(200) }), req.body);
  const user = await User.findOne({ email, deletedAt: null }).select('+passwordHash').populate('hospital');
  if (!await checkPassword(user, plain)) throw new HttpError(401, "That email and password don't match. Check them and try again.");
  await startSession(res, user);
  res.json({ user: view.me(user) });
});

accounts.post('/auth/logout', async (req, res) => {
  await endSession(req, res);
  res.status(204).end();
});

accounts.get('/me', async (req, res) => {
  res.json({ user: req.user ? view.me(await req.user.populate('hospital')) : null });
});

accounts.patch('/me', requireRole(), async (req, res) => {
  const { user } = req;
  const base = { name: person.name.optional(), phone: person.phone, communication: z.array(z.string().trim().max(80)).max(20).optional() };
  const shape = {
    patient: { ...base, patient: z.object({ ...patientFields, conditions: z.array(z.string().trim().min(1).max(80)).max(20), allergies: z.array(z.string().trim().min(1).max(80)).max(20) }).partial().optional() },
    doctor: { ...base, hospitalId: z.string().nullable().optional(), doctor: z.object(doctorFields).partial().optional() },
    hospital: base,
    admin: base,
  }[user.role];
  const { hospitalId, patient, doctor, ...data } = parse(z.object(shape), req.body);
  user.set(data);
  for (const [key, value] of Object.entries(patient ?? {})) user.set(`patient.${key}`, value);
  for (const [key, value] of Object.entries(doctor ?? {})) user.set(`doctor.${key}`, value);
  if (hospitalId !== undefined) {
    const next = hospitalId ? await approvedHospital(hospitalId) : undefined;
    if (String(next ?? '') !== String(user.hospital ?? '')) user.hospital = next;
  }
  // Changing what was checked, or fixing a rejected application, sends it back for review.
  const recheck = ['doctor.licenseNumber', 'doctor.specialty', 'hospital'].some((path) => user.isModified(path));
  if (user.role === 'doctor' && (recheck || user.doctor.status === 'rejected')) {
    user.doctor.status = 'pending';
    user.doctor.statusNote = undefined;
  }
  await user.save().catch(duplicate);
  res.json({ user: view.me(await user.populate('hospital')) });
});

accounts.put('/me/password', requireRole(), async (req, res) => {
  const body = parse(z.object({ current: z.string({ error: 'Enter your current password.' }).max(200), password }), req.body);
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!await checkPassword(user, body.current)) throw new HttpError(400, 'Your current password is not right.', { current: 'Check this password.' });
  user.passwordHash = await hashPassword(body.password);
  await user.save();
  await Session.deleteMany({ user: user._id });
  await startSession(res, user);
  res.status(204).end();
});

const goalInput = z.object({ title: f.text(120, 'a goal'), done: z.boolean().default(false) });
accounts.post('/me/goals', requireRole('patient'), async (req, res) => {
  if (req.user.patient.goals.length >= 50) throw new HttpError(400, 'Remove a goal before adding another.');
  req.user.patient.goals.push(parse(goalInput, req.body));
  await req.user.save();
  res.status(201).json({ goals: req.user.patient.goals });
});
accounts.put('/me/goals/:id', requireRole('patient'), async (req, res) => {
  const goal = req.user.patient.goals.id(objectId(req.params.id, 'goal'));
  if (!goal) throw new HttpError(404, "We couldn't find that goal.");
  goal.set(parse(goalInput, req.body));
  await req.user.save();
  res.json({ goals: req.user.patient.goals });
});
accounts.delete('/me/goals/:id', requireRole('patient'), async (req, res) => {
  req.user.patient.goals.pull(objectId(req.params.id, 'goal'));
  await req.user.save();
  res.json({ goals: req.user.patient.goals });
});

accounts.delete('/me', requireRole('patient', 'doctor'), async (req, res) => {
  const { password: plain } = parse(z.object({ password: z.string({ error: 'Enter your password.' }).max(200) }), req.body);
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!await checkPassword(user, plain)) throw new HttpError(400, 'That password is not right.', { password: 'Check this password.' });

  if (user.role === 'patient') {
    const conversations = await Conversation.find({ patient: user._id }).distinct('_id');
    await Message.deleteMany({ conversation: { $in: conversations } });
    await Attachment.deleteMany({ conversation: { $in: conversations } });
    await Promise.all([Conversation, Medication, Dose, VisitNote, Appointment].map((m) => m.deleteMany({ patient: user._id })));
    await User.deleteOne({ _id: user._id });
  } else {
    // Patients keep the visits and messages they had with this doctor, without the doctor's details.
    await Appointment.updateMany({ doctor: user._id, active: true, status: { $ne: 'completed' } }, { status: 'cancelled', active: false });
    await User.updateOne({ _id: user._id }, {
      $set: { name: 'Former doctor', email: `deleted-${user.id}@invalid`, deletedAt: new Date(), 'doctor.status': 'rejected', passwordHash: 'deleted' },
      $unset: { phone: 1, 'doctor.licenseNumber': 1, 'doctor.bio': 1, 'doctor.education': 1, hospital: 1 },
    });
  }
  await Session.deleteMany({ user: user._id });
  await endSession(req, res);
  res.status(204).end();
});

accounts.patch('/hospital', requireRole('hospital'), async (req, res) => {
  const hospital = await Hospital.findById(req.user.hospital);
  hospital.set(parse(z.object({ ...hospitalFields, facilities: z.array(z.string().trim().min(1).max(80)).max(20) }).partial(), req.body));
  if (hospital.isModified('registrationNumber') || hospital.isModified('name') || hospital.status === 'rejected') {
    hospital.status = 'pending';
    hospital.statusNote = undefined;
  }
  await hospital.save().catch(duplicate);
  res.json({ hospital: view.fullHospital(hospital) });
});
