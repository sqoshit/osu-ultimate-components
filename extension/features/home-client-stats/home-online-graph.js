(() => {
    'use strict';

    if (globalThis.VipHomeOnlineGraph) return;

    // osu! sends indexed samples for its daily chart, with about ten minutes between points.
    const sampleInterval = 10 * 60_000;
    const edge = 3;
    let current = null;

    function readCounts(raw) {
        try {
            const points = JSON.parse(raw);
            if (!Array.isArray(points) || points.length > 1440) return [];
            const counts = points.map(point => Number(point?.y ?? NaN));
            return counts.every(count => Number.isSafeInteger(count) && count >= 0) ? counts : [];
        } catch (_) {
            return [];
        }
    }

    function mount(chart, counts, clockZone) {
        const locale = document.documentElement.lang || 'en';
        const label = globalThis.VipSettings?.normalizeLanguage(locale) === 'ua' ? 'Гравців онлайн' : 'Online users';
        const numbers = new Intl.NumberFormat(locale);
        let formatTime = globalThis.VipSettings.makeHomeClockFormatter(locale, clockZone);
        const min = Math.min(...counts);
        const max = Math.max(...counts);
        const last = counts.length - 1;
        const newest = Math.floor(Date.now() / sampleInterval) * sampleInterval;
        const controller = new AbortController();
        const options = { signal: controller.signal };

        const control = document.createElement('div');
        control.className = 'vip-home-online-graph';
        control.tabIndex = 0;
        control.setAttribute('role', 'slider');
        control.setAttribute('aria-label', label);
        control.setAttribute('aria-valuemin', '1');
        control.setAttribute('aria-valuemax', String(counts.length));
        control.setAttribute('data-turbo-temporary', '');
        const marker = document.createElement('div');
        marker.className = 'vip-home-online-graph__marker';
        marker.hidden = true;
        control.append(marker);

        const tooltip = document.createElement('div');
        tooltip.className = 'vip-home-online-graph__tooltip';
        tooltip.setAttribute('aria-hidden', 'true');
        tooltip.setAttribute('data-turbo-temporary', '');
        tooltip.hidden = true;
        const value = document.createElement('strong');
        const time = document.createElement('time');
        tooltip.append(label, value, time);
        chart.append(control);
        document.body.append(tooltip);

        let selected = last;
        function describe(index) {
            const stamp = new Date(newest - (last - index) * sampleInterval);
            const count = numbers.format(counts[index]);
            const when = `≈ ${formatTime(stamp)}`;
            control.setAttribute('aria-valuenow', String(index + 1));
            control.setAttribute('aria-valuetext', `${count}, ${when}`);
            value.textContent = count;
            time.dateTime = stamp.toISOString();
            time.textContent = when;
        }
        describe(selected);

        function show(index, box = chart.getBoundingClientRect()) {
            if (selected !== index) {
                selected = index;
                describe(index);
            }
            const x = last ? index / last * (box.width - edge) : (box.width - edge) / 2;
            const y = max === min ? box.height / 2 : edge + (max - counts[index]) / (max - min) * (box.height - edge * 2);
            marker.style.left = `${x}px`;
            marker.style.setProperty('--vip-online-point-y', `${y}px`);
            tooltip.style.setProperty('--vip-online-tip-x', `${box.left + x}px`);
            const above = box.top >= 84;
            tooltip.style.top = `${above ? box.top - 7 : box.bottom + 7}px`;
            tooltip.classList.toggle('vip-home-online-graph__tooltip--above', above);
            marker.hidden = false;
            tooltip.hidden = false;
        }

        function hide() {
            marker.hidden = true;
            tooltip.hidden = true;
        }

        function pointer(event) {
            const box = chart.getBoundingClientRect();
            const fraction = (event.clientX - box.left) / Math.max(1, box.width - edge);
            show(Math.max(0, Math.min(last, Math.round(fraction * last))), box);
        }

        control.addEventListener('pointermove', pointer, { ...options, passive: true });
        control.addEventListener('pointerdown', pointer, { ...options, passive: true });
        control.addEventListener('pointerleave', event => {
            if (event.pointerType !== 'touch') hide();
        }, options);
        control.addEventListener('pointercancel', hide, options);
        control.addEventListener('focus', () => show(selected), options);
        control.addEventListener('blur', hide, options);
        control.addEventListener('keydown', event => {
            const next = { ArrowLeft: selected - 1, ArrowDown: selected - 1,
                ArrowRight: selected + 1, ArrowUp: selected + 1, Home: 0, End: last };
            if (event.key === 'Escape') { hide(); return; }
            if (!Object.hasOwn(next, event.key)) return;
            event.preventDefault();
            show(Math.max(0, Math.min(last, next[event.key])));
        }, options);
        document.addEventListener('pointerdown', event => {
            if (!control.contains(event.target)) hide();
        }, { ...options, capture: true, passive: true });
        window.addEventListener('resize', hide, options);
        window.addEventListener('scroll', hide, { ...options, capture: true, passive: true });

        return {
            updateClock(zone) {
                formatTime = globalThis.VipSettings.makeHomeClockFormatter(locale, zone);
                describe(selected);
            },
            dispose() {
                controller.abort();
                control.remove();
                tooltip.remove();
            },
        };
    }

    function sync(chart, clockZone) {
        const raw = chart?.dataset.chartData;
        if (current && current.chart === chart && current.raw === raw) {
            if (current.clockZone !== clockZone) {
                current.clockZone = clockZone;
                current.updateClock?.(clockZone);
            }
            return;
        }
        current?.dispose?.();
        current = null;
        if (!chart || !raw) return;
        const counts = readCounts(raw);
        current = { chart, raw, clockZone, ...(counts.length ? mount(chart, counts, clockZone) : {}) };
    }

    globalThis.VipHomeOnlineGraph = Object.freeze({ sync });
})();
