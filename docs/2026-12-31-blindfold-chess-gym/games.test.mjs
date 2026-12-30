import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, applyMove, parseMove, sanOfMove, getStatus } from './engine.js';
import { GAMES, getGame } from './games.js';

for (const game of GAMES) {
  test(`historical game replays exactly: ${game.title}`, () => {
    let state = createInitialState();
    assert.equal(game.hero, 'w');
    assert.equal(game.moves.length % 2, 1, 'games should end on a white move');
    game.moves.forEach((san, index) => {
      const parsed = parseMove(state, san);
      assert.equal(parsed.ok, true, `ply ${index + 1} (${san}) should be legal: ${parsed.error || ''}`);
      const generated = sanOfMove(state, parsed.move);
      assert.equal(generated, san, `SAN mismatch at ply ${index + 1}`);
      state = applyMove(state, parsed.move);
    });
    const status = getStatus(state);
    assert.equal(status.over, true);
    assert.equal(status.result, 'checkmate');
    assert.equal(status.winner, game.hero);
  });
}

test('three distinct public-domain games are provided', () => {
  assert.equal(GAMES.length, 3);
  assert.ok(getGame('immortal'));
  assert.equal(new Set(GAMES.map((g) => g.id)).size, 3);
  assert.ok(GAMES.every((g) => g.title && g.players && g.year && g.summary && g.focus));
});
