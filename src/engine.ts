export type Avatar = { kind: 'preset'; index: number } | { kind: 'photo'; url: string };

export interface Player {
  id: string;
  name: string;
  avatar: Avatar;
  upstairsOnly?: boolean;
}

export type Team = [string, string];

export interface Table {
  id: string;
  teams: [Team, Team];
  scores: [number, number] | null;
}

export interface Round {
  number: number;
  tables: Table[];
  sittingOut: string[];
}

export interface Tournament {
  version: 1;
  name: string;
  players: Player[];
  totalRounds: number;
  rounds: Round[];
  tableNames: string[];
  phase: 'setup' | 'tableSetup' | 'reveal' | 'playing' | 'finale';
  revealStep: number;
  finaleStep: number;
  updatedAt: string;
}

export interface Standing {
  player: Player;
  wins: number;
  losses: number;
  points: number;
  against: number;
  played: number;
  closeCalls: number;
  skunks: number;
  perfects: number;
  comebacks: number;
  byes: number;
  bestStreak: number;
  biggestWin: number;
  rank: number;
}

export const MAX_PLAYERS = 27;
export const MAX_TABLES = 6;
export const MAX_ROUNDS = 30;
export const PRESET_COUNT = 12;
export const MAX_TABLE_NAME_LENGTH = 60;
export const defaultTableNames = (): string[] => [
  "Don't sleep on a loaner",
  "Let's get physical, physical",
  "Pitchin' in the italian kitchen",
  "Don't be afraid to take whisks",
  "Sing us a song, you're the piano man",
  "Little stockings, big dreams"
];
export const tableFloor = (index: number): 'Downstairs' | 'Upstairs' => index < 3 ? 'Downstairs' : 'Upstairs';

export function upstairsCapacity(playerCount: number): number {
  return Math.max(0, tableCount(playerCount) - 3) * 4;
}

// A preferred seat must exist for each upstairs-only guest in each round,
// allowing for the normal number of scheduled sit-outs.
export function seatingConstraintError(players: Player[]): string | null {
  const restricted = players.filter(p => p.upstairsOnly).length;
  if (!restricted) return null;
  const capacity = upstairsCapacity(players.length);
  if (!capacity) return 'Upstairs-only players need at least 16 registered players (4 tables) before anyone can be seated upstairs.';
  const byes = players.length - tableCount(players.length) * 4;
  if (restricted > capacity + byes) {
    return `${restricted} players need upstairs seating, but only ${capacity} upstairs seats and ${byes} sit-out spots are available per round. Add players to open another upstairs table or adjust preferences.`;
  }
  return null;
}

export function newTournament(): Tournament {
  return {
    version: 1,
    name: 'Annual Nanni Euchre Tournament',
    players: [],
    totalRounds: 6,
    rounds: [],
    tableNames: defaultTableNames(),
    phase: 'setup',
    revealStep: 0,
    finaleStep: 0,
    updatedAt: new Date().toISOString(),
  };
}

export function validScores(a: number, b: number): boolean {
  return Number.isInteger(a) && Number.isInteger(b) &&
    Math.min(a, b) >= 0 && Math.min(a, b) <= 9 &&
    Math.max(a, b) >= 10 && Math.max(a, b) <= 13;
}

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function relationships(rounds: Round[]): Map<string, number> {
  const result = new Map<string, number>();

  for (const round of rounds) {
    for (const table of round.tables) {
      const ids = table.teams.flat();

      for (let i = 0; i < 4; i++) {
        for (let j = i + 1; j < 4; j++) {
          const key = pairKey(ids[i], ids[j]);

          result.set(
            key,
            (result.get(key) ?? 0) +
              (Math.floor(i / 2) === Math.floor(j / 2) ? 2 : 1)
          );
        }
      }
    }
  }

  return result;
}

function shuffle<T>(values: T[], random: () => number): T[] {
  const copy = [...values];

  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return copy;
}

