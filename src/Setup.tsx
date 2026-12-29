import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Minus, Pencil, Play, Plus, Trash2, Users, Wifi, X } from 'lucide-react';
import { MAX_PLAYERS, MAX_ROUNDS, tableCount, seatingConstraintError, upstairsCapacity, type Player, type Tournament } from './engine';
import { AvatarView } from './avatars';
import { PlayerForm } from './PlayerForm';
import { act } from './api';
import { sfx } from './sound';
import { confetti } from './fx';

export function JoinQr({ urls, compact = false }: { urls: string[]; compact?: boolean }) {
  const [svg, setSvg] = useState('');
  const url = urls[0];
  useEffect(() => {
    if (url) QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#0b1410', light: '#ffffff' } }).then(setSvg);
  }, [url]);
  if (!url) return <div className="join-qr warn"><Wifi /> Connect this computer to Wi-Fi so phones can join.</div>;
  return (
    <div className={`join-qr ${compact ? 'compact' : ''}`}>
      <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />
      <div>
        <div className="eyebrow"><Wifi size={14} /> Join on the Wi-Fi</div>
        <div className="join-url">{url.replace('http://', '')}</div>
        {!compact && <p className="muted">Scan with your phone camera to add yourself, see your table, and enter scores.</p>}
      </div>
    </div>
  );
}

export function Setup({ state, joinUrls, notify }: { state: Tournament; joinUrls: string[]; notify: (m: string, kind?: 'error' | 'info') => void }) {
  const [editing, setEditing] = useState<Player | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(state.name);
  useEffect(() => setName(state.name), [state.name]);
  const players = state.players;
  const tables = tableCount(players.length);
  const sitting = players.length - tables * 4;
  const upstairsGuests = players.filter(p => p.upstairsOnly).length;
  const capacityWarning = players.length >= 4 ? seatingConstraintError(players) : null;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); return true; }
    catch (e) { sfx.error(); notify((e as Error).message, 'error'); return false; }
    finally { setBusy(false); }
  };

  const rounds = (delta: number) => {
    const next = Math.min(MAX_ROUNDS, Math.max(1, state.totalRounds + delta));
    if (next === state.totalRounds) return;
    sfx.tick();
    void run(() => act({ type: 'settings', totalRounds: next }));
  };

  return (
    <div className="setup">
      <section className="panel setup-hero">
        <input className="title-input" value={name} maxLength={60} aria-label="Tournament name"
          onChange={e => setName(e.target.value)}
          onBlur={() => name !== state.name && run(() => act({ type: 'settings', name }))} />
        <div className="setup-stats">
          <div className="stat">
            <span className="stat-label">Rounds</span>
            <div className="stepper">
              <button className="icon-btn" onClick={() => rounds(-1)} aria-label="Fewer rounds"><Minus /></button>
              <span className="stat-value" key={state.totalRounds}>{state.totalRounds}</span>
              <button className="icon-btn" onClick={() => rounds(1)} aria-label="More rounds"><Plus /></button>
            </div>
          </div>
          <div className="stat"><span className="stat-label">Players</span><span className="stat-value">{players.length}<small>/{MAX_PLAYERS}</small></span></div>
          <div className="stat"><span className="stat-label">Tables</span><span className="stat-value">{tables}</span></div>
          <div className="stat"><span className="stat-label">Sitting out</span><span className="stat-value">{sitting}<small>/rnd</small></span></div>
        </div>
        {sitting > 0 && <p className="hint">With {players.length} players, {sitting} will sit out each round. Sit-outs rotate fairly. Add {4 - sitting} more for a full table!</p>}
        {upstairsGuests > 0 && <p className="hint">{upstairsGuests} upstairs-only player{upstairsGuests === 1 ? '' : 's'} · {upstairsCapacity(players.length)} upstairs seats per round.</p>}
        {capacityWarning && <p className="hint seating-warning" role="alert">{capacityWarning}</p>}
        <button className="btn primary huge glow" disabled={players.length < 4 || busy || !!capacityWarning}
          onClick={() => run(async () => { sfx.shuffle(); await act({ type: 'beginTableSetup' }); })}>
          <Play /> {players.length < 4 ? `Need ${4 - players.length} more player${4 - players.length === 1 ? '' : 's'}` : 'Continue to tables'}
        </button>
      </section>

      <section className="panel">
        <h2><Plus size={20} /> Add a player</h2>
        <PlayerForm submitLabel="Add to the table" busy={busy} onError={m => notify(m, 'error')} onSubmit={(playerName, avatar, upstairsOnly) => run(async () => {
          await act({ type: 'addPlayer', name: playerName, avatar, upstairsOnly });
          sfx.pop();
          confetti({ x: 0.5, y: 0.4, count: 30, power: 8 });
        })} />
      </section>

      <section className="panel roster-panel">
        <div className="row between">
          <h2><Users size={20} /> The lineup</h2>
          <JoinQr urls={joinUrls} compact />
        </div>
        {players.length === 0
          ? <div className="empty"><span className="big-suits">♠ ♥ ♦ ♣</span><p>No players yet. Add them here, or have everyone scan the QR code.</p></div>
          : <ul className="roster">
            {players.map((p, i) => (
              <li key={p.id} className="roster-card deal-in" style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}>
                <AvatarView avatar={p.avatar} size={72} name={p.name} />
                <span className="roster-name">{p.name}{p.upstairsOnly && <small className="roster-seating">Upstairs only</small>}</span>
                <div className="roster-actions">
                  <button className="icon-btn" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}><Pencil size={16} /></button>
                  <button className="icon-btn danger" aria-label={`Remove ${p.name}`} onClick={() => run(async () => { await act({ type: 'removePlayer', id: p.id }); sfx.remove(); })}><Trash2 size={16} /></button>
                </div>
              </li>
            ))}
          </ul>}
      </section>

      {editing && <EditPlayer player={editing} onClose={() => setEditing(null)} notify={notify} />}
    </div>
  );
}

export function EditPlayer({ player, onClose, notify }: { player: Player; onClose: () => void; notify: (m: string, kind?: 'error' | 'info') => void }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} role="dialog" aria-label={`Edit ${player.name}`}>
        <button className="icon-btn close" onClick={onClose} aria-label="Close"><X /></button>
        <h2>Edit {player.name}</h2>
        <PlayerForm submitLabel="Save" initial={player} onError={m => notify(m, 'error')} onSubmit={async (name, avatar, upstairsOnly) => {
          try { await act({ type: 'updatePlayer', id: player.id, name, avatar, upstairsOnly }); sfx.pop(); onClose(); return true; }
          catch (e) { sfx.error(); notify((e as Error).message, 'error'); return false; }
        }} />
      </div>
    </div>
  );
}
