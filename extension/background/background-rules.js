// The review belongs to the current draft; accepting it never saves on its own.
(() => {
    'use strict';
    const copy = {
        ua: {
            hint: 'Не зберігайте шпалери в Discord або подібних сервісах із тимчасовими посиланнями: вони можуть перестати працювати. Використовуйте постійне пряме посилання або завантаження файлу.',
            title: 'Перед встановленням шпалер',
            intro: 'Ознайомтеся з правилами та правильно позначте NSFW-контент. Інші користувачі бачитимуть попередження перед його показом.',
            nsfw: 'Що вважається NSFW / еротичним контентом',
            items: ['Повна або відверта часткова оголеність: демонстрація статевих органів, сідниць або жіночих грудей.', 'Зображення статевого акту, мастурбації або інших дій відверто сексуального характеру.', 'Використання іграшок для дорослих або BDSM-атрибутики.', 'Надто відвертий, прозорий одяг чи білизна, що ледве приховує інтимні частини тіла.', 'Провокативні пози з навмисним акцентом на інтимних зонах.', 'Імітація сексуальних дій, навіть якщо всі учасники одягнені.', 'Деталізоване малювання анатомічних особливостей інтимних зон через одяг.', 'Зображення крові.'],
            forbidden: 'Категорично заборонено',
            bans: ['Будь-який NSFW-контент за участю осіб або персонажів, які не досягли 18 років.', 'Зображення надмірної жорстокості, крові, розчленування, реальних травм, сцени сексуального насильства або сексуальні сцени.'],
            marked: 'Поточне позначення: NSFW', safe: 'Поточне позначення: без NSFW',
            nsfwChoice: 'Позначити фон як NSFW (18+)',
            agree: 'Я ознайомився/-лася з правилами та перевірив/-ла позначення NSFW.',
            save: 'Підтвердити й зберегти', cancel: 'Повернутися до налаштувань',
        },
        en: {
            hint: 'Do not host wallpapers on Discord or similar services with temporary links: they may stop working. Use a permanent direct link or upload a file.',
            title: 'Before setting a wallpaper', intro: 'Read the rules and label NSFW content correctly. Other users will see a warning before viewing it.',
            nsfw: 'What counts as NSFW / erotic content',
            items: ['Full or explicit partial nudity showing genitals, buttocks or female breasts.', 'Sexual intercourse, masturbation or other explicit sexual acts.', 'Use of adult toys or BDSM equipment.', 'Extremely revealing or transparent clothing or underwear barely covering intimate parts.', 'Provocative poses deliberately focusing on intimate areas.', 'Imitation of sexual acts, even with fully clothed participants.', 'Detailed intimate anatomy visible through clothing.', 'Depictions of blood.'],
            forbidden: 'Strictly prohibited',
            bans: ['Any NSFW content involving people or characters under 18.', 'Extreme violence, blood, dismemberment, real injuries, sexual violence or sexual scenes.'],
            marked: 'Current label: NSFW', safe: 'Current label: no NSFW', agree: 'I have read the rules and checked the NSFW label.',
            nsfwChoice: 'Mark background as NSFW (18+)',
            save: 'Confirm and save', cancel: 'Back to settings',
        },
    };
    const words = lang => copy[['ua', 'uk'].includes(lang) ? 'ua' : 'en'];
    let pending = null;
    function setLanguage(lang) {
        const hint = document.getElementById('background-host-warning');
        if (hint) hint.textContent = words(lang).hint;
    }
    function review({ isNsfw, lang = 'en', chooseNsfw = false, previewUrl = '' }) {
        if (pending) return pending;
        let selectedNsfw = Boolean(isNsfw);
        const t = words(lang), dialog = document.createElement('dialog');
        dialog.id = 'background-rules-review';
        dialog.setAttribute('aria-labelledby', 'background-rules-title');
        dialog.tabIndex = -1;
        dialog.style.cssText = 'box-sizing:border-box;display:flex;flex-direction:column;width:calc(100vw - 20px);max-width:min(560px,calc(100vw - 20px));height:min(88vh,560px);max-height:calc(100vh - 20px);max-height:calc(100dvh - 20px);overflow:hidden;margin:auto;padding:0;background:#191c27;color:#f5f6fa;border:1px solid #737c99;border-radius:12px;font:13px/1.5 system-ui;';
        dialog.style.position = 'fixed'; dialog.style.inset = '0';
        const content = document.createElement('div');
        content.className = 'background-rules-review__content';
        content.style.cssText = 'box-sizing:border-box;flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;padding:16px 18px 10px;scrollbar-gutter:stable;';
        dialog.append(content);
        const add = (tag, text) => { const el = document.createElement(tag); el.textContent = text; content.append(el); return el; };
        add('h2', t.title).id = 'background-rules-title';
        add('p', t.intro);
        if (chooseNsfw && previewUrl) {
            const preview = document.createElement('img');
            preview.src = previewUrl; preview.alt = '';
            preview.style.cssText = 'display:block;width:100%;max-height:160px;object-fit:contain;border-radius:8px;margin:8px 0 12px;';
            content.append(preview);
        }
        add('h3', t.nsfw);
        const list = add('ul', '');
        t.items.forEach(text => { const li = document.createElement('li'); li.textContent = text; list.append(li); });
        add('h3', t.forbidden);
        const bans = add('ul', '');
        t.bans.forEach(text => { const li = document.createElement('li'); li.textContent = text; bans.append(li); });
        add('p', t.hint); const labelStatus = add('strong', selectedNsfw ? t.marked : t.safe);
        const footer = document.createElement('div');
        footer.className = 'background-rules-review__footer';
        footer.style.cssText = 'box-sizing:border-box;flex:0 0 auto;display:flex;flex-direction:column;gap:8px;padding:10px 14px max(10px,env(safe-area-inset-bottom));border-top:1px solid #34394b;background:#191c27;';
        dialog.append(footer);
        if (chooseNsfw) {
            const nsfwLabel = document.createElement('label');
            nsfwLabel.style.cssText = 'display:flex;gap:9px;align-items:center;font-size:12px;';
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox'; checkbox.id = 'background-rules-nsfw';
            checkbox.checked = selectedNsfw; checkbox.disabled = Boolean(isNsfw);
            checkbox.addEventListener('change', () => {
                selectedNsfw = checkbox.checked;
                labelStatus.textContent = selectedNsfw ? t.marked : t.safe;
            });
            nsfwLabel.append(checkbox,document.createTextNode(t.nsfwChoice));
            footer.append(nsfwLabel);
        }
        const label = document.createElement('label'); label.style.cssText = 'display:flex;gap:9px;align-items:flex-start;margin:0;font-size:12px;line-height:1.35;';
        const agree = document.createElement('input'); agree.type = 'checkbox'; agree.id = 'background-rules-agree';
        agree.style.cssText = 'flex:0 0 auto;margin:2px 0 0;';
        label.append(agree, document.createTextNode(t.agree));
        footer.append(label);
        const actions = document.createElement('div');
        actions.style.cssText = 'display:flex;gap:8px;';
        footer.append(actions);
        const cancel = document.createElement('button'), confirm = document.createElement('button');
        cancel.textContent = t.cancel; confirm.textContent = t.save;
        cancel.type = confirm.type = 'button'; confirm.disabled = true; confirm.id = 'background-rules-confirm';
        cancel.style.cssText = 'flex:1 1 50%;min-width:0;min-height:36px;padding:8px;border:1px solid #596078;border-radius:7px;background:#282d3b;color:#f5f6fa;font:inherit;cursor:pointer;';
        confirm.style.cssText = 'flex:1 1 50%;min-width:0;min-height:36px;padding:8px;border:0;border-radius:7px;background:#ffae00;color:#17120a;font:700 12px/1.25 system-ui;cursor:pointer;';
        confirm.style.opacity = '0.55';
        actions.append(cancel, confirm);
        agree.addEventListener('change', () => { confirm.disabled = !agree.checked; confirm.style.opacity = agree.checked ? '1' : '0.55'; });
        document.body.append(dialog);
        let settle;
        const cancelOnNavigation = () => settle(false);
        pending = new Promise(resolve => { settle = value => {
            document.removeEventListener('turbo:before-cache',cancelOnNavigation);
            dialog.close(); dialog.remove(); pending = null;
            resolve(chooseNsfw ? {accepted:value,isNsfw:selectedNsfw} : value);
        }; });
        document.addEventListener('turbo:before-cache',cancelOnNavigation,{once:true});
        confirm.addEventListener('click', () => { if (agree.checked) settle(true); });
        cancel.addEventListener('click', () => settle(false));
        dialog.addEventListener('cancel', event => { event.preventDefault(); settle(false); });
        dialog.showModal();
        // Native autofocus on the checkbox otherwise scrolls past the rules.
        dialog.focus({ preventScroll: true });
        content.scrollTop = 0;
        return pending;
    }
    globalThis.VipBackgroundRules = Object.freeze({ review, setLanguage });
    setLanguage('en');
})();
