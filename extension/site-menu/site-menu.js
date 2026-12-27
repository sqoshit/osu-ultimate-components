import { currentLang, translations } from '../shared/settings/strings.js';
import { mountAccountControls } from '../shared/settings/account-controls.js';
import { mountProfileForm } from '../shared/settings/profile-form.js';
import { mountMessages } from '../shared/settings/messages.js';
import { mountPresetBackgroundGallery } from '../shared/settings/gallery.js';
import { account, power } from '../shared/settings/session.js';
import { mountBackgroundFiles, isDirectBgUrl, isVideoBgUrl, validateBgUrlField } from '../shared/settings/background-files.js';
import {
    waitBounded, primeSiteUtilities, 
    settingIcon, sectionIcon, renderUtilsList, openUtilsModal, closeUtilsModal, cancelRender,
} from './utilities.js';

const params = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const container = document.querySelector('.glass-container');
const right = container.querySelector('.site-settings');
const utils = $('modal-utils');
const layoutButton = $('site-layout');
let wide = localStorage.getItem('vip-site-menu-layout') !== 'narrow';
const layoutNames = {
    ua:['Розгорнути','Згорнути'], en:['Expand','Collapse'], de:['Erweitern','Einklappen'],
    pl:['Rozwiń','Zwiń'], ja:['展開','折りたたむ'], zh:['展开','收起'],
};
function updateLayoutButton() {
    const names = layoutNames[currentLang] || layoutNames.en;
    const action = names[Number(wide)];
    layoutButton.title = action;
    layoutButton.setAttribute('aria-label',layoutButton.title);
    layoutButton.setAttribute('aria-expanded',String(wide));
}
layoutButton.addEventListener('click',()=>{
    wide = !wide;
    localStorage.setItem('vip-site-menu-layout',wide ? 'wide' : 'narrow');
    updateLayoutButton();
    window.parent.postMessage({source:'VIP_OSU_SITE_MENU',type:'site-menu-layout',wide},'https://osu.ppy.sh');
});
const dashboardScroll = container.querySelector('.content');
let dashboardOffset = 0;
const autoStatus = right.querySelector('.site-autosave-status');
const text = {
    en: ['Bug report','Notifications','News','Profile background','Choose photo','Background gallery','Local background','Only visible to you','Settings','Profile page','Beatmap page','Add-ons','Other','Close menu','Back','Appearance','Other profiles','Random background for profiles without a custom background','Junior developer:'],
    ua: ['Баг-репорт','Сповіщення','Новини','Фон профілю','Вибрати фото','Галерея фонів','Локальний фон','Видно тільки вам','Налаштування','Сторінка профілю','Сторінка бітмап','Додатки','Інше','Закрити меню','Назад','Зовнішній вигляд','Чужі профілі','Випадковий фон для профілів, у яких не встановлено власний фон','Молодший розробник:'],
    ja: ['バグ報告','通知','ニュース','プロフィール背景','画像を選択','背景ギャラリー','ローカル背景','自分だけに表示','設定','プロフィールページ','ビートマップページ','追加機能','その他','閉じる','戻る','外観','他のユーザーのプロフィール','背景が未設定のプロフィールにランダムな背景を表示','ジュニア開発者:'],
    de: ['Bug melden','Mitteilungen','News','Profilhintergrund','Foto auswählen','Hintergrundgalerie','Lokaler Hintergrund','Nur für dich sichtbar','Einstellungen','Profilseite','Beatmap-Seite','Erweiterungen','Sonstiges','Menü schließen','Zurück','Darstellung','Andere Profile','Zufälliger Hintergrund für Profile ohne eigenen Hintergrund','Juniorentwickler:'],
    zh: ['错误报告','通知','新闻','个人资料背景','选择图片','背景图库','本地背景','仅自己可见','设置','个人资料页面','谱面页面','附加功能','其他','关闭菜单','返回','外观','他人的个人资料','为未设置自定义背景的个人资料显示随机背景','初级开发者:'],
    pl: ['Zgłoś błąd','Powiadomienia','Nowości','Tło profilu','Wybierz zdjęcie','Galeria teł','Tło lokalne','Widoczne tylko dla Ciebie','Ustawienia','Strona profilu','Strona beatmap','Dodatki','Inne','Zamknij menu','Wstecz','Wygląd','Profile innych graczy','Losowe tło dla profili bez własnego tła','Młodszy programista:'],
};
const t = i => (text[currentLang] || text.en)[i];
const make = (tag, cls, parent) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (parent) parent.append(el);
    return el;
};
const localized = [];
const label = (el, index) => { localized.push([el,index]); el.textContent = t(index); return el; };
const icons = {
    upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 15v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5"/>',
    report:'<path d="M9 9h6v7a3 3 0 0 1-6 0V9Zm1-4 2-2 2 2M4 10h5m6 0h5M4 16h5m6 0h5M6 5l3 4m9-4-3 4"/>',
    bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
    news:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/>',
    profile:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/>',
    beatmap:'<circle cx="12" cy="12" r="9"/><path d="M9.5 10 12.5 7.5V16.5"/>',
    other:'<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
    folder:'<path d="M3 6h7l2 2h9v11H3z"/>',
    arrow:'<path d="m9 18 6-6-6-6"/>',
};
const icon = (name) => {
    const el = make('span','site-icon');
    el.setAttribute('aria-hidden','true');
    el.innerHTML = name==='addons' ? globalThis.VipSettings.utilityIcons.ppCalculator.svg : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';
    return el;
};
const navButtons = [['bug',0,'report'],['notifications',1,'bell'],['news',2,'news']];
navButtons.forEach(([key,index,glyph]) => {
    const el = $('site-nav-'+key);
    const copy = label(make('span','site-nav-copy'),index);
    const badge = key === 'notifications' ? $('notification-count') : key === 'news' ? $('news-new-badge') : null;
    el.replaceChildren(icon(glyph),copy);
    if (badge) el.append(badge);

});
const close = $('site-close');
close.addEventListener('click',() => void closeDashboard());
label($('site-online-heading'),3);
label($('site-local-heading'),6);
label($('site-local-note'),7);
label($('site-settings-heading'),8);
label($('lbl-junior-dev'),18);
const onlineButton = $('btn-bg-upload');
onlineButton.querySelector('.bg-upload-btn__icon').replaceWith(icon('upload'));
onlineButton.append(label(make('span','site-upload-label'),4));
const publicPreview = container.querySelector('.site-public-preview');
const urlField = $('input-url');
const directLinkLabel = container.querySelector('.site-direct-link-label');
const hostWarning = $('background-host-warning');
let previewGeneration=0, publicPreviewReady=Promise.resolve();
function renderPublicPreview() {
    const url = String(form.snapshot?.image_url || '').trim();
    if (publicPreview.dataset.url === url) return publicPreviewReady;
    publicPreview.dataset.url = url;
    const generation=++previewGeneration;
    if (!url || !isDirectBgUrl(url)) { publicPreview.replaceChildren(); return publicPreviewReady=Promise.resolve(); }
    const media = make(isVideoBgUrl(url) ? 'video' : 'img','site-public-media');
    media.setAttribute('aria-hidden','true');
    if (media.tagName === 'VIDEO') {
        media.muted = true; media.loop = true; media.autoplay = true; media.playsInline = true;
    } else { media.alt = ''; media.referrerPolicy = 'no-referrer'; }
    publicPreviewReady=new Promise(resolve=>{
        const finish=ok=>{
            if(generation===previewGeneration){if(ok)publicPreview.replaceChildren(media);else publicPreview.replaceChildren();}
            resolve();
        };
        media.addEventListener(media.tagName==='VIDEO'?'loadeddata':'load',()=>finish(true),{once:true});
        media.addEventListener('error',()=>finish(false),{once:true});
        media.src=url;
    });
    return publicPreviewReady;
}
const galleryButton = $('site-gallery-button');
const galleryCopy = label(make('span'),5);
galleryButton.replaceChildren(icon('folder'),galleryCopy,icon('arrow'));
$('btn-local-bg').prepend(icon('upload'));
const localClear = $('btn-local-bg-clear');
localClear.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15"/></svg>';
const extra = utils.querySelector('.site-category-extras');
const appearance = extra.querySelector('.site-appearance');
for (const input of document.querySelectorAll('#modal-utils .toggle-row input[type="checkbox"]')) {
    input.closest('.toggle-row').prepend(settingIcon(input.id));
}
$('site-appearance-title').append(sectionIcon('appearance'),label(make('span'),15));
$('site-other-profiles-title').append(sectionIcon('otherProfiles'),label(make('span'),16));
label($('lbl-toggle-random-profile-bg'),17);

