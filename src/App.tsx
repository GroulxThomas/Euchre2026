import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Eye, Maximize, RotateCcw, Upload, Volume2, VolumeX, WifiOff } from 'lucide-react';
import { act, useMe, useServer } from './api';
import { tableCount, type Tournament } from './engine';
import { AvatarView } from './avatars';
import { ConfettiCanvas, confetti } from './fx';
import { Finale } from './Finale';
import { Play, TableCard } from './Play';
import { PlayerForm } from './PlayerForm';
import { Reveal } from './Reveal';
import { Scoreboard } from './Scoreboard';
import { Setup } from './Setup';
import { TableSetup } from './TableSetup';
import { ViewerApp } from './Viewer';
import { chooseView } from './viewMode';
import { isMuted, setMuted, sfx, unlockAudioOnGesture } from './sound';

type Toast = { id: number; message: string; kind: 'error' | 'info' };
type Notify = (message: string, kind?: 'error' | 'info') => void;

function useToasts(): [Toast[], Notify] {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);
  const notify = useCallback<Notify>((message, kind = 'info') => {
    const id = next.current++;
    setToasts(t => [...t.slice(-2), { id, message, kind }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), kind === 'error' ? 5000 : 3500);
  }, []);
  return [toasts, notify];
}

function SoundToggle() {
  const [off, setOff] = useState(isMuted());
  return (
    <button className="icon-btn" aria-label={off ? 'Unmute' : 'Mute'} title={off ? 'Sound off' : 'Sound on'}
      onClick={() => { setMuted(!off); setOff(!off); if (off) sfx.pop(); }}>
      {off ? <VolumeX /> : <Volume2 />}
    </button>
  );
}

function Logo() {
  return <div className="logo"><span className="logo-suits">♠<i>♥</i></span><span>Nanni<b>Euchre</b></span></div>;
}

export default function App() {
  const server = useServer();
  const [toasts, notify] = useToasts();
  const greeted = useRef(false);

  useEffect(() => { unlockAudioOnGesture(); }, []);
  useEffect(() => {
    if (!server.state || greeted.current) return;
    greeted.current = true;
    if (server.isHost && server.state.phase !== 'setup') notify('Welcome back! Picked up right where you left off.');
  }, [server.state, server.isHost, notify]);

  if (!server.state) {
    return (
      <div className="loading">
        <div className="deck" aria-hidden="true">{['♠', '♥', '♣', '♦'].map((s, i) => <div key={i} className={`deck-card c${i}`}>{s}</div>)}</div>
        <p>{server.connected ? 'Shuffling…' : 'Connecting to the host computer…'}</p>
      </div>
    );
  }

  const mode = chooseView(
    server.isHost,
    location.pathname,
    location.search,
    window.innerWidth
  );
  return (
    <>
      <div className="felt" aria-hidden="true" />
      {mode === 'host'
        ? <HostApp state={server.state} joinUrls={server.joinUrls} notify={notify} connected={server.connected} />
        : mode === 'viewer'
          ? <ViewerApp state={server.state} connected={server.connected} />
          : <PhoneApp state={server.state} notify={notify} connected={server.connected} />}
      <ConfettiCanvas />
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map(t => <div key={t.id} className={`toast ${t.kind}`}>{t.message}</div>)}
      </div>
    </>
  );
}

function ConnectionBanner({ connected }: { connected: boolean }) {
  if (connected) return null;
  return <div className="offline"><WifiOff size={16} /> Reconnecting… your progress is safe on the host computer.</div>;
}

function HostApp({ state, joinUrls, notify, connected }: { state: Tournament; joinUrls: string[]; notify: Notify; connected: boolean }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const showBoard = state.phase !== 'setup' && state.phase !== 'tableSetup';

  const importBackup = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      if (!confirm('Replace the current tournament with this backup?')) return;
      await act({ type: 'import', state: data });
      sfx.levelUp();
      notify('Backup restored!');
    } catch (e) {
      sfx.error();
      notify(e instanceof SyntaxError ? 'That file is not a valid NanniEuchre backup.' : (e as Error).message, 'error');
    }
  };

  return (
    <div className={`app host ${showBoard ? 'with-board' : ''}`}>
      <header className="topbar">
        <Logo />
        <div className="topbar-actions">
          <span className={`save-pill ${connected ? '' : 'bad'}`}>{connected ? '● Autosaved' : '● Offline'}</span>
          <SoundToggle />
          {joinUrls[0] && <a className="viewer-host-link" href={`${joinUrls[0]}/viewer`} target="_blank" rel="noreferrer" title="Open read-only spectator display on another computer">
            <Eye size={17} /> Viewer link
          </a>}
          <button className="icon-btn" aria-label="Full screen" title="Full screen" onClick={() => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()}><Maximize /></button>
          <a className="icon-btn" href="/api/backup" download aria-label="Export backup" title="Export backup"><Download /></a>
          <button className="icon-btn" aria-label="Import backup" title="Import backup" onClick={() => fileInput.current?.click()}><Upload /></button>
          <button className="icon-btn" aria-label="New tournament" title="New tournament" onClick={async () => {
            if (!confirm('Start a new tournament? Players are kept, scores are cleared. Export a backup first if you want to keep this one.')) return;
            const clear = state.players.length > 0 && confirm('Also clear the player list?');
            await act({ type: 'reset', keepPlayers: !clear });
          }}><RotateCcw /></button>
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importBackup(f); }} />
        </div>
      </header>
      <ConnectionBanner connected={connected} />
      <main className="main">
        {state.phase === 'setup' && <Setup state={state} joinUrls={joinUrls} notify={notify} />}
        {state.phase === 'tableSetup' && <TableSetup state={state} notify={notify} />}
        {showBoard && <Play state={state} joinUrls={joinUrls} notify={notify} />}
      </main>
      {showBoard && <Scoreboard state={state} />}
      {state.phase === 'reveal' && <Reveal state={state} controls me={null} />}
      {state.phase === 'finale' && <Finale state={state} controls me={null} />}
    </div>
  );
}

