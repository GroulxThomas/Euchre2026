import {
  MAX_PLAYERS, MAX_ROUNDS, MAX_TABLE_NAME_LENGTH, PHOTO_URL, PRESET_COUNT, cleanName, newTournament, parseTournament, recordScore,
  roundComplete, startRound, tableCount, seatingConstraintError, type Avatar, type Tournament,
} from './engine.ts';

export type Action =
  | { type: 'join'; name: string; avatar: Avatar; upstairsOnly?: boolean }
  | { type: 'addPlayer'; name: string; avatar: Avatar; upstairsOnly?: boolean }
  | { type: 'updatePlayer'; id: string; name: string; avatar: Avatar; upstairsOnly?: boolean }
  | { type: 'removePlayer'; id: string }
  | { type: 'settings'; name?: string; totalRounds?: number }
  | { type: 'beginTableSetup' }
  | { type: 'cancelTableSetup' }
  | { type: 'configureTables'; tableNames: string[] }
  | { type: 'startRound' }
  | { type: 'reshuffle' }
  | { type: 'revealStep'; step: number }
  | { type: 'score'; tableId: string; scores: [number, number]; playerId?: string }
  | { type: 'declareVictory' }
  | { type: 'finaleStep'; step: number }
  | { type: 'reopen' }
  | { type: 'reset'; keepPlayers: boolean }
  | { type: 'import'; state: unknown };

const PUBLIC_ACTIONS = new Set<Action['type']>(['join', 'score']);

export class ActionError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

// The server converts uploaded data URLs to /api/photos/... before this runs.
function checkAvatar(avatar: unknown): Avatar {
  const a = avatar as Avatar;
  if (a?.kind === 'preset' && Number.isInteger(a.index) && a.index >= 0 && a.index < PRESET_COUNT) return { kind: 'preset', index: a.index };
  if (a?.kind === 'photo' && typeof a.url === 'string' && PHOTO_URL.test(a.url)) return { kind: 'photo', url: a.url };
  throw new ActionError('That picture could not be used. Try another.');
}

function addPlayer(state: Tournament, name: unknown, avatar: unknown, upstairsOnly: unknown): [Tournament, string] {
  if (state.phase !== 'setup') throw new ActionError('The tournament has already started. Ask the host to add you next time!');
  if (state.players.length >= MAX_PLAYERS) throw new ActionError(`The tournament is full (${MAX_PLAYERS} players).`);
  const clean = cleanName(name);
  if (state.players.some(p => p.name.toLowerCase() === clean.toLowerCase())) throw new ActionError(`"${clean}" is already playing. Try a nickname!`);
  if (upstairsOnly !== undefined && typeof upstairsOnly !== 'boolean') throw new ActionError('Invalid seating preference.');
  const id = crypto.randomUUID();
  return [{ ...state, players: [...state.players, { id, name: clean, avatar: checkAvatar(avatar), upstairsOnly: upstairsOnly === true }] }, id];
}

