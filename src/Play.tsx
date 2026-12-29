import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Crown, Minus, Pencil, Plus, Shuffle, Trophy } from 'lucide-react';
import { roundComplete, validScores, MAX_ROUNDS, tableFloor, type Player, type Table, type Tournament } from './engine';
import { AvatarView } from './avatars';
import { act } from './api';
import { sfx } from './sound';
import { confetti, shake } from './fx';
import { JoinQr } from './Setup';

type Notify = (m: string, kind?: 'error' | 'info') => void;

function scoreHint(a: number, b: number): string | null {
  if (Number.isNaN(a) || Number.isNaN(b)) return 'Enter both scores';
  if (a === b) return 'No ties in euchre';
  if (Math.max(a, b) < 10) return 'Winner needs 10+';
  if (Math.max(a, b) > 13) return 'Max is 13 (9 + a 4-point loner)';
  if (Math.min(a, b) > 9) return 'Game ends at 10. Loser has 9 max';
  return null;
}

export function resultTag(scores: [number, number]): string | null {
  const lo = Math.min(...scores);
  const hi = Math.max(...scores);
  if (lo === 0) return '🦨 Skunked!';
  if (lo === 9) return '💔 So close!';
  if (hi === 13) return '🚀 Loner finish!';
  if (hi - lo >= 8) return '💣 Demolition';
  return null;
}

function ScoreBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const n = value === '' ? NaN : Number(value);
  const set = (v: number) => { sfx.tick(); onChange(String(Math.max(0, Math.min(13, v)))); };
  return (
    <div className="score-box">
      <button type="button" className="icon-btn" onClick={() => set((Number.isNaN(n) ? 1 : n) - 1)} aria-label={`Decrease ${label}`}><Minus size={18} /></button>
      <input inputMode="numeric" pattern="[0-9]*" aria-label={label} value={value} placeholder="–"
        onFocus={e => e.target.select()}
        onChange={e => onChange(e.target.value.replace(/\D/g, '').slice(0, 2))} />
      <button type="button" className="icon-btn" onClick={() => set((Number.isNaN(n) ? 9 : n) + 1)} aria-label={`Increase ${label}`}><Plus size={18} /></button>
    </div>
  );
}

function TeamRow({ team, byId, me, outcome, children }: {
  team: [string, string]; byId: Map<string, Player>; me?: string | null; outcome: 'win' | 'loss' | null; children: React.ReactNode;
}) {
  return (
    <div className={`team-row ${outcome ?? ''}`}>
      <div className="team-players">
        {team.map(id => (
          <span key={id} className={`team-player ${id === me ? 'me' : ''}`}>
            <AvatarView avatar={byId.get(id)!.avatar} size={44} name={byId.get(id)!.name} />
            <span>{byId.get(id)!.name}</span>
          </span>
        ))}
      </div>
      {children}
      {outcome === 'win' && <span className="win-badge"><Crown size={14} /> +1</span>}
    </div>
  );
}

