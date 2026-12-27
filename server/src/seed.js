// Fills an empty database with made-up people so you can try every part of the app.
import { connect, disconnect } from './db.js';
import { hashPassword } from './auth.js';
import { deliver } from './realtime.js';
import { ensureConversation } from './care.js';
import { slotsFor } from './slots.js';
import { Appointment, Article, Dose, Hospital, Medication, Review, User, VisitNote } from './models.js';
import { ARTICLES } from './seed-articles.js';

const PASSWORD = 'medibridge-demo';

export async function seed() {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo accounts share a public password, so they are never added in production.');
  if (await User.estimatedDocumentCount()) throw new Error('This database already has accounts. Point MONGODB_URI at an empty one.');
  const passwordHash = await hashPassword(PASSWORD);

  const [lagoon, hillside, newHospital] = await Hospital.create([
    { name: 'Lagoon View Hospital', registrationNumber: 'DEMO-H-001', type: 'General hospital', address: '14 Marina Road', city: 'Lagos', country: 'Nigeria', phone: '+234 000 000 0001', about: 'A general hospital with a day clinic, maternity ward and heart unit.', facilities: ['Step-free access', 'Sign language interpreter', 'Hearing loop', 'Large-print documents'], status: 'approved' },
    { name: 'Hillside Family Clinic', registrationNumber: 'DEMO-H-002', type: 'Clinic', address: '3 Garden Close', city: 'Ibadan', country: 'Nigeria', phone: '+234 000 000 0002', about: 'Everyday care for the whole family.', facilities: ['Step-free access', 'Quiet waiting room'], status: 'approved' },
    { name: 'Riverside Eye Centre', registrationNumber: 'DEMO-H-003', type: 'Specialist centre', address: '8 River Street', city: 'Abuja', country: 'Nigeria', phone: '+234 000 000 0003', about: 'Eye care and low-vision support.', facilities: ['Braille signs', 'Step-free access'], status: 'pending' },
  ]);

  const weekdays = [1, 2, 3, 4, 5];
  const hours = (from, to, days = weekdays) => days.map((day) => ({ day, from, to }));
  const doctor = (email, name, hospital, communication, details, status = 'approved') => ({
    role: 'doctor', email: `${email}@demo.medibridge.example`, name, hospital, communication, passwordHash, phone: '+234 000 000 0000',
    doctor: { status, currency: 'NGN', timezone: 'Africa/Lagos', modes: ['video', 'chat', 'in-person'], languages: ['English'], ...details },
  });
  const [amara, tunde, , , , , admin, , , ada] = await User.create([
    doctor('amara', 'Dr Amara Nwosu', lagoon, ['Live captions', 'Sign language', 'Written summaries'], { specialty: 'Heart', licenseNumber: 'DEMO-L-001', experienceYears: 14, fee: 15000, languages: ['English', 'Igbo'], education: 'MBBS, Fellowship in Cardiology', bio: 'I look after people with high blood pressure and heart conditions. I explain every test in plain words and send written notes after each visit.', availability: hours('08:00', '18:00', [0, 1, 2, 3, 4, 5, 6]) }),
    doctor('tunde', 'Dr Tunde Bakare', hillside, ['Live captions', 'Slower pace', 'Large print'], { specialty: 'Family medicine', licenseNumber: 'DEMO-L-002', experienceYears: 9, fee: 8000, languages: ['English', 'Yoruba'], education: 'MBBS, Family Medicine', bio: 'Your first stop for anything that worries you. I take my time, and I am happy to include a family member in the visit.', availability: hours('09:00', '17:00') }),
    doctor('halima', 'Dr Halima Sani', lagoon, ['Live captions', 'Text only'], { specialty: 'Children', licenseNumber: 'DEMO-L-003', experienceYears: 11, fee: 12000, languages: ['English', 'Hausa'], education: 'MBBS, Paediatrics', bio: 'Caring for babies, children and teenagers, and for the grown-ups who worry about them.', availability: hours('10:00', '16:00') }),
    doctor('kemi', 'Dr Kemi Adeyemi', hillside, ['Text only', 'Slower pace'], { specialty: 'Mental health', licenseNumber: 'DEMO-L-004', experienceYears: 7, fee: 10000, languages: ['English', 'Yoruba'], modes: ['video', 'chat'], education: 'MBBS, Psychiatry', bio: 'A calm, private space to talk or type about sleep, worry, grief and low mood.', availability: hours('12:00', '20:00') }),
    doctor('david', 'Dr David Etim', undefined, ['Large print', 'Audio description'], { specialty: 'Eyes', licenseNumber: 'DEMO-L-005', experienceYears: 18, fee: 14000, languages: ['English', 'Efik'], education: 'MBBS, Ophthalmology', bio: 'Eye health and low-vision care. I describe everything I see and do as we go.', availability: hours('09:00', '15:00') }),
    doctor('ngozi', 'Dr Ngozi Eze', lagoon, ['Live captions'], { specialty: 'Diabetes', licenseNumber: 'DEMO-L-006', experienceYears: 5, fee: 9000, education: 'MBBS, Endocrinology', bio: 'Practical help with diabetes and thyroid conditions.', availability: hours('09:00', '14:00') }, 'pending'),
    { role: 'admin', name: 'Demo admin', email: 'admin@demo.medibridge.example', passwordHash },
    { role: 'hospital', name: 'Lagoon View office', email: 'hospital@demo.medibridge.example', passwordHash, hospital: lagoon },
    { role: 'hospital', name: 'Riverside office', email: 'riverside@demo.medibridge.example', passwordHash, hospital: newHospital },
    { role: 'patient', name: 'Ada Johnson', email: 'patient@demo.medibridge.example', passwordHash, communication: ['Live captions', 'Large print'], patient: { dateOfBirth: '1954-03-12', conditions: ['High blood pressure'], allergies: ['Penicillin'], emergencyContact: { name: 'Bola Johnson', relationship: 'Daughter', phone: '+234 000 000 0009' }, goals: [{ title: 'Walk for 30 minutes, five days a week' }, { title: 'Check my blood pressure every morning', done: true }] } },
  ], { ordered: true });

  const slots = slotsFor(amara.doctor, 14).map((s) => new Date(s));
  const daysAgo = (n) => new Date(Date.now() - n * 86_400_000);
  const [, , past] = await Appointment.create([
    { patient: ada, doctor: amara, startsAt: slots[2], mode: 'video', reason: 'Follow-up on my blood pressure', status: 'confirmed' },
    { patient: ada, doctor: tunde, startsAt: new Date(slotsFor(tunde.doctor, 14)[20]), mode: 'chat', reason: 'Trouble sleeping', status: 'requested' },
    { patient: ada, doctor: amara, startsAt: daysAgo(21), mode: 'video', reason: 'Headaches in the morning', status: 'completed', reviewed: true },
  ], { ordered: true });
  await VisitNote.create({ appointment: past, patient: ada, doctor: amara, symptoms: 'Morning headaches for two weeks. Home readings around 152 over 94.', diagnosis: 'High blood pressure, not yet controlled.', advice: 'Take amlodipine 5 mg every morning. Record your blood pressure daily and bring the readings to our next visit.' });
  await Review.create({ appointment: past, doctor: amara, patient: ada, rating: 5, comment: 'The captions were clear and she waited for me to finish reading before moving on.' });
  await User.updateOne({ _id: amara._id }, { 'doctor.ratingAverage': 5, 'doctor.ratingCount': 1 });

  const chat = await ensureConversation(ada._id, amara._id);
  await ensureConversation(ada._id, tunde._id);
  await deliver(chat, { sender: amara._id, text: 'Good morning Ada. How have your readings been this week?' });
  await deliver(chat, { sender: ada._id, text: 'Much better, doctor. This morning it was 134 over 84.' });
  await deliver(chat, { sender: amara._id, text: 'That is good progress. Keep taking the amlodipine each morning, and we will go through your readings on our video visit.' });

  const today = new Date().toISOString().slice(0, 10);
  const day = (n) => new Date(Date.parse(today) - n * 86_400_000).toISOString().slice(0, 10);
  const [amlodipine, vitaminD, drops] = await Medication.create([
    { patient: ada, prescribedBy: amara, name: 'Amlodipine', dose: '5 mg', form: 'Tablet', instructions: 'With water, at the same time each day', times: ['08:00'], startDate: day(21), unitsLeft: 9 },
    { patient: ada, name: 'Vitamin D', dose: '1 tablet', form: 'Tablet', instructions: 'With food', times: ['13:00'], startDate: day(30), unitsLeft: 42 },
    { patient: ada, name: 'Eye drops', dose: '1 drop in each eye', form: 'Drops', instructions: 'Wash your hands first', times: ['09:00', '21:00'], startDate: day(10) },
  ], { ordered: true });
  await Dose.create([1, 2, 3, 4, 5, 6].flatMap((n) => [
    { medication: amlodipine, patient: ada, date: day(n), time: '08:00', status: 'taken' },
    { medication: drops, patient: ada, date: day(n), time: '09:00', status: 'taken' },
    ...(n % 2 ? [{ medication: drops, patient: ada, date: day(n), time: '21:00', status: 'taken' }] : []),
    ...(n === 3 ? [] : [{ medication: vitaminD, patient: ada, date: day(n), time: '13:00', status: 'taken' }]),
  ]));

  const authors = [amara, tunde, admin, tunde, amara, tunde];
  await Article.create(ARTICLES.map((a, i) => ({ ...a, author: authors[i], status: 'published', publishedAt: daysAgo(i * 4 + 1) })));
}

if (import.meta.filename === process.argv[1]) {
  await connect();
  try {
    await seed();
    console.log(`Demo data added. Sign in with any of these and the password "${PASSWORD}":
  patient@demo.medibridge.example    a patient
  amara@demo.medibridge.example      an approved doctor
  hospital@demo.medibridge.example   a hospital, with a doctor waiting for approval
  admin@demo.medibridge.example      a MediBridge admin, with a hospital waiting for approval`);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
  await disconnect();
}
