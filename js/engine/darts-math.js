/**
 * Darts Math & Checkout Engine
 * Enthält Checkout-Tabellen, Dartboard-Geometrie und Bot-Wurfbegründung.
 */

export const BOARD_SEGMENTS = [
  20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5
];

export const BOARD_SPECS = {
  bullRadius: 6.35,          // Bullseye Radius in mm
  outerBullRadius: 15.9,     // Outer Bull Radius in mm
  tripleInnerRadius: 97,     // Triple Innenkante mm
  tripleOuterRadius: 107,    // Triple Außenkante mm
  doubleInnerRadius: 160,    // Double Innenkante mm
  doubleOuterRadius: 170     // Double Außenkante mm
};

// Bogey-Zahlen (nicht checkbar mit 3 Darts im Double-Out)
export const BOGEY_NUMBERS = new Set([169, 168, 166, 165, 163, 162, 159]);

// Umfassende, wettkampferprobte Checkout-Tabelle (2 bis 170)
export const CHECKOUT_GUIDE = {
  170: ["T20", "T20", "BULL"],
  167: ["T20", "T19", "BULL"],
  164: ["T20", "T18", "BULL"],
  161: ["T20", "T17", "BULL"],
  160: ["T20", "T20", "D20"],
  158: ["T20", "T20", "D19"],
  157: ["T20", "T19", "D20"],
  156: ["T20", "T20", "D18"],
  155: ["T20", "T19", "D19"],
  154: ["T20", "T18", "D20"],
  153: ["T20", "T19", "D18"],
  152: ["T20", "T20", "D16"],
  151: ["T20", "T17", "D20"],
  150: ["T20", "T18", "D18"],
  149: ["T20", "T19", "D16"],
  148: ["T20", "T20", "D14"],
  147: ["T20", "T17", "D18"],
  146: ["T20", "T18", "D16"],
  145: ["T20", "T19", "D14"],
  144: ["T20", "T20", "D12"],
  143: ["T20", "T17", "D16"],
  142: ["T20", "T14", "D20"],
  141: ["T20", "T19", "D12"],
  140: ["T20", "T20", "D10"],
  139: ["T20", "T19", "D11"],
  138: ["T20", "T18", "D12"],
  137: ["T19", "T16", "D16"],
  136: ["T20", "T20", "D8"],
  135: ["T20", "T17", "D12"],
  134: ["T20", "T14", "D16"],
  133: ["T20", "T19", "D8"],
  132: ["T20", "T16", "D12"],
  131: ["T20", "T13", "D16"],
  130: ["T20", "T20", "D5"],
  129: ["T19", "T16", "D12"],
  128: ["T18", "T14", "D16"],
  127: ["T20", "T17", "D8"],
  126: ["T19", "T19", "D6"],
  125: ["25", "T20", "D20"],
  124: ["T20", "T16", "D8"],
  123: ["T19", "T16", "D9"],
  122: ["T18", "T20", "D4"],
  121: ["T20", "T11", "D14"],
  120: ["T20", "S20", "D20"],
  119: ["T19", "T12", "D13"],
  118: ["T20", "S18", "D20"],
  117: ["T20", "S17", "D20"],
  116: ["T20", "S16", "D20"],
  115: ["T20", "S15", "D20"],
  114: ["T20", "S14", "D20"],
  113: ["T19", "S16", "D20"],
  112: ["T20", "S20", "D16"],
  111: ["T20", "S19", "D16"],
  110: ["T20", "S18", "D16"],
  109: ["T19", "S20", "D16"],
  108: ["T20", "S16", "D16"],
  107: ["T19", "S18", "D16"],
  106: ["T20", "S14", "D16"],
  105: ["T20", "S13", "D16"],
  104: ["T20", "S12", "D16"],
  103: ["T19", "S14", "D16"],
  102: ["T20", "S10", "D16"],
  101: ["T17", "S18", "D16"],
  100: ["T20", "D20"],
  99: ["T19", "S10", "D16"],
  98: ["T20", "D19"],
  97: ["T19", "D20"],
  96: ["T20", "D18"],
  95: ["T19", "D19"],
  94: ["T18", "D20"],
  93: ["T19", "D18"],
  92: ["T20", "D16"],
  91: ["T17", "D20"],
  90: ["T18", "D18"],
  89: ["T19", "D16"],
  88: ["T16", "D20"],
  87: ["T17", "D18"],
  86: ["T18", "D16"],
  85: ["T15", "D20"],
  84: ["T16", "D18"],
  83: ["T17", "D16"],
  82: ["T14", "D20"],
  81: ["T15", "D18"],
  80: ["T20", "D10"],
  79: ["T13", "D20"],
  78: ["T18", "D12"],
  77: ["T15", "D16"],
  76: ["T20", "D8"],
  75: ["T17", "D12"],
  74: ["T14", "D16"],
  73: ["T19", "D8"],
  72: ["T16", "D12"],
  71: ["T13", "D16"],
  70: ["T18", "D8"],
  69: ["T15", "D12"],
  68: ["T20", "D4"],
  67: ["T17", "D8"],
  66: ["T10", "D18"],
  65: ["T19", "D4"],
  64: ["T16", "D8"],
  63: ["T13", "D12"],
  62: ["T10", "D16"],
  61: ["T15", "D8"],
  60: ["S20", "D20"],
  59: ["S19", "D20"],
  58: ["S18", "D20"],
  57: ["S17", "D20"],
  56: ["S16", "D20"],
  55: ["S15", "D20"],
  54: ["S14", "D20"],
  53: ["S13", "D20"],
  52: ["S12", "D20"],
  51: ["S19", "D16"],
  50: ["BULL"],
  49: ["S17", "D16"],
  48: ["S16", "D16"],
  47: ["S15", "D16"],
  46: ["S14", "D16"],
  45: ["S13", "D16"],
  44: ["S12", "D16"],
  43: ["S11", "D16"],
  42: ["S10", "D16"],
  41: ["S9", "D16"],
  40: ["D20"],
  39: ["S7", "D16"],
  38: ["D19"],
  37: ["S5", "D16"],
  36: ["D18"],
  35: ["S3", "D16"],
  34: ["D17"],
  33: ["S1", "D16"],
  32: ["D16"],
  31: ["S15", "D8"],
  30: ["D15"],
  29: ["S13", "D8"],
  28: ["D14"],
  27: ["S11", "D8"],
  26: ["D13"],
  25: ["S9", "D8"],
  24: ["D12"],
  23: ["S7", "D8"],
  22: ["D11"],
  21: ["S5", "D8"],
  20: ["D10"],
  19: ["S3", "D8"],
  18: ["D9"],
  17: ["S1", "D8"],
  16: ["D8"],
  15: ["S7", "D4"],
  14: ["D7"],
  13: ["S5", "D4"],
  12: ["D6"],
  11: ["S3", "D4"],
  10: ["D5"],
  9: ["S1", "D4"],
  8: ["D4"],
  7: ["S3", "D2"],
  6: ["D3"],
  5: ["S1", "D2"],
  4: ["D2"],
  3: ["S1", "D1"],
  2: ["D1"]
};

