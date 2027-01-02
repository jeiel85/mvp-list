import test from 'node:test';
import assert from 'node:assert/strict';
import { builtInDecks, findBuiltInDeck } from './decks.js';
import { PLATFORMS, normalizeChord, matchKey, resolveChord, formatKeys, hintFor } from './logic.js';

test('three curated decks exist for editor, design and 3D tools', () => {
  assert.equal(builtInDecks.length, 3);
  assert.deepEqual(builtInDecks.map((d) => d.id), ['vscode', 'figma', 'blender']);
  for (const deck of builtInDecks) {
    assert.ok(deck.name && deck.description && deck.tagline && deck.mark);
    assert.ok(deck.items.length >= 15, `${deck.id} should have at least 15 shortcuts`);
  }
  assert.equal(findBuiltInDeck('figma').name, 'Figma');
  assert.equal(findBuiltInDeck('missing'), null);
});

test('deck and item ids are globally unique', () => {
  const ids = [];
  for (const deck of builtInDecks) {
    ids.push(deck.id);
    for (const item of deck.items) ids.push(item.id);
  }
  assert.equal(new Set(ids).size, ids.length);
});

test('every shortcut has a valid canonical chord on both platforms', () => {
  for (const deck of builtInDecks) {
    for (const item of deck.items) {
      assert.ok(item.label && item.label.trim().length > 0, `${item.id} needs a label`);
      for (const platform of PLATFORMS) {
        const chord = resolveChord(item, platform);
        assert.equal(normalizeChord(chord), chord, `${item.id} ${platform}: ${chord}`);
        const keys = formatKeys(chord, platform);
        assert.ok(keys.length >= 1 && keys.length <= 4, `${item.id} renders ${keys.length} caps`);
        assert.ok(keys.every((k) => typeof k === 'string' && k.length > 0));
        assert.ok(hintFor(item, platform).length > 5);
      }
    }
  }
});

test('no duplicate key chords within a deck on either platform', () => {
  for (const deck of builtInDecks) {
    for (const platform of PLATFORMS) {
      const chords = deck.items.map((item) => matchKey(resolveChord(item, platform), platform));
      assert.equal(new Set(chords).size, chords.length, `${deck.id} has duplicate chords on ${platform}`);
    }
  }
});

test('explicit Ctrl shortcuts match a pressed Ctrl on Windows', () => {
  const gotoLine = findBuiltInDeck('vscode').items.find((i) => i.id === 'vs-goto-line');
  const pressed = 'Mod+G';
  assert.equal(matchKey(pressed, 'win'), matchKey(resolveChord(gotoLine, 'win'), 'win'));
  assert.notEqual(matchKey('Mod+G', 'mac'), matchKey(resolveChord(gotoLine, 'mac'), 'mac'));
});

test('mac and windows display differ where expected', () => {
  const palette = findBuiltInDeck('vscode').items.find((i) => i.id === 'vs-palette');
  assert.deepEqual(formatKeys(resolveChord(palette, 'mac'), 'mac'), ['⌘', '⇧', 'P']);
  assert.deepEqual(formatKeys(resolveChord(palette, 'win'), 'win'), ['Ctrl', 'Shift', 'P']);
  const comment = findBuiltInDeck('vscode').items.find((i) => i.id === 'vs-comment');
  assert.deepEqual(formatKeys(resolveChord(comment, 'win'), 'win'), ['Ctrl', '/']);
});
