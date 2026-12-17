import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoomSyncManager } from '../js/net/room-sync.js';
import {
  validateRemoteAction,
  isValidSegmentCode,
  sanitizeImportedPlayer,
  sanitizeImportedMatch,
  csvField
} from '../js/util/validate.js';

function makeHost() {
  const engine = {
    isMatchOver: false,
    currentPlayerIndex: 1,
    players: [
      { name: 'Owen', seatId: 'seat_host' },
      { name: 'Anna', seatId: 'seat_anna' },
      { name: 'Ben', seatId: 'seat_ben' }
    ],
    historyStack: [],
    redoStack: [],
    getCurrentPlayer() { return this.players[this.currentPlayerIndex]; },
    createSnapshot() { return JSON.stringify({ players: this.players }); }
  };
  const actions = [];
  const app = {
    engine,
    currentMatchConfig: { players: [] },
    showToast() {},
    executeAuthoritativeRemoteAction: (a, p) => actions.push([a, p])
  };
  const rs = new RoomSyncManager(app);
  rs.role = 'HOST';
  rs.roomType = 'ONLINE';
  rs.roomCode = 'ABCDEF';
  rs.localSeatId = 'seat_host';
  rs.isMatchStarted = true;
  rs.lobbyPlayers = engine.players.map(p => ({ ...p }));
  const conns = {};
  for (const [peer, seat, secret] of [['peer_anna', 'seat_anna', 'secretA'], ['peer_ben', 'seat_ben', 'secretB']]) {
    const conn = { peer, open: true, send() {} };
    conns[peer] = conn;
    rs.clientConns.set(peer, { conn, seatId: null, name: '' });
    rs.handleMessageOnHost({ type: 'HELLO', seatId: seat, seatSecret: secret, playerProfile: { name: peer } }, conn);
  }
  return { rs, engine, actions, conns };
}

const dart = (sender, seg = 'T20') => ({ type: 'PLAYER_ACTION', action: 'DART', payload: { segmentCode: seg }, senderSeatId: sender });

test('Gefälschte senderSeatId wird ignoriert: es zählt der Sitz der Verbindung', () => {
  const { rs, actions, conns } = makeHost();
  // Anna ist dran. Ben gibt sich als Anna aus -> abgelehnt
  rs.handleMessageOnHost(dart('seat_anna'), conns.peer_ben);
  assert.equal(actions.length, 0);
  // Anna selbst darf werfen, auch wenn sie eine andere senderSeatId mitschickt
  rs.handleMessageOnHost(dart('seat_ben'), conns.peer_anna);
  assert.equal(actions.length, 1);
});

test('HELLO mit fremder Sitz-ID ohne passenden Schlüssel wird abgelehnt', () => {
  const { rs, conns } = makeHost();
  const evil = { peer: 'peer_evil', open: true, send() {} };
  rs.clientConns.set('peer_evil', { conn: evil, seatId: null, name: '' });
  rs.handleMessageOnHost({ type: 'HELLO', seatId: 'seat_anna', seatSecret: 'geraten', playerProfile: { name: 'Mallory' } }, evil);
  assert.equal(rs.clientConns.get('peer_evil').seatId, null);
  assert.equal(rs.lobbyPlayers.find(p => p.seatId === 'seat_anna').name, 'peer_anna');
  assert.ok(!rs.lobbyPlayers.some(p => p.name === 'Mallory'));
  // Auch der Sitz des Hosts ist tabu
  rs.handleMessageOnHost({ type: 'HELLO', seatId: 'seat_host', playerProfile: {} }, evil);
  assert.equal(rs.clientConns.get('peer_evil').seatId, null);
  // Eine Verbindung kann ihren Sitz nicht nachträglich wechseln
  rs.handleMessageOnHost({ type: 'HELLO', seatId: 'seat_neu', seatSecret: 'x', playerProfile: {} }, conns.peer_ben);
  assert.equal(rs.clientConns.get('peer_ben').seatId, 'seat_ben');
});

test('Rückkehr mit richtigem Schlüssel klappt, auch wenn die alte Verbindung noch offen ist', () => {
  const { rs, engine, actions } = makeHost();
  const again = { peer: 'peer_anna_2', open: true, send() {} };
  rs.clientConns.set('peer_anna_2', { conn: again, seatId: null, name: '' });
  rs.handleMessageOnHost({ type: 'HELLO', seatId: 'seat_anna', seatSecret: 'secretA', playerProfile: { name: 'Anna' } }, again);
  assert.equal(rs.clientConns.get('peer_anna_2').seatId, 'seat_anna');
  engine.currentPlayerIndex = 1;
  rs.handleMessageOnHost(dart('egal'), again);
  assert.equal(actions.length, 1);
});

test('Kamera-Anrufe nur von bekannten Gegenstellen', () => {
  const { rs } = makeHost();
  let closed = 0;
  let answered = 0;
  const call = (peer) => ({ peer, close() { closed++; }, answer() { answered++; }, on() {} });
  rs.handleIncomingMediaCall(call('peer_fremd'));
  assert.equal(closed, 1);
  assert.equal(answered, 0);
  rs.clientConns.set('peer_ohne_hello', { conn: { peer: 'peer_ohne_hello', open: true }, seatId: null });
  rs.handleIncomingMediaCall(call('peer_ohne_hello'));
  assert.equal(closed, 2);
  rs.handleIncomingMediaCall(call('peer_anna'));
  assert.equal(answered, 1);

  const client = new RoomSyncManager(null);
  client.role = 'CLIENT';
  client.roomCode = 'ABCDEF';
  assert.equal(client.isTrustedCaller(RoomSyncManager.buildPeerIdForRoom('ABCDEF')), true);
  assert.equal(client.isTrustedCaller('irgendwer'), false);
});

