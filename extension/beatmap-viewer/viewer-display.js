(() => {
  'use strict';
  const t = window.VipViewerI18n?.t || (value => value);
  const fullscreenButton = document.getElementById('fullscreenButton');
  const detailsButton = document.getElementById('viewerDetailsButton');
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let disposed = false;
  let toastTimer = 0;

  function notify(message) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = t(message);
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('show'), 4000);
  }

  function syncFullscreen() {
    const active = !!document.fullscreenElement;
    document.body.classList.toggle('is-viewer-fullscreen', active);
    fullscreenButton?.setAttribute('aria-pressed', String(active));
    if (fullscreenButton) {
      const label = t(active ? 'Вийти з повного екрана' : 'На весь екран');
      fullscreenButton.setAttribute('aria-label', label);
      fullscreenButton.title = label;
    }
  }

  async function toggleFullscreen() {
    if (disposed) return;
    fullscreenButton.disabled = true;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else {
        notify('Повний екран недоступний у цьому браузері.');
      }
    } catch {
      notify('Браузер не дозволив повний екран. Відкрий переглядач у вкладці або дозволь повний екран для сайту.');
    } finally {
      fullscreenButton.disabled = false;
      syncFullscreen();
    }
  }

  detailsButton?.addEventListener('click', () => {
    const expanded = document.body.classList.toggle('is-viewer-details');
    detailsButton.setAttribute('aria-expanded', String(expanded));
    detailsButton.setAttribute('aria-label', t(expanded ? 'Приховати додаткові контролі' : 'Показати додаткові контролі'));
  }, options);
  fullscreenButton?.addEventListener('click', toggleFullscreen, options);
  document.addEventListener('fullscreenchange', syncFullscreen, options);
  window.addEventListener('pagehide', () => {
    disposed = true;
    clearTimeout(toastTimer);
    listeners.abort();
  }, { once: true });
  // The browser owns Escape in fullscreen. It exits fullscreen without closing the viewer.
  syncFullscreen();
})();