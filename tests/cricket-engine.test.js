import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CricketEngine, CRICKET_NUMBERS } from '../js/engine/cricket-engine.js';

function game(cricketType = 'STANDARD') {
  return new CricketEngine({
    cricketType,
    players: [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }]
  });
}

test('Triple schließt ein Segment, weitere Treffer bringen Punkte', () => {
  const g = game();
  g.recordDart('T20');
  assert.equal(g.players[0].cricketMarks[20], 3);
  g.recordDart('S20');
  assert.equal(g.players[0].currentScore, 20);
});

test('Treffer außerhalb von 15–20 und Bull zählen nicht', () => {
  const g = game();
  g.recordDart('T14');
  assert.equal(g.players[0].currentScore, 0);
  assert.ok(CRICKET_NUMBERS.every(n => g.players[0].cricketMarks[n] === 0));
});

test('Keine Punkte auf ein Segment, das alle Gegner schon geschlossen haben', () => {
  const g = game();
  g.recordDart('T20'); g.recordDart('MISS'); g.recordDart('MISS'); // Anna schließt 20
  g.recordDart('T20'); g.recordDart('MISS'); g.recordDart('MISS'); // Ben schließt 20
  g.recordDart('T20');
  assert.equal(g.players[0].currentScore, 0);
});

test('Cut-Throat: Punkte gehen als Strafpunkte an den Gegner', () => {
  const g = game('CUT_THROAT');
  g.recordDart('T19');
  g.recordDart('T19');
  assert.equal(g.players[0].currentScore, 0);
  assert.equal(g.players[1].currentScore, 57);
});

test('Wer alle Segmente schließt und vorne liegt, gewinnt', () => {
  const g = game('NO_SCORE');
  const targets = ['T20', 'T19', 'T18', 'T17', 'T16', 'T15', 'BULL', 'BULL'];
  // Ben wirft immer daneben
  let i = 0;
  while (!g.isMatchOver && i < targets.length) {
    for (let d = 0; d < 3 && !g.isMatchOver && i < targets.length; d++) g.recordDart(targets[i++]);
    if (!g.isMatchOver) { g.recordDart('MISS'); g.recordDart('MISS'); g.recordDart('MISS'); }
  }
  assert.equal(g.isMatchOver, true);
  assert.equal(g.winner.id, 'a');
});

test('Undo nimmt den letzten Dart zurück', () => {
  const g = game();
  g.recordDart('T20');
  g.undo();
  assert.equal(g.players[0].cricketMarks[20], 0);
});