// Minimize the maximum resulting relationship first, then its squared distribution.
// Random restarts keep equivalent configurations unpredictable; this is a heuristic,
// not a claim of a globally optimal solution.

export function tableCount(playerCount: number): number {
  return Math.min(MAX_TABLES, Math.floor(playerCount / 4));
}

// Players with the fewest sit-outs so far sit out next; ties broken randomly.

export function chooseSittingOut(
  players: Player[],
  rounds: Round[],
  random = Math.random
): string[] {
  const count = players.length - tableCount(players.length) * 4;

  if (count <= 0) return [];

  const byes = new Map(players.map(p => [p.id, 0]));

  for (const round of rounds) {
    for (const id of round.sittingOut) {
      byes.set(id, (byes.get(id) ?? 0) + 1);
    }
  }

  const lastRound = new Set(rounds.at(-1)?.sittingOut ?? []);

  // First reserve any necessary sit-outs for restricted players, preserving
  // fairness within that group. Remaining sit-outs follow the normal order.
  const ordered = shuffle(players, random).sort(
    (a, b) => byes.get(a.id)! - byes.get(b.id)! ||
      Number(lastRound.has(a.id)) - Number(lastRound.has(b.id))
  );
  const excess = Math.max(0, players.filter(p => p.upstairsOnly).length - upstairsCapacity(players.length));
  const mandatory = ordered.filter(p => p.upstairsOnly).slice(0, excess);
  const chosen = [...mandatory];
  for (const player of ordered) {
    if (chosen.length >= count) break;
    if (!chosen.includes(player)) chosen.push(player);
  }
  return chosen.map(p => p.id);
}

export function assignTables(
  players: Player[],
  rounds: Round[],
  random = Math.random,
  upstairsOnly = new Set<string>()
): Table[] {
  if (
    players.length < 4 ||
    players.length > MAX_PLAYERS ||
    players.length % 4 !== 0 ||
    players.length / 4 > MAX_TABLES
  ) {
    throw new Error('Tables need 4–24 seated players, in groups of four.');
  }

  const history = relationships(rounds);
  const n = players.length;

  const matrix = players.map(a =>
    players.map(b => history.get(pairKey(a.id, b.id)) ?? 0)
  );

  let baseMax = 0;
  let baseEnergy = 0;

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      baseMax = Math.max(baseMax, matrix[i][j]);
      baseEnergy += matrix[i][j] ** 2;
    }
  }

  const evaluate = (order: number[]): [number, number] => {
    let max = baseMax;
    let energy = baseEnergy;

    for (let t = 0; t < n; t += 4) {
      for (let i = 0; i < 4; i++) {
        for (let j = i + 1; j < 4; j++) {
          const old = matrix[order[t + i]][order[t + j]];

          const increment =
            Math.floor(i / 2) === Math.floor(j / 2) ? 2 : 1;

          max = Math.max(max, old + increment);

          energy += (old + increment) ** 2 - old ** 2;
        }
      }
    }

    return [max, energy];
  };

  const better = (a: [number, number], b: [number, number]) =>
    a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);

  const indices = players.map((_, i) => i);
  const downstairsSeats = Math.min(3, n / 4) * 4;
  const restricted = indices.filter(i => upstairsOnly.has(players[i].id));
  const flexible = indices.filter(i => !upstairsOnly.has(players[i].id));
  if (restricted.length > n - downstairsSeats) {
    throw new Error('Too many upstairs-only players are seated for the upstairs tables.');
  }
  // Start every optimization attempt from a valid physical-table arrangement.
  // The optimizer may swap flexible players across floors, but never force a
  // restricted player into a downstairs seat.
  const validOrder = () => {
    const flexibleOrder = shuffle(flexible, random);
    const downstairs = flexibleOrder.slice(0, downstairsSeats);
    const upstairs = shuffle([...flexibleOrder.slice(downstairsSeats), ...restricted], random);
    return [...downstairs, ...upstairs];
  };
  const valid = (order: number[]) =>
    order.slice(0, downstairsSeats).every(index => !upstairsOnly.has(players[index].id));

  let best = validOrder();
  let bestScore = evaluate(best);

  for (let restart = 0; restart < 36; restart++) {
    const order = validOrder();
    let score = evaluate(order);

    for (let step = 0; step < 180; step++) {
      const a = Math.floor(random() * n);
      const b = Math.floor(random() * n);

      [order[a], order[b]] = [order[b], order[a]];
      if (!valid(order)) {
        [order[a], order[b]] = [order[b], order[a]];
        continue;
      }

      const next = evaluate(order);

      if (
        better(next, score) ||
        (next[0] === score[0] && next[1] === score[1])
      ) {
        score = next;
      } else {
        [order[a], order[b]] = [order[b], order[a]];
      }

      if (better(score, bestScore)) {
        best = [...order];
        bestScore = score;
      }
    }
  }

  return Array.from({ length: n / 4 }, (_, i) => ({
    id: crypto.randomUUID(),
    teams: [
      [players[best[i * 4]].id, players[best[i * 4 + 1]].id],
      [players[best[i * 4 + 2]].id, players[best[i * 4 + 3]].id],
    ],
    scores: null,
  }));
}

