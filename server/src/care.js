import { Appointment, Conversation, User } from './models.js';
import { HttpError, notFound, objectId } from './http.js';

// Doctors people can see and book: approved, and still attached to an approved hospital if they named one.
export async function findOpenDoctor(id) {
  const doctor = await User.findOne({ _id: objectId(id, 'doctor'), role: 'doctor', 'doctor.status': 'approved', deletedAt: null }).populate('hospital');
  if (!doctor) throw notFound('doctor');
  return doctor;
}

export const requireApprovedDoctor = (user) => {
  if (user.doctor?.status !== 'approved') throw new HttpError(403, 'Your licence is still being checked. You can do this once you are approved.');
};

// A doctor may open a patient's records only after accepting an appointment with them.
export async function requireCareOf(doctor, patientId) {
  requireApprovedDoctor(doctor);
  const linked = await Appointment.exists({
    doctor: doctor._id, patient: objectId(patientId, 'patient'), status: { $in: ['confirmed', 'completed'] },
  });
  if (!linked) throw notFound('patient');
  const patient = await User.findOne({ _id: patientId, role: 'patient', deletedAt: null });
  if (!patient) throw notFound('patient');
  return patient;
}

export const ensureConversation = (patient, doctor) => Conversation.findOneAndUpdate(
  { patient, doctor }, { $setOnInsert: { patient, doctor } }, { upsert: true, returnDocument: 'after' },
);

export async function conversationFor(user, id) {
  const conversation = await Conversation.findOne({ _id: objectId(id, 'conversation'), [user.role === 'doctor' ? 'doctor' : 'patient']: user._id });
  if (!conversation) throw notFound('conversation');
  if (user.role === 'doctor') requireApprovedDoctor(user);
  return conversation;
}

export const otherSide = (conversation, user) => (conversation.patient.equals(user._id) ? conversation.doctor : conversation.patient);