const categories = [['profile',9],['beatmap',10],['addons',11],['other',12]];
let activeCategory = '', categoryRevision=0, parentRequestId=0;
const pendingRequests=new Map();
window.addEventListener('message',event=>{
    if(event.origin!=='https://osu.ppy.sh'||event.source!==window.parent||event.data?.source!=='VIP_OSU_SITE'||event.data.type!=='site-menu-response')return;
    pendingRequests.get(event.data.requestId)?.(event.data.result);
});
function askParent(type,detail={},timeout=500){
    const requestId=++parentRequestId;
    let timer;
    return new Promise(resolve=>{
        const done=result=>{clearTimeout(timer);pendingRequests.delete(requestId);resolve(result);};
        pendingRequests.set(requestId,done);
        timer=setTimeout(()=>done(null),timeout);
        window.parent.postMessage({source:'VIP_OSU_SITE_MENU',type,requestId,...detail},'https://osu.ppy.sh');
    });
}
async function waitForAppearance(){
    await waitBounded(form.appearanceReady,700);
    if(form.snapshot || session.loginStatus==='offline' || power.paused)return;
    let onReady;
    const ready=new Promise(resolve=>{onReady=resolve;document.addEventListener('vip-site-profile-ready',onReady,{once:true});});
    await waitBounded(Promise.race([ready,session.checkStatus()]),1200);
    document.removeEventListener('vip-site-profile-ready',onReady);
}
const visitPage = $('site-visit-page');
const visitStatus = $('site-visit-status');
const visitText = {
    ua: ['Перейти на мій профіль', 'Перейти до бітмап', 'Ти вже на цій сторінці.', 'Увійди в osu!, щоб відкрити свій профіль.', 'Не вдалося перейти. Спробуй ще раз.'],
    en: ['Go to my profile', 'Go to beatmaps', 'You are already on this page.', 'Sign in to osu! to open your profile.', 'Could not open the page. Try again.'],
    de: ['Zu meinem Profil', 'Zu den Beatmaps', 'Du bist schon auf dieser Seite.', 'Melde dich bei osu! an, um dein Profil zu öffnen.', 'Seite konnte nicht geöffnet werden. Versuche es erneut.'],
    pl: ['Przejdź do mojego profilu', 'Przejdź do beatmap', 'Jesteś już na tej stronie.', 'Zaloguj się do osu!, aby otworzyć swój profil.', 'Nie udało się otworzyć strony. Spróbuj ponownie.'],
    ja: ['自分のプロフィールに移動', 'ビートマップに移動', 'すでにこのページを開いています。', 'プロフィールを開くには osu! にログインしてください。', 'ページを開けませんでした。もう一度お試しください。'],
    zh: ['前往我的个人资料', '前往谱面列表', '你已在此页面。', '请登录 osu! 以打开你的个人资料。', '无法打开页面，请重试。'],
};
function updateVisitButton() {
    const profile = activeCategory === 'profile';
    visitPage.parentElement.hidden = !profile && activeCategory !== 'beatmap';
    visitPage.querySelector('span').textContent = (visitText[currentLang] || visitText.en)[profile ? 0 : 1];
    visitStatus.hidden = true;
}