/**
 * Wandelt Textkennung (z. B. "T20", "D16", "S20", "25", "BULL", "0")
 * in ein Wurfobjekt um: { score, multiplier, value, label, isDouble, isTriple }
 */
export function parseSegment(segmentStr) {
  if (!segmentStr || segmentStr === '0' || segmentStr === 'MISS') {
    return { score: 0, multiplier: 0, value: 0, label: 'MISS', isDouble: false, isTriple: false };
  }
  const s = String(segmentStr).trim().toUpperCase();

  if (s === 'BULL' || s === 'D25') {
    return { score: 50, multiplier: 2, value: 25, label: 'BULL', isDouble: true, isTriple: false };
  }
  if (s === '25' || s === 'S25') {
    return { score: 25, multiplier: 1, value: 25, label: '25', isDouble: false, isTriple: false };
  }

  const prefix = s.charAt(0);
  if (prefix === 'D') {
    const val = parseInt(s.substring(1), 10);
    return { score: val * 2, multiplier: 2, value: val, label: `D${val}`, isDouble: true, isTriple: false };
  }
  if (prefix === 'T') {
    const val = parseInt(s.substring(1), 10);
    return { score: val * 3, multiplier: 3, value: val, label: `T${val}`, isDouble: false, isTriple: true };
  }
  if (prefix === 'S') {
    const val = parseInt(s.substring(1), 10);
    return { score: val, multiplier: 1, value: val, label: `S${val}`, isDouble: false, isTriple: false };
  }

  const numeric = parseInt(s, 10);
  if (!isNaN(numeric)) {
    return { score: numeric, multiplier: 1, value: numeric, label: `${numeric}`, isDouble: false, isTriple: false };
  }

  return { score: 0, multiplier: 0, value: 0, label: 'MISS', isDouble: false, isTriple: false };
}

/**
 * Zerlegt eine Turn-Gesamtsumme (z. B. 100, 140, 180 oder beliebig)
 * in realistische Einzeldarts für Statistik, Scorecard und Datenbank.
 */