// Assign optimized groups to physical table locations with the fewest past visits.
export function rotatePhysicalTables(tables: Table[], rounds: Round[], random = Math.random, upstairsRestrictions = new Set<string>()): Table[] {
  if (tables.length < 2 || rounds.length === 0) return tables;
  const visits = new Map<string, number[]>();
  const last = new Map<string, number>();
  for (const round of rounds) round.tables.forEach((table, slot) => {
    for (const id of table.teams.flat()) {
      const counts = visits.get(id) ?? Array(tables.length).fill(0);
      counts[slot]++;
      visits.set(id, counts);
    }
  });
  rounds.at(-1)!.tables.forEach((table, slot) => table.teams.flat().forEach(id => last.set(id, slot)));
  let best = [...tables];
  let bestScore = Infinity;
  const occupied = new Set<number>();
  const restrictedGroups = tables.map(t => t.teams.flat().some(id =>
    upstairsRestrictions.has(id)
  ));
  function search(order: Table[], score: number) {
    if (order.length === tables.length) {
      if (score < bestScore || (score === bestScore && random() < 0.5)) {
        bestScore = score;
        best = [...order];
      }
      return;
    }
    const slot = order.length;
    for (let i = 0; i < tables.length; i++) {
      if (occupied.has(i) || (slot < 3 && restrictedGroups[i])) continue;
      const penalty = tables[i].teams.flat().reduce((sum, id) => {
        const count = visits.get(id)?.[slot] ?? 0;
        return sum + (count ? 100 + 10 * count * count : 0) + (last.get(id) === slot ? 20 : 0);
      }, 0);
      if (score + penalty > bestScore) continue;
      occupied.add(i);
      search([...order, tables[i]], score + penalty);
      occupied.delete(i);
    }
  }
  search([], 0);
  return best;
}

