import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, CheckCheck, FileText, Paperclip, Send, Video, Volume2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, useApi } from './api.js';
import { useSession, useSocketEvent } from './session.jsx';
import { canSpeak, speakText } from './speech.js';
import { useCall } from './call.jsx';
import { localDate, relativeDay, showTime } from './lib.js';
import { Avatar, Button, Chips, Dialog, Dictate, Field, FormError, IconButton, Loading, useForm } from './ui.jsx';

export function Thread({ conversationId, user, compact }) {
  const state = useApi(`/conversations/${conversationId}`);
  return <Loading of={state}>{(data) => <Open key={conversationId} data={data} reload={state.reload} user={user} compact={compact} />}</Loading>;
}

function Open({ data, reload, user, compact }) {
  const { conversation } = data;
  const other = conversation.with;
  const { socket } = useSession();
  const calls = useCall();
  const [messages, setMessages] = useState(data.messages);
  const [more, setMore] = useState(data.more);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const [file, setFile] = useState(null);
  const list = useRef(null);
  const stick = useRef(true);
  const typed = useRef(0);
  const typingTimer = useRef(null);

  // Merges by id, so a message that arrives twice (sent and echoed) shows once.
  const add = useCallback((incoming) => setMessages((old) => {
    const all = new Map(old.map((m) => [m.id, m]));
    incoming.forEach((m) => all.set(m.id, m));
    return [...all.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  }), []);
  useEffect(() => { add(data.messages); }, [data, add]);

  const markRead = useCallback(() => { if (document.visibilityState === 'visible') api(`/conversations/${conversation.id}/read`, { method: 'POST' }).catch(() => {}); }, [conversation.id]);
  useEffect(() => { markRead(); document.addEventListener('visibilitychange', markRead); return () => document.removeEventListener('visibilitychange', markRead); }, [markRead]);

  useSocketEvent('message', (m) => { if (m.conversation !== conversation.id) return; add([m]); setTyping(false); if (m.sender !== user.id) markRead(); });
  useSocketEvent('typing', (t) => {
    if (t.conversationId !== conversation.id) return;
    setTyping(t.typing);
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => setTyping(false), 5000);
  });
  useSocketEvent('presence', ({ userId }) => { if (userId === other.id) reload(); });
  useSocketEvent('connect', reload); // Catch up on anything missed while offline.

  useEffect(() => { if (stick.current) list.current?.scrollTo({ top: list.current.scrollHeight }); }, [messages, typing]);

  const change = (value) => {
    setText(value);
    if (Date.now() - typed.current > 2000) { typed.current = Date.now(); socket?.emit('typing', { conversationId: conversation.id, typing: true }); }
  };
  const send = async (e) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setError('');
    try {
      const { message } = await api(`/conversations/${conversation.id}/messages`, { method: 'POST', body: { text } });
      stick.current = true;
      add([message]); setText('');
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const older = async () => {
    try {
      const page = await api(`/conversations/${conversation.id}?before=${messages[0].id}`);
      stick.current = false;
      add(page.messages); setMore(page.more);
    } catch (err) { setError(err.message); }
  };

  let lastDay = '';
  return (
    <section className={`thread ${compact ? 'thread-compact' : ''}`} aria-label={`Conversation with ${other.name}`}>
      {!compact && (
        <header className="thread-head">
          <Link to="/messages" className="icon-btn thread-back" aria-label="All messages"><ArrowLeft aria-hidden="true" /></Link>
          <Avatar name={other.name} online={other.online} />
          <div className="grow"><h2>{other.name}</h2><p className="muted">{[other.specialty, other.online ? 'Online now' : 'Offline'].filter(Boolean).join(' · ')}</p></div>
          {!other.former && <Button icon={Video} onClick={() => calls.start(conversation)} disabled={calls.inCall}>Video call</Button>}
        </header>
      )}
      {!compact && user.role === 'doctor' && other.communication?.length > 0 && <div className="thread-needs"><span>Prefers</span><Chips items={other.communication} /></div>}
      <div className="thread-list" ref={list} role="log" aria-label="Messages" tabIndex={0}
        onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        {!compact && user.role === 'patient' && <p className="thread-note">Doctors reply when they can. In an emergency, call your local emergency number now.</p>}
        {more && <Button kind="quiet" onClick={older}>Show older messages</Button>}
        {messages.map((m) => {
          const day = localDate(new Date(m.createdAt));
          const heading = day !== lastDay && relativeDay(m.createdAt);
          lastDay = day;
          return <div key={m.id} className="contents">{heading && <p className="thread-day">{heading}</p>}<Bubble m={m} mine={m.sender === user.id} name={other.name} /></div>;
        })}
        {!messages.length && <p className="thread-note">Say hello to start the conversation.</p>}
        {typing && <p className="thread-typing"><span className="sr-only">{other.name} is typing</span><i /><i /><i /></p>}
      </div>
      {other.former ? <p className="thread-note">This doctor has left MediBridge.</p> : (
        <form className="composer" onSubmit={send}>
          <FormError>{error}</FormError>
          <div>
            <label className="icon-btn" title="Send a picture or PDF"><Paperclip aria-hidden="true" size="1.35em" /><span className="sr-only">Send a picture or PDF</span>
              <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => { setFile(e.target.files[0] ?? null); e.target.value = ''; }} /></label>
            <textarea aria-label={`Message to ${other.name}`} placeholder="Message" rows={1} value={text} maxLength={4000} onChange={(e) => change(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e); }} />
            <Dictate compact onText={(t) => setText((v) => (v ? `${v} ${t}` : t))} />
            <Button type="submit" icon={Send} busy={busy} disabled={!text.trim()} aria-label="Send" />
          </div>
        </form>
      )}
      <Dialog open={Boolean(file)} onClose={() => setFile(null)} title="Send this file?">
        {file && <SendFile file={file} conversationId={conversation.id} onSent={(m) => { stick.current = true; add([m]); setFile(null); }} onCancel={() => setFile(null)} />}
      </Dialog>
    </section>
  );
}