export function decomposeSumToDarts(sumScore, dartsThrown = 3, isCheckout = false) {
  const count = Math.max(1, Math.min(3, dartsThrown));
  if (sumScore <= 0) {
    return Array.from({ length: count }, () => ({
      score: 0,
      label: '0',
      segment: 0,
      multiplier: 0,
      isDoubleAttempt: false
    }));
  }

  if (isCheckout) {
    const guide = CHECKOUT_GUIDE[sumScore];
    if (guide && guide.length <= count) {
      const padded = [];
      const missesNeeded = count - guide.length;
      for (let i = 0; i < missesNeeded; i++) {
        padded.push({ score: 0, label: '0', segment: 0, multiplier: 0, isDoubleAttempt: false });
      }
      for (const seg of guide) {
        const p = parseSegment(seg);
        padded.push({
          score: p.score,
          label: p.label,
          segment: p.value,
          multiplier: p.multiplier,
          isDoubleAttempt: p.isDouble,
          isCheckout: p.isDouble
        });
      }
      return padded;
    }

    // Fallback Checkout
    let finish = Math.min(40, sumScore % 2 === 0 ? sumScore : (sumScore <= 40 ? sumScore : 40));
    if (finish % 2 !== 0 && finish > 2) finish--;
    const setup = sumScore - finish;
    const darts = [];
    if (count === 1) {
      darts.push({
        score: sumScore,
        label: `D${Math.floor(sumScore / 2)}`,
        segment: Math.floor(sumScore / 2),
        multiplier: 2,
        isDoubleAttempt: true,
        isCheckout: true
      });
    } else if (count === 2) {
      darts.push({ score: setup, label: `${setup}`, segment: setup, multiplier: 1, isDoubleAttempt: false });
      darts.push({
        score: finish,
        label: `D${Math.floor(finish / 2)}`,
        segment: Math.floor(finish / 2),
        multiplier: 2,
        isDoubleAttempt: true,
        isCheckout: true
      });
    } else {
      const s1 = Math.min(60, Math.ceil(setup / 2));
      const s2 = setup - s1;
      darts.push({ score: s1, label: `${s1}`, segment: s1, multiplier: 1, isDoubleAttempt: false });
      darts.push({ score: s2, label: `${s2}`, segment: s2, multiplier: 1, isDoubleAttempt: false });
      darts.push({
        score: finish,
        label: `D${Math.floor(finish / 2)}`,
        segment: Math.floor(finish / 2),
        multiplier: 2,
        isDoubleAttempt: true,
        isCheckout: true
      });
    }
    return darts;
  }

  // Bekannte Darts-Standardaufnahmen bei 3 Darts
  if (count === 3) {
    const knownPresets = {
      180: ['T20', 'T20', 'T20'],
      177: ['T20', 'T20', 'T19'],
      174: ['T20', 'T19', 'T19'],
      171: ['T19', 'T19', 'T19'],
      140: ['T20', 'T20', '20'],
      100: ['T20', '20', '20'],
      85: ['T20', '20', '5'],
      60: ['20', '20', '20'],
      45: ['15', '15', '15'],
      41: ['20', '20', '1'],
      26: ['20', '5', '1']
    };
    if (knownPresets[sumScore]) {
      return knownPresets[sumScore].map(seg => {
        const p = parseSegment(seg);
        return {
          score: p.score,
          label: p.label,
          segment: p.value,
          multiplier: p.multiplier,
          isDoubleAttempt: p.isDouble
        };
      });
    }
  }

  // Realistische Zerlegung bei 3 Darts
  if (count === 3) {
    let d1, d2, d3;
    if (sumScore > 120) {
      d1 = 60;
      d2 = 60;
      d3 = sumScore - 120;
    } else if (sumScore >= 80) {
      d1 = 60;
      const rest = sumScore - 60;
      d2 = Math.ceil(rest / 2);
      d3 = rest - d2;
    } else {
      const base = Math.floor(sumScore / 3);
      const rem = sumScore % 3;
      d1 = base + (rem > 0 ? 1 : 0);
      d2 = base + (rem > 1 ? 1 : 0);
      d3 = base;
    }
    return [d1, d2, d3].map(s => {
      let label = `${s}`;
      let mult = 1;
      let seg = s;
      if (s === 60) { label = 'T20'; mult = 3; seg = 20; }
      else if (s === 57) { label = 'T19'; mult = 3; seg = 19; }
      else if (s === 54) { label = 'T18'; mult = 3; seg = 18; }
      else if (s === 50) { label = 'BULL'; mult = 2; seg = 25; }
      return { score: s, label, segment: seg, multiplier: mult, isDoubleAttempt: mult === 2 };
    });
  }

  // Für 1 oder 2 Darts
  const base = Math.floor(sumScore / count);
  const rem = sumScore % count;
  return Array.from({ length: count }, (_, i) => {
    const s = base + (i < rem ? 1 : 0);
    let label = `${s}`;
    let mult = 1;
    let seg = s;
    if (s === 60) { label = 'T20'; mult = 3; seg = 20; }
    return { score: s, label, segment: seg, multiplier: mult, isDoubleAttempt: mult === 2 };
  });
}

/**
 * Findet den nächsten regulär checkbaren Wert (überspringt Bogey-Zahlen, max. 170).
 */
