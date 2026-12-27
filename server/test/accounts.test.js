import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PASSWORD, admin, agent, approvedDoctor, book, register, useServer } from './helpers.js';

useServer('accounts');

test('sign up, sign out and sign in', async () => {
  const p = await register('patient');
  assert.equal((await p.get('/api/me')).body.user.role, 'patient');
  await p.post('/api/auth/logout').expect(204);
  assert.equal((await p.get('/api/me')).body.user, null);
  const wrong = await p.post('/api/auth/login').send({ email: p.user.email, password: 'nope' }).expect(401);
  const unknown = await p.post('/api/auth/login').send({ email: 'nobody@example.com', password: 'nope' }).expect(401);
  assert.equal(wrong.body.error, unknown.body.error);
  await p.post('/api/auth/login').send({ email: p.user.email.toUpperCase(), password: PASSWORD }).expect(200);
});

test('nobody can sign up as an admin or approve themselves', async () => {
  await agent().post('/api/auth/register').send({ role: 'admin', name: 'X', email: 'x@example.com', password: PASSWORD }).expect(400);
  const d = await register('doctor', { doctor: { status: 'approved' } });
  assert.equal(d.user.doctor.status, 'pending');
  await d.patch('/api/me').send({ role: 'admin', doctor: { status: 'approved' } }).expect(200);
  assert.equal((await d.get('/api/me')).body.user.doctor.status, 'pending');
  assert.equal((await d.get('/api/me')).body.user.role, 'doctor');
});

test('errors name the field, and duplicates are refused', async () => {
  const res = await agent().post('/api/auth/register').send({ role: 'patient', email: 'bad', password: 'short' }).expect(400);
  assert.ok(res.body.fields.email && res.body.fields.password && res.body.fields.name);
  const p = await register('patient');
  await agent().post('/api/auth/register').send({ role: 'patient', name: 'Y', email: p.user.email, password: PASSWORD, patient: { dateOfBirth: '1980-01-01' } }).expect(409);
  await agent().post('/api/auth/login').send({ email: { $gt: '' }, password: { $gt: '' } }).expect(400);
});

test('requests from another site are refused', async () => {
  const p = await register('patient');
  await p.post('/api/me/goals').set('Origin', 'https://evil.example').send({ title: 'x' }).expect(403);
});

test('a hospital is checked, then checks its own doctors', async () => {
  const h = await register('hospital');
  const list = async () => (await agent().get('/api/hospitals')).body.hospitals.map((x) => x.id);
  assert.ok(!(await list()).includes(h.user.hospital.id));
  const a = await admin();
  await h.post(`/api/admin/hospitals/${h.user.hospital.id}/decision`).send({ status: 'approved' }).expect(403);
  await a.post(`/api/admin/hospitals/${h.user.hospital.id}/decision`).send({ status: 'rejected' }).expect(400);
  await a.post(`/api/admin/hospitals/${h.user.hospital.id}/decision`).send({ status: 'approved' }).expect(200);
  assert.ok((await list()).includes(h.user.hospital.id));

  const d = await register('doctor', { hospitalId: h.user.hospital.id });
  const outsider = await register('doctor');
  await h.post(`/api/hospital/doctors/${outsider.user.id}/decision`).send({ status: 'approved' }).expect(404);
  await agent().get(`/api/doctors/${d.user.id}`).expect(404);
  await h.post(`/api/hospital/doctors/${d.user.id}/decision`).send({ status: 'approved' }).expect(200);
  const { body } = await agent().get(`/api/doctors/${d.user.id}`).expect(200);
  assert.equal(body.doctor.hospital.name, 'Test Hospital');
  for (const secret of ['email', 'licenseNumber', 'phone', 'passwordHash']) assert.ok(!(secret in body.doctor));

  // Losing the hospital's approval takes its doctors out of the directory.
  await a.post(`/api/admin/hospitals/${h.user.hospital.id}/decision`).send({ status: 'rejected', note: 'Expired' }).expect(200);
  await agent().get(`/api/doctors/${d.user.id}`).expect(404);
});

test('changing a licence number sends a doctor back for review', async () => {
  const d = await approvedDoctor();
  await d.patch('/api/me').send({ doctor: { bio: 'Hello' } }).expect(200);
  await agent().get(`/api/doctors/${d.user.id}`).expect(200);
  await d.patch('/api/me').send({ doctor: { licenseNumber: 'NEW-1' } }).expect(200);
  await agent().get(`/api/doctors/${d.user.id}`).expect(404);
});

test('directory search is safe with special characters', async () => {
  await approvedDoctor({ name: 'Dr (Special) Person' });
  assert.equal((await agent().get('/api/doctors').query({ q: '(Special)' }).expect(200)).body.doctors.length, 1);
});

test('editing a profile keeps the fields that were not sent', async () => {
  const p = await register('patient', { patient: { dateOfBirth: '1980-01-01', allergies: ['Nuts'] } });
  const { body } = await p.patch('/api/me').send({ patient: { conditions: ['Asthma'] } }).expect(200);
  assert.deepEqual(body.user.patient.allergies, ['Nuts']);
  assert.deepEqual(body.user.patient.conditions, ['Asthma']);
});

test('changing the password signs out other devices', async () => {
  const p = await register('patient');
  const other = agent();
  await other.post('/api/auth/login').send({ email: p.user.email, password: PASSWORD }).expect(200);
  await p.put('/api/me/password').send({ current: PASSWORD, password: 'another-long-one' }).expect(204);
  assert.equal((await other.get('/api/me')).body.user, null);
  assert.ok((await p.get('/api/me')).body.user);
});

test('deleting an account removes the data', async () => {
  const d = await approvedDoctor();
  const p = await register('patient');
  await book(p, d);
  await p.delete('/api/me').send({ password: 'wrong' }).expect(400);
  await p.delete('/api/me').send({ password: PASSWORD }).expect(204);
  assert.equal((await d.get('/api/patients')).body.patients.length, 0);
  assert.equal((await d.get('/api/conversations')).body.conversations.length, 0);
  await p.post('/api/auth/login').send({ email: p.user.email, password: PASSWORD }).expect(401);
});

test('goals can be added, ticked and removed', async () => {
  const p = await register('patient');
  const { body } = await p.post('/api/me/goals').send({ title: 'Walk' }).expect(201);
  const id = body.goals[0]._id;
  assert.equal((await p.put(`/api/me/goals/${id}`).send({ title: 'Walk', done: true })).body.goals[0].done, true);
  assert.equal((await p.delete(`/api/me/goals/${id}`)).body.goals.length, 0);
});