function PhoneApp({ state, notify, connected }: { state: Tournament; notify: Notify; connected: boolean }) {
  const [me, setMe] = useMe(state);
  const [picking, setPicking] = useState(false);
  const player = state.players.find(p => p.id === me);
  const byId = useMemo(() => new Map(state.players.map(p => [p.id, p])), [state.players]);
  const round = state.rounds.at(-1);

  const who = (
    <section className="panel">
      <h2>Who are you?</h2>
      <div className="pick-grid">
        {state.players.map(p => (
          <button key={p.id} className="pick" onClick={() => { sfx.pop(); setMe(p.id); setPicking(false); }}>
            <AvatarView avatar={p.avatar} size={56} /><span>{p.name}</span>
          </button>
        ))}
      </div>
    </section>
  );

  let body: React.ReactNode;
  if (state.phase === 'tableSetup') body = <section className="panel center-text"><h1 className="phone-title">Almost ready!</h1><p className="muted">The host is naming the tournament tables.</p></section>;
  else if (picking) body = who;
  else if (state.phase === 'setup' && !player) {
    body = (
      <>
        <section className="panel">
          <h1 className="phone-title">Join <em>{state.name}</em></h1>
          <PlayerForm submitLabel="I'm in!" onError={m => notify(m, 'error')} onSubmit={async (name, avatar, upstairsOnly) => {
            try {
              const { playerId } = await act({ type: 'join', name, avatar, upstairsOnly });
              if (playerId) setMe(playerId);
              sfx.win(); confetti({ y: 0.3, count: 100 });
              return true;
            } catch (e) { sfx.error(); notify((e as Error).message, 'error'); return false; }
          }} />
        </section>
        {state.players.length > 0 && <button className="btn ghost wide" onClick={() => setPicking(true)}>Already on the list? Tap here</button>}
      </>
    );
  } else if (state.phase === 'setup' && player) {
    body = (
      <section className="panel center-text">
        <AvatarView avatar={player.avatar} size={140} className="pop-in" />
        <h1 className="phone-title">You're in, {player.name}!</h1>
        <p className="muted">{state.players.length} players · {tableCount(state.players.length)} tables · {state.totalRounds} rounds</p>
        <p className="pulse-text">Waiting for the host to deal…</p>
        <div className="mini-roster">{state.players.map(p => <AvatarView key={p.id} avatar={p.avatar} size={36} name={p.name} />)}</div>
      </section>
    );
  } else if (!player) {
    body = <>{who}<Scoreboard state={state} compact /></>;
  } else {
    const tableIndex = round?.tables.findIndex(t => t.teams.flat().includes(player.id)) ?? -1;
    const table = tableIndex >= 0 ? round!.tables[tableIndex] : null;
    body = (
      <>
        <div className="phone-round">Round {round?.number} of {state.totalRounds}</div>
        {table
          ? <TableCard table={table} number={tableIndex + 1} name={state.tableNames[tableIndex]} byId={byId} canEdit playerId={player.id} me={player.id} notify={notify} big />
          : <section className="panel center-text"><div className="big-emoji">🍿</div><h2>You're sitting out this round</h2><p className="muted">Grab a snack. You'll be back next round.</p></section>}
        <Scoreboard state={state} me={player.id} compact />
      </>
    );
  }

  return (
    <div className="app phone">
      <header className="topbar">
        <Logo />
        <div className="topbar-actions">
          {player && state.phase !== 'tableSetup' && <button className="me-pill" onClick={() => setPicking(p => !p)} title="Switch player"><AvatarView avatar={player.avatar} size={28} />{player.name}</button>}
          <SoundToggle />
        </div>
      </header>
      <ConnectionBanner connected={connected} />
      <main className="main">{body}</main>
      {state.phase === 'reveal' && !picking && <Reveal state={state} controls={false} me={me} />}
      {state.phase === 'finale' && !picking && <Finale state={state} controls={false} me={me} />}
    </div>
  );
}