export function nextCheckableScore(score) {
  let next = Math.min(170, Math.max(2, score));
  while (next < 170 && BOGEY_NUMBERS.has(next)) {
    next++;
  }
  if (BOGEY_NUMBERS.has(next)) {
    return 170;
  }
  return next;
}

/**
 * Findet den vorherigen regulär checkbaren Wert (überspringt Bogey-Zahlen, min. minFloor).
 */
export function prevCheckableScore(score, minFloor = 121) {
  let prev = Math.max(minFloor, score);
  while (prev > minFloor && BOGEY_NUMBERS.has(prev)) {
    prev--;
  }
  return prev;
}

/**
 * Ermittelt den besten Checkout-Weg für die verbleibende Punktzahl und Darts.
 */
export function getCheckoutRecommendation(remainingScore, dartsLeft = 3, outRule = 'DOUBLE', favDouble = null) {
  if (remainingScore <= 1) return null;
  if (outRule === 'STRAIGHT') {
    if (remainingScore <= 60 && remainingScore % 3 === 0 && remainingScore / 3 <= 20) {
      return [`T${remainingScore / 3}`];
    }
    if (remainingScore <= 40 && remainingScore % 2 === 0) {
      return [`D${remainingScore / 2}`];
    }
    if (remainingScore <= 20) return [`S${remainingScore}`];
  }

  // Optionales Spieler-Lieblingsdoppel berücksichtigen, wenn direkt stellbar in 2 Darts
  if (favDouble && outRule === 'DOUBLE' && dartsLeft >= 2 && remainingScore > 40 && remainingScore <= 60 && remainingScore !== 50) {
    const parsedFav = parseSegment(favDouble === 'Bull' ? 'BULL' : favDouble);
    if (parsedFav && parsedFav.isDouble) {
      const setupNeeded = remainingScore - parsedFav.score;
      if (setupNeeded >= 1 && setupNeeded <= 20) {
        return [`S${setupNeeded}`, parsedFav.label];
      }
    }
  }

  if (remainingScore > 170 || BOGEY_NUMBERS.has(remainingScore)) {
    // Setup Wurfempfehlung
    if (remainingScore > 170) {
      return ['T20', 'T20', 'T20'];
    }
    // Bogey: hinterlässt gutes Finish
    return ['T20', '...'];
  }

  const guide = CHECKOUT_GUIDE[remainingScore];
  if (!guide) return null;

  if (guide.length <= dartsLeft) {
    return guide;
  }
  return null;
}

/**
 * Liefert Checkout- oder Setup-Empfehlung für Trainingsmodi mit mehreren Aufnahmen (121, Catch 40).
 */
export function getTrainingCheckoutAdvice(remainingScore, totalDartsLeft, dartsLeftInTurn = 3, favDouble = null) {
  if (remainingScore <= 1 || totalDartsLeft <= 0) return null;

  const direct = getCheckoutRecommendation(remainingScore, Math.min(dartsLeftInTurn, totalDartsLeft), 'DOUBLE', favDouble);
  if (direct) return direct;

  // Wenn in dieser Aufnahme nicht direkt checkbar, aber noch weitere Darts im Versuch übrig sind:
  if (totalDartsLeft >= 2 && remainingScore <= 170 && CHECKOUT_GUIDE[remainingScore]) {
    return CHECKOUT_GUIDE[remainingScore].slice(0, Math.min(dartsLeftInTurn, totalDartsLeft));
  }

  // Setup auf Lieblingsdoppel (Standard D16 = 32 oder D20 = 40)
  const targetLeave = 32;
  const diff = remainingScore - targetLeave;
  if (diff > 60) return ['T20'];
  if (diff > 20 && diff <= 60 && diff % 3 === 0) return [`T${diff / 3}`];
  if (diff >= 1 && diff <= 20) return [`S${diff}`];
  return ['T20'];
}

/**
 * Offizielle JDC Academy Shirt-Graduierung (0 bis 1200+ Punkte)
 */
export const JDC_SHIRT_LEVELS = [
  { id: 'starter', name: 'Starter', badge: '🎯 Starter', color: '#8b9bb4', min: 0, nextMin: 250, nextName: 'White Shirt' },
  { id: 'white', name: 'White Shirt', badge: '⚪ White Shirt', color: '#f8fafc', min: 250, nextMin: 400, nextName: 'Red Shirt' },
  { id: 'red', name: 'Red Shirt', badge: '🔴 Red Shirt', color: '#ef4444', min: 400, nextMin: 550, nextName: 'Blue Shirt' },
  { id: 'blue', name: 'Blue Shirt', badge: '🔵 Blue Shirt', color: '#3b82f6', min: 550, nextMin: 700, nextName: 'Yellow Shirt' },
  { id: 'yellow', name: 'Yellow Shirt', badge: '🟡 Yellow Shirt', color: '#facc15', min: 700, nextMin: 850, nextName: 'Green Shirt' },
  { id: 'green', name: 'Green Shirt', badge: '🟢 Green Shirt', color: '#22c55e', min: 850, nextMin: 1000, nextName: 'Purple Shirt' },
  { id: 'purple', name: 'Purple Shirt', badge: '🟣 Purple Shirt', color: '#a855f7', min: 1000, nextMin: 1200, nextName: 'Black Shirt' },
  { id: 'black', name: 'Black Shirt (Elite)', badge: '⚫ Black Shirt', color: '#ffd600', min: 1200, nextMin: null, nextName: null }
];