export function standings(state: Tournament): Standing[] {
  const rows = new Map(
    state.players.map(player => [
      player.id,
      {
        player,
        wins: 0,
        losses: 0,
        points: 0,
        against: 0,
        played: 0,
        closeCalls: 0,
        skunks: 0,
        perfects: 0,
        comebacks: 0,
        byes: 0,
        bestStreak: 0,
        biggestWin: 0,
        rank: 0,
      },
    ])
  );

  const streak = new Map<string, number>();

  for (const round of state.rounds) {
    for (const id of round.sittingOut) {
      const row = rows.get(id);
      if (row) row.byes++;
    }

    for (const table of round.tables) {
      if (!table.scores) continue;

      const scores = table.scores;

      table.teams.forEach((team, side) => {
        const points = scores[side];
        const against = scores[1 - side];

        for (const id of team) {
          const row = rows.get(id)!;

          row.played++;
          row.points += points;
          row.against += against;

          if (points > against) {
            row.wins++;

            const current = (streak.get(id) ?? 0) + 1;

            streak.set(id, current);

            row.bestStreak = Math.max(row.bestStreak, current);
            row.biggestWin = Math.max(
              row.biggestWin,
              points - against
            );

            if (against === 0) row.perfects++;
            if (against === 9) row.comebacks++;
          } else {
            row.losses++;

            streak.set(id, 0);

            if (points === 9) row.closeCalls++;
            if (points === 0) row.skunks++;
          }
        }
      });
    }
  }

  const diff = (row: Standing) => row.points - row.against;

  const sorted = [...rows.values()].sort(
    (a, b) =>
      b.wins - a.wins ||
      diff(b) - diff(a) ||
      b.points - a.points ||
      a.player.name.localeCompare(b.player.name)
  );

  sorted.forEach((row, i) => {
    const prev = sorted[i - 1];

    row.rank =
      prev &&
      prev.wins === row.wins &&
      diff(prev) === diff(row) &&
      prev.points === row.points
        ? prev.rank
        : i + 1;
  });

  return sorted;
}

export function startRound(state: Tournament): Tournament {
  if (state.rounds.length >= state.totalRounds) {
    throw new Error('All rounds have already been scheduled.');
  }

  if (
    state.rounds.some(round =>
      round.tables.some(table => !table.scores)
    )
  ) {
    throw new Error('Finish scoring this round before starting the next.');
  }

  if (state.players.length < 4) {
    throw new Error('Add at least 4 players.');
  }

  const restrictionError = seatingConstraintError(state.players);
  if (restrictionError) throw new Error(restrictionError);
  const sittingOut = chooseSittingOut(state.players, state.rounds);

  const seated = state.players.filter(
    p => !sittingOut.includes(p.id)
  );

  const restricted = new Set(seated.filter(p => p.upstairsOnly).map(p => p.id));

  return {
    ...state,
    rounds: [
      ...state.rounds,
      {
        number: state.rounds.length + 1,
        tables: rotatePhysicalTables(assignTables(seated, state.rounds, Math.random, restricted), state.rounds, Math.random, restricted),
        sittingOut,
      },
    ],
    phase: 'reveal',
    revealStep: 0,
  };
}

export function familiarity(
  state: Tournament,
  a: string,
  b: string
): number {
  return relationships(state.rounds).get(pairKey(a, b)) ?? 0;
}

export function roundComplete(round: Round | undefined): boolean {
  return !!round && round.tables.every(table => table.scores);
}

export function recordScore(
  state: Tournament,
  roundNumber: number,
  tableId: string,
  scores: [number, number]
): Tournament {
  if (state.phase !== 'playing') {
    throw new Error('Scores can only be saved while a round is in play.');
  }

  if (!validScores(...scores)) {
    throw new Error('Winner: 10–13. Other team: 0–9. Whole numbers only.');
  }

  const round = state.rounds.find(
    item => item.number === roundNumber
  );

  if (!round?.tables.some(table => table.id === tableId)) {
    throw new Error('This table could not be found.');
  }

  if (roundNumber !== state.rounds.length) {
    throw new Error('Only the current round can be edited.');
  }

  return {
    ...state,
    rounds: state.rounds.map(item =>
      item.number !== roundNumber
        ? item
        : {
            ...item,
            tables: item.tables.map(table =>
              table.id !== tableId
                ? table
                : { ...table, scores }
            ),
          }
    ),
  };
}

export interface Award {
  id: 'skunk' | 'close' | 'average' | 'flipFlopper' | 'champion';
  title: string;
  subtitle: string;
  value: string;
  players: Player[];
  icon:
    | 'trophy'
    | 'flame'
    | 'heart'
    | 'ghost'
    | 'zap'
    | 'bomb'
    | 'gift'
    | 'gem'
    | 'users'
    | 'spoon';
}