async function openCategory(category) {
    const revision=++categoryRevision;
    cancelRender();
    // Read data while the dashboard is still visible, not after switching.
    if (category !== 'gallery') await primeSiteUtilities();
    if(revision!==categoryRevision||closing)return false;
    if (!activeCategory) dashboardOffset = dashboardScroll.scrollTop;
    activeCategory = category;
    document.body.dataset.siteCategory = category;
    const isGallery = category === 'gallery';
    $('site-utils-category-icon').replaceChildren(icon(isGallery ? 'folder' : category));
    $('utils-list').hidden = isGallery;
    $('site-gallery').hidden = !isGallery;
    extra.hidden = category !== 'profile';
    if (category === 'profile') appearance.append(autoStatus);
    updateLabels();
    const opened = await openUtilsModal();
    if (opened && isGallery) {
        back.focus({preventScroll:true});
        await gallery.loadCatalog();
    }
    return opened;
}
categories.forEach(([category,index]) => {
    const tile = $('site-tile-'+category);
    const copy = label(make('span','site-tile-label'),index);
    tile.replaceChildren(icon(category),copy,icon('arrow'));
    tile.addEventListener('click',()=>void openCategory(category));
});
const back = $('close-utils');
function resetCategory() {
    categoryRevision++;
    cancelRender();
    right.append(autoStatus);
    activeCategory = '';
    delete document.body.dataset.siteCategory;
}
back.addEventListener('click', () => {
    if (gallery.busy) return;
    returnToMenu();
});
function returnToMenu() {
    const tile = activeCategory === 'gallery' ? galleryButton : $('site-tile-' + activeCategory);
    closeUtilsModal();
    resetCategory();
    dashboardScroll.scrollTop = dashboardOffset;
    tile?.focus({preventScroll:true});
}
let menuScrollFrame=0;
utils.addEventListener('scroll',()=>{
    if(!activeCategory||menuScrollFrame)return;
    menuScrollFrame=requestAnimationFrame(()=>{
        menuScrollFrame=0;
        if(activeCategory)window.parent.postMessage({source:'VIP_OSU_SITE_MENU',type:'site-utility-menu-scroll',category:activeCategory,scroll:utils.scrollTop},'https://osu.ppy.sh');
    });
},{passive:true});

