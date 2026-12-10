/**
 * DartsApp – Service-Worker-Registrierung, Install-Prompt & Hell/Dunkel-Theme.
 * Wird in js/ui/app.js per installMixins() auf DartsApp.prototype gemischt;
 * `this` ist immer die DartsApp-Instanz.
 */

export class PwaThemeMixin {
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
}
