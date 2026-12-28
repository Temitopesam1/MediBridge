import { test } from 'node:test';
import assert from 'node:assert/strict';
import { admin, agent, approvedDoctor, book, register, useServer } from './helpers.js';

useServer('health');
const MED = { name: 'Amlodipine', dose: '5 mg', times: ['20:00', '08:00'], startDate: '2026-06-01', unitsLeft: 10 };
const ARTICLE = { title: 'Sleep', summary: 'Sleep well', body: 'Rest is good.', category: 'Mind' };

test('medicines: add, tick, undo and count what is left', async () => {
  const p = await register('patient');
  const { medication: m } = (await p.post('/api/medications').send(MED).expect(201)).body;
  assert.deepEqual(m.times, ['08:00', '20:00']);
  const dose = (status, time = '08:00') => p.put(`/api/medications/${m.id}/doses`).send({ date: '2026-06-03', time, status });
  assert.equal((await dose('taken')).body.unitsLeft, 9);
  assert.equal((await dose('taken')).body.unitsLeft, 9);
  assert.equal((await dose('skipped')).body.unitsLeft, 10);
  assert.equal((await dose('taken')).body.unitsLeft, 9);
  await dose('taken', '09:00').expect(400);
  const { today, week } = (await p.get('/api/medications?date=2026-06-03')).body;
  assert.deepEqual(today.map((t) => t.status), ['taken', null]);
  assert.deepEqual(week.at(-1), { date: '2026-06-03', due: 2, taken: 1 });
  assert.equal(week[0].due, 0); // Before the start date.
  assert.equal((await dose(null)).body.unitsLeft, 10);
  await p.put(`/api/medications/${m.id}`).send({ ...MED, dose: '10 mg' }).expect(200);
  await p.delete(`/api/medications/${m.id}`).expect(204);
  assert.equal((await p.get('/api/medications?date=2026-06-03')).body.medications.length, 0);
});

test('chosen weekdays and as-needed medicines', async () => {
  const p = await register('patient');
  await p.post('/api/medications').send({ ...MED, days: [1] }).expect(201);
  assert.equal((await p.get('/api/medications?date=2026-06-01')).body.today.length, 2); // A Monday.
  assert.equal((await p.get('/api/medications?date=2026-06-02')).body.today.length, 0);
  await p.post('/api/medications').send({ ...MED, times: [] }).expect(400);
  const { id } = (await p.post('/api/medications').send({ ...MED, times: [], asNeeded: true }).expect(201)).body.medication;
  await p.put(`/api/medications/${id}/doses`).send({ date: '2026-06-02', time: '10:12', status: 'taken' }).expect(200);
  assert.equal((await p.get('/api/medications?date=2026-06-02')).body.extra.length, 1);
});

test('one patient cannot touch another patient medicines', async () => {
  const [a, b] = [await register('patient'), await register('patient')];
  const { id } = (await a.post('/api/medications').send(MED)).body.medication;
  await b.put(`/api/medications/${id}`).send(MED).expect(404);
  await b.delete(`/api/medications/${id}`).expect(404);
  await b.put(`/api/medications/${id}/doses`).send({ date: '2026-06-03', time: '08:00', status: 'taken' }).expect(404);
});

test('prescriptions: a patient can move the time but not the dose', async () => {
  const d = await approvedDoctor();
  const p = await register('patient');
  await d.post(`/api/patients/${p.user.id}/medications`).send(MED).expect(404);
  await book(p, d);
  const { id } = (await d.post(`/api/patients/${p.user.id}/medications`).send(MED).expect(201)).body.medication;
  await p.put(`/api/medications/${id}`).send({ ...MED, dose: '50 mg' }).expect(403);
  await p.put(`/api/medications/${id}`).send({ ...MED, times: ['08:00'] }).expect(403);
  const { medication } = (await p.put(`/api/medications/${id}`).send({ ...MED, times: ['09:00', '21:00'] }).expect(200)).body;
  assert.equal(medication.prescribedBy.id, d.user.id);
  await d.delete(`/api/patients/${p.user.id}/medications/${id}`).expect(204);
});

test('articles: create, read, update and delete, by the right people', async () => {
  const d = await approvedDoctor();
  const [other, p, waiting] = [await approvedDoctor(), await register('patient'), await register('doctor')];
  await p.post('/api/articles').send(ARTICLE).expect(403);
  await waiting.post('/api/articles').send(ARTICLE).expect(403);
  const { id } = (await d.post('/api/articles').send(ARTICLE).expect(201)).body.article;
  await agent().get(`/api/articles/${id}`).expect(404); // Still a draft.
  assert.equal((await d.get(`/api/articles/${id}`).expect(200)).body.canEdit, true);
  await d.put(`/api/articles/${id}`).send({ ...ARTICLE, status: 'published' }).expect(200);
  const seen = (await agent().get(`/api/articles/${id}`).expect(200)).body;
  assert.equal(seen.canEdit, false);
  assert.ok(!('email' in seen.article.author));
  assert.equal((await agent().get('/api/articles?q=sleep')).body.articles.length, 1);
  await other.put(`/api/articles/${id}`).send(ARTICLE).expect(403);
  await other.delete(`/api/articles/${id}`).expect(403);
  await (await admin()).put(`/api/articles/${id}`).send({ ...ARTICLE, title: 'Better sleep', status: 'published' }).expect(200);
  await d.delete(`/api/articles/${id}`).expect(204);
  await agent().get(`/api/articles/${id}`).expect(404);
});