// The iframe moves with the pointer. Screen deltas are in desktop units,
// while the parent positions the panel in zoomed CSS pixels.
const dragHeading=container.querySelector('.header');
let headingDrag=null, dragSequence=0, pageZoom=1;
async function refreshPageZoom() {
    try {
        const zoom = await chrome.tabs.getZoom();
        if (Number.isFinite(zoom) && zoom > 0) pageZoom = zoom;
    } catch { /* The active tab may no longer be available. */ }
}
refreshPageZoom();
window.addEventListener('resize',refreshPageZoom);
dragHeading.addEventListener('pointerenter',refreshPageZoom);
const sendDrag=(type,drag,event)=>window.parent.postMessage({
    source:'VIP_OSU_SITE_MENU',type,id:drag.id,
    x:event?.screenX / drag.zoom,y:event?.screenY / drag.zoom,
},'https://osu.ppy.sh');
const endDrag=event=>{
    if(!headingDrag||(event?.pointerId!=null&&event.pointerId!==headingDrag.pointerId))return;
    const drag=headingDrag;headingDrag=null;
    document.body.classList.remove('site-panel-dragging');
    if(event?.type==='pointerup')sendDrag('site-panel-drag-move',drag,event);
    if(event?.type!=='site-panel-drag-stop')sendDrag('site-panel-drag-end',drag,event);
    // Pointerup and pointercancel release capture automatically.
    if (!event?.pointerId && dragHeading.hasPointerCapture(drag.pointerId)) {
        try { dragHeading.releasePointerCapture(drag.pointerId); } catch {}
    }
};
dragHeading.addEventListener('pointerdown',event=>{
    if(event.button!==0||!event.isPrimary||
        event.target.closest('button,[role="button"],input,select,a,.site-language'))return;
    if(headingDrag)endDrag();
    event.preventDefault();
    headingDrag={id:++dragSequence,pointerId:event.pointerId,zoom:pageZoom};
    dragHeading.setPointerCapture(event.pointerId);
    document.body.classList.add('site-panel-dragging');
    sendDrag('site-panel-drag-start',headingDrag,event);
});
dragHeading.addEventListener('pointermove',event=>{
    if(headingDrag&&headingDrag.pointerId===event.pointerId){
        if(event.pointerType==='mouse'&&!(event.buttons&1)){endDrag(event);return;}
        sendDrag('site-panel-drag-move',headingDrag,event);
    }
});
for(const type of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(type,endDrag,true);
window.addEventListener('blur',()=>endDrag());

const messages = mountMessages({
    bugButton: $('site-nav-bug'),
    newsButton: $('site-nav-news'),
    notificationsButton: $('site-nav-notifications'),
});
const files = mountBackgroundFiles({
    uploadHint: () => currentLang === 'ua'
        ? 'Файл завантажено. Підтвердьте правила встановлення фону.'
        : 'File uploaded. Confirm the background rules.',
});
const form = mountProfileForm({
    draftOwner: 'site-menu',
    canEdit: () => Boolean(account.loggedIn && form.snapshot),
    onDirtyChange(dirty) {
        if (dirty) scheduleSave(document.activeElement === urlField ? 1100 : 650);
    },
    onProfileReady() {
        renderPublicPreview();
        syncProfileControls();
        document.dispatchEvent(new Event('vip-site-profile-ready'));
        if (form.dirty && !autoRun) { lastAttempt = -1; scheduleSave(150); }
    },
});
const gallery = mountPresetBackgroundGallery(galleryButton, container, {
    page: {
        element: $('site-gallery'),
        open: () => openCategory('gallery'),
        onApplied: () => { if (activeCategory === 'gallery') returnToMenu(); },
    },
    apply: form.applyPresetBackground, canSave: () => Boolean(!form.saving && account.loggedIn && form.snapshot), setLabel: false,
});
function updateLabels() {
    updateLayoutButton();
    updateVisitButton();
    localized.forEach(([el,index]) => {el.textContent = t(index);});
    for (const button of [close, $('close-bug'), $('close-notifications'), $('close-support')]) {
        button.setAttribute('aria-label',t(13));
        button.title=t(13);
    }
    for (const label of appearance.querySelectorAll('.slider-row > label')) {
        const name = label.textContent;
        if (name === name.toUpperCase()) label.textContent = name.charAt(0) + name.slice(1).toLowerCase();
    }
    gallery.updateLabels();
    back.setAttribute('aria-label',t(14));
    back.title=t(14);
    if (activeCategory) $('lbl-utils-title').textContent=activeCategory === 'gallery' ? t(5) : t(categories.find(([key])=>key===activeCategory)[1]);
    const languageLabels = {en:'Language',ua:'Мова',ja:'言語',de:'Sprache',zh:'语言',pl:'Język'};
    $('lang-select').setAttribute('aria-label',languageLabels[currentLang] || languageLabels.en);
    const directLinkNames = {en:'Direct link',ua:'Пряме посилання',ja:'直接リンク',de:'Direktlink',zh:'直接链接',pl:'Link bezpośredni'};
    directLinkLabel.textContent = directLinkNames[currentLang] || directLinkNames.en;
    urlField.placeholder = 'https://…';
    urlField.setAttribute('aria-label',directLinkLabel.textContent);
    urlField.title=hostWarning.textContent;
    renderAutoStatus();
}
document.addEventListener('keydown',event => {
    if (event.key !== 'Escape' || event.defaultPrevented || document.body.classList.contains('bg-crop-open') || gallery.busy || document.getElementById('background-rules-review')?.open) return;
    // Escape dismisses the native picker before it can dismiss the settings.
    if (CSS.supports('selector(select:open)') && document.querySelector('select:open')) return;
    if (activeCategory) { event.preventDefault(); back.click(); return; }
    const opened = [...container.querySelectorAll('.settings-modal')].find(el => el.style.display === 'flex');
    if (opened) opened.querySelector('.close-btn')?.click();
    else close.click();
});
// Local-only controls, utility switches and language already persist immediately.
// Queue just the server-backed settings; serialize saves and coalesce input events.
let autoTimer=0, autoRun=null, lastAttempt=-1, autoState='', closing=false;
function renderAutoStatus() {
    const ua=currentLang==='ua';
    const messages={
        waiting:ua?'Очікування з’єднання з профілем…':'Waiting for profile…',
        saving:ua?'Збереження…':'Saving…',
        error:ua?'Не вдалося автоматично зберегти зміни.':'Could not save changes automatically.',
        invalid:ua?'Перевірте пряме посилання.':'Check the direct link.',
        cancelled:ua?'Зміни фону не підтверджено.':'Background change not confirmed.',
    };
    autoStatus.hidden=!autoState;
    autoStatus.textContent=messages[autoState] || '';
    autoStatus.dataset.state=autoState;
}
function setAutoState(state) {
    autoState=state; renderAutoStatus();
}
function scheduleSave(delay=650) {
    clearTimeout(autoTimer);
    if(!form.dirty || closing)return;
    autoTimer=setTimeout(()=>void flushAutoSave(),delay);
}
async function flushAutoSave({force=false}={}) {
    clearTimeout(autoTimer);
    if(autoRun) {
        await autoRun;
        if(form.dirty && form.revision!==lastAttempt)return flushAutoSave({force});
        return !form.dirty;
    }
    if(!form.dirty)return true;
    if(!force && form.revision===lastAttempt)return false;
    if(!form.snapshot || !account.loggedIn || power.paused) {
        setAutoState('waiting'); return false;
    }
    if(onlineButton.disabled && !document.getElementById('background-rules-review')?.open) {
        scheduleSave(500); return false;
    }
    // While typing an incomplete URL, keep it in the form without transmitting.
    if(!validateBgUrlField(false)){setAutoState('invalid');return false;}
    lastAttempt=form.revision;
    setAutoState('saving');
    autoRun=form.save({automatic:true}).catch(()=> 'error');
    const outcome=await autoRun;
    autoRun=null;
    if(outcome==='changed' || (outcome==='saved' && form.dirty)) {
        scheduleSave(120);
    } else if(outcome==='saved')setAutoState('');
    else if(outcome==='cancelled')setAutoState('cancelled');
    else if(outcome==='invalid')setAutoState('invalid');
    else if(outcome==='not-ready')setAutoState('waiting');
    else if(outcome==='busy'){lastAttempt=-1;scheduleSave(350);}
    else setAutoState('error');
    return !form.dirty;
}
visitPage.addEventListener('click', async () => {
    const category = activeCategory, revision = categoryRevision;
    if (closing || !['profile','beatmap'].includes(category)) return;
    const current = () => !closing && category === activeCategory && revision === categoryRevision;
    const visit = () => askParent('site-open-category-page', {
        category, scroll:utils.scrollTop, userId:account.loggedIn ? account.userId : null,
    }, 1500);
    visitPage.disabled = true;
    visitStatus.hidden = true;
    try {
        if (form.dirty && !await flushAutoSave({force:true})) return;
        if (!current()) return;
        let result = await visit();
        if (result === 'unknown' && category === 'profile' && !account.userId) {
            await waitForAppearance();
            if (current() && account.userId) result = await visit();
        }
        if (!current() || result === 'navigating') return;
        const words = visitText[currentLang] || visitText.en;
        visitStatus.textContent = words[result === 'stay' ? 2 : result === 'unknown' ? 3 : 4];
        visitStatus.hidden = false;
    } finally {
        visitPage.disabled = false;
    }
});
document.addEventListener('vip-site-show-setting', async event => {
    const category = activeCategory, key = event.detail?.key;
    if (!category || closing || !Object.hasOwn(globalThis.VipSettings.utilityPageTargets, key)) return;
    if (form.dirty && !await flushAutoSave({force:true})) return;
    if (closing || category !== activeCategory) return;
    window.parent.postMessage({source:'VIP_OSU_SITE_MENU',type:'site-show-setting',
        key,category,scroll:utils.scrollTop,userId:account.loggedIn ? account.userId : null},'https://osu.ppy.sh');
});
// Do not submit a partial profile while the initial server values are loading.
const serverInputs=[urlField,$('input-bg-nsfw'),$('input-opacity'),$('input-blur'),$('input-bg-opacity'),$('toggle-panel-blur'),onlineButton,galleryButton];
let lastProfileReady;
function syncProfileControls() {
    const ready = Boolean(form.snapshot && account.loggedIn);
    if (lastProfileReady===ready) return;
    lastProfileReady=ready;
    serverInputs.forEach(el=>{if(el)el.disabled=!ready;});
}
urlField.addEventListener('change',()=>scheduleSave(150));
urlField.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();urlField.blur();scheduleSave(0);}});
// Flush the queue before removing the iframe, including outside clicks and Escape.
async function closeDashboard() {
    if(closing || gallery.busy || document.body.classList.contains('bg-crop-open') || document.getElementById('background-rules-review')?.open)return;
    closing=true;
    try {
        const ok=await flushAutoSave({force:autoState==='error' || autoState==='waiting'});
        if(!ok && form.dirty && !window.confirm(currentLang==='ua'?'Є зміни, які не вдалося зберегти. Закрити меню без них?':'Some changes could not be saved. Close without them?'))return;
        categoryRevision++; cancelRender();
        window.parent.postMessage({source:'VIP_OSU_SITE_MENU',type:'site-menu-close'},'https://osu.ppy.sh');
    } finally { closing=false; }
}
window.addEventListener('message',event=>{
    if(event.origin!=='https://osu.ppy.sh'||event.source!==window.parent||event.data?.source!=='VIP_OSU_SITE')return;
    if(event.data.type==='site-panel-drag-stop' && headingDrag?.id===event.data.id)endDrag(event.data);
    if(event.data.type==='request-close')void closeDashboard();
    if(event.data.type==='site-menu-scroll' && activeCategory && Number.isFinite(event.data.scroll)) utils.scrollTop=event.data.scroll;
    if(event.data.type==='site-menu-refresh'&&!form.dirty&&!power.paused&&Date.now()-session.lastStatusCheckAt>1000)void session.checkStatus();
    if(event.data.type==='site-menu-reset'){
        resetCategory();
        document.body.classList.remove('utils-native-scroll');
        container.querySelectorAll('.settings-modal').forEach(modal=>{modal.style.display='none';});
        utils.scrollTop=0;
        window.parent.postMessage({source:'VIP_OSU_SITE_MENU',type:'site-menu-reset-done'},'https://osu.ppy.sh');
    }
});
const session = mountAccountControls({
    files, form, messages, onLabels: updateLabels,
    canRefresh: () => !(form.snapshot && form.dirty),
    onLanguageChange(lang) {
        window.parent.postMessage({ source: 'VIP_OSU_SITE_MENU', type: 'language-changed', lang }, 'https://osu.ppy.sh');
        if (activeCategory && activeCategory !== 'gallery') void renderUtilsList();
    },
    onPause() {
        resetCategory();
        document.body.classList.remove('utils-native-scroll');
        container.querySelectorAll('.settings-modal').forEach(modal => { modal.style.display = 'none'; });
    },
});
renderPublicPreview();
syncProfileControls();
const resumeCategory=params.get('category');
void primeSiteUtilities();
// A resumed category is fully built before its iframe or parent is revealed.
void (async()=>{
    await waitForAppearance();
    if (resumeCategory === 'gallery' || categories.some(([key])=>key===resumeCategory)) {
        if(!await openCategory(resumeCategory))throw Error('Category not ready');
        const scroll=Number(params.get('menuScroll'));
        if(Number.isFinite(scroll)&&scroll>0)utils.scrollTop=Math.min(100000,scroll);
    }
    else await waitBounded(publicPreviewReady,500);
    document.body.classList.remove('site-menu-loading');
    window.parent.postMessage({source:'VIP_OSU_SITE_MENU',type:'site-menu-ready',wide},'https://osu.ppy.sh');
})().catch(()=>{
    window.parent.postMessage({source:'VIP_OSU_SITE_MENU',type:'site-menu-failed'},'https://osu.ppy.sh');
});
