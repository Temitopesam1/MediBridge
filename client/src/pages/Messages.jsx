import { NavLink, useParams } from 'react-router-dom';
import { MessagesSquare } from 'lucide-react';
import { useApi } from '../api.js';
import { useSession, useSocketEvent } from '../session.jsx';
import { Thread } from '../thread.jsx';
import { localDate, relativeDay, showShortDay, showTime } from '../lib.js';
import { Avatar, Button, Empty, Loading, Page } from '../ui.jsx';

const when = (d) => (localDate(new Date(d)) === localDate() ? showTime(d) : relativeDay(d) === 'Yesterday' ? 'Yesterday' : showShortDay(d));

export default function Messages() {
  const { id } = useParams();
  const { user } = useSession();
  const state = useApi('/conversations');
  useSocketEvent('message', state.reload);
  useSocketEvent('presence', state.reload);
  return (
    <Page title="Messages" className={`inbox ${id ? 'inbox-open' : ''}`}>
      <Loading of={state}>{({ conversations }) => (conversations.length ? (
        <div className="inbox-grid">
          <nav className="inbox-list" aria-label="Conversations"><ul>{conversations.map((c) => (
            <li key={c.id}><NavLink to={`/messages/${c.id}`}>
              <Avatar name={c.with.name} online={c.with.online} />
              <span className="grow"><strong>{c.with.name}{c.with.online && <span className="sr-only"> (online now)</span>}</strong><span className="clip">{c.lastMessageText ?? 'No messages yet'}</span></span>
              <span className="inbox-side"><time dateTime={c.lastMessageAt}>{when(c.lastMessageAt)}</time>{c.unread > 0 && c.id !== id && <span className="count">{c.unread}<span className="sr-only"> unread</span></span>}</span>
            </NavLink></li>))}</ul></nav>
          {id ? <Thread key={id} conversationId={id} user={user} /> : <div className="inbox-blank"><Empty icon={MessagesSquare} title="Choose a conversation" /></div>}
        </div>
      ) : (
        <Empty icon={MessagesSquare} title="No conversations yet" action={user.role === 'patient' && <Button to="/doctors">Find a doctor</Button>}>
          {user.role === 'patient' ? 'Find a doctor and send them a message to begin.' : 'When a patient books or writes to you, the conversation appears here.'}
        </Empty>))}</Loading>
    </Page>
  );
}
