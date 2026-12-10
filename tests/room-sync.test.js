import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoomSyncManager } from '../js/net/room-sync.js';

function makeOnlineHost(players) {
  const engine = {
    isMatchOver: false,
    currentPlayerIndex: 0,
    players,
    historyStack: [],
    redoStack: [],
    getCurrentPlayer() { return this.players[this.currentPlayerIndex]; },
    createSnapshot() { return JSON.stringify({ players: this.players }); }
  };
  const app = { engine, currentMatchConfig: { players: players.map(p => ({ ...p })) }, showToast() {}, applyAuthoritativeSyncFromHost() {} };
  const rs = new RoomSyncManager(app);
  rs.role = 'HOST';
  rs.roomType = 'ONLINE';
  rs.roomCode = 'ABCDEF';
  rs.localSeatId = 'seat_host';
  rs.isMatchStarted = true;
  return { rs, engine, app };
}

test('Online-Duell: jedes Gerät darf nur bei eigenem Spieler werfen', () => {
  const { rs, engine } = makeOnlineHost([
    { name: 'Owen', seatId: 'seat_host' },
    { name: 'Freund', seatId: 'seat_guest' }
  ]);
  assert.equal(rs.canLocalAct(engine), true);
  assert.equal(rs.canPeerAct('seat_guest', engine), false);
  engine.currentPlayerIndex = 1;
  assert.equal(rs.canLocalAct(engine), false);
  assert.equal(rs.canPeerAct('seat_guest', engine), true);
});

test('Zurückkehrender Mitspieler mit neuer Sitz-ID bekommt seinen Platz zurück', () => {
  const { rs, engine, app } = makeOnlineHost([
    { name: 'Owen', seatId: 'seat_host' },
    { name: 'Freund', seatId: 'seat_old' }
  ]);
  rs.lobbyPlayers = [{ seatId: 'seat_host', name: 'Owen' }, { seatId: 'seat_old', name: 'Freund' }];
  engine.historyStack = [JSON.stringify({ players: engine.players })];
  engine.currentPlayerIndex = 1;

  rs.handleMessageOnHost({ type: 'HELLO', seatId: 'seat_new', playerProfile: { name: 'Freund' } }, null);

  assert.equal(engine.players[1].seatId, 'seat_new');
  assert.equal(rs.lobbyPlayers.length, 2);
  assert.equal(rs.lobbyPlayers[1].seatId, 'seat_new');
  assert.equal(app.currentMatchConfig.players[1].seatId, 'seat_new');
  assert.ok(engine.historyStack[0].includes('seat_new') && !engine.historyStack[0].includes('seat_old'));
  assert.equal(rs.canPeerAct('seat_new', engine), true);
});

test('Kein Platz-Wechsel, solange der alte Sitz noch verbunden ist', () => {
  const { rs, engine } = makeOnlineHost([
    { name: 'Owen', seatId: 'seat_host' },
    { name: 'Freund', seatId: 'seat_old' }
  ]);
  rs.clientConns.set('peer1', { conn: {}, seatId: 'seat_old' });
  assert.equal(rs.rebindReturningSeat('seat_intruder', 'Freund', null, engine), false);
  assert.equal(engine.players[1].seatId, 'seat_old');
  // Sitz des Hosts wird nie vergeben
  rs.clientConns.clear();
  assert.equal(rs.rebindReturningSeat('seat_x', 'Owen', null, engine), true);
  assert.equal(engine.players[0].seatId, 'seat_host');
  assert.equal(engine.players[1].seatId, 'seat_x');
});

test('Bei mehreren freien Plätzen ohne passenden Namen wird nichts zugeordnet', () => {
  const { rs, engine } = makeOnlineHost([
    { name: 'Owen', seatId: 'seat_host' },
    { name: 'Anna', seatId: 'seat_a' },
    { name: 'Ben', seatId: 'seat_b' }
  ]);
  assert.equal(rs.rebindReturningSeat('seat_new', 'Gast', null, engine), false);
  assert.equal(rs.rebindReturningSeat('seat_new', 'ben', null, engine), true);
  assert.equal(engine.players[2].seatId, 'seat_new');
});

test('Doppelt eintreffende Nachrichten (WebRTC + BroadcastChannel) zählen nur einmal', () => {
  const { rs, engine } = makeOnlineHost([
    { name: 'Owen', seatId: 'seat_host' },
    { name: 'Freund', seatId: 'seat_guest' }
  ]);
  engine.currentPlayerIndex = 1;
  const actions = [];
  rs.app.executeAuthoritativeRemoteAction = (a, p) => actions.push([a, p]);

  const guest = new RoomSyncManager(null);
  guest.localSeatId = 'seat_guest';
  const msg = guest.stampMessage({ type: 'PLAYER_ACTION', action: 'DART', payload: { segmentCode: 'T20' }, senderSeatId: 'seat_guest' });
  rs.handleMessageOnHost(msg, null);
  rs.handleMessageOnHost({ ...msg }, null);
  assert.equal(actions.length, 1);

  const next = guest.stampMessage({ type: 'PLAYER_ACTION', action: 'DART', payload: { segmentCode: 'T19' }, senderSeatId: 'seat_guest' });
  assert.notEqual(next._msgId, msg._msgId);
  rs.handleMessageOnHost(next, null);
  assert.equal(actions.length, 2);
});
