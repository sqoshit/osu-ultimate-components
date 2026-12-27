// Both calculator views share the same inputs and PP engine.
globalThis.VipCalculatorView = Object.freeze({
    mount(modal, { set, bm, currentLang, onChange }) {
        modal.querySelector('.vip-pp-calc__head-actions').insertAdjacentHTML('afterbegin', `
                    <button type="button" class="vip-pp-calc__icons" data-action="icons" aria-pressed="false">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                            <rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/>
                            <rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>
                        </svg>
                    </button>
                    <button type="button" class="vip-pp-calc__view" data-action="view" aria-pressed="false">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M14 10v10"/></svg>
                    </button>
        `);
        const info = document.createElement('div');
        info.className = 'vip-pp-calc__map-info';
        for (const [tag, value] of [['strong', set.title], ['span', set.artist], ['small', [set.creator, bm.version].filter(Boolean).join(' · ')]]) {
            const line = document.createElement(tag);
            line.textContent = value || '';
            info.append(line);
        }
        modal.querySelector('.vip-pp-calc__drag-region').append(info);
        // Reuse the same buttons and values in both views.
        const order = ['HD','HR','DT','FL','FI','MR','NF','EZ','HT','SO'];
        for (const element of modal.querySelectorAll('.vip-pp-calc__matrix-mod, .vip-pp-calc__mod')) {
            const mod = element.dataset.mod || element.textContent.trim();
            if (mod !== "NM" && !order.includes(mod)) continue;
            element.classList.add('vip-pp-calc__symbol');
            if (element.matches('.vip-pp-calc__matrix-mod, .vip-pp-calc__matrix-hd')) {
                const label = document.createElement('span');
                label.className = 'vip-pp-calc__matrix-label';
                label.textContent = mod;
                element.replaceChildren(label);
            } else {
                element.style.setProperty('--scorecard-order', order.indexOf(mod));
            }
            element.setAttribute('aria-label',mod);
            const image = new Image();
            image.className = 'vip-pp-calc__glyph';
            image.alt = '';
            image.draggable = false;
            image.src = chrome.runtime.getURL('mod-icons/card-' + mod + '.png');
            element.append(image);
        }
        const iconButton = modal.querySelector('[data-action="icons"]');
        const iconLabels = {
            ua: ['Повернути класичні іконки калькулятора', 'Повернути нові іконки калькулятора'],
            en: ['Restore classic calculator icons', 'Restore new calculator icons'],
            de: ['Klassische Rechnersymbole verwenden', 'Neue Rechnersymbole verwenden'],
            pl: ['Przywróć klasyczne ikony kalkulatora', 'Przywróć nowe ikony kalkulatora'],
            ja: ['従来の計算機アイコンに戻す', '新しい計算機アイコンに戻す'],
            zh: ['恢复经典计算器图标', '恢复新版计算器图标'],
        };
        const setIcons = classic => {
            modal.classList.toggle('has-classic-icons', classic);
            iconButton.setAttribute('aria-pressed', String(classic));
            iconButton.title = (iconLabels[currentLang] || iconLabels.en)[Number(classic)];
            iconButton.setAttribute('aria-label', iconButton.title);
        };
        iconButton.addEventListener('click', () => {
            setIcons(!modal.classList.contains('has-classic-icons'));
            onChange();
        });
        const viewButton = modal.querySelector('[data-action="view"]');
        const viewLabels = {
            ua: ['Показати вигляд з обкладинкою', 'Показати класичний вигляд'],
            en: ['Show cover layout', 'Show classic layout'],
            de: ['Cover-Ansicht anzeigen', 'Klassische Ansicht anzeigen'],
            pl: ['Widok z okładką', 'Widok klasyczny'],
            ja: ['カバー表示に切り替え', 'クラシック表示に戻す'],
            zh: ['切换至封面布局', '切换至经典布局'],
        };
        const setView = scorecard => {
            modal.classList.toggle('is-scorecard', scorecard);
            viewButton.setAttribute('aria-pressed', String(!scorecard));
            const label = (viewLabels[currentLang] || viewLabels.en)[Number(scorecard)];
            viewButton.setAttribute('aria-label', label);
            viewButton.title = label;
        };
        viewButton.addEventListener('click', () => {
            setView(!modal.classList.contains('is-scorecard'));
            onChange();
        });
        return {
            get name() { return modal.classList.contains('is-scorecard') ? 'scorecard' : 'classic'; },
            get classicIcons() { return modal.classList.contains('has-classic-icons'); },
            restore(name, classicIcons = false) {
                setView(name !== 'classic');
                setIcons(classicIcons);
            },
        };
    },
});
