import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Appointment } from '../src/models.js';
import { slotsFor } from '../src/slots.js';
import { approvedDoctor, book, next, register, socket, useServer } from './helpers.js';

useServer('care');
const started = (id) => Appointment.updateOne({ _id: id }, { startsAt: new Date(Date.now() - 60_000) });

test('slots follow the doctor clock across a daylight-saving change', () => {
  const doctor = { timezone: 'Europe/London', availability: [{ day: 0, from: '09:00', to: '10:00' }] };
  // Clocks go forward on Sunday 29 March 2026, so 09:00 there becomes 08:00 UTC.
  const slots = slotsFor(doctor, 8, Date.parse('2026-03-21T12:00:00Z'));
  assert.deepEqual(slots, ['2026-03-22T09:00:00.000Z', '2026-03-22T09:30:00.000Z', '2026-03-29T08:00:00.000Z', '2026-03-29T08:30:00.000Z']);
});

test('two people cannot book the same time', async () => {
  const d = await approvedDoctor();
  const [a, b] = [await register('patient'), await register('patient')];
  const startsAt = (await a.get(`/api/doctors/${d.user.id}/slots`)).body.slots[0];
  const send = (p) => p.post('/api/appointments').send({ doctorId: d.user.id, startsAt, mode: 'video' });
  const statuses = (await Promise.all([send(a), send(b)])).map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, 409]);
  assert.ok(!(await a.get(`/api/doctors/${d.user.id}/slots`)).body.slots.includes(startsAt));
});

test('a cancelled time opens up again, and odd times are refused', async () => {
  const d = await approvedDoctor();
  const p = await register('patient');
  const id = await book(p, d, { confirm: false });
  await p.patch(`/api/appointments/${id}`).send({ status: 'confirmed' }).expect(403);
  await p.patch(`/api/appointments/${id}`).send({ status: 'cancelled' }).expect(200);
  await d.patch(`/api/appointments/${id}`).send({ status: 'confirmed' }).expect(409);
  await book(p, d);
  await p.post('/api/appointments').send({ doctorId: d.user.id, startsAt: '2030-01-01T03:07:00Z', mode: 'video' }).expect(409);
  await p.post('/api/appointments').send({ doctorId: d.user.id, startsAt: '2030-01-01T03:07:00Z', mode: 'in-person' }).expect(400);
});

test('records open only after a doctor accepts a visit, and only to that doctor', async () => {
  const [d, stranger] = [await approvedDoctor(), await approvedDoctor()];
  const p = await register('patient');
  const id = await book(p, d, { confirm: false });
  await d.get(`/api/patients/${p.user.id}`).expect(404);
  await d.patch(`/api/appointments/${id}`).send({ status: 'confirmed' }).expect(200);
  await d.get(`/api/patients/${p.user.id}`).expect(200);
  await stranger.get(`/api/patients/${p.user.id}`).expect(404);
  await stranger.get(`/api/patients/${p.user.id}/medications?date=2026-01-01`).expect(404);
  await stranger.patch(`/api/appointments/${id}`).send({ status: 'cancelled' }).expect(404);
});

test('finishing a visit writes notes, and then it can be reviewed once', async () => {
  const d = await approvedDoctor();
  const p = await register('patient');
  const id = await book(p, d);
  const notes = { symptoms: 'Cough', diagnosis: 'Cold', advice: 'Rest' };
  await d.post(`/api/appointments/${id}/complete`).send(notes).expect(409);
  await p.post(`/api/appointments/${id}/review`).send({ rating: 5 }).expect(404);
  await started(id);
  await d.post(`/api/appointments/${id}/complete`).send(notes).expect(200);
  assert.equal((await p.get('/api/visit-notes')).body.notes[0].advice, 'Rest');
  await p.post(`/api/appointments/${id}/review`).send({ rating: 5 }).expect(201);
  await p.post(`/api/appointments/${id}/review`).send({ rating: 3 }).expect(201);
  const { doctor, reviews } = (await p.get(`/api/doctors/${d.user.id}`)).body;
  assert.deepEqual([doctor.ratingAverage, doctor.ratingCount, reviews.length], [3, 1, 1]);
  assert.ok(!('patient' in reviews[0]));
});

