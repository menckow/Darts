/**
 * DartsApp – Kopier-Buttons (Raumcode/Link) und verschiebbares Kamera-PiP.
 * Wird in js/ui/app.js per installMixins() auf DartsApp.prototype gemischt;
 * `this` ist immer die DartsApp-Instanz.
 */

export class LiveWidgetsMixin {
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