export function awards(state: Tournament): Award[] {
  const rows = standings(state);

  if (!rows.length) return [];

  const result: Award[] = [];

  // --------------------------------------------------
  // 1. The Skunk Whisperer
  // --------------------------------------------------

  const maxSkunks = Math.max(
    ...rows.map(row => row.skunks)
  );

  if (maxSkunks > 0) {
    const winners = rows.filter(
      row => row.skunks === maxSkunks
    );

    result.push({
      id: 'skunk',
      title: 'The Skunk Whisperer',
      subtitle:
        'Lost the most games without scoring a single point. A spectacularly unlucky honour!',
      icon: 'ghost',
      value: `${maxSkunks} zero-point loss${maxSkunks === 1 ? '' : 'es'}`,
      players: winners.map(row => row.player),
    });
  }

  // --------------------------------------------------
  // 2. So Close, So Often
  // --------------------------------------------------

  const maxCloseCalls = Math.max(
    ...rows.map(row => row.closeCalls)
  );

  if (maxCloseCalls > 0) {
    const winners = rows.filter(
      row => row.closeCalls === maxCloseCalls
    );

    result.push({
      id: 'close',
      title: 'So Close, So Often',
      subtitle:
        'Lost the most games after reaching 9 points. Just one point from victory!',
      icon: 'heart',
      value: `${maxCloseCalls} loss${maxCloseCalls === 1 ? '' : 'es'} at 9 points`,
      players: winners.map(row => row.player),
    });
  }

  // --------------------------------------------------
  // 3. Average Joe
  // --------------------------------------------------
  // Recognizes the player whose total points scored
  // are closest to the median across all players.
  //
  // For an even number of players, the median is the
  // average of the two middle point totals.
  //
  // Players tied for closest to the median all win.

  const pointTotals = rows
    .map(row => row.points)
    .sort((a, b) => a - b);

  const middle = Math.floor(pointTotals.length / 2);

  const median =
    pointTotals.length % 2 === 0
      ? (pointTotals[middle - 1] + pointTotals[middle]) / 2
      : pointTotals[middle];

  const medianDistance = (row: Standing) =>
    Math.abs(row.points - median);

  const closestDistance = Math.min(
    ...rows.map(medianDistance)
  );

  const averageJoeWinners = rows.filter(
    row => medianDistance(row) === closestDistance
  );

  result.push({
    id: 'average',
    title: 'Average Joe',
    subtitle:
      'Scored the total number of points closest to the middle of the group. Right down the middle!',
    icon: 'users',
    value: `Middle score: ${median} points`,
    players: averageJoeWinners.map(row => row.player),
  });

  // --------------------------------------------------
  // 4. Flip-Flopper: the most changes between winning
  //    and losing in consecutive games actually played.
  //    Sit-out rounds do not count as games.
  // --------------------------------------------------

  const results = new Map(state.players.map(player => [player.id, [] as boolean[]]));
  for (const round of state.rounds) {
    for (const table of round.tables) {
      if (!table.scores) continue;
      table.teams.forEach((team, side) => {
        const won = table.scores![side] > table.scores![1 - side];
        for (const id of team) results.get(id)?.push(won);
      });
    }
  }

  const flipCounts = rows
    .map(row => {
      const games = results.get(row.player.id) ?? [];
      let switches = 0;
      for (let i = 1; i < games.length; i++) {
        if (games[i] !== games[i - 1]) switches++;
      }
      return { row, games: games.length, switches };
    })
    .filter(item => item.games >= 3);

  const maxSwitches = Math.max(0, ...flipCounts.map(item => item.switches));
  if (maxSwitches > 0) {
    const winners = flipCounts.filter(item => item.switches === maxSwitches);
    result.push({
      id: 'flipFlopper',
      title: 'Flip-Flopper',
      subtitle: 'Switched between winning and losing more often than anyone else. What a roller coaster!',
      icon: 'zap',
      value: `${maxSwitches} win/loss switch${maxSwitches === 1 ? '' : 'es'}`,
      players: winners.map(item => item.row.player),
    });
  }

  // --------------------------------------------------
  // 5. Tournament Champion: use the same ranking and
  //    tiebreakers as the live scoreboard and podium.
  // --------------------------------------------------

  const champions = rows.filter(row => row.rank === 1);
  if (champions.length && state.rounds.length > 0) {
    const winner = champions[0];
    const diff = winner.points - winner.against;
    result.push({
      id: 'champion',
      title: champions.length > 1 ? 'Tournament Champions' : 'Tournament Champion',
      subtitle: 'The best record overall! Ranked by wins, then point difference, then total points scored.',
      icon: 'trophy',
      value: `${winner.wins} win${winner.wins === 1 ? '' : 's'} · ${diff >= 0 ? '+' : ''}${diff} point difference`,
      players: champions.map(row => row.player),
    });
  }

  return result;
}