test('Host ruft ein neues Gerät erst nach HELLO mit Kamera an', () => {
  const rs = new RoomSyncManager({ showToast() {} });
  rs.role = 'HOST';
  rs.roomType = 'REMOTE';
  rs.roomCode = 'ABCDEF';
  rs.localStream = {};
  const called = [];
  rs.peer = { call: (peer) => { called.push(peer); return null; } };
  const handlers = {};
  const conn = { peer: 'peer_x', open: true, send() {}, on: (ev, fn) => { handlers[ev] = fn; } };
  rs.handleIncomingClientConnection(conn);
  handlers.open();
  assert.deepEqual(called, []);
  handlers.data({ type: 'HELLO', seatId: 'seat_x', seatSecret: 's', playerProfile: {} });
  assert.deepEqual(called, ['peer_x']);
});

test('Raumcode und Sitz-ID kommen aus crypto.getRandomValues', () => {
  const code = RoomSyncManager.generateRoomCode(6);
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.match(new RoomSyncManager(null).localSeatId, /^seat_[a-z0-9]{10}$/);
});

test('validateRemoteAction lässt nur regelkonforme Spielzüge durch', () => {
  assert.deepEqual(validateRemoteAction('DART', { segmentCode: 't20', coords: { x: 1, y: 2 } }),
    { action: 'DART', payload: { segmentCode: 'T20', coords: { x: 1, y: 2 } } });
  assert.equal(validateRemoteAction('DART', { segmentCode: 'T999' }), null);
  assert.equal(validateRemoteAction('DART', { segmentCode: 42 }), null);
  assert.equal(validateRemoteAction('DART', { segmentCode: 'S5', coords: { x: 'a' } }).payload.coords, null);
  for (const ok of ['0', 'MISS', '25', 'BULL', 'D25', 'S1', 'D20', 'T19', '7']) assert.ok(isValidSegmentCode(ok), ok);
  for (const bad of ['T21', 'D0', 'X20', '', '20<b>', 'BULLSEYE']) assert.ok(!isValidSegmentCode(bad), bad);

  assert.deepEqual(validateRemoteAction('SUM', { score: 140 }), { action: 'SUM', payload: { score: 140, validDarts: 3, isCheckout: false } });
  assert.equal(validateRemoteAction('SUM', { score: 501 }), null);
  assert.equal(validateRemoteAction('SUM', { score: -20 }), null);
  assert.equal(validateRemoteAction('SUM', { score: NaN }), null);
  assert.equal(validateRemoteAction('SUM', { score: 60.5 }), null);
  assert.equal(validateRemoteAction('SUM', { score: 40, validDarts: 9, isCheckout: 'ja' }).payload.validDarts, 3);
  assert.equal(validateRemoteAction('SUM', { score: 40, validDarts: 2, isCheckout: true }).payload.validDarts, 2);
  assert.deepEqual(validateRemoteAction('UNDO', { foo: 1 }), { action: 'UNDO', payload: {} });
  assert.equal(validateRemoteAction('DELETE_ALL', {}), null);
});

test('Import entschärft Farben und Texte aus Backup-Dateien', () => {
  const p = sanitizeImportedPlayer({ id: 'p1', name: 'Eve"><img src=x onerror=alert(1)>', color: '"><script>' });
  assert.ok(!/[<>"]/.test(p.name));
  assert.match(p.color, /^#[0-9a-f]{3,8}$/i);
  assert.equal(sanitizeImportedPlayer({ name: 'ohne id' }), null);
  assert.equal(sanitizeImportedPlayer('kaputt'), null);

  const m = sanitizeImportedMatch({
    id: 'm1',
    mode: '<b>x01</b>',
    players: [{ id: 'p1', name: 'A', color: 'red;background:url(x)' }],
    legs: [{ highFinish: '<img src=x onerror=1>' }],
    summaryStats: { finalScore: '3:1"' }
  });
  assert.equal(m.mode, 'bx01/b');
  assert.match(m.players[0].color, /^#[0-9a-f]{3,8}$/i);
  assert.ok(!/[<>]/.test(m.legs[0].highFinish));
  assert.ok(!m.summaryStats.finalScore.includes('"'));
  assert.equal(sanitizeImportedMatch({ mode: 'x01' }), null);
});

test('CSV-Felder: Anführungszeichen verdoppelt, Formeln entschärft', () => {
  assert.equal(csvField('Owen'), '"Owen"');
  assert.equal(csvField('Der "Pfeil"'), '"Der ""Pfeil"""');
  assert.equal(csvField('=HYPERLINK("http://x")'), '"\'=HYPERLINK(""http://x"")"');
  assert.equal(csvField('+1'), '"\'+1"');
  assert.equal(csvField('@SUM(A1)'), '"\'@SUM(A1)"');
  assert.equal(csvField(null), '""');
});
