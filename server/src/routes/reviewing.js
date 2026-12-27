// Checking hospitals and doctors before patients can see them. MediBridge admins check
// hospitals and independent doctors; an approved hospital checks its own doctors.
import { Router } from 'express';
import { z } from 'zod';
import { Appointment, Article, Hospital, User } from '../models.js';
import { HttpError, f, notFound, objectId, parse } from '../http.js';
import { requireRole } from '../auth.js';
import { notify } from '../realtime.js';
import * as view from '../views.js';

export const reviewing = Router();

const decision = z.object({ status: z.enum(['approved', 'rejected']), note: f.optional(500) })
  .refine((d) => d.status === 'approved' || d.note, { path: ['note'], message: 'Say what needs fixing, so they can try again.' });

async function decideDoctor(filter, body) {
  const { status, note } = parse(decision, body);
  const doctor = await User.findOneAndUpdate(
    { ...filter, role: 'doctor', deletedAt: null },
    { 'doctor.status': status, 'doctor.statusNote': note },
    { returnDocument: 'after' },
  ).populate('hospital');
  if (!doctor) throw notFound('doctor');
  notify(doctor._id, { kind: 'review', text: status === 'approved' ? 'You are approved. Patients can now book you.' : 'Your application needs a change.' });
  return view.doctorForReview(doctor);
}

reviewing.get('/hospital/doctors', requireRole('hospital'), async (req, res) => {
  const doctors = await User.find({ role: 'doctor', hospital: req.user.hospital, deletedAt: null }).sort({ createdAt: -1 }).populate('hospital');
  res.json({ doctors: doctors.map(view.doctorForReview) });
});

reviewing.post('/hospital/doctors/:id/decision', requireRole('hospital'), async (req, res) => {
  const hospital = await Hospital.findById(req.user.hospital);
  if (hospital.status !== 'approved') throw new HttpError(403, 'Your hospital must be approved before it can approve doctors.');
  res.json({ doctor: await decideDoctor({ _id: objectId(req.params.id, 'doctor'), hospital: hospital._id }, req.body) });
});

reviewing.use('/admin', requireRole('admin'));

reviewing.get('/admin/overview', async (req, res) => {
  const [hospitals, doctors, patients, approvedDoctors, approvedHospitals, appointments, articles] = await Promise.all([
    Hospital.find({ status: 'pending' }).sort({ updatedAt: 1 }).limit(100),
    User.find({ role: 'doctor', 'doctor.status': 'pending', hospital: null, deletedAt: null }).sort({ updatedAt: 1 }).limit(100),
    User.countDocuments({ role: 'patient' }),
    User.countDocuments({ role: 'doctor', 'doctor.status': 'approved' }),
    Hospital.countDocuments({ status: 'approved' }),
    Appointment.countDocuments(),
    Article.countDocuments({ status: 'published' }),
  ]);
  res.json({
    hospitals: hospitals.map(view.fullHospital),
    doctors: doctors.map(view.doctorForReview),
    totals: { patients, doctors: approvedDoctors, hospitals: approvedHospitals, appointments, articles },
  });
});

reviewing.post('/admin/doctors/:id/decision', async (req, res) => {
  res.json({ doctor: await decideDoctor({ _id: objectId(req.params.id, 'doctor') }, req.body) });
});

reviewing.post('/admin/hospitals/:id/decision', async (req, res) => {
  const { status, note } = parse(decision, req.body);
  const hospital = await Hospital.findByIdAndUpdate(objectId(req.params.id, 'hospital'), { status, statusNote: note }, { returnDocument: 'after' });
  if (!hospital) throw notFound('hospital');
  // A hospital that loses approval can no longer vouch for its doctors.
  if (status === 'rejected') await User.updateMany({ hospital: hospital._id, 'doctor.status': 'approved' }, { 'doctor.status': 'pending' });
  const owners = await User.find({ role: 'hospital', hospital: hospital._id }).distinct('_id');
  for (const id of owners) notify(id, { kind: 'review', text: status === 'approved' ? 'Your hospital is approved.' : 'Your hospital application needs a change.' });
  res.json({ hospital: view.fullHospital(hospital) });
});
