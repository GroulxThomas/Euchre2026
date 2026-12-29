/** Choose the interface without requiring spectator identification. */
export type ViewMode = 'host' | 'player' | 'viewer';

export function chooseView(isHost: boolean, pathname: string, search: string, width: number): ViewMode {
  const params = new URLSearchParams(search);
  // Explicit links work on phones, computers, and the host computer.
  if (pathname.replace(/\/$/, '') === '/viewer' || params.has('viewer') || params.get('view') === 'viewer') return 'viewer';
  if (params.has('phone') || params.get('view') === 'player') return 'player';
  if (isHost) return 'host';
  // A secondary PC or TV using the ordinary IP:port is a spectator by default.
  // Small screens continue to show the player signup and score entry interface.
  return width >= 800 ? 'viewer' : 'player';
}