export function getJdcShirtRank(score) {
  let rank = JDC_SHIRT_LEVELS[0];
  for (const lvl of JDC_SHIRT_LEVELS) {
    if (score >= lvl.min) {
      rank = lvl;
    }
  }
  return rank;
}

/**
 * Simuliert einen Dart-Wurf für einen Bot mit einem Ziel-Average.
 * Verwendet polar-geometrische Dartboard-Koordinaten und Normalverteilung.
 */
export function simulateBotThrow(currentScore, dartsLeftInTurn, botAverage = 60, outRule = 'DOUBLE') {
  // Zielsegment bestimmen
  let target = 'T20';

  if (currentScore <= 170) {
    const rec = getCheckoutRecommendation(currentScore, dartsLeftInTurn, outRule);
    if (rec && rec.length > 0) {
      target = rec[0];
    } else if (currentScore <= 40 && currentScore % 2 === 0) {
      target = `D${currentScore / 2}`;
    } else if (currentScore === 50) {
      target = 'BULL';
    } else if (currentScore < 100) {
      // Setup-Wurf: z. B. auf Single werfen, um gerades Doppel zu stellen
      if (currentScore % 2 !== 0) {
        // ungerade: wirf auf kleine ungerade Zahl
        target = `S${currentScore > 60 ? 19 : 7}`;
      } else {
        target = 'S16';
      }
    }
  } else if (currentScore >= 180) {
    target = 'T20';
  }

  // Treffergenauigkeit exakt kalibriert auf Ziel-Average:
  // 35 -> ~34-35 Avg (Anfänger)
  // 50 -> ~50 Avg (Hobbyspieler)
  // 65 -> ~65-66 Avg (Vereinsspieler)
  // 80 -> ~80 Avg (Halbprofi)
  // 95 -> ~95-97 Avg (PDC Pro)
  const s = Math.min(Math.max((botAverage - 28) / 67, 0), 1.2);
  const rand = Math.random();

  const parsedTarget = parseSegment(target);

  if (parsedTarget.isDouble) {
    // Doppel-Trefferchance: ~9% bei 35 bis ~47% bei 95
    const dHit = 0.09 + s * 0.38;
    const dSingle = 0.50; // Treffer ins Single (innen)
    if (rand < dHit) {
      return parsedTarget;
    } else if (rand < dHit + dSingle) {
      return parseSegment(parsedTarget.value === 25 ? '25' : `S${parsedTarget.value}`);
    } else {
      return parseSegment('0');
    }
  }

  if (parsedTarget.isTriple) {
    // Triple-Trefferquote: ~4% bei 35 bis ~47% bei 95
    const tHit = 0.04 + s * 0.43;
    const sHit = 0.40 + s * 0.06;
    const nHit = Math.max(0.08, 0.46 - s * 0.36);

    if (rand < tHit) {
      return parsedTarget;
    } else if (rand < tHit + sHit) {
      return parseSegment(`S${parsedTarget.value}`);
    } else if (rand < tHit + sHit + nHit) {
      const neighbors = getSegmentNeighbors(parsedTarget.value);
      const neighbor = Math.random() < 0.5 ? neighbors[0] : neighbors[1];
      return parseSegment(`S${neighbor}`);
    } else {
      return parseSegment('0');
    }
  }

  // Single Wurf
  const singleHit = 0.45 + s * 0.45;
  if (rand < singleHit) {
    return parsedTarget;
  } else {
    const neighbors = getSegmentNeighbors(parsedTarget.value);
    const neighbor = Math.random() < 0.5 ? neighbors[0] : neighbors[1];
    return parseSegment(`S${neighbor}`);
  }
}

/**
 * Universeller Wurf-Simulator auf ein beliebiges Zielsegment.
 */