function SendFile({ file, conversationId, onSent, onCancel }) {
  const [preview] = useState(() => (file.type.startsWith('image/') ? URL.createObjectURL(file) : null));
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);
  const f = useForm({ description: '' }, async ({ description }) => {
    if (file.size > 5 * 1024 * 1024) throw new Error('That file is too large. The limit is 5 MB.');
    const query = new URLSearchParams({ name: file.name.slice(0, 150), description });
    onSent((await api(`/conversations/${conversationId}/files?${query}`, { method: 'POST', raw: file })).message);
  });
  return (
    <form {...f.form} className="stack">
      {preview ? <img src={preview} alt="The picture you chose" className="file-preview" /> : <p className="file-name"><FileText aria-hidden="true" /> {file.name}</p>}
      <Field label="Describe it in a few words" hint="Helps someone who can't see it well." optional {...f.field('description')} />
      <FormError>{f.message}</FormError>
      <div className="row"><Button kind="quiet" onClick={onCancel}>Go back</Button><Button type="submit" busy={f.busy} icon={Send}>Send</Button></div>
    </form>
  );
}

function Bubble({ m, mine, name }) {
  if (m.kind === 'call') return <p className="thread-day"><Video aria-hidden="true" size="1.1em" /> {m.text} · {showTime(m.createdAt)}</p>;
  const url = m.file && `/api/files/${m.file.id}`;
  return (
    <article className={`bubble ${mine ? 'bubble-mine' : ''}`}>
      <span className="sr-only">{mine ? 'You' : name} said:</span>
      {m.text && <p>{m.text}</p>}
      {m.file && (m.file.type.startsWith('image/')
        ? <figure><a href={url} target="_blank" rel="noreferrer"><img src={url} alt={m.file.description || `Picture called ${m.file.name}, no description given`} loading="lazy" /></a>{m.file.description && <figcaption>{m.file.description}</figcaption>}</figure>
        : <a className="file-name" href={url} download><FileText aria-hidden="true" /> {m.file.description || m.file.name}</a>)}
      <footer>
        <time dateTime={m.createdAt}>{showTime(m.createdAt)}</time>
        {mine && (m.readAt ? <span><CheckCheck aria-hidden="true" size="1.1em" /> Read</span> : <span><Check aria-hidden="true" size="1.1em" /> Sent</span>)}
        {!mine && m.text && canSpeak && <IconButton icon={Volume2} label="Read this message aloud" onClick={() => speakText(m.text)} />}
      </footer>
    </article>
  );
}
