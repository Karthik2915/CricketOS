import { useEffect } from 'react';
import { io, Socket } from 'socket.io-client';
import { getAuth, subscribeAuth } from './api';

let s: Socket | null = null;

/** One shared connection. The token is read on every (re)connect so a refreshed session is used. */
export function socket(): Socket {
  if (!s) {
    s = io({ auth: (cb) => cb({ token: getAuth()?.access }), reconnectionDelayMax: 10_000 });
    // Re-authenticate the socket whenever the user logs in, logs out, or refreshes their token.
    subscribeAuth(() => {
      if (s && s.connected) {
        s.disconnect().connect();
      }
    });
  }
  return s;
}

/**
 * Join a room and listen for one event. `onSync` runs on every (re)connect so the page can refetch whatever it missed.
 */
export function useRoom(opts: { join: string; leave?: string; id?: string; event: string; onEvent: (payload: any) => void; onSync?: () => void; onStatus?: (connected: boolean) => void }) {
  const { join, leave, id, event, onEvent, onSync, onStatus } = opts;
  useEffect(() => {
    const sock = socket();
    const joinNow = () => { sock.emit(join, id); onStatus?.(true); onSync?.(); };
    const down = () => onStatus?.(false);
    sock.on('connect', joinNow);
    sock.on('disconnect', down);
    sock.on(event, onEvent);
    if (sock.connected) joinNow(); else sock.connect();
    return () => {
      sock.off('connect', joinNow); sock.off('disconnect', down); sock.off(event, onEvent);
      if (leave) sock.emit(leave, id);
    };
    // handlers are intentionally captured once per room/id
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [join, id, event]);
}