export function simulateGenericThrow(targetStr, botAverage = 60) {
  const s = Math.min(Math.max((botAverage - 28) / 67, 0), 1.2);
  const rand = Math.random();
  const parsedTarget = parseSegment(targetStr);

  if (parsedTarget.label === 'BULL') {
    const bullHit = 0.05 + s * 0.35;
    const outerBullHit = 0.20 + s * 0.35;
    if (rand < bullHit) return parseSegment('BULL');
    if (rand < bullHit + outerBullHit) return parseSegment('25');
    const randomSeg = BOARD_SEGMENTS[Math.floor(Math.random() * BOARD_SEGMENTS.length)];
    return parseSegment(`S${randomSeg}`);
  }

  if (parsedTarget.label === '25') {
    const outerBullHit = 0.25 + s * 0.45;
    if (rand < outerBullHit) return parseSegment('25');
    if (rand < outerBullHit + 0.05 + s * 0.10) return parseSegment('BULL');
    const randomSeg = BOARD_SEGMENTS[Math.floor(Math.random() * BOARD_SEGMENTS.length)];
    return parseSegment(`S${randomSeg}`);
  }

  if (parsedTarget.isDouble) {
    const dHit = 0.09 + s * 0.38;
    const dSingle = 0.50;
    if (rand < dHit) return parsedTarget;
    if (rand < dHit + dSingle) return parseSegment(`S${parsedTarget.value}`);
    return parseSegment('0');
  }

  if (parsedTarget.isTriple) {
    const tHit = 0.04 + s * 0.43;
    const sHit = 0.40 + s * 0.06;
    const nHit = Math.max(0.08, 0.46 - s * 0.36);
    if (rand < tHit) return parsedTarget;
    if (rand < tHit + sHit) return parseSegment(`S${parsedTarget.value}`);
    if (rand < tHit + sHit + nHit) {
      const neighbors = getSegmentNeighbors(parsedTarget.value);
      return parseSegment(`S${Math.random() < 0.5 ? neighbors[0] : neighbors[1]}`);
    }
    return parseSegment('0');
  }

  // Single Ziel
  const singleHit = 0.45 + s * 0.45;
  if (rand < singleHit) return parsedTarget;
  const neighbors = getSegmentNeighbors(parsedTarget.value);
  const neighbor = Math.random() < 0.5 ? neighbors[0] : neighbors[1];
  return parseSegment(`S${neighbor}`);
}

/**
 * Simuliert einen Cricket-Wurf für die Bot-KI
 */
export function simulateCricketBotThrow(botPlayer, allPlayers, botAverage = 60, isCutThroat = false) {
  const cricketNumbers = [20, 19, 18, 17, 16, 15, 'BULL'];

  // Ziel-Heuristik:
  // 1. Höchste offene Zahl des Bots finden
  // 2. Prüfen, ob Gegner führen oder offene Zahlen punkten können
  let target = 'T20';

  for (const seg of cricketNumbers) {
    const botMarks = botPlayer.cricketMarks[seg] || 0;
    const isClosedByBot = botMarks >= 3;

    // Prüfen, ob alle Gegner diese Zahl geschlossen haben
    const allOpponentsClosed = allPlayers
      .filter(p => p.id !== botPlayer.id)
      .every(p => (p.cricketMarks[seg] || 0) >= 3);

    if (!isClosedByBot) {
      // Wenn noch nicht geschlossen: Priorisiere diese Zahl
      target = seg === 'BULL' ? 'BULL' : `T${seg}`;
      break;
    } else if (!allOpponentsClosed) {
      // Zahl ist geschlossen, Gegner haben sie aber noch offen -> Punkte sammeln!
      target = seg === 'BULL' ? 'BULL' : `T${seg}`;
      break;
    }
  }

  return simulateGenericThrow(target, botAverage);
}

/**
 * Simuliert einen Wurf für Around The Clock
 */
export function simulateAroundTheClockBotThrow(targetNum, variant = 'ANY', allowSkip = true, botAverage = 60) {
  let target = `S${targetNum}`;
  if (targetNum === 'BULL' || targetNum === 25) {
    target = 'BULL';
  } else if (variant === 'DOUBLE_ONLY') {
    target = `D${targetNum}`;
  } else if (variant === 'TRIPLE_ONLY') {
    target = `T${targetNum}`;
  } else if (allowSkip) {
    // Bei Skip-Bonus versucht ein guter Bot auf Triple zu zielen
    target = botAverage >= 65 ? `T${targetNum}` : `S${targetNum}`;
  }

  return simulateGenericThrow(target, botAverage);
}

/**
 * Simuliert einen Wurf für Bob's 27 (Zielt immer auf das Doppel der Runde)
 */
export function simulateBobs27BotThrow(roundNumber, botAverage = 60) {
  const target = roundNumber === 21 ? 'BULL' : `D${roundNumber}`;
  return simulateGenericThrow(target, botAverage);
}

/**
 * Simuliert einen Wurf für Shanghai
 */
