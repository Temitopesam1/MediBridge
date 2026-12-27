import { Router } from 'express';
import { z } from 'zod';
import { Appointment, Conversation, Review, User, VisitNote } from '../models.js';
import { HttpError, f, notFound, objectId, parse } from '../http.js';
import { requireRole } from '../auth.js';
import { ensureConversation, findOpenDoctor, requireApprovedDoctor, requireCareOf } from '../care.js';
import { slotsFor } from '../slots.js';
import { notify } from '../realtime.js';
import * as view from '../views.js';

export const appointments = Router();
const people = [{ path: 'patient' }, { path: 'doctor', populate: 'hospital' }];

appointments.get('/appointments', requireRole('patient', 'doctor'), async (req, res) => {
  const mine = { [req.user.role]: req.user._id };
  const horizon = new Date(Date.now() - 60 * 60 * 1000);
  const open = { $in: ['requested', 'confirmed'] };
  const [upcoming, past] = await Promise.all([
    Appointment.find({ ...mine, status: open, startsAt: { $gte: horizon } }).sort({ startsAt: 1 }).limit(200).populate(people),
    Appointment.find({ ...mine, $or: [{ status: { $not: open } }, { startsAt: { $lt: horizon } }] }).sort({ startsAt: -1 }).limit(100).populate(people),
  ]);
  const chats = await Conversation.find(mine);
  const chatWith = new Map(chats.map((c) => [`${c.patient}|${c.doctor}`, c.id]));
  const show = (a) => ({ ...view.appointment(a), conversationId: chatWith.get(`${a.patient?._id}|${a.doctor?._id}`) });
  res.json({ upcoming: upcoming.map(show), past: past.map(show) });
});

appointments.post('/appointments', requireRole('patient'), async (req, res) => {
  const body = parse(z.object({
    doctorId: z.string({ error: 'Choose a doctor.' }),
    startsAt: z.iso.datetime({ error: 'Choose a time.' }),
    mode: z.enum(['video', 'chat', 'in-person'], { error: 'Choose how you want to talk.' }),
    reason: f.optional(1000),
  }), req.body);
  const doctor = await findOpenDoctor(body.doctorId);
  const startsAt = new Date(body.startsAt);
  if (!doctor.doctor.modes.includes(body.mode)) throw new HttpError(400, 'This doctor does not offer that kind of visit.', { mode: 'Choose another way to talk.' });
  if (!slotsFor(doctor.doctor).includes(startsAt.toISOString())) throw new HttpError(409, 'That time is not available. Please choose another.', { startsAt: 'Choose another time.' });
  let appointment;
  try {
    appointment = await Appointment.create({ patient: req.user._id, doctor: doctor._id, startsAt, mode: body.mode, reason: body.reason });
  } catch (err) {
    if (err.code !== 11000) throw err;
    const own = 'patient' in (err.keyPattern ?? {});
    throw new HttpError(409, own ? 'You already have a visit at that time.' : 'Someone just booked that time. Please choose another.', { startsAt: 'Choose another time.' });
  }
  await ensureConversation(req.user._id, doctor._id);
  notify(doctor._id, { kind: 'appointment', text: `${req.user.name} asked for a visit.` });
  res.status(201).json({ appointment: view.appointment(await appointment.populate(people)) });
});

// Which changes each side may make, and from which state.
const MOVES = {
  patient: { cancelled: ['requested', 'confirmed'] },
  doctor: { confirmed: ['requested'], declined: ['requested'], cancelled: ['confirmed'] },
};
const NEWS = { confirmed: 'confirmed your visit', declined: "can't make that time", cancelled: 'cancelled the visit' };

appointments.patch('/appointments/:id', requireRole('patient', 'doctor'), async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['confirmed', 'declined', 'cancelled']) }), req.body);
  const from = MOVES[req.user.role][status];
  if (!from) throw new HttpError(403, "Your account can't do that.");
  if (req.user.role === 'doctor') requireApprovedDoctor(req.user);
  const mine = { _id: objectId(req.params.id, 'visit'), [req.user.role]: req.user._id };
  const appointment = await Appointment.findOneAndUpdate(
    { ...mine, status: { $in: from } }, { status, active: status === 'confirmed' }, { returnDocument: 'after' },
  ).populate(people);
  if (!appointment) {
    if (await Appointment.exists(mine)) throw new HttpError(409, 'This visit has already changed. Refresh to see the latest.');
    throw notFound('visit');
  }
  const other = req.user.role === 'patient' ? appointment.doctor : appointment.patient;
  notify(other._id, { kind: 'appointment', text: `${req.user.name} ${NEWS[status]}.` });
  res.json({ appointment: view.appointment(appointment) });
});

