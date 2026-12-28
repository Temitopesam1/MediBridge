import express, { Router } from 'express';
import { z } from 'zod';
import { Attachment, Conversation, Message, User } from '../models.js';
import { HttpError, f, notFound, objectId, parse } from '../http.js';
import { requireRole } from '../auth.js';
import { conversationFor, ensureConversation, findOpenDoctor, requireApprovedDoctor } from '../care.js';
import { deliver, isOnline } from '../realtime.js';
import * as view from '../views.js';

export const conversations = Router();
const talkers = requireRole('patient', 'doctor');
const people = [{ path: 'patient' }, { path: 'doctor' }];

// A message to a doctor who has left or lost approval would never be read, so refuse it out loud.
async function requireReader(conversation) {
  if (!await User.exists({ _id: conversation.doctor, 'doctor.status': 'approved', deletedAt: null })) {
    throw new HttpError(409, 'This doctor is not available on MediBridge right now. Please choose another doctor.');
  }
}

const conversationView = (c, user, unread = 0) => {
  const other = user.role === 'patient' ? c.doctor : c.patient;
  return {
    id: c.id, unread, lastMessageAt: c.lastMessageAt, lastMessageText: c.lastMessageText,
    with: { ...(user.role === 'patient' ? view.publicDoctor(other) : view.patientSummary(other)), online: isOnline(other._id) },
  };
};

conversations.get('/conversations', talkers, async (req, res) => {
  if (req.user.role === 'doctor') requireApprovedDoctor(req.user);
  const all = (await Conversation.find({ [req.user.role]: req.user._id }).sort({ lastMessageAt: -1 }).limit(200).populate(people)).filter((c) => c.patient && c.doctor);
  const unread = await Message.aggregate([
    { $match: { conversation: { $in: all.map((c) => c._id) }, sender: { $ne: req.user._id }, readAt: null } },
    { $group: { _id: '$conversation', n: { $sum: 1 } } },
  ]);
  const counts = Object.fromEntries(unread.map((u) => [String(u._id), u.n]));
  res.json({ conversations: all.map((c) => conversationView(c, req.user, counts[c.id])) });
});

conversations.post('/conversations', requireRole('patient'), async (req, res) => {
  const doctor = await findOpenDoctor(parse(z.object({ doctorId: z.string() }), req.body).doctorId);
  if (!doctor.doctor.modes.includes('chat')) throw new HttpError(400, 'This doctor does not offer chat. You can book a visit instead.');
  const conversation = await ensureConversation(req.user._id, doctor._id);
  res.status(201).json({ conversation: conversationView(await conversation.populate(people), req.user) });
});

conversations.get('/conversations/:id', talkers, async (req, res) => {
  const conversation = await conversationFor(req.user, req.params.id);
  const { before } = parse(z.object({ before: z.string().optional() }), req.query);
  const filter = { conversation: conversation._id };
  if (before) filter._id = { $lt: objectId(before) };
  const page = await Message.find(filter).sort({ _id: -1 }).limit(50);
  res.json({
    conversation: conversationView(await conversation.populate(people), req.user),
    messages: page.reverse().map(view.message),
    more: page.length === 50,
  });
});

conversations.post('/conversations/:id/messages', talkers, async (req, res) => {
  const conversation = await conversationFor(req.user, req.params.id);
  await requireReader(conversation);
  const { text } = parse(z.object({ text: f.text(4000, 'a message') }), req.body);
  res.status(201).json({ message: await deliver(conversation, { sender: req.user._id, text }) });
});

conversations.post('/conversations/:id/read', talkers, async (req, res) => {
  const conversation = await conversationFor(req.user, req.params.id);
  await Message.updateMany({ conversation: conversation._id, sender: { $ne: req.user._id }, readAt: null }, { readAt: new Date() });
  res.status(204).end();
});

// The file's own bytes decide its type. The name and header it arrived with are not trusted.
function sniff(b) {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return null;
}

conversations.post('/conversations/:id/files', talkers, express.raw({ type: () => true, limit: '5mb' }), async (req, res) => {
  const conversation = await conversationFor(req.user, req.params.id);
  await requireReader(conversation);
  const { name, description } = parse(z.object({ name: z.string().trim().min(1).max(150).default('File'), description: f.optional(500) }), req.query);
  const contentType = Buffer.isBuffer(req.body) && sniff(req.body);
  if (!contentType) throw new HttpError(415, 'Send a JPEG, PNG or WebP picture, or a PDF.');
  const file = await Attachment.create({ conversation: conversation._id, name, contentType, data: req.body });
  res.status(201).json({
    message: await deliver(conversation, {
      sender: req.user._id, kind: 'file', file: { id: file._id, name, type: contentType, description },
    }),
  });
});

conversations.get('/files/:id', talkers, async (req, res) => {
  const file = await Attachment.findById(objectId(req.params.id, 'file'));
  if (!file) throw notFound('file');
  await conversationFor(req.user, file.conversation);
  const disposition = file.contentType === 'application/pdf' ? 'attachment' : 'inline';
  res.set({
    'Content-Type': file.contentType,
    'Content-Disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    'Cache-Control': 'private, no-store',
  });
  res.send(Buffer.from(file.data));
});

conversations.get('/calls/ice', talkers, (req, res) => {
  const split = (v) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const { STUN_URLS, TURN_URLS, TURN_USERNAME, TURN_CREDENTIAL } = process.env;
  const iceServers = [];
  if (split(STUN_URLS).length) iceServers.push({ urls: split(STUN_URLS) });
  if (split(TURN_URLS).length) iceServers.push({ urls: split(TURN_URLS), username: TURN_USERNAME, credential: TURN_CREDENTIAL });
  res.json({ iceServers });
});
