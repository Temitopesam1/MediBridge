import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Captions, CaptionsOff, MessageSquareText, Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import { api } from './api.js';
import { useSession, useSocketEvent } from './session.jsx';
import { useComfort } from './comfort.jsx';
import { canListen, chime, listen } from './speech.js';
import { Avatar, Button, Chips, Dialog, useSay } from './ui.jsx';
import { Thread } from './thread.jsx';

const Call = createContext(null);
export const useCall = () => useContext(Call);

// Falls back step by step, so a missing camera or microphone never blocks the visit.
async function openMedia() {
  for (const wanted of [{ audio: true, video: { width: { ideal: 1280 }, facingMode: 'user' } }, { audio: true }, { video: true }]) {
    try { return await navigator.mediaDevices.getUserMedia(wanted); } catch { /* Try the next best. */ }
  }
  return new MediaStream();
}

const ENDINGS = { declined: 'The call was not answered.', 'no-answer': 'There was no answer. Try sending a message.', lost: 'The connection was lost. You can call again.', ended: 'The call has ended.' };

export function CallProvider({ children }) {
  const { user, socket } = useSession();
  const { settings } = useComfort();
  const { toast } = useSay();
  // phase: ringing (they call me), calling (I call them), connecting, live
  const [call, setCall] = useState(null);
  const [mine, setMine] = useState({ audio: true, video: true, wantsCaptions: false, captions: 'off' });
  const [theirs, setTheirs] = useState(null);
  const [lines, setLines] = useState([]);
  const [local, setLocal] = useState(null);
  const [remote, setRemote] = useState(null);
  const peer = useRef(null);
  const waiting = useRef([]);
  const current = useRef(null);
  const stopListening = useRef(null);
  current.current = call;

  const send = useCallback((event, payload) => socket?.emit(event, { conversationId: current.current?.conversationId, ...payload }), [socket]);

  const clean = useCallback(() => {
    stopListening.current?.();
    stopListening.current = null;
    peer.current?.close();
    peer.current = null;
    waiting.current = [];
    setLocal((s) => { s?.getTracks().forEach((t) => t.stop()); return null; });
    setRemote(null); setTheirs(null); setLines([]); setCall(null);
  }, []);
  useEffect(() => clean, [socket, clean]);

  const prepare = async (media) => {
    const { iceServers } = await api('/calls/ice');
    const pc = new RTCPeerConnection({ iceServers });
    const incoming = new MediaStream();
    pc.ontrack = ({ track }) => { incoming.addTrack(track); setRemote(new MediaStream(incoming.getTracks())); };
    pc.onicecandidate = ({ candidate }) => candidate && send('call:signal', { candidate });
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') setCall((c) => c && { ...c, phase: 'live', since: c.since ?? Date.now() });
      if (pc.connectionState === 'failed') {
        toast("We couldn't connect the video. Your network may be blocking it. Try another network, or carry on by chat.", 'error');
        send('call:end');
      }
    };
    media.getTracks().forEach((t) => pc.addTrack(t, media));
    peer.current = pc;
    return pc;
  };

  const begin = async () => {
    const media = await openMedia();
    const next = { audio: media.getAudioTracks().length > 0, video: media.getVideoTracks().length > 0, wantsCaptions: settings.captions === 'on', captions: 'off' };
    setMine(next);
    setLocal(media);
    if (!next.audio && !next.video) toast('No camera or microphone found. You can still watch, listen and type.', 'info');
    return media;
  };

  const start = async (conversation) => {
    if (call) return;
    const next = { conversationId: conversation.id, with: conversation.with, phase: 'calling' };
    current.current = next;
    setCall(next);
    const media = await begin();
    const reply = await socket.timeout(8000).emitWithAck('call:start', { conversationId: conversation.id }).catch(() => ({ error: 'We could not place the call. Please try again.' }));
    if (reply.error || !current.current) {
      media.getTracks().forEach((t) => t.stop());
      if (reply.error) toast(reply.error, 'error'); else send('call:end', { conversationId: conversation.id });
      clean();
    }
  };

  const accept = async () => {
    const { conversationId } = call;
    setCall((c) => ({ ...c, phase: 'connecting' }));
    try {
      await prepare(await begin());
      const reply = await socket.timeout(8000).emitWithAck('call:accept', { conversationId });
      if (reply.error) throw new Error(reply.error);
    } catch (err) {
      toast(err.message, 'error');
      clean();
    }
  };

  const end = () => { send('call:end'); clean(); };

  useSocketEvent('call:incoming', ({ conversationId, from }) => { setCall((c) => c ?? { conversationId, with: from, phase: 'ringing' }); });
  useSocketEvent('call:accepted', async ({ conversationId }) => {
    if (current.current?.conversationId !== conversationId) return;
    setCall((c) => ({ ...c, phase: 'connecting' }));
    try {
      const media = local ?? new MediaStream();
      const pc = await prepare(media);
      // Ask to receive both even when this side has no camera or microphone.
      if (!media.getAudioTracks().length) pc.addTransceiver('audio', { direction: 'recvonly' });
      if (!media.getVideoTracks().length) pc.addTransceiver('video', { direction: 'recvonly' });
      await pc.setLocalDescription();
      send('call:signal', { description: pc.localDescription });
    } catch { toast('The call could not be set up. Please try again.', 'error'); end(); }
  });
  useSocketEvent('call:signal', async ({ conversationId, description, candidate }) => {
    const pc = peer.current;
    if (!pc || current.current?.conversationId !== conversationId) return;
    try {
      if (description) {
        await pc.setRemoteDescription(description);
        for (const c of waiting.current.splice(0)) await pc.addIceCandidate(c);
        if (description.type === 'offer') { await pc.setLocalDescription(); send('call:signal', { description: pc.localDescription }); }
      } else if (candidate) {
        if (pc.remoteDescription) await pc.addIceCandidate(candidate); else waiting.current.push(candidate);
      }
    } catch (err) { console.error('Call set-up', err); }
  });
  useSocketEvent('call:state', ({ conversationId, ...state }) => { if (current.current?.conversationId === conversationId) setTheirs(state); });
  useSocketEvent('call:caption', ({ text, final }) => setLines((all) => {
    const done = all.filter((l) => l.final);
    return [...done, { id: done.length ? done.at(-1).id + 1 : 1, text, final }].slice(-30);
  }));
  useSocketEvent('call:answered-elsewhere', () => clean());
  useSocketEvent('call:ended', ({ conversationId, reason }) => {
    if (current.current?.conversationId !== conversationId) return;
    toast(ENDINGS[reason] ?? ENDINGS.ended);
    clean();
  });

  const active = call?.phase === 'live' || call?.phase === 'connecting';
  useEffect(() => { if (call?.phase === 'live') send('call:state', mine); }, [call?.phase, mine, send]);

  const toggleTrack = (kind) => {
    const track = local?.getTracks().find((t) => t.kind === kind);
    if (!track) { toast(kind === 'audio' ? 'No microphone found.' : 'No camera found.'); return; }
    track.enabled = !track.enabled;
    setMine((m) => ({ ...m, [kind]: track.enabled }));
  };

  // Each person's own browser turns their own voice into text, and only after they agree.
  const setTranscribing = (on) => {
    stopListening.current?.();
    stopListening.current = null;
    if (!on) { setMine((m) => ({ ...m, captions: 'off' })); return; }
    if (!canListen) { setMine((m) => ({ ...m, captions: 'unsupported' })); return; }
    stopListening.current = listen({
      onText: (text, final) => { if (local?.getAudioTracks()[0]?.enabled) send('call:caption', { text, final }); },
      onStop: () => { stopListening.current = null; setMine((m) => ({ ...m, captions: 'unsupported' })); },
    });
    setMine((m) => ({ ...m, captions: 'on' }));
  };

  // Ring with sound and a flashing border, so it can be heard or seen.
  useEffect(() => {
    if (call?.phase !== 'ringing') return undefined;
    chime([660, 880, 660]);
    const t = setInterval(() => chime([660, 880, 660]), 2500);
    return () => clearInterval(t);
  }, [call?.phase]);

  const value = useMemo(() => ({ start, inCall: Boolean(call) }), [call, socket, settings.captions]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Call.Provider value={value}>
      {children}
      <Dialog open={call?.phase === 'ringing'} onClose={end} title="Video call" className="ringing">
        {call && <div className="ring-body">
          <Avatar name={call.with.name} size="xl" />
          <p className="big-name">{call.with.name} is calling you</p>
          {call.with.communication?.length > 0 && <><p className="muted">They have asked for:</p><Chips items={call.with.communication} /></>}
          <div className="row">
            <Button kind="danger" icon={PhoneOff} onClick={end}>Decline</Button>
            <Button kind="good" icon={Phone} onClick={accept}>Answer</Button>
          </div>
        </div>}
      </Dialog>
      {call && (active || call.phase === 'calling') && (
        <CallScreen {...{ call, mine, theirs, lines, local, remote, user, toggleTrack, setTranscribing, end }}
          setWants={(v) => setMine((m) => ({ ...m, wantsCaptions: v }))} />
      )}
    </Call.Provider>
  );
}

