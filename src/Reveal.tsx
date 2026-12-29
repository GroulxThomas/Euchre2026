import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Play, Shuffle } from 'lucide-react';
import { pairKey, relationships, tableFloor, type Player, type Table, type Tournament } from './engine';
import { AvatarView } from './avatars';
import { act } from './api';
import { sfx } from './sound';
import { confetti, shake, useAdvanceKey } from './fx';

const STAGE_MS = 650;

function useStages(key: string | number, stages: number, onStage: (stage: number) => void) {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    setStage(0);
    onStage(0);
    let s = 0;
    const timer = setInterval(() => {
      s++;
      setStage(s);
      onStage(s);
      if (s >= stages) clearInterval(timer);
    }, STAGE_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return [stage, setStage] as const;
}

function Fighter({ player, side, show, isMe }: { player: Player; side: 'left' | 'right'; show: boolean; isMe: boolean }) {
  return (
    <div className={`fighter ${side} ${show ? 'in' : ''} ${isMe ? 'me' : ''}`}>
      <AvatarView avatar={player.avatar} size={150} name={player.name} className="fighter-avatar" />
      <div className="fighter-name">{player.name}</div>
      {isMe && <div className="me-tag">That's you!</div>}
    </div>
  );
}

function TableReveal({ table, number, name, byId, prior, me }: {
  table: Table; number: number; name: string; byId: Map<string, Player>; prior: Map<string, number>; me: string | null;
}) {
  const [stage] = useStages(table.id, 6, s => {
    if (s === 0) { sfx.slam(); shake(); }
    if (s === 1 || s === 2 || s === 4 || s === 5) sfx.whoosh();
    if (s === 3) { sfx.vs(); shake('big'); }
    if (s === 6) {
      sfx.win();
      if (me && table.teams.flat().includes(me)) { navigator.vibrate?.([80, 60, 160]); confetti({ x: 0.5, y: 0.3, count: 90 }); }
    }
  });
  const [a, b] = table.teams;
  const ids = table.teams.flat();
  let max = 0;
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) max = Math.max(max, prior.get(pairKey(ids[i], ids[j])) ?? 0);
  const partnerTag = (team: [string, string]) => {
    const f = prior.get(pairKey(team[0], team[1])) ?? 0;
    return f === 0 ? 'New partners' : f >= 2 ? 'Reunited!' : 'Met before';
  };
  return (
    <div className="table-reveal">
      <div className={`table-title ${stage >= 0 ? 'slam' : ''}`}><span>{tableFloor(number - 1)} · Table {number}</span><b className="named-table-title">{name}</b></div>
      <div className="arena">
        <div className="team team-a">
          {a.map((id, i) => <Fighter key={id} player={byId.get(id)!} side="left" show={stage >= i + 1} isMe={id === me} />)}
          <div className={`team-tag ${stage >= 6 ? 'in' : ''}`}>{partnerTag(a)}</div>
        </div>
        <div className={`vs ${stage >= 3 ? 'in' : ''}`}><span>VS</span></div>
        <div className="team team-b">
          {b.map((id, i) => <Fighter key={id} player={byId.get(id)!} side="right" show={stage >= i + 4} isMe={id === me} />)}
          <div className={`team-tag ${stage >= 6 ? 'in' : ''}`}>{partnerTag(b)}</div>
        </div>
      </div>
      <div className={`freshness ${stage >= 6 ? 'in' : ''}`}>
        {max === 0 ? '✨ Total strangers. Fresh matchup!' : `Familiarity at this table: ${max}`}
      </div>
    </div>
  );
}

export function Reveal({ state, controls, me }: { state: Tournament; controls: boolean; me: string | null }) {
  const round = state.rounds.at(-1)!;
  const step = state.revealStep;
  const total = round.tables.length;
  const byId = useMemo(() => new Map(state.players.map(p => [p.id, p])), [state.players]);
  const prior = useMemo(() => relationships(state.rounds.slice(0, -1)), [state.rounds]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (step === 0) { sfx.shuffle(); setTimeout(() => sfx.drumroll(1.2), 400); }
    if (step === total + 1) { sfx.levelUp(); confetti({ y: 0.2, count: 80 }); }
  }, [step, total]);

  const advance = async () => {
    if (!controls || busy) return;
    setBusy(true);
    sfx.click();
    try { await act({ type: 'revealStep', step: step + 1 }); } finally { setBusy(false); }
  };
  useAdvanceKey(advance);

  const myTable = me ? round.tables.findIndex(t => t.teams.flat().includes(me)) : -1;

  return (
    <div className="overlay reveal">
      <div className="beams" aria-hidden="true" />
      <div className="reveal-round">Round {round.number} <span>of {state.totalRounds}</span></div>

      <div className="overlay-content" key={step}>
      {step === 0 && (
        <div className="reveal-intro">
          <div className="deck" aria-hidden="true">
            {['♠', '♥', '♣', '♦', 'J'].map((s, i) => <div key={i} className={`deck-card c${i}`}>{s}</div>)}
          </div>
          <h1 className="mega">Round {round.number}</h1>
          <p className="tagline">{round.tables.length} tables · fresh faces · no mercy</p>
        </div>
      )}

      {step >= 1 && step <= total && (
        <TableReveal key={round.tables[step - 1].id} table={round.tables[step - 1]} number={step} name={state.tableNames[step - 1]} byId={byId} prior={prior} me={me} />
      )}

      {step === total + 1 && (
        <div className="reveal-summary">
          <h1 className="mega small">Take your seats!</h1>
          {myTable >= 0 && <div className="my-table-callout">You're at <b>{state.tableNames[myTable]}</b> <span className="muted">({tableFloor(myTable)})</span></div>}
          <div className="summary-grid">
            {round.tables.map((t, i) => (
              <div key={t.id} className={`summary-table deal-in ${i === myTable ? 'mine' : ''}`} style={{ animationDelay: `${i * 80}ms` }}>
                <div className="summary-num"><span className="table-location">{tableFloor(i)} · Table {i + 1}</span>{state.tableNames[i]}</div>
                <div className="summary-teams">
                  <div>{t.teams[0].map(id => <span key={id} className="chip"><AvatarView avatar={byId.get(id)!.avatar} size={28} />{byId.get(id)!.name}</span>)}</div>
                  <em>vs</em>
                  <div>{t.teams[1].map(id => <span key={id} className="chip"><AvatarView avatar={byId.get(id)!.avatar} size={28} />{byId.get(id)!.name}</span>)}</div>
                </div>
              </div>
            ))}
          </div>
          {round.sittingOut.length > 0 && (
            <div className="sitting-out">
              <span>🍿 Taking a breather:</span>
              {round.sittingOut.map(id => <span key={id} className={`chip ${id === me ? 'mine' : ''}`}><AvatarView avatar={byId.get(id)!.avatar} size={28} />{byId.get(id)!.name}</span>)}
            </div>
          )}
        </div>
      )}
      </div>

      {controls ? (
        <div className="reveal-controls">
          {step === 0 && (
            <button className="btn ghost" disabled={busy} onClick={async () => { sfx.shuffle(); await act({ type: 'reshuffle' }); }}>
              <Shuffle size={18} /> Reshuffle
            </button>
          )}
          <button className="btn primary huge glow" disabled={busy} onClick={advance}>
            {step === 0 ? <>Reveal table 1 <ChevronRight /></> : step < total ? <>Table {step + 1} <ChevronRight /></> : step === total ? <>Show all tables <ChevronRight /></> : <><Play /> Let's play!</>}
          </button>
          <span className="key-hint">Space / Enter</span>
        </div>
      ) : <div className="reveal-controls"><span className="muted">The host is revealing tables…</span></div>}
    </div>
  );
}