function isObject(
  value: unknown
): value is Record<string, unknown> {
  return typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value);
}

export const PHOTO_URL =
  /^\/api\/photos\/[a-f0-9-]{36}\.(?:jpg|png|webp)$/;

export function isDataImage(url: string): boolean {
  return (
    url.length < 1_500_000 &&
    /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(url)
  );
}

export function cleanName(name: unknown): string {
  if (typeof name !== 'string') {
    throw new Error('Enter a name.');
  }

  const trimmed = name.replace(/\s+/g, ' ').trim();

  if (!trimmed) {
    throw new Error('Enter a name.');
  }

  if (trimmed.length > 24) {
    throw new Error('Names can be up to 24 characters.');
  }

  return trimmed;
}

// Backups and persisted data are untrusted: validate all tournament invariants.

export function parseTournament(value: unknown): Tournament {
  const fail = (): never => {
    throw new Error(
      'This is not a valid NanniEuchre backup. Your current tournament has not been changed.'
    );
  };

  if (
    !isObject(value) ||
    value.version !== 1 ||
    typeof value.name !== 'string' ||
    value.name.length > 80 ||
    !Number.isInteger(value.totalRounds) ||
    Number(value.totalRounds) < 1 ||
    Number(value.totalRounds) > MAX_ROUNDS ||
    !['setup', 'tableSetup', 'reveal', 'playing', 'finale'].includes(
      String(value.phase)
    ) ||
    !Number.isInteger(value.revealStep) ||
    Number(value.revealStep) < 0 ||
    typeof value.updatedAt !== 'string' ||
    !Number.isFinite(Date.parse(value.updatedAt)) ||
    !Array.isArray(value.players) ||
    value.players.length > MAX_PLAYERS ||
    !Array.isArray(value.rounds)
  ) {
    return fail();
  }

  const ids = new Set<string>();

  for (const player of value.players) {
    if (
      !isObject(player) ||
      typeof player.id !== 'string' ||
      !/^[a-zA-Z0-9-]{1,80}$/.test(player.id) ||
      ids.has(player.id) ||
      typeof player.name !== 'string' ||
      !player.name.trim() ||
      player.name.length > 40 ||
      !isObject(player.avatar) ||
      (player.upstairsOnly !== undefined && typeof player.upstairsOnly !== 'boolean')
    ) {
      return fail();
    }

    const avatar = player.avatar;

    if (
      !(
        avatar.kind === 'preset' &&
        Number.isInteger(avatar.index) &&
        Number(avatar.index) >= 0 &&
        Number(avatar.index) < PRESET_COUNT
      ) &&
      !(
        avatar.kind === 'photo' &&
        typeof avatar.url === 'string' &&
        (PHOTO_URL.test(avatar.url) || isDataImage(avatar.url))
      )
    ) {
      return fail();
    }

    ids.add(player.id);
  }

  if (value.phase !== 'setup' && ids.size < 4) {
    return fail();
  }

  if (
    value.rounds.length > Number(value.totalRounds) ||
    (['setup', 'tableSetup'].includes(String(value.phase)) && value.rounds.length !== 0) ||
    (!['setup', 'tableSetup'].includes(String(value.phase)) && !value.rounds.length)
  ) {
    return fail();
  }

  const tableIds = new Set<string>();

  for (let i = 0; i < value.rounds.length; i++) {
    const round = value.rounds[i];

    if (
      !isObject(round) ||
      round.number !== i + 1 ||
      !Array.isArray(round.tables) ||
      round.tables.length !== tableCount(ids.size) ||
      !Array.isArray(round.sittingOut) ||
      round.sittingOut.length !==
        ids.size - tableCount(ids.size) * 4
    ) {
      return fail();
    }

    const seated = new Set<string>();

    for (const id of round.sittingOut) {
      if (
        typeof id !== 'string' ||
        !ids.has(id) ||
        seated.has(id)
      ) {
        return fail();
      }

      seated.add(id);
    }

    for (const table of round.tables) {
      if (
        !isObject(table) ||
        typeof table.id !== 'string' ||
        !/^[a-zA-Z0-9-]{1,80}$/.test(table.id) ||
        tableIds.has(table.id) ||
        !Array.isArray(table.teams) ||
        table.teams.length !== 2
      ) {
        return fail();
      }

      tableIds.add(table.id);

      for (const team of table.teams) {
        if (!Array.isArray(team) || team.length !== 2) {
          return fail();
        }

        for (const id of team) {
          if (
            typeof id !== 'string' ||
            !ids.has(id) ||
            seated.has(id)
          ) {
            return fail();
          }

          seated.add(id);
        }
      }

      if (
        table.scores !== null &&
        (
          !Array.isArray(table.scores) ||
          table.scores.length !== 2 ||
          typeof table.scores[0] !== 'number' ||
          typeof table.scores[1] !== 'number' ||
          !validScores(table.scores[0], table.scores[1])
        )
      ) {
        return fail();
      }

      if (
        (i < value.rounds.length - 1 ||
          value.phase === 'finale') &&
        table.scores === null
      ) {
        return fail();
      }

      if (
        value.phase === 'reveal' &&
        i === value.rounds.length - 1 &&
        table.scores !== null
      ) {
        return fail();
      }
    }
  }

  if (
    Number(value.revealStep) > MAX_TABLES + 1 ||
    (value.phase === 'finale' &&
      value.rounds.length !== value.totalRounds)
  ) {
    return fail();
  }

  if (
    !Number.isInteger(value.finaleStep) ||
    Number(value.finaleStep) < 0 ||
    Number(value.finaleStep) > 40
  ) {
    return fail();
  }

  // Accept old backups without table names; do not discard saved tournament progress.
  if (value.tableNames !== undefined && (!Array.isArray(value.tableNames) ||
      value.tableNames.length !== MAX_TABLES ||
      value.tableNames.some(n => typeof n !== 'string' || !n.trim() || n !== n.trim() || n.length > MAX_TABLE_NAME_LENGTH) ||
      new Set(value.tableNames.slice(0, tableCount(value.players.length)).map(n => n.toLowerCase())).size !== tableCount(value.players.length))) return fail();
  const legacyNames = Array.from({ length: MAX_TABLES }, (_, i) => `Table ${i + 1}`);
  const untouchedLegacy = Array.isArray(value.tableNames) &&
    value.tableNames.every((name, index) => name === legacyNames[index]) &&
    (value.phase === 'setup' || value.phase === 'tableSetup');
  return {
    ...value,
    // Update only the old default title. Keep any organizer-customized title.
    name: value.name === 'Friday Night Euchre' ? 'Annual Nanni Euchre Tournament' : value.name,
    tableNames: !value.tableNames || untouchedLegacy ? defaultTableNames() : value.tableNames,
  } as unknown as Tournament;
}