import { describe, expect, it } from 'vitest';
import { applyAction } from './actions';
import { newTournament, type Tournament } from './engine';

const preset = { kind: 'preset' as const, index: 0 };

function withPlayers(n: number): Tournament {
  let state = newTournament();
  for (let i = 0; i < n; i++) state = applyAction(state, { type: 'addPlayer', name: `P${i}`, avatar: preset }, true).state;
  return state;
}

describe('LAN permissions', () => {
  it('lets phones join during setup but not run host actions', () => {
    const { state, playerId } = applyAction(newTournament(), { type: 'join', name: 'Belinda', avatar: preset }, false);
    expect(state.players[0]).toMatchObject({ id: playerId, name: 'Belinda' });
    expect(() => applyAction(state, { type: 'startRound' }, false)).toThrow(/host/);
    expect(() => applyAction(state, { type: 'removePlayer', id: playerId! }, false)).toThrow(/host/);
  });

  it('rejects duplicate names and joining after the start', () => {
    const state = withPlayers(4);
    expect(() => applyAction(state, { type: 'join', name: ' p0 ', avatar: preset }, false)).toThrow(/already/);
    const started = applyAction(state, { type: 'startRound' }, true).state;
    expect(() => applyAction(started, { type: 'join', name: 'Late', avatar: preset }, false)).toThrow(/started/);
  });

  it('only lets a phone score its own table', () => {
    let state = applyAction(withPlayers(8), { type: 'startRound' }, true).state;
    state = applyAction(state, { type: 'revealStep', step: 4 }, true).state;
    expect(state.phase).toBe('playing');
    const [t1, t2] = state.rounds[0].tables;
    const mine = t1.teams[0][0];
    expect(() => applyAction(state, { type: 'score', tableId: t2.id, scores: [10, 4], playerId: mine }, false)).toThrow(/own table/);
    const next = applyAction(state, { type: 'score', tableId: t1.id, scores: [10, 4], playerId: mine }, false).state;
    expect(next.rounds[0].tables[0].scores).toEqual([10, 4]);
  });

  it('rejects unsaved photo data from reaching state', () => {
    expect(() => applyAction(newTournament(), { type: 'join', name: 'X', avatar: { kind: 'photo', url: 'data:image/png;base64,AAAA' } }, false)).toThrow(/picture/);
  });
});
