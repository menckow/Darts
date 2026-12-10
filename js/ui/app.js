/**
 * Hauptanwendungs-Controller (Dart Scoreboard App)
 * Multi-Game Support: X01, Cricket, Around The Clock, Bob's 27, Shanghai.
 * Verbindet Game Engines, Dartboard, Audio-Caller, Themes und UI-Ereignisse.
 *
 * Die Methoden der Klasse sind thematisch auf Module unter js/ui/app/ verteilt
 * (Mixins). Hier bleiben Konstruktor, Engine-Erzeugung, Spielstart und
 * UI-Verdrahtung.
 */

import { GameEngine } from '../engine/game-state.js';
import { CricketEngine } from '../engine/cricket-engine.js';
import { AroundTheClockEngine, Bobs27Engine, ShanghaiEngine } from '../engine/training-engines.js';
import { Checkout121Engine, Catch40Engine, CountUpEngine } from '../engine/checkout-scoring-engines.js';
import { KillerEngine, HalveItEngine, JdcChallengeEngine } from '../engine/party-benchmark-engines.js';
import { CallerEngine } from '../audio/caller.js';
import { DartboardUI } from './dartboard.js';
import { getJdcShirtRank } from '../engine/darts-math.js';
import { VoiceScorer } from '../audio/voice-scorer.js';
import { db } from '../storage/db.js';
import { ProfileManager } from './profile-manager.js';
import { StatsDashboard } from './stats-dashboard.js';
import { RoomSyncManager } from '../net/room-sync.js';
import { SetupEnhancer } from './setup-enhancer.js';
import { installMixins } from './app/install-mixins.js';
import { PwaThemeMixin } from './app/pwa-theme.js';
import { DartInputMixin } from './app/dart-input.js';
import { VoiceMixin } from './app/voice.js';
import { ScoreboardRenderMixin } from './app/scoreboard-render.js';
import { ModeBannersMixin } from './app/mode-banners.js';
import { DialogsMixin } from './app/dialogs.js';
import { SetupMixin } from './app/setup.js';
import { KeyboardMixin } from './app/keyboard.js';
import { LiveRoomMixin } from './app/live-room.js';
import { LiveWidgetsMixin } from './app/live-widgets.js';

class DartsApp {
  constructor() {
    this.engine = null;
    this.caller = new CallerEngine();
    this.dartboard = null;

    this.currentMatchDarts = [];
    this.currentMatchStartTime = Date.now();
    this.currentMatchId = 'match_' + Date.now();
    this.currentMatchConfig = null;

    this.currentTheme = DartsApp.resolveInitialTheme();
    this.sumInputBuffer = '';
    this.multiplierMode = 1; // 1 = Single, 2 = Double, 3 = Triple

    this.mobileInputTab = 'KEYPAD'; // 'KEYPAD' | 'BOARD' | 'SUM' | 'VOICE'
    this.mobileLastDartsSubTab = 'KEYPAD';
    this.uiInputTab = 'DARTS'; // 'DARTS' | 'SUM' | 'VOICE'
    this.mobileBoardAutoLupeInitialized = false;
    this.lastMobileSnapKey = '';
    this.pendingCheckoutResolve = null;
    this.pendingCheckoutBounds = { min: 1, max: 3 };
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.mobileInput = 'KEYPAD';
    }

    this.voiceScorer = new VoiceScorer({
      onBeforeStart: () => {
        this.caller.stopSpeaking();
        this.caller.playMicStartTone();
      },
      onStateChange: (state, detail) => this.handleVoiceStateChange(state, detail),
      onTranscript: (text, isFinal) => this.handleVoiceTranscript(text, isFinal),
      onResult: (finalText) => this.handleVoiceResult(finalText)
    });

    this.remoteCanUndo = false;
    this.remoteCanRedo = false;
    this.lastCopyAnnouncement = '';

    this.profileManager = new ProfileManager(this);
    this.statsDashboard = new StatsDashboard(this);
    this.roomSync = new RoomSyncManager(this);

