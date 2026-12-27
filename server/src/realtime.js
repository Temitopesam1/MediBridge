// Live messages, presence, and introductions between the two ends of a video call.
// Audio and video travel directly between the two people; only call set-up and captions pass through here.
import { Server } from 'socket.io';
import { Conversation, Message } from './models.js';
import { conversationFor, otherSide } from './care.js';
import { sameOrigin, userFromCookie } from './auth.js';
import { message as messageView } from './views.js';

let io;
const room = (userId) => `user:${userId}`;
const calls = new Map(); // conversation id -> { callerId, calleeId, caller: socket id, callee: socket id, answeredAt, timer }
const RING_MS = 45_000;

export const isOnline = (userId) => Boolean(io?.sockets.adapter.rooms.get(room(userId))?.size);
export const notify = (userId, payload) => io?.to(room(userId)).emit('notify', payload);

export async function deliver(conversation, data) {
  const message = await Message.create({ ...data, conversation: conversation._id });
  conversation.lastMessageAt = message.createdAt;
  conversation.lastMessageText = message.kind === 'file' ? 'Sent a file' : message.text.slice(0, 120);
  await conversation.save();
  const payload = messageView(message);
  io?.to(room(conversation.patient)).to(room(conversation.doctor)).emit('message', payload);
  return payload;
}

// Tells the people someone talks to when they come online or leave.
async function announce(user) {
  const side = user.role === 'doctor' ? 'patient' : 'doctor';
  const others = await Conversation.distinct(side, { [user.role]: user._id });
  if (others.length) io.to(others.map(room)).emit('presence', { userId: String(user._id), online: isOnline(user._id) });
}

async function finishCall(id, reason) {
  const call = calls.get(id);
  if (!call) return;
  calls.delete(id);
  clearTimeout(call.timer);
  io.to(room(call.callerId)).to(room(call.calleeId)).emit('call:ended', { conversationId: id, reason });
  const minutes = call.answeredAt && Math.max(1, Math.round((Date.now() - call.answeredAt) / 60_000));
  const text = minutes ? `Video call, ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}` : 'Missed video call';
  await deliver(call.conversation, { sender: call.callerId, kind: 'call', text });
}

export function attachRealtime(server) {
  io = new Server(server, {
    maxHttpBufferSize: 256 * 1024,
    allowRequest: (req, done) => done(null, sameOrigin(req.headers)),
  });

  io.use(async (socket, next) => {
    try {
      const user = await userFromCookie(socket.handshake.headers.cookie);
      if (!user) return next(new Error('Please sign in.'));
      socket.data.user = user;
      return next();
    } catch (err) {
      return next(err);
    }
  });

  io.on('connection', (socket) => {
    const { user } = socket.data;
    const me = String(user._id);
    const wasOnline = isOnline(me);
    socket.join(room(me));
    const talks = ['patient', 'doctor'].includes(user.role);
    if (talks && !wasOnline) announce(user).catch(console.error);

    // Each handler replies with { ok } or { error }, so one bad message never takes the server down.
    const on = (event, handler) => socket.on(event, async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        // Checked again on every event: the session may have ended since this socket opened.
        const current = await userFromCookie(socket.handshake.headers.cookie);
        if (!current) {
          reply({ error: 'Please sign in.' });
          return socket.disconnect(true);
        }
        return reply({ ok: true, ...(await handler(payload ?? {}, current)) });
      } catch (err) {
        if (!err.status) console.error(err);
        return reply({ error: err.status ? err.message : 'Something went wrong. Please try again.' });
      }
    });

    on('typing', async ({ conversationId, typing }, current) => {
      const conversation = await conversationFor(current, conversationId);
      io.to(room(otherSide(conversation, current))).emit('typing', { conversationId: conversation.id, typing: Boolean(typing) });
    });

    on('call:start', async ({ conversationId }, current) => {
      const conversation = await conversationFor(current, conversationId);
      if (calls.has(conversation.id)) return { error: 'There is already a call in this conversation.' };
      const calleeId = String(otherSide(conversation, current));
      if ([...calls.values()].some((c) => [c.callerId, c.calleeId].some((id) => id === me || id === calleeId))) return { error: 'They are on another call. Try again soon.' };
      if (!isOnline(calleeId)) return { error: 'They are not online right now. Send a message and they will see it later.' };
      const timer = setTimeout(() => finishCall(conversation.id, 'no-answer').catch(console.error), RING_MS);
      calls.set(conversation.id, { conversation, callerId: me, calleeId, caller: socket.id, timer });
      io.to(room(calleeId)).emit('call:incoming', { conversationId: conversation.id, from: { id: me, name: current.name, communication: current.communication } });
      return {};
    });

    on('call:accept', async ({ conversationId }) => {
      const call = calls.get(conversationId);
      if (!call || call.calleeId !== me || call.callee) return { error: 'That call has ended.' };
      call.callee = socket.id;
      call.answeredAt = Date.now();
      clearTimeout(call.timer);
      io.to(call.caller).emit('call:accepted', { conversationId });
      // Stop the ringing on this person's other devices.
      socket.to(room(me)).emit('call:answered-elsewhere', { conversationId });
      return {};
    });

    on('call:end', async ({ conversationId }) => {
      const call = calls.get(conversationId);
      if (call && [call.callerId, call.calleeId].includes(me)) await finishCall(conversationId, call.answeredAt ? 'ended' : 'declined');
    });

    // Relayed only between the two devices that are in the call.
    const relay = (event, clean) => on(event, async (payload) => {
      const call = calls.get(payload.conversationId);
      if (!call?.callee || ![call.caller, call.callee].includes(socket.id)) return;
      const other = call.caller === socket.id ? call.callee : call.caller;
      io.to(other).emit(event, { conversationId: payload.conversationId, ...clean(payload) });
    });
    relay('call:signal', ({ description, candidate }) => ({ description, candidate }));
    relay('call:caption', ({ text, final }) => ({ text: String(text ?? '').slice(0, 500), final: Boolean(final) }));
    relay('call:state', ({ audio, video, wantsCaptions, captions }) => ({
      audio: Boolean(audio), video: Boolean(video), wantsCaptions: Boolean(wantsCaptions), captions: ['on', 'off', 'unsupported'].includes(captions) ? captions : 'off',
    }));

    socket.on('disconnect', () => {
      if (talks && !isOnline(me)) announce(user).catch(console.error);
      for (const [id, call] of calls) {
        const wasInCall = [call.caller, call.callee].includes(socket.id);
        if (wasInCall) finishCall(id, 'lost').catch(console.error);
      }
    });
  });
  return io;
}
