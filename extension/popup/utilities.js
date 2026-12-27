import { currentLang, translations } from '../shared/settings/strings.js';
import { isHalloweenEventActive } from '../shared/settings/session.js';
import {
    UTILS_SECTIONS, readUtilFlagFromOsu, writeUtilFlagToOsu,
    renderPpSystemControl, renderHomeClockControl, createUtilityRow,
} from '../shared/settings/utilities.js';
const modalUtils = document.getElementById('modal-utils');
const utilsListEl = document.getElementById('utils-list');
const UTILS_SECTION_COLLAPSED_KEY = 'oep-utils-collapsed-sections';
const readCollapsedSections = () => {
    try {
        const raw = localStorage.getItem(UTILS_SECTION_COLLAPSED_KEY);
        if (!raw) return new Set();
        const arr = JSON.parse(raw);
        return new Set(Array.isArray(arr) ? arr : []);
    } catch (e) { return new Set(); }
};
const writeCollapsedSections = (set) => {
    try { localStorage.setItem(UTILS_SECTION_COLLAPSED_KEY, JSON.stringify([...set])); } catch (e) {}
};

let utilsRenderGeneration = 0;
const renderUtilsList = async (halloweenActive = false, checkEvent = true) => {
    const generation = ++utilsRenderGeneration;
    const t = translations[currentLang] || translations.en;
    const fragment=document.createDocumentFragment();
    const eventStatus = checkEvent ? isHalloweenEventActive() : Promise.resolve(halloweenActive);
    fragment.append(await renderPpSystemControl(t));
    if (generation !== utilsRenderGeneration) return false;
    const collapsed = readCollapsedSections();
    const visibleSections = globalThis.VipSettings.visibleUtilitySectionsForEvent(halloweenActive, UTILS_SECTIONS);
    for (const section of visibleSections) {
        if (!section.items || !section.items.length) continue;

        const isCollapsed = collapsed.has(section.titleKey);
        const sectionCard = document.createElement('section');
        sectionCard.className = 'utils-section';
        const header = document.createElement('div');
        header.className = 'utils-section-heading';
        header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;color:#ff66aa;font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;margin:6px 2px 4px;border-bottom:1px solid rgba(255,102,170,0.25);padding:0 4px 4px;cursor:pointer;user-select:none;';
        const headerLabel = document.createElement('span');
        const headingText = t[section.titleKey] || translations.en[section.titleKey] || section.titleFallback;
        headerLabel.textContent = headingText;
        const headerArrow = document.createElement('span');
        headerArrow.textContent = isCollapsed ? '▶' : '▼';
        headerArrow.className = 'utils-section-arrow';
        headerArrow.setAttribute('aria-hidden','true');
        headerArrow.style.cssText = 'font-size:9px;line-height:1;transition:transform 0.18s ease;color:rgba(255,102,170,0.85);';
        header.appendChild(headerLabel);
        header.appendChild(headerArrow);
        sectionCard.appendChild(header);

        const sectionBody = document.createElement('div');
        sectionBody.className = 'utils-section-body';
        sectionBody.style.cssText = 'display:flex;flex-direction:column;gap:8px;' + (isCollapsed ? 'display:none;' : '');
        sectionCard.appendChild(sectionBody);
        fragment.append(sectionCard);

        header.addEventListener('click', () => {
            const next = readCollapsedSections();
            const nowCollapsed = !sectionBody.style.display || sectionBody.style.display !== 'none';
            if (nowCollapsed) {
                next.add(section.titleKey);
                sectionBody.style.display = 'none';
                headerArrow.textContent = '▶';
            } else {
                next.delete(section.titleKey);
                sectionBody.style.display = 'flex';
                headerArrow.textContent = '▼';
            }
            writeCollapsedSections(next);
        });

        for (const u of section.items) {
            if (u.siteOnly) continue;
            const cur = await readUtilFlagFromOsu(u.id, u.defaultOn);
            if (generation !== utilsRenderGeneration) return false;
            // Reconcile the visible page with the persisted value even when
            // the switch was already OFF before this popup was opened.
            if (u.id === 'oep-util-top-bg') {
                writeUtilFlagToOsu(u.id, cur);
            }
            const { row, sw, cb, slider } = createUtilityRow(u, t, cur);
            const knob = document.createElement('span');
            slider.appendChild(knob);
            cb.addEventListener('change', () => {
                const on = cb.checked;
                writeUtilFlagToOsu(u.id, on);
            });

            row.appendChild(sw);
            sectionBody.appendChild(row);
        }
        if (section.titleKey === 'utilSectionHome') {
            const clockControl = await renderHomeClockControl(t);
            if (generation !== utilsRenderGeneration) return false;
            sectionBody.append(clockControl);
        }
    }
    if (generation !== utilsRenderGeneration) return false;
    utilsListEl.replaceChildren(fragment);
    if (checkEvent) {
        void eventStatus.then(active => {
            if (active && generation === utilsRenderGeneration && modalUtils.style.display === 'flex') {
                void renderUtilsList(true, false);
            }
        });
    }
    return true;
};
export function mountUtilities() {
    document.getElementById('btn-utils').addEventListener('click', async () => {
        if (!await renderUtilsList()) return;
        modalUtils.style.display = 'flex';
        modalUtils.scrollTop = 0;
    });
    document.getElementById('close-utils').addEventListener('click', () => {
        utilsRenderGeneration++;
        modalUtils.style.display = 'none';
    });
    return () => { if (modalUtils.style.display === 'flex') void renderUtilsList(); };
}
