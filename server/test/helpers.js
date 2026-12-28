import http from 'node:http';
import { after, before } from 'node:test';
import mongoose from 'mongoose';
import request from 'supertest';
import { io as connectSocket } from 'socket.io-client';
import { connect, disconnect } from '../src/db.js';
import { createApp } from '../src/app.js';
import { attachRealtime } from '../src/realtime.js';
import { hashPassword } from '../src/auth.js';
import { User } from '../src/models.js';

export const PASSWORD = 'a-long-password';
const BASE = process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017';
let server;
let io;
let count = 0;

export function useServer(name) {
  before(async () => {
    const uri = new URL(BASE);
    uri.pathname = `/medibridge_test_${name}`;
    await connect(uri.href);
    await mongoose.connection.dropDatabase();
    await Promise.all(Object.values(mongoose.models).map((m) => m.createIndexes()));
    server = http.createServer(createApp({ loginLimit: 10_000 }));
    io = attachRealtime(server);
    await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  });
  after(async () => {
    await io.close();
    await mongoose.connection.dropDatabase();
    await disconnect();
  });
}

export const agent = () => request.agent(server);

export const DOCTOR = {
  specialty: 'Heart', fee: 5000, currency: 'NGN', languages: ['English'], modes: ['video', 'chat'], timezone: 'Africa/Lagos',
  availability: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, from: '09:00', to: '12:00' })),
};
export const HOSPITAL = { name: 'Test Hospital', address: '1 Road', city: 'Lagos', country: 'Nigeria', phone: '0800' };

export async function register(role, extra = {}) {
  count += 1;
  const a = agent();
  const body = { role, name: `${role} ${count}`, email: `${role}${count}@example.com`, password: PASSWORD, ...extra };
  if (role === 'patient') body.patient ??= { dateOfBirth: '1980-01-01' };
  if (role === 'doctor') body.doctor = { ...DOCTOR, licenseNumber: `L${count}`, ...extra.doctor };
  if (role === 'hospital') body.hospital = { ...HOSPITAL, registrationNumber: `R${count}`, ...extra.hospital };
  const res = await a.post('/api/auth/register').send(body);
  if (res.status !== 201) throw new Error(JSON.stringify(res.body));
  a.user = res.body.user;
  a.cookie = res.headers['set-cookie'][0].split(';')[0];
  return a;
}

export async function admin() {
  count += 1;
  const email = `admin${count}@example.com`;
  await User.create({ role: 'admin', name: 'Admin', email, passwordHash: await hashPassword(PASSWORD) });
  const a = agent();
  await a.post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
  return a;
}

export async function approvedDoctor(extra) {
  const doctor = await register('doctor', extra);
  await (await admin()).post(`/api/admin/doctors/${doctor.user.id}/decision`).send({ status: 'approved' }).expect(200);
  return doctor;
}

export async function book(patient, doctor, { mode = 'video', index = 0, confirm = true } = {}) {
  const { body } = await patient.get(`/api/doctors/${doctor.user.id}/slots`).expect(200);
  const res = await patient.post('/api/appointments').send({ doctorId: doctor.user.id, startsAt: body.slots[index], mode }).expect(201);
  const { id } = res.body.appointment;
  if (confirm) await doctor.patch(`/api/appointments/${id}`).send({ status: 'confirmed' }).expect(200);
  return id;
}

export async function socket(a, headers = {}) {
  const s = connectSocket(`http://127.0.0.1:${server.address().port}`, { transports: ['websocket'], extraHeaders: { cookie: a?.cookie ?? '', ...headers }, reconnection: false });
  await new Promise((resolve, reject) => { s.on('connect', resolve); s.on('connect_error', reject); });
  return s;
}
export const next = (s, event) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(`No ${event} event`)), 3000);
  s.once(event, (v) => { clearTimeout(t); resolve(v); });
});
