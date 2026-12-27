const labels = {
    en: ['Server status','Refresh','Checking…','Available','No response','Check blocked','Unavailable','Website and profiles','Backgrounds and images','Beatmap mirrors','Maps and audio','Profiles and sync','Site','Files','Checked from this browser'],
    ua: ['Стан серверів','Оновити','Перевірка…','Доступно','Немає відповіді','Перевірку обмежено','Недоступно','Сайт і профілі','Фони та зображення','Дзеркала мап','Мапи й аудіо','Профілі й синхронізація','Сайт','Файли','Перевірено з цього браузера'],
    de: ['Serverstatus','Aktualisieren','Prüfung…','Erreichbar','Keine Antwort','Prüfung blockiert','Nicht verfügbar','Website und Profile','Hintergründe und Bilder','Beatmap-Mirror','Beatmaps und Audio','Profile und Synchronisierung','Website','Dateien','In diesem Browser geprüft'],
    pl: ['Stan serwerów','Odśwież','Sprawdzanie…','Dostępny','Brak odpowiedzi','Test zablokowany','Niedostępny','Strona i profile','Tła i obrazy','Serwery lustrzane','Mapy i dźwięk','Profile i synchronizacja','Strona','Pliki','Sprawdzono w tej przeglądarce'],
    ja: ['サーバー状況','更新','確認中…','利用可能','応答なし','確認制限あり','利用不可','サイトとプロフィール','背景と画像','ミラーサーバー','譜面と音声','プロフィールと同期','サイト','ファイル','このブラウザから確認'],
    zh: ['服务器状态','刷新','检测中…','可用','无响应','检测受限','不可用','网站和个人资料','背景和图片','谱面镜像','谱面和音频','个人资料和同步','网站','文件','通过此浏览器检测'],
};

const probes = {
    osu: 'https://osu.ppy.sh/',
    catbox: 'https://catbox.moe/',
    files: 'https://files.catbox.moe/',
    catboy: 'https://catboy.best/d/41823',
    nekoha: 'https://mirror.nekoha.moe/api4/download/41823',
    backend: 'https://viptob.pp.ua/healthz',
};

async function probe(key) {
    const start = performance.now();
    try {
        // HEAD checks the download route without transferring an archive.
        const response = await fetch(probes[key], {
            method: key === 'backend' ? 'GET' : 'HEAD',
            credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
            signal: AbortSignal.timeout(6000),
        });
        const code = response.status;
        if (!response.ok) {
            const state = code >= 500 ? 6 : 5;
            return [state, 'HTTP ' + code];
        }
        if (key === 'backend' && (await response.json()).status !== 'ok') return [6, ''];
        if (['catboy','nekoha'].includes(key) && !/zip|octet-stream|osu-beatmap/i.test(response.headers.get('content-type') || '')) return [5, ''];
        return [3, Math.round(performance.now() - start) + ' ms'];
    } catch { return [4, '']; }
}

let lastCheck = 0;
const checks = new Map();
export function serverStatus(lang, icon) {
    const l = labels[lang] || labels.en;
    const section = document.createElement('section');
    section.className = 'server-status';
    section.innerHTML = `<div class="server-status-head"><h4 class="site-detail-heading"></h4><span></span>
        <button type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6"/></svg></button></div>
        <div class="server-status-grid" aria-live="polite"></div>`;
    section.querySelector('h4').append(icon, l[0]);
    const stamp = section.querySelector('.server-status-head span');
    const refresh = section.querySelector('button');
    refresh.append(l[1]);
    const grid = section.querySelector('.server-status-grid');
    const lines = new Map();
    for (const [title, hint, services] of [
        ['osu!', l[7], [['osu']]],
        ['Catbox.moe', l[8], [['catbox',l[12]],['files',l[13]]]],
        [l[9], l[10], [['catboy','Catboy'],['nekoha','Nekoha']]],
        ['Osu! ultimate', l[11], [['backend']]],
    ]) {
        const card = document.createElement('div');
        card.className = 'server-card';
        const name = document.createElement('strong');
        name.textContent = title;
        const detail = document.createElement('span');
        detail.textContent = hint;
        card.append(name,detail);
        for (const [key, label] of services) {
            const row = document.createElement('div');
            row.className = 'server-check';
            row.title = new URL(probes[key]).hostname;
            const value = document.createElement('span');
            row.append(label || '',value);
            lines.set(key,value);
            card.append(row);
        }
        grid.append(card);
    }
    async function update(force) {
        refresh.disabled = true;
        stamp.textContent = '';
        if (force || Date.now() - lastCheck > 60000) {
            lastCheck = Date.now();
            for (const key of lines.keys()) checks.set(key,probe(key));
        }
        await Promise.all([...lines].map(async ([key,value]) => {
            value.dataset.state = '2';
            value.textContent = l[2];
            const [state,info] = await checks.get(key);
            value.dataset.state = String(state);
            value.textContent = [l[state],info].filter(Boolean).join(' · ');
        }));
        stamp.textContent = l[14] + ' · ' + new Date(lastCheck).toLocaleTimeString(lang === 'ua' ? 'uk' : lang);
        refresh.disabled = false;
    }
    refresh.onclick = () => update(true);
    update(false);
    return section;
}