export function simulateShanghaiBotThrow(targetNum, currentTurnDarts = [], botAverage = 60) {
  // Prüfen, was in dieser Runde schon geworfen wurde
  const hasSingle = currentTurnDarts.some(d => d.value === targetNum && d.multiplier === 1);
  const hasDouble = currentTurnDarts.some(d => d.value === targetNum && d.multiplier === 2);
  const hasTriple = currentTurnDarts.some(d => d.value === targetNum && d.multiplier === 3);

  let target = `T${targetNum}`;
  if (!hasSingle && (hasDouble || hasTriple)) {
    target = `S${targetNum}`;
  } else if (!hasDouble && (hasSingle || hasTriple)) {
    target = `D${targetNum}`;
  } else if (!hasTriple) {
    target = `T${targetNum}`;
  }

  return simulateGenericThrow(target, botAverage);
}

export function getSegmentNeighbors(segmentNum) {
  const idx = BOARD_SEGMENTS.indexOf(segmentNum);
  if (idx === -1) return [1, 5];
  const left = BOARD_SEGMENTS[(idx - 1 + BOARD_SEGMENTS.length) % BOARD_SEGMENTS.length];
  const right = BOARD_SEGMENTS[(idx + 1) % BOARD_SEGMENTS.length];
  return [left, right];
}

/**
 * Simuliert einen Wurf für 121 Checkout-Ladder & Catch 40
 */
export function simulateCheckoutTrainingBotThrow(remainingScore, totalDartsLeft, dartsLeftInTurn = 3, botAverage = 60) {
  const advice = getTrainingCheckoutAdvice(remainingScore, totalDartsLeft, dartsLeftInTurn);
  if (advice && advice.length > 0 && advice[0] !== '...') {
    return simulateGenericThrow(advice[0], botAverage);
  }
  return simulateBotThrow(remainingScore, Math.min(dartsLeftInTurn, totalDartsLeft), botAverage, 'DOUBLE');
}

/**
 * Simuliert einen Wurf für Count-Up / Highscore
 */
export function simulateCountUpBotThrow(segmentFilter = 'ALL', botAverage = 60) {
  if (segmentFilter === 'BULL') {
    return simulateGenericThrow('BULL', botAverage);
  }
  if (segmentFilter === '20' || segmentFilter === '19' || segmentFilter === '18') {
    return simulateGenericThrow(`T${segmentFilter}`, botAverage);
  }
  // Standard Scoring: T20 mit gelegentlichem Wechsel auf T19
  const target = Math.random() < 0.85 ? 'T20' : 'T19';
  return simulateGenericThrow(target, botAverage);
}

/**
 * Simuliert einen taktischen Wurf für Killer
 */
export function simulateKillerBotThrow(botPlayer, allPlayers, config = {}, botAverage = 60) {
  // Phase 0: Einwurf auf freie Zahl 1..20
  if (config.phase === 'ASSIGN_NUMBERS') {
    const taken = new Set(allPlayers.map(p => p.killerNumber).filter(Boolean));
    const free = BOARD_SEGMENTS.filter(n => !taken.has(n));
    const targetNum = free[Math.floor(Math.random() * free.length)] || 20;
    const thrown = simulateGenericThrow(`S${targetNum}`, Math.max(botAverage, 75));
    // Falls verfehlt oder besetzte Zahl getroffen, garantiere gültiges freies Segment für flüssiges Spiel
    if (!thrown.value || thrown.value === 25 || taken.has(thrown.value)) {
      return parseSegment(`S${targetNum}`);
    }
    return thrown;
  }

  // Phase 1: Noch kein Killer -> eigenes Doppel treffen!
  if (!botPlayer.isKiller) {
    return simulateGenericThrow(`D${botPlayer.killerNumber}`, botAverage);
  }

  // Phase 2: Bot ist Killer -> wähle bestes lebendes Gegnerziel
  const opponents = allPlayers.filter(p => p.id !== botPlayer.id && !p.isEliminated && p.lives > 0 && p.killerNumber);
  if (opponents.length === 0) {
    return simulateGenericThrow('BULL', botAverage);
  }

  // Priorisiere andere aktive Killer, danach Gegner mit wenigsten Leben (Elimination sichern)
  const neighborsOfSelf = getSegmentNeighbors(botPlayer.killerNumber);
  opponents.sort((a, b) => {
    if (a.isKiller !== b.isKiller) return a.isKiller ? -1 : 1;
    if (config.selfSuicide) {
      const aRisky = neighborsOfSelf.includes(a.killerNumber) ? 1 : 0;
      const bRisky = neighborsOfSelf.includes(b.killerNumber) ? 1 : 0;
      if (aRisky !== bRisky) return aRisky - bRisky;
    }
    return a.lives - b.lives;
  });

  const victim = opponents[0];
  if (config.hitRule === 'ANY_RING') {
    // Bei Single=1, Double=2, Triple=3 zielen stärkere Bots auf Triple, schwächere sicher aufs Single/Double
    const prefix = botAverage >= 65 ? 'T' : 'S';
    return simulateGenericThrow(`${prefix}${victim.killerNumber}`, botAverage);
  }
  return simulateGenericThrow(`D${victim.killerNumber}`, botAverage);
}