function Stream({ stream, muted, label, className }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream; }, [stream]);
  return <video ref={ref} className={className} autoPlay playsInline muted={muted} aria-label={label} />;
}

function useClock(since) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!since) return undefined; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [since]);
  const s = since ? Math.max(0, Math.floor((now - since) / 1000)) : 0;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const Control = ({ icon: Icon, label, onClick, pressed, kind = '' }) => (
  <button type="button" className={`control ${kind}`} onClick={onClick} aria-pressed={pressed}><Icon aria-hidden="true" /><span>{label}</span></button>
);

function CallScreen({ call, mine, theirs, lines, local, remote, user, toggleTrack, setTranscribing, setWants, end }) {
  const ref = useRef(null);
  const captionsRef = useRef(null);
  const [chat, setChat] = useState(false);
  const [asked, setAsked] = useState(false);
  const clock = useClock(call.since);
  const name = call.with.name;
  const live = call.phase === 'live';
  useEffect(() => { ref.current?.showModal(); }, []);
  useEffect(() => { captionsRef.current?.scrollTo({ top: captionsRef.current.scrollHeight }); }, [lines]);

  const captionNote = theirs?.captions === 'on' ? 'Listening for words…'
    : theirs?.captions === 'unsupported' ? `${name}'s browser can't make captions. Use the chat to type to each other.`
      : `Asking ${name} to turn on captions…`;

  return (
    <dialog ref={ref} className="call" aria-label={`Video call with ${name}`} onCancel={(e) => e.preventDefault()}>
      <div className="call-stage">
        {remote && <Stream stream={remote} className={`call-remote ${theirs?.video === false ? 'is-off' : ''}`} label={`Video of ${name}`} />}
        {(!live || theirs?.video === false) && <div className="call-face"><Avatar name={name} size="xl" /></div>}
        <div className="call-top" role="status">
          <strong>{name}</strong>
          <span>{{ calling: 'Calling…', connecting: 'Connecting…', live: clock }[call.phase]}</span>
          {live && theirs?.audio === false && <span className="call-flag"><MicOff aria-hidden="true" size="1em" /> Microphone off</span>}
        </div>
        {local && mine.video && <Stream stream={local} muted className="call-local" label="Your own video" />}
        {live && theirs?.wantsCaptions && mine.captions === 'off' && !asked && (
          <div className="call-ask" role="alertdialog" aria-label="Captions request">
            <p><strong>{name} needs captions.</strong> May your browser turn your speech into text? Your browser's maker may process the sound to do this.</p>
            <div className="row">
              <Button kind="quiet" onClick={() => setAsked(true)}>Not now</Button>
              <Button onClick={() => setTranscribing(true)}>Turn on captions</Button>
            </div>
          </div>
        )}
        {mine.wantsCaptions && live && (
          <div className="captions" ref={captionsRef} role="log" aria-label={`What ${name} is saying`} tabIndex={0}>
            {lines.length ? lines.slice(-6).map((l) => <p key={l.id} className={l.final ? '' : 'is-forming'}>{l.text}</p>) : <p className="is-forming">{captionNote}</p>}
          </div>
        )}
      </div>
      {chat && <aside className="call-chat" aria-label="Chat"><Thread conversationId={call.conversationId} user={user} compact /></aside>}
      <div className="call-controls">
        <Control icon={mine.audio ? Mic : MicOff} label={mine.audio ? 'Mute' : 'Unmute'} kind={mine.audio ? '' : 'is-off'} onClick={() => toggleTrack('audio')} />
        <Control icon={mine.video ? Video : VideoOff} label={mine.video ? 'Hide me' : 'Show me'} kind={mine.video ? '' : 'is-off'} onClick={() => toggleTrack('video')} />
        <Control icon={mine.wantsCaptions ? Captions : CaptionsOff} label="Captions" pressed={mine.wantsCaptions} onClick={() => setWants(!mine.wantsCaptions)} />
        <Control icon={MessageSquareText} label="Chat" pressed={chat} onClick={() => setChat(!chat)} />
        <Control icon={PhoneOff} label="End call" kind="is-end" onClick={end} />
      </div>
      {mine.captions === 'on' && <p className="call-sharing">Your speech is being turned into captions. <button type="button" onClick={() => { setAsked(true); setTranscribing(false); }}>Stop</button></p>}
    </dialog>
  );
}
