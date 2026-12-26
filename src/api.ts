import { useCallback, useEffect, useState } from 'react';
import type { Action } from './actions';
import type { Tournament } from './engine';

export interface ServerInfo {
  state: Tournament | null;
  isHost: boolean;
  joinUrls: string[];
  connected: boolean;
}

export function useServer(): ServerInfo {
  const [info, setInfo] = useState<ServerInfo>({ state: null, isHost: false, joinUrls: [], connected: false });
  useEffect(() => {
    let latestRev = -1;
    let source: EventSource | null = null;
    let cancelled = false;
    fetch('/api/state').then(r => r.json()).then((data: { state: Tournament; rev: number; isHost: boolean; joinUrls: string[] }) => {
      if (cancelled) return;
      latestRev = data.rev;
      setInfo({ state: data.state, isHost: data.isHost, joinUrls: data.joinUrls, connected: true });
      source = new EventSource('/api/events');
      source.onmessage = event => {
        const message = JSON.parse(event.data) as { state: Tournament; rev: number };
        // A server restart resets rev to 0, so accept any rev after a reconnect.
        if (message.rev < latestRev && message.rev !== 0) return;
        latestRev = message.rev;
        setInfo(prev => ({ ...prev, state: message.state, connected: true }));
      };
      source.onopen = () => setInfo(prev => ({ ...prev, connected: true }));
      source.onerror = () => { latestRev = -1; setInfo(prev => ({ ...prev, connected: false })); };
    }).catch(() => setInfo(prev => ({ ...prev, connected: false })));
    return () => { cancelled = true; source?.close(); };
  }, []);
  return info;
}

export async function act(action: Action): Promise<{ playerId?: string }> {
  let response: Response;
  try {
    response = await fetch('/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
  } catch {
    throw new Error('Cannot reach the host computer. Check you are on the same Wi-Fi.');
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? 'Something went wrong.');
  return body;
}

// Phones remember which player they are.
export function useMe(state: Tournament | null): [string | null, (id: string | null) => void] {
  const [me, setMeState] = useState<string | null>(() => localStorage.getItem('shuffle-club-me'));
  const setMe = useCallback((id: string | null) => {
    if (id) localStorage.setItem('shuffle-club-me', id); else localStorage.removeItem('shuffle-club-me');
    setMeState(id);
  }, []);
  const valid = me && state?.players.some(p => p.id === me) ? me : null;
  return [state ? valid : me, setMe];
}