// Finishing a visit writes its notes into the patient's record.
appointments.post('/appointments/:id/complete', requireRole('doctor'), async (req, res) => {
  requireApprovedDoctor(req.user);
  const notes = parse(z.object({ symptoms: f.text(2000, 'the symptoms'), diagnosis: f.text(2000, 'your assessment'), advice: f.text(4000, 'your advice') }), req.body);
  const mine = { _id: objectId(req.params.id, 'visit'), doctor: req.user._id };
  const appointment = await Appointment.findOne(mine).populate(people);
  if (!appointment) throw notFound('visit');
  if (!['confirmed', 'completed'].includes(appointment.status)) throw new HttpError(409, 'Confirm the visit before finishing it.');
  if (appointment.startsAt > new Date(Date.now() + 15 * 60_000)) throw new HttpError(409, "This visit hasn't started yet.");
  const note = await VisitNote.findOneAndUpdate(
    { appointment: appointment._id },
    { ...notes, patient: appointment.patient._id, doctor: req.user._id },
    { upsert: true, returnDocument: 'after' },
  );
  appointment.status = 'completed';
  await appointment.save();
  notify(appointment.patient._id, { kind: 'appointment', text: `${req.user.name} added notes from your visit.` });
  res.json({ appointment: view.appointment(appointment), note: { id: note.id, ...notes } });
});

appointments.post('/appointments/:id/review', requireRole('patient'), async (req, res) => {
  const body = parse(z.object({ rating: z.int({ error: 'Choose a rating.' }).min(1).max(5), comment: f.optional(1000) }), req.body);
  const appointment = await Appointment.findOne({ _id: objectId(req.params.id, 'visit'), patient: req.user._id, status: 'completed' });
  if (!appointment) throw notFound('finished visit');
  await Review.findOneAndUpdate({ appointment: appointment._id }, { ...body, patient: req.user._id, doctor: appointment.doctor }, { upsert: true });
  appointment.reviewed = true;
  await appointment.save();
  const [stats] = await Review.aggregate([{ $match: { doctor: appointment.doctor } }, { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }]);
  await User.updateOne({ _id: appointment.doctor }, { 'doctor.ratingAverage': Math.round(stats.avg * 10) / 10, 'doctor.ratingCount': stats.n });
  res.status(201).json({ ok: true });
});

const noteView = (n) => ({ id: n.id, createdAt: n.createdAt, symptoms: n.symptoms, diagnosis: n.diagnosis, advice: n.advice, doctor: n.doctor && view.publicDoctor(n.doctor) });

appointments.get('/visit-notes', requireRole('patient'), async (req, res) => {
  const notes = await VisitNote.find({ patient: req.user._id }).sort({ _id: -1 }).populate('doctor');
  res.json({ notes: notes.map(noteView) });
});

appointments.get('/patients', requireRole('doctor'), async (req, res) => {
  requireApprovedDoctor(req.user);
  const ids = await Appointment.distinct('patient', { doctor: req.user._id, status: { $in: ['confirmed', 'completed'] } });
  const patients = await User.find({ _id: { $in: ids }, deletedAt: null }).sort({ name: 1 });
  res.json({ patients: patients.map(view.patientSummary) });
});

appointments.get('/patients/:id', requireRole('doctor'), async (req, res) => {
  const patient = await requireCareOf(req.user, req.params.id);
  const [notes, chat] = await Promise.all([
    VisitNote.find({ patient: patient._id }).sort({ _id: -1 }).populate('doctor'),
    Conversation.findOne({ patient: patient._id, doctor: req.user._id }),
  ]);
  res.json({ patient: view.patientRecord(patient), notes: notes.map(noteView), conversationId: chat?.id });
});
