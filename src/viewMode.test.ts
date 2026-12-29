import { describe, expect, it } from 'vitest';
import { chooseView } from './viewMode';

describe('viewer and player routes', () => {
  it('treats secondary PCs and televisions as read-only viewers', () => {
    expect(chooseView(false, '/', '', 1920)).toBe('viewer');
    expect(chooseView(false, '/', '', 800)).toBe('viewer');
  });
  it('preserves the phone join and score entry view', () => {
    expect(chooseView(false, '/', '', 390)).toBe('player');
    expect(chooseView(false, '/', '?phone=1', 1920)).toBe('player');
    expect(chooseView(true, '/', '?phone=1', 1920)).toBe('player');
  });
  it('supports explicit viewer URLs on phones and the host computer', () => {
    expect(chooseView(false, '/viewer', '', 390)).toBe('viewer');
    expect(chooseView(true, '/viewer', '', 1920)).toBe('viewer');
    expect(chooseView(false, '/', '?viewer=1', 390)).toBe('viewer');
  });
  it('retains host controls only on the host computer', () => {
    expect(chooseView(true, '/', '', 1920)).toBe('host');
    expect(chooseView(false, '/', '', 390)).not.toBe('host');
  });
});
