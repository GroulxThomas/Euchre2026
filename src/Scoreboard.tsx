import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Crown } from 'lucide-react';
import { standings, type Tournament } from './engine';
import { AvatarView } from './avatars';
import { sfx } from './sound';

export function rankColor(rank: number, count: number): string {
  if (rank === 1) return '#ffd54a';
  if (rank === 2) return '#d9e2ec';
  if (rank === 3) return '#e8955a';
  const t = count <= 4 ? 0 : (rank - 4) / Math.max(1, count - 4);
  return `hsl(${165 - t * 165} 80% 58%)`;
}

export function Scoreboard({ state, me, compact = false }: { state: Tournament; me?: string | null; compact?: boolean }) {
  const rows = useMemo(() => standings(state), [state]);
  const refs = useRef(new Map<string, HTMLLIElement>());
  const tops = useRef(new Map<string, number>());
  const prevWins = useRef<Map<string, number> | null>(null);
  const prevLeader = useRef<string | null>(null);
  const [bumped, setBumped] = useState<Set<string>>(new Set());
  const [leaderBanner, setLeaderBanner] = useState<string | null>(null);

  // FLIP animation: rows glide to their new positions when standings change.
  useLayoutEffect(() => {
    refs.current.forEach((el, id) => {
      const top = el.offsetTop;
      const prev = tops.current.get(id);
      if (prev !== undefined && prev !== top) {
        el.animate([{ transform: `translateY(${prev - top}px)`, zIndex: 2 }, { transform: 'none', zIndex: 2 }], { duration: 700, easing: 'cubic-bezier(.2,.9,.2,1.05)' });
      }
      tops.current.set(id, top);
    });
  });

  useEffect(() => {
    const wins = new Map(rows.map(r => [r.player.id, r.wins]));
    const soleLeader = rows[0] && rows[0].wins > 0 && rows[1]?.rank !== 1 ? rows[0].player.id : null;
    if (prevWins.current) {
      const up = rows.filter(r => r.wins > (prevWins.current!.get(r.player.id) ?? 0)).map(r => r.player.id);
      if (up.length) {
        setBumped(new Set(up));
        setTimeout(() => setBumped(new Set()), 1600);
      }
      if (soleLeader && soleLeader !== prevLeader.current) {
        setLeaderBanner(rows[0].player.name);
        sfx.levelUp();
        setTimeout(() => setLeaderBanner(null), 3200);
      }
    }
    if (soleLeader) prevLeader.current = soleLeader;
    prevWins.current = wins;
  }, [rows]);

  const played = state.rounds.filter(r => r.tables.every(t => t.scores)).length;

  return (
    <aside className={`scoreboard ${compact ? 'compact' : ''}`} aria-label="Scoreboard">
      <header>
        <h2>Standings</h2>
        <span className="muted">{played}/{state.totalRounds} rounds</span>
      </header>
      {leaderBanner && <div className="leader-banner"><Crown size={18} /> New leader: {leaderBanner}!</div>}
      <ol className="standings">
        {rows.map(row => {
          const color = rankColor(row.rank, rows.length);
          const diff = row.points - row.against;
          return (
            <li key={row.player.id}
              ref={el => { if (el) refs.current.set(row.player.id, el); else refs.current.delete(row.player.id); }}
              className={`standing ${bumped.has(row.player.id) ? 'bump' : ''} ${row.player.id === me ? 'me' : ''} ${row.rank <= 3 && row.wins > 0 ? `top3 p${row.rank}` : ''}`}
              style={{ '--rank-color': color } as React.CSSProperties}>
              <span className="rank">{row.rank === 1 && row.wins > 0 ? <Crown size={18} /> : row.rank}</span>
              <AvatarView avatar={row.player.avatar} size={compact ? 34 : 42} name={row.player.name} />
              <span className="standing-name">
                {row.player.name}
                <small>{row.wins}–{row.losses}{row.played ? ` · ${diff >= 0 ? '+' : ''}${diff}` : ''}{row.byes ? ` · ${row.byes} bye${row.byes > 1 ? 's' : ''}` : ''}</small>
              </span>
              <span className="wins" key={row.wins}>{row.wins}</span>
              {bumped.has(row.player.id) && <span className="plus-one">+1</span>}
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
