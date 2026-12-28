import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { io } from 'socket.io-client';
import { api } from './api.js';
import { chime } from './speech.js';
import { useSay } from './ui.jsx';

const Session = createContext(null);
export const useSession = () => useContext(Session);

export function SessionProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined until we know, null when signed out.
  const [socket, setSocket] = useState(null);
  const { toast } = useSay();
  const id = user?.id;

  const refresh = useCallback(async () => {
    try { setUser((await api('/me')).user); } catch { setUser((u) => u ?? null); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    if (!id) return undefined;
    const s = io({ autoConnect: false });
    s.on('notify', ({ text, kind }) => { toast(text); chime(); if (kind === 'review') refresh(); });
    s.connect();
    setSocket(s);
    return () => { s.disconnect(); setSocket(null); };
  }, [id, toast, refresh]);

  const signOut = useCallback(async () => { await api('/auth/logout', { method: 'POST' }); setUser(null); }, []);
  const value = useMemo(() => ({ user, setUser, refresh, socket, signOut }), [user, refresh, socket, signOut]);
  return <Session.Provider value={value}>{children}</Session.Provider>;
}

export function useSocketEvent(event, handler) {
  const { socket } = useSession();
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    if (!socket) return undefined;
    const run = (payload) => latest.current(payload);
    socket.on(event, run);
    return () => socket.off(event, run);
  }, [socket, event]);
}

export function Private({ roles, children }) {
  const { user } = useSession();
  const location = useLocation();
  if (user === undefined) return <div className="loading" role="status"><span className="sr-only">Loading</span><i /><i /><i /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/home" replace />;
  return children;
}
