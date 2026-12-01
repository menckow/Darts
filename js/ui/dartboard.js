/**
 * Interaktives SVG Dartboard
 * Zeichnet ein millimetergenaues Wettkampf-Dartboard mit Hover-/Klick-Erkennung,
 * SVG-Target-Glow sowie 2,2x Vektor-Lupe & Sektor-Zoom für Smartphones.
 */

import { BOARD_SEGMENTS } from '../engine/darts-math.js';

export class DartboardUI {
  constructor(containerId, onThrowCallback) {
    this.container = typeof containerId === 'string' ? document.getElementById(containerId) : containerId;
    this.onThrow = onThrowCallback;
    this.interactive = typeof onThrowCallback === 'function';
    this.lastDarts = [];

    // Vektor-Zoom Status (viewBox in 500x500 Koordinaten)
    this.zoomMode = 'OFF'; // 'OFF' | 'LUPE' | 'PIN_20' | 'PIN_19' | 'PIN_BULL'
    this.isZoomed = false;
    this.viewBox = { x: 0, y: 0, w: 500, h: 500 };
    this.didPanDrag = false;

    this.render();
  }

  render() {
    if (!this.container) return;

    const size = 500;
    const center = 250;
    const rBull = 9;
    const rOuterBull = 22;
    const rTripleInner = 125;
    const rTripleOuter = 142;
    const rDoubleInner = 205;
    const rDoubleOuter = 222;
    const rBoard = 245;

    let toolbarHtml = '';
    if (this.interactive) {
      toolbarHtml = `
        <div class="board-zoom-toolbar" role="toolbar" aria-label="Dartboard Zoom-Steuerung">
          <button type="button" class="board-zoom-btn active" data-zoom="OFF" title="Gesamtes Board (1-Tipp Wurf)">1x</button>
          <button type="button" class="board-zoom-btn" data-zoom="LUPE" title="2-Tipp Präzisions-Lupe: 1. Tipp zoomt, 2. Tipp wirft">🔍 Lupe</button>
          <button type="button" class="board-zoom-btn" data-zoom="PIN_20" title="Dauer-Zoom auf Sektor 20 / T20 / D20">20er</button>
          <button type="button" class="board-zoom-btn" data-zoom="PIN_19" title="Dauer-Zoom auf Sektor 19 / 16 / 7">19·16</button>
          <button type="button" class="board-zoom-btn" data-zoom="PIN_BULL" title="Dauer-Zoom auf Bullseye">Bull</button>
        </div>
        <div class="board-zoom-hint" id="board-zoom-hint" hidden>🔍 Zielbereich antippen zum Vergrößern</div>
      `;
    }

    let svg = `${toolbarHtml}<svg viewBox="0 0 ${size} ${size}" class="dartboard-svg" id="${this.interactive ? 'dartboard-svg' : 'heatmap-dartboard-svg'}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="board-rim-grad" cx="50%" cy="50%" r="50%">
          <stop offset="85%" stop-color="#0f1115" />
          <stop offset="100%" stop-color="#23272f" />
        </radialGradient>
        <filter id="dart-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>
      </defs>

      <!-- Äußerer Rahmen (Miss-Zone) -->
      <circle cx="${center}" cy="${center}" r="${rBoard}" class="segment-miss" data-segment="0" />
      <circle cx="${center}" cy="${center}" r="${rDoubleOuter}" class="board-wire-bg" />
    `;

    // 20 Segmente rendern
    const segmentAngle = 360 / 20; // 18 Grad
    const offsetAngle = -90 - (segmentAngle / 2); // 20 oben zentriert

    BOARD_SEGMENTS.forEach((number, i) => {
      const angleStart = offsetAngle + i * segmentAngle;
      const angleEnd = angleStart + segmentAngle;
      const midAngle = (angleStart + angleEnd) / 2;

      const isRedGreen = (i % 2 === 0);
      const colorSingle = isRedGreen ? 'segment-single-black' : 'segment-single-cream';
      const colorDouble = isRedGreen ? 'segment-double-red' : 'segment-double-green';
      const colorTriple = isRedGreen ? 'segment-triple-red' : 'segment-triple-green';

      // 1. Double Ring Arc
      svg += this.createArcPath(center, center, rDoubleInner, rDoubleOuter, angleStart, angleEnd,
        `${colorDouble} board-segment`, `D${number}`, `Double ${number}`);

      // 2. Äußeres Single Bett
      svg += this.createArcPath(center, center, rTripleOuter, rDoubleInner, angleStart, angleEnd,
        `${colorSingle} board-segment`, `S${number}`, `Single ${number}`);

      // 3. Triple Ring Arc
      svg += this.createArcPath(center, center, rTripleInner, rTripleOuter, angleStart, angleEnd,
        `${colorTriple} board-segment`, `T${number}`, `Triple ${number}`);

      // 4. Inneres Single Bett
      svg += this.createArcPath(center, center, rOuterBull, rTripleInner, angleStart, angleEnd,
        `${colorSingle} board-segment`, `S${number}`, `Single ${number}`);

      // Zahlenring Beschriftung (Drahtzahlen)
      const labelRadius = 234;
      const rad = (midAngle * Math.PI) / 180;
      const lx = center + labelRadius * Math.cos(rad);
      const ly = center + labelRadius * Math.sin(rad) + 5;
      svg += `<text x="${lx}" y="${ly}" class="board-number" data-board-num="${number}" text-anchor="middle" font-size="16">${number}</text>`;
    });

    // Outer Bull (25 - Grün)
    svg += `<circle cx="${center}" cy="${center}" r="${rOuterBull}" class="segment-bull-outer board-segment" data-segment="25" title="Single Bull (25)" />`;

    // Bullseye (50 - Rot)
    svg += `<circle cx="${center}" cy="${center}" r="${rBull}" class="segment-bull-inner board-segment" data-segment="BULL" title="Double Bull / Bullseye (50)" />`;

    // Container für Dart-Treffer-Markierungen
    svg += `<g id="dart-markers-layer"></g>`;

    svg += `</svg>`;

    this.container.innerHTML = svg;
    if (this.interactive) {
      this.bindEvents();
    }
  }