export function applyAction(state: Tournament, action: Action, isHost: boolean): { state: Tournament; playerId?: string } {
  if (!action || typeof action !== 'object' || typeof action.type !== 'string') throw new ActionError('Unknown action.');
  if (!isHost && !PUBLIC_ACTIONS.has(action.type)) throw new ActionError('Only the host screen can do that.', 403);
  try {
    switch (action.type) {
      case 'join':
      case 'addPlayer': {
        const [next, playerId] = addPlayer(state, action.name, action.avatar, action.upstairsOnly);
        return { state: next, playerId };
      }
      case 'updatePlayer': {
        const clean = cleanName(action.name);
        if (!state.players.some(p => p.id === action.id)) throw new ActionError('Player not found.');
        if (state.players.some(p => p.id !== action.id && p.name.toLowerCase() === clean.toLowerCase())) throw new ActionError(`"${clean}" is already taken.`);
        const avatar = checkAvatar(action.avatar);
        const player = state.players.find(p => p.id === action.id)!;
        if (action.upstairsOnly !== undefined && typeof action.upstairsOnly !== 'boolean') throw new ActionError('Invalid seating preference.');
        const upstairsOnly = action.upstairsOnly ?? player.upstairsOnly ?? false;
        if (state.phase !== 'setup' && upstairsOnly !== (player.upstairsOnly ?? false)) {
          throw new ActionError('Seating preferences can only be changed before the tournament starts.');
        }
        return { state: { ...state, players: state.players.map(p => p.id === action.id ? { ...p, name: clean, avatar, upstairsOnly } : p) } };
      }
      case 'removePlayer':
        if (state.phase !== 'setup') throw new ActionError('Players cannot be removed once the tournament starts.');
        return { state: { ...state, players: state.players.filter(p => p.id !== action.id) } };
      case 'settings': {
        let next = state;
        if (action.name !== undefined) {
          if (typeof action.name !== 'string' || action.name.length > 60) throw new ActionError('Tournament names can be up to 60 characters.');
          next = { ...next, name: action.name };
        }
        if (action.totalRounds !== undefined) {
          const min = Math.max(1, state.rounds.length);
          if (!Number.isInteger(action.totalRounds) || action.totalRounds < min || action.totalRounds > MAX_ROUNDS) {
            throw new ActionError(`Rounds must be between ${min} and ${MAX_ROUNDS}.`);
          }
          if (state.phase === 'finale') throw new ActionError('The tournament is over.');
          next = { ...next, totalRounds: action.totalRounds };
        }
        return { state: next };
      }
      case 'beginTableSetup':
        if (state.phase !== 'setup' || state.players.length < 4) throw new ActionError('Add at least 4 players first.');
        return { state: { ...state, phase: 'tableSetup' } };
      case 'cancelTableSetup':
        if (state.phase !== 'tableSetup') throw new ActionError('Cannot go back right now.');
        return { state: { ...state, phase: 'setup' } };
      case 'configureTables': {
        if (state.phase !== 'tableSetup') throw new ActionError('Cannot configure tables right now.');
        const count = tableCount(state.players.length);
        if (!Array.isArray(action.tableNames) || action.tableNames.length !== count) throw new ActionError('Invalid number of table names.');
        const names = action.tableNames.map(n => {
          if (typeof n !== 'string') throw new ActionError('Every table needs a name.');
          const clean = n.trim().replace(/\s+/g, ' ');
          if (!clean || clean.length > MAX_TABLE_NAME_LENGTH) throw new ActionError('Names must be 1–60 characters.');
          return clean;
        });
        if (new Set(names.map(n => n.toLowerCase())).size !== names.length) throw new ActionError('Table names must be unique.');
        const error = seatingConstraintError(state.players);
        if (error) throw new ActionError(error);
        const tableNames = [...state.tableNames];
        names.forEach((name, i) => { tableNames[i] = name; });
        return { state: startRound({ ...state, tableNames }) };
      }
      case 'startRound':
        if (state.phase !== 'playing') throw new ActionError('Cannot deal right now.');
        return { state: startRound(state) };
      case 'reshuffle': {
        const current = state.rounds.at(-1);
        if (state.phase !== 'reveal' || !current) throw new ActionError('You can only reshuffle during the reveal.');
        const previous = { ...state, rounds: state.rounds.slice(0, -1), phase: 'playing' as const };
        return { state: startRound(previous) };
      }
      case 'revealStep': {
        if (state.phase !== 'reveal') throw new ActionError('No reveal in progress.');
        const last = state.rounds.at(-1)!.tables.length + 1;
        if (!Number.isInteger(action.step) || action.step < 0 || action.step > last + 1) throw new ActionError('Invalid step.');
        if (action.step > last) return { state: { ...state, phase: 'playing', revealStep: 0 } };
        return { state: { ...state, revealStep: action.step } };
      }
      case 'score': {
        const round = state.rounds.at(-1);
        const table = round?.tables.find(t => t.id === action.tableId);
        if (!table) throw new ActionError('This table is not in the current round.');
        if (!isHost && !table.teams.flat().includes(action.playerId ?? '')) throw new ActionError('You can only enter the score for your own table.', 403);
        const scores = action.scores;
        if (!Array.isArray(scores) || scores.length !== 2) throw new ActionError('Enter both scores.');
        return { state: recordScore(state, round!.number, table.id, [Number(scores[0]), Number(scores[1])]) };
      }
      case 'declareVictory':
        if (state.phase !== 'playing' || state.rounds.length !== state.totalRounds || !roundComplete(state.rounds.at(-1))) {
          throw new ActionError('Finish every round before declaring victory.');
        }
        return { state: { ...state, phase: 'finale', finaleStep: 0 } };
      case 'finaleStep':
        if (state.phase !== 'finale' || !Number.isInteger(action.step) || action.step < 0 || action.step > 40) throw new ActionError('Invalid step.');
        return { state: { ...state, finaleStep: action.step } };
      case 'reopen':
        if (state.phase !== 'finale') throw new ActionError('Nothing to reopen.');
        return { state: { ...state, phase: 'playing', finaleStep: 0 } };
      case 'reset': {
        const fresh = newTournament();
        return { state: action.keepPlayers ? { ...fresh, name: state.name, totalRounds: state.totalRounds, players: state.players } : fresh };
      }
      case 'import':
        return { state: parseTournament(action.state) };
      default:
        throw new ActionError('Unknown action.');
    }
  } catch (error) {
    if (error instanceof ActionError) throw error;
    throw new ActionError(error instanceof Error ? error.message : 'Something went wrong.');
  }
}
