import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialState, parseFen, parseMove, applyMove, sanOfMove, generateLegalMoves,
  getStatus, capturedPieces, listPieces, chooseOpponentMove, formatMoveInput,
  squareIndex, squareName, isSquareAttacked, colorOf, typeOf,
} from './engine.js';

function play(state, inputs) {
  let current = state;
  for (const input of inputs) {
    const parsed = parseMove(current, input);
    assert.equal(parsed.ok, true, `expected ${input} to be legal: ${parsed.error || ''}`);
    current = applyMove(current, parsed.move);
  }
  return current;
}

test('initial position has 20 legal moves and correct helpers', () => {
  const state = createInitialState();
  assert.equal(generateLegalMoves(state).length, 20);
  assert.equal(squareIndex('e4'), 28);
  assert.equal(squareName(28), 'e4');
  assert.equal(squareIndex('z9'), -1);
  assert.equal(colorOf('Q'), 'w');
  assert.equal(typeOf('q'), 'q');
  assert.equal(state.turn, 'w');
  assert.equal(getStatus(state).over, false);
});

test('coordinate and algebraic input parse the same move', () => {
  const state = createInitialState();
  const a = parseMove(state, 'e2e4');
  const b = parseMove(state, 'e4');
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.equal(a.move.from, b.move.from);
  assert.equal(a.move.to, b.move.to);
  assert.equal(sanOfMove(state, a.move), 'e4');
  assert.equal(formatMoveInput(a.move), 'e2e4');
  assert.equal(parseMove(state, 'e7e5').ok, false);
  assert.equal(parseMove(state, '  ').code, 'EMPTY');
  assert.equal(parseMove(state, 'hello').ok, false);
});

test('fools mate is detected as checkmate with SAN suffix', () => {
  const state = play(createInitialState(), ['f3', 'e5', 'g4', 'Qh4#']);
  const status = getStatus(state);
  assert.equal(status.over, true);
  assert.equal(status.result, 'checkmate');
  assert.equal(status.winner, 'b');
  assert.equal(status.inCheck, true);
});

test('stalemate is detected as a draw', () => {
  const state = parseFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  const status = getStatus(state);
  assert.equal(status.over, true);
  assert.equal(status.result, 'stalemate');
  assert.equal(status.winner, null);
  assert.equal(generateLegalMoves(state).length, 0);
});

test('kingside and queenside castling move the rook', () => {
  const state = parseFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const short = parseMove(state, 'O-O');
  assert.equal(short.ok, true);
  const afterShort = applyMove(state, short.move);
  assert.equal(afterShort.board[6], 'K');
  assert.equal(afterShort.board[5], 'R');
  assert.equal(afterShort.board[7], null);
  assert.equal(sanOfMove(state, short.move), 'O-O');

  const long = parseMove(state, '0-0-0');
  assert.equal(long.ok, true);
  const afterLong = applyMove(state, long.move);
  assert.equal(afterLong.board[2], 'K');
  assert.equal(afterLong.board[3], 'R');
  assert.equal(afterLong.board[0], null);
  assert.equal(sanOfMove(state, long.move), 'O-O-O');

  const blackState = parseFen('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1');
  const blackShort = parseMove(blackState, 'O-O');
  assert.equal(blackShort.ok, true);
  assert.equal(sanOfMove(blackState, blackShort.move), 'O-O');
});

test('castling is forbidden through check or while in check', () => {
  const throughCheck = parseFen('4k3/8/8/8/8/8/5r2/R3K2R w K - 0 1');
  assert.equal(parseMove(throughCheck, 'O-O').ok, false);
  assert.equal(generateLegalMoves(throughCheck).some((m) => m.flags.castle === 'k'), false);

  const inCheck = parseFen('4k3/4r3/8/8/8/8/8/R3K2R w K - 0 1');
  assert.equal(parseMove(inCheck, 'O-O').ok, false);
  const queenSide = parseMove(inCheck, 'O-O-O');
  assert.equal(queenSide.ok, false);
});

test('en passant capture removes the pawn and expires after another move', () => {
  const before = play(createInitialState(), ['e4', 'a6', 'e5', 'd5']);
  const parsed = parseMove(before, 'exd6');
  assert.equal(parsed.ok, true);
  assert.equal(parsed.move.flags.enPassant, true);
  assert.equal(sanOfMove(before, parsed.move), 'exd6');
  const after = applyMove(before, parsed.move);
  assert.equal(after.board[squareIndex('d6')], 'P');
  assert.equal(after.board[squareIndex('d5')], null);
  assert.equal(after.ep, null);

  const delayed = play(createInitialState(), ['e4', 'a6', 'e5', 'd5', 'Nf3', 'h6']);
  assert.equal(parseMove(delayed, 'exd6').ok, false);
});

