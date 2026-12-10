/**
 * Hauptanwendungs-Controller (Dart Scoreboard App)
 * Multi-Game Support: X01, Cricket, Around The Clock, Bob's 27, Shanghai.
 * Verbindet Game Engines, Dartboard, Audio-Caller, Themes und UI-Ereignisse.
 */

import { GameEngine } from '../engine/game-state.js';
import { CricketEngine, CRICKET_NUMBERS } from '../engine/cricket-engine.js';
import { AroundTheClockEngine, Bobs27Engine, ShanghaiEngine } from '../engine/training-engines.js';
import { Checkout121Engine, Catch40Engine, CountUpEngine } from '../engine/checkout-scoring-engines.js';
import { KillerEngine, HalveItEngine, JdcChallengeEngine } from '../engine/party-benchmark-engines.js';
import { CallerEngine } from '../audio/caller.js';
import { DartboardUI } from './dartboard.js';
import {
  BOGEY_NUMBERS,
  CHECKOUT_GUIDE,
  getCheckoutRecommendation,
  getTrainingCheckoutAdvice,
  getJdcShirtRank,
  parseSegment
} from '../engine/darts-math.js';
import { VoiceScorer, parseVoiceUtterance } from '../audio/voice-scorer.js';
import { db } from '../storage/db.js';
import { ProfileManager } from './profile-manager.js';
import { StatsDashboard } from './stats-dashboard.js';
import { scoliaDashboard } from './scolia-dashboard.js';
import { RoomSyncManager } from '../net/room-sync.js';
import { generateQrSvgString } from '../net/qr-svg.js';
import { SetupEnhancer } from './setup-enhancer.js';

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

  initPWA() {
    // 1. Offline-Service-Worker registrieren (nur über HTTPS oder localhost)
    if (
      'serviceWorker' in navigator &&
      (window.location.protocol === 'https:' ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1')
    ) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch((err) => {
          console.warn('Service Worker Registrierung fehlgeschlagen:', err);
        });
      });
    }

    // 2. Progressive Web Install API + beforeinstallprompt Fallback
    const installGroup = document.getElementById('pwa-install-group');
    const installButton = document.getElementById('install-app');
    const installStatus = document.getElementById('install-status');
    if (!installButton) return;

    const supportsWebInstall = typeof Navigator !== 'undefined' && typeof Navigator.prototype.install === 'function';
    let deferredInstallPrompt;

    const revealInstallControl = () => {
      installButton.hidden = false;
      if (installGroup) installGroup.hidden = false;
    };

    if (supportsWebInstall) {
      revealInstallControl();
    }

    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      deferredInstallPrompt = event;
      if (!supportsWebInstall) {
        revealInstallControl();
      }
    });

    installButton.addEventListener('click', async () => {
      if (installButton.getAttribute('aria-disabled') === 'true') {
        return;
      }
      installButton.setAttribute('aria-disabled', 'true');

      try {
        if (supportsWebInstall) {
          await navigator.install();
          if (installStatus) installStatus.textContent = 'Die App wurde installiert oder geöffnet.';
          installButton.hidden = true;
        } else if (deferredInstallPrompt) {
          const promptEvent = deferredInstallPrompt;
          deferredInstallPrompt = undefined;
          await promptEvent.prompt();
          const { outcome } = await promptEvent.userChoice;
          if (installStatus) {
            installStatus.textContent = outcome === 'accepted'
              ? 'Darts Master wurde erfolgreich installiert.'
              : 'Installation abgebrochen.';
          }
          if (!deferredInstallPrompt) {
            installButton.hidden = true;
          }
        }
      } catch (error) {
        if (error && error.name === 'AbortError') {
          if (installStatus) installStatus.textContent = 'Installation wurde abgebrochen.';
        } else {
          if (installStatus) installStatus.textContent = 'Installation konnte nicht gestartet werden.';
          console.error(error);
        }
      } finally {
        installButton.removeAttribute('aria-disabled');
      }
    });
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

  applyThemeChrome(themeName) {
    document.documentElement.className = themeName;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', themeName === 'theme-light' ? '#f3f5f8' : '#0b0f16');
    document.querySelectorAll('.theme-btn').forEach(btn => {
      const isActive = btn.dataset.theme === themeName;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
    });
  }

  initTheme() {
    this.applyThemeChrome(this.currentTheme);
  }

  setTheme(themeName) {
    if (themeName !== 'theme-dark' && themeName !== 'theme-light') themeName = 'theme-dark';
    this.currentTheme = themeName;
    try { localStorage.setItem('darts_theme', themeName); } catch (e) { /* ignorieren */ }
    this.applyThemeChrome(themeName);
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

  setMultiplierMode(mult) {
    this.multiplierMode = mult;
    if (document.body) document.body.dataset.multiplier = String(mult);
    document.querySelectorAll('.multiplier-toggle-btn').forEach(b => {
      b.classList.toggle('active', parseInt(b.dataset.multiplier, 10) === mult);
    });
  }

  handleKeypadNumberClick(val) {
    if (val === '0' || val === 'MISS') {
      this.handleDartInput('0');
      this.setMultiplierMode(1);
      return;
    }
    if (val === '25') {
      this.handleDartInput(this.multiplierMode === 2 ? 'BULL' : '25');
      this.setMultiplierMode(1);
      return;
    }
    if (val === 'BULL') {
      this.handleDartInput('BULL');
      this.setMultiplierMode(1);
      return;
    }

    const prefix = this.multiplierMode === 3 ? 'T' : (this.multiplierMode === 2 ? 'D' : 'S');
    const segment = `${prefix}${val}`;
    this.handleDartInput(segment);
    this.setMultiplierMode(1);
  }

  performUndo() {
    if (!this.engine) return;
    if (this.roomSync && this.roomSync.isActive() && this.roomSync.role === 'CLIENT') {
      if (this.roomSync.roomType === 'REMOTE' || this.roomSync.canLocalAct(this.engine)) {
        this.roomSync.sendToHost({ type: 'PLAYER_ACTION', action: 'UNDO' });
      }
      return;
    }
    this.engine.undo();
  }

  performRedo() {
    if (!this.engine) return;
    if (this.roomSync && this.roomSync.isActive() && this.roomSync.role === 'CLIENT') {
      if (this.roomSync.roomType === 'REMOTE' || this.roomSync.canLocalAct(this.engine)) {
        this.roomSync.sendToHost({ type: 'PLAYER_ACTION', action: 'REDO' });
      }
      return;
    }
    this.engine.redo();
  }

  emitGameToast(message, extraClass = '') {
    this.showToast(message, extraClass);
    if (this.roomSync && this.roomSync.role === 'HOST') {
      this.roomSync.broadcastLiveEvent('TOAST', { message, extraClass });
    }
  }

  handleDartInput(segmentCode, coords = null, fromAuthoritativeRemote = false) {
    if (!this.engine || this.engine.isMatchOver) return;

    if (!fromAuthoritativeRemote && this.roomSync && this.roomSync.isActive()) {
      if (!this.roomSync.canLocalAct(this.engine)) {
        return;
      }
      if (this.roomSync.role === 'CLIENT') {
        this.roomSync.sendToHost({
          type: 'PLAYER_ACTION',
          action: 'DART',
          payload: { segmentCode, coords }
        });
        return;
      }
    }

    this.caller.ensureAudioResumed();

    // Wurf-Event für Langzeit-Statistiken und Heatmap speichern
    const player = this.engine.getCurrentPlayer();
    const parsed = parseSegment(segmentCode);

    if (player && parsed) {
      const isDoubleAttempt = parsed.multiplier === 2 || parsed.value === 25 || parsed.label === 'BULL';
      this.currentMatchDarts.push({
        id: 'dart_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
        matchId: this.currentMatchId,
        playerId: player.id,
        turnIndex: player.stats?.turnsPlayed || 0,
        dartIndex: (player.currentTurnDarts?.length || 0) + 1,
        segment: parsed.value !== undefined ? parsed.value : 0,
        multiplier: parsed.multiplier,
        score: parsed.score,
        isDoubleAttempt,
        isCheckout: false,
        isBust: false,
        coordX: coords ? coords.x : null,
        coordY: coords ? coords.y : null,
        inputMethod: coords ? 'board' : 'keypad',
        mode: (this.engine.gameMode || 'X01').toLowerCase()
      });
    }

    this.engine.recordDart(segmentCode);
  }

  bindDialogLightDismissFallback(dialog) {
    if (!dialog || typeof HTMLDialogElement === 'undefined') return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    // Koordinaten-Prüfung statt event.target (da <dialog> auch bei Klicks auf eigenes Padding Ziel ist)
    const outside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e)) {
        dialog.close('');
      }
      pressedOutside = false;
    });
  }

  initMobileMenuDialog() {
    const triggerBtn = document.getElementById('btn-mobile-menu');
    const dialog = document.getElementById('mobile-menu-dialog');
    if (!dialog) return;

    if (triggerBtn) {
      triggerBtn.addEventListener('click', () => {
        if (typeof dialog.showModal === 'function' && !dialog.open) {
          dialog.showModal();
        }
      });
    }

    this.bindDialogLightDismissFallback(dialog);

    dialog.querySelectorAll('.mobile-nav-item[data-menu-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.menuAction;
        if (dialog.open) dialog.close(action);

        switch (action) {
          case 'new-match':
            this.openModal('modal-setup');
            break;
          case 'live-room':
            this.openLiveRoomModal();
            break;
          case 'match-stats':
            this.openStatsModal();
            break;
          case 'h2h-stats':
            this.closeModals();
            this.statsDashboard.show();
            break;
          case 'profiles':
            this.closeModals();
            this.profileManager.show();
            break;
          case 'settings':
            this.openModal('modal-settings');
            break;
          default:
            break;
        }
      });
    });
  }

  initCheckoutDartsDialog() {
    const dialog = document.getElementById('checkout-darts-dialog');
    const voiceBtn = document.getElementById('btn-checkout-voice');
    if (!dialog) return;

    this.bindDialogLightDismissFallback(dialog);

    dialog.addEventListener('close', () => {
      // returnValue auslesen und direkt zurücksetzen, damit Esc/Backdrop niemals alte Werte leaken
      const rawVal = dialog.returnValue;
      dialog.returnValue = '';

      if (this.voiceScorer?.isListening) {
        this.voiceScorer.stopCapture(false);
      }

      const parsed = parseInt(rawVal, 10);
      const chosen = [1, 2, 3].includes(parsed) ? parsed : null;
      if (this.pendingCheckoutResolve) {
        const resolve = this.pendingCheckoutResolve;
        this.pendingCheckoutResolve = null;
        resolve(chosen);
      }
    });

    if (voiceBtn) {
      this.bindPushToTalkButton(voiceBtn);
    }
  }

  getCheckoutDartBounds(score, player) {
    let min = 1;
    let max = 3;

    if (this.engine?.gameMode === 'X01') {
      if (this.engine.outRule === 'DOUBLE') {
        if (score > 170 || score < 2 || BOGEY_NUMBERS.has(score)) {
          return null;
        }
        min = CHECKOUT_GUIDE[score]?.length || 3;
      } else if (score > 180 || score < 1) {
        return null;
      }
    } else if (this.engine?.gameMode === 'CHECKOUT_121') {
      if (score > 170 || score < 2 || BOGEY_NUMBERS.has(score)) return null;
      min = CHECKOUT_GUIDE[score]?.length || 3;
      const budgetLeft = Math.max(1, (this.engine.dartLimit || 9) - (player?.attemptDartsUsed || 0));
      max = Math.min(3, budgetLeft);
      if (min > max) return null;
    } else if (this.engine?.gameMode === 'CATCH_40') {
      if (score > 170 || score < 2 || BOGEY_NUMBERS.has(score)) return null;
      min = CHECKOUT_GUIDE[score]?.length || 3;
      const budgetLeft = Math.max(1, 6 - (player?.attemptDartsUsed || 0));
      max = Math.min(3, budgetLeft);
      if (min > max) return null;
    }

    return { min, max };
  }

  requestCheckoutDartsChoice(score, minDarts = 1, maxDarts = 3) {
    // Wenn mathematisch nur exakt eine Dart-Anzahl möglich ist (z. B. 170, 121 oder 99 -> zwingend 3 Darts), sofort buchen!
    if (minDarts === maxDarts) {
      return Promise.resolve(minDarts);
    }

    const dialog = document.getElementById('checkout-darts-dialog');
    if (!dialog || typeof dialog.showModal !== 'function') {
      return Promise.resolve(maxDarts);
    }

    this.pendingCheckoutBounds = { min: minDarts, max: maxDarts };

    const subtitle = document.getElementById('checkout-dialog-subtitle');
    const feedback = document.getElementById('checkout-voice-status');
    const btn1 = document.getElementById('btn-checkout-d1');
    const btn2 = document.getElementById('btn-checkout-d2');
    const btn3 = document.getElementById('btn-checkout-d3');

    if (subtitle) {
      subtitle.textContent = `Checkout ${score}! Wie viele Darts hast du in dieser Aufnahme zum Checken benötigt?`;
    }
    if (feedback) {
      feedback.textContent = '';
    }
    if (btn1) btn1.disabled = 1 < minDarts || 1 > maxDarts;
    if (btn2) btn2.disabled = 2 < minDarts || 2 > maxDarts;
    if (btn3) btn3.disabled = 3 < minDarts || 3 > maxDarts;

    dialog.returnValue = '';
    if (!dialog.open) {
      dialog.showModal();
    }

    return new Promise((resolve) => {
      this.pendingCheckoutResolve = resolve;
    });
  }

  /* ==========================================================================
     VOICE-SCORING AM OCHE (Tap-to-Speak & Push-to-Talk)
     ========================================================================== */
  isVoiceSumMode() {
    if (!this.engine) return true;
    if (this.engine.gameMode === 'X01') return true;
    if (this.engine.gameMode === 'COUNT_UP' && this.engine.segmentFilter === 'ALL') return true;
    return false;
  }

  initVoiceScoringUI() {
    const pttBtn = document.getElementById('btn-voice-ptt');
    const quickBtn = document.getElementById('btn-voice-quick');

    if (pttBtn) this.bindPushToTalkButton(pttBtn);
    if (quickBtn) this.bindPushToTalkButton(quickBtn);

    if (!VoiceScorer.isSupported()) {
      const subhint = document.getElementById('voice-ptt-subhint');
      if (subhint) {
        subhint.textContent = 'Hinweis: Dieser Browser unterstützt keine Web-Speech-Spracherkennung (empfohlen: Chrome, Safari oder Edge).';
      }
    }

    this.updateVoicePadContext();
  }

  bindPushToTalkButton(btn) {
    let holdTimer = null;
    let holdActive = false;
    let suppressNextClick = false;

    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      if (this.voiceScorer.isListening) return;

      clearTimeout(holdTimer);
      holdActive = false;
      // Erst nach 260 ms Halten als Walkie-Talkie (Hold-to-Talk) starten;
      // normales Antippen läuft über das native 'click'-Event für garantierte Browser-User-Activation (Safari/Chrome Mic-Prompt)!
      holdTimer = setTimeout(() => {
        holdTimer = null;
        if (!this.voiceScorer.isListening) {
          holdActive = this.triggerVoiceCapture();
          if (holdActive) suppressNextClick = true;
        }
      }, 260);
    });

    const onRelease = () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      if (holdActive && this.voiceScorer.isListening) {
        holdActive = false;
        this.voiceScorer.stopCapture(true);
      }
    };

    btn.addEventListener('pointerup', onRelease);
    btn.addEventListener('pointercancel', onRelease);

    // Primärer Tap-to-Speak & Tastatur-Pfad (volle User-Activation für Mikrofon-Freigabe-Dialog!)
    btn.addEventListener('click', () => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      if (this.voiceScorer.isListening) {
        this.voiceScorer.stopCapture(true);
      } else {
        this.triggerVoiceCapture();
      }
    });
  }

  triggerVoiceCapture() {
    const checkoutDialog = document.getElementById('checkout-darts-dialog');
    const isCheckoutPromptOpen = !!(checkoutDialog && checkoutDialog.open);

    if (!isCheckoutPromptOpen) {
      if (!this.engine || this.engine.isMatchOver) return false;
      if (this.roomSync && this.roomSync.isActive() && !this.roomSync.canLocalAct(this.engine)) {
        this.showToast('Warte, bis du am Oche an der Reihe bist.', 'toast-info');
        return false;
      }
    }

    return this.voiceScorer.startSingleCapture();
  }

  announcePoliteVoiceStatus(msg) {
    const checkoutDialog = document.getElementById('checkout-darts-dialog');
    if (checkoutDialog && checkoutDialog.open) {
      const dlgStatus = document.getElementById('checkout-voice-status');
      if (dlgStatus) dlgStatus.textContent = msg;
      return;
    }
    const liveEl = document.getElementById('voice-live-status');
    if (liveEl) liveEl.textContent = msg;
  }

  handleVoiceStateChange(state, detail = '') {
    const isListening = state === 'LISTENING';
    const pttBtn = document.getElementById('btn-voice-ptt');
    const pttLbl = document.getElementById('voice-ptt-label');
    const quickBtn = document.getElementById('btn-voice-quick');
    const quickPill = document.getElementById('voice-quick-pill');
    const checkoutVoiceBtn = document.getElementById('btn-checkout-voice');
    const box = document.getElementById('voice-transcript-box');
    const txt = document.getElementById('voice-transcript-text');

    [pttBtn, quickBtn, checkoutVoiceBtn].forEach((b) => {
      if (!b) return;
      b.setAttribute('aria-pressed', isListening ? 'true' : 'false');
      b.classList.toggle('is-listening', isListening);
    });

    if (pttBtn) pttBtn.classList.toggle('is-error', state === 'ERROR');

    if (pttLbl) {
      if (state === 'LISTENING') pttLbl.textContent = 'Höre zu … (Tippen = Stopp)';
      else if (state === 'PROCESSING') pttLbl.textContent = 'Werte aus …';
      else pttLbl.textContent = 'Antippen & Ansagen';
    }

    if (state === 'LISTENING') {
      if (box) box.classList.remove('is-success', 'is-error');
      if (txt) txt.textContent = detail || 'Sprich jetzt deine Aufnahme …';
      if (quickPill) {
        quickPill.textContent = 'Höre zu …';
        quickPill.hidden = false;
      }
    } else if (state === 'ERROR') {
      this.caller.playMicErrorTone();
      if (box) {
        box.classList.remove('is-success');
        box.classList.add('is-error');
      }
      if (txt && detail) txt.textContent = detail;
      if (quickPill) {
        quickPill.textContent = 'Nicht erkannt';
        setTimeout(() => {
          if (!this.voiceScorer.isListening) quickPill.hidden = true;
        }, 2000);
      }
      if (detail) {
        this.showToast(`🎙️ ${detail}`, 'toast-bust');
        this.announcePoliteVoiceStatus(detail);
      }
    } else if (state === 'IDLE') {
      if (quickPill && !this.voiceScorer.isListening) {
        setTimeout(() => {
          if (!this.voiceScorer.isListening) quickPill.hidden = true;
        }, 1600);
      }
    }
  }

  handleVoiceTranscript(text, isFinal) {
    const txtEl = document.getElementById('voice-transcript-text');
    const quickPill = document.getElementById('voice-quick-pill');
    const checkoutDialog = document.getElementById('checkout-darts-dialog');

    if (checkoutDialog && checkoutDialog.open) {
      const dlgStatus = document.getElementById('checkout-voice-status');
      if (dlgStatus) dlgStatus.textContent = `„${text}“`;
      return;
    }

    if (txtEl && !isFinal) {
      txtEl.textContent = `„${text}“ …`;
    }
    if (quickPill) {
      quickPill.textContent = `„${text}“`;
      quickPill.hidden = false;
    }
  }

  async handleVoiceResult(finalText) {
    const box = document.getElementById('voice-transcript-box');
    const txtEl = document.getElementById('voice-transcript-text');
    const quickPill = document.getElementById('voice-quick-pill');
    const checkoutDialog = document.getElementById('checkout-darts-dialog');

    // 1. Falls Checkout-Darts-Dialog offen ist: "1", "2", "3" oder "Abbrechen" auswerten
    if (checkoutDialog && checkoutDialog.open) {
      const parsed = parseVoiceUtterance(finalText, { expectMode: 'CHECKOUT_DARTS' });
      const dlgStatus = document.getElementById('checkout-voice-status');
      if (parsed.type === 'COMMAND' && parsed.command === 'CANCEL') {
        checkoutDialog.close('cancel');
        return;
      }
      if (parsed.type === 'CHECKOUT_DARTS') {
        const { min, max } = this.pendingCheckoutBounds;
        if (parsed.darts < min || parsed.darts > max) {
          this.caller.playMicErrorTone();
          const msg = `Für dieses Finish sind ${min === max ? `genau ${min}` : `${min} bis ${max}`} Darts erforderlich.`;
          if (dlgStatus) dlgStatus.textContent = msg;
          return;
        }
        this.caller.playMicSuccessTone();
        checkoutDialog.returnValue = String(parsed.darts);
        checkoutDialog.close(String(parsed.darts));
        return;
      }
      this.caller.playMicErrorTone();
      if (dlgStatus) dlgStatus.textContent = parsed.error || 'Bitte „1“, „2“ oder „3“ sagen.';
      return;
    }

    if (!this.engine || this.engine.isMatchOver) return;
    if (this.roomSync && this.roomSync.isActive() && !this.roomSync.canLocalAct(this.engine)) {
      return;
    }

    const expectMode = this.isVoiceSumMode() ? 'SUM' : 'SEGMENTS';
    const maxDartsLeft = Math.max(1, 3 - (this.engine.currentTurnDarts?.length || 0));
    const parsed = parseVoiceUtterance(finalText, { expectMode, maxDartsLeft });

    if (parsed.type === 'ERROR') {
      this.caller.playMicErrorTone();
      if (box) {
        box.classList.remove('is-success');
        box.classList.add('is-error');
      }
      if (txtEl) txtEl.textContent = parsed.error;
      this.showToast(`🎙️ ${parsed.error}`, 'toast-bust');
      this.announcePoliteVoiceStatus(parsed.error);
      return;
    }

    if (parsed.type === 'COMMAND') {
      if (parsed.command === 'UNDO') {
        this.caller.playMicSuccessTone();
        this.performUndo();
        const msg = `„${finalText}“ → ↩ Rückgängig`;
        if (txtEl) txtEl.textContent = msg;
        if (box) {
          box.classList.remove('is-error');
          box.classList.add('is-success');
        }
        this.showToast('🎙️ Letzter Wurf zurückgenommen', 'toast-info');
        this.announcePoliteVoiceStatus('Letzter Wurf zurückgenommen');
      } else if (parsed.command === 'REDO') {
        this.caller.playMicSuccessTone();
        this.performRedo();
        const msg = `„${finalText}“ → ↪ Wiederhergestellt`;
        if (txtEl) txtEl.textContent = msg;
        if (box) {
          box.classList.remove('is-error');
          box.classList.add('is-success');
        }
        this.showToast('🎙️ Wurf wiederhergestellt', 'toast-info');
        this.announcePoliteVoiceStatus('Wurf wiederhergestellt');
      } else if (parsed.command === 'REMAINING') {
        this.announceIncomingFinishIfApplicable(true);
        const msg = `„${finalText}“ → 🎯 Rest-Ansage`;
        if (txtEl) txtEl.textContent = msg;
        if (box) {
          box.classList.remove('is-error');
          box.classList.add('is-success');
        }
      }
      return;
    }

    if (parsed.type === 'SUM') {
      if (this.engine.currentTurnDarts && this.engine.currentTurnDarts.length > 0) {
        this.caller.playMicErrorTone();
        const warnMsg = 'In dieser Aufnahme wurden bereits Einzel-Darts eingegeben (erst ↩ Rückgängig nutzen).';
        if (txtEl) txtEl.textContent = warnMsg;
        this.showToast(`🎙️ ${warnMsg}`, 'toast-bust');
        return;
      }

      this.caller.playMicSuccessTone();
      const summary = `„${finalText}“ → ${parsed.score} Pkt ✓`;
      if (txtEl) txtEl.textContent = summary;
      if (quickPill) quickPill.textContent = `${parsed.score} Pkt ✓`;
      if (box) {
        box.classList.remove('is-error');
        box.classList.add('is-success');
      }
      this.announcePoliteVoiceStatus(`${parsed.score} Punkte gebucht`);
      await this.submitSumScore(parsed.score, false, 3, false, parsed.checkoutDarts);
      return;
    }

    if (parsed.type === 'SEGMENTS' && Array.isArray(parsed.segments)) {
      this.caller.playMicSuccessTone();
      const summary = `„${finalText}“ → ${parsed.segments.join(' · ')} ✓`;
      if (txtEl) txtEl.textContent = summary;
      if (quickPill) quickPill.textContent = `${parsed.segments.join('·')} ✓`;
      if (box) {
        box.classList.remove('is-error');
        box.classList.add('is-success');
      }
      this.announcePoliteVoiceStatus(`Gebucht: ${parsed.segments.join(', ')}`);

      const initialPlayerIdx = this.engine.currentPlayerIndex;
      const activePlayer = this.engine.getCurrentPlayer();
      const initialTurnCount = activePlayer?.turnHistory ? activePlayer.turnHistory.length : 0;

      for (const segCode of parsed.segments) {
        if (!this.engine || this.engine.isMatchOver) break;
        const currP = this.engine.getCurrentPlayer();
        const currTurnCount = currP?.turnHistory ? currP.turnHistory.length : 0;
        // Stoppe sofort, falls ein Dart bereits die Aufnahme / Stufe / das Leg beendet hat!
        if (this.engine.currentPlayerIndex !== initialPlayerIdx || currTurnCount !== initialTurnCount) {
          break;
        }
        this.handleDartInput(segCode, null);
      }
    }
  }

  announceIncomingFinishIfApplicable(forceSpeak = false) {
    if (!this.engine || this.engine.isMatchOver) return;
    const player = this.engine.getCurrentPlayer();
    if (!player) return;
    if (!forceSpeak && player.isBot) return;

    const mode = this.engine.gameMode;
    if (mode === 'X01') {
      const rem = player.currentScore;
      const dartsLeft = Math.max(1, 3 - (this.engine.currentTurnDarts?.length || 0));
      const isBogey = this.engine.outRule === 'DOUBLE' && BOGEY_NUMBERS.has(rem);
      if (rem >= 2 && rem <= 170 && !isBogey) {
        const route = getCheckoutRecommendation(rem, dartsLeft, this.engine.outRule, player.favDouble);
        this.caller.announceCheckoutAdvice(rem, route, forceSpeak, !forceSpeak);
      } else if (forceSpeak) {
        this.caller.announceCheckoutAdvice(rem, [], true, false);
      }
    } else if (mode === 'CHECKOUT_121' && forceSpeak) {
      const rem = player.currentScore;
      const totalLeft = Math.max(1, this.engine.dartLimit - player.attemptDartsUsed);
      const turnLeft = Math.max(1, 3 - this.engine.currentTurnDarts.length);
      const route = getTrainingCheckoutAdvice(rem, totalLeft, turnLeft, player.favDouble);
      this.caller.announceCheckoutAdvice(rem, route, true, false);
    } else if (mode === 'CATCH_40' && forceSpeak) {
      const rem = player.remainingTargetScore;
      const totalLeft = Math.max(1, 6 - player.attemptDartsUsed);
      const turnLeft = Math.max(1, 3 - this.engine.currentTurnDarts.length);
      const route = getTrainingCheckoutAdvice(rem, totalLeft, turnLeft, player.favDouble);
      this.caller.announceCheckoutAdvice(rem, route, true, false);
    } else if (forceSpeak) {
      this.caller.speak(`${player.currentScore}`, 1.05, 1.0, false);
    }
  }

  updateVoicePadContext() {
    const badge = document.getElementById('voice-mode-badge');
    const examplesRow = document.getElementById('voice-examples-row');
    if (!badge || !examplesRow || !this.engine) return;

    const langTag = this.voiceScorer?.lang === 'en-GB' ? 'EN' : 'DE';
    if (this.isVoiceSumMode()) {
      badge.textContent = `${this.engine.gameMode === 'X01' ? 'X01' : 'Count-Up'} · ${langTag} · 3-Dart-Summe ansagen`;
      const chips = this.voiceScorer?.lang === 'en-GB'
        ? ['"One hundred forty"', '"Twenty six"', '"40 in 2 darts"', '"Checkout"', '"Undo"']
        : ['„Hundertvierzig“', '„Sechsundzwanzig“', '„40 mit 2 Darts“', '„Rest“', '„Zurück“'];
      examplesRow.innerHTML = chips.map((c) => `<span class="voice-example-chip">${c}</span>`).join('');
    } else {
      badge.textContent = `${this.engine.gameMode.replace(/_/g, ' ')} · ${langTag} · 1–3 Segmente ansagen`;
      const chips = this.voiceScorer?.lang === 'en-GB'
        ? ['"Triple 20, Single 20, Miss"', '"Double 16"', '"Bullseye"', '"Undo"']
        : ['„Triple 20, Single 20, Miss“', '„Doppel 16“', '„Bullseye“', '„Zurück“'];
      examplesRow.innerHTML = chips.map((c) => `<span class="voice-example-chip">${c}</span>`).join('');
    }
  }

  setMobileInputTab(tab) {
    if (tab === 'SUM') {
      this.switchInputMode('SUM');
      return;
    }
    if (tab === 'VOICE') {
      this.switchInputMode('VOICE');
      return;
    }

    const subTab = tab === 'BOARD' ? 'BOARD' : 'KEYPAD';
    this.mobileLastDartsSubTab = subTab;
    this.mobileInputTab = subTab;

    // Beim ersten Wechsel auf das kleine Smartphone-Dartboard automatisch die 2x Präzisions-Lupe aktivieren
    if (
      subTab === 'BOARD' &&
      !this.mobileBoardAutoLupeInitialized &&
      typeof window !== 'undefined' &&
      window.innerWidth < 768 &&
      this.dartboard
    ) {
      this.mobileBoardAutoLupeInitialized = true;
      if (this.dartboard.zoomMode === 'OFF') {
        this.dartboard.setZoomMode('LUPE');
      }
    }

    this.switchInputMode('DARTS');
  }

  switchInputMode(mode) {
    if (mode === 'SUM' && !this.canUseSumInput()) {
      this.showToast('In diesem Modus ist nur Dart-für-Dart oder Sprach-Eingabe möglich.', 'toast-info');
      mode = 'DARTS';
    }

    this.uiInputTab = mode;
    if (this.engine) {
      if (mode === 'VOICE') {
        this.engine.inputMode = this.isVoiceSumMode() ? 'SUM' : 'DARTS';
      } else {
        this.engine.inputMode = mode;
      }
    }

    const dartSection = document.getElementById('input-section-darts');
    const sumSection = document.getElementById('input-section-sum');
    const voiceSection = document.getElementById('input-section-voice');
    const toggleDartMode = document.getElementById('btn-mode-darts');
    const toggleKeypadMode = document.getElementById('btn-mode-keypad');
    const toggleBoardMode = document.getElementById('btn-mode-board');
    const toggleSumMode = document.getElementById('btn-mode-sum');
    const toggleVoiceMode = document.getElementById('btn-mode-voice');

    const syncTab = (el, isSelected) => {
      if (!el) return;
      el.classList.toggle('active', isSelected);
      el.setAttribute('aria-selected', isSelected ? 'true' : 'false');
    };

    if (mode === 'DARTS') {
      const subTab = this.mobileLastDartsSubTab === 'BOARD' ? 'BOARD' : 'KEYPAD';
      this.mobileInputTab = subTab;
      if (typeof document !== 'undefined' && document.body) {
        document.body.dataset.mobileInput = subTab;
      }

      if (dartSection) dartSection.style.display = 'grid';
      if (sumSection) sumSection.style.display = 'none';
      if (voiceSection) voiceSection.style.display = 'none';
      syncTab(toggleDartMode, true);
      syncTab(toggleKeypadMode, subTab === 'KEYPAD');
      syncTab(toggleBoardMode, subTab === 'BOARD');
      syncTab(toggleSumMode, false);
      syncTab(toggleVoiceMode, false);
    } else if (mode === 'VOICE') {
      this.mobileInputTab = 'VOICE';
      if (typeof document !== 'undefined' && document.body) {
        document.body.dataset.mobileInput = 'VOICE';
      }

      if (dartSection) dartSection.style.display = 'none';
      if (sumSection) sumSection.style.display = 'none';
      if (voiceSection) voiceSection.style.display = 'flex';
      syncTab(toggleDartMode, false);
      syncTab(toggleKeypadMode, false);
      syncTab(toggleBoardMode, false);
      syncTab(toggleSumMode, false);
      syncTab(toggleVoiceMode, true);
      this.updateVoicePadContext();
    } else {
      this.mobileInputTab = 'SUM';
      if (typeof document !== 'undefined' && document.body) {
        document.body.dataset.mobileInput = 'SUM';
      }

      if (dartSection) dartSection.style.display = 'none';
      if (sumSection) sumSection.style.display = 'flex';
      if (voiceSection) voiceSection.style.display = 'none';
      syncTab(toggleDartMode, false);
      syncTab(toggleKeypadMode, false);
      syncTab(toggleBoardMode, false);
      syncTab(toggleSumMode, true);
      syncTab(toggleVoiceMode, false);
    }
  }

  handleSumDigit(digit) {
    if (digit === 'CLEAR') {
      this.sumInputBuffer = '';
    } else if (digit === 'ENTER') {
      const scoreStr = this.sumInputBuffer.length > 0 ? this.sumInputBuffer : '0';
      const score = parseInt(scoreStr, 10);
      if (!isNaN(score) && score >= 0 && score <= 180) {
        this.submitSumScore(score);
        this.sumInputBuffer = '';
      } else {
        this.showToast('Maximal 180 Punkte pro Aufnahme (0 - 180)!', 'toast-warn');
      }
    } else if (digit === 'BACK') {
      this.sumInputBuffer = this.sumInputBuffer.slice(0, -1);
    } else {
      if (this.sumInputBuffer === '0') {
        this.sumInputBuffer = '';
      }
      if (this.sumInputBuffer.length < 3) {
        this.sumInputBuffer += digit;
      }
    }
    const display = document.getElementById('sum-input-display');
    if (display) display.textContent = this.sumInputBuffer || '0';
  }

  async submitSumScore(
    score,
    fromAuthoritativeRemote = false,
    explicitDarts = 3,
    explicitCheckout = false,
    spokenCheckoutDarts = null
  ) {
    if (!this.engine || this.engine.isMatchOver || !this.canUseSumInput()) return;

    const player = this.engine.getCurrentPlayer();
    if (!player) return;

    const isCheckoutMode = ['X01', 'CHECKOUT_121', 'CATCH_40'].includes(this.engine.gameMode);
    const currentTargetRem = this.engine.getRemainingForSumInput
      ? this.engine.getRemainingForSumInput(player)
      : player.currentScore;
    const remaining = currentTargetRem - score;

    let resolvedCheckoutDarts = 3;
    let isCheckout = false;

    if (!fromAuthoritativeRemote && isCheckoutMode && score > 0 && remaining === 0) {
      const bounds = this.getCheckoutDartBounds(score, player);
      if (!bounds) {
        this.showToast(`Checkout ${score} ist mit den aktuellen Regeln/Darts nicht möglich!`, 'toast-bust');
        return;
      }

      if (
        spokenCheckoutDarts &&
        [1, 2, 3].includes(spokenCheckoutDarts) &&
        spokenCheckoutDarts >= bounds.min &&
        spokenCheckoutDarts <= bounds.max
      ) {
        resolvedCheckoutDarts = spokenCheckoutDarts;
      } else {
        const chosen = await this.requestCheckoutDartsChoice(score, bounds.min, bounds.max);
        if (!chosen) {
          // Abgebrochen über Esc / Schließen -> Wurf nicht buchen
          return;
        }
        resolvedCheckoutDarts = chosen;
      }
      isCheckout = true;
    }

    if (!fromAuthoritativeRemote && this.roomSync && this.roomSync.isActive()) {
      if (!this.roomSync.canLocalAct(this.engine)) return;
      if (this.roomSync.role === 'CLIENT') {
        this.roomSync.sendToHost({
          type: 'PLAYER_ACTION',
          action: 'SUM',
          payload: {
            score,
            validDarts: isCheckout ? resolvedCheckoutDarts : 3,
            isCheckout
          }
        });
        const display = document.getElementById('sum-input-display');
        if (display) display.textContent = '0';
        this.sumInputBuffer = '';
        return;
      }
    }

    this.caller.ensureAudioResumed();

    if (this.engine.recordTurnSum) {
      if (fromAuthoritativeRemote) {
        const simulated = this.engine.recordTurnSum(score, explicitDarts, explicitCheckout ? 1 : 0, explicitCheckout);
        this.syncMatchDartsFromTurn(player, simulated);
      } else if (isCheckout) {
        const simulated = this.engine.recordTurnSum(score, resolvedCheckoutDarts, 1, true);
        this.syncMatchDartsFromTurn(player, simulated);
      } else {
        const simulated = this.engine.recordTurnSum(score, 3, 0, false);
        this.syncMatchDartsFromTurn(player, simulated);
      }
    }
    const display = document.getElementById('sum-input-display');
    if (display) display.textContent = '0';
    this.sumInputBuffer = '';
  }

  syncMatchDartsFromTurn(player, simulatedDarts) {
    if (!player || !Array.isArray(simulatedDarts)) return;
    const currentTurnIdx = player.turnHistory ? player.turnHistory.length : 0;
    simulatedDarts.forEach((d, idx) => {
      this.currentMatchDarts.push({
        id: 'dart_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).substr(2, 5),
        matchId: this.currentMatchId,
        playerId: player.id,
        turnIndex: currentTurnIdx,
        dartIndex: idx + 1,
        segment: d.segment !== undefined ? d.segment : d.score,
        multiplier: d.multiplier !== undefined ? d.multiplier : 1,
        score: d.score,
        isDoubleAttempt: !!d.isDoubleAttempt,
        isCheckout: !!d.isCheckout,
        isBust: !!d.isBust,
        coordX: null,
        coordY: null,
        inputMethod: 'sum',
        mode: (this.engine.gameMode || 'X01').toLowerCase()
      });
    });
  }

  updateUI(skipHostPush = false) {
    if (!this.engine) return;

    this.syncInputModeAvailability();

    // 1. Header Meta Info
    this.updateHeaderMeta();

    // 2. Modus-spezifische Banner
    this.updateModeBanners();

    // 3. Scoreboard Darstellung (Standard Cards vs Cricket Matrix)
    if (this.engine.gameMode === 'CRICKET') {
      document.getElementById('scoreboard-players').style.display = 'none';
      document.getElementById('cricket-matrix-container').style.display = 'block';
      this.renderCricketMatrix();
    } else {
      document.getElementById('scoreboard-players').style.display = 'grid';
      document.getElementById('cricket-matrix-container').style.display = 'none';
      this.renderPlayerCards();
    }

    // 4. Aktuelle 3-Dart Aufnahme Slots
    this.renderCurrentTurnSlots();

    // 5. SVG Target-Glow auf dem Dartboard aktualisieren
    this.updateBoardTargetHighlights();

    // 6. Online Zug-Sperre (Turn-Locking) & Voice-Kontext prüfen
    this.updateTurnLockOverlay();
    this.updateVoicePadContext();

    // 7. Undo/Redo Buttons Zustand (Desktop Header + Mobile Turn-Bar)
    const btnUndo = document.getElementById('btn-undo');
    const btnRedo = document.getElementById('btn-redo');
    const btnUndoMobile = document.getElementById('btn-undo-mobile');
    const btnRedoMobile = document.getElementById('btn-redo-mobile');
    let undoDisabled = true;
    let redoDisabled = true;

    if (this.roomSync && this.roomSync.isActive() && this.roomSync.role === 'CLIENT') {
      const allowAct = this.roomSync.roomType === 'REMOTE' || this.roomSync.canLocalAct(this.engine);
      undoDisabled = !(allowAct && this.remoteCanUndo);
      redoDisabled = !(allowAct && this.remoteCanRedo);
    } else {
      undoDisabled = (this.engine.historyStack.length === 0);
      redoDisabled = (this.engine.redoStack.length === 0);
    }

    if (btnUndo) btnUndo.disabled = undoDisabled;
    if (btnRedo) btnRedo.disabled = redoDisabled;
    if (btnUndoMobile) btnUndoMobile.disabled = undoDisabled;
    if (btnRedoMobile) btnRedoMobile.disabled = redoDisabled;

    // 8. Falls Host eines aktiven Raums: Zustand sofort an alle Peers übertragen
    if (!skipHostPush && this.roomSync && this.roomSync.role === 'HOST') {
      this.roomSync.pushFullStateToClients();
    }
  }

  updateTurnLockOverlay() {
    const banner = document.getElementById('turn-lock-banner');
    const textEl = document.getElementById('turn-lock-text');
    if (!banner || !this.engine || !this.roomSync) return;

    if (!this.roomSync.isActive() || this.roomSync.roomType === 'REMOTE' || this.engine.isMatchOver) {
      banner.hidden = true;
      return;
    }

    const canAct = this.roomSync.canLocalAct(this.engine);
    if (canAct) {
      banner.hidden = true;
    } else {
      const current = this.engine.getCurrentPlayer();
      if (textEl && current) {
        textEl.textContent = `${current.name} ist am Oche – Live-Übertragung aktiv …`;
      }
      banner.hidden = false;
    }
  }

  updateBoardTargetHighlights() {
    if (!this.dartboard || !this.engine || this.engine.isMatchOver) {
      if (this.dartboard) this.dartboard.clearTargetHighlights();
      return;
    }

    // Neue Engines stellen getActiveTargetSegments() direkt bereit
    if (typeof this.engine.getActiveTargetSegments === 'function') {
      this.dartboard.highlightTargets(this.engine.getActiveTargetSegments());
      return;
    }

    const activePlayer = this.engine.getCurrentPlayer();
    if (!activePlayer) {
      this.dartboard.clearTargetHighlights();
      return;
    }

    const mode = this.engine.gameMode;
    let segments = [];

    if (mode === 'X01') {
      const dartsLeft = 3 - this.engine.currentTurnDarts.length;
      const rec = getCheckoutRecommendation(activePlayer.currentScore, dartsLeft, this.engine.outRule, activePlayer.favDouble);
      if (rec && rec.length > 0 && rec[0] !== '...' && activePlayer.currentScore <= 170) {
        segments = [rec[0]];
      }
    } else if (mode === 'AROUND_THE_CLOCK') {
      const t = activePlayer.currentTarget;
      if (t > 20) {
        segments = ['BULL', '25'];
      } else if (this.engine.variant === 'DOUBLE_ONLY') {
        segments = [`D${t}`];
      } else if (this.engine.variant === 'TRIPLE_ONLY') {
        segments = [`T${t}`];
      } else {
        segments = [`T${t}`, `D${t}`, `S${t}`];
      }
    } else if (mode === 'BOBS_27') {
      segments = [this.engine.getCurrentDoubleTarget()];
    } else if (mode === 'SHANGHAI') {
      const t = this.engine.getCurrentTargetNumber();
      segments = t === 'BULL' ? ['BULL', '25'] : [`T${t}`, `D${t}`, `S${t}`];
    }

    this.dartboard.highlightTargets(segments);
  }

  updateHeaderMeta() {
    const matchInfoEl = document.getElementById('match-meta-info');
    if (!matchInfoEl) return;

    const mode = this.engine.gameMode;
    const activePlayer = this.engine.getCurrentPlayer();
    let badge1 = 'X01';
    let badge2 = '';

    if (mode === 'X01') {
      badge1 = `${this.engine.startScore} · ${({ DOUBLE: 'Double', STRAIGHT: 'Straight', MASTER: 'Master' })[this.engine.outRule] || this.engine.outRule} Out`;
      badge2 = this.engine.setsToWin > 1
        ? `Set ${this.engine.currentSet} / Leg ${this.engine.currentLeg}`
        : `Leg ${this.engine.currentLeg} · First to ${this.engine.legsToWin}`;
    } else if (mode === 'CRICKET') {
      badge1 = `Cricket · ${({ STANDARD: 'Standard', CUT_THROAT: 'Cut-Throat', NO_SCORE: 'No-Score' })[this.engine.cricketType] || this.engine.cricketType}`;
      badge2 = `Leg ${this.engine.currentLeg} · First to ${this.engine.legsToWin}`;
    } else if (mode === 'AROUND_THE_CLOCK') {
      badge1 = `Around the Clock`;
      badge2 = `Modus: ${this.engine.variant.replace('_', ' ')}`;
    } else if (mode === 'BOBS_27') {
      badge1 = `Bob's 27`;
      badge2 = `Runde ${this.engine.currentRound} von 21 (${this.engine.getCurrentDoubleTarget()})`;
    } else if (mode === 'SHANGHAI') {
      badge1 = `Shanghai`;
      badge2 = `Runde ${this.engine.roundIndex + 1}/${this.engine.roundsList.length} (Ziel: ${this.engine.getCurrentTargetNumber()})`;
    } else if (mode === 'CHECKOUT_121') {
      badge1 = `121 Ladder · ${this.engine.dartLimit} Darts`;
      badge2 = this.engine.endMode === 'TARGET'
        ? `Zielstufe: ${this.engine.targetGoal}`
        : `Versuch ${Math.min((activePlayer?.attemptsCompleted || 0) + 1, this.engine.maxAttempts)}/${this.engine.maxAttempts}`;
    } else if (mode === 'CATCH_40') {
      badge1 = `Catch 40`;
      badge2 = `Aufgabe ${Math.min((activePlayer?.targetIndex || 0) + 1, this.engine.targetsList.length)}/${this.engine.targetsList.length}`;
    } else if (mode === 'JDC_CHALLENGE') {
      badge1 = `JDC Challenge`;
      badge2 = `Aufnahme ${Math.min(this.engine.roundIndex + 1, 19)}/19 • Phase ${this.engine.getCurrentPhase()}`;
    } else if (mode === 'HALVE_IT') {
      badge1 = `Halve-It`;
      badge2 = `Runde ${Math.min(this.engine.roundIndex + 1, this.engine.roundsList.length)}/${this.engine.roundsList.length} (${this.engine.getCurrentRoundDef().shortLabel})`;
    } else if (mode === 'KILLER') {
      badge1 = `Killer`;
      const aliveCount = this.engine.players.filter(p => !p.isEliminated).length;
      badge2 = this.engine.phase === 'ASSIGN_NUMBERS'
        ? 'Einwurf-Phase (Zahlenfeld)'
        : `${aliveCount} Überlebende • ${this.engine.hitRule === 'ANY_RING' ? 'S/D/T' : 'Double Only'}`;
    } else if (mode === 'COUNT_UP') {
      badge1 = `Count-Up${this.engine.segmentFilter !== 'ALL' ? ` (${this.engine.segmentFilter})` : ''}`;
      badge2 = this.engine.goalMode === 'RACE_SCORE'
        ? `Ziel: ${this.engine.targetScoreGoal} Pkt (Runde ${this.engine.currentRound})`
        : `Runde ${Math.min(this.engine.currentRound, this.engine.maxRounds)}/${this.engine.maxRounds}`;
    }

    matchInfoEl.innerHTML = `
      <span class="badge rule-badge">${badge1}</span>
      <span class="badge format-badge">${badge2}</span>
    `;
  }

  updateModeBanners() {
    const checkoutEl = document.getElementById('checkout-guide-banner');
    const attcEl = document.getElementById('attc-banner');
    const bobsEl = document.getElementById('bobs27-banner');
    const shanghaiEl = document.getElementById('shanghai-banner');
    const customEl = document.getElementById('custom-mode-banner');

    // Alle verstecken
    if (checkoutEl) checkoutEl.style.display = 'none';
    if (attcEl) attcEl.style.display = 'none';
    if (bobsEl) bobsEl.style.display = 'none';
    if (shanghaiEl) shanghaiEl.style.display = 'none';
    if (customEl) {
      customEl.style.display = 'none';
      customEl.className = 'mode-info-banner custom-mode-banner';
    }

    const activePlayer = this.engine.getCurrentPlayer();
    if (!activePlayer) return;

    const mode = this.engine.gameMode;

    if (mode === 'X01') {
      // Der Checkout-Weg wird direkt in der Karte des aktiven Spielers angezeigt (siehe renderPlayerCheckout).
      const rec = null;
      if (rec && rec.length > 0) {
        checkoutEl.innerHTML = `
          <div class="checkout-guide-content">
            <span class="checkout-label">Checkout:</span>
            <div class="checkout-chips">
              ${rec.map(c => `<span class="checkout-chip">${c}</span>`).join('<span class="arrow" aria-hidden="true">›</span>')}
            </div>
          </div>
        `;
        checkoutEl.style.display = 'flex';
      }
    } else if (mode === 'AROUND_THE_CLOCK') {
      const target = activePlayer.currentTarget;
      const targetLabel = target > 20 ? 'BULL' : target;

      let chipsHtml = '';
      for (let i = 1; i <= 21; i++) {
        const isBull = (i === 21);
        const label = isBull ? 'B' : i;
        const isCurrent = (target === i);
        const isDone = (target > i);
        chipsHtml += `<span class="attc-chip ${isDone ? 'completed' : ''} ${isCurrent ? 'current' : ''}">${label}</span>`;
      }

      attcEl.innerHTML = `
        <span class="mode-banner-badge">Ziel für ${this.escapeHtmlText(activePlayer.name)}:</span>
        <span class="mode-banner-highlight">${targetLabel}</span>
        <div class="attc-track-container">${chipsHtml}</div>
      `;
      attcEl.style.display = 'flex';
    } else if (mode === 'BOBS_27') {
      const dTarget = this.engine.getCurrentDoubleTarget();
      const doubleVal = (this.engine.currentRound === 21 ? 25 : this.engine.currentRound) * 2;
      bobsEl.innerHTML = `
        <span class="mode-banner-badge">Runde ${this.engine.currentRound}/21:</span>
        <span class="mode-banner-highlight">Doppel ${dTarget}</span>
        <span style="color: var(--text-main); font-size: 0.95rem;">Treffer: <strong>+${doubleVal} Pkt</strong> | Fehlwurf: <strong>-${doubleVal} Pkt</strong></span>
      `;
      bobsEl.style.display = 'flex';
    } else if (mode === 'SHANGHAI') {
      const target = this.engine.getCurrentTargetNumber();
      const hasSingle = this.engine.currentTurnDarts.some(d => d.value === target && d.multiplier === 1);
      const hasDouble = this.engine.currentTurnDarts.some(d => d.value === target && d.multiplier === 2);
      const hasTriple = this.engine.currentTurnDarts.some(d => d.value === target && d.multiplier === 3);

      shanghaiEl.innerHTML = `
        <span class="mode-banner-badge">Ziel:</span>
        <span class="mode-banner-highlight">${target}</span>
        <div class="shanghai-turn-chips">
          <span class="shanghai-chip ${hasSingle ? 'hit' : ''}">Single</span>
          <span class="shanghai-chip ${hasDouble ? 'hit' : ''}">Double</span>
          <span class="shanghai-chip ${hasTriple ? 'hit' : ''}">Triple</span>
        </div>
      `;
      shanghaiEl.style.display = 'flex';
    } else if (mode === 'CHECKOUT_121' && customEl) {
      const totalLeft = Math.max(0, this.engine.dartLimit - activePlayer.attemptDartsUsed);
      const turnLeft = Math.max(1, 3 - this.engine.currentTurnDarts.length);
      const advice = getTrainingCheckoutAdvice(activePlayer.currentScore, totalLeft, turnLeft, activePlayer.favDouble);
      const chips = (advice && advice.length > 0)
        ? `<div class="checkout-chips">${advice.map(c => `<span class="checkout-chip">${c}</span>`).join('<span class="arrow" aria-hidden="true">›</span>')}</div>`
        : '';

      customEl.innerHTML = `
        <span class="mode-banner-badge">Stufe ${activePlayer.targetLevel}:</span>
        <span class="dart-budget-pill">Dart ${Math.min(activePlayer.attemptDartsUsed + 1, this.engine.dartLimit)} / ${this.engine.dartLimit} (${totalLeft} übrig)</span>
        ${this.engine.failRule === 'SAFE_HAVEN' ? `<span class="badge format-badge">Safe-Haven: ${activePlayer.safeHavenLevel}</span>` : ''}
        ${chips}
      `;
      customEl.style.display = 'flex';
    } else if (mode === 'CATCH_40' && customEl) {
      const targetVal = this.engine.getCurrentTargetValue(activePlayer);
      const totalLeft = Math.max(0, 6 - activePlayer.attemptDartsUsed);
      const turnLeft = Math.max(1, 3 - this.engine.currentTurnDarts.length);
      const advice = getTrainingCheckoutAdvice(activePlayer.remainingTargetScore, totalLeft, turnLeft, activePlayer.favDouble);
      const chips = (advice && advice.length > 0)
        ? `<div class="checkout-chips">${advice.map(c => `<span class="checkout-chip">${c}</span>`).join('<span class="arrow" aria-hidden="true">›</span>')}</div>`
        : '';

      customEl.innerHTML = `
        <span class="mode-banner-badge">Aufgabe ${targetVal}${targetVal === 99 ? ' (3 Darts = 3 Pkt!)' : ''}:</span>
        <span class="dart-budget-pill">Dart ${Math.min(activePlayer.attemptDartsUsed + 1, 6)} / 6</span>
        ${chips}
      `;
      customEl.style.display = 'flex';
    } else if (mode === 'JDC_CHALLENGE' && customEl) {
      customEl.classList.add('jdc-theme');
      const info = this.engine.getCurrentDartTargetInfo();
      const shirt = getJdcShirtRank(activePlayer.currentScore);
      const nextHint = shirt.nextMin ? ` (noch ${shirt.nextMin - activePlayer.currentScore} Pkt bis ${shirt.nextName})` : ' (Höchster Rang!)';

      let phaseSpecificHtml = '';
      if (info.phase === 2) {
        const turnIdx = this.engine.currentTurnDarts.length;
        phaseSpecificHtml = `
          <div class="shanghai-turn-chips">
            ${info.turnTargets.map((t, idx) => {
              const hitAlready = idx < turnIdx && this.engine.currentTurnDarts[idx]?.isHit;
              const isCurr = idx === turnIdx;
              return `<span class="shanghai-chip ${hitAlready ? 'hit' : ''} ${isCurr ? 'active' : ''}" style="${isCurr ? 'border-color: var(--accent-gold); color: var(--accent-gold);' : ''}">Dart ${idx + 1}: ${t}</span>`;
            }).join('')}
          </div>
        `;
      } else {
        const num = info.number;
        const hasS = this.engine.currentTurnDarts.some(d => d.value === num && d.multiplier === 1);
        const hasD = this.engine.currentTurnDarts.some(d => d.value === num && d.multiplier === 2);
        const hasT = this.engine.currentTurnDarts.some(d => d.value === num && d.multiplier === 3);
        phaseSpecificHtml = `
          <div class="shanghai-turn-chips">
            <span class="shanghai-chip ${hasS ? 'hit' : ''}">S${num}</span>
            <span class="shanghai-chip ${hasD ? 'hit' : ''}">D${num}</span>
            <span class="shanghai-chip ${hasT ? 'hit' : ''}">T${num}</span>
            <span class="badge format-badge">+100 bei S+D+T</span>
          </div>
        `;
      }

      customEl.innerHTML = `
        <span class="mode-banner-badge">${info.phaseTitle}:</span>
        <span class="mode-banner-highlight">${info.label}</span>
        ${phaseSpecificHtml}
        <span class="jdc-shirt-pill" style="border-color: ${shirt.color}; color: ${shirt.color};">${shirt.badge}${nextHint}</span>
      `;
      customEl.style.display = 'flex';
    } else if (mode === 'HALVE_IT' && customEl) {
      const roundDef = this.engine.getCurrentRoundDef();
      const trackHtml = this.engine.roundsList.map((r, i) => {
        const hist = activePlayer.turnHistory.find(th => th.roundIndex === i);
        let cls = '';
        if (i === this.engine.roundIndex) cls = 'current';
        else if (hist) cls = hist.wasHalved ? 'halved' : 'done';
        return `<span class="halveit-track-chip ${cls}">${r.shortLabel}</span>`;
      }).join('');

      let extraHint = '';
      if (roundDef.type === 'EXACT_41') {
        const sumNow = this.engine.currentTurnDarts.reduce((acc, d) => acc + (d.score || 0), 0);
        extraHint = `<span class="dart-budget-pill">Summe aktuell: ${sumNow} / 41</span>`;
      }

      customEl.innerHTML = `
        <span class="mode-banner-badge">Runde ${this.engine.roundIndex + 1}/${this.engine.roundsList.length}:</span>
        <span class="mode-banner-highlight">${roundDef.label}</span>
        ${extraHint}
        <div class="attc-track-container">${trackHtml}</div>
      `;
      customEl.style.display = 'flex';
    } else if (mode === 'KILLER' && customEl) {
      customEl.classList.add('killer-theme');
      if (this.engine.phase === 'ASSIGN_NUMBERS') {
        const taken = this.engine.players.map(p => p.killerNumber).filter(Boolean);
        customEl.innerHTML = `
          <span class="mode-banner-badge">Einwurf-Phase (${this.escapeHtmlText(activePlayer.name)}):</span>
          <span style="color: var(--text-main);">Wirf 1 Dart auf ein freies Zahlenfeld (1–20)!</span>
          ${taken.length > 0 ? `<span class="badge leg-badge">Vergeben: ${taken.join(', ')}</span>` : ''}
        `;
      } else if (!activePlayer.isKiller) {
        customEl.innerHTML = `
          <span class="mode-banner-badge">Werde zum Killer:</span>
          <span class="mode-banner-highlight">Triff Doppel D${activePlayer.killerNumber}</span>
          <span style="color: var(--text-muted); font-size: 0.9rem;">Erst als Killer kannst du Gegnern Leben abziehen!</span>
        `;
      } else {
        const targets = this.engine.players
          .filter(p => p.id !== activePlayer.id && !p.isEliminated && p.killerNumber)
          .map(p => `${this.escapeHtmlText(p.name)}: ${this.engine.hitRule === 'ANY_RING' ? p.killerNumber : 'D' + p.killerNumber}`)
          .join(' • ');
        customEl.innerHTML = `
          <span class="mode-banner-badge">${this.escapeHtmlText(activePlayer.name)} ist auf Jagd:</span>
          <span class="mode-banner-highlight">${targets || 'Keine Ziele'}</span>
          ${this.engine.selfSuicide ? `<span class="badge" style="background: rgba(255,34,85,0.2); color: var(--accent-danger);">Vorsicht vor eigener ${activePlayer.killerNumber}!</span>` : ''}
        `;
      }
      customEl.style.display = 'flex';
    } else if (mode === 'COUNT_UP' && customEl) {
      const filterText = this.engine.segmentFilter === 'ALL'
        ? 'Alle Segmente zählen'
        : `Fokus: Nur ${this.engine.segmentFilter === 'BULL' ? 'Bull (25/50)' : this.engine.segmentFilter + 'er Segment'} zählt`;
      const goalText = this.engine.goalMode === 'RACE_SCORE'
        ? `Rennen bis ${this.engine.targetScoreGoal} Punkte`
        : `Aufnahme ${Math.min(this.engine.currentRound, this.engine.maxRounds)} von ${this.engine.maxRounds}`;

      customEl.innerHTML = `
        <span class="mode-banner-badge">Highscore:</span>
        <span class="mode-banner-highlight">${goalText}</span>
        <span class="dart-budget-pill">${filterText}</span>
      `;
      customEl.style.display = 'flex';
    }
  }

  /**
   * Checkout-Weg für den aktiven X01-Spieler (nur im Finish-Bereich ≤ 170, ohne Bogey-Zahlen).
   */
  renderPlayerCheckout(player) {
    if (!this.engine || this.engine.gameMode !== 'X01' || !player) return '';
    const score = player.currentScore;
    if (typeof score !== 'number' || score > 170 || score < 2) return '';
    const dartsLeft = 3 - this.engine.currentTurnDarts.length;
    if (dartsLeft <= 0) return '';
    const rec = getCheckoutRecommendation(score, dartsLeft, this.engine.outRule, player.favDouble);
    if (!rec || rec.length === 0 || rec.includes('...')) {
      return BOGEY_NUMBERS.has(score)
        ? `<div class="player-checkout is-bogey"><span class="checkout-label">Kein Finish</span><span class="checkout-note">Rest ${score} stellen</span></div>`
        : '';
    }
    if (rec.length > dartsLeft) return '';
    const chips = rec.map(c => `<span class="checkout-chip">${c}</span>`).join('<span class="arrow" aria-hidden="true">›</span>');
    return `
      <div class="player-checkout" aria-label="Checkout-Weg: ${rec.join(', ')}">
        <span class="checkout-label">Checkout</span>
        <span class="checkout-chips">${chips}</span>
        <span class="checkout-note">${rec.length} ${rec.length === 1 ? 'Dart' : 'Darts'}</span>
      </div>`;
  }

  getPlayerInitials(name) {
    const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  renderPlayerAvatar(player) {
    if (player.isBot) return '<svg class="ico" aria-hidden="true"><use href="#i-bot"/></svg>';
    if (player.avatar && player.avatar !== '🎯') return this.escapeHtmlText(player.avatar);
    return this.escapeHtmlText(this.getPlayerInitials(player.name));
  }

  escapeHtmlText(value) {
    return String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  renderPlayerCards() {
    const container = document.getElementById('scoreboard-players');
    if (!container) return;

    const isMultiSnap = this.engine.players.length >= 3;
    const prevScrollLeft = container.scrollLeft;
    container.classList.toggle('multi-player-snap', isMultiSnap);
    container.innerHTML = '';

    const mode = this.engine.gameMode;
    let activeCardEl = null;

    this.engine.players.forEach((player, idx) => {
      const isActive = (idx === this.engine.currentPlayerIndex);
      const card = document.createElement('div');
      card.className = `player-card ${isActive ? 'active-turn' : ''} ${player.isBot ? 'bot-card' : ''} ${player.isEliminated ? 'eliminated-card' : ''}`;
      card.style.setProperty('--player-accent', player.color);
      if (isActive) activeCardEl = card;

      let scoreDisplay = player.currentScore;
      let statsHtml = '';
      let extraBadgesHtml = '';
      let customCenterHtml = '';

      if (mode === 'X01') {
        const avg = this.engine.getPlayerAverage(player).toFixed(1);
        const f9 = this.engine.getPlayerFirst9Average(player).toFixed(1);
        const checkRate = this.engine.getPlayerCheckoutRate(player).toFixed(1);

        statsHtml = `
          <div class="mini-stat"><span class="label">3-Dart Avg</span><span class="val">${avg}</span></div>
          <div class="mini-stat"><span class="label">First 9</span><span class="val">${f9}</span></div>
          <div class="mini-stat"><span class="label">Doppel</span><span class="val">${checkRate}%</span></div>
          <div class="mini-stat"><span class="label">180s</span><span class="val">${player.stats.count180}</span></div>
        `;
      } else if (mode === 'AROUND_THE_CLOCK') {
        scoreDisplay = player.currentTarget > 20 ? 'BULL' : player.currentTarget;
        const hitRate = player.stats.totalDarts > 0 ? ((player.stats.hits / player.stats.totalDarts) * 100).toFixed(1) : 0;
        statsHtml = `
          <div class="mini-stat"><span class="label">Ziel</span><span class="val">${scoreDisplay}</span></div>
          <div class="mini-stat"><span class="label">Treffer</span><span class="val">${player.stats.hits}</span></div>
          <div class="mini-stat"><span class="label">Quote</span><span class="val">${hitRate}%</span></div>
          <div class="mini-stat"><span class="label">Darts</span><span class="val">${player.stats.totalDarts}</span></div>
        `;
      } else if (mode === 'BOBS_27') {
        if (player.isEliminated) scoreDisplay = 'BUST';
        statsHtml = `
          <div class="mini-stat"><span class="label">Punkte</span><span class="val">${player.currentScore}</span></div>
          <div class="mini-stat"><span class="label">Doppel-Hits</span><span class="val">${player.stats.doubleHits}</span></div>
          <div class="mini-stat"><span class="label">Darts</span><span class="val">${player.stats.totalDarts}</span></div>
          <div class="mini-stat"><span class="label">Status</span><span class="val">${player.isEliminated ? 'Out' : 'Aktiv'}</span></div>
        `;
      } else if (mode === 'SHANGHAI') {
        statsHtml = `
          <div class="mini-stat"><span class="label">Punkte</span><span class="val">${player.currentScore}</span></div>
          <div class="mini-stat"><span class="label">Shanghai</span><span class="val">${player.stats.shanghaiCount}</span></div>
          <div class="mini-stat"><span class="label">Darts</span><span class="val">${player.stats.totalDarts}</span></div>
          <div class="mini-stat"><span class="label">Rang</span><span class="val">#${idx + 1}</span></div>
        `;
      } else if (mode === 'CHECKOUT_121') {
        scoreDisplay = player.currentScore;
        const dartsLeft = Math.max(0, this.engine.dartLimit - player.attemptDartsUsed);
        extraBadgesHtml = `<span class="badge format-badge">Stufe ${player.targetLevel}</span>`;
        statsHtml = `
          <div class="mini-stat"><span class="label">Darts übrig</span><span class="val">${dartsLeft}/${this.engine.dartLimit}</span></div>
          <div class="mini-stat"><span class="label">Gecheckt</span><span class="val">${player.stats.stagesCleared}</span></div>
          <div class="mini-stat"><span class="label">Max Check</span><span class="val">${player.stats.highestChecked || '-'}</span></div>
          <div class="mini-stat"><span class="label">Versuche</span><span class="val">${player.attemptsCompleted}${this.engine.endMode === 'ATTEMPTS' ? '/' + this.engine.maxAttempts : ''}</span></div>
        `;
      } else if (mode === 'CATCH_40') {
        scoreDisplay = player.completed ? 'FERTIG' : player.remainingTargetScore;
        extraBadgesHtml = `<span class="badge format-badge">🏆 ${player.currentScore} Pkt</span>`;
        const dartsLeft = Math.max(0, 6 - player.attemptDartsUsed);
        statsHtml = `
          <div class="mini-stat"><span class="label">Catch-Pkt</span><span class="val">${player.currentScore}</span></div>
          <div class="mini-stat"><span class="label">Darts übrig</span><span class="val">${player.completed ? '-' : dartsLeft + '/6'}</span></div>
          <div class="mini-stat"><span class="label">Checks</span><span class="val">${player.stats.checkoutsHit}/${this.engine.targetsList.length}</span></div>
          <div class="mini-stat"><span class="label">3-Pkt Hits</span><span class="val">${player.stats.threePointFinishes}</span></div>
        `;
      } else if (mode === 'JDC_CHALLENGE') {
        const shirt = getJdcShirtRank(player.currentScore);
        extraBadgesHtml = `<span class="jdc-shirt-pill" style="border-color:${shirt.color}; color:${shirt.color}; font-size:0.72rem; padding:2px 8px;">${shirt.badge}</span>`;
        statsHtml = `
          <div class="mini-stat"><span class="label">Phase 1</span><span class="val">${player.phaseScores.phase1}</span></div>
          <div class="mini-stat"><span class="label">Phase 2</span><span class="val">${player.phaseScores.phase2}</span></div>
          <div class="mini-stat"><span class="label">Phase 3</span><span class="val">${player.phaseScores.phase3}</span></div>
          <div class="mini-stat"><span class="label">Shanghais</span><span class="val">${player.stats.shanghaiBonuses}</span></div>
        `;
      } else if (mode === 'HALVE_IT') {
        statsHtml = `
          <div class="mini-stat"><span class="label">Treffer</span><span class="val">${player.stats.targetHits}</span></div>
          <div class="mini-stat"><span class="label">Halbiert</span><span class="val">${player.stats.halvedCount}x</span></div>
          <div class="mini-stat"><span class="label">Bestwert</span><span class="val">${player.stats.peakScore}</span></div>
          <div class="mini-stat"><span class="label">Darts</span><span class="val">${player.stats.totalDarts}</span></div>
        `;
      } else if (mode === 'KILLER') {
        if (player.isKiller) {
          extraBadgesHtml = `<span class="killer-crown-badge">🔪 KILLER</span>`;
        } else if (player.isEliminated) {
          extraBadgesHtml = `<span class="badge" style="background: rgba(255,34,85,0.2); color: var(--accent-danger);">💀 OUT</span>`;
        }
        const hearts = [];
        for (let i = 0; i < player.maxLives; i++) {
          hearts.push(`<svg class="life-heart ${i < player.lives ? 'is-on' : ''}" aria-hidden="true"><use href="#i-heart"/></svg>`);
        }
        customCenterHtml = `
          <div class="killer-card-row">
            <div class="killer-number-shield">
              <span class="num-caption">Zahl</span>
              <span class="num-val">${player.killerNumber ?? '?'}</span>
            </div>
            <div>
              <div class="killer-lives-row" aria-label="${player.lives} von ${player.maxLives} Leben">${hearts.join('')}</div>
              <div style="text-align:center; font-size:0.78rem; color:var(--text-muted); margin-top:4px; font-weight:700;">
                ${player.isEliminated ? 'ELIMINIERT' : (player.isKiller ? 'Bereit zur Jagd!' : (player.killerNumber ? `Ziel: D${player.killerNumber}` : 'Einwerfen'))}
              </div>
            </div>
          </div>
        `;
        statsHtml = `
          <div class="mini-stat"><span class="label">Leben</span><span class="val">${player.lives}/${player.maxLives}</span></div>
          <div class="mini-stat"><span class="label">Schaden</span><span class="val">${player.stats.killsDealt}</span></div>
          <div class="mini-stat"><span class="label">Kills</span><span class="val">${player.stats.eliminations}</span></div>
          <div class="mini-stat"><span class="label">Darts</span><span class="val">${player.stats.totalDarts}</span></div>
        `;
      } else if (mode === 'COUNT_UP') {
        const avg = this.engine.getPlayerAverage(player).toFixed(1);
        statsHtml = `
          <div class="mini-stat"><span class="label">3-Dart Avg</span><span class="val">${avg}</span></div>
          <div class="mini-stat"><span class="label">High Turn</span><span class="val">${player.stats.highestTurn}</span></div>
          <div class="mini-stat"><span class="label">100+</span><span class="val">${player.stats.count100Plus + player.stats.count140Plus + player.stats.count180}</span></div>
          <div class="mini-stat"><span class="label">180s</span><span class="val">${player.stats.count180}</span></div>
        `;
      }

      const isOwnOnlineSeat = this.roomSync?.isActive() &&
        this.roomSync.roomType === 'ONLINE' &&
        player.seatId &&
        player.seatId === this.roomSync.localSeatId;

      card.innerHTML = `
        <div class="player-card-header">
          <div class="player-name-wrapper">
            <span class="player-avatar" style="background:${player.color}">${this.renderPlayerAvatar(player)}</span>
            <span class="player-name">${this.escapeHtmlText(player.name)}</span>
          </div>
          <div class="player-score-badges">
            ${isOwnOnlineSeat ? '<span class="badge rule-badge" style="font-size:0.68rem; padding:2px 6px;">DU</span>' : ''}
            ${extraBadgesHtml}
            ${player.handicap && mode === 'X01' ? `<span class="badge" style="background: rgba(255,255,255,0.12); font-size: 0.72rem; padding: 2px 6px; border-radius: 4px;" title="Handikap: ${player.handicap > 0 ? '+' : ''}${player.handicap} Punkte">HC: ${player.handicap > 0 ? '+' : ''}${player.handicap}</span>` : ''}
            ${player.legsWon ? `<span class="badge leg-badge">Legs: ${player.legsWon}</span>` : ''}
          </div>
        </div>

        ${customCenterHtml || `<div class="player-big-score" style="${player.isEliminated ? 'color: var(--accent-danger);' : ''}">${scoreDisplay}</div>`}
        ${isActive ? this.renderPlayerCheckout(player) : ''}
        <div class="player-stats-mini">${statsHtml}</div>
        <div class="player-last-turn">${this.renderLastTurn(player)}</div>
      `;
      container.appendChild(card);
    });

    // Auf Smartphones (< 768px) bei 3–8 Spielern den aktiven Werfer beim Spielerwechsel sanft in die Mitte scrollen
    if (isMultiSnap && typeof window !== 'undefined' && window.innerWidth < 768) {
      container.scrollLeft = prevScrollLeft;
      const snapKey = `${this.currentMatchId}_${this.engine.currentPlayerIndex}_${this.engine.players.length}`;
      if (activeCardEl && this.lastMobileSnapKey !== snapKey) {
        this.lastMobileSnapKey = snapKey;
        requestAnimationFrame(() => {
          if (typeof activeCardEl.scrollIntoView === 'function') {
            activeCardEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
          }
        });
      }
    } else {
      this.lastMobileSnapKey = '';
    }
  }

  renderCricketMark(marks) {
    if (!marks) return '<span class="cricket-mark-empty" aria-hidden="true"></span>';
    const slash = '<path d="M7 17 17 7"/>';
    const cross = '<path d="M7 17 17 7M7 7l10 10"/>';
    const circle = '<circle cx="12" cy="12" r="9"/>';
    const body = marks === 1 ? slash : (marks === 2 ? cross : cross + circle);
    return `<svg class="cricket-mark-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
  }

  renderCricketMatrix() {
    const container = document.getElementById('cricket-matrix-container');
    if (!container) return;

    const players = this.engine.players;
    // Klassische Kreidetafel-Anordnung bei 2 Spielern: Marks | Zahl | Marks
    const mirrored = players.length === 2;
    const markWord = (m) => (m >= 3 ? 'geschlossen' : (m === 2 ? '2 Treffer' : (m === 1 ? '1 Treffer' : 'offen')));

    const headCell = (p, idx) => {
      const isActive = idx === this.engine.currentPlayerIndex;
      const mpr = this.engine.getPlayerMPR(p).toFixed(1);
      return `
        <th scope="col" class="cricket-head ${isActive ? 'is-active' : ''}" style="--player-accent:${p.color}">
          <span class="cricket-head-name"><span class="cricket-dot" aria-hidden="true"></span>${this.escapeHtmlText(p.name)}</span>
          <span class="cricket-head-score">${p.currentScore}</span>
          <span class="cricket-head-mpr">${mpr} MPR</span>
        </th>`;
    };
    const markCell = (p, idx, num) => {
      const marks = p.cricketMarks[num] || 0;
      const isActive = idx === this.engine.currentPlayerIndex;
      return `<td class="cricket-cell ${marks >= 3 ? 'is-closed' : ''} ${isActive ? 'is-active' : ''}" style="--player-accent:${p.color}" aria-label="${this.escapeHtmlText(p.name)}: ${markWord(marks)}">${this.renderCricketMark(Math.min(marks, 3))}</td>`;
    };

    let head = '';
    if (mirrored) {
      head = headCell(players[0], 0) + '<th scope="col" class="cricket-num-head"><span class="visually-hidden">Zahl</span></th>' + headCell(players[1], 1);
    } else {
      head = '<th scope="col" class="cricket-num-head"><span class="visually-hidden">Zahl</span></th>' + players.map(headCell).join('');
    }

    const rows = CRICKET_NUMBERS.map((num) => {
      const allClosed = players.every(p => (p.cricketMarks[num] || 0) >= 3);
      const label = (num === 25 || num === 'BULL' || num === 'Bull') ? 'Bull' : num;
      const numCell = `<th scope="row" class="cricket-num">${label}</th>`;
      const cells = mirrored
        ? markCell(players[0], 0, num) + numCell + markCell(players[1], 1, num)
        : numCell + players.map((p, idx) => markCell(p, idx, num)).join('');
      return `<tr class="${allClosed ? 'is-dead' : ''}">${cells}</tr>`;
    }).join('');

    container.innerHTML = `
      <table class="cricket-board ${mirrored ? 'is-mirrored' : ''}">
        <thead><tr>${head}</tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
  }

  renderCurrentTurnSlots() {
    const activePlayer = this.engine.getCurrentPlayer();
    const currentTurnSlots = document.getElementById('current-turn-slots');
    if (currentTurnSlots && activePlayer) {
      currentTurnSlots.innerHTML = '';
      for (let i = 0; i < 3; i++) {
        const dart = this.engine.currentTurnDarts[i];
        const slot = document.createElement('div');
        slot.className = `turn-dart-slot ${dart ? 'filled' : (i === this.engine.currentTurnDarts.length ? 'current' : 'empty')}`;
        slot.innerHTML = dart
          ? `<span class="dart-num">${dart.label}</span><span class="dart-score">${dart.score !== undefined ? dart.score : ''}</span>`
          : `<span class="dart-placeholder">Dart ${i + 1}</span>`;
        currentTurnSlots.appendChild(slot);
      }
    }
  }

  renderLastTurn(player) {
    if (!player.turnHistory || player.turnHistory.length === 0) {
      return '<span class="no-turn-hint">Noch kein Wurf</span>';
    }
    const last = player.turnHistory[player.turnHistory.length - 1];
    if (last.bust || last.busted) {
      return `<span class="last-turn-bust">Letzte: BUST (0)</span>`;
    }
    if (last.wasHalved) {
      return `<span class="last-turn-bust">Letzte: HALBIERT (${last.scoreAfter} Pkt)</span>`;
    }
    const dartLabels = last.darts ? last.darts.map(d => d.label).join(', ') : '';
    const scoreVal = last.sum !== undefined
      ? last.sum
      : (last.turnPoints !== undefined ? `${last.turnPoints >= 0 ? '+' : ''}${last.turnPoints}` : '');
    return `<span class="last-turn-info">Letzte: <strong>${scoreVal}</strong> ${dartLabels ? `(${dartLabels})` : ''}</span>`;
  }

  showToast(message, extraClass = '') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `app-toast ${extraClass}`;
    toast.setAttribute('role', 'status');
    // Dekorative Emojis aus Systemmeldungen entfernen (einheitlicher Look, Screenreader-freundlich)
    // Nur als Text einsetzen, nie als HTML: Meldungen enthalten Spielernamen, auch von Online-Gegnern (XSS-Schutz)
    toast.textContent = String(message)
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}]/gu, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    container.appendChild(toast);
    // Längere Meldungen (v. a. Fehler) bleiben länger stehen, damit man sie lesen kann
    const textLength = toast.textContent.length;
    const duration = textLength > 60 ? Math.min(8000, 2500 + textLength * 45) : 2500;
    setTimeout(() => {
      toast.classList.add('fade-out');
      setTimeout(() => toast.remove(), 400);
    }, duration);
  }

  trigger180Overlay() {
    const overlay = document.getElementById('overlay-180');
    if (!overlay) return;
    overlay.classList.add('show-180');
    setTimeout(() => {
      overlay.classList.remove('show-180');
    }, 2800);
  }

  showWinnerModal(player) {
    const modal = document.getElementById('modal-winner');
    if (!modal) return;
    document.getElementById('winner-player-name').textContent = player.name;

    const lbl1 = document.getElementById('winner-label-1');
    const lbl2 = document.getElementById('winner-label-2');
    const lbl3 = document.getElementById('winner-label-3');
    const lbl4 = document.getElementById('winner-label-4');

    const val1 = document.getElementById('winner-avg');
    const val2 = document.getElementById('winner-best-leg');
    const val3 = document.getElementById('winner-high-finish');
    const val4 = document.getElementById('winner-180s');

    const setCard = (idx, label, value) => {
      const l = [lbl1, lbl2, lbl3, lbl4][idx];
      const v = [val1, val2, val3, val4][idx];
      if (l) l.textContent = label;
      if (v) v.textContent = value;
    };

    const mode = this.engine.gameMode;

    if (mode === 'JDC_CHALLENGE') {
      const shirt = getJdcShirtRank(player.currentScore);
      setCard(0, 'Gesamtpunkte', player.currentScore);
      setCard(1, 'JDC Trikot-Rang', shirt.badge);
      setCard(2, 'Phase-2 Doppel', `${player.stats.phase2DoublesHit}/21`);
      setCard(3, 'Shanghai-Boni', player.stats.shanghaiBonuses);
    } else if (mode === 'CHECKOUT_121') {
      setCard(0, 'Erreichte Stufe', player.targetLevel);
      setCard(1, 'Stufen gecheckt', player.stats.stagesCleared);
      setCard(2, 'Höchstes Finish', player.stats.highestChecked || '-');
      setCard(3, 'Schnellste Stufe', player.stats.bestStageDarts ? `${player.stats.bestStageDarts} Darts` : '-');
    } else if (mode === 'CATCH_40') {
      setCard(0, 'Catch-40 Punkte', player.currentScore);
      setCard(1, 'Checks verwandelt', `${player.stats.checkoutsHit}/${this.engine.targetsList.length}`);
      setCard(2, '3-Punkte-Finishes', player.stats.threePointFinishes);
      setCard(3, 'Höchstes Finish', player.stats.highestFinish || '-');
    } else if (mode === 'KILLER') {
      setCard(0, 'Restleben', `${player.lives}/${player.maxLives}`);
      setCard(1, 'Eliminationen', player.stats.eliminations);
      setCard(2, 'Schaden ausgeteilt', player.stats.killsDealt);
      setCard(3, 'Darts geworfen', player.stats.totalDarts);
    } else if (mode === 'HALVE_IT') {
      setCard(0, 'Endpunktestand', player.currentScore);
      setCard(1, 'Ziel-Treffer', player.stats.targetHits);
      setCard(2, 'Halbierungen', `${player.stats.halvedCount}x`);
      setCard(3, 'Spitzenwert', player.stats.peakScore);
    } else if (mode === 'COUNT_UP') {
      setCard(0, 'Gesamtpunkte', player.currentScore);
      setCard(1, '3-Dart Average', this.engine.getPlayerAverage(player).toFixed(1));
      setCard(2, 'Höchste Aufnahme', player.stats.highestTurn);
      setCard(3, '180er', player.stats.count180);
    } else {
      setCard(0, mode === 'CRICKET' ? 'Marks / Runde' : '3-Dart Average',
        this.engine.getPlayerAverage
          ? this.engine.getPlayerAverage(player).toFixed(1)
          : (this.engine.getPlayerMPR ? `${this.engine.getPlayerMPR(player).toFixed(1)} MPR` : player.currentScore)
      );
      setCard(1, 'Bestes Leg', player.stats?.bestLegDarts ? `${player.stats.bestLegDarts} Darts` : '-');
      setCard(2, 'Höchstes Finish', player.stats?.highestFinish || player.stats?.hits || '-');
      setCard(3, mode === 'CRICKET' ? 'Marks Gesamt' : '180er',
        player.stats?.count180 || player.stats?.totalMarks || player.stats?.shanghaiCount || 0
      );
    }

    this.openModal('modal-winner');
  }

  openStatsModal(dataSource = null, initialTab = 'overall') {
    const container = document.getElementById('stats-modal-body');
    const ds = dataSource || this.engine;
    if (!container || !ds) return;

    const mode = ((ds.gameMode || ds.mode || 'X01') + '').toUpperCase();
    const hasRealLegs = Array.isArray(ds.legs) && ds.legs.length > 0;

    if (mode === 'X01' || mode === 'CRICKET' || hasRealLegs) {
      scoliaDashboard.render(container, ds, initialTab);
    } else {
      let html = `
        <div tabindex="0" role="region" aria-label="Spieler-Gesamtübersicht" class="stats-table-wrapper">
          <table class="stats-table responsive-stacked" style="--label-2: 'Modus'; --label-3: 'Ergebnis'; --label-4: 'Darts'; --label-5: 'Kennzahlen';">
            <thead>
              <tr>
                <th>Spieler</th>
                <th>Modus</th>
                <th>Ergebnis</th>
                <th>Darts</th>
                <th>Kennzahlen &amp; Details</th>
              </tr>
            </thead>
            <tbody>`;

      (ds.players || []).forEach(p => {
        const st = p.stats || ds.summaryStats?.playerStats?.[p.id]?.modeDetails || ds.summaryStats?.playerStats?.[p.id] || {};
        const totalDarts = st.totalDarts ?? ds.summaryStats?.playerStats?.[p.id]?.totalDarts ?? 0;
        let scoreCol = p.currentScore ?? '-';
        let details = '';

        if (mode === 'AROUND_THE_CLOCK') {
          details = `Treffer: ${st.hits || 0} | Fehlwürfe: ${st.misses || 0}`;
        } else if (mode === 'BOBS_27') {
          details = `Doppel-Hits: ${st.doubleHits || 0} | Status: ${p.isEliminated ? 'Eliminiert' : 'Aktiv'}`;
        } else if (mode === 'SHANGHAI') {
          details = `Shanghai-Siege: ${st.shanghaiCount || 0}`;
        } else if (mode === 'CHECKOUT_121') {
          const lvl = p.targetLevel ?? st.targetLevel ?? 121;
          scoreCol = `Stufe ${lvl}`;
          details = `Gecheckt: ${st.stagesCleared || 0} | Verfehlt: ${st.stagesFailed || 0} | Max Finish: ${st.highestChecked || '-'}`;
        } else if (mode === 'CATCH_40') {
          scoreCol = `${p.currentScore ?? 0} Pkt`;
          details = `Checks: ${st.checkoutsHit || 0} (3P: ${st.threePointFinishes || 0}, 2P: ${st.twoPointFinishes || 0}, 1P: ${st.onePointFinishes || 0})`;
        } else if (mode === 'JDC_CHALLENGE') {
          const pts = p.currentScore ?? 0;
          const shirt = getJdcShirtRank(pts);
          const ps = p.phaseScores || st.phaseScores || { phase1: 0, phase2: 0, phase3: 0 };
          scoreCol = `${pts} Pkt (${shirt.badge})`;
          details = `P1: ${ps.phase1} | P2: ${ps.phase2} (${st.phase2DoublesHit || 0}/21 Doppel) | P3: ${ps.phase3} | Shanghais: ${st.shanghaiBonuses || 0}`;
        } else if (mode === 'HALVE_IT') {
          scoreCol = `${p.currentScore ?? 0} Pkt`;
          details = `Ziel-Treffer: ${st.targetHits || 0} | Halbiert: ${st.halvedCount || 0}x | Peak: ${st.peakScore ?? '-'}`;
        } else if (mode === 'KILLER') {
          const lives = p.lives ?? st.lives ?? 0;
          scoreCol = p.isEliminated ? '💀 Eliminiert' : `❤️ ${lives} Leben`;
          details = `Zahl: ${p.killerNumber ?? st.killerNumber ?? '-'} | Schaden: ${st.killsDealt || 0} | Kills: ${st.eliminations || 0} | Eigentreffer: ${st.selfHits || 0}`;
        } else if (mode === 'COUNT_UP') {
          const avg = totalDarts > 0 ? (((p.currentScore || 0) / totalDarts) * 3).toFixed(1) : '0.0';
          scoreCol = `${p.currentScore ?? 0} Pkt`;
          details = `3-Dart Avg: ${avg} | High Turn: ${st.highestTurn || 0} | 180er: ${st.count180 || 0}`;
        }

        html += `<tr>
          <th>${this.escapeHtmlText(p.name)} ${p.isBot ? '🤖' : ''}</th>
          <td>${mode.replace('_', ' ')}</td>
          <td><strong>${scoreCol}</strong></td>
          <td>${totalDarts}</td>
          <td>${details}</td>
        </tr>`;
      });

      html += `</tbody></table></div>`;

      // Detailliertes Stufen-/Rundenprotokoll falls vorhanden (121, Catch 40, Halve-It, JDC)
      const firstWithStages = (ds.players || []).find(p => Array.isArray(p.stageHistory) && p.stageHistory.length > 0);
      const firstWithTurns = (ds.players || []).find(p => Array.isArray(p.turnHistory) && p.turnHistory.length > 0);

      if (firstWithStages && (mode === 'CHECKOUT_121' || mode === 'CATCH_40')) {
        html += `<h3 style="margin: 18px 0 10px; font-size: 1rem; color: var(--accent-gold);">📋 Stufen- &amp; Checkout-Verlauf</h3>
          <div tabindex="0" role="region" aria-label="Checkout-Stufenverlauf" class="stats-table-wrapper">
            <table class="stats-table">
              <thead>
                <tr>
                  <th>Spieler</th>
                  <th>Zielwert</th>
                  <th>Status</th>
                  <th>Darts</th>
                  <th>${mode === 'CATCH_40' ? 'Punkte' : 'Folgestufe'}</th>
                </tr>
              </thead>
              <tbody>`;
        (ds.players || []).forEach(p => {
          (p.stageHistory || []).forEach(st => {
            html += `<tr>
              <th>${this.escapeHtmlText(p.name)}</th>
              <td>${st.target}</td>
              <td style="color: ${st.cleared ? 'var(--accent-green)' : 'var(--accent-danger)'}; font-weight: 700;">
                ${st.cleared ? '✅ Gecheckt' : '❌ Verfehlt'}
              </td>
              <td>${st.dartsUsed}</td>
              <td><strong>${mode === 'CATCH_40' ? `+${st.pointsAwarded} Pkt (Σ ${st.totalPointsAfter})` : st.nextTarget}</strong></td>
            </tr>`;
          });
        });
        html += `</tbody></table></div>`;
      } else if (firstWithTurns && (mode === 'HALVE_IT' || mode === 'JDC_CHALLENGE')) {
        html += `<h3 style="margin: 18px 0 10px; font-size: 1rem; color: var(--accent-gold);">📋 Runden-Scorecard</h3>
          <div tabindex="0" role="region" aria-label="Runden-Scorecard" class="stats-table-wrapper">
            <table class="stats-table">
              <thead>
                <tr>
                  <th>Spieler</th>
                  <th>Runde / Phase</th>
                  <th>Geworfene Darts</th>
                  <th>Runden-Punkte</th>
                  <th>Gesamtstand</th>
                </tr>
              </thead>
              <tbody>`;
        (ds.players || []).forEach(p => {
          (p.turnHistory || []).forEach((th, idx) => {
            const dartsStr = (th.darts || []).map(d => d.label).join(', ');
            const phaseOrLbl = mode === 'HALVE_IT'
              ? `Runde ${(th.roundIndex ?? idx) + 1} (${th.roundLabel || ''})`
              : `Aufnahme ${(th.roundIndex ?? idx) + 1} (Phase ${th.phase || '-'})`;
            const ptsStr = th.wasHalved
              ? `<span style="color: var(--accent-danger); font-weight: 800;">➗ HALBIERT (${th.turnPoints})</span>`
              : `+${th.turnPoints ?? th.sum ?? 0}${th.shanghaiBonus ? ' ⚡(+100 Bonus)' : ''}`;
            html += `<tr>
              <th>${this.escapeHtmlText(p.name)}</th>
              <td>${phaseOrLbl}</td>
              <td>${dartsStr}</td>
              <td>${ptsStr}</td>
              <td><strong>${th.scoreAfter ?? th.totalAfter ?? '-'}</strong></td>
            </tr>`;
          });
        });
        html += `</tbody></table></div>`;
      }

      container.innerHTML = html;
    }

    this.openModal('modal-stats');
  }

  async openScoliaForMatch(matchId) {
    const match = await db.getMatchById(matchId);
    if (!match) {
      alert('Match nicht gefunden.');
      return;
    }
    this.openStatsModal(match, 'overall');
  }

  openModal(modalId) {
    this.closeModals();
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.add('active');
    }
    if (modalId === 'modal-setup') {
      const sel = document.getElementById('setup-game-mode');
      if (sel) this.updateSetupModalVisibility(sel.value);
      if (this.profileManager) {
        this.profileManager.populateSetupSelectors();
      }
      if (this.setupEnhancer) this.setupEnhancer.syncAll();
    }
  }

  closeModals() {
    document.querySelectorAll('.app-modal').forEach(m => m.classList.remove('active'));
  }

  handleSetupSubmit() {
    const gameMode = document.getElementById('setup-game-mode').value;

    const startScore = parseInt(document.getElementById('setup-start-score').value, 10);
    const inRule = document.getElementById('setup-in-rule').value;
    const outRule = document.getElementById('setup-out-rule').value;
    const legsToWin = parseInt(document.getElementById('setup-legs-to-win').value, 10);
    const setsToWin = parseInt(document.getElementById('setup-sets-to-win').value, 10);

    const cricketType = document.getElementById('setup-cricket-type').value;
    const attcVariant = document.getElementById('setup-attc-variant').value;
    const attcSkipBonus = document.getElementById('setup-attc-skip').checked;
    const bobsPracticeMode = document.getElementById('setup-bobs-practice').checked;
    const shanghaiRounds = document.getElementById('setup-shanghai-rounds').value;

    // Neue Modi Optionen
    const c121DartLimit = parseInt(document.getElementById('setup-c121-darts')?.value || '9', 10);
    const c121FailRule = document.getElementById('setup-c121-fail')?.value || 'MINUS_ONE';
    const c121EndMode = document.getElementById('setup-c121-end-mode')?.value || 'ATTEMPTS';
    const c121MaxAttempts = parseInt(document.getElementById('setup-c121-attempts')?.value || '15', 10);
    const c121TargetGoal = parseInt(document.getElementById('setup-c121-target')?.value || '130', 10);

    const catch40Length = parseInt(document.getElementById('setup-catch40-length')?.value || '40', 10);
    const catch40Order = document.getElementById('setup-catch40-order')?.value || 'ASCENDING';

    const halveItPreset = document.getElementById('setup-halveit-preset')?.value || 'SPLIT_SCORE';

    const killerAssignMode = document.getElementById('setup-killer-assign')?.value || 'RANDOM';
    const killerLives = parseInt(document.getElementById('setup-killer-lives')?.value || '3', 10);
    const killerHitRule = document.getElementById('setup-killer-hit-rule')?.value || 'DOUBLE_ONLY';
    const killerSelfSuicide = document.getElementById('setup-killer-suicide')
      ? document.getElementById('setup-killer-suicide').checked
      : true;

    const countUpGoalMode = document.getElementById('setup-countup-goal-mode')?.value || 'ROUNDS';
    const countUpRounds = parseInt(document.getElementById('setup-countup-rounds')?.value || '8', 10);
    const countUpTargetScore = parseInt(document.getElementById('setup-countup-target')?.value || '500', 10);
    const countUpSegmentFilter = document.getElementById('setup-countup-filter')?.value || 'ALL';

    const playerRows = document.querySelectorAll('.setup-player-row');
    const players = [];

    playerRows.forEach((row, idx) => {
      const selectProfile = row.querySelector('.setup-player-select');
      const nameInput = row.querySelector('.player-name-input');
      const isBotCheckbox = row.querySelector('.player-bot-toggle');
      const botAvgSelect = row.querySelector('.player-bot-avg');
      const colorInput = row.querySelector('.player-color-input');

      const isBot = isBotCheckbox ? isBotCheckbox.checked : false;
      const botAverage = botAvgSelect ? parseInt(botAvgSelect.value, 10) : 60;
      const color = colorInput ? colorInput.value : (idx === 0 ? '#c8f560' : '#5cc8ff');
      const profileId = (selectProfile && selectProfile.value) ? selectProfile.value : ('p_' + idx);
      const handicap = parseInt(row.dataset.handicap || '0', 10) || 0;
      const favDouble = row.dataset.favDouble || null;
      const seatId = row.dataset.seatId || null;
      const avatar = row.dataset.avatar || null;

      players.push({
        id: profileId,
        name: nameInput.value.trim() || `Spieler ${idx + 1}`,
        isBot,
        botAverage,
        color,
        handicap,
        favDouble,
        seatId,
        avatar
      });
    });

    const config = {
      gameMode,
      startScore,
      inRule,
      outRule,
      legsToWin,
      setsToWin,
      cricketType,
      attcVariant,
      attcSkipBonus,
      bobsPracticeMode,
      shanghaiRounds,
      c121DartLimit,
      c121FailRule,
      c121EndMode,
      c121MaxAttempts,
      c121TargetGoal,
      catch40Length,
      catch40Order,
      halveItPreset,
      killerAssignMode,
      killerLives,
      killerHitRule,
      killerSelfSuicide,
      countUpGoalMode,
      countUpRounds,
      countUpTargetScore,
      countUpSegmentFilter,
      players
    };

    if (this.roomSync && this.roomSync.role === 'HOST' && this.roomSync.roomType === 'ONLINE') {
      this.roomSync.isMatchStarted = true;
    }

    localStorage.setItem('darts_last_match_config', JSON.stringify(config));
    this.initGame(config);
    this.closeModals();
    this.showToast(`Neues Spiel gestartet: ${gameMode.replace('_', ' ')}!`, 'toast-info');
  }

  bindSetupRowSelect(row) {
    const sel = row.querySelector('.setup-player-select');
    const nameInput = row.querySelector('.player-name-input');
    const isBotCheckbox = row.querySelector('.player-bot-toggle');
    const botAvgSelect = row.querySelector('.player-bot-avg');
    const colorInput = row.querySelector('.player-color-input');

    if (isBotCheckbox && botAvgSelect) {
      isBotCheckbox.addEventListener('change', () => {
        botAvgSelect.disabled = !isBotCheckbox.checked;
      });
    }

    if (sel) {
      sel.addEventListener('change', async () => {
        const pId = sel.value;
        if (!pId) {
          row.dataset.handicap = '0';
          row.dataset.favDouble = '';
          return;
        }
        const profile = await db.getPlayerById(pId);
        if (profile) {
          row.dataset.handicap = profile.handicap || 0;
          row.dataset.favDouble = profile.favoriteDouble || profile.favDouble || '';
          if (nameInput) nameInput.value = profile.name;
          if (colorInput) colorInput.value = profile.color || '#c8f560';
          if (isBotCheckbox) isBotCheckbox.checked = !!profile.isBot;
          if (botAvgSelect) {
            botAvgSelect.disabled = !profile.isBot;
            if (profile.isBot) {
              const diffMap = { beginner: 35, amateur: 50, club: 65, pro: 80, master: 95 };
              botAvgSelect.value = diffMap[profile.botDifficulty] || (profile.botAverage || 65);
            }
          }
        }
      });
    }
  }

  addSetupPlayerRow(name = '', isBot = false, avg = 65) {
    const container = document.getElementById('setup-players-container');
    if (!container) return;
    const rowIdx = container.children.length + 1;
    if (rowIdx > 8) {
      alert('Maximal 8 Spieler möglich.');
      return;
    }

    const row = document.createElement('div');
    row.className = 'setup-player-row';
    row.innerHTML = `
      <select class="setup-player-select form-control">
        <option value="">Gast / Profil wählen</option>
      </select>
      <input type="text" class="player-name-input form-control" placeholder="Spieler ${rowIdx}" value="${this.escapeHtmlText(name || `Spieler ${rowIdx}`)}" required />
      <label class="bot-label">
        <input type="checkbox" class="player-bot-toggle" ${isBot ? 'checked' : ''} /> <span>Bot</span>
      </label>
      <select class="player-bot-avg form-control" ${isBot ? '' : 'disabled'}>
        <option value="35" ${avg === 35 ? 'selected' : ''}>Anfänger (Ø 35)</option>
        <option value="50" ${avg === 50 ? 'selected' : ''}>Hobby (Ø 50)</option>
        <option value="65" ${avg === 65 ? 'selected' : ''}>Verein (Ø 65)</option>
        <option value="80" ${avg === 80 ? 'selected' : ''}>Halbprofi (Ø 80)</option>
        <option value="95" ${avg === 95 ? 'selected' : ''}>Profi (Ø 95)</option>
      </select>
      <input type="color" class="player-color-input" value="${['#c8f560', '#5cc8ff', '#ffb547', '#ff7a9a', '#a78bfa', '#2dd4bf', '#f472b6', '#facc15'][(rowIdx - 1) % 8]}" aria-label="Spielerfarbe" />
      <button type="button" class="btn-remove-player" aria-label="Spieler entfernen"><svg class="ico" aria-hidden="true"><use href="#i-close"/></svg></button>
    `;

    this.bindSetupRowSelect(row);

    row.querySelector('.btn-remove-player').addEventListener('click', () => {
      if (container.children.length <= 1) {
        alert('Mindestens ein Spieler ist erforderlich.');
        return;
      }
      row.remove();
    });

    container.appendChild(row);

    if (this.profileManager) {
      this.profileManager.populateSetupSelectors();
    }
  }

  bindGlobalKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;

      // Wenn der Checkout-Darts-Dialog offen ist: Tasten 1/2/3 oder V direkt erlauben
      const checkoutDialog = document.getElementById('checkout-darts-dialog');
      if (checkoutDialog && checkoutDialog.open) {
        if (['1', '2', '3'].includes(e.key)) {
          const d = parseInt(e.key, 10);
          if (d >= this.pendingCheckoutBounds.min && d <= this.pendingCheckoutBounds.max) {
            e.preventDefault();
            checkoutDialog.returnValue = String(d);
            checkoutDialog.close(String(d));
          }
        } else if (e.code === 'KeyV' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          if (this.voiceScorer?.isListening) this.voiceScorer.stopCapture(true);
          else this.triggerVoiceCapture();
        }
        return;
      }

      // Keine Spiel-Eingaben wenn ein Modal oder das Mobile-Menü geöffnet ist
      const mobileDialog = document.getElementById('mobile-menu-dialog');
      if (mobileDialog && mobileDialog.open) return;

      const activeModal = document.querySelector('.app-modal.active');
      if (activeModal) {
        if (e.key === 'Escape') {
          this.closeModals();
        }
        return;
      }

      if (!this.engine) return;

      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          this.performRedo();
        } else {
          this.performUndo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
        e.preventDefault();
        this.performRedo();
        return;
      }

      if (this.roomSync && this.roomSync.isActive() && !this.roomSync.canLocalAct(this.engine)) {
        return;
      }

      // Tastatur-/Bluetooth-Clicker Shortcut für Voice-Scoring (Taste V)
      if (e.code === 'KeyV' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
        e.preventDefault();
        if (this.voiceScorer?.isListening) {
          this.voiceScorer.stopCapture(true);
        } else {
          this.triggerVoiceCapture();
        }
        return;
      }

      // Multiplikator per Tastatur (D = Double, T = Triple, S = Single) im Dart-für-Dart-Modus
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && this.engine.inputMode !== 'SUM' &&
          (e.code === 'KeyD' || e.code === 'KeyT' || e.code === 'KeyS')) {
        e.preventDefault();
        const target = e.code === 'KeyD' ? 2 : (e.code === 'KeyT' ? 3 : 1);
        this.setMultiplierMode(this.multiplierMode === target ? 1 : target);
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (!this.canUseSumInput()) return;
        const nextMode = this.engine.inputMode === 'DARTS' ? 'SUM' : 'DARTS';
        this.switchInputMode(nextMode);
        return;
      }

      // Tastatur-Ziffern und Enter (für alle Modi mit Summen-Unterstützung)
      const isDigit = e.key >= '0' && e.key <= '9';
      const isEnter = e.key === 'Enter' || e.code === 'NumpadEnter';
      const isBack = e.key === 'Backspace';
      const isClear = e.key === 'Escape';

      if (this.canUseSumInput() && (this.engine.inputMode === 'SUM' || isDigit || isEnter || isBack || isClear)) {
        if (isDigit) {
          if (this.engine.inputMode !== 'SUM') {
            this.switchInputMode('SUM');
          }
          this.handleSumDigit(e.key);
        } else if (isEnter && this.engine.inputMode === 'SUM') {
          e.preventDefault();
          this.handleSumDigit('ENTER');
        } else if (isBack && this.engine.inputMode === 'SUM') {
          e.preventDefault();
          this.handleSumDigit('BACK');
        } else if (isClear && this.engine.inputMode === 'SUM') {
          e.preventDefault();
          this.handleSumDigit('CLEAR');
        }
      }
    });
  }

  /* ==========================================================================
     LIVE-RAUM, TV-ARENA, OCHE-REMOTE & WEBRTC KAMERA INTEGRATION
     ========================================================================== */
  initLiveRoomUI() {
    this.roomSync.onRoomStateChange = () => {
      this.renderLiveRoomUI();
      this.updateUI(true);
    };

    this.roomSync.onRemoteStreamChange = (localStream, remoteStreams) => {
      const widget = document.getElementById('camera-pip-widget');
      const localVid = document.getElementById('local-board-video');
      const remoteVid = document.getElementById('remote-board-video');
      const placeholder = document.getElementById('camera-pip-placeholder');
      const camBtn = document.getElementById('btn-toggle-board-cam');

      if (camBtn) {
        const camLbl = camBtn.querySelector('.btn-text');
        if (camLbl) camLbl.textContent = localStream ? 'Kamera aktiv' : 'Kamera';
        camBtn.classList.toggle('btn-primary', !!localStream);
      }

      const hasAny = !!localStream || (remoteStreams && remoteStreams.length > 0);
      if (!widget) return;

      if (!hasAny) {
        widget.hidden = true;
        if (localVid) localVid.srcObject = null;
        if (remoteVid) remoteVid.srcObject = null;
        return;
      }

      widget.hidden = false;
      if (localVid) {
        localVid.srcObject = localStream || null;
        localVid.style.display = localStream ? 'block' : 'none';
      }
      if (remoteVid) {
        const firstRemote = remoteStreams && remoteStreams.length > 0 ? remoteStreams[0] : null;
        remoteVid.srcObject = firstRemote;
        if (placeholder) {
          placeholder.style.display = firstRemote ? 'none' : 'flex';
        }
      }
    };

    // Raum erstellen (TV + Remote vs. Online-Duell)
    const btnCreateRemote = document.getElementById('btn-create-remote-room');
    if (btnCreateRemote) {
      btnCreateRemote.addEventListener('click', async () => {
        btnCreateRemote.disabled = true;
        try {
          await this.roomSync.hostRoom('REMOTE');
          this.renderLiveRoomUI();
          this.showToast(`📺 TV-Raum ${this.roomSync.roomCode} bereit! Scanne jetzt den QR-Code.`, 'toast-info');
        } catch (err) {
          this.showToast(err.message || 'Raum konnte nicht gestartet werden.', 'toast-bust');
        } finally {
          btnCreateRemote.disabled = false;
        }
      });
    }

    const btnCreateOnline = document.getElementById('btn-create-online-room');
    if (btnCreateOnline) {
      btnCreateOnline.addEventListener('click', async () => {
        btnCreateOnline.disabled = true;
        try {
          const players = await db.getPlayers();
          const human = players.find(p => !p.isBot) || { name: 'Host (Spieler 1)', avatar: '🎯', color: '#00f0ff', favoriteDouble: 'D20' };
          await this.roomSync.hostRoom('ONLINE', {
            id: human.id,
            name: human.name,
            avatar: human.avatar,
            color: human.color,
            favDouble: human.favoriteDouble
          });
          this.renderLiveRoomUI();
          this.showToast(`🌍 Online-Lobby ${this.roomSync.roomCode} eröffnet!`, 'toast-info');
        } catch (err) {
          this.showToast(err.message || 'Online-Raum konnte nicht erstellt werden.', 'toast-bust');
        } finally {
          btnCreateOnline.disabled = false;
        }
      });
    }

    // Raum per Code beitreten
    const joinForm = document.getElementById('form-join-room');
    if (joinForm) {
      joinForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const nameVal = document.getElementById('join-player-name')?.value.trim() || 'Gast';
        const codeVal = document.getElementById('join-room-code')?.value.trim() || '';
        const typeVal = document.getElementById('join-room-type')?.value || 'ONLINE';
        const submitBtn = document.getElementById('btn-submit-join-room');
        const errorBox = document.getElementById('join-room-error');
        if (errorBox) { errorBox.hidden = true; errorBox.textContent = ''; }
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.dataset.label = submitBtn.dataset.label || submitBtn.innerHTML;
          submitBtn.textContent = 'Verbinde …';
        }

        try {
          await this.roomSync.joinRoom(codeVal, typeVal, {
            name: nameVal,
            avatar: typeVal === 'REMOTE' ? '📱' : '🦅'
          });
          this.renderLiveRoomUI();
          if (typeVal === 'REMOTE') {
            this.closeModals();
            this.showToast(`📱 Als Oche-Fernbedienung mit Raum ${this.roomSync.roomCode} verbunden!`, 'toast-win');
          } else {
            this.showToast(`🌍 Mit Online-Lobby ${this.roomSync.roomCode} verbunden!`, 'toast-win');
          }
        } catch (err) {
          this.renderLiveRoomUI();
          const message = err.message || 'Beitritt fehlgeschlagen.';
          if (errorBox) {
            errorBox.textContent = message;
            errorBox.hidden = false;
            errorBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          } else {
            this.showToast(message, 'toast-bust');
          }
        } finally {
          if (submitBtn) {
            submitBtn.disabled = false;
            if (submitBtn.dataset.label) submitBtn.innerHTML = submitBtn.dataset.label;
          }
        }
      });
    }

    // Native Share Sheet (Mobile / Safari / Chrome)
    const btnNativeShare = document.getElementById('btn-native-share-room');
    if (btnNativeShare) {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        btnNativeShare.hidden = false;
        btnNativeShare.addEventListener('click', async () => {
          try {
            await navigator.share({
              title: `🎯 Darts Master – Raum ${this.roomSync.roomCode}`,
              text: this.roomSync.roomType === 'REMOTE'
                ? 'Öffne den Link als Smartphone-Fernbedienung:'
                : 'Tritt meinem Darts Master Online-Match bei:',
              url: this.roomSync.getShareUrl()
            });
          } catch {}
        });
      }
    }

    // Online-Lobby Aktionen (Bot hinzufügen & Match konfigurieren)
    const btnLobbyBot = document.getElementById('btn-lobby-add-bot');
    if (btnLobbyBot) {
      btnLobbyBot.addEventListener('click', () => {
        this.roomSync.addBotToOnlineLobby(65);
      });
    }

    const btnStartOnline = document.getElementById('btn-start-online-match');
    if (btnStartOnline) {
      btnStartOnline.addEventListener('click', () => {
        this.prepareSetupWithOnlineLobby();
      });
    }

    // TV-Arena-Ansicht umschalten
    const toggleTvMode = () => {
      const active = document.body.classList.toggle('tv-spectator-mode');
      const btnBar = document.getElementById('btn-toggle-tv-arena');
      if (btnBar) {
        btnBar.innerHTML = active
          ? '<svg class="ico" aria-hidden="true"><use href="#i-keyboard"/></svg><span class="btn-text">Eingabe zeigen</span>'
          : '<svg class="ico" aria-hidden="true"><use href="#i-tv"/></svg><span class="btn-text">TV-Ansicht</span>';
        btnBar.classList.toggle('btn-primary', active);
      }
      this.closeModals();
    };

    document.getElementById('btn-toggle-tv-arena')?.addEventListener('click', toggleTvMode);
    document.getElementById('btn-enter-tv-spectator')?.addEventListener('click', toggleTvMode);

    // Remote Audio Mute Toggle
    const btnMute = document.getElementById('btn-toggle-remote-mute');
    if (btnMute) {
      btnMute.addEventListener('click', () => {
        this.roomSync.setRemoteMute(!this.roomSync.remoteMuted);
      });
    }

    // Board-Kamera Toggle
    const btnCam = document.getElementById('btn-toggle-board-cam');
    if (btnCam) {
      btnCam.addEventListener('click', async () => {
        try {
          const started = await this.roomSync.toggleCamera();
          this.showToast(
            started ? '📷 Board-Kamera gestartet (nur Video, ohne Ton).' : '📷 Board-Kamera beendet.',
            'toast-info'
          );
        } catch (err) {
          this.showToast(err.message || 'Kamera konnte nicht aktiviert werden.', 'toast-bust');
        }
      });
    }

    // Schnell-Reaktionen
    document.querySelectorAll('.reaction-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.roomSync.sendReaction(btn.dataset.emoji || '🎯', btn.dataset.text || '');
      });
    });

    // Raum-Info öffnen & Raum verlassen
    document.getElementById('btn-open-room-info')?.addEventListener('click', () => this.openLiveRoomModal());
    document.getElementById('btn-leave-room-quick')?.addEventListener('click', () => {
      this.roomSync.leaveRoom(false);
      this.showToast('Live-Raum getrennt.', 'toast-info');
    });
    document.getElementById('btn-leave-room-modal')?.addEventListener('click', () => {
      this.roomSync.leaveRoom(false);
      this.renderLiveRoomUI();
      this.showToast('Live-Raum geschlossen.', 'toast-info');
    });

    this.initCopyButtons();
    this.initDraggableCameraPip();
  }

  openLiveRoomModal() {
    this.renderLiveRoomUI();
    this.openModal('modal-live-room');
  }

  renderLiveRoomUI() {
    const active = this.roomSync.isActive();
    const headerBtn = document.getElementById('btn-live-room');
    const liveBar = document.getElementById('live-room-status-bar');
    const viewDisc = document.getElementById('room-view-disconnected');
    const viewConn = document.getElementById('room-view-connected');

    if (headerBtn) {
      headerBtn.classList.toggle('is-connected', active);
      const codeSpan = headerBtn.querySelector('.live-code');
      if (codeSpan) {
        codeSpan.textContent = active ? this.roomSync.roomCode : '';
        codeSpan.hidden = !active;
      }
      headerBtn.setAttribute('aria-label', active ? `Live-Raum ${this.roomSync.roomCode} aktiv` : 'Live und Online');
    }

    if (liveBar) {
      liveBar.hidden = !active;
      if (active) {
        const peerCount = this.roomSync.getConnectedPeerCount();
        const titleEl = document.getElementById('live-bar-title');
        const peersEl = document.getElementById('live-bar-peers');
        const tvBtn = document.getElementById('btn-toggle-tv-arena');
        const muteBtn = document.getElementById('btn-toggle-remote-mute');

        if (titleEl) {
          titleEl.textContent = this.roomSync.roomType === 'REMOTE'
            ? (this.roomSync.role === 'HOST' ? `TV-Scoreboard · ${this.roomSync.roomCode}` : `Fernbedienung · ${this.roomSync.roomCode}`)
            : `Online-Duell · ${this.roomSync.roomCode}`;
        }
        if (peersEl) {
          peersEl.textContent = this.roomSync.role === 'HOST'
            ? `${peerCount} Gerät${peerCount === 1 ? '' : 'e'} gekoppelt`
            : (peerCount > 0 ? 'Verbunden' : 'Verbinde …');
        }
        if (tvBtn) {
          tvBtn.hidden = !(this.roomSync.role === 'HOST' && this.roomSync.roomType === 'REMOTE');
        }
        if (muteBtn) {
          muteBtn.hidden = !(this.roomSync.role === 'CLIENT' && this.roomSync.roomType === 'REMOTE');
          muteBtn.innerHTML = this.roomSync.remoteMuted
            ? '<svg class="ico" aria-hidden="true"><use href="#i-volume-off"/></svg><span class="btn-text">Stumm</span>'
            : '<svg class="ico" aria-hidden="true"><use href="#i-volume"/></svg><span class="btn-text">Ton an</span>';
        }
      }
    }

    if (!viewDisc || !viewConn) return;
    viewDisc.hidden = active;
    viewConn.hidden = !active;
    if (!active) return;

    const shareUrl = this.roomSync.getShareUrl();
    const codeEl = document.getElementById('room-code-display');
    const urlInput = document.getElementById('room-share-url');
    const qrBox = document.getElementById('room-qr-container');
    const modeLbl = document.getElementById('active-room-mode-label');

    if (codeEl) codeEl.textContent = this.roomSync.roomCode;
    if (urlInput) urlInput.value = shareUrl;
    if (modeLbl) {
      modeLbl.textContent = this.roomSync.roomType === 'REMOTE' ? 'TV + Handy koppeln' : 'Online-Lobby';
    }
    if (qrBox && shareUrl) {
      try {
        qrBox.innerHTML = generateQrSvgString(shareUrl, { size: 185, margin: 3 });
      } catch (err) {
        qrBox.textContent = this.roomSync.roomCode;
      }
    }

    const isOnline = this.roomSync.roomType === 'ONLINE';
    const isHost = this.roomSync.role === 'HOST';
    const lobbySec = document.getElementById('online-lobby-section');
    const remoteHint = document.getElementById('remote-pairing-hint');
    const btnTvSpec = document.getElementById('btn-enter-tv-spectator');
    const btnStartOnline = document.getElementById('btn-start-online-match');
    const btnAddBot = document.getElementById('btn-lobby-add-bot');
    const lobbyList = document.getElementById('online-lobby-players-list');

    if (lobbySec) lobbySec.hidden = !isOnline;
    if (remoteHint) remoteHint.hidden = isOnline;
    if (btnTvSpec) btnTvSpec.hidden = !(isHost && !isOnline);
    if (btnStartOnline) btnStartOnline.hidden = !(isHost && isOnline);
    if (btnAddBot) btnAddBot.hidden = !(isHost && isOnline);

    if (isOnline && lobbyList) {
      const items = (this.roomSync.lobbyPlayers || []).map((lp) => {
        const div = document.createElement('div');
        div.className = 'lobby-player-item';
        div.style.setProperty('--player-accent', lp.color || '#c8f560');
        const selfTag = lp.seatId && lp.seatId === this.roomSync.localSeatId ? ' (Du)' : '';
        const roleTag = lp.isHost ? 'Host' : (lp.isBot ? 'Bot' : 'Online');
        const avatar = lp.isBot
          ? '<svg class="ico" aria-hidden="true"><use href="#i-bot"/></svg>'
          : (lp.avatar && lp.avatar !== '🎯' ? this.escapeHtmlText(lp.avatar) : this.escapeHtmlText(this.getPlayerInitials(lp.name)));
        div.innerHTML = `
          <span class="lobby-player-main"><span class="player-avatar" style="background:${lp.color || '#c8f560'}">${avatar}</span><span>${this.escapeHtmlText(lp.name)}${selfTag}</span></span>
          <span class="badge leg-badge">${roleTag}</span>
        `;
        return div;
      });
      lobbyList.replaceChildren(...items);
    }
  }

  prepareSetupWithOnlineLobby() {
    const container = document.getElementById('setup-players-container');
    if (!container || !this.roomSync.lobbyPlayers.length) {
      this.openModal('modal-setup');
      return;
    }

    container.replaceChildren();
    this.roomSync.lobbyPlayers.forEach((lp) => {
      this.addSetupPlayerRow(lp.name, !!lp.isBot, lp.botAverage || 65);
      const row = container.lastElementChild;
      if (row) {
        row.dataset.seatId = lp.seatId || '';
        row.dataset.avatar = lp.avatar || '🎯';
        row.dataset.favDouble = lp.favDouble || '';
        const colorInput = row.querySelector('.player-color-input');
        if (colorInput && lp.color) colorInput.value = lp.color;
      }
    });

    this.openModal('modal-setup');
  }

  checkUrlRoomInvite() {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      const roomParam = url.searchParams.get('room');
      const typeParam = (url.searchParams.get('type') || 'online').toUpperCase();
      if (!roomParam) return;

      // URL bereinigen, damit ein späterer Reload keinen ungewollten Neu-Beitritt erzwingt
      window.history.replaceState({}, '', url.pathname);

      if (typeParam === 'REMOTE') {
        this.roomSync.joinRoom(roomParam, 'REMOTE', { name: 'Oche-Remote', avatar: '📱' })
          .then(() => {
            this.renderLiveRoomUI();
            this.showToast(`📱 Automatisch als Fernbedienung mit Raum ${this.roomSync.roomCode} gekoppelt!`, 'toast-win');
          })
          .catch((err) => {
            this.showToast(err.message || 'Kopplung fehlgeschlagen.', 'toast-bust');
            this.openLiveRoomModal();
          });
      } else {
        const codeInput = document.getElementById('join-room-code');
        const typeSelect = document.getElementById('join-room-type');
        if (codeInput) codeInput.value = RoomSyncManager.normalizeRoomCode(roomParam);
        if (typeSelect) typeSelect.value = 'ONLINE';
        this.openLiveRoomModal();
        document.getElementById('join-player-name')?.focus();
      }
    } catch {}
  }

  executeAuthoritativeRemoteAction(action, payload = {}) {
    if (!this.engine) return;
    if (action === 'DART' && payload.segmentCode !== undefined) {
      this.handleDartInput(payload.segmentCode, payload.coords || null, true);
    } else if (action === 'SUM' && typeof payload.score === 'number') {
      this.submitSumScore(payload.score, true, payload.validDarts || 3, !!payload.isCheckout);
    } else if (action === 'UNDO') {
      this.engine.undo();
    } else if (action === 'REDO') {
      this.engine.redo();
    }
  }

  applyAuthoritativeSyncFromHost(msg) {
    if (!msg || !msg.snapshot) return;

    const isNewMatch = !this.engine ||
      this.engine.gameMode !== msg.gameMode ||
      this.currentMatchId !== msg.matchId;

    if (isNewMatch) {
      const cfg = msg.gameConfig || { gameMode: msg.gameMode || 'X01' };
      this.currentMatchConfig = structuredClone(cfg);
      this.currentMatchId = msg.matchId || ('match_' + Date.now());
      this.currentMatchStartTime = msg.matchStartTime || Date.now();
      this.engine = this.createGameEngine(cfg);
      // Auf Client-Replikaten dürfen Bots niemals eigene lokale Timer starten (Host steuert Bots autoritativ!)
      this.engine.triggerBotIfActive = () => {};
      this.closeModals();
    }

    this.engine.restoreSnapshot(msg.snapshot);
    this.remoteCanUndo = !!msg.canUndo;
    this.remoteCanRedo = !!msg.canRedo;

    if (!this.canUseSumInput()) {
      this.switchInputMode('DARTS');
    }
    this.updateUI(true);
  }

  async playRemoteLiveEvent(eventType, payload = {}) {
    if (eventType === 'DART_THROW' && payload.dart) {
      this.caller.playDartHit(payload.dart);
      if (this.dartboard) {
        this.dartboard.addDartMarker(payload.dart.label, payload.index || 1);
      }
    } else if (eventType === 'TURN_END') {
      this.caller.announceTurn(payload.turnSum || 0, !!payload.bust, !!payload.checkout);
      if (this.dartboard) {
        setTimeout(() => this.dartboard.clearMarkers(), 800);
      }
    } else if (eventType === '180') {
      this.trigger180Overlay();
    } else if (eventType === 'TOAST' && payload.message) {
      this.showToast(payload.message, payload.extraClass || '');
    } else if (eventType === 'MATCH_WON' && payload.matchRecord) {
      const winner = this.engine?.players?.find(p => p.id === payload.winnerId) || this.engine?.players?.[0];
      if (winner) {
        if (this.engine.gameMode === 'JDC_CHALLENGE') {
          this.caller.announceJdcMatchWin(winner, getJdcShirtRank(winner.currentScore));
        } else {
          this.caller.announceMatchWin(winner);
        }
        this.showWinnerModal(winner);
      }

      // Im Online-Duell speichert auch jeder Mitspieler das Match + alle Würfe in seiner eigenen IndexedDB!
      if (this.roomSync && this.roomSync.roomType === 'ONLINE') {
        try {
          await db.saveMatch(payload.matchRecord);
          if (Array.isArray(payload.matchDarts) && payload.matchDarts.length > 0) {
            await db.saveDarts(payload.matchDarts);
          }
          this.showToast('Online-Match in deiner lokalen Statistik gespeichert 💾', 'toast-info');
        } catch (err) {
          console.warn('Lokale Speicherung des Online-Matches fehlgeschlagen:', err);
        }
      }
    }
  }

  displayIncomingReaction(senderName, emoji, text) {
    if (!this.roomSync?.remoteMuted) {
      this.caller.playTone(880, 'sine', 0.08, 0.25);
    }
    this.showToast(`${emoji} ${senderName}: ${text}`, 'toast-win');
  }

  /* ==========================================================================
     Copy-Button mit Invoker Commands + Fallback & Screenreader-Live-Bubble
     ========================================================================== */
  initCopyButtons() {
    const timers = new WeakMap();

    const legacyCopy = (text) => {
      const previousFocus = document.activeElement;
      const field = Object.assign(document.createElement('textarea'), { value: text });
      field.setAttribute('readonly', '');
      field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
      document.body.append(field);
      field.select();
      try {
        return document.execCommand('copy');
      } finally {
        field.remove();
        previousFocus?.focus({ preventScroll: true });
      }
    };

    const report = (button, ok) => {
      const tip = button.nextElementSibling;
      if (!tip) return;
      clearTimeout(timers.get(button));
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      let message = ok ? 'Kopiert' : 'Fehler';
      if (message === this.lastCopyAnnouncement) message += '\u00A0';
      this.lastCopyAnnouncement = message;

      tip.textContent = '';
      void button.offsetWidth;
      button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
      requestAnimationFrame(() => {
        tip.textContent = message;
      });
      timers.set(button, setTimeout(() => {
        button.removeAttribute('data-copied');
        button.removeAttribute('data-failed');
        tip.textContent = '';
      }, 2000));
    };

    const copy = async (button, target) => {
      if (!button || !target) return;
      const text = target.matches('input, textarea') ? target.value : target.innerText.trim();
      if (!text) return;
      try {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          if (!legacyCopy(text)) throw new Error('Copy failed');
        }
        report(button, true);
      } catch {
        report(button, false);
      }
    };

    // Nur EINEN Pfad registrieren, damit Klicks niemals doppelt kopieren
    if ('CommandEvent' in window) {
      document.addEventListener('command', (event) => {
        if (event.command && event.command.startsWith('--copy')) {
          copy(event.source, event.target);
        }
      }, true);
    } else {
      document.addEventListener('click', (event) => {
        if (event.defaultPrevented) return;
        const button = event.target.closest('button[command^="--copy"]');
        if (!button) return;
        const target = document.getElementById(button.getAttribute('commandfor'));
        if (target) copy(button, target);
      });
    }
  }

  /* ==========================================================================
     Barrierefreies Dragging & Eck-Docking für das Kamera-PiP-Fenster
     ========================================================================== */
  initDraggableCameraPip() {
    const draggable = document.getElementById('camera-pip-widget');
    const handle = document.getElementById('camera-pip-drag-handle');
    const btnDock = document.getElementById('btn-pip-dock');
    const btnMin = document.getElementById('btn-pip-minimize');
    const btnClose = document.getElementById('btn-pip-close');
    const liveRegion = document.getElementById('pip-drag-live-region');
    if (!draggable || !handle) return;

    let offsetX = 0;
    let offsetY = 0;
    let dockCornerIndex = 0;

    const announceMove = (desc) => {
      if (!liveRegion) return;
      liveRegion.textContent = `Kamera-Fenster ${desc}`;
      setTimeout(() => {
        liveRegion.textContent = '';
      }, 1000);
    };

    const moveTo = (left, top) => {
      draggable.style.right = 'auto';
      draggable.style.bottom = 'auto';
      const maxLeft = Math.max(0, window.innerWidth - draggable.offsetWidth);
      const maxTop = Math.max(0, window.innerHeight - draggable.offsetHeight);
      draggable.style.left = `${Math.max(0, Math.min(left, maxLeft))}px`;
      draggable.style.top = `${Math.max(0, Math.min(top, maxTop))}px`;
    };

    handle.addEventListener('pointerdown', (event) => {
      const control = event.target.closest('button, input, select, textarea, a');
      if (event.button !== 0 || (control && control !== handle)) return;
      const rect = draggable.getBoundingClientRect();
      offsetX = event.clientX - rect.left;
      offsetY = event.clientY - rect.top;
      handle.setPointerCapture(event.pointerId);
    });

    handle.addEventListener('pointermove', (event) => {
      if (!handle.hasPointerCapture(event.pointerId)) return;
      handle.classList.add('dragging');
      moveTo(event.clientX - offsetX, event.clientY - offsetY);
    });

    handle.addEventListener('lostpointercapture', () => {
      if (handle.classList.contains('dragging')) {
        handle.classList.remove('dragging');
        announceMove('verschoben');
      }
    });

    handle.addEventListener('keydown', (event) => {
      const step = 15;
      const rect = draggable.getBoundingClientRect();
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        moveTo(rect.left - step, rect.top);
        announceMove('nach links bewegt');
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        moveTo(rect.left + step, rect.top);
        announceMove('nach rechts bewegt');
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        moveTo(rect.left, rect.top - step);
        announceMove('nach oben bewegt');
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        moveTo(rect.left, rect.top + step);
        announceMove('nach unten bewegt');
      }
    });

    // Klick-Alternative ohne Dragging: Wechsel durch die 4 Bildschirmecken
    if (btnDock) {
      btnDock.addEventListener('click', () => {
        dockCornerIndex = (dockCornerIndex + 1) % 4;
        const pad = 16;
        const w = draggable.offsetWidth;
        const h = draggable.offsetHeight;
        const corners = [
          { l: window.innerWidth - w - pad, t: window.innerHeight - h - pad, name: 'unten rechts angedockt' },
          { l: pad, t: window.innerHeight - h - pad, name: 'unten links angedockt' },
          { l: pad, t: pad + 60, name: 'oben links angedockt' },
          { l: window.innerWidth - w - pad, t: pad + 60, name: 'oben rechts angedockt' }
        ];
        const target = corners[dockCornerIndex];
        moveTo(target.l, target.t);
        announceMove(target.name);
      });
    }

    if (btnMin) {
      btnMin.addEventListener('click', () => {
        const min = draggable.classList.toggle('minimized');
        btnMin.textContent = min ? '▢' : '_';
      });
    }

    if (btnClose) {
      btnClose.addEventListener('click', () => {
        this.roomSync.stopCamera();
        draggable.hidden = true;
      });
    }

    window.addEventListener('resize', () => {
      if (draggable.hidden || !draggable.style.left) return;
      const rect = draggable.getBoundingClientRect();
      moveTo(rect.left, rect.top);
    });
  }
}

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
