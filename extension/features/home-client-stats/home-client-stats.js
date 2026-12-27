(() => {
    'use strict';

    if (globalThis.VipHomeClientStats) return;

    const source = 'https://osu.ppy.sh/home/changelog';
    let panel = null;
    let clockZone = 'local';
    let updatePanelClock = null;

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function mount(target) {
        const locale = document.documentElement.lang || 'en';
        const ukrainian = globalThis.VipSettings?.normalizeLanguage(locale) === 'ua';
        const heading = ukrainian ? 'Онлайн за клієнтом' : 'Online by client';
        const number = new Intl.NumberFormat(locale);
        const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
        const root = element('section', 'vip-home-client-stats');
        root.setAttribute('aria-label', heading);
        root.setAttribute('data-turbo-temporary', '');
        const clients = element('dl', 'vip-home-client-stats__clients');
        const totals = ['Stable', 'Lazer'].map(name => {
            const item = element('div', `vip-home-client-stats__client vip-home-client-stats__client--${name.toLowerCase()}`);
            const count = element('dd', 'vip-home-client-stats__count', '—');
            item.append(element('dt', 'vip-home-client-stats__label', name), count);
            clients.append(item);
            return count;
        });
        const bar = element('div', 'vip-home-client-stats__bar');
        bar.setAttribute('aria-hidden', 'true');
        const footer = element('div', 'vip-home-client-stats__footer');
        const status = element('span', '', ukrainian ? 'Завантаження…' : 'Loading…');
        const credit = element('a', '', 'osu! changelog');
        credit.href = source;
        credit.target = '_blank';
        credit.rel = 'noopener noreferrer';
        footer.append(status, credit);
        root.append(element('h3', 'vip-home-client-stats__title', heading), clients, bar, footer);
        panel = root;
        target.append(root);

        const render = (snapshot) => {
            if (root !== panel || !root.isConnected) return;
            if (!snapshot) {
                status.textContent = ukrainian ? 'Дані недоступні' : 'Data unavailable';
                return;
            }
            const total = snapshot.stable + snapshot.lazer;
            [snapshot.stable, snapshot.lazer].forEach((count, index) => {
                const share = element('span', 'vip-home-client-stats__share', percent.format(count / total));
                totals[index].replaceChildren(number.format(count), ' ', share);
            });
            bar.style.setProperty('--vip-stable-share', `${snapshot.stable / total * 100}%`);
            const time = new Date(snapshot.timestamp * 1000);
            const timestamp = element('time');
            timestamp.dateTime = time.toISOString();
            updatePanelClock = () => {
                timestamp.textContent = globalThis.VipSettings.makeHomeClockFormatter(locale, clockZone)(time);
            };
            updatePanelClock();
            status.replaceChildren(timestamp);
        };

        try {
            chrome.runtime.sendMessage({ action: 'vipHomeClientStats' }, reply => {
                render(chrome.runtime.lastError ? null : reply?.value);
            });
        } catch (_) {
            render(null);
        }
    }

    function sync(target, showComparison, zone) {
        globalThis.VipHomeOnlineGraph.sync(target?.querySelector('.user-online-status__chart[data-chart-data]'), zone);
        const parent = showComparison ? target : null;
        const clockChanged = clockZone !== zone;
        clockZone = zone;
        if (panel?.isConnected && panel.parentElement === parent) {
            if (clockChanged) updatePanelClock?.();
            return;
        }
        panel?.remove();
        panel = null;
        updatePanelClock = null;
        if (parent) mount(parent);
    }

    globalThis.VipHomeClientStats = Object.freeze({ sync });
})();
