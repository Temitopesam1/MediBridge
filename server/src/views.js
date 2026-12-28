// What each kind of record looks like once it leaves the server. Nothing is sent
// that isn't listed here, so private fields can't leak through a populated query.
export const publicHospital = (h) => h && ({
  id: h.id, name: h.name, type: h.type, address: h.address, city: h.city, country: h.country,
  phone: h.phone, website: h.website, about: h.about, facilities: h.facilities,
});

export const fullHospital = (h) => h && ({
  ...publicHospital(h), registrationNumber: h.registrationNumber, status: h.status, statusNote: h.statusNote, createdAt: h.createdAt,
});

export const publicDoctor = (u) => {
  if (!u) return null;
  if (u.deletedAt) return { id: u.id, name: 'Former doctor', former: true, communication: [], languages: [], modes: [] };
  const { specialty, bio, education, experienceYears, fee, currency, languages, modes, ratingAverage, ratingCount } = u.doctor;
  return {
    id: u.id, name: u.name, communication: u.communication,
    hospital: u.populated('hospital') ? publicHospital(u.hospital) : undefined,
    specialty, bio, education, experienceYears, fee, currency, languages, modes, ratingAverage, ratingCount,
  };
};

export const doctorForReview = (u) => ({
  ...publicDoctor(u), email: u.email, phone: u.phone,
  licenseNumber: u.doctor.licenseNumber, status: u.doctor.status, statusNote: u.doctor.statusNote, createdAt: u.createdAt,
});

export const patientSummary = (u) => u && ({ id: u.id, name: u.name, communication: u.communication });

export const patientRecord = (u) => ({
  ...patientSummary(u),
  dateOfBirth: u.patient.dateOfBirth, conditions: u.patient.conditions, allergies: u.patient.allergies,
  emergencyContact: u.patient.emergencyContact,
});

export const me = (u) => ({
  id: u.id, role: u.role, name: u.name, email: u.email, phone: u.phone, communication: u.communication,
  hospital: u.populated('hospital') ? fullHospital(u.hospital) : undefined,
  patient: u.role === 'patient' ? u.patient : undefined,
  doctor: u.role === 'doctor' ? u.doctor : undefined,
});

export const appointment = (a) => ({
  id: a.id, startsAt: a.startsAt, minutes: a.minutes, mode: a.mode, reason: a.reason, status: a.status, reviewed: a.reviewed,
  patient: patientSummary(a.patient), doctor: publicDoctor(a.doctor),
});

export const message = (m) => ({
  id: m.id, conversation: String(m.conversation), sender: String(m.sender), kind: m.kind, text: m.text,
  file: m.file?.id ? { id: String(m.file.id), name: m.file.name, type: m.file.type, description: m.file.description } : undefined,
  readAt: m.readAt, createdAt: m.createdAt,
});

export const medication = (m) => ({
  id: m.id, name: m.name, dose: m.dose, form: m.form, instructions: m.instructions, asNeeded: m.asNeeded,
  times: m.times, days: m.days, startDate: m.startDate, endDate: m.endDate, unitsPerDose: m.unitsPerDose, unitsLeft: m.unitsLeft,
  prescribedBy: m.prescribedBy ? { id: String(m.prescribedBy._id ?? m.prescribedBy), name: m.prescribedBy.name } : null,
});

export const article = (a, { full = false } = {}) => ({
  id: a.id, title: a.title, summary: a.summary, category: a.category, status: a.status, publishedAt: a.publishedAt, updatedAt: a.updatedAt,
  minutes: Math.max(1, Math.round(a.body.split(/\s+/).length / 200)),
  author: a.author?.name && {
    id: a.author.id, role: a.author.role, name: a.author.deletedAt ? 'Former contributor' : a.author.name, specialty: a.author.doctor?.specialty,
  },
  ...(full && { body: a.body, sources: a.sources }),
});