test('promotion requires a piece choice and supports all four pieces', () => {
  const state = parseFen('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
  const missing = parseMove(state, 'a7a8');
  assert.equal(missing.ok, false);
  assert.equal(missing.code, 'PROMOTION');
  assert.equal(parseMove(state, 'a8').code, 'PROMOTION');

  const queen = parseMove(state, 'a7a8q');
  assert.equal(queen.ok, true);
  assert.equal(sanOfMove(state, queen.move), 'a8=Q+');
  assert.equal(parseMove(state, 'a8=Q+').ok, true);
  const afterQueen = applyMove(state, queen.move);
  assert.equal(afterQueen.board[squareIndex('a8')], 'Q');
  assert.equal(getStatus(afterQueen).inCheck, true);

  const knight = parseMove(state, 'a7a8n');
  assert.equal(knight.ok, true);
  assert.equal(sanOfMove(state, knight.move), 'a8=N');
  assert.equal(applyMove(state, knight.move).board[squareIndex('a8')], 'N');

  const whitePromo = parseMove(state, 'a7a8r');
  assert.equal(whitePromo.move.promotion, 'r');
  const blackState = parseFen('4k3/8/8/8/8/8/p7/4K3 b - - 0 1');
  const blackQueen = parseMove(blackState, 'a2a1q');
  assert.equal(blackQueen.ok, true);
  assert.equal(sanOfMove(blackState, blackQueen.move), 'a1=Q+');
  assert.equal(applyMove(blackState, blackQueen.move).board[squareIndex('a1')], 'q');
});

test('a pinned piece may not expose its king', () => {
  const state = parseFen('4r2k/8/8/8/8/8/4N3/4K3 w - - 0 1');
  const moves = generateLegalMoves(state).filter((m) => m.from === squareIndex('e2'));
  assert.equal(moves.length, 0);
  assert.equal(isSquareAttacked(state.board, squareIndex('e1'), 'b'), false);
  assert.equal(isSquareAttacked(state.board, squareIndex('e2'), 'b'), true);
});

test('SAN uses file or rank disambiguation when needed', () => {
  const state = parseFen('k3K3/8/8/8/8/5N2/8/1N6 w - - 0 1');
  const moves = generateLegalMoves(state).filter((m) => m.to === squareIndex('d2'));
  assert.equal(moves.length, 2);
  const labels = moves.map((m) => sanOfMove(state, m, generateLegalMoves(state))).sort();
  assert.deepEqual(labels, ['Nbd2', 'Nfd2']);
  const parsed = parseMove(state, 'Nbd2');
  assert.equal(parsed.ok, true);
  assert.equal(parsed.move.from, squareIndex('b1'));
  const parsedF = parseMove(state, 'Nfd2');
  assert.equal(parsedF.move.from, squareIndex('f3'));
});

test('captured tally and piece list reflect the position', () => {
  const state = play(createInitialState(), ['e4', 'd5', 'exd5']);
  const captured = capturedPieces(state);
  assert.deepEqual(captured.w, ['p']);
  assert.deepEqual(captured.b, []);
  const pieces = listPieces(state, 'w');
  assert.equal(pieces.length, 1);
  const pawns = pieces[0].groups.find((g) => g.type === 'p');
  assert.equal(pawns.squares.length, 8);
  assert.equal(pawns.squares.includes('d5'), true);
  const all = listPieces(state);
  assert.equal(all.length, 2);
  assert.equal(all[1].color, 'b');
});

test('greedy opponent prefers a winning capture and random stays legal', () => {
  const state = parseFen('4k3/8/8/8/8/8/3q4/4K2R w - - 0 1');
  const chosen = chooseOpponentMove(state, 'greedy', () => 0.5);
  assert.equal(chosen.from, squareIndex('e1'));
  assert.equal(chosen.to, squareIndex('d2'));
  const randomMove = chooseOpponentMove(createInitialState(), 'random', () => 0);
  assert.equal(randomMove.from, squareIndex('b1'));
  assert.equal(randomMove.to, squareIndex('c3'));
});