test('chat is delivered live, kept, and private', async () => {
  const d = await approvedDoctor();
  const [p, nosy] = [await register('patient'), await register('patient')];
  const { id } = (await p.post('/api/conversations').send({ doctorId: d.user.id }).expect(201)).body.conversation;
  const s = await socket(d);
  const arrived = next(s, 'message');
  await p.post(`/api/conversations/${id}/messages`).send({ text: '<b>Hello</b>' }).expect(201);
  assert.equal((await arrived).text, '<b>Hello</b>');
  assert.equal((await d.get('/api/conversations')).body.conversations[0].unread, 1);
  await d.post(`/api/conversations/${id}/read`).expect(204);
  assert.equal((await d.get('/api/conversations')).body.conversations[0].unread, 0);
  await nosy.get(`/api/conversations/${id}`).expect(404);
  await nosy.post(`/api/conversations/${id}/messages`).send({ text: 'hi' }).expect(404);
  s.close();
});

test('people see when the other side comes online and leaves', async () => {
  const d = await approvedDoctor();
  const p = await register('patient');
  await p.post('/api/conversations').send({ doctorId: d.user.id }).expect(201);
  const ps = await socket(p);
  const arrived = next(ps, 'presence');
  const ds = await socket(d);
  assert.deepEqual(await arrived, { userId: d.user.id, online: true });
  const left = next(ps, 'presence');
  ds.close();
  assert.equal((await left).online, false);
  ps.close();
});

test('files are typed by their contents and stay private', async () => {
  const d = await approvedDoctor();
  const [p, nosy] = [await register('patient'), await register('patient')];
  const { id } = (await p.post('/api/conversations').send({ doctorId: d.user.id })).body.conversation;
  const upload = (body) => p.post(`/api/conversations/${id}/files?name=rash.png&description=My+arm`).set('Content-Type', 'image/png').send(body);
  await upload(Buffer.from('<script>alert(1)</script>')).expect(415);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
  const { file } = (await upload(png).expect(201)).body.message;
  assert.equal(file.description, 'My arm');
  assert.equal((await d.get(`/api/files/${file.id}`).expect(200)).headers['content-type'], 'image/png');
  await nosy.get(`/api/files/${file.id}`).expect(404);
  await upload(Buffer.concat([png, Buffer.alloc(6 * 1024 * 1024)])).expect(413);
});

test('messages to a doctor who is not available are refused', async () => {
  const d = await approvedDoctor();
  const p = await register('patient');
  const { id } = (await p.post('/api/conversations').send({ doctorId: d.user.id })).body.conversation;
  await d.patch('/api/me').send({ doctor: { licenseNumber: 'CHANGED' } }).expect(200);
  await p.post(`/api/conversations/${id}/messages`).send({ text: 'hi' }).expect(409);
});

test('calls ring, connect, pass captions, and stay between two people', async () => {
  const d = await approvedDoctor();
  const [p, nosy] = [await register('patient'), await register('patient')];
  const { id: conversationId } = (await p.post('/api/conversations').send({ doctorId: d.user.id })).body.conversation;
  const ps = await socket(p);
  assert.match((await ps.emitWithAck('call:start', { conversationId })).error, /not online/);
  const [ds, ns] = [await socket(d), await socket(nosy)];
  assert.ok((await ns.emitWithAck('call:start', { conversationId })).error);

  const ringing = next(ds, 'call:incoming');
  assert.ok((await ps.emitWithAck('call:start', { conversationId })).ok);
  assert.equal((await ringing).from.id, p.user.id);
  assert.ok((await ns.emitWithAck('call:accept', { conversationId })).error);
  const accepted = next(ps, 'call:accepted');
  await ds.emitWithAck('call:accept', { conversationId });
  await accepted;

  let leaked = false;
  ps.on('call:caption', () => { leaked = true; });
  const caption = next(ps, 'call:signal');
  await ns.emitWithAck('call:caption', { conversationId, text: 'intruder' });
  ds.emit('call:signal', { conversationId, description: { type: 'offer' } });
  await caption;
  assert.equal(leaked, false);

  const ended = next(ds, 'call:ended');
  ps.close();
  assert.equal((await ended).reason, 'lost');
  await new Promise((r) => { setTimeout(r, 100); });
  const { messages } = (await d.get(`/api/conversations/${conversationId}`)).body;
  assert.equal(messages.at(-1).kind, 'call');
  ds.close(); ns.close();
});

test('live connections need a signed-in user on this site', async () => {
  await assert.rejects(socket(null));
  await assert.rejects(socket(await register('patient'), { origin: 'https://evil.example' }));
});