export function TableCard({ table, number, name, byId, canEdit, playerId, me, notify, big = false }: {
  table: Table; number: number; name?: string; byId: Map<string, Player>; canEdit: boolean; playerId?: string; me?: string | null; notify: Notify; big?: boolean;
}) {
  const [editing, setEditing] = useState(!table.scores);
  const [a, setA] = useState(table.scores ? String(table.scores[0]) : '');
  const [b, setB] = useState(table.scores ? String(table.scores[1]) : '');
  const [busy, setBusy] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const prevScores = useRef(table.scores);

  // Celebrate when scores arrive from any device.
  useEffect(() => {
    const before = prevScores.current;
    prevScores.current = table.scores;
    if (!table.scores) { setEditing(true); return; }
    setA(String(table.scores[0])); setB(String(table.scores[1]));
    if (before && before[0] === table.scores[0] && before[1] === table.scores[1]) return;
    setEditing(false);
    const rect = card.current?.getBoundingClientRect();
    if (rect) confetti({ x: (rect.left + rect.width / 2) / innerWidth, y: (rect.top + rect.height / 2) / innerHeight, count: 60, power: 10 });
    if (Math.min(...table.scores) === 0) { sfx.sadTrombone(); shake(); } else sfx.win();
  }, [table.scores]);

  const na = a === '' ? NaN : Number(a);
  const nb = b === '' ? NaN : Number(b);
  const hint = scoreHint(na, nb);
  const outcome = (side: 0 | 1) => table.scores && !editing ? (table.scores[side] > table.scores[1 - side] ? 'win' : 'loss') : null;

  const save = async () => {
    if (hint || !validScores(na, nb)) { sfx.error(); notify(hint ?? 'Check the scores.', 'error'); return; }
    setBusy(true);
    try { sfx.score(); await act({ type: 'score', tableId: table.id, scores: [na, nb], playerId }); }
    catch (e) { sfx.error(); notify((e as Error).message, 'error'); }
    finally { setBusy(false); }
  };

  const tag = table.scores && !editing ? resultTag(table.scores) : null;

  return (
    <div ref={card} className={`table-card ${table.scores && !editing ? 'scored' : ''} ${big ? 'big' : ''}`}>
      <div className="table-card-head">
        <span className="table-num"><span className="table-location">{tableFloor(number - 1)} · Table {number}</span><span className="table-name-text">{name ?? `Table ${number}`}</span></span>
        {tag && <span className="result-tag pop-in">{tag}</span>}
        {table.scores && !editing && canEdit && (
          <button className="icon-btn" aria-label={`Edit table ${number} score`} onClick={() => { sfx.click(); setEditing(true); }}><Pencil size={16} /></button>
        )}
      </div>
      {[0, 1].map(side => (
        <TeamRow key={side} team={table.teams[side]} byId={byId} me={me} outcome={outcome(side as 0 | 1)}>
          {editing && canEdit
            ? <ScoreBox value={side === 0 ? a : b} onChange={side === 0 ? setA : setB} label={`Team ${side + 1} score`} />
            : <span className="final-score">{table.scores ? table.scores[side] : '–'}</span>}
        </TeamRow>
      ))}
      {editing && canEdit && (
        <div className="table-card-foot">
          <span className={`hint ${hint ? '' : 'ok'}`}>{hint ?? 'Looks good!'}</span>
          {table.scores && <button className="btn ghost small" onClick={() => { setEditing(false); setA(String(table.scores![0])); setB(String(table.scores![1])); }}>Cancel</button>}
          <button className="btn primary" disabled={busy || !!hint} onClick={save}><Check size={18} /> Lock it in</button>
        </div>
      )}
      {editing && !canEdit && <div className="table-card-foot"><span className="muted">Waiting for score…</span></div>}
    </div>
  );
}

export function Play({ state, joinUrls, notify }: { state: Tournament; joinUrls: string[]; notify: Notify }) {
  const round = state.rounds.at(-1)!;
  const byId = useMemo(() => new Map(state.players.map(p => [p.id, p])), [state.players]);
  const done = round.tables.filter(t => t.scores).length;
  const complete = roundComplete(round);
  const last = round.number === state.totalRounds;
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); } catch (e) { sfx.error(); notify((e as Error).message, 'error'); } finally { setBusy(false); }
  };

  useEffect(() => { if (complete) sfx.levelUp(); }, [complete]);

  return (
    <div className="play">
      <div className="play-head">
        <div>
          <div className="eyebrow">{state.name}</div>
          <h1 className="round-title">Round {round.number}
            <span className="of">of
              <button className="icon-btn tiny" aria-label="Fewer rounds" disabled={state.totalRounds <= Math.max(round.number, 1)}
                onClick={() => run(() => act({ type: 'settings', totalRounds: state.totalRounds - 1 }))}><Minus size={14} /></button>
              {state.totalRounds}
              <button className="icon-btn tiny" aria-label="More rounds" disabled={state.totalRounds >= MAX_ROUNDS}
                onClick={() => run(() => act({ type: 'settings', totalRounds: state.totalRounds + 1 }))}><Plus size={14} /></button>
            </span>
          </h1>
        </div>
        <JoinQr urls={joinUrls} compact />
      </div>

      <div className="progress"><div className="progress-bar" style={{ width: `${(done / round.tables.length) * 100}%` }} /><span>{done}/{round.tables.length} tables scored</span></div>

      <div className="table-grid">
        {round.tables.map((t, i) => <TableCard key={t.id} table={t} number={i + 1} name={state.tableNames[i]} byId={byId} canEdit notify={notify} />)}
      </div>

      {round.sittingOut.length > 0 && (
        <div className="sitting-out">
          <span>🍿 Sitting out:</span>
          {round.sittingOut.map(id => <span key={id} className="chip"><AvatarView avatar={byId.get(id)!.avatar} size={28} />{byId.get(id)!.name}</span>)}
        </div>
      )}

      <div className="play-actions">
        {complete && !last && (
          <button className="btn primary huge glow" disabled={busy} onClick={() => run(async () => { sfx.shuffle(); await act({ type: 'startRound' }); })}>
            <Shuffle /> Deal round {round.number + 1}
          </button>
        )}
        {complete && last && (
          <button className="btn victory huge" disabled={busy} onClick={() => run(async () => { sfx.fanfare(); await act({ type: 'declareVictory' }); })}>
            <Trophy /> Declare victory!
          </button>
        )}
        {!complete && <span className="muted">Enter every table's score to continue. Players can enter their own from their phones.</span>}
      </div>
    </div>
  );
}
