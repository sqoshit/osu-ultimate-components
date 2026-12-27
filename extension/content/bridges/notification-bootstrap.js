// osu! normally loads both unread counters on socket connection.ready.
// If that handshake stalls, let the site's own loader bootstrap the counters.
// It owns authentication, retry delays, verification and store updates.
(() => {
    if (window.__vipNotificationBootstrap) return;
    window.__vipNotificationBootstrap = true;

    const attempted = new WeakSet();
    let timer = 0;
    const check = () => {
        timer = 0;
        if (document.hidden || !navigator.onLine) return;
        const core = window.osuCore;
        const worker = core?.notificationsWorker;
        const socket = core?.socketWorker;
        if (!socket?.active || !socket.userId || socket.connectionStatus === 'connected'
            || !worker || worker.hasData !== false || worker.waitingVerification
            || worker.xhr != null || worker.timeout != null || attempted.has(worker)
            || typeof worker.loadMore !== 'function') return;

        const pending = Array.from(document.querySelectorAll('.notification-icon__count'))
            .some(el => el.textContent.trim() === '...');
        if (!pending) return;
        attempted.add(worker);
        worker.loadMore();
    };
    const schedule = () => {
        if (!timer && !document.hidden && navigator.onLine) timer = setTimeout(check, 8000);
    };
    document.addEventListener('turbo:load', schedule);
    document.addEventListener('visibilitychange', schedule);
    window.addEventListener('pageshow', schedule);
    window.addEventListener('online', schedule);
    if (document.readyState !== 'loading') schedule();
    else document.addEventListener('DOMContentLoaded', schedule, {once: true});
})();
