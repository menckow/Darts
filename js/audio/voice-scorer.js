/**
 * Freihändiges Voice-Scoring am Oche (Tap-to-Speak & Push-to-Talk)
 * - Kein dauerhaft offenes Mikrofon (100% Schutz vor Hintergrundgesprächen + iOS/Android-kompatibel)
 * - Bilingualer DE/EN Darts-Parser:
 *   • X01 / Summen-Modus: 3-Dart-Gesamtsummen (0–180) inkl. optionaler Checkout-Dart-Anzahl ("40 mit 2 Darts")
 *   • Trainings- & Segment-Modi: 1–3 Segmente in einem Atemzug ("Triple 20, Single 5, Miss", "Bullseye", "Tops")
 *   • Steuerbefehle: "Zurück" / "Undo", "Wiederholen" / "Redo", "Rest" / "Checkout"
 */

export const IMPOSSIBLE_3DART_SCORES = new Set([179, 178, 176, 175, 173, 172, 169, 166, 163]);

const DE_UNITS = {
  null: 0,
  ein: 1,
  eins: 1,
  eine: 1,
  einen: 1,
  einem: 1,
  erster: 1,
  erste: 1,
  ersten: 1,
  zwei: 2,
  zwo: 2,
  zweiter: 2,
  zweite: 2,
  zweiten: 2,
  drei: 3,
  dritter: 3,
  dritte: 3,
  dritten: 3,
  vier: 4,
  fuenf: 5,
  funf: 5,
  sechs: 6,
  sieben: 7,
  acht: 8,
  neun: 9,
  zehn: 10,
  elf: 11,
  zwoelf: 12,
  zwolf: 12,
  dreizehn: 13,
  vierzehn: 14,
  fuenfzehn: 15,
  funfzehn: 15,
  sechzehn: 16,
  siebzehn: 17,
  achtzehn: 18,
  neunzehn: 19
};

const DE_TENS = {
  zwanzig: 20,
  dreissig: 30,
  vierzig: 40,
  fuenfzig: 50,
  funfzig: 50,
  sechzig: 60,
  siebzig: 70,
  achtzig: 80,
  neunzig: 90
};

const EN_UNITS = {
  zero: 0,
  nil: 0,
  love: 0,
  one: 1,
  first: 1,
  two: 2,
  second: 2,
  three: 3,
  third: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19
};

const EN_TENS = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fourty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90
};

/**
 * Normalisiert gesprochene Transkripte (Umlaute, Satzzeichen, typische STT-Varianten).
 */
