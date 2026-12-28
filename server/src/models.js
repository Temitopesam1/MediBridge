import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const ref = (name, extra = {}) => ({ type: Schema.Types.ObjectId, ref: name, ...extra });
const REVIEW_STATUS = ['pending', 'approved', 'rejected'];

const hospitalSchema = new Schema({
  name: { type: String, required: true },
  registrationNumber: { type: String, required: true, unique: true },
  type: String,
  address: String,
  city: String,
  country: String,
  phone: String,
  website: String,
  about: String,
  facilities: [String],
  status: { type: String, enum: REVIEW_STATUS, default: 'pending', index: true },
  statusNote: String,
}, { timestamps: true });

const userSchema = new Schema({
  role: { type: String, enum: ['patient', 'doctor', 'hospital', 'admin'], required: true },
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  passwordHash: { type: String, required: true, select: false },
  phone: String,
  hospital: ref('Hospital'),
  // How this person prefers to communicate. Shown to the other side of a consultation.
  communication: [String],
  patient: {
    dateOfBirth: String,
    conditions: [String],
    allergies: [String],
    emergencyContact: { name: String, relationship: String, phone: String },
    goals: [{ title: String, done: { type: Boolean, default: false } }],
  },
  doctor: {
    specialty: String,
    licenseNumber: String,
    status: { type: String, enum: REVIEW_STATUS },
    statusNote: String,
    bio: String,
    education: String,
    experienceYears: Number,
    fee: Number,
    currency: String,
    languages: [String],
    modes: [String],
    timezone: String,
    availability: [{ _id: false, day: Number, from: String, to: String }],
    ratingAverage: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
  },
  deletedAt: Date,
}, { timestamps: true });
userSchema.index({ 'doctor.licenseNumber': 1 }, {
  unique: true, partialFilterExpression: { 'doctor.licenseNumber': { $type: 'string' } },
});
userSchema.index({ role: 1, 'doctor.status': 1, 'doctor.specialty': 1 });

const sessionSchema = new Schema({
  tokenHash: { type: String, unique: true },
  user: ref('User', { index: true }),
  expiresAt: { type: Date, index: { expireAfterSeconds: 0 } },
});

const appointmentSchema = new Schema({
  patient: ref('User', { required: true, index: true }),
  doctor: ref('User', { required: true, index: true }),
  startsAt: { type: Date, required: true },
  minutes: { type: Number, default: 30 },
  mode: { type: String, enum: ['video', 'chat', 'in-person'], required: true },
  reason: String,
  status: {
    type: String,
    enum: ['requested', 'confirmed', 'declined', 'cancelled', 'completed'],
    default: 'requested',
  },
  // True while the appointment holds its time slot; backs the unique indexes below.
  active: { type: Boolean, default: true },
  reviewed: { type: Boolean, default: false },
}, { timestamps: true });
appointmentSchema.index({ doctor: 1, startsAt: 1 }, { unique: true, partialFilterExpression: { active: true } });
appointmentSchema.index({ patient: 1, startsAt: 1 }, { unique: true, partialFilterExpression: { active: true } });

const visitNoteSchema = new Schema({
  appointment: ref('Appointment', { unique: true }),
  patient: ref('User', { index: true }),
  doctor: ref('User'),
  symptoms: String,
  diagnosis: String,
  advice: String,
}, { timestamps: true });

const reviewSchema = new Schema({
  appointment: ref('Appointment', { unique: true }),
  doctor: ref('User', { index: true }),
  patient: ref('User'),
  rating: { type: Number, min: 1, max: 5 },
  comment: String,
}, { timestamps: true });

const conversationSchema = new Schema({
  patient: ref('User', { required: true }),
  doctor: ref('User', { required: true, index: true }),
  lastMessageAt: { type: Date, default: Date.now },
  lastMessageText: String,
}, { timestamps: true });
conversationSchema.index({ patient: 1, doctor: 1 }, { unique: true });

const messageSchema = new Schema({
  conversation: ref('Conversation', { required: true }),
  sender: ref('User', { required: true }),
  kind: { type: String, enum: ['text', 'file', 'call'], default: 'text' },
  text: String,
  file: { id: Schema.Types.ObjectId, name: String, type: { type: String }, description: String },
  readAt: Date,
}, { timestamps: true });
messageSchema.index({ conversation: 1, _id: -1 });

const attachmentSchema = new Schema({
  conversation: ref('Conversation', { required: true, index: true }),
  name: String,
  contentType: String,
  data: Buffer,
}, { timestamps: true });

const medicationSchema = new Schema({
  patient: ref('User', { required: true, index: true }),
  prescribedBy: ref('User'),
  name: { type: String, required: true },
  dose: { type: String, required: true },
  form: String,
  instructions: String,
  asNeeded: { type: Boolean, default: false },
  times: [String],
  days: [Number], // Empty means every day. 0 is Sunday.
  startDate: { type: String, required: true },
  endDate: String,
  unitsPerDose: { type: Number, default: 1 },
  unitsLeft: Number,
  archived: { type: Boolean, default: false },
}, { timestamps: true });

// Dates and times here are the patient's own calendar and clock, not UTC, so a
// "08:00" tablet stays an 08:00 tablet when they travel.
const doseSchema = new Schema({
  medication: ref('Medication', { required: true }),
  patient: ref('User', { required: true }),
  date: { type: String, required: true },
  time: { type: String, required: true },
  status: { type: String, enum: ['taken', 'skipped'], required: true },
}, { timestamps: true });
doseSchema.index({ medication: 1, date: 1, time: 1 }, { unique: true });
doseSchema.index({ patient: 1, date: 1 });

const articleSchema = new Schema({
  title: { type: String, required: true },
  summary: { type: String, required: true },
  body: { type: String, required: true },
  category: { type: String, required: true, index: true },
  sources: [String],
  author: ref('User', { required: true, index: true }),
  status: { type: String, enum: ['draft', 'published'], default: 'draft' },
  publishedAt: Date,
}, { timestamps: true });

export const Hospital = model('Hospital', hospitalSchema);
export const User = model('User', userSchema);
export const Session = model('Session', sessionSchema);
export const Appointment = model('Appointment', appointmentSchema);
export const VisitNote = model('VisitNote', visitNoteSchema);
export const Review = model('Review', reviewSchema);
export const Conversation = model('Conversation', conversationSchema);
export const Message = model('Message', messageSchema);
export const Attachment = model('Attachment', attachmentSchema);
export const Medication = model('Medication', medicationSchema);
export const Dose = model('Dose', doseSchema);
export const Article = model('Article', articleSchema);
