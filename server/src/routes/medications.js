import { Router } from 'express';
import { z } from 'zod';
import { Dose, Medication } from '../models.js';
import { HttpError, f, notFound, objectId, parse } from '../http.js';
import { requireRole } from '../auth.js';
import { requireCareOf } from '../care.js';
import { notify } from '../realtime.js';
import * as view from '../views.js';

export const medications = Router();

const fields = z.object({
  name: f.text(120, 'the medicine name'),
  dose: f.text(80, 'the dose, such as 500 mg'),
  form: f.optional(40),
  instructions: f.optional(500),
  asNeeded: z.boolean().default(false),
  times: z.array(f.time).max(12).default([]).transform((t) => [...new Set(t)].sort()),
  days: z.array(z.int().min(0).max(6)).max(7).default([]).transform((d) => [...new Set(d)].sort()),
  startDate: f.date,
  endDate: z.union([f.date, z.literal('')]).nullish().transform((d) => d || undefined),
  unitsPerDose: z.number().positive().max(100).default(1),
  unitsLeft: z.number().min(0).max(100_000).nullish().transform((n) => n ?? undefined),
});
const complete = (schema) => schema
  .refine((m) => m.asNeeded || m.times.length, { path: ['times'], message: 'Add at least one time to take it.' })
  .refine((m) => !m.endDate || m.endDate >= m.startDate, { path: ['endDate'], message: 'The last day must be after the first day.' });
const medicationInput = complete(fields);

const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const isDue = (m, date) => !m.asNeeded && date >= m.startDate && (!m.endDate || date <= m.endDate) && (!m.days.length || m.days.includes(weekday(date)));

export async function week(patientId, to) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(to, i - 6));
  const [meds, doses] = await Promise.all([
    Medication.find({ patient: patientId, archived: false }),
    Dose.find({ patient: patientId, date: { $gte: days[0], $lte: to }, status: 'taken' }),
  ]);
  const taken = new Set(doses.map((d) => `${d.medication}|${d.date}|${d.time}`));
  return days.map((date) => {
    const due = meds.filter((m) => isDue(m, date)).flatMap((m) => m.times.map((t) => `${m.id}|${date}|${t}`));
    return { date, due: due.length, taken: due.filter((k) => taken.has(k)).length };
  });
}

medications.use('/medications', requireRole('patient'));

medications.get('/medications', async (req, res) => {
  const { date } = parse(z.object({ date: f.date }), req.query);
  const [meds, doses, history] = await Promise.all([
    Medication.find({ patient: req.user._id, archived: false }).sort({ name: 1 }).populate('prescribedBy'),
    Dose.find({ patient: req.user._id, date }),
    week(req.user._id, date),
  ]);
  const status = new Map(doses.map((d) => [`${d.medication}|${d.time}`, d.status]));
  const today = meds.filter((m) => isDue(m, date))
    .flatMap((m) => m.times.map((time) => ({ medicationId: m.id, time, status: status.get(`${m.id}|${time}`) ?? null })))
    .sort((a, b) => a.time.localeCompare(b.time));
  const extra = doses.filter((d) => meds.some((m) => m._id.equals(d.medication) && m.asNeeded))
    .map((d) => ({ medicationId: String(d.medication), time: d.time, status: d.status }));
  res.json({ medications: meds.map(view.medication), today, extra, week: history });
});

medications.post('/medications', async (req, res) => {
  const medication = await Medication.create({ ...parse(medicationInput, req.body), patient: req.user._id });
  res.status(201).json({ medication: view.medication(medication) });
});

const own = async (req) => {
  const medication = await Medication.findOne({ _id: objectId(req.params.id, 'medicine'), patient: req.user._id, archived: false }).populate('prescribedBy');
  if (!medication) throw notFound('medicine');
  return medication;
};

medications.put('/medications/:id', async (req, res) => {
  const medication = await own(req);
  const body = parse(medicationInput, req.body);
  // Patients can fit a prescription around their day, but not change what was prescribed.
  if (medication.prescribedBy) {
    if (body.name !== medication.name || body.dose !== medication.dose || body.asNeeded !== medication.asNeeded || (!body.asNeeded && body.times.length !== medication.times.length)) {
      throw new HttpError(403, 'Your doctor prescribed this. Message them to change the medicine, the dose or how often you take it.');
    }
    medication.set({ times: body.times, unitsLeft: body.unitsLeft });
  } else {
    medication.set({ ...body, endDate: body.endDate, unitsLeft: body.unitsLeft });
  }
  await medication.save();
  res.json({ medication: view.medication(medication) });
});

medications.delete('/medications/:id', async (req, res) => {
  const medication = await own(req);
  medication.archived = true;
  await medication.save();
  res.status(204).end();
});

medications.put('/medications/:id/doses', async (req, res) => {
  const medication = await own(req);
  const { date, time, status } = parse(z.object({ date: f.date, time: f.time, status: z.enum(['taken', 'skipped']).nullable() }), req.body);
  if (!medication.asNeeded && !(isDue(medication, date) && medication.times.includes(time))) throw new HttpError(400, 'This medicine is not due then.');
  const key = { medication: medication._id, date, time };
  const before = status
    ? await Dose.findOneAndUpdate(key, { ...key, patient: req.user._id, status }, { upsert: true, returnDocument: 'before' })
    : await Dose.findOneAndDelete(key);
  // Keep the count of what's left in step, including when a dose is undone.
  const change = (before?.status === 'taken' ? 1 : 0) - (status === 'taken' ? 1 : 0);
  let { unitsLeft } = medication;
  if (change && unitsLeft != null) {
    const updated = await Medication.findOneAndUpdate(
      { _id: medication._id },
      [{ $set: { unitsLeft: { $max: [0, { $add: ['$unitsLeft', change * medication.unitsPerDose] }] } } }],
      { returnDocument: 'after', updatePipeline: true },
    );
    unitsLeft = updated.unitsLeft;
  }
  res.json({ date, time, status, unitsLeft });
});

medications.get('/patients/:id/medications', requireRole('doctor'), async (req, res) => {
  const patient = await requireCareOf(req.user, req.params.id);
  const { date } = parse(z.object({ date: f.date }), req.query);
  const meds = await Medication.find({ patient: patient._id, archived: false }).sort({ name: 1 }).populate('prescribedBy');
  res.json({ medications: meds.map(view.medication), week: await week(patient._id, date) });
});

medications.post('/patients/:id/medications', requireRole('doctor'), async (req, res) => {
  const patient = await requireCareOf(req.user, req.params.id);
  const medication = await Medication.create({ ...parse(medicationInput, req.body), patient: patient._id, prescribedBy: req.user._id });
  notify(patient._id, { kind: 'medication', text: `${req.user.name} added ${medication.name} to your medicines.` });
  res.status(201).json({ medication: view.medication(await medication.populate('prescribedBy')) });
});

medications.delete('/patients/:id/medications/:medicationId', requireRole('doctor'), async (req, res) => {
  const patient = await requireCareOf(req.user, req.params.id);
  const medication = await Medication.findOneAndUpdate(
    { _id: objectId(req.params.medicationId, 'medicine'), patient: patient._id, prescribedBy: req.user._id, archived: false }, { archived: true },
  );
  if (!medication) throw notFound('medicine you prescribed');
  notify(patient._id, { kind: 'medication', text: `${req.user.name} stopped ${medication.name}.` });
  res.status(204).end();
});
