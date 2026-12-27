// Use the site's numbered links so filters and section anchors survive a jump.
(() => {
    'use strict';
    const listSelector = '.pagination-v2__col--pages';
    const dotsSelector = 'span.pagination-v2__link:not(.pagination-v2__link--active, .pagination-v2__link--disabled, [aria-disabled="true"])';
    const fieldSelector = '.vip-page-jump';

    function pageRange(list) {
        const pages = list.querySelectorAll('.pagination-v2__link');
        const max = Number(pages[pages.length - 1]?.textContent.trim());
        if (!Number.isSafeInteger(max) || max < 2) return;
        for (const link of list.querySelectorAll('a.pagination-v2__link[href]')) {
            const url = new URL(link.href);
            if (url.origin === location.origin && url.searchParams.get('page') === link.textContent.trim()) {
                return { max, url };
            }
        }
    }

    function prepare(list) {
        const dots = [...list.querySelectorAll(dotsSelector)].filter(node => /^(?:\.\.\.|…)$/.test(node.textContent.trim()));
        if (!dots.length) return;
        const range = pageRange(list);
        if (!range) return;
        const lang = document.documentElement.lang.split('-')[0];
        const label = ({uk: 'Номер сторінки', ru: 'Номер страницы'})[lang] || 'Page number';
        for (const node of dots) {
            if (node.querySelector(fieldSelector)) continue;
            const field = document.createElement('input');
            field.className = 'vip-page-jump';
            field.type = 'text';
            field.inputMode = 'numeric';
            field.enterKeyHint = 'go';
            field.autocomplete = 'off';
            field.setAttribute('aria-label', label + ' (1–' + range.max + ')');
            // Keep the original text to size the control identically in every theme.
            node.append(field);
        }
    }

    const scan = () => document.querySelectorAll(listSelector).forEach(prepare);
    document.addEventListener('turbo:render', scan);
    document.addEventListener('turbo:load', scan);
    scan();

    // Also cover pagination inserted after the initial render without observing the whole page.
    document.addEventListener('click', event => {
        const dots = event.target.closest?.(dotsSelector);
        if (!dots || event.target.matches(fieldSelector)) return;
        const list = dots.closest(listSelector);
        if (!list) return;
        prepare(list);
        dots.querySelector(fieldSelector)?.focus();
    });

    document.addEventListener('focusout', event => {
        if (event.target.matches?.(fieldSelector)) {
            event.target.value = '';
            event.target.setCustomValidity('');
        }
    });
    document.addEventListener('input', event => {
        if (event.target.matches?.(fieldSelector)) event.target.setCustomValidity('');
    });
    document.addEventListener('keydown', event => {
        const field = event.target;
        if (!field.matches?.(fieldSelector) || event.isComposing) return;
        if (event.key !== 'Enter' && event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        const value = field.value.trim();
        if (event.key === 'Escape' || !value) return field.blur();
        const list = field.closest(listSelector);
        const range = pageRange(list);
        if (!range) return field.blur();
        const page = Number(value);
        if (!/^\d+$/.test(value) || page < 1 || page > range.max) {
            field.setCustomValidity('1–' + range.max);
            field.reportValidity();
            field.select();
            return;
        }
        field.blur();
        if (page === Number(list.querySelector('.pagination-v2__link--active')?.textContent)) return;
        range.url.searchParams.set('page', String(page));
        // A connected link lets Turbo handle navigation just like the adjacent buttons.
        const link = document.createElement('a');
        link.href = range.url.href;
        link.hidden = true;
        field.after(link);
        link.click();
        link.remove();
    }, true);
})();