  createArcPath(cx, cy, rIn, rOut, startAngle, endAngle, className, segmentCode, title) {
    const rad1 = (startAngle * Math.PI) / 180;
    const rad2 = (endAngle * Math.PI) / 180;

    const x1 = cx + rOut * Math.cos(rad1);
    const y1 = cy + rOut * Math.sin(rad1);
    const x2 = cx + rOut * Math.cos(rad2);
    const y2 = cy + rOut * Math.sin(rad2);

    const x3 = cx + rIn * Math.cos(rad2);
    const y3 = cy + rIn * Math.sin(rad2);
    const x4 = cx + rIn * Math.cos(rad1);
    const y4 = cy + rIn * Math.sin(rad1);

    const d = `M ${x1} ${y1} A ${rOut} ${rOut} 0 0 1 ${x2} ${y2} L ${x3} ${y3} A ${rIn} ${rIn} 0 0 0 ${x4} ${y4} Z`;
    return `<path d="${d}" class="${className}" data-segment="${segmentCode}" title="${title}"><title>${title}</title></path>`;
  }

  applyViewBox(x, y, w, h) {
    const clampedW = Math.min(500, Math.max(160, w));
    const clampedH = Math.min(500, Math.max(160, h));
    const clampedX = Math.max(0, Math.min(500 - clampedW, x));
    const clampedY = Math.max(0, Math.min(500 - clampedH, y));

    this.viewBox = { x: clampedX, y: clampedY, w: clampedW, h: clampedH };
    const svgEl = this.container?.querySelector('svg');
    if (svgEl) {
      svgEl.setAttribute('viewBox', `${clampedX.toFixed(1)} ${clampedY.toFixed(1)} ${clampedW.toFixed(1)} ${clampedH.toFixed(1)}`);
      svgEl.classList.toggle('is-zoomed', clampedW < 500);
    }
  }

  setZoomMode(mode) {
    this.zoomMode = mode || 'OFF';
    const hintEl = this.container?.querySelector('#board-zoom-hint');

    this.container?.querySelectorAll('.board-zoom-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.zoom === this.zoomMode);
    });

