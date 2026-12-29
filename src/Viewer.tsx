import { useMemo } from 'react';
import { Eye, Maximize, Volume2 } from 'lucide-react';
import { type Tournament, tableCount } from './engine';
import { AvatarView } from './avatars';
import { TableCard } from './Play';
import { Scoreboard } from './Scoreboard';
import { Reveal } from './Reveal';
import { Finale } from './Finale';
import { isMuted, setMuted } from './sound';
import { useState } from 'react';

/** Spectator UI: no player selection, scoring forms, or tournament actions. */
export function ViewerApp({ state, connected }: { state: Tournament; connected: boolean }) {
  const [muted, setMutedState] = useState(isMuted());
  const round = state.rounds.at(-1);
  const byId = useMemo(() => new Map(state.players.map(p => [p.id, p])), [state.players]);
  const hasRound = !!round && (state.phase === 'reveal' || state.phase === 'playing' || state.phase === 'finale');
  const done = round?.tables.filter(table => table.scores !== null).length ?? 0;
  return (
    <div className={`app viewer ${hasRound ? 'with-board' : ''}`}>
      <header className="topbar">
        <div className="logo"><span className="logo-suits">♠<i>♥</i></span><span>Nanni<b>Euchre</b></span></div>
        <div className="topbar-actions">
          <span className="viewer-role"><Eye size={17} /> Live viewer · Read only</span>
          <span className={`save-pill ${connected ? '' : 'bad'}`}>{connected ? '● Live' : '● Reconnecting'}</span>
          <button className="icon-btn" aria-label={muted ? 'Unmute' : 'Mute'} onClick={() => { setMuted(!muted); setMutedState(!muted); }}>
            <Volume2 size={19} />
          </button>
          <button className="icon-btn" aria-label="Toggle full screen" title="Full screen for TV" onClick={() =>
            document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
          }><Maximize size={20} /></button>
        </div>
      </header>
      {!connected && <div className="offline">Reconnecting to the host computer…</div>}
      <main className="main">
        {!hasRound ? (
          <section className="panel viewer-waiting">
            <div className="eyebrow"><Eye size={15} /> SPECTATOR DISPLAY</div>
            <h1 className="phone-title">{state.name}</h1>
            <p className="muted">{state.phase === 'tableSetup'
              ? 'The host is preparing the tables. The first round will appear here automatically.'
              : 'The tournament has not started yet. This screen will update automatically.'}</p>
            <div className="viewer-stats">
              <div><strong>{state.players.length}</strong><span>Players registered</span></div>
              <div><strong>{tableCount(state.players.length)}</strong><span>Tables</span></div>
              <div><strong>{state.totalRounds}</strong><span>Planned rounds</span></div>
            </div>
            {state.players.length > 0 && <div className="viewer-roster">
              {state.players.map(player => <span key={player.id} className="chip">
                <AvatarView avatar={player.avatar} size={30} />{player.name}
              </span>)}
            </div>}
          </section>
        ) : (
          <div className="viewer-play">
            <div className="play-head">
              <div>
                <div className="eyebrow">{state.name}</div>
                <h1 className="round-title">Round {round.number} <span className="of">of {state.totalRounds}</span></h1>
              </div>
              <span className="viewer-role">Spectating · Scores update live</span>
            </div>
            <div className="progress"><div className="progress-bar" style={{ width: `${done / round.tables.length * 100}%` }} /><span>{done}/{round.tables.length} tables scored</span></div>
            <div className="table-grid">
              {round.tables.map((table, i) => (
                <TableCard key={table.id} table={table} number={i + 1} name={state.tableNames[i]}
                  byId={byId} canEdit={false} notify={() => undefined} />
              ))}
            </div>
            {!!round.sittingOut.length && <div className="sitting-out">
              <span>Sitting out this round:</span>
              {round.sittingOut.map(id => <span className="chip" key={id}>
                <AvatarView avatar={byId.get(id)!.avatar} size={28}/>{byId.get(id)!.name}
              </span>)}
            </div>}
            <p className="viewer-note">Physical table locations: 1–3 downstairs, 4–6 upstairs. No controls are available on this screen.</p>
          </div>
        )}
      </main>
      {hasRound && <Scoreboard state={state}/>}
      {state.phase === 'reveal' && <Reveal state={state} controls={false} me={null}/>}
      {state.phase === 'finale' && <Finale state={state} controls={false} me={null}/>}
    </div>
  );
}
