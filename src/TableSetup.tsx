import { useState } from 'react';
import { ArrowLeft, Check, Club, Shuffle, Users } from 'lucide-react';
import { act } from './api';
import { tableCount, type Tournament } from './engine';
import { sfx } from './sound';

type Notify = (message: string, kind?: 'error' | 'info') => void;

export function TableSetup({ state, notify }: { state: Tournament; notify: Notify }) {
  const count = tableCount(state.players.length);
  const [names, setNames] = useState<string[]>(() => state.tableNames.slice(0, count));
  const [busy, setBusy] = useState(false);
  const sittingOut = state.players.length - count * 4;

  const back = async () => {
    setBusy(true);
    try { await act({ type: 'cancelTableSetup' }); sfx.tick(); }
    catch (e) { notify((e as Error).message, 'error'); sfx.error(); }
    finally { setBusy(false); }
  };
  const confirm = async () => {
    const clean = names.map(n => n.trim().replace(/\s+/g, ' '));
    if (clean.some(n => !n || n.length > 24) ||
      new Set(clean.map(n => n.toLowerCase())).size !== clean.length) {
      notify('Each table needs a unique name between 1 and 24 characters.', 'error');
      sfx.error();
      return;
    }
    setBusy(true);
    try { sfx.shuffle(); await act({ type: 'configureTables', tableNames: clean }); }
    catch (e) { notify((e as Error).message, 'error'); sfx.error(); }
    finally { setBusy(false); }
  };

  return (
    <div className="table-setup">
      <section className="panel setup-hero">
        <div className="eyebrow"><Club size={15} /> TOURNAMENT CONFIGURATION</div>
        <h1 className="phone-title">Name your tables</h1>
        <p className="muted">Name the physical tables where your guests will play. The names stay with their locations throughout the tournament.</p>
        <div className="setup-stats">
          <div className="stat"><span className="stat-label">Players</span><span className="stat-value">{state.players.length}</span></div>
          <div className="stat"><span className="stat-label">Tables</span><span className="stat-value">{count}</span></div>
          <div className="stat"><span className="stat-label">Sitting out</span><span className="stat-value">{sittingOut}</span></div>
          <div className="stat"><span className="stat-label">Rounds</span><span className="stat-value">{state.totalRounds}</span></div>
        </div>
        {sittingOut > 0 && <p className="hint">Sit-outs rotate fairly between players.</p>}
      </section>
      <section className="panel">
        <h2><Users size={20} /> Your tables</h2>
        <div className="table-name-grid">
          {names.map((name, index) => (
            <div className="table-name-card deal-in" key={index}>
              <div className="row between"><div className="eyebrow"><Club size={15} /> TABLE {index + 1}</div><span className="table-name-number">0{index + 1}</span></div>
              <label className="field" htmlFor={`table-name-${index}`}>
                <span>Table name</span>
                <input id={`table-name-${index}`} value={name} maxLength={24}
                  onChange={e => setNames(old => old.map((n, i) => i === index ? e.target.value : n))} />
              </label>
            </div>
          ))}
        </div>
        <p className="muted">Use up to 24 characters per table. Each name must be unique.</p>
      </section>
      <div className="table-setup-actions">
        <button className="btn ghost" disabled={busy} onClick={back}><ArrowLeft size={18} /> Back to players</button>
        <button className="btn primary huge glow" disabled={busy} onClick={confirm}><Shuffle size={20} /> Confirm &amp; shuffle up <Check size={18} /></button>
      </div>
    </div>
  );
}
