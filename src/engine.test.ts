import { describe, expect, it } from 'vitest';
import {
  assignTables, awards, chooseSittingOut, newTournament, parseTournament, recordScore, relationships, rotatePhysicalTables,
  standings, startRound, tableCount, validScores, type Player, type Round, type Tournament,
} from './engine';

const makePlayers = (n: number): Player[] =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}`, avatar: { kind: 'preset', index: i % 12 } }));

const tournament = (n: number, rounds = 3): Tournament => ({ ...newTournament(), players: makePlayers(n), totalRounds: rounds });

function playRound(state: Tournament, scores: [number, number] = [10, 5]): Tournament {
  let next: Tournament = { ...startRound(state), phase: 'playing' };
  for (const table of next.rounds.at(-1)!.tables) next = recordScore(next, next.rounds.length, table.id, scores);
  return next;
}

describe('euchre scoring', () => {
  it('accepts a winner at 10–13 and a loser at 0–9 only', () => {
    expect(validScores(10, 9)).toBe(true);
    expect(validScores(0, 13)).toBe(true);
    expect(validScores(10, 10)).toBe(false);
    expect(validScores(9, 8)).toBe(false);
    expect(validScores(14, 2)).toBe(false);
    expect(validScores(10.5, 2)).toBe(false);
  });
});

describe('table sizing and sit-outs', () => {
  it('uses one table per four players, capped at six', () => {
    expect(tableCount(12)).toBe(3);
    expect(tableCount(15)).toBe(3);
    expect(tableCount(27)).toBe(6);
  });

  it('rotates sit-outs so nobody sits twice before everyone sits once', () => {
    let state = tournament(14, 7);
    const byes = new Map<string, number>();
    for (let r = 0; r < 7; r++) {
      state = playRound(state);
      for (const id of state.rounds.at(-1)!.sittingOut) byes.set(id, (byes.get(id) ?? 0) + 1);
    }
    expect([...byes.values()].every(v => v === 1)).toBe(true);
    expect(byes.size).toBe(14);
  });

  it('does not pick sit-outs when players fill tables exactly', () => {
    expect(chooseSittingOut(makePlayers(12), [])).toEqual([]);
  });
});

describe('familiarity-minimizing assignment', () => {
  it('scores same table +1 and partners +1 more', () => {
    const rounds: Round[] = [{ number: 1, sittingOut: [], tables: [{ id: 't', teams: [['a', 'b'], ['c', 'd']], scores: null }] }];
    const map = relationships(rounds);
    expect(map.get('a|b')).toBe(2);
    expect(map.get('a|c')).toBe(1);
  });

  it('finds the lowest possible maximum familiarity for round two', () => {
    const players = makePlayers(8);
    const round1: Round = {
      number: 1, sittingOut: [], tables: [
        { id: 't1', teams: [['p0', 'p1'], ['p2', 'p3']], scores: [10, 2] },
        { id: 't2', teams: [['p4', 'p5'], ['p6', 'p7']], scores: [10, 2] },
      ],
    };
    for (let trial = 0; trial < 20; trial++) {
      const tables = assignTables(players, [round1]);
      const after = relationships([round1, { number: 2, sittingOut: [], tables }]);
      expect(Math.max(...after.values())).toBe(2);
    }
  });
});

describe('standings and awards', () => {
  it('awards one point per win and tracks close calls and skunks', () => {
    let state: Tournament = { ...startRound(tournament(8, 1)), phase: 'playing' };
    const [t1, t2] = state.rounds[0].tables;
    state = recordScore(state, 1, t1.id, [11, 9]);
    state = recordScore(state, 1, t2.id, [0, 10]);
    const rows = standings(state);
    const byId = new Map(rows.map(r => [r.player.id, r]));
    for (const id of t1.teams[0]) expect(byId.get(id)!.wins).toBe(1);
    for (const id of t1.teams[1]) expect(byId.get(id)!.closeCalls).toBe(1);
    for (const id of t2.teams[0]) expect(byId.get(id)!.skunks).toBe(1);
    const titles = awards({ ...state, phase: 'finale' }).map(a => a.title);
    expect(titles).toContain('So Close, So Often');
    expect(titles).toContain('The Skunk Whisperer');
    expect(titles).toContain('Average Joe');
  });

  it('rejects scoring a non-current round', () => {
    let state = playRound(tournament(4, 2));
    state = { ...startRound(state), phase: 'playing' };
    expect(() => recordScore(state, 1, state.rounds[0].tables[0].id, [10, 3])).toThrow();
  });
});

describe('save and restore', () => {
  it('round-trips a mid-tournament state with sit-outs', () => {
    const state = playRound(tournament(13, 3));
    expect(parseTournament(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('rejects tampered backups', () => {
    const state = playRound(tournament(8, 3));
    const bad = JSON.parse(JSON.stringify(state));
    bad.rounds[0].tables[0].scores = [10, 10];
    expect(() => parseTournament(bad)).toThrow();
  });
});

describe('named physical tables', () => {
  it('migrates an older backup with no table names', () => {
    const old = JSON.parse(JSON.stringify(tournament(8)));
    delete old.tableNames;
    expect(parseTournament(old).tableNames).toEqual(newTournament().tableNames);
  });
  it('restores an unfinished table setup on restart', () => {
    const state = { ...tournament(8), phase: 'tableSetup' as const };
    expect(parseTournament(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });
  it('rejects malformed table names', () => {
    const state = tournament(8);
    expect(() => parseTournament({ ...state, tableNames: ['same', 'same'] })).toThrow();
  });
  it('assigns existing groups to different physical tables when possible', () => {
    const first: Round = { number: 1, sittingOut: [], tables: [
      { id: 'a', teams: [['p0', 'p1'], ['p2', 'p3']], scores: [10, 3] },
      { id: 'b', teams: [['p4', 'p5'], ['p6', 'p7']], scores: [10, 3] },
    ] };
    const next: Round['tables'] = [
      { id: 'c', teams: [['p0', 'p1'], ['p2', 'p3']], scores: null },
      { id: 'd', teams: [['p4', 'p5'], ['p6', 'p7']], scores: null },
    ];
    expect(rotatePhysicalTables(next, [first]).map(t => t.id)).toEqual(['d', 'c']);
  });
});

describe('six themed default table names and floor grouping', () => {
  it('provides the requested names in downstairs/upstairs order', async () => {
    const { tableFloor } = await import('./engine');
    expect(newTournament().tableNames).toEqual(["Don't sleep on a loaner","Let's get physical, physical","Pitchin' in the italian kitchen","Don't be afraid to take whisks","Sing us a song, you're the piano man","Little stockings, big dreams"]);
    expect(Array.from({ length: 6 }, (_, i) => tableFloor(i))).toEqual([
      'Downstairs', 'Downstairs', 'Downstairs', 'Upstairs', 'Upstairs', 'Upstairs',
    ]);
  });
  it('upgrades uncustomized table names on pre-existing setup saves', () => {
    const legacy = { ...tournament(8), tableNames: Array.from({ length: 6 }, (_, i) => `Table ${i + 1}`) };
    expect(parseTournament(legacy).tableNames).toEqual(newTournament().tableNames);
  });
  it('preserves custom names on existing saves', () => {
    const state = { ...tournament(8), tableNames: ['Kitchen', 'Piano', 'Lounge', 'A', 'B', 'C'] };
    expect(parseTournament(state).tableNames).toEqual(state.tableNames);
  });
});

describe('upstairs-only accessible seating', () => {
  const guests = (n: number, restricted: number) =>
    makePlayers(n).map((p, i) => ({ ...p, upstairsOnly: i < restricted }));
  it('prevents downstairs seating while preserving round participant counts', () => {
    for (const [total, restricted] of [[16, 1], [20, 5], [24, 12], [27, 12]]) {
      let state: Tournament = { ...tournament(total, 5), players: guests(total, restricted) };
      for (let i = 0; i < 5; i++) {
        state = playRound(state);
        state.rounds.at(-1)!.tables.forEach((table, index) => {
          if (index < 3) expect(table.teams.flat().every(id =>
            !state.players.find(p => p.id === id)!.upstairsOnly)).toBe(true);
        });
        expect(state.rounds.at(-1)!.tables).toHaveLength(tableCount(total));
      }
    }
  });
  it('uses available sit-outs for restricted players when upstairs is full', async () => {
    const { seatingConstraintError } = await import('./engine');
    let state: Tournament = { ...tournament(17, 3), players: guests(17, 5) };
    expect(seatingConstraintError(state.players)).toBe(null);
    for (let i = 0; i < 3; i++) {
      state = playRound(state);
      const round = state.rounds.at(-1)!;
      expect(round.sittingOut).toHaveLength(1);
      expect(state.players.find(p => p.id === round.sittingOut[0])!.upstairsOnly).toBe(true);
      expect(round.tables.slice(0, 3).every(t => t.teams.flat().every(id =>
        !state.players.find(p => p.id === id)!.upstairsOnly))).toBe(true);
    }
    expect(new Set(state.rounds.flatMap(round => round.sittingOut)).size).toBe(3);
  });
  it('explains when upstairs seating cannot work', async () => {
    const { seatingConstraintError } = await import('./engine');
    expect(seatingConstraintError(guests(12, 1))).toMatch(/16 registered/);
    expect(seatingConstraintError(guests(16, 5))).toMatch(/upstairs seats/);
    expect(seatingConstraintError(guests(17, 6))).toMatch(/upstairs seats/);
    expect(seatingConstraintError(guests(24, 13))).toMatch(/upstairs seats/);
    expect(() => startRound({ ...tournament(16), players: guests(16, 5) })).toThrow();
  });
  it('preserves new and legacy saved seating preference data', () => {
    const current = { ...tournament(16), players: guests(16, 2) };
    expect(parseTournament(JSON.parse(JSON.stringify(current))).players).toEqual(current.players);
    const legacy = { ...tournament(16) };
    expect(parseTournament(JSON.parse(JSON.stringify(legacy))).players.every(p => !p.upstairsOnly)).toBe(true);
    expect(() => parseTournament({ ...current, players: [{ ...current.players[0], upstairsOnly: 'yes' }, ...current.players.slice(1)] })).toThrow();
  });
});

describe('award accuracy and championship ceremony', () => {
  function scripted(scoresPerRound: [number, number][]): Tournament {
    const rounds: Round[] = scoresPerRound.map((scores, index) => ({
      number: index + 1,
      sittingOut: [],
      tables: [{
        id: `round-${index + 1}`,
        teams: [['p0', 'p1'], ['p2', 'p3']],
        scores,
      }],
    }));
    return { ...tournament(4, scoresPerRound.length), phase: 'finale', rounds };
  }

  it('always crowns the true first-place player or players last', () => {
    const state = scripted([[10, 5], [10, 8], [7, 10], [11, 4]]);
    const list = awards(state);
    const champion = list.at(-1)!;
    expect(champion.id).toBe('champion');
    expect(champion.title).toBe('Tournament Champions');
    expect(champion.players.map(p => p.id)).toEqual(['p0', 'p1']);
    expect(champion.value).toContain('3 wins');
    expect(standings(state).filter(row => row.rank === 1).map(r => r.player.id))
      .toEqual(champion.players.map(p => p.id));
  });

  it('uses point difference to break ties on wins', () => {
    const state = scripted([[10, 2], [10, 3], [9, 10], [2, 10]]);
    // Both teams have two wins; team 0 has a greater cumulative point difference.
    const champion = awards(state).at(-1)!;
    expect(champion.id).toBe('champion');
    expect(champion.players.map(p => p.id)).toEqual(['p0', 'p1']);
  });

  it('counts genuine switches between wins and losses, not score variance', () => {
    const state = scripted([[10, 5], [5, 10], [11, 8], [7, 10]]);
    const flip = awards(state).find(a => a.id === 'flipFlopper')!;
    expect(flip.players.map(p => p.id)).toEqual(['p0', 'p1', 'p2', 'p3']);
    expect(flip.value).toBe('3 win/loss switches');
  });

  it('omits Flip-Flopper when there are fewer than three games or no switches', () => {
    expect(awards(scripted([[10, 5], [5, 10]])).some(a => a.id === 'flipFlopper')).toBe(false);
    expect(awards(scripted([[10, 5], [11, 9], [13, 0]])).some(a => a.id === 'flipFlopper')).toBe(false);
  });

  it('keeps Average Joe based on median TOTAL points scored', () => {
    const state = scripted([[10, 9], [10, 9], [10, 9]]);
    const average = awards(state).find(a => a.id === 'average')!;
    expect(average.value).toBe('Middle score: 28.5 points');
    expect(average.players.map(p => p.id)).toEqual(['p0', 'p1', 'p2', 'p3']);
  });

  it('skips skunk and close-call awards when nobody meets their criteria', () => {
    const list = awards(scripted([[10, 5], [10, 5], [10, 5]]));
    expect(list.some(a => a.id === 'skunk' || a.id === 'close')).toBe(false);
    expect(list.at(-1)?.id).toBe('champion');
  });
});

describe('NanniEuchre event branding', () => {
  it('uses the annual event title for a new tournament', () => {
    expect(newTournament().name).toBe('Annual Nanni Euchre Tournament');
  });
  it('upgrades only the old default title in existing saves', () => {
    const old = { ...tournament(8), name: 'Friday Night Euchre' };
    expect(parseTournament(old).name).toBe('Annual Nanni Euchre Tournament');
    const custom = { ...tournament(8), name: 'Family Euchre Cup' };
    expect(parseTournament(custom).name).toBe('Family Euchre Cup');
  });
});