/**
 * Simuliert einen Wurf für Halve-It / Split Score
 */
export function simulateHalveItBotThrow(roundDef, currentTurnDarts = [], botAverage = 60) {
  const dartsThrown = currentTurnDarts.length;
  const hasValidHitSoFar = currentTurnDarts.some(d => d.isHit);

  if (roundDef.type === 'NUMBER') {
    // Beim 3. Dart ohne bisherigen Treffer auf sicheres Single werfen, um Halbierung zu vermeiden!
    const safeMode = (dartsThrown === 2 && !hasValidHitSoFar);
    const prefix = (!safeMode && botAverage >= 60) ? 'T' : 'S';
    return simulateGenericThrow(`${prefix}${roundDef.value}`, botAverage);
  }

  if (roundDef.type === 'ANY_DOUBLE') {
    const fav = Math.random() < 0.6 ? 'D20' : 'D16';
    return simulateGenericThrow(fav, botAverage);
  }

  if (roundDef.type === 'ANY_TRIPLE') {
    const fav = Math.random() < 0.7 ? 'T20' : 'T19';
    return simulateGenericThrow(fav, botAverage);
  }

  if (roundDef.type === 'BULL') {
    const target = (dartsThrown === 2 && !hasValidHitSoFar) ? '25' : 'BULL';
    return simulateGenericThrow(target, botAverage);
  }

  if (roundDef.type === 'EXACT_41') {
    const sumSoFar = currentTurnDarts.reduce((acc, d) => acc + (d.score || 0), 0);
    const needed = 41 - sumSoFar;
    const dartsLeft = 3 - dartsThrown;

    if (needed <= 0) {
      return parseSegment('0'); // Absichtlich vorbeiwerfen, falls exakt 41 schon mit 2 Darts erreicht!
    }
    if (dartsLeft === 3) {
      return simulateGenericThrow('S20', botAverage); // Klassischer Weg: 20 -> 20 -> 1
    }
    if (dartsLeft === 2) {
      if (needed > 20 && needed <= 40) {
        const firstSetup = Math.min(20, needed - 1);
        return simulateGenericThrow(`S${firstSetup}`, botAverage);
      }
      if (needed <= 20) {
        // Stell dir S1 für den letzten Dart oder wirf knapp drunter
        return needed > 1 ? simulateGenericThrow(`S${needed - 1}`, botAverage) : parseSegment('0');
      }
      return simulateGenericThrow('T13', botAverage);
    }
    // Letzter Dart (dartsLeft === 1): Exakt benötigter Wert!
    if (needed <= 20) return simulateGenericThrow(`S${needed}`, botAverage);
    if (needed === 25) return simulateGenericThrow('25', botAverage);
    if (needed === 50) return simulateGenericThrow('BULL', botAverage);
    if (needed <= 40 && needed % 2 === 0) return simulateGenericThrow(`D${needed / 2}`, botAverage);
    if (needed <= 60 && needed % 3 === 0) return simulateGenericThrow(`T${needed / 3}`, botAverage);
    return simulateGenericThrow('S20', botAverage);
  }

  return simulateGenericThrow('T20', botAverage);
}

/**
 * Simuliert einen Wurf für die offizielle JDC Challenge
 */
export function simulateJdcBotThrow(phase, targetInfo, currentTurnDarts = [], botAverage = 60) {
  if (phase === 2) {
    // Phase 2: 1 Dart pro Doppel (D1..D20, BULL)
    return simulateGenericThrow(targetInfo.segmentCode, botAverage);
  }

  // Phase 1 & 3: Shanghai Runden (mit +100 Shanghai-Bonus!)
  const num = targetInfo.number;
  const hasSingle = currentTurnDarts.some(d => d.value === num && d.multiplier === 1);
  const hasDouble = currentTurnDarts.some(d => d.value === num && d.multiplier === 2);
  const hasTriple = currentTurnDarts.some(d => d.value === num && d.multiplier === 3);

  // Wenn schon 2 verschiedene Ringe der Zahl sitzen, gezielt den 3. Ring für +100 Bonus angreifen!
  if (currentTurnDarts.length === 2) {
    if (hasTriple && hasSingle && !hasDouble) return simulateGenericThrow(`D${num}`, botAverage);
    if (hasTriple && hasDouble && !hasSingle) return simulateGenericThrow(`S${num}`, botAverage);
    if (hasDouble && hasSingle && !hasTriple) return simulateGenericThrow(`T${num}`, botAverage);
  }

  // Sonst maximales Scoring auf Triple (bzw. bei niedrigem Bot-Avg Mix aus Single/Triple)
  const target = botAverage >= 50 ? `T${num}` : `S${num}`;
  return simulateGenericThrow(target, botAverage);
}
