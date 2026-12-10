import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameEngine } from '../js/engine/game-state.js';

function twoPlayerGame(config = {}) {
  return new GameEngine({
    startScore: 501,
    legsToWin: 1,
    players: [
      { id: 'a', name: 'Anna' },
      { id: 'b', name: 'Ben' }
    ],
    ...config
  });
}

test('Drei Darts ziehen ab und wechseln den Spieler', () => {
  const g = twoPlayerGame();
  g.recordDart('T20');
  g.recordDart('T20');
  g.recordDart('T20');
  assert.equal(g.players[0].currentScore, 321);
  assert.equal(g.players[0].stats.count180, 1);
  assert.equal(g.currentPlayerIndex, 1);
});

test('Überwerfen (Bust) setzt den Rest auf den Stand vor der Aufnahme zurück', () => {
  const g = twoPlayerGame({ startScore: 40 });
  g.recordDart('S20');
  g.recordDart('T20');
  assert.equal(g.players[0].currentScore, 40);
  assert.equal(g.currentPlayerIndex, 1);
});

test('Double Out: Rest 0 ohne Doppel ist Bust, Rest 1 ebenfalls', () => {
  const g = twoPlayerGame({ startScore: 20 });
  g.recordDart('S20');
  assert.equal(g.players[0].currentScore, 20, 'Single zum Finish zählt nicht');

  const h = twoPlayerGame({ startScore: 21 });
  h.recordDart('S20');
  assert.equal(h.players[0].currentScore, 21, 'Rest 1 ist Bust');
});

test('Checkout auf Doppel gewinnt Leg und Match', () => {
  const g = twoPlayerGame({ startScore: 40 });
  let matchWinner = null;
  g.onMatchWon = (p) => { matchWinner = p; };
  g.recordDart('D20');
  assert.equal(g.players[0].currentScore, 0);
  assert.equal(g.players[0].legsWon, 1);
  assert.equal(g.isMatchOver, true);
  assert.equal(g.winner.id, 'a');
  assert.equal(matchWinner?.id, 'a');
  assert.equal(g.players[0].stats.highestFinish, 40);
});

test('Straight Out erlaubt Finish mit Single', () => {
  const g = twoPlayerGame({ startScore: 20, outRule: 'STRAIGHT' });
  g.recordDart('S20');
  assert.equal(g.isMatchOver, true);
});

test('Double In: Punkte zählen erst nach dem ersten Doppel', () => {
  const g = twoPlayerGame({ inRule: 'DOUBLE' });
  g.recordDart('T20');
  assert.equal(g.players[0].currentScore, 501);
  g.recordDart('D10');
  g.recordDart('T20');
  assert.equal(g.players[0].currentScore, 501 - 20 - 60);
});

test('Handicap verringert die Startpunktzahl', () => {
  const g = new GameEngine({ startScore: 501, players: [{ id: 'a', name: 'A', handicap: 101 }, { id: 'b', name: 'B' }] });
  assert.equal(g.players[0].currentScore, 400);
  assert.equal(g.players[1].currentScore, 501);
});

test('Undo und Redo stellen den Spielstand wieder her', () => {
  const g = twoPlayerGame();
  g.recordDart('T20');
  g.recordDart('S5');
  assert.equal(g.players[0].currentScore, 436);
  assert.equal(g.undo(), true);
  assert.equal(g.players[0].currentScore, 441);
  assert.equal(g.redo(), true);
  assert.equal(g.players[0].currentScore, 436);
});

test('Summen-Eingabe: 100er-Aufnahme, Statistik und Bust', () => {
  const g = twoPlayerGame();
  g.recordTurnSum(100);
  assert.equal(g.players[0].currentScore, 401);
  assert.equal(g.players[0].stats.count100Plus, 1);
  assert.equal(g.players[0].stats.totalDarts, 3);
  assert.equal(g.getCurrentPlayer().id, 'b');

  const h = twoPlayerGame({ startScore: 50 });
  h.recordTurnSum(60);
  assert.equal(h.players[0].currentScore, 50, 'Summe über dem Rest ist Bust');
});
