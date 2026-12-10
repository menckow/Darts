import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSegment,
  decomposeSumToDarts,
  getCheckoutRecommendation,
  getJdcShirtRank,
  BOGEY_NUMBERS
} from '../js/engine/darts-math.js';

test('parseSegment erkennt Single, Double, Triple, Bull und Fehlwurf', () => {
  assert.deepEqual(
    [parseSegment('T20').score, parseSegment('D16').score, parseSegment('S5').score, parseSegment('7').score],
    [60, 32, 5, 7]
  );
  assert.equal(parseSegment('t20').isTriple, true);
  assert.equal(parseSegment('D16').isDouble, true);

  const bull = parseSegment('BULL');
  assert.equal(bull.score, 50);
  assert.equal(bull.isDouble, true);
  assert.equal(parseSegment('D25').label, 'BULL');

  const outer = parseSegment('25');
  assert.equal(outer.score, 25);
  assert.equal(outer.isDouble, false);

  for (const miss of ['0', 'MISS', '', null, 'XYZ']) {
    assert.equal(parseSegment(miss).score, 0, `"${miss}" sollte 0 Punkte ergeben`);
  }
});

test('Checkout-Empfehlung für Standard-Finishes', () => {
  assert.deepEqual(getCheckoutRecommendation(170, 3), ['T20', 'T20', 'BULL']);
  assert.equal(getCheckoutRecommendation(1, 3), null, 'Rest 1 ist nicht checkbar');
  assert.equal(getCheckoutRecommendation(170, 2), null, '170 geht nicht mit 2 Darts');
});

test('Alle Wege im Checkout-Guide gehen exakt auf und enden auf einem Doppel', () => {
  for (let rest = 2; rest <= 170; rest++) {
    if (BOGEY_NUMBERS.has(rest)) continue;
    const route = getCheckoutRecommendation(rest, 3);
    if (!route) continue;
    const darts = route.map(parseSegment);
    const sum = darts.reduce((acc, d) => acc + d.score, 0);
    assert.equal(sum, rest, `Weg für ${rest} (${route.join(' ')}) ergibt ${sum}`);
    assert.equal(darts[darts.length - 1].isDouble, true, `Weg für ${rest} endet nicht auf Doppel`);
  }
});

test('Bogey-Zahlen und Reste über 170 liefern einen Setup-Wurf', () => {
  for (const bogey of BOGEY_NUMBERS) {
    const route = getCheckoutRecommendation(bogey, 3);
    assert.ok(Array.isArray(route) && route[0] === 'T20', `Bogey ${bogey}`);
  }
  assert.deepEqual(getCheckoutRecommendation(301, 3), ['T20', 'T20', 'T20']);
});

test('Straight Out: Rest 60 per Triple 20', () => {
  assert.deepEqual(getCheckoutRecommendation(60, 3, 'STRAIGHT'), ['T20']);
});

test('decomposeSumToDarts ergibt immer die eingegebene Summe', () => {
  for (const sum of [0, 26, 41, 60, 81, 100, 121, 140, 167, 180]) {
    const darts = decomposeSumToDarts(sum, 3);
    assert.equal(darts.length, 3, `Summe ${sum}`);
    const total = darts.reduce((acc, d) => acc + d.score, 0);
    assert.equal(total, sum, `Summe ${sum} zerlegt in ${darts.map(d => d.label).join(' ')}`);
  }
});

test('JDC-Trikotränge nach Punktgrenzen', () => {
  assert.equal(getJdcShirtRank(0).id, 'starter');
  assert.equal(getJdcShirtRank(249).id, 'starter');
  assert.equal(getJdcShirtRank(250).id, 'white');
  assert.equal(getJdcShirtRank(1199).id, 'purple');
  assert.equal(getJdcShirtRank(1500).id, 'black');
});
