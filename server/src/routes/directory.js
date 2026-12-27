import { Router } from 'express';
import { z } from 'zod';
import { Appointment, Hospital, Review, User } from '../models.js';
import { escapeRegex, notFound, objectId, parse } from '../http.js';
import { findOpenDoctor } from '../care.js';
import { slotsFor } from '../slots.js';
import * as view from '../views.js';

export const directory = Router();

const search = z.object({
  q: z.string().trim().max(80).optional(),
  specialty: z.string().max(80).optional(),
  mode: z.enum(['video', 'chat', 'in-person']).optional(),
  support: z.string().max(80).optional(),
  hospital: z.string().optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
const PAGE = 24;

directory.get('/doctors', async (req, res) => {
  const { q, specialty, mode, support, hospital, page } = parse(search, req.query);
  const open = { role: 'doctor', 'doctor.status': 'approved', deletedAt: null };
  const filter = { ...open };
  if (specialty) filter['doctor.specialty'] = specialty;
  if (mode) filter['doctor.modes'] = mode;
  if (support) filter.communication = support;
  if (hospital) filter.hospital = objectId(hospital, 'hospital');
  if (q) {
    const match = new RegExp(escapeRegex(q), 'i');
    const hospitals = await Hospital.find({ status: 'approved', $or: [{ name: match }, { city: match }] }).distinct('_id');
    filter.$or = [{ name: match }, { 'doctor.specialty': match }, { 'doctor.languages': match }, { hospital: { $in: hospitals } }];
  }
  const [doctors, total, specialties] = await Promise.all([
    User.find(filter).sort({ 'doctor.ratingAverage': -1, _id: 1 }).skip((page - 1) * PAGE).limit(PAGE).populate('hospital'),
    User.countDocuments(filter),
    User.distinct('doctor.specialty', open),
  ]);
  res.json({ doctors: doctors.map(view.publicDoctor), total, pages: Math.ceil(total / PAGE), specialties: specialties.sort() });
});

directory.get('/doctors/:id', async (req, res) => {
  const doctor = await findOpenDoctor(req.params.id);
  const reviews = await Review.find({ doctor: doctor._id }).sort({ _id: -1 }).limit(20);
  res.json({
    doctor: view.publicDoctor(doctor),
    reviews: reviews.map((r) => ({ id: r.id, rating: r.rating, comment: r.comment, createdAt: r.createdAt })),
  });
});

directory.get('/doctors/:id/slots', async (req, res) => {
  const doctor = await findOpenDoctor(req.params.id);
  const taken = await Appointment.find({ doctor: doctor._id, active: true, startsAt: { $gt: new Date() } }).distinct('startsAt');
  const busy = new Set(taken.map((d) => d.toISOString()));
  res.json({ slots: slotsFor(doctor.doctor).filter((s) => !busy.has(s)) });
});

directory.get('/hospitals', async (req, res) => {
  const { q, page } = parse(search, req.query);
  const filter = { status: 'approved' };
  if (q) {
    const match = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: match }, { city: match }, { country: match }];
  }
  const [hospitals, total] = await Promise.all([
    Hospital.find(filter).sort({ name: 1 }).skip((page - 1) * PAGE).limit(PAGE), Hospital.countDocuments(filter),
  ]);
  const counts = await User.aggregate([
    { $match: { hospital: { $in: hospitals.map((h) => h._id) }, role: 'doctor', 'doctor.status': 'approved', deletedAt: null } },
    { $group: { _id: '$hospital', n: { $sum: 1 } } },
  ]);
  const doctors = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  res.json({ hospitals: hospitals.map((h) => ({ ...view.publicHospital(h), doctors: doctors[h.id] ?? 0 })), total, pages: Math.ceil(total / PAGE) });
});

directory.get('/hospitals/:id', async (req, res) => {
  const hospital = await Hospital.findOne({ _id: objectId(req.params.id, 'hospital'), status: 'approved' });
  if (!hospital) throw notFound('hospital');
  res.json({ hospital: view.publicHospital(hospital) });
});
