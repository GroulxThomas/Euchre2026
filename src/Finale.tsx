import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Download, RotateCcw, Undo2 } from 'lucide-react';
import { awards, standings, type Award, type Tournament } from './engine';
import { AvatarView } from './avatars';
import { act } from './api';
import { sfx } from './sound';
import { cannons, confetti, shake, useAdvanceKey } from './fx';
import { rankColor } from './Scoreboard';

const ICONS: Record<Award['icon'], string> = {
  trophy: '🏆', flame: '🔥', heart: '💔', ghost: '🦨', zap: '⚡', bomb: '💣', gift: '🎁', gem: '💎', users: '🤝', spoon: '🥄',
};

function AwardCard({ award, champion }: { award: Award; champion: boolean }) {
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    setRevealed(false);
    sfx.drumroll(champion ? 2.6 : 1.7);
    const timer = setTimeout(() => {
      setRevealed(true);
      sfx.cymbal();
      shake(champion ? 'big' : 'small');
      if (champion) { sfx.fanfare(); cannons(); setTimeout(cannons, 700); setTimeout(() => confetti({ y: 0.3, count: 200 }), 1300); }
      else if (award.icon === 'spoon' || award.icon === 'ghost') { sfx.sadTrombone(); confetti({ y: 0.35, count: 40, power: 8 }); }
      else { sfx.win(); confetti({ y: 0.35, count: 120 }); }
    }, champion ? 2700 : 1800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className={`award ${revealed ? 'revealed' : ''} ${champion ? 'champion' : ''}`}>
      <div className="award-icon">{ICONS[award.icon]}</div>
      <h2 className="award-title">{award.title}</h2>
      <p className="award-subtitle">{award.subtitle}</p>
      <div className="award-winners">
        {revealed ? award.players.map((p, i) => (
          <div key={p.id} className="award-winner" style={{ animationDelay: `${i * 120}ms` }}>
            <AvatarView avatar={p.avatar} size={champion ? 180 : 130} name={p.name} />
            <span>{p.name}</span>
          </div>
        )) : <div className="mystery">?</div>}
      </div>
      <div className={`award-value ${revealed ? 'in' : ''}`}>{award.value}</div>
    </div>
  );
}

export function Finale({ state, controls, me }: { state: Tournament; controls: boolean; me: string | null }) {
  const list = useMemo(() => awards(state), [state]);
  const rows = useMemo(() => standings(state), [state]);
  const step = Math.min(state.finaleStep, list.length + 1);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (step === 0) sfx.drumroll(1.2);
    if (step === list.length + 1) { sfx.win(); cannons(); }
  }, [step, list.length]);

  const go = async (next: number) => {
    if (!controls || busy) return;
    setBusy(true);
    sfx.click();
    try { await act({ type: 'finaleStep', step: next }); } finally { setBusy(false); }
  };
  useAdvanceKey(() => { if (step <= list.length) void go(step + 1); });

  const podium = [2, 1, 3].map(rank => rows.filter(r => r.rank === rank));

  return (
    <div className="overlay finale">
      <div className="beams gold" aria-hidden="true" />
      {step >= 1 && step <= list.length && <div className="award-count">Award {step} of {list.length}</div>}
      <div className="overlay-content" key={step}>
      {step === 0 && (
        <div className="finale-intro">
          <div className="eyebrow">{state.name}</div>
          <h1 className="mega">The envelopes, please</h1>
          <p className="tagline">{list.length} awards · {state.totalRounds} rounds · {state.players.length} legends</p>
        </div>
      )}
      {step >= 1 && step <= list.length && (
        <AwardCard key={step} award={list[step - 1]} champion={list[step - 1].id === 'champion'} />
      )}
      {step === list.length + 1 && (
        <div className="final">
          <h1 className="mega small">Final standings</h1>
          <div className="podium">
            {podium.map((group, i) => (
              <div key={i} className={`podium-step step-${[2, 1, 3][i]}`}>
                <div className="podium-players">
                  {group.map(r => <div key={r.player.id} className="podium-player"><AvatarView avatar={r.player.avatar} size={i === 1 ? 120 : 90} /><span>{r.player.name}</span></div>)}
                </div>
                <div className="podium-block"><span>{[2, 1, 3][i]}</span></div>
              </div>
            ))}
          </div>
          <table className="final-table">
            <thead><tr><th>#</th><th>Player</th><th>W</th><th>L</th><th>Pts</th><th>Diff</th><th>9s</th><th>Skunks</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.player.id} className={r.player.id === me ? 'me' : ''} style={{ '--rank-color': rankColor(r.rank, rows.length) } as React.CSSProperties}>
                  <td className="rank">{r.rank}</td>
                  <td><span className="chip plain"><AvatarView avatar={r.player.avatar} size={28} />{r.player.name}</span></td>
                  <td><b>{r.wins}</b></td><td>{r.losses}</td><td>{r.points}</td>
                  <td>{r.points - r.against >= 0 ? '+' : ''}{r.points - r.against}</td><td>{r.closeCalls}</td><td>{r.skunks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </div>
      {controls ? (
        <div className="reveal-controls">
          {step > 0 && <button className="btn ghost" disabled={busy} onClick={() => go(step - 1)}><Undo2 size={18} /> Back</button>}
          {step <= list.length && (
            <button className="btn primary huge glow" disabled={busy} onClick={() => go(step + 1)}>
              {step === 0 ? 'First award' : list[step]?.id === 'champion' ? 'And the champion is…' : step === list.length ? 'Final standings' : 'Next award'} <ChevronRight />
            </button>
          )}
          {step === list.length + 1 && <>
            <a className="btn ghost" href="/api/backup" download><Download size={18} /> Save results</a>
            <button className="btn ghost" onClick={() => { if (confirm('Reopen scoring? The finale will restart afterwards.')) void act({ type: 'reopen' }); }}>Fix a score</button>
            <button className="btn primary" onClick={() => { if (confirm('Start a new tournament with the same players? Scores will be cleared (save results first!).')) void act({ type: 'reset', keepPlayers: true }); }}>
              <RotateCcw size={18} /> Play again
            </button>
          </>}
          {step <= list.length && <span className="key-hint">Space / Enter</span>}
        </div>
      ) : <div className="reveal-controls"><span className="muted">{step <= list.length ? 'Watch the big screen…' : 'GG! Thanks for playing.'}</span></div>}
    </div>
  );
}