export function normalizeVoiceText(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    // Kompaktschreibweisen wie "t20", "d16", "s5" auftrennen in "t 20"
    .replace(/\b([sdt])(\d{1,2})\b/g, '$1 $2')
    .replace(/[,.;:!?/\\()[\]"+*–—-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Häufige mehrteilige Darts-Phrasen kanonisieren
  s = s
    .replace(/\bone\s+hundred\s+(?:and\s+)?eighty\b/g, '180')
    .replace(/\bone\s+eighty\b/g, '180')
    .replace(/\bton\s+eighty\b/g, '180')
    .replace(/\bmaximum\b/g, '180')
    .replace(/\bone\s+hundred\s+(?:and\s+)?forty\b/g, '140')
    .replace(/\bone\s+forty\b/g, '140')
    .replace(/\bton\s+forty\b/g, '140')
    .replace(/\bton\s+twenty\b/g, '120')
    .replace(/\bno\s+score\b/g, 'noscore')
    .replace(/\bkein\s+score\b/g, 'noscore')
    .replace(/\bkeine\s+punkte\b/g, 'noscore')
    .replace(/\bnull\s+punkte\b/g, 'noscore')
    .replace(/\bkein\s+treffer\b/g, 'miss')
    .replace(/\bbulls?\s+eye\b/g, 'bullseye')
    .replace(/\bbullenauge\b/g, 'bullseye')
    .replace(/\brotes\s+bull\b/g, 'bullseye')
    .replace(/\bvolles\s+bull\b/g, 'bullseye')
    .replace(/\bdoppel\s+bull(?:seye)?\b/g, 'bullseye')
    .replace(/\bdouble\s+bull(?:seye)?\b/g, 'bullseye')
    .replace(/\bd\s+25\b/g, 'bullseye')
    .replace(/\bdoppel\s+25\b/g, 'bullseye')
    .replace(/\bdouble\s+25\b/g, 'bullseye')
    .replace(/\bsingle\s+bull\b/g, 'outerbull')
    .replace(/\bsingel\s+bull\b/g, 'outerbull')
    .replace(/\beinfach\s+bull\b/g, 'outerbull')
    .replace(/\bouter\s+bull\b/g, 'outerbull')
    .replace(/\bgruenes\s+bull\b/g, 'outerbull')
    .replace(/\bhalbes\s+bull\b/g, 'outerbull')
    .replace(/\bs\s+25\b/g, 'outerbull');

  return s.trim();
}

/**
 * Parst ein einzelnes zusammengesetztes deutsches Zahlwort (0 bis 199),
 * z. B. "sechsundzwanzig" -> 26, "hundertvierzig" -> 140, "einhundertachtzig" -> 180.
 */
export function parseGermanCompoundNumber(word) {
  if (!word) return null;
  if (/^\d+$/.test(word)) return parseInt(word, 10);
  if (Object.hasOwn(DE_UNITS, word)) return DE_UNITS[word];
  if (Object.hasOwn(DE_TENS, word)) return DE_TENS[word];
  if (Object.hasOwn(EN_UNITS, word)) return EN_UNITS[word];
  if (Object.hasOwn(EN_TENS, word)) return EN_TENS[word];

  let rest = word;
  let total = 0;

  if (rest === 'hundert' || rest === 'einhundert' || rest === 'hundred') {
    return 100;
  }

  if (rest.startsWith('einhundert')) {
    total += 100;
    rest = rest.slice('einhundert'.length);
    if (rest.startsWith('und')) rest = rest.slice(3);
  } else if (rest.startsWith('hundert')) {
    total += 100;
    rest = rest.slice('hundert'.length);
    if (rest.startsWith('und')) rest = rest.slice(3);
  }

  if (!rest) return total;
  if (Object.hasOwn(DE_UNITS, rest)) return total + DE_UNITS[rest];
  if (Object.hasOwn(DE_TENS, rest)) return total + DE_TENS[rest];

  // Muster "<einer>und<zehner>", z. B. "sechsundzwanzig" oder "einundvierzig"
  const undIdx = rest.indexOf('und');
  if (undIdx > 0) {
    const unitPart = rest.slice(0, undIdx);
    const tensPart = rest.slice(undIdx + 3);
    if (Object.hasOwn(DE_UNITS, unitPart) && Object.hasOwn(DE_TENS, tensPart)) {
      const u = DE_UNITS[unitPart];
      if (u >= 1 && u <= 9) {
        return total + u + DE_TENS[tensPart];
      }
    }
  }

  return null;
}

/**
 * Liest ab Token-Position `startIdx` eine gesprochene Zahl (auch über mehrere Wörter verteilt,
 * z. B. ["ein", "hundert", "vierzig"] -> { value: 140, nextIndex: 3 } oder ["twenty", "six"] -> 26).
 */
function consumeNumberAt(tokens, startIdx) {
  if (startIdx >= tokens.length) return null;
  const t0 = tokens[startIdx];

  // 1. Direktes Ziffern- oder Komposit-Wort
  const direct = parseGermanCompoundNumber(t0);

  // Spezialfall Deutsch mehrteilig: "ein hundert ..." / "hundert vierzig" / "sechs und zwanzig"
  if (t0 === 'ein' && tokens[startIdx + 1] === 'hundert') {
    const sub = consumeNumberAt(tokens, startIdx + 2);
    if (sub && sub.value < 100) {
      return { value: 100 + sub.value, nextIndex: sub.nextIndex };
    }
    return { value: 100, nextIndex: startIdx + 2 };
  }

  if (t0 === 'hundert' || t0 === 'einhundert') {
    let next = startIdx + 1;
    if (tokens[next] === 'und') next++;
    const sub = consumeNumberAt(tokens, next);
    if (sub && sub.value > 0 && sub.value < 100) {
      return { value: 100 + sub.value, nextIndex: sub.nextIndex };
    }
    return { value: 100, nextIndex: startIdx + 1 };
  }

  // Deutsch getrennt: "sechs und zwanzig"
  if (
    direct !== null &&
    direct >= 1 &&
    direct <= 9 &&
    tokens[startIdx + 1] === 'und' &&
    Object.hasOwn(DE_TENS, tokens[startIdx + 2] || '')
  ) {
    return {
      value: direct + DE_TENS[tokens[startIdx + 2]],
      nextIndex: startIdx + 3
    };
  }

  // Englisch mehrteilig: "one hundred (and) forty five" / "one forty" / "twenty six"
  if (t0 === 'one' && tokens[startIdx + 1] === 'hundred') {
    let next = startIdx + 2;
    if (tokens[next] === 'and') next++;
    const sub = consumeNumberAt(tokens, next);
    if (sub && sub.value > 0 && sub.value < 100) {
      return { value: 100 + sub.value, nextIndex: sub.nextIndex };
    }
    return { value: 100, nextIndex: startIdx + 2 };
  }

  if (t0 === 'one' && Object.hasOwn(EN_TENS, tokens[startIdx + 1] || '')) {
    const tens = EN_TENS[tokens[startIdx + 1]];
    const uToken = tokens[startIdx + 2];
    if (uToken && Object.hasOwn(EN_UNITS, uToken) && EN_UNITS[uToken] >= 1 && EN_UNITS[uToken] <= 9) {
      return { value: 100 + tens + EN_UNITS[uToken], nextIndex: startIdx + 3 };
    }
    return { value: 100 + tens, nextIndex: startIdx + 2 };
  }

  if (Object.hasOwn(EN_TENS, t0)) {
    const tens = EN_TENS[t0];
    const uToken = tokens[startIdx + 1];
    if (uToken && Object.hasOwn(EN_UNITS, uToken) && EN_UNITS[uToken] >= 1 && EN_UNITS[uToken] <= 9) {
      return { value: tens + EN_UNITS[uToken], nextIndex: startIdx + 2 };
    }
    return { value: tens, nextIndex: startIdx + 1 };
  }

  if (direct !== null) {
    return { value: direct, nextIndex: startIdx + 1 };
  }

  return null;
}

const TRIPLE_WORDS = new Set(['triple', 'trippel', 'tripel', 'treble', 'trebel', 'dreifach', 't']);
const DOUBLE_WORDS = new Set(['double', 'doppel', 'doppelt', 'dubbel', 'zweifach', 'd']);
const SINGLE_WORDS = new Set(['single', 'singel', 'einfach', 's']);
const MISS_WORDS = new Set(['miss', 'noscore', 'daneben', 'vorbei', 'nichts', 'draussen', 'aus', 'fehl', 'fehlwurf']);

/**
 * Haupt-Parser für gesprochene Darts-Eingaben.
 * @param {string} rawText - Vom Browser erkanntes Transkript
 * @param {object} options
 * @param {'SUM'|'SEGMENTS'|'CHECKOUT_DARTS'} [options.expectMode='SUM']
 * @param {number} [options.maxDartsLeft=3]
 */
export function parseVoiceUtterance(rawText, options = {}) {
  const expectMode = options.expectMode || 'SUM';
  const maxDartsLeft = Math.max(1, Math.min(3, options.maxDartsLeft || 3));
  const norm = normalizeVoiceText(rawText);

  if (!norm) {
    return { type: 'ERROR', error: 'Keine Sprache erkannt.' };
  }

  const tokens = norm.split(' ').filter(Boolean);

  // 1. Modus: Antwort im Checkout-Darts-Dialog ("1", "Zwei Darts", "Dritter", "Abbrechen")
  if (expectMode === 'CHECKOUT_DARTS') {
    if (tokens.some((w) => ['abbrechen', 'cancel', 'zurueck', 'weg', 'stopp', 'stop'].includes(w))) {
      return { type: 'COMMAND', command: 'CANCEL' };
    }
    for (let i = 0; i < tokens.length; i++) {
      const parsed = consumeNumberAt(tokens, i);
      if (parsed && [1, 2, 3].includes(parsed.value)) {
        return { type: 'CHECKOUT_DARTS', darts: parsed.value };
      }
    }
    return { type: 'ERROR', error: 'Bitte „1“, „2“ oder „3“ Darts sagen.' };
  }

  // 2. Globale Steuerbefehle prüfen ("Zurück", "Wiederholen", "Rest")
  const joined = tokens.join(' ');
  if (
    /^(?:dart\s+|wurf\s+|aufnahme\s+|bitte\s+|mach\s+)?(?:zurueck|undo|rueckgaengig|korrektur|storno)(?:\s+bitte)?$/.test(joined) ||
    joined === 'letzter wurf weg'
  ) {
    return { type: 'COMMAND', command: 'UNDO' };
  }

  if (/^(?:bitte\s+)?(?:wiederholen|redo|vorwaerts|wiederherstellen)$/.test(joined)) {
    return { type: 'COMMAND', command: 'REDO' };
  }

  if (
    /^(?:wie\s*viel\s+)?(?:rest|checkout|checkout\s+weg|finish|restscore|was\s+brauche\s+ich|was\s+steht)$/.test(joined)
  ) {
    return { type: 'COMMAND', command: 'REMAINING' };
  }

  // 3. Modus SUM (X01 & Standard-Count-Up: Immer 3-Dart-Gesamtsumme 0–180!)
  if (expectMode === 'SUM') {
    if (
      tokens.every((t) =>
        ['noscore', 'miss', 'bust', 'ueberworfen', 'null', 'zero', 'nichts', 'daneben', 'vorbei'].includes(t)
      )
    ) {
      return { type: 'SUM', score: 0, checkoutDarts: null };
    }

    // Optionale Checkout-Dart-Anzahl am Satzende erkennen:
    // z. B. "40 mit 2 darts", "32 in 1 dart", "40 auf den zweiten dart", "check 40 mit einem pfeil"
    let checkoutDarts = null;
    const checkoutMatch = joined.match(
      /\b(?:mit|in|auf(?:\s+den)?|nach)\s+(1|2|3|ein|eins|einem|einen|ersten|erster|zwei|zwo|zweiten|zweiter|drei|dritten|dritter)(?:\s+(?:darts?|pfeilen?|pfeil))?$/
    );
    let workingTokens = tokens;
    if (checkoutMatch) {
      const dartNum = parseGermanCompoundNumber(checkoutMatch[1]);
      if (dartNum && [1, 2, 3].includes(dartNum)) {
        checkoutDarts = dartNum;
        const prefixStr = joined.slice(0, checkoutMatch.index).trim();
        workingTokens = prefixStr ? prefixStr.split(' ').filter(Boolean) : tokens;
      }
    }

    // Darts-Slang für Summen
    const cleanWords = workingTokens.filter(
      (w) => !['score', 'summe', 'punkte', 'points', 'aufnahme', 'check', 'checkout', 'finish', 'scored'].includes(w)
    );

    if (cleanWords.length === 1 && (cleanWords[0] === 'ton' || cleanWords[0] === 'tonne')) {
      return { type: 'SUM', score: 100, checkoutDarts };
    }
    if (cleanWords.length === 1 && (cleanWords[0] === 'bullseye' || cleanWords[0] === 'bull')) {
      return { type: 'SUM', score: 50, checkoutDarts };
    }
    if (cleanWords.length === 1 && cleanWords[0] === 'outerbull') {
      return { type: 'SUM', score: 25, checkoutDarts };
    }
    if (cleanWords.length === 1 && cleanWords[0] === 'tops') {
      return { type: 'SUM', score: 40, checkoutDarts };
    }

    // Erste vollständige Zahl im bereinigten Ausdruck lesen
    for (let i = 0; i < cleanWords.length; i++) {
      const parsed = consumeNumberAt(cleanWords, i);
      if (parsed !== null) {
        const val = parsed.value;
        if (val < 0 || val > 180) {
          return {
            type: 'ERROR',
            error: `${val} Punkte sind ungültig (erlaubt: 0 bis 180).`
          };
        }
        if (IMPOSSIBLE_3DART_SCORES.has(val)) {
          return {
            type: 'ERROR',
            error: `${val} Punkte sind mit 3 Darts mathematisch unmöglich.`
          };
        }
        return { type: 'SUM', score: val, checkoutDarts };
      }
    }

    return {
      type: 'ERROR',
      error: `„${rawText.trim()}“ wurde nicht als Punktzahl (0–180) erkannt.`
    };
  }

  // 4. Modus SEGMENTS (Cricket & Trainingsmodi: 1 bis maxDartsLeft Segmente parsen)
  const segments = [];
  let i = 0;

  while (i < tokens.length && segments.length < maxDartsLeft) {
    const tok = tokens[i];

    // Füllwörter überspringen
    if (['und', 'and', 'dann', 'plus', 'dart', 'feld', 'segment', 'nummer', 'auf'].includes(tok)) {
      i++;
      continue;
    }

    if (tok === 'bullseye' || tok === 'bull') {
      segments.push('BULL');
      i++;
      continue;
    }

    if (tok === 'outerbull') {
      segments.push('25');
      i++;
      continue;
    }

    if (tok === 'tops') {
      segments.push('D20');
      i++;
      continue;
    }

    if (tok === 'madhouse') {
      segments.push('D1');
      i++;
      continue;
    }

    if (MISS_WORDS.has(tok)) {
      segments.push('0');
      i++;
      continue;
    }

    // Multiplikator + Zahl
    if (TRIPLE_WORDS.has(tok) || DOUBLE_WORDS.has(tok) || SINGLE_WORDS.has(tok)) {
      const prefix = TRIPLE_WORDS.has(tok) ? 'T' : DOUBLE_WORDS.has(tok) ? 'D' : 'S';
      const nextTok = tokens[i + 1];
      if (nextTok === 'bull' || nextTok === 'bullseye') {
        if (prefix === 'T') {
          return { type: 'ERROR', error: 'Triple Bull existiert nicht.' };
        }
        segments.push(prefix === 'D' ? 'BULL' : '25');
        i += 2;
        continue;
      }

      const numRes = consumeNumberAt(tokens, i + 1);
      if (!numRes) {
        return {
          type: 'ERROR',
          error: `Nach „${tok}“ fehlt ein gültiges Zahlenfeld (1–20).`
        };
      }
      if (numRes.value === 25 && prefix !== 'T') {
        segments.push(prefix === 'D' ? 'BULL' : '25');
        i = numRes.nextIndex;
        continue;
      }
      if (numRes.value < 1 || numRes.value > 20) {
        return {
          type: 'ERROR',
          error: `Feld ${prefix}${numRes.value} existiert nicht auf dem Dartboard (1–20).`
        };
      }
      segments.push(`${prefix}${numRes.value}`);
      i = numRes.nextIndex;
      continue;
    }

    // Alleinstehende Zahl im Segment-Modus (0 = Miss, 1..20 = Single, 25 = Outer Bull, 50 = Bullseye)
    const numRes = consumeNumberAt(tokens, i);
    if (numRes !== null) {
      const v = numRes.value;
      if (v === 0) {
        segments.push('0');
      } else if (v >= 1 && v <= 20) {
        segments.push(`S${v}`);
      } else if (v === 25) {
        segments.push('25');
      } else if (v === 50) {
        segments.push('BULL');
      } else {
        return {
          type: 'ERROR',
          error: `„${v}“ ist kein einzelnes Segment (nutze z. B. „Triple 20“ oder „Doppel 16“).`
        };
      }
      i = numRes.nextIndex;
      continue;
    }

    i++;
  }

  if (segments.length === 0) {
    return {
      type: 'ERROR',
      error: `„${rawText.trim()}“ wurde nicht als Dart-Segment erkannt.`
    };
  }

  return { type: 'SEGMENTS', segments };
}

/**
 * Push-to-Talk / Tap-to-Speak Controller rund um die Browser Web Speech API.
 */
export class VoiceScorer {
  constructor(options = {}) {
    const storedLang = typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem('darts_voice_lang')
      : null;
    this.lang = storedLang || options.lang || 'de-DE';
    this.onStateChange = options.onStateChange || null; // (state: 'IDLE'|'LISTENING'|'PROCESSING'|'ERROR', detail)
    this.onTranscript = options.onTranscript || null;   // (text, isFinal)
    this.onResult = options.onResult || null;           // (transcriptText)
    this.onBeforeStart = options.onBeforeStart || null;

    this.recognition = null;
    this.isListening = false;
    this.latestTranscript = '';
    this.finalHandled = false;
    this.silenceTimer = null;
  }

  static isSupported() {
    if (typeof window === 'undefined') return false;
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  setLanguage(langCode) {
    this.lang = langCode === 'en-GB' ? 'en-GB' : 'de-DE';
    try {
      localStorage.setItem('darts_voice_lang', this.lang);
    } catch {}
  }

  startSingleCapture() {
    if (!VoiceScorer.isSupported()) {
      this.emitState('ERROR', 'Spracherkennung wird von diesem Browser nicht unterstützt (nutze Chrome, Safari oder Edge).');
      return false;
    }

    if (this.isListening) {
      this.stopCapture(true);
      return false;
    }

    if (typeof this.onBeforeStart === 'function') {
      this.onBeforeStart();
    }

    const SpeechRecognitionClass = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SpeechRecognitionClass();
    rec.lang = this.lang;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 3;

    this.recognition = rec;
    this.isListening = true;
    this.latestTranscript = '';
    this.finalHandled = false;

    rec.onstart = () => {
      this.isListening = true;
      this.emitState('LISTENING', this.lang === 'en-GB' ? 'Listening …' : 'Höre zu …');
      clearTimeout(this.silenceTimer);
      this.silenceTimer = setTimeout(() => {
        if (this.isListening) {
          this.stopCapture(true);
        }
      }, 7500);
    };

    rec.onresult = (event) => {
      let interim = '';
      let finalStr = '';

      for (let idx = event.resultIndex; idx < event.results.length; idx++) {
        const res = event.results[idx];
        const txt = res[0]?.transcript || '';
        if (res.isFinal) {
          finalStr += txt + ' ';
        } else {
          interim += txt;
        }
      }

      const combined = (finalStr || interim).trim();
      if (combined) {
        this.latestTranscript = combined;
        if (typeof this.onTranscript === 'function') {
          this.onTranscript(combined, !!finalStr.trim());
        }
      }

      if (finalStr.trim() && !this.finalHandled) {
        this.finalHandled = true;
        clearTimeout(this.silenceTimer);
        this.emitState('PROCESSING', finalStr.trim());
        if (typeof this.onResult === 'function') {
          this.onResult(finalStr.trim());
        }
      }
    };

    rec.onerror = (event) => {
      clearTimeout(this.silenceTimer);
      this.isListening = false;
      this.recognition = null;

      if (event.error === 'aborted') {
        this.emitState('IDLE', '');
        return;
      }

      let msg = 'Spracheingabe konnte nicht ausgewertet werden.';
      if (event.error === 'not-allowed') {
        msg = 'Mikrofon-Zugriff für diese Seite blockiert – bitte links in der Adressleiste (Schloss/Einstellungen) erlauben.';
      } else if (event.error === 'service-not-allowed') {
        msg = 'Spracherkennungs-Dienst im Browser/System deaktiviert (auf Mac/iPhone bitte „Diktierfunktion“ aktivieren).';
      } else if (event.error === 'audio-capture') {
        msg = 'Kein aktives Mikrofon gefunden oder Mikrofon wird von einer anderen App belegt.';
      } else if (event.error === 'no-speech') {
        msg = 'Keine Stimme erkannt – tippe erneut zum Ansagen.';
      } else if (event.error === 'network') {
        msg = 'Spracherkennungs-Dienst offline nicht erreichbar.';
      }
      this.emitState('ERROR', msg);
    };

    rec.onend = () => {
      clearTimeout(this.silenceTimer);
      const wasListening = this.isListening;
      this.isListening = false;
      this.recognition = null;

      // Falls der Nutzer beim Hold-to-Talk loslässt, bevor isFinal kam, aber schon Interim-Text vorliegt:
      if (!this.finalHandled && this.latestTranscript) {
        this.finalHandled = true;
        if (typeof this.onResult === 'function') {
          this.onResult(this.latestTranscript);
        }
      } else if (wasListening && !this.finalHandled) {
        this.emitState('IDLE', '');
      } else {
        setTimeout(() => {
          if (!this.isListening) {
            this.emitState('IDLE', '');
          }
        }, 1200);
      }
    };

    try {
      rec.start();
      return true;
    } catch (err) {
      this.isListening = false;
      this.recognition = null;
      this.emitState('ERROR', err?.message || 'Mikrofon konnte nicht gestartet werden.');
      return false;
    }
  }

  /**
   * Beendet die laufende Aufnahme.
   * @param {boolean} commitInterim - true (Standard bei Hold-Release): wertet das bisher Gesagte noch aus; false: verwirft sofort.
   */
  stopCapture(commitInterim = true) {
    clearTimeout(this.silenceTimer);
    if (!this.recognition) {
      this.isListening = false;
      this.emitState('IDLE', '');
      return;
    }
    try {
      if (commitInterim) {
        this.recognition.stop();
      } else {
        this.latestTranscript = '';
        this.finalHandled = true;
        this.recognition.abort();
      }
    } catch {
      this.isListening = false;
      this.recognition = null;
      this.emitState('IDLE', '');
    }
  }

  emitState(state, detail = '') {
    if (typeof this.onStateChange === 'function') {
      this.onStateChange(state, detail);
    }
  }
}