    if (this.zoomMode === 'OFF') {
      this.isZoomed = false;
      this.applyViewBox(0, 0, 500, 500);
      if (hintEl) hintEl.hidden = true;
    } else if (this.zoomMode === 'LUPE') {
      this.isZoomed = false;
      this.applyViewBox(0, 0, 500, 500);
      if (hintEl) {
        hintEl.textContent = '🔍 1. Tipp zoomt rein • 2. Tipp wirft';
        hintEl.hidden = false;
      }
    } else if (this.zoomMode === 'PIN_20') {
      this.isZoomed = true;
      this.applyViewBox(138, 2, 224, 224);
      if (hintEl) {
        hintEl.textContent = '📌 Sektor 20 vergrößert (Ziehen zum Verschieben)';
        hintEl.hidden = false;
      }
    } else if (this.zoomMode === 'PIN_19') {
      this.isZoomed = true;
      this.applyViewBox(112, 274, 224, 224);
      if (hintEl) {
        hintEl.textContent = '📌 Sektor 19 / 16 vergrößert (Ziehen zum Verschieben)';
        hintEl.hidden = false;
      }
    } else if (this.zoomMode === 'PIN_BULL') {
      this.isZoomed = true;
      this.applyViewBox(155, 155, 190, 190);
      if (hintEl) {
        hintEl.textContent = '📌 Bullseye vergrößert (Ziehen zum Verschieben)';
        hintEl.hidden = false;
      }
    }
  }

  clientToBoardCoords(clientX, clientY) {
    const svgEl = this.container?.querySelector('svg');
    if (!svgEl) return null;
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const sx = this.viewBox.x + ((clientX - rect.left) / rect.width) * this.viewBox.w;
    const sy = this.viewBox.y + ((clientY - rect.top) / rect.height) * this.viewBox.h;

    return {
      svgX: sx,
      svgY: sy,
      x: ((sx - 250) / 222) * 170,
      y: ((sy - 250) / 222) * 170
    };
  }

  bindEvents() {
    const svgEl = this.container.querySelector('svg');
    const hintEl = this.container.querySelector('#board-zoom-hint');

    // Zoom-Toolbar Buttons
    this.container.querySelectorAll('.board-zoom-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.setZoomMode(btn.dataset.zoom);
      });
    });

    // Pan-Unterstützung bei aktivem Zoom
    if (svgEl) {
      let panPointerId = null;
      let startClientX = 0;
      let startClientY = 0;
      let startVx = 0;
      let startVy = 0;

      svgEl.addEventListener('pointerdown', (e) => {
        this.didPanDrag = false;
        if (!this.isZoomed || e.button !== 0) return;
        panPointerId = e.pointerId;
        startClientX = e.clientX;
        startClientY = e.clientY;
        startVx = this.viewBox.x;
        startVy = this.viewBox.y;
      });

      svgEl.addEventListener('pointermove', (e) => {
        if (!this.isZoomed || panPointerId !== e.pointerId) return;
        const dxPx = e.clientX - startClientX;
        const dyPx = e.clientY - startClientY;
        if (Math.hypot(dxPx, dyPx) > 7) {
          this.didPanDrag = true;
          const rect = svgEl.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const dxSvg = (dxPx / rect.width) * this.viewBox.w;
            const dySvg = (dyPx / rect.height) * this.viewBox.h;
            this.applyViewBox(startVx - dxSvg, startVy - dySvg, this.viewBox.w, this.viewBox.h);
          }
        }
      });

      const endPan = (e) => {
        if (panPointerId === e.pointerId) {
          panPointerId = null;
        }
      };
      svgEl.addEventListener('pointerup', endPan);
      svgEl.addEventListener('pointercancel', endPan);
    }

    // Segment Klick / Wurf-Logik (inkl. 2-Tap Lupe)
    const segments = this.container.querySelectorAll('.board-segment, .segment-miss');
    segments.forEach(seg => {
      seg.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.didPanDrag) {
          this.didPanDrag = false;
          return;
        }

        const mapped = this.clientToBoardCoords(e.clientX, e.clientY);

        // Im 2-Tap-Lupenmodus: 1. Tipp zoomt 2,2x auf die angetippte Stelle!
        if (this.zoomMode === 'LUPE' && !this.isZoomed && mapped) {
          const zoomSpan = 220;
          this.isZoomed = true;
          this.applyViewBox(mapped.svgX - zoomSpan / 2, mapped.svgY - zoomSpan / 2, zoomSpan, zoomSpan);
          if (hintEl) {
            hintEl.textContent = '🎯 Jetzt exaktes Zielfeld antippen (Ziehen verschiebt)';
            hintEl.hidden = false;
          }
          return;
        }

        const code = seg.getAttribute('data-segment');
        const coords = mapped ? { x: mapped.x, y: mapped.y } : null;

        if (this.onThrow && code) {
          this.onThrow(code, coords);
        }

        // Nach dem Wurf im 2-Tap-Lupenmodus automatisch zurück auf Vollansicht für nächsten Pfeil
        if (this.zoomMode === 'LUPE' && this.isZoomed) {
          this.isZoomed = false;
          this.applyViewBox(0, 0, 500, 500);
          if (hintEl) {
            hintEl.textContent = '🔍 1. Tipp zoomt rein • 2. Tipp wirft';
          }
        }
      });
    });
  }

  clearMarkers() {
    const layer = this.container?.querySelector('#dart-markers-layer');
    if (layer) layer.replaceChildren();
  }

  clearTargetHighlights() {
    if (!this.container) return;
    this.container.querySelectorAll('.board-target-glow').forEach(el => {
      el.classList.remove('board-target-glow');
    });
    this.container.querySelectorAll('.board-number-target').forEach(el => {
      el.classList.remove('board-number-target');
    });
  }

  /**
   * Hebt aktive Zielfelder / empfohlene Checkout-Segmente optisch auf dem SVG-Board hervor
   * @param {string[]} segmentCodes - z. B. ['T20'] oder ['D16'] oder ['T20', 'D20', 'S20']
   */
  highlightTargets(segmentCodes = []) {
    if (!this.container) return;
    this.clearTargetHighlights();
    if (!Array.isArray(segmentCodes) || segmentCodes.length === 0) return;

    const highlightedNumbers = new Set();

    segmentCodes.forEach(rawCode => {
      if (!rawCode) return;
      const code = String(rawCode).trim().toUpperCase();
      this.container.querySelectorAll(`[data-segment="${code}"]`).forEach(el => {
        el.classList.add('board-target-glow');
      });

      const match = code.match(/^[SDT](\d+)$/);
      if (match) {
        highlightedNumbers.add(match[1]);
      }
    });

    if (highlightedNumbers.size > 0 && highlightedNumbers.size <= 8) {
      highlightedNumbers.forEach(numStr => {
        const numEl = this.container.querySelector(`[data-board-num="${numStr}"]`);
        if (numEl) numEl.classList.add('board-number-target');
      });
    }
  }

  addDartMarker(segmentCode, dartIndex) {
    const layer = this.container?.querySelector('#dart-markers-layer');
    if (!layer) return;

    const segEl = this.container.querySelector(`[data-segment="${segmentCode}"]`);
    if (!segEl) return;

    try {
      const bbox = segEl.getBBox();
      const cx = bbox.x + bbox.width / 2 + (Math.random() - 0.5) * 6;
      const cy = bbox.y + bbox.height / 2 + (Math.random() - 0.5) * 6;

      const color = dartIndex === 1 ? '#00e5ff' : dartIndex === 2 ? '#ffb300' : '#ff2a70';

      const marker = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      marker.innerHTML = `
        <circle cx="${cx}" cy="${cy}" r="6" fill="${color}" stroke="#ffffff" stroke-width="1.5" filter="url(#dart-glow)" />
        <text x="${cx}" y="${cy + 3}" text-anchor="middle" font-size="8" font-weight="bold" fill="#000">${dartIndex}</text>
      `;
      layer.appendChild(marker);
    } catch (e) {
      console.warn('Could not add dart marker:', e);
    }
  }
}

export { DartboardUI as DartsDartboard };