    this.initTheme();
    this.initGame();
    this.initUI();
    this.initLiveRoomUI();
    this.bindGlobalKeyboard();
    this.initPWA();
    this.checkUrlRoomInvite();
  }

  /**
   * Nur noch zwei Darstellungen: Dunkel & Hell.
   * Alte Theme-Werte (PDC, Kreidetafel, OLED) werden auf Dunkel migriert;
   * ohne gespeicherte Wahl folgt die App der System-Einstellung.
   */
  static resolveInitialTheme() {
    let stored = null;
    try { stored = localStorage.getItem('darts_theme'); } catch (e) { /* privater Modus */ }
    if (stored === 'theme-dark' || stored === 'theme-light') return stored;
    if (stored) return 'theme-dark';
    const prefersLight = typeof window !== 'undefined' && window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: light)').matches;
    return prefersLight ? 'theme-light' : 'theme-dark';
  }

  /**
   * Factory zur Instanziierung der passenden Game-Engine
   */
  createGameEngine(config) {
    const mode = config.gameMode || 'X01';
    let engine;
    switch (mode) {
      case 'CRICKET':
        engine = new CricketEngine(config);
        break;
      case 'AROUND_THE_CLOCK':
        engine = new AroundTheClockEngine(config);
        break;
      case 'BOBS_27':
        engine = new Bobs27Engine(config);
        break;
      case 'SHANGHAI':
        engine = new ShanghaiEngine(config);
        break;
      case 'CHECKOUT_121':
        engine = new Checkout121Engine(config);
        break;
      case 'CATCH_40':
        engine = new Catch40Engine(config);
        break;
      case 'COUNT_UP':
        engine = new CountUpEngine(config);
        break;
      case 'KILLER':
        engine = new KillerEngine(config);
        break;
      case 'HALVE_IT':
        engine = new HalveItEngine(config);
        break;
      case 'JDC_CHALLENGE':
        engine = new JdcChallengeEngine(config);
        break;
      case 'X01':
      default:
        engine = new GameEngine(config);
        break;
    }
    engine.gameMode = engine.gameMode || mode || 'X01';

    // Online-Sitze (seatId), Avatare und Lieblingsdoppel auf alle Engine-Spieler übertragen
    if (Array.isArray(config.players) && Array.isArray(engine.players)) {
      engine.players.forEach((ep, idx) => {
        const src = config.players[idx];
        if (src) {
          ep.seatId = src.seatId || null;
          if (src.avatar) ep.avatar = src.avatar;
          if (src.favDouble) ep.favDouble = src.favDouble;
        }
      });
    }

    return engine;
  }

  canUseSumInput(engine = this.engine) {
    if (!engine) return false;
    if (engine.gameMode === 'X01') return true;
    if (typeof engine.supportsSumInput === 'function') {
      return !!engine.supportsSumInput();
    }
    return false;
  }

  syncInputModeAvailability() {
    const toggleSumMode = document.getElementById('btn-mode-sum');
    const allowed = this.canUseSumInput();
    if (toggleSumMode) {
      toggleSumMode.disabled = !allowed;
      toggleSumMode.title = allowed
        ? '3-Dart Gesamtsumme eingeben (Leertaste)'
        : 'In diesem Segment-Modus ist nur Dart-für-Dart Eingabe verfügbar';
    }
    if (
      !allowed &&
      this.uiInputTab !== 'VOICE' &&
      ((this.engine && this.engine.inputMode === 'SUM') ||
        (typeof document !== 'undefined' && document.body?.dataset?.mobileInput === 'SUM'))
    ) {
      this.switchInputMode('DARTS');
    } else if (!allowed && this.uiInputTab === 'VOICE' && this.engine) {
      this.engine.inputMode = 'DARTS';
    }
  }

  initGame(config = {}) {
    const savedConfig = JSON.parse(localStorage.getItem('darts_last_match_config') || 'null');
    const finalConfig = Object.assign({
      gameMode: 'X01',
      startScore: 501,
      inRule: 'STRAIGHT',
      outRule: 'DOUBLE',
      legsToWin: 3,
      setsToWin: 1,
      legsPerSet: 3,
      inputMode: 'DARTS',
      players: [
        { id: 'p1', name: 'Spieler 1', isBot: false, color: '#c8f560' },
        { id: 'p2', name: 'DartBot (Avg 65)', isBot: true, botAverage: 65, color: '#5cc8ff' }
      ]
    }, savedConfig, config);

    this.currentMatchId = 'match_' + Date.now();
    this.currentMatchStartTime = Date.now();
    this.currentMatchDarts = [];
    this.currentMatchConfig = structuredClone(finalConfig);

    this.engine = this.createGameEngine(finalConfig);

    // Callbacks verdrahten
    this.engine.onStateChange = () => this.updateUI();

    this.engine.onDartThrow = (player, dart, index) => {
      this.caller.playDartHit(dart);
      if (this.dartboard) {
        this.dartboard.addDartMarker(dart.label, index);
      }
      if (this.roomSync && this.roomSync.role === 'HOST') {
        this.roomSync.broadcastLiveEvent('DART_THROW', { dart, index });
      }
    };

    this.engine.onTurnEnd = (player, turnSum, bust, checkout) => {
      this.caller.announceTurn(turnSum, bust, checkout);
      if (this.dartboard) {
        setTimeout(() => this.dartboard.clearMarkers(), 800);
      }
      if (this.roomSync && this.roomSync.role === 'HOST') {
        this.roomSync.broadcastLiveEvent('TURN_END', { turnSum, bust, checkout });
      }
      if (!checkout) {
        setTimeout(() => this.announceIncomingFinishIfApplicable(false), 450);
      }
    };

    this.engine.onBust = () => {
      this.emitGameToast('BUST! Keine Wertung.', 'toast-bust');
    };

    this.engine.on180 = () => {
      this.trigger180Overlay();
      if (this.roomSync && this.roomSync.role === 'HOST') {
        this.roomSync.broadcastLiveEvent('180', {});
      }
    };

    this.engine.onLegWon = (player, legNum) => {
      this.caller.announceLegWin(player, legNum);
      this.emitGameToast(`${player.name} gewinnt Leg ${legNum}!`, 'toast-win');
    };

    this.engine.onMatchWon = async (player) => {
      if (this.engine.gameMode === 'JDC_CHALLENGE') {
        this.caller.announceJdcMatchWin(player, getJdcShirtRank(player.currentScore));
      } else {
        this.caller.announceMatchWin(player);
      }
      this.showWinnerModal(player);

      // Match und Würfe in IndexedDB persistieren
      try {
        const playerStatsMap = {};
        if (this.engine.players) {
          this.engine.players.forEach(p => {
            playerStatsMap[p.id] = {
              totalDarts: p.stats?.totalDarts || 0,
              totalScore: p.stats?.totalScore ?? p.currentScore ?? 0,
              average: this.engine.getPlayerAverage ? this.engine.getPlayerAverage(p) : 0,
              first9Average: this.engine.getPlayerFirst9Average ? this.engine.getPlayerFirst9Average(p) : 0,
              checkoutPct: this.engine.getPlayerCheckoutRate ? this.engine.getPlayerCheckoutRate(p) : 0,
              doubleAttempts: p.stats?.doubleAttempts || 0,
              doubleHits: p.stats?.doubleHits || 0,
              highestFinish: p.stats?.highestFinish || 0,
              bestLegDarts: p.stats?.bestLegDarts || null,
              highestTurn: p.stats?.highestTurn || 0,
              modeDetails: {
                ...(p.stats || {}),
                targetLevel: p.targetLevel,
                phaseScores: p.phaseScores,
                killerNumber: p.killerNumber,
                lives: p.lives,
                isEliminated: p.isEliminated
              },
              scoringBuckets: {
                c180: p.stats?.count180 || 0,
                c140: p.stats?.count140Plus || 0,
                c100: p.stats?.count100Plus || 0,
                c60: p.stats?.count60Plus || 0,
                cUnder60: Math.max(0, (p.turnHistory?.length || 0) - ((p.stats?.count180 || 0) + (p.stats?.count140Plus || 0) + (p.stats?.count100Plus || 0) + (p.stats?.count60Plus || 0)))
              }
            };
          });
        }

        let finalScoreText = `${player.name} gewinnt`;
        if (this.engine.gameMode === 'JDC_CHALLENGE') {
          const shirt = getJdcShirtRank(player.currentScore);
          finalScoreText = `${player.currentScore} Pkt (${shirt.name})`;
        } else if (this.engine.gameMode === 'CHECKOUT_121') {
          finalScoreText = `Stufe ${player.targetLevel} (Max Check: ${player.stats?.highestChecked || '-'})`;
        } else if (this.engine.gameMode === 'CATCH_40') {
          finalScoreText = `${player.currentScore} Catch-40 Pkt (${player.stats?.checkoutsHit || 0} Checks)`;
        } else if (this.engine.gameMode === 'KILLER') {
          finalScoreText = `${player.lives} Leben übrig (${player.stats?.eliminations || 0} Kills)`;
        } else if (this.engine.gameMode === 'HALVE_IT' || this.engine.gameMode === 'COUNT_UP') {
          finalScoreText = `${player.currentScore} Punkte`;
        }

        const matchRecord = {
          id: this.currentMatchId,
          timestamp: this.currentMatchStartTime,
          mode: (this.engine.gameMode || 'X01').toLowerCase(),
          config: {
            startScore: this.engine.startScore,
            outRule: this.engine.outRule
          },
          players: this.engine.players.map(p => ({
            id: p.id,
            name: p.name,
            isBot: !!p.isBot,
            avatar: p.avatar || '🎯',
            color: p.color,
            currentScore: p.currentScore,
            targetLevel: p.targetLevel,
            phaseScores: p.phaseScores ? { ...p.phaseScores } : undefined,
            killerNumber: p.killerNumber,
            lives: p.lives,
            isEliminated: p.isEliminated,
            stageHistory: p.stageHistory ? [...p.stageHistory] : undefined,
            turnHistory: p.turnHistory ? [...p.turnHistory] : undefined,
            stats: p.stats ? { ...p.stats } : {},
            legsWon: p.legsWon || 0,
            setsWon: p.setsWon || 0
          })),
          legs: this.engine.legsHistory || [],
          winnerId: player.id,
          durationSeconds: Math.round((Date.now() - this.currentMatchStartTime) / 1000),
          summaryStats: {
            finalScore: finalScoreText,
            winnerAvg: this.engine.getPlayerAverage ? this.engine.getPlayerAverage(player) : null,
            playerStats: playerStatsMap
          }
        };

        await db.saveMatch(matchRecord);
        if (this.currentMatchDarts.length > 0) {
          await db.saveDarts(this.currentMatchDarts);
        }
        this.showToast('Match & Statistiken in Datenbank gespeichert 💾', 'toast-info');

        // An verbundene Clients übertragen (damit Online-Mitspieler das Match ebenfalls lokal speichern!)
        if (this.roomSync && this.roomSync.role === 'HOST') {
          this.roomSync.broadcastLiveEvent('MATCH_WON', {
            winnerId: player.id,
            matchRecord,
            matchDarts: this.currentMatchDarts
          });
        }
      } catch (err) {
        console.warn('Fehler beim Speichern des Matches:', err);
      }
    };

    // Modus-spezifische Spezial-Events
    if (this.engine.onSegmentClosed !== undefined) {
      this.engine.onSegmentClosed = (player, seg) => {
        this.caller.announceSegmentClosed(player, seg);
        this.showToast(`${player.name} schließt Segment ${seg}!`, 'toast-win');
      };
    }

    if (this.engine.onShanghaiWin !== undefined) {
      this.engine.onShanghaiWin = (player) => {
        this.caller.announceShanghai(player);
        this.showToast(`SHANGHAI! ${player.name} gewinnt sofort!`, 'toast-win');
      };
    }

    if (this.engine.onPlayerBust !== undefined) {
      this.engine.onPlayerBust = (player) => {
        this.caller.announcePlayerEliminated(player);
        this.showToast(`${player.name} scheidet aus (unter 0 Punkte)!`, 'toast-bust');
      };
    }

    if (this.engine.onStageCleared !== undefined) {
      this.engine.onStageCleared = (player, clearedLevel, dartsUsed, nextTarget) => {
        this.caller.announceStageCleared(player, clearedLevel, dartsUsed);
        this.showToast(`✅ ${player.name} checkt ${clearedLevel} in ${dartsUsed} Darts! Nächstes Ziel: ${nextTarget}`, 'toast-win');
      };
    }

    if (this.engine.onStageFailed !== undefined) {
      this.engine.onStageFailed = (player, failedLevel, nextTarget) => {
        this.showToast(`⬇️ ${player.name} verfehlt ${failedLevel} – Stufe jetzt: ${nextTarget}`, 'toast-bust');
      };
    }

    if (this.engine.onCatch40Scored !== undefined) {
      this.engine.onCatch40Scored = (player, targetVal, cleared, dartsUsed, points) => {
        if (cleared) {
          this.caller.announceCatch40Scored(player, targetVal, points);
          this.showToast(`🎯 ${player.name} checkt ${targetVal} in ${dartsUsed} Darts (+${points} Pkt)!`, 'toast-win');
        } else {
          this.showToast(`❌ ${targetVal} nicht gecheckt (0 Pkt)`, 'toast-bust');
        }
      };
    }

    if (this.engine.onKillerActivated !== undefined) {
      this.engine.onKillerActivated = (player) => {
        this.caller.announceKillerActivated(player);
        this.showToast(`🔪 ${player.name} ist jetzt ein KILLER!`, 'toast-win');
      };
    }

    if (this.engine.onNumberAssigned !== undefined) {
      this.engine.onNumberAssigned = (player, num) => {
        this.showToast(`🎯 ${player.name} übernimmt Zahlenfeld ${num}!`, 'toast-info');
      };
    }

    if (this.engine.onInvalidAssignThrow !== undefined) {
      this.engine.onInvalidAssignThrow = () => {
        this.showToast('Bitte ein noch freies Zahlenfeld von 1 bis 20 treffen!', 'toast-bust');
      };
    }

    if (this.engine.onLifeLost !== undefined) {
      this.engine.onLifeLost = (victim, attacker, dmg) => {
        if (victim.id === attacker.id) {
          this.showToast(`💥 Eigentreffer! ${victim.name} verliert ${dmg} Leben!`, 'toast-bust');
        } else {
          this.showToast(`💥 ${attacker.name} zieht ${victim.name} ${dmg} Leben ab!`, 'toast-info');
        }
      };
    }

    if (this.engine.onPlayerEliminated !== undefined) {
      this.engine.onPlayerEliminated = (victim) => {
        this.caller.announcePlayerEliminated(victim);
        this.showToast(`💀 ${victim.name} wurde eliminiert!`, 'toast-bust');
      };
    }

    if (this.engine.onScoreHalved !== undefined) {
      this.engine.onScoreHalved = (player, newScore, roundLabel) => {
        this.caller.announceScoreHalved(player);
        this.showToast(`➗ HALBIERT (${roundLabel})! ${player.name} fällt auf ${newScore} Pkt.`, 'toast-bust');
      };
    }

    if (this.engine.onJdcShanghaiBonus !== undefined) {
      this.engine.onJdcShanghaiBonus = (player, num) => {
        this.caller.announceJdcShanghaiBonus(player, num);
        this.showToast(`⚡ JDC SHANGHAI auf ${num}! +100 Bonuspunkte für ${player.name}!`, 'toast-win');
      };
    }

    if (!this.dartboard) {
      this.dartboard = new DartboardUI('dartboard-container', (code, coords) => {
        this.handleDartInput(code, coords);
      });
    } else {
      this.dartboard.clearMarkers();
      this.dartboard.clearTargetHighlights();
    }

    // Eingabemodus validieren (Segment-Modi erzwingen DARTS, außer Voice-Tab ist aktiv)
    if (this.uiInputTab === 'VOICE') {
      this.switchInputMode('VOICE');
    } else if (!this.canUseSumInput()) {
      this.switchInputMode('DARTS');
    } else {
      this.switchInputMode(this.engine.inputMode || 'DARTS');
    }

    this.updateUI();

    // Falls Spieler 1 ein Bot ist, Zug automatisch anstoßen
    if (typeof this.engine.triggerBotIfActive === 'function') {
      this.engine.triggerBotIfActive();
    }
  }

  initUI() {
    // Theme Switcher Buttons
    document.querySelectorAll('.theme-btn').forEach(btn => {
      if (btn.dataset.theme === this.currentTheme) btn.classList.add('active');
      btn.addEventListener('click', () => this.setTheme(btn.dataset.theme));
    });

    // Input-Mode Toggle (Desktop: Dart-für-Dart / Summe / Sprache | Mobile: Tasten / Board / Summe / Sprache)
    const toggleDartMode = document.getElementById('btn-mode-darts');
    const toggleKeypadMode = document.getElementById('btn-mode-keypad');
    const toggleBoardMode = document.getElementById('btn-mode-board');
    const toggleSumMode = document.getElementById('btn-mode-sum');
    const toggleVoiceMode = document.getElementById('btn-mode-voice');
    if (toggleDartMode) {
      toggleDartMode.addEventListener('click', () => this.switchInputMode('DARTS'));
    }
    if (toggleKeypadMode) {
      toggleKeypadMode.addEventListener('click', () => this.setMobileInputTab('KEYPAD'));
    }
    if (toggleBoardMode) {
      toggleBoardMode.addEventListener('click', () => this.setMobileInputTab('BOARD'));
    }
    if (toggleSumMode) {
      toggleSumMode.addEventListener('click', () => this.switchInputMode('SUM'));
    }
    if (toggleVoiceMode) {
      toggleVoiceMode.addEventListener('click', () => this.switchInputMode('VOICE'));
    }

    // Multiplier Toggle Buttons
    document.querySelectorAll('.multiplier-toggle-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const mult = parseInt(btn.dataset.multiplier, 10);
        this.setMultiplierMode(mult);
      });
    });

    // Nummern-Buttons für Segmentpad
    document.querySelectorAll('.segment-num-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.value;
        this.handleKeypadNumberClick(val);
      });
    });

    // 3-Dart-Summen Ziffernblock
    document.querySelectorAll('.numpad-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const digit = btn.dataset.digit;
        this.handleSumDigit(digit);
      });
    });

    // Quick-Buttons für Summe
    document.querySelectorAll('.quick-sum-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const sum = parseInt(btn.dataset.sum, 10);
        this.submitSumScore(sum);
      });
    });

    // Undo / Redo Buttons (Header + Daumen-Leiste auf Mobile)
    const btnUndo = document.getElementById('btn-undo');
    const btnRedo = document.getElementById('btn-redo');
    const btnUndoMobile = document.getElementById('btn-undo-mobile');
    const btnRedoMobile = document.getElementById('btn-redo-mobile');
    if (btnUndo) btnUndo.addEventListener('click', () => this.performUndo());
    if (btnRedo) btnRedo.addEventListener('click', () => this.performRedo());
    if (btnUndoMobile) btnUndoMobile.addEventListener('click', () => this.performUndo());
    if (btnRedoMobile) btnRedoMobile.addEventListener('click', () => this.performRedo());

    // Natives Mobile-Hauptmenü (<dialog>), Checkout-Dialog & Voice-Scoring UI
    this.initMobileMenuDialog();
    this.initCheckoutDartsDialog();
    this.initVoiceScoringUI();

    // Header Aktionen
    const btnNewMatch = document.getElementById('btn-new-match');
    const btnStats = document.getElementById('btn-stats');
    const btnSettings = document.getElementById('btn-settings');
    const btnLiveRoom = document.getElementById('btn-live-room');

    if (btnNewMatch) btnNewMatch.addEventListener('click', () => this.openModal('modal-setup'));
    if (btnStats) btnStats.addEventListener('click', () => this.openStatsModal());
    if (btnSettings) btnSettings.addEventListener('click', () => this.openModal('modal-settings'));
    if (btnLiveRoom) btnLiveRoom.addEventListener('click', () => this.openLiveRoomModal());

    // Modal Close Buttons
    document.querySelectorAll('.modal-close-btn').forEach(btn => {
      btn.addEventListener('click', () => this.closeModals());
    });

    // Setup Modal: Game Mode Dropdown Handler für adaptive Optionen
    const setupGameModeSelect = document.getElementById('setup-game-mode');
    if (setupGameModeSelect) {
      setupGameModeSelect.addEventListener('change', (e) => {
        this.updateSetupModalVisibility(e.target.value);
      });
    }

    // Sub-Toggles für 121 (Versuche vs. Zielstufe) & Count-Up (Runden vs. Ziel-Score)
    const c121EndSelect = document.getElementById('setup-c121-end-mode');
    if (c121EndSelect) {
      c121EndSelect.addEventListener('change', (e) => {
        const isTarget = e.target.value === 'TARGET';
        const grpAtt = document.getElementById('group-c121-attempts');
        const grpTgt = document.getElementById('group-c121-target');
        if (grpAtt) grpAtt.style.display = isTarget ? 'none' : 'block';
        if (grpTgt) grpTgt.style.display = isTarget ? 'block' : 'none';
      });
    }

    const countUpGoalSelect = document.getElementById('setup-countup-goal-mode');
    if (countUpGoalSelect) {
      countUpGoalSelect.addEventListener('change', (e) => {
        const isRace = e.target.value === 'RACE_SCORE';
        const grpRounds = document.getElementById('group-countup-rounds');
        const grpTarget = document.getElementById('group-countup-target');
        if (grpRounds) grpRounds.style.display = isRace ? 'none' : 'block';
        if (grpTarget) grpTarget.style.display = isRace ? 'block' : 'none';
      });
    }

    // Match Setup Formular Handler
    const setupForm = document.getElementById('setup-match-form');
    if (setupForm) {
      setupForm.addEventListener('submit', (e) => {
        e.preventDefault();
        this.handleSetupSubmit();
      });
    }

    // Spieler im Setup hinzufügen
    const btnAddPlayer = document.getElementById('btn-add-setup-player');
    if (btnAddPlayer) {
      btnAddPlayer.addEventListener('click', () => this.addSetupPlayerRow());
    }

    const btnQuickProfiles = document.getElementById('btn-quick-open-profiles');
    if (btnQuickProfiles) {
      btnQuickProfiles.addEventListener('click', () => {
        this.closeModals();
        this.profileManager.show();
      });
    }

    // Setup-Dialog: Modus-Karten & Options-Chips (synchron zu den nativen <select>-Feldern)
    this.setupEnhancer = new SetupEnhancer(document.getElementById('setup-match-form'));
    this.setupEnhancer.init();

    // Bestehende Setup-Zeilen verknüpfen
    document.querySelectorAll('.setup-player-row').forEach(row => {
      this.bindSetupRowSelect(row);
    });

    // Audio- & Spracherkennungs-Settings Schalter
    const soundToggle = document.getElementById('setting-sound-fx');
    const speechToggle = document.getElementById('setting-speech');
    const checkoutSpeechToggle = document.getElementById('setting-announce-checkout');
    const voiceLangSelect = document.getElementById('setting-voice-lang');
    if (soundToggle) {
      soundToggle.checked = this.caller.soundEnabled;
      soundToggle.addEventListener('change', (e) => {
        this.caller.soundEnabled = e.target.checked;
      });
    }
    if (speechToggle) {
      speechToggle.checked = this.caller.speechEnabled;
      speechToggle.addEventListener('change', (e) => {
        this.caller.speechEnabled = e.target.checked;
      });
    }
    if (checkoutSpeechToggle) {
      checkoutSpeechToggle.checked = this.caller.autoAnnounceCheckout;
      checkoutSpeechToggle.addEventListener('change', (e) => {
        this.caller.autoAnnounceCheckout = e.target.checked;
        try {
          localStorage.setItem('darts_announce_checkout', String(e.target.checked));
        } catch {}
      });
    }
    if (voiceLangSelect && this.voiceScorer) {
      voiceLangSelect.value = this.voiceScorer.lang;
      voiceLangSelect.addEventListener('change', (e) => {
        this.voiceScorer.setLanguage(e.target.value);
        this.updateVoicePadContext();
      });
    }
  }

  updateSetupModalVisibility(selectedMode) {
    const sections = {
      X01: 'mode-options-x01',
      CRICKET: 'mode-options-cricket',
      AROUND_THE_CLOCK: 'mode-options-attc',
      BOBS_27: 'mode-options-bobs27',
      SHANGHAI: 'mode-options-shanghai',
      CHECKOUT_121: 'mode-options-c121',
      CATCH_40: 'mode-options-catch40',
      JDC_CHALLENGE: 'mode-options-jdc',
      HALVE_IT: 'mode-options-halveit',
      KILLER: 'mode-options-killer',
      COUNT_UP: 'mode-options-countup'
    };

    Object.entries(sections).forEach(([modeKey, domId]) => {
      const el = document.getElementById(domId);
      if (el) el.style.display = (selectedMode === modeKey) ? 'block' : 'none';
    });
  }
}

installMixins(DartsApp, [
  PwaThemeMixin,
  DartInputMixin,
  VoiceMixin,
  ScoreboardRenderMixin,
  ModeBannersMixin,
  DialogsMixin,
  SetupMixin,
  KeyboardMixin,
  LiveRoomMixin,
  LiveWidgetsMixin
]);

function initApp() {
  if (!window.dartsApp) {
    try {
      window.dartsApp = new DartsApp();
      console.log('🎯 Darts App successfully initialized.');
    } catch (err) {
      console.error('🎯 Darts App Initialization Error:', err);
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
