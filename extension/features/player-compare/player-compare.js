// Restored from verified 3.0.3 content.js. Loaded only when the compare button is used.
(() => {
if(globalThis.VipPlayerCompare) return;
const host=globalThis.VipPlayerCompareHost;
let scope=null; const sideRequests={1:0,2:0};
const _vipCmpEsc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const _vipCmpSafeUrl=value=>{if(!value)return '';try{const url=new URL(String(value),'https://osu.ppy.sh');return url.protocol==='https:'?_vipCmpEsc(url.href):'';}catch{return '';}};
const fetch=(url,options={})=>globalThis.fetch(url,{...options,signal:scope?.signal});
const requestAnimationFrame=callback=>scope?.frame(callback);
const setTimeout=(callback,delay)=>{
    if(!scope || scope.disposed) return;
    const owner=scope; let release;
    const id=globalThis.setTimeout(()=>{release(); if(!owner.disposed) callback();},delay);
    release=owner.own(()=>globalThis.clearTimeout(id)); return id;
};
const _vipCmpI18n = {
    en: {
        tooltip: "Compare with another player",
        title: "Compare players",
        subtitle: "Drop two players side by side and see who comes out on top.",
        you: "You",
        opp: "Opponent",
        chooseOpponent: "Choose opponent",
        searchPh: "Username or osu! ID",
        searchHint: "Type at least 2 characters and press Enter",
        searching: "Searching…",
        loading: "Loading…",
        notFound: "Player not found",
        loadError: "Could not load player data. Try again.",
        swap: "Swap",
        reset: "Reset",
        close: "Close",
        clash: "Clash!",
        metrics: "Stats",
        winner: "winner",
        tie: "tie",
        rGlobalRank: "Global rank",
        rPeakRank: "Peak rank",
        rCountryRank: "Country rank",
        rPP: "Performance (pp)",
        rAccuracy: "Hit accuracy",
        rLevel: "Level",
        rPlayCount: "Play count",
        rPlayTime: "Play time",
        rPCPeak: "PC peak (month)",
        rRankedScore: "Ranked score",
        rTotalScore: "Total score",
        rMaxCombo: "Max combo",
        rTotalHits: "Total hits",
        rReplays: "Replays watched",
        rSS: "SS / SSH",
        rS: "S / SH",
        rA: "A grades",
        rMissRate: "Miss rate",
        rMissPercent: "Miss %",
        rTop1PP: "Top1 PP",
        rBonusPP: "Bonus PP",
        rPPSpread: "PP spread",
        rAvgPP: "Avg PP (top 100)",
        rPPperMonth: "PP / month",
        rPCperMonth: "PC / month",
        rAvgMapLen: "Avg map length",
        rMedals: "Medals",
        rBadges: "Badges",
        rBadgesGallery: "Profile badges",
        rELOSeason: "ELO",
        rEloRank: "ELO rank",
        rEloPlays: "ELO plays",
        rFollowers: "Followers",
        rJoinDate: "Joined",
        rCountry: "Country",
        rSupporter: "osu! supporter",
        higher: "higher is better",
        lower: "lower is better",
        modeStd: "osu!",
        modeTaiko: "taiko",
        modeCatch: "catch",
        modeMania: "mania",
        modeLabel: "Game mode",
    },
    ua: {
        tooltip: "Порівняти з іншим гравцем",
        title: "Порівняти гравців",
        subtitle: "Звести двох гравців на одній сцені — і подивитися, хто крутіше.",
        you: "Ти",
        opp: "Суперник",
        chooseOpponent: "Обери суперника",
        searchPh: "Нік або osu! ID",
        searchHint: "Введи мінімум 2 символи і натисни Enter",
        searching: "Шукаю…",
        loading: "Завантаження…",
        notFound: "Гравця не знайдено",
        loadError: "Не вдалось завантажити гравця. Спробуй ще.",
        swap: "Поміняти",
        reset: "Скинути",
        close: "Закрити",
        clash: "Бій!",
        metrics: "Статистика",
        winner: "переможець",
        tie: "нічия",
        rGlobalRank: "Світовий рейтинг",
        rPeakRank: "Пік рейтингу",
        rCountryRank: "Рейтинг у країні",
        rPP: "Performance (pp)",
        rAccuracy: "Точність",
        rLevel: "Рівень",
        rPlayCount: "Кількість ігор",
        rPlayTime: "Час у грі",
        rPCPeak: "Пік PC (місяць)",
        rRankedScore: "Ranked-очки",
        rTotalScore: "Всього очок",
        rMaxCombo: "Макс. комбо",
        rTotalHits: "Всього попадань",
        rReplays: "Переглядів реплеїв",
        rSS: "SS / SSH",
        rS: "S / SH",
        rA: "A",
        rMissRate: "Miss rate",
        rMissPercent: "Miss %",
        rTop1PP: "Top1 PP",
        rBonusPP: "Bonus PP",
        rPPSpread: "PP spread",
        rAvgPP: "Сер. PP (top 100)",
        rPPperMonth: "PP / місяць",
        rPCperMonth: "PC / місяць",
        rAvgMapLen: "Сер. довж. мапи",
        rMedals: "Медалі",
        rBadges: "Бейджів",
        rBadgesGallery: "Профільні бейджі",
        rELOSeason: "ELO",
        rEloRank: "ELO ранк",
        rEloPlays: "ELO ігор",
        rFollowers: "Підписників",
        rJoinDate: "Дата реєстрації",
        rCountry: "Країна",
        rSupporter: "osu! supporter",
        higher: "більше — краще",
        lower: "менше — краще",
        modeStd: "osu!",
        modeTaiko: "taiko",
        modeCatch: "catch",
        modeMania: "mania",
        modeLabel: "Режим",
    },
    ja: {
        tooltip: "他のプレイヤーと比較",
        title: "プレイヤー比較",
        subtitle: "二人のプレイヤーを並べて、どちらが上か見てみよう。",
        you: "あなた", opp: "相手", chooseOpponent: "相手を選ぶ",
        searchPh: "ユーザー名または osu! ID", searchHint: "2文字以上入力して Enter",
        searching: "検索中…", loading: "読み込み中…", notFound: "プレイヤーが見つかりません",
        loadError: "プレイヤー情報を取得できませんでした。", swap: "入れ替え", reset: "リセット",
        close: "閉じる", clash: "衝突!", metrics: "ステータス", winner: "勝者", tie: "引き分け",
        rGlobalRank: "世界ランク", rCountryRank: "国別ランク", rPP: "Performance (pp)",
        rAccuracy: "精度", rLevel: "レベル", rPlayCount: "プレイ回数", rPlayTime: "プレイ時間",
        rRankedScore: "ランクスコア", rTotalScore: "総スコア", rMaxCombo: "最大コンボ",
        rTotalHits: "総ヒット", rReplays: "リプレイ視聴", rSS: "SS / SSH", rS: "S / SH",
        rA: "A", rFollowers: "フォロワー", rJoinDate: "登録日", rCountry: "国",
        rSupporter: "osu! supporter", higher: "大きいほど良い", lower: "小さいほど良い",
        modeStd: "osu!", modeTaiko: "taiko", modeCatch: "catch", modeMania: "mania", modeLabel: "モード",
    },
    de: {
        tooltip: "Mit anderem Spieler vergleichen",
        title: "Spieler vergleichen",
        subtitle: "Zwei Spieler nebeneinander stellen und sehen, wer vorne liegt.",
        you: "Du", opp: "Gegner", chooseOpponent: "Gegner wählen",
        searchPh: "Benutzername oder osu! ID", searchHint: "Mindestens 2 Zeichen und Enter",
        searching: "Suche…", loading: "Lade…", notFound: "Spieler nicht gefunden",
        loadError: "Spielerdaten konnten nicht geladen werden.", swap: "Tauschen", reset: "Zurücksetzen",
        close: "Schließen", clash: "Clash!", metrics: "Statistiken", winner: "Sieger", tie: "Unentschieden",
        rGlobalRank: "Weltrang", rCountryRank: "Länderrang", rPP: "Performance (pp)",
        rAccuracy: "Trefferquote", rLevel: "Level", rPlayCount: "Spiele", rPlayTime: "Spielzeit",
        rRankedScore: "Ranked-Punkte", rTotalScore: "Gesamtpunkte", rMaxCombo: "Max-Combo",
        rTotalHits: "Treffer gesamt", rReplays: "Replays angeschaut", rSS: "SS / SSH", rS: "S / SH",
        rA: "A", rFollowers: "Follower", rJoinDate: "Beigetreten", rCountry: "Land",
        rSupporter: "osu! supporter", higher: "höher ist besser", lower: "niedriger ist besser",
        modeStd: "osu!", modeTaiko: "taiko", modeCatch: "catch", modeMania: "mania", modeLabel: "Modus",
    },
    zh: {
        tooltip: "与其他玩家对比",
        title: "玩家对比",
        subtitle: "把两位玩家放在一起，看谁更强。",
        you: "你", opp: "对手", chooseOpponent: "选择对手",
        searchPh: "用户名或 osu! ID", searchHint: "至少输入 2 个字符并按 Enter",
        searching: "搜索中…", loading: "加载中…", notFound: "未找到玩家",
        loadError: "无法加载玩家数据。", swap: "交换", reset: "重置",
        close: "关闭", clash: "对决!", metrics: "数据", winner: "胜者", tie: "平局",
        rGlobalRank: "全球排名", rCountryRank: "国家排名", rPP: "Performance (pp)",
        rAccuracy: "准确率", rLevel: "等级", rPlayCount: "游玩次数", rPlayTime: "游玩时间",
        rRankedScore: "Ranked 分数", rTotalScore: "总分数", rMaxCombo: "最大连击",
        rTotalHits: "总命中", rReplays: "回放观看", rSS: "SS / SSH", rS: "S / SH",
        rA: "A", rFollowers: "粉丝", rJoinDate: "注册日期", rCountry: "国家",
        rSupporter: "osu! supporter", higher: "越高越好", lower: "越低越好",
        modeStd: "osu!", modeTaiko: "taiko", modeCatch: "catch", modeMania: "mania", modeLabel: "模式",
    },
    pl: {
        tooltip: "Porównaj z innym graczem",
        title: "Porównaj graczy",
        subtitle: "Postaw dwóch graczy obok siebie i zobacz, kto wygrywa.",
        you: "Ty", opp: "Przeciwnik", chooseOpponent: "Wybierz przeciwnika",
        searchPh: "Nazwa lub osu! ID", searchHint: "Wpisz min. 2 znaki i naciśnij Enter",
        searching: "Szukam…", loading: "Ładuję…", notFound: "Nie znaleziono gracza",
        loadError: "Nie udało się pobrać danych gracza.", swap: "Zamień", reset: "Reset",
        close: "Zamknij", clash: "Starcie!", metrics: "Statystyki", winner: "zwycięzca", tie: "remis",
        rGlobalRank: "Ranking globalny", rCountryRank: "Ranking kraju", rPP: "Performance (pp)",
        rAccuracy: "Celność", rLevel: "Poziom", rPlayCount: "Liczba gier", rPlayTime: "Czas gry",
        rRankedScore: "Wynik ranked", rTotalScore: "Suma punktów", rMaxCombo: "Maks. combo",
        rTotalHits: "Trafienia", rReplays: "Powtórki obejrzane", rSS: "SS / SSH", rS: "S / SH",
        rA: "A", rFollowers: "Obserwujący", rJoinDate: "Dołączył", rCountry: "Kraj",
        rSupporter: "osu! supporter", higher: "więcej = lepiej", lower: "mniej = lepiej",
        modeStd: "osu!", modeTaiko: "taiko", modeCatch: "catch", modeMania: "mania", modeLabel: "Tryb",
    },
};
const _vipCmpT = (key) => (_vipCmpI18n[host.language] && _vipCmpI18n[host.language][key]) || _vipCmpI18n.en[key] || key;

const _vipCmpModes = ['osu', 'taiko', 'fruits', 'mania'];
const _vipCmpFmtNum = (n) => {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
    const num = Number(n);
    if (Math.abs(num) >= 1) return num.toLocaleString('en-US', { maximumFractionDigits: 0 });
    return String(num);
};
// Accuracy is shown with 4 decimal places (Bathbot-style). The mini-stat card
// shows only 2 to keep the layout tight; only the comparison table row uses
// the full 4-decimal precision via `_vipCmpFmtPctFull`.
const _vipCmpFmtPct = (n) => (n === null || n === undefined || Number.isNaN(Number(n))) ? '—' : `${Number(n).toFixed(2)}%`;
const _vipCmpFmtPctFull = (n) => (n === null || n === undefined || Number.isNaN(Number(n))) ? '—' : `${Number(n).toFixed(4)}%`;
const _vipCmpFmtRank = (n) => (n === null || n === undefined || Number(n) === 0) ? '—' : `#${_vipCmpFmtNum(n)}`;
// Bathbot-style PP formatting: two decimals + "pp" suffix, e.g. 11,246.20pp.
// Used everywhere a pp value is shown so derived stats (Top1, Bonus, spread,
// avg, per-month) line up visually with Bathbot's compare output and the
// rounding never drifts the displayed number from the underlying value.
const _vipCmpFmtPP = (n) => {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
    const num = Number(n);
    return `${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}pp`;
};
// Generic two-decimal numeric formatter used for counts that need fractional
// precision (e.g. PC/month) so the values can be compared cleanly with
// Bathbot's output.
const _vipCmpFmtDec2 = (n) => {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
    return Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const _vipCmpFmtDur = (sec) => {
    if (!sec || Number(sec) <= 0) return '—';
    const s = Number(sec);
    const h = Math.floor(s / 3600);
    const d = Math.floor(h / 24);
    if (d >= 1) return `${d.toLocaleString('en-US')}d ${h % 24}h`;
    if (h >= 1) return `${h}h ${Math.floor((s % 3600) / 60)}m`;
    return `${Math.floor(s / 60)}m`;
};
const _vipCmpFmtDate = (iso) => {
    if (!iso) return '—';
    try {
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return '—';
        const months = Math.floor((Date.now() - d.getTime()) / (30 * 24 * 3600 * 1000));
        const years = Math.floor(months / 12);
        const niceDate = d.toISOString().slice(0, 10);
        if (years >= 1) return `${niceDate} (${years}y)`;
        if (months >= 1) return `${niceDate} (${months}mo)`;
        return niceDate;
    } catch { return '—'; }
};

// === VIP Compare: chain assets (loaded from extension's assets/chains/) ===
const _vipCmpChainAssetUrl = (name) => {
    try {
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
            return chrome.runtime.getURL('assets/chains/' + name);
        }
    } catch (_) {}
    return 'assets/chains/' + name;
};
const _vipCmpChainIntactSrc     = _vipCmpChainAssetUrl('chain_intact.png');
const _vipCmpChainBreakLeftSrc  = _vipCmpChainAssetUrl('chain_break_left.png');
const _vipCmpChainBreakRightSrc = _vipCmpChainAssetUrl('chain_break_right.png');

const _vipCmpInjectStyles = () => {
    if (document.getElementById('vip-cmp-styles')) return;
    const s = document.createElement('style');
    s.id = 'vip-cmp-styles';
    s.textContent = `
        #vip-cmp-overlay::backdrop { background: transparent; }
        #vip-cmp-overlay {
            position: fixed; inset: 0; margin: 0; border: 0;
            width: 100%; height: 100%; max-width: none; max-height: none;
            background: radial-gradient(circle at 50% 0%, rgba(255,102,170,0.18), rgba(0,0,0,0.92) 60%);
            backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
            display: flex; flex-direction: column;
            /* Vertical scroll only - horizontal overflow (chains, etc.) must
             * never trigger an x scrollbar. Scrollbars themselves are hidden
             * cosmetically via the rules below, but scrolling via wheel/touch
             * still works for the long stats table. */
            overflow-y: auto; overflow-x: hidden;
            padding: 24px 24px 60px;
            opacity: 0; transition: opacity .3s ease;
            color: #f1eef5;
            font-family: 'Torus', 'Inter', system-ui, sans-serif;
            scrollbar-width: none; /* Firefox */
            -ms-overflow-style: none; /* IE/Edge legacy */
        }
        #vip-cmp-overlay::-webkit-scrollbar { width: 0; height: 0; display: none; }
        #vip-cmp-overlay.is-open { opacity: 1; }
        #vip-cmp-overlay * { box-sizing: border-box; }

        .vip-cmp-topbar {
            display: flex; align-items: center; justify-content: space-between;
            gap: 12px; padding: 4px 4px 18px; flex-shrink: 0;
        }
        .vip-cmp-title { font-size: 22px; font-weight: 900; letter-spacing: .02em; display: flex; gap: 10px; align-items: center; }
        .vip-cmp-title .vip-cmp-icon { color: #ffd86b; }
        .vip-cmp-subtitle { font-size: 12px; color: #c9c3d4; max-width: 520px; line-height: 1.4; }
        .vip-cmp-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
        .vip-cmp-btn-line {
            display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px;
            background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.1);
            color: #ddd; border-radius: 999px; cursor: pointer; font-size: 12px;
            font-weight: 600; transition: all .2s ease;
            font-family: inherit;
        }
        .vip-cmp-btn-line:hover { color: #fff; background: rgba(255,102,170,0.18); border-color: rgba(255,102,170,0.6); }
        .vip-cmp-btn-line.is-close { color: #ff8aa8; border-color: rgba(255,102,170,0.4); }
        .vip-cmp-btn-line.is-close:hover { background: rgba(255,102,170,0.25); color: #fff; }

        .vip-cmp-mode-select {
            display: inline-flex; padding: 3px; background: rgba(0,0,0,0.4);
            border-radius: 999px; border: 1px solid rgba(255,255,255,0.08); gap: 0;
        }
        .vip-cmp-mode-select button {
            background: transparent; border: none; cursor: pointer;
            padding: 5px 12px; border-radius: 999px; color: #aaa; font-size: 11px;
            font-weight: 700; text-transform: uppercase; letter-spacing: .04em;
            transition: all .2s ease;
            font-family: inherit;
        }
        .vip-cmp-mode-select button:hover { color: #fff; }
        .vip-cmp-mode-select button.is-active {
            background: linear-gradient(135deg, rgba(255,102,170,0.55), rgba(255,140,90,0.45));
            color: #fff; box-shadow: 0 2px 10px rgba(255,102,170,0.35);
        }
        /* Per-card ruleset picker is compact and sits between the header and
         * the mini-stats grid. Independent of the global picker at the top. */
        .vip-cmp-mode-select--mini {
            display: flex; margin: 10px 0 12px; padding: 2px;
            justify-content: space-between; gap: 0;
        }
        .vip-cmp-mode-select--mini button {
            flex: 1; padding: 4px 6px; font-size: 10px; letter-spacing: .03em;
        }

        /* Stage: two cards suspended on real metal chains.
         * align-items:stretch keeps both card slots the same height even
         * when one player has dozens of badges and the other has none — the
         * shorter card grows to match, with its mini-stats anchored to the
         * bottom by margin-top:auto on .vip-cmp-stats-mini. */
        .vip-cmp-stage {
            position: relative; display: grid;
            grid-template-columns: 1fr auto 1fr; gap: 18px;
            align-items: stretch; min-height: 640px; padding: 220px 8px 12px;
        }
        .vip-cmp-stage.is-quaking { animation: vipCmpStageQuake .55s cubic-bezier(.36,.07,.19,.97) forwards; }
        .vip-cmp-card-slot { position: relative; display: flex; justify-content: center; align-items: stretch; }
        .vip-cmp-card-wrap { position: relative; width: 100%; max-width: 420px; display: flex; }
        .vip-cmp-chains {
            position: absolute; left: 0; right: 0; bottom: calc(100% - 14px);
            height: 100vh; pointer-events: none; z-index: 1;
            display: flex; justify-content: space-between;
            padding: 0 54px;
        }
        .vip-cmp-chain {
            width: 30px; height: 100%;
            background: center bottom / 30px auto repeat-y;
            background-image: url('${_vipCmpChainIntactSrc}');
            filter: drop-shadow(0 6px 8px rgba(0,0,0,0.55));
            transform-origin: top center;
            transform: rotate(0deg);
            opacity: 0;
            will-change: transform, opacity, background-image;
        }
        /* Drop animations are gated on #vip-cmp-overlay.is-ready so that chains
         * and cards start in lock-step only after the chain background images
         * have been preloaded — otherwise chains would visually "pop" later
         * than the cards (or vice versa) depending on cache state. */
        #vip-cmp-overlay.is-ready [data-slot="left"]  .vip-cmp-chain.is-l { animation: vipCmpChainDropLeftOuter .9s cubic-bezier(.18,.85,.32,1) .05s forwards; }
        #vip-cmp-overlay.is-ready [data-slot="left"]  .vip-cmp-chain.is-r { animation: vipCmpChainDropLeftInner .9s cubic-bezier(.18,.85,.32,1) .05s forwards; }
        #vip-cmp-overlay.is-ready [data-slot="right"] .vip-cmp-chain.is-l { animation: vipCmpChainDropRightInner .9s cubic-bezier(.18,.85,.32,1) .15s forwards; }
        #vip-cmp-overlay.is-ready [data-slot="right"] .vip-cmp-chain.is-r { animation: vipCmpChainDropRightOuter .9s cubic-bezier(.18,.85,.32,1) .15s forwards; }

        @keyframes vipCmpChainDropLeftOuter {
            0%   { transform: translateY(-130%) rotate(-10deg); opacity: 0; }
            55%  { transform: translateY(6px) rotate(-3deg); opacity: 1; }
            80%  { transform: translateY(-3px) rotate(0deg); }
            100% { transform: translateY(0) rotate(-1deg); opacity: 1; }
        }
        @keyframes vipCmpChainDropLeftInner {
            0%   { transform: translateY(-130%) rotate(-6deg); opacity: 0; }
            55%  { transform: translateY(6px) rotate(2deg); opacity: 1; }
            80%  { transform: translateY(-3px) rotate(-1deg); }
            100% { transform: translateY(0) rotate(2deg); opacity: 1; }
        }
        @keyframes vipCmpChainDropRightInner {
            0%   { transform: translateY(-130%) rotate(6deg); opacity: 0; }
            55%  { transform: translateY(6px) rotate(-2deg); opacity: 1; }
            80%  { transform: translateY(-3px) rotate(1deg); }
            100% { transform: translateY(0) rotate(-2deg); opacity: 1; }
        }
        @keyframes vipCmpChainDropRightOuter {
            0%   { transform: translateY(-130%) rotate(10deg); opacity: 0; }
            55%  { transform: translateY(6px) rotate(3deg); opacity: 1; }
            80%  { transform: translateY(-3px) rotate(0deg); }
            100% { transform: translateY(0) rotate(1deg); opacity: 1; }
        }

        .vip-cmp-chain.is-shaking { animation: vipCmpChainShake .55s cubic-bezier(.36,.07,.19,.97) forwards !important; }
        @keyframes vipCmpChainShake {
            0%   { transform: rotate(0deg); }
            18%  { transform: rotate(-9deg); }
            36%  { transform: rotate(7deg); }
            54%  { transform: rotate(-5deg); }
            72%  { transform: rotate(3deg); }
            88%  { transform: rotate(-1deg); }
            100% { transform: rotate(0deg); }
        }

        .vip-cmp-chain.is-broken { background-size: auto 100%; }
        [data-slot="left"]  .vip-cmp-chain.is-broken { background-image: url('${_vipCmpChainBreakLeftSrc}'); }
        [data-slot="right"] .vip-cmp-chain.is-broken { background-image: url('${_vipCmpChainBreakRightSrc}'); }

        @keyframes vipCmpStageQuake {
            0%   { transform: translate(0, 0); }
            15%  { transform: translate(-7px, 2px); }
            30%  { transform: translate(6px, -3px); }
            45%  { transform: translate(-5px, 3px); }
            60%  { transform: translate(4px, -2px); }
            75%  { transform: translate(-3px, 1px); }
            100% { transform: translate(0, 0); }
        }

        .vip-cmp-card {
            width: 100%; max-width: 420px; min-height: 380px;
            background: linear-gradient(165deg, rgba(45,28,55,0.9), rgba(20,18,28,0.9));
            border: 1px solid rgba(255,255,255,0.08);
            border-radius: 18px; padding: 18px; position: relative; z-index: 2;
            box-shadow: 0 30px 60px rgba(0,0,0,0.55), inset 0 0 0 1px rgba(255,255,255,0.03);
            display: flex; flex-direction: column;
            overflow: hidden;
            transform-origin: top center;
            opacity: 0;
        }
        #vip-cmp-overlay.is-ready .vip-cmp-card.left  { animation: vipCmpDropLeft  .9s cubic-bezier(.18,.85,.32,1.0) .05s forwards; }
        #vip-cmp-overlay.is-ready .vip-cmp-card.right { animation: vipCmpDropRight .9s cubic-bezier(.18,.85,.32,1.0) .15s forwards; }
        .vip-cmp-card.clash-left  { animation: vipCmpClashLeft  .55s cubic-bezier(.34,1.6,.6,1) forwards; }
        .vip-cmp-card.clash-right { animation: vipCmpClashRight .55s cubic-bezier(.34,1.6,.6,1) forwards; }

        @keyframes vipCmpDropLeft {
            0%   { transform: translateY(-130%) translateX(-30px) rotate(-8deg); opacity: 0; }
            60%  { transform: translateY(10px) translateX(-6px) rotate(-3deg); opacity: 1; }
            80%  { transform: translateY(-4px) translateX(2px) rotate(1.5deg); }
            100% { transform: translateY(0) translateX(0) rotate(0); opacity: 1; }
        }
        @keyframes vipCmpDropRight {
            0%   { transform: translateY(-130%) translateX(30px) rotate(8deg); opacity: 0; }
            60%  { transform: translateY(10px) translateX(6px) rotate(3deg); opacity: 1; }
            80%  { transform: translateY(-4px) translateX(-2px) rotate(-1.5deg); }
            100% { transform: translateY(0) translateX(0) rotate(0); opacity: 1; }
        }
        @keyframes vipCmpClashLeft {
            0%   { transform: translateX(0) rotate(0); opacity: 1; }
            45%  { transform: translateX(28px) rotate(3deg); opacity: 1; }
            60%  { transform: translateX(20px) rotate(2deg); filter: brightness(1.5); opacity: 1; }
            100% { transform: translateX(0) rotate(0); filter: brightness(1); opacity: 1; }
        }
        @keyframes vipCmpClashRight {
            0%   { transform: translateX(0) rotate(0); opacity: 1; }
            45%  { transform: translateX(-28px) rotate(-3deg); opacity: 1; }
            60%  { transform: translateX(-20px) rotate(-2deg); filter: brightness(1.5); opacity: 1; }
            100% { transform: translateX(0) rotate(0); filter: brightness(1); opacity: 1; }
        }

        .vip-cmp-card-head { display: flex; align-items: center; gap: 14px; margin-bottom: 14px; }
        .vip-cmp-avatar {
            width: 72px; height: 72px; border-radius: 16px;
            background: #222 50% 50% / cover no-repeat;
            border: 2px solid rgba(255,255,255,0.12);
            flex-shrink: 0;
        }
        .vip-cmp-name { flex: 1; min-width: 0; }
        .vip-cmp-name .uname { font-size: 18px; font-weight: 800; color: #fff; line-height: 1.2; word-break: break-word; }
        .vip-cmp-name .uname .vip-supp-pill {
            display: inline-flex; align-items: center; vertical-align: middle;
            font-size: 9px; font-weight: 900; letter-spacing: .04em;
            padding: 2px 6px; margin-left: 6px; border-radius: 999px;
            background: linear-gradient(135deg, #ff4b8b, #ff8b4b); color: #fff;
            text-transform: uppercase;
        }
        .vip-cmp-name .ucountry { font-size: 11px; color: #c9c3d4; display: flex; gap: 6px; align-items: center; margin-top: 4px; }
        .vip-cmp-name .ucountry img { width: 18px; height: 12px; border-radius: 2px; object-fit: cover; }
        .vip-cmp-role-tag {
            display: inline-block; font-size: 10px; font-weight: 700; letter-spacing: .08em;
            text-transform: uppercase; padding: 3px 8px; border-radius: 999px;
            background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1);
            color: #c9c3d4;
        }
        .vip-cmp-card.left  .vip-cmp-role-tag { color: #ffd86b; border-color: rgba(255,215,0,0.35); background: rgba(255,215,0,0.08); }
        .vip-cmp-card.right .vip-cmp-role-tag { color: #b9a8ff; border-color: rgba(170,140,255,0.4); background: rgba(170,140,255,0.08); }

        /* Card badges row: mirrors the badge wall on osu! profiles so a viewer
         * can see who has which badges right on the card, without scrolling to
         * the comparison table's gallery row. List wraps and grows vertically
         * to fit every badge (no inner scroll), so the card itself decides
         * how much vertical space is needed. */
        .vip-cmp-card-badges {
            display: flex; flex-direction: column; gap: 4px;
            margin: 4px 0 12px;
            padding: 8px;
            background: rgba(0,0,0,0.22);
            border: 1px solid rgba(255,255,255,0.06);
            border-radius: 10px;
        }
        .vip-cmp-card-badges.is-empty {
            color: #756c87; font-size: 11px; text-align: center;
            padding: 12px; opacity: .6;
        }
        .vip-cmp-card-badges-count {
            font-size: 10px; font-weight: 800; color: #ffd86b;
            letter-spacing: .04em; text-transform: uppercase;
        }
        .vip-cmp-card-badges-list {
            display: flex; flex-wrap: wrap; gap: 3px;
            align-items: center;
        }
        .vip-cmp-card-badges-list a {
            display: inline-block; line-height: 0;
        }
        .vip-cmp-card-badges-list img {
            height: 22px; border-radius: 3px;
            transition: transform .15s ease;
        }
        .vip-cmp-card-badges-list a:hover img { transform: scale(1.08); }

        .vip-cmp-stats-mini {
            display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-top: auto;
        }
        .vip-cmp-stat-mini {
            background: rgba(0,0,0,0.28); border: 1px solid rgba(255,255,255,0.06);
            border-radius: 10px; padding: 8px 10px; min-width: 0;
        }
        .vip-cmp-stat-mini .l { font-size: 10px; color: #a89fbb; text-transform: uppercase; letter-spacing: .04em; }
        .vip-cmp-stat-mini .v { font-size: 14px; color: #fff; font-weight: 700; margin-top: 1px; }

        /* Picker (player 2 not yet chosen) */
        .vip-cmp-picker {
            display: flex; flex-direction: column; justify-content: center;
            align-items: stretch; gap: 10px;
        }
        .vip-cmp-picker .pick-title {
            font-size: 16px; font-weight: 800; color: #fff; text-align: center;
        }
        .vip-cmp-picker .pick-hint {
            font-size: 11px; color: #b6acca; text-align: center;
        }
        .vip-cmp-picker input {
            background: rgba(0,0,0,0.45); border: 1px solid rgba(255,255,255,0.12);
            color: #fff; font-size: 14px; font-family: inherit;
            padding: 10px 12px; border-radius: 10px; outline: none;
            transition: border-color .2s ease;
        }
        .vip-cmp-picker input:focus { border-color: rgba(170,140,255,0.7); }
        .vip-cmp-picker .pick-status { font-size: 11px; color: #d09bff; text-align: center; min-height: 16px; }
        .vip-cmp-picker .pick-status.is-error { color: #ff8aa8; }

        /* Center vs */
        .vip-cmp-vs {
            display: flex; align-items: center; justify-content: center;
            font-size: 36px; font-weight: 900;
            color: rgba(255,255,255,0.7);
            text-shadow: 0 0 24px rgba(255,102,170,0.5);
            font-style: italic;
            transition: transform .35s ease, color .35s ease;
            pointer-events: none;
        }
        .vip-cmp-vs.is-clash {
            animation: vipCmpVsFlash .55s cubic-bezier(.34,1.6,.6,1) forwards;
        }
        @keyframes vipCmpVsFlash {
            0%   { transform: scale(.6) rotate(-20deg); color: rgba(255,255,255,0.7); }
            40%  { transform: scale(1.4) rotate(10deg); color: #ffd86b; text-shadow: 0 0 60px #ffd86b, 0 0 120px #ff66aa; }
            100% { transform: scale(1) rotate(0); color: rgba(255,255,255,0.95); text-shadow: 0 0 24px rgba(255,102,170,0.5); }
        }

        .vip-cmp-flash {
            position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
            width: 0; height: 0; border-radius: 50%; pointer-events: none;
            background: radial-gradient(circle, rgba(255,238,180,0.9) 0%, rgba(255,102,170,0.4) 30%, rgba(0,0,0,0) 65%);
            opacity: 0;
        }
        .vip-cmp-flash.is-active { animation: vipCmpFlash .65s ease-out forwards; }
        @keyframes vipCmpFlash {
            0%   { width: 0; height: 0; opacity: 0; }
            25%  { width: 120vmin; height: 120vmin; opacity: 1; }
            100% { width: 220vmin; height: 220vmin; opacity: 0; }
        }

        /* Comparison table.
         * flex-shrink: 0 is critical: the overlay is display:flex with
         * flex-direction:column and would otherwise squeeze this wrap down
         * to whatever vertical space is left after the stage (~200px),
         * clipping all but the first ~2-3 rows via overflow:hidden.
         * Combined with the overlay's own overflow:auto, this lets the
         * user scroll the overlay to reach every row. */
        .vip-cmp-table-wrap {
            margin-top: 8px;
            background: rgba(0,0,0,0.35);
            border: 1px solid rgba(255,255,255,0.07);
            border-radius: 16px; overflow: hidden;
            opacity: 0; transform: translateY(20px);
            transition: opacity .5s ease, transform .5s ease;
            flex-shrink: 0;
        }
        .vip-cmp-table-wrap.is-shown { opacity: 1; transform: translateY(0); }
        .vip-cmp-table {
            width: 100%; border-collapse: collapse;
            font-family: inherit;
        }
        .vip-cmp-table thead th {
            background: rgba(255,255,255,0.04);
            color: #d8d3e6; text-align: center; font-size: 12px;
            padding: 12px 14px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase;
            border-bottom: 1px solid rgba(255,255,255,0.08);
        }
        .vip-cmp-table tbody td {
            padding: 11px 14px; font-size: 13px; color: #ece8f5;
            border-bottom: 1px solid rgba(255,255,255,0.05);
            vertical-align: middle;
        }
        .vip-cmp-table tbody tr:last-child td { border-bottom: none; }
        .vip-cmp-table tbody tr:hover td { background: rgba(255,255,255,0.02); }
        .vip-cmp-table .col-metric {
            font-size: 12px; color: #c9c3d4; font-weight: 600; text-align: center; width: 22%;
        }
        .vip-cmp-table .col-metric .hint { display: block; font-size: 9px; font-weight: 400; color: #756c87; margin-top: 2px; text-transform: lowercase; }
        .vip-cmp-table .col-metric .vip-cmp-diff { display: block; font-size: 11px; font-weight: 600; color: #5ba3f7; margin-top: 3px; letter-spacing: .02em; }
        .vip-cmp-table .col-val { text-align: center; font-weight: 700; }
        .vip-cmp-table .col-val.is-winner { color: #b6ffb0; }
        .vip-cmp-table .col-val.is-loser { color: #999; }
        .vip-cmp-table .col-val .winner-pill {
            display: inline-block; margin-left: 6px;
            font-size: 9px; font-weight: 800; padding: 2px 6px; border-radius: 999px;
            background: rgba(140,255,128,0.18); color: #b6ffb0; letter-spacing: .04em;
        }

        .vip-cmp-loading-skel {
            display: flex; gap: 6px; align-items: center; justify-content: center;
            color: #b6acca; font-size: 12px; padding: 10px;
        }
        .vip-cmp-loading-skel::before {
            content: ''; width: 14px; height: 14px; border-radius: 50%;
            border: 2px solid rgba(255,255,255,0.15); border-top-color: #ff66aa;
            animation: vipCmpSpin .9s linear infinite;
        }
        @keyframes vipCmpSpin { to { transform: rotate(360deg); } }

        @media (max-width: 880px) {
            .vip-cmp-stage { grid-template-columns: 1fr; padding-top: 140px; min-height: 0; }
            .vip-cmp-vs { display: none; }
            .vip-cmp-chains { height: 150px; padding: 0 38px; }
            .vip-cmp-card.left, .vip-cmp-card.right { animation: vipCmpDropLeft .9s cubic-bezier(.18,.85,.32,1.0) forwards; }
        }
    `;
    document.head.appendChild(s);
};

const _vipCmpState = {
    overlay: null,
    mode: 'osu',
    // Per-card mode override; null means "inherit global mode". Each card has
    // its own ruleset so a player can be compared in their own primary mode.
    mode1: null,
    mode2: null,
    player1: null,      // user object or { _username/_id, loading: true }
    player2: null,
    rendered: false,
    // ID of the logged-in osu! viewer (from localStorage). Used to decide
    // whether the "Ти" / "You" role tag should be shown on a card — it should
    // only ever appear when the player on that card IS the current viewer.
    meId: null,
    // Chain images preloaded once per overlay lifetime so drop animations
    // start in lock-step with the cards instead of popping in late.
    chainsReady: false,
};

const _vipCmpReadMeId = () => {
    try {
        const v = localStorage.getItem('osu_my_user_id');
        return v ? String(v) : null;
    } catch (_) { return null; }
};

// Lazy-init promise that resolves once all chain assets are decoded into the
// browser image cache. Subsequent overlay opens reuse the cached result so
// chains drop in instantly.
let _vipCmpChainsLoadPromise = null;
const _vipCmpPreloadChains = () => {
    if (_vipCmpChainsLoadPromise) return _vipCmpChainsLoadPromise;
    const load = (src) => new Promise((resolve) => {
        try {
            const img = new Image();
            img.onload = () => resolve();
            img.onerror = () => resolve();
            img.src = src;
            // decode() is best-effort; fall back to onload above.
            if (img.decode) img.decode().then(() => resolve(), () => {});
        } catch (_) { resolve(); }
    });
    _vipCmpChainsLoadPromise = Promise.all([
        load(_vipCmpChainIntactSrc),
        load(_vipCmpChainBreakLeftSrc),
        load(_vipCmpChainBreakRightSrc),
    ]);
    return _vipCmpChainsLoadPromise;
};

const _vipCmpExtractPageUser = () => {
    try {
        const el = document.querySelector('[data-initial-data]');
        if (!el) return null;
        const raw = el.getAttribute('data-initial-data');
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        const u = parsed && parsed.user;
        return u && u.id ? u : null;
    } catch (_) { return null; }
};

const _vipCmpFetchUserFromPage = async (idOrName, mode) => {
    try {
        const url = `https://osu.ppy.sh/users/${encodeURIComponent(String(idOrName).trim())}/${mode || 'osu'}`;
        const res = await fetch(url, { credentials: 'include', headers: { Accept: 'text/html' } });
        if (!res.ok) return null;
        const html = await res.text();
        const m = html.match(/data-initial-data="(.*?)"/s);
        if (!m) return null;
        const decoded = m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#039;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
        const parsed = JSON.parse(decoded);
        const u = parsed && parsed.user;
        return u && u.id ? u : null;
    } catch (_) { return null; }
};

// Top scores (best). Fetched same-origin from osu.ppy.sh so it uses the
// signed-in user's session — no token needed. Used to compute Top1 PP,
// Bonus PP, PP spread, Avg PP, Avg map length.
//
// We page through up to 200 scores (two API calls of limit=100). Bathbot's
// Bonus PP calculation includes weighted scores beyond the first 100 — using
// only the first 100 here drifts Bonus PP ~50pp high for veteran players.
// Two pages is enough to converge to Bathbot's value within <1pp on top
// players (scores past #200 have weight 0.95^200 ≈ 3.5e-5, contributing
// well below 0.05pp combined).
const _vipCmpFetchTopScores = async (userId, mode) => {
    if (!userId) return null;
    const scores = await fetchTopScoreTimeBestScores(userId, mode || 'osu');
    return scores.length ? scores : null;
};

// Monthly playcounts + replays watched timeline. osu! omits these from
// `data-initial-data` but exposes them at this internal "historical" route
// which returns JSON when called with `Accept: application/json`. Used for
// PC peak (max monthly playcount) — matches Bathbot exactly.
const _vipCmpFetchHistorical = async (userId, mode) => {
    if (!userId) return null;
    try {
        const url = `https://osu.ppy.sh/users/${encodeURIComponent(String(userId))}/extra-pages/historical?mode=${encodeURIComponent(mode || 'osu')}`;
        const res = await fetch(url, {
            credentials: 'include',
            headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        });
        if (!res.ok) return null;
        return await res.json();
    } catch (_) { return null; }
};

const _vipCmpAttachTopScores = (user, mode, onReady) => {
    if (!user || !user.id) return;
    let remaining = 2;
    const owner=_vipCmpState.overlay;
    const done = () => { if (--remaining <= 0 && owner===_vipCmpState.overlay && owner?.isConnected && typeof onReady === 'function') onReady(); };
    _vipCmpFetchTopScores(user.id, mode).then((scores) => {
        if (scores) user._topScores = scores;
        done();
    });
    _vipCmpFetchHistorical(user.id, mode).then((hist) => {
        if (hist) {
            if (Array.isArray(hist.monthly_playcounts) && hist.monthly_playcounts.length) {
                user.monthly_playcounts = hist.monthly_playcounts;
            }
            if (Array.isArray(hist.replays_watched_counts) && hist.replays_watched_counts.length) {
                user.replays_watched_counts = hist.replays_watched_counts;
            }
        }
        done();
    });
};

const _vipCmpFetchUser = async (idOrName, mode) => {
    if (!idOrName) return null;
    const safe = String(idOrName).trim();
    if (!safe) return null;
    const wantMode = String(mode || 'osu').toLowerCase();
    const pageUser = _vipCmpExtractPageUser();
    // The page's data-initial-data.user is only valid for the page's
    // playmode — its `statistics` / `rank_history` / `matchmaking_stats`
    // reflect that single ruleset. Using it for a different requested mode
    // produced the "player 1's stats don't change when I switch tab" bug, so
    // we only short-circuit if the modes match.
    if (
        pageUser
        && (String(pageUser.id) === safe || (pageUser.username || '').toLowerCase() === safe.toLowerCase())
        && String(pageUser.playmode || 'osu').toLowerCase() === wantMode
    ) {
        return pageUser;
    }
    const scraped = await _vipCmpFetchUserFromPage(safe, wantMode);
    if (scraped) return scraped;
    try {
        const data = await host.fetchApi(`/users/${encodeURIComponent(safe)}/${wantMode}`);
        if (data && data.id) return data;
    } catch (_) {}
    return null;
};

const _vipCmpOpenOverlay = (player1IdOrName) => {
    _vipCmpInjectStyles();
    if (document.getElementById('vip-cmp-overlay')) return;

    // Default the global ruleset to the playmode of the page we opened on —
    // otherwise loading player1 from /users/123/taiko via data-initial-data
    // produces taiko stats while the UI says "osu", confusing the user.
    const pageUser = _vipCmpExtractPageUser();
    const inferredMode = (pageUser && typeof pageUser.playmode === 'string'
        && _vipCmpModes.includes(pageUser.playmode.toLowerCase()))
        ? pageUser.playmode.toLowerCase()
        : 'osu';
    _vipCmpState.mode = inferredMode;
    _vipCmpState.mode1 = null;
    _vipCmpState.mode2 = null;
    _vipCmpState.player1 = null;
    _vipCmpState.player2 = null;
    _vipCmpState.rendered = false;
    _vipCmpState.meId = _vipCmpReadMeId();
    sideRequests[1]++; sideRequests[2]++;

    const overlay = document.createElement('dialog');
    overlay.id = 'vip-cmp-overlay';
    overlay.setAttribute('role','dialog'); overlay.setAttribute('aria-modal','true'); overlay.setAttribute('aria-label',_vipCmpT('title')); overlay.style.boxSizing='border-box';
    overlay.innerHTML = `
        <div class="vip-cmp-flash" data-flash></div>
        <div class="vip-cmp-topbar">
            <div>
                <div class="vip-cmp-title">
                    <span class="vip-cmp-icon">
                        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M12 3v18"></path><path d="M7 6h10"></path>
                            <path d="M5 9l-3 7h6z"></path><path d="M19 9l-3 7h6z"></path>
                            <path d="M2 16a3 3 0 0 0 6 0"></path><path d="M16 16a3 3 0 0 0 6 0"></path>
                            <path d="M9 21h6"></path>
                        </svg>
                    </span>
                    <span>${_vipCmpT('title')}</span>
                </div>
                <div class="vip-cmp-subtitle">${_vipCmpT('subtitle')}</div>
            </div>
            <div class="vip-cmp-actions">
                <button type="button" class="vip-cmp-btn-line" data-action="swap">⇄ ${_vipCmpT('swap')}</button>
                <button type="button" class="vip-cmp-btn-line" data-action="reset">↺ ${_vipCmpT('reset')}</button>
                <button type="button" class="vip-cmp-btn-line is-close" data-action="close">✕ ${_vipCmpT('close')}</button>
            </div>
        </div>

        <div class="vip-cmp-stage" data-stage>
            <div class="vip-cmp-card-slot" data-slot="left">
                <div class="vip-cmp-card-wrap">
                    <div class="vip-cmp-chains" aria-hidden="true">
                        <div class="vip-cmp-chain is-l" data-chain="l"></div>
                        <div class="vip-cmp-chain is-r" data-chain="r"></div>
                    </div>
                    <div class="vip-cmp-card left" data-card="left">
                        <div class="vip-cmp-loading-skel">${_vipCmpT('loading')}</div>
                    </div>
                </div>
            </div>
            <div class="vip-cmp-vs" data-vs>VS</div>
            <div class="vip-cmp-card-slot" data-slot="right">
                <div class="vip-cmp-card-wrap">
                    <div class="vip-cmp-chains" aria-hidden="true">
                        <div class="vip-cmp-chain is-l" data-chain="l"></div>
                        <div class="vip-cmp-chain is-r" data-chain="r"></div>
                    </div>
                    <div class="vip-cmp-card right" data-card="right"></div>
                </div>
            </div>
        </div>

        <div class="vip-cmp-table-wrap" data-table-wrap></div>
    `;
    document.body.appendChild(overlay);
    overlay.showModal();
    overlay.addEventListener('cancel', e => { e.preventDefault(); _vipCmpCloseOverlay(); });
    _vipCmpState.overlay = overlay;
    requestAnimationFrame(() => overlay.classList.add('is-open'));

    // Wait for chain images to be decoded before unlocking the drop
    // animations — this guarantees the chains and cards fall in sync,
    // regardless of network/cache state.
    _vipCmpPreloadChains().then(() => {
        if (_vipCmpState.overlay === overlay) {
            requestAnimationFrame(() => overlay.classList.add('is-ready'));
        }
    });

    // Bind actions
    overlay.querySelector('[data-action="close"]').addEventListener('click', _vipCmpCloseOverlay);
    overlay.querySelector('[data-action="reset"]').addEventListener('click', () => {
        _vipCmpState.player2 = null;
        _vipCmpState.mode2 = null;
        _vipCmpRenderPlayer2();
        _vipCmpHideTable();
    });
    overlay.querySelector('[data-action="swap"]').addEventListener('click', () => {
        sideRequests[1]++; sideRequests[2]++;
        const tmp = _vipCmpState.player1;
        _vipCmpState.player1 = _vipCmpState.player2;
        _vipCmpState.player2 = tmp;
        const tmpMode = _vipCmpState.mode1;
        _vipCmpState.mode1 = _vipCmpState.mode2;
        _vipCmpState.mode2 = tmpMode;
        _vipCmpRenderPlayer1();
        _vipCmpRenderPlayer2();
        _vipCmpRenderTable();
    });
    // Global ruleset picker was removed in favour of the per-card mini
    // picker — having both was visually noisy. Each card's selector reloads
    // only its own side, which is what the user asked for.

    document.addEventListener('keydown', _vipCmpKeyHandler);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) _vipCmpCloseOverlay(); });

    // Load player 1 immediately
    _vipCmpLoadPlayer1(player1IdOrName);
    // Render picker on right
    _vipCmpRenderPlayer2();
};

const _vipCmpKeyHandler = (e) => {
    if (e.key === 'Escape') _vipCmpCloseOverlay();
};

const _vipCmpCloseOverlay = () => {
    const overlay=_vipCmpState.overlay || document.getElementById('vip-cmp-overlay');
    scope?.dispose(); scope=null; sideRequests[1]++; sideRequests[2]++;
    overlay?.close();
    overlay?.remove(); document.getElementById('vip-cmp-styles')?.remove();
    _vipCmpState.overlay=null; _vipCmpState.player1=null; _vipCmpState.player2=null;
    document.getElementById('vip-cmp-btn')?.focus({preventScroll:true});
};

// Resolve the effective ruleset for a given side (1 = left / player1, 2 = right /
// player2). Per-card override wins; otherwise the global selector is used.
const _vipCmpEffectiveMode = (side) => {
    const override = side === 1 ? _vipCmpState.mode1 : _vipCmpState.mode2;
    return override || _vipCmpState.mode || 'osu';
};

const _vipCmpLoadPlayer1 = async (idOrName) => {
    const card = document.querySelector('#vip-cmp-overlay [data-card="left"]');
    if (!card) return;
    card.innerHTML = `<div class="vip-cmp-loading-skel">${_vipCmpT('loading')}</div>`;
    const mode = _vipCmpEffectiveMode(1);
    const owner=_vipCmpState.overlay, request=++sideRequests[1];
    const data = await _vipCmpFetchUser(idOrName, mode);
    if(owner!==_vipCmpState.overlay || !owner?.isConnected || request!==sideRequests[1]) return;
    if (!data) {
        card.innerHTML = `<div class="vip-cmp-loading-skel" style="color:#ff8aa8;">${_vipCmpT('loadError')}</div>`;
        return;
    }
    _vipCmpState.player1 = data;
    _vipCmpRenderPlayer1();
    _vipCmpRenderTable();
    _vipCmpAttachTopScores(data, mode, () => {
        if (_vipCmpState.player1 === data) _vipCmpRenderTable();
    });
};

// Reload one side (1 or 2) with its currently-effective ruleset. Used by
// both the global and per-card mode pickers. Critically, this calls
// `_vipCmpFetchUser` with the requested mode — the fetcher will bypass the
// cached page-user when its playmode doesn't match, which fixes the
// "player 1 doesn't update when switching ruleset" bug.
const _vipCmpReloadSide = async (side) => {
    const stateKey = side === 1 ? 'player1' : 'player2';
    const renderFn = side === 1 ? _vipCmpRenderPlayer1 : _vipCmpRenderPlayer2;
    const cardSel = side === 1 ? '[data-card="left"]' : '[data-card="right"]';
    const cur = _vipCmpState[stateKey];
    if (!cur || !cur.id) return;
    const card = document.querySelector(`#vip-cmp-overlay ${cardSel}`);
    if (card) card.innerHTML = `<div class="vip-cmp-loading-skel">${_vipCmpT('loading')}</div>`;
    const mode = _vipCmpEffectiveMode(side);
    const owner=_vipCmpState.overlay, request=++sideRequests[side];
    const fresh = await _vipCmpFetchUser(cur.id, mode);
    if(owner!==_vipCmpState.overlay || !owner?.isConnected || request!==sideRequests[side]) return;
    if (!fresh) {
        if (card) card.innerHTML = `<div class="vip-cmp-loading-skel" style="color:#ff8aa8;">${_vipCmpT('loadError')}</div>`;
        return;
    }
    _vipCmpState[stateKey] = fresh;
    renderFn();
    _vipCmpAttachTopScores(fresh, mode, () => {
        if (_vipCmpState[stateKey] === fresh) _vipCmpRenderTable();
    });
    _vipCmpRenderTable();
};

const _vipCmpReloadCurrent = async () => {
    await Promise.all([
        _vipCmpReloadSide(1),
        _vipCmpReloadSide(2),
    ]);
    _vipCmpRenderTable();
};

// Build the per-card mini ruleset picker. Lets you pin one player to e.g.
// `mania` while the other stays on `osu` — useful for cross-mode comparisons.
const _vipCmpCardModeSelectorHTML = (side) => {
    const effective = _vipCmpEffectiveMode(side);
    return `<div class="vip-cmp-mode-select vip-cmp-mode-select--mini"
                data-mode-select data-mode-target="side" data-side="${side}"
                title="${_vipCmpT('modeLabel')}">${
        _vipCmpModes.map((m) => {
            const labelKey = m === 'osu' ? 'modeStd' : m === 'taiko' ? 'modeTaiko' : m === 'fruits' ? 'modeCatch' : 'modeMania';
            return `<button type="button" data-mode="${m}" class="${m === effective ? 'is-active' : ''}">${_vipCmpT(labelKey)}</button>`;
        }).join('')
    }</div>`;
};

// True only when the user has an active supporter tag. The osu! API
// sometimes omits `is_supporter` entirely on partial payloads but still
// reports `support_level`, so we accept either as proof. Strict equality
// avoids tripping on truthy strings ("false") that could accidentally mark
// every player as a supporter.
const _vipCmpIsActiveSupporter = (u) => {
    if (!u) return false;
    if (u.is_supporter === true) return true;
    const lvl = Number(u.support_level);
    return Number.isFinite(lvl) && lvl > 0;
};

// Renders the per-card badges row. osu! profiles show every badge stacked
// horizontally with hover tooltips — we mirror that here so the user can
// see the same badges they'd see on the player's profile page, without
// having to scroll the comparison table to find the gallery row.
const _vipCmpCardBadgesHTML = (u) => {
    const list = Array.isArray(u && u.badges) ? u.badges : [];
    // No badges → no row at all. osu! profiles omit the badge wall when the
    // user has none, so we do the same instead of painting an empty box.
    // Cards still align thanks to `align-items: stretch` on the stage grid.
    if (!list.length) return '';
    const total = list.length;
    const items = list.map((b) => {
        const src = _vipCmpSafeUrl(b && (b['image@2x_url'] || b.image_url));
        const desc = _vipCmpEsc(b && b.description);
        const href = _vipCmpSafeUrl(b && b.url) || '#';
        return `<a href="${href}" target="_blank" rel="noopener" title="${desc}"><img src="${src}" alt="" loading="lazy"></a>`;
    }).join('');
    return `<div class="vip-cmp-card-badges" title="${total} badges"><div class="vip-cmp-card-badges-count">× ${_vipCmpFmtNum(total)}</div><div class="vip-cmp-card-badges-list">${items}</div></div>`;
};

const _vipCmpCardHTML = (u, role, side) => {
    if (!u) return '';
    const stats = u.statistics || {};
    const grade = stats.grade_counts || {};
    const country = u.country || {};
    const flagUrl = /^[a-z]{2}$/i.test(country.code || '') ? `https://flagcdn.com/w40/${country.code.toLowerCase()}.png` : '';
    const isSupp = _vipCmpIsActiveSupporter(u) ? `<span class="vip-supp-pill">supporter</span>` : '';
    const isMe = _vipCmpState.meId && String(u.id) === String(_vipCmpState.meId);
    // Show the “Ти / You” tag ONLY when the player on this card actually IS the
    // logged-in viewer. Otherwise we leave it off entirely — the previous code
    // hard-coded “Ти” onto the left card regardless of who was loaded there,
    // which is wrong when the viewer is comparing two other players.
    const roleTag = isMe ? `<span class="vip-cmp-role-tag">${_vipCmpT('you')}</span>` : '';
    const profileHref = `https://osu.ppy.sh/users/${encodeURIComponent(String(u.id))}`;
    // Caller passes the side index as a number (1 or 2). Earlier this compared
    // `side` (number) against the string 'right' and always evaluated false,
    // so the right card's mode selector inherited `data-side="1"` and clicking
    // it reloaded the LEFT player instead. Use the role string as a defensive
    // fallback for any caller that still passes only `role`.
    const sideIdx = side === 2 || role === 'right' ? 2 : 1;
    return `
        <div class="vip-cmp-card-head">
            <a href="${profileHref}" target="_blank" rel="noopener" style="text-decoration:none;">
                <img class="vip-cmp-avatar" src="${_vipCmpSafeUrl(u.avatar_url)}" alt="" style="object-fit:cover;display:block;">
            </a>
            <div class="vip-cmp-name">
                <div class="uname">
                    <a href="${profileHref}" target="_blank" rel="noopener" style="color:inherit;text-decoration:none;">${_vipCmpEsc(u.username || '—')}</a>
                    ${isSupp}
                </div>
                <div class="ucountry">
                    ${flagUrl ? `<img src="${flagUrl}" alt="${_vipCmpEsc(country.code)}">` : ''}
                    <span>${_vipCmpEsc(country.name || _vipCmpT('rCountry'))}</span>
                </div>
                ${roleTag ? `<div style="margin-top:8px;">${roleTag}</div>` : ''}
            </div>
        </div>
        ${_vipCmpCardModeSelectorHTML(sideIdx)}
        ${_vipCmpCardBadgesHTML(u)}
        <div class="vip-cmp-stats-mini">
            <div class="vip-cmp-stat-mini"><div class="l">${_vipCmpT('rPP')}</div><div class="v">${_vipCmpFmtPP(stats.pp)}</div></div>
            <div class="vip-cmp-stat-mini"><div class="l">${_vipCmpT('rGlobalRank')}</div><div class="v">${_vipCmpFmtRank(stats.global_rank)}</div></div>
            <div class="vip-cmp-stat-mini"><div class="l">${_vipCmpT('rCountryRank')}</div><div class="v">${_vipCmpFmtRank(stats.country_rank)}</div></div>
            <div class="vip-cmp-stat-mini"><div class="l">${_vipCmpT('rAccuracy')}</div><div class="v">${_vipCmpFmtPct(stats.hit_accuracy)}</div></div>
        </div>
    `;
};

// Wire up the per-card ruleset picker inside a freshly-rendered card. Clicking
// switches the override for that side only and refetches that player.
const _vipCmpBindCardModeSelector = (cardEl, side) => {
    if (!cardEl) return;
    const sel = cardEl.querySelector('.vip-cmp-mode-select--mini[data-side="' + side + '"]');
    if (!sel) return;
    sel.querySelectorAll('button').forEach((b) => {
        b.addEventListener('click', () => {
            const mode = b.dataset.mode;
            if (!mode) return;
            if (mode === _vipCmpEffectiveMode(side)) return;
            sel.querySelectorAll('button').forEach((x) => x.classList.toggle('is-active', x === b));
            if (side === 1) _vipCmpState.mode1 = mode;
            else _vipCmpState.mode2 = mode;
            _vipCmpReloadSide(side);
        });
    });
};

const _vipCmpRenderPlayer1 = () => {
    const card = document.querySelector('#vip-cmp-overlay [data-card="left"]');
    if (!card || !_vipCmpState.player1) return;
    card.innerHTML = _vipCmpCardHTML(_vipCmpState.player1, 'left', 1);
    _vipCmpBindCardModeSelector(card, 1);
};

const _vipCmpRenderPlayer2 = () => {
    const card = document.querySelector('#vip-cmp-overlay [data-card="right"]');
    if (!card) return;
    if (_vipCmpState.player2) {
        card.innerHTML = _vipCmpCardHTML(_vipCmpState.player2, 'right', 2);
        _vipCmpBindCardModeSelector(card, 2);
        return;
    }
    card.innerHTML = `
        <div class="vip-cmp-picker">
            <div class="pick-title">${_vipCmpT('chooseOpponent')}</div>
            <input type="text" data-cmp-search placeholder="${_vipCmpT('searchPh')}" autocomplete="off" spellcheck="false">
            <div class="pick-hint">${_vipCmpT('searchHint')}</div>
            <div class="pick-status" data-cmp-status></div>
        </div>
    `;
    const input = card.querySelector('[data-cmp-search]');
    const status = card.querySelector('[data-cmp-status]');
    let inflight = 0;
    const trySearch = async () => {
        const v = input.value.trim();
        if (v.length < 2) {
            status.classList.remove('is-error');
            status.textContent = _vipCmpT('searchHint');
            return;
        }
        const reqId = ++inflight;
        status.classList.remove('is-error');
        status.textContent = _vipCmpT('searching');
        const mode = _vipCmpEffectiveMode(2);
        const owner=_vipCmpState.overlay, request=++sideRequests[2];
        const data = await _vipCmpFetchUser(v, mode);
        if(owner!==_vipCmpState.overlay || !owner?.isConnected || !input.isConnected || request!==sideRequests[2]) return;
        if (reqId !== inflight) return;
        if (!data) {
            status.classList.add('is-error');
            status.textContent = _vipCmpT('notFound');
            return;
        }
        _vipCmpState.player2 = data;
        _vipCmpRenderPlayer2();
        _vipCmpTriggerClash();
        _vipCmpRenderTable();
        _vipCmpAttachTopScores(data, mode, () => {
            if (_vipCmpState.player2 === data) _vipCmpRenderTable();
        });
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); trySearch(); } });
    input.focus();
};

const _vipCmpTriggerClash = () => {
    const overlay = document.getElementById('vip-cmp-overlay');
    if (!overlay) return;
    const left = overlay.querySelector('[data-card="left"]');
    const right = overlay.querySelector('[data-card="right"]');
    const vs = overlay.querySelector('[data-vs]');
    const flash = overlay.querySelector('[data-flash]');
    const stage = overlay.querySelector('[data-stage]');
    const chains = overlay.querySelectorAll('.vip-cmp-chain');
    if (left) { left.classList.remove('clash-left'); void left.offsetWidth; left.classList.add('clash-left'); }
    if (right) { right.classList.remove('clash-right'); void right.offsetWidth; right.classList.add('clash-right'); }
    if (vs) {
        vs.textContent = _vipCmpT('clash');
        vs.classList.remove('is-clash'); void vs.offsetWidth; vs.classList.add('is-clash');
        setTimeout(() => { vs.textContent = 'VS'; vs.classList.remove('is-clash'); }, 1100);
    }
    if (flash) { flash.classList.remove('is-active'); void flash.offsetWidth; flash.classList.add('is-active'); }
    if (stage) { stage.classList.remove('is-quaking'); void stage.offsetWidth; stage.classList.add('is-quaking'); }
    chains.forEach((c) => {
        c.classList.remove('is-shaking');
        void c.offsetWidth;
        c.classList.add('is-shaking', 'is-broken');
    });
    setTimeout(() => {
        chains.forEach((c) => c.classList.remove('is-shaking', 'is-broken'));
        if (stage) stage.classList.remove('is-quaking');
    }, 1400);
};

const _vipCmpHideTable = () => {
    const wrap = document.querySelector('#vip-cmp-overlay [data-table-wrap]');
    if (!wrap) return;
    wrap.classList.remove('is-shown');
    wrap.innerHTML = '';
};

// === Derived stat helpers ===========================================
// One month == 30.4375 days (365.25 / 12). This matches Bathbot's
// per-month calculations — using a flat 30 here drifts pp/month and
// pc/month a couple of percent lower than Bathbot's numbers for long
// accounts.
const _vipCmpMonthsSince = (iso) => {
    if (!iso) return 0;
    const t = new Date(iso).getTime();
    if (Number.isNaN(t)) return 0;
    return Math.max(1, (Date.now() - t) / (30.4375 * 24 * 3600 * 1000));
};
const _vipCmpTopScores = (u) => Array.isArray(u && u._topScores) ? u._topScores : [];
// Top-100-only slice used by stats that Bathbot explicitly calculates over
// the top 100 (Avg PP, PP spread). Bonus PP still uses the full slice so it
// converges to Bathbot's value.
const _vipCmpTop100 = (u) => _vipCmpTopScores(u).slice(0, 100);
const _vipCmpTop1PP = (u) => {
    const t = _vipCmpTopScores(u);
    return t.length ? Number(t[0].pp || 0) : null;
};
const _vipCmpAvgPP = (u) => {
    const t = _vipCmpTop100(u).filter((s) => Number(s.pp || 0) > 0);
    if (!t.length) return null;
    return t.reduce((acc, s) => acc + Number(s.pp || 0), 0) / t.length;
};
const _vipCmpPPSpread = (u) => {
    const t = _vipCmpTop100(u).filter((s) => Number(s.pp || 0) > 0);
    if (t.length < 2) return null;
    return Number(t[0].pp || 0) - Number(t[t.length - 1].pp || 0);
};
const _vipCmpBonusPP = (u) => {
    const t = _vipCmpTopScores(u);
    if (!t.length || !u || !u.statistics) return null;
    const weighted = t.reduce((acc, s, i) => acc + Number(s.pp || 0) * Math.pow(0.95, i), 0);
    const total = Number(u.statistics.pp || 0);
    const bonus = total - weighted;
    return bonus > 0 ? bonus : 0;
};
// Mods that change playback speed. Bathbot's Avg-map-length uses the
// score's *effective* drain time after speed-changing mods, so DT/NC scores
// count as 2/3 of the underlying map length and HT/DC as 4/3.
const _vipCmpScoreSpeedMult = (s) => {
    const mods = Array.isArray(s && s.mods) ? s.mods : [];
    // osu! API v2 returns mods either as bare strings ("DT") or objects
    // ({acronym:"DT", settings:{}}). Normalize both.
    const set = new Set(mods.map((m) => {
        if (!m) return '';
        if (typeof m === 'string') return m.toUpperCase();
        return String(m.acronym || m.name || '').toUpperCase();
    }));
    if (set.has('DT') || set.has('NC')) return 1.5;
    if (set.has('HT') || set.has('DC')) return 0.75;
    return 1.0;
};
// Use `hit_length` (drainable seconds, no breaks) divided by the score's
// speed multiplier. Falls back to total_length when hit_length is missing.
const _vipCmpScoreLen = (s) => {
    if (!s || !s.beatmap) return 0;
    const base = Number(s.beatmap.hit_length || s.beatmap.total_length || 0);
    if (base <= 0) return 0;
    return base / _vipCmpScoreSpeedMult(s);
};
const _vipCmpAvgMapLen = (u) => {
    const lens = _vipCmpTop100(u).map(_vipCmpScoreLen).filter((l) => l > 0);
    if (!lens.length) return null;
    return lens.reduce((a, b) => a + b, 0) / lens.length;
};
const _vipCmpFmtMapLen = (sec) => {
    if (sec === null || sec === undefined || Number.isNaN(Number(sec)) || Number(sec) <= 0) return '—';
    const s = Math.round(Number(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const _vipCmpPPperMonth = (u) => {
    if (!u || !u.statistics) return null;
    const months = _vipCmpMonthsSince(u.join_date);
    if (months <= 0) return null;
    return Number(u.statistics.pp || 0) / months;
};
const _vipCmpPCperMonth = (u) => {
    if (!u || !u.statistics) return null;
    const months = _vipCmpMonthsSince(u.join_date);
    if (months <= 0) return null;
    return Number(u.statistics.play_count || 0) / months;
};
const _vipCmpPCPeak = (u) => {
    const arr = Array.isArray(u && u.monthly_playcounts) ? u.monthly_playcounts : [];
    if (!arr.length) return null;
    let best = 0;
    for (const m of arr) {
        const c = Number(m && m.count || 0);
        if (c > best) best = c;
    }
    return best || null;
};
// Aggregate hit/miss counts across the user's top 100 scores. Bathbot's
// Miss rate and Miss % are computed over these top scores only — using
// the all-time `statistics.count_miss` and `statistics.total_hits` gives
// a value ~20× higher because user stats accumulate from every play, not
// just pp-counting top performances. Returns null if no top scores have
// loaded yet so the table shows "—" rather than 0%.
const _vipCmpMissAgg = (u) => {
    const t = _vipCmpTop100(u);
    if (!t.length) return null;
    let hits = 0, miss = 0;
    for (const s of t) {
        const st = (s && s.statistics) || {};
        // osu! API v2 returns either the classic shape (count_300/100/50)
        // or the lazer shape (great/ok/meh/miss). Accept both.
        const h = Number(st.count_300 || st.great || 0)
                + Number(st.count_100 || st.ok || 0)
                + Number(st.count_50 || st.meh || 0);
        const m = Number(st.count_miss || st.miss || 0);
        hits += h;
        miss += m;
    }
    return { hits, miss };
};
const _vipCmpMissRate = (_, u) => {
    const agg = _vipCmpMissAgg(u);
    if (!agg || !agg.miss) return null;
    return Math.round((agg.hits + agg.miss) / agg.miss);
};
const _vipCmpFmtMissRate = (n) => (n === null || n === undefined || Number.isNaN(Number(n)) || Number(n) <= 0) ? '—' : `1m/${_vipCmpFmtNum(n)} hits`;
const _vipCmpMissPercent = (_, u) => {
    const agg = _vipCmpMissAgg(u);
    if (!agg) return null;
    const denom = agg.hits + agg.miss;
    if (!denom) return null;
    return (agg.miss / denom) * 100;
};
const _vipCmpFmtPct3 = (n) => (n === null || n === undefined || Number.isNaN(Number(n))) ? '—' : `${Number(n).toFixed(3)}%`;
const _vipCmpPeakRank = (u) => {
    const r = u && u.rank_highest && u.rank_highest.rank;
    return r && Number(r) > 0 ? Number(r) : null;
};
const _vipCmpMedalsCount = (u) => {
    const a = Array.isArray(u && u.user_achievements) ? u.user_achievements.length : 0;
    return a || null;
};
const _vipCmpBadgesCount = (u) => {
    const a = Array.isArray(u && u.badges) ? u.badges.length : 0;
    return a || 0;
};
const _vipCmpSeasons = (u) => Array.isArray(u && u.matchmaking_stats) ? u.matchmaking_stats : [];
const _vipCmpSeasonByPool = (u, poolId) => _vipCmpSeasons(u).find((p) => p && p.pool && p.pool.id === poolId) || null;
// Pool IDs we know about — discovered from live data-initial-data.
// Pool 38 = "RP: Season 0" (current). Add more here as new seasons appear.
// The "current" season is whichever pool has the latest start_date (or, as a
// fallback, the highest pool id) and is rendered first; the rest are historical.
const _vipCmpKnownPoolIds = (p1, p2) => {
    const ids = new Set();
    [..._vipCmpSeasons(p1), ..._vipCmpSeasons(p2)].forEach((s) => {
        if (s && s.pool && s.pool.id !== undefined && s.pool.id !== null) ids.add(s.pool.id);
    });
    return Array.from(ids).sort((a, b) => b - a);
};

// Resolve a friendly pool display name + a flag whether this is the latest
// (current) season across both players. Used to label ELO rows clearly so the
// user can tell current vs. historical apart at a glance.
const _vipCmpPoolInfo = (p1, p2, poolId, allIds) => {
    const a = _vipCmpSeasonByPool(p1, poolId);
    const b = _vipCmpSeasonByPool(p2, poolId);
    const pool = (a && a.pool) || (b && b.pool) || { id: poolId, name: `Pool ${poolId}` };
    const isCurrent = Array.isArray(allIds) && allIds.length > 0 && allIds[0] === poolId;
    return { pool, isCurrent };
};

const _vipCmpMetrics = () => ([
    { key: 'rGlobalRank',   val: (s) => s.global_rank,         fmt: _vipCmpFmtRank, lower: true  },
    { key: 'rPeakRank',     val: (_, u) => _vipCmpPeakRank(u), fmt: _vipCmpFmtRank, lower: true  },
    { key: 'rCountryRank',  val: (s) => s.country_rank,        fmt: _vipCmpFmtRank, lower: true  },
    { key: 'rPP',           val: (s) => s.pp,                  fmt: _vipCmpFmtPP,   lower: false },
    { key: 'rAccuracy',     val: (s) => s.hit_accuracy,        fmt: _vipCmpFmtPctFull, lower: false },
    { key: 'rLevel',        val: (s) => s.level ? (Number(s.level.current || 0) + (Number(s.level.progress || 0) / 100)) : null,
                            fmt: (v) => (v === null || v === undefined) ? '—' : Number(v).toFixed(2), lower: false },
    { key: 'rPlayTime',     val: (s) => s.play_time,           fmt: _vipCmpFmtDur,  lower: false },
    { key: 'rPlayCount',    val: (s) => s.play_count,          fmt: _vipCmpFmtNum,  lower: false },
    { key: 'rPCPeak',       val: (_, u) => _vipCmpPCPeak(u),   fmt: _vipCmpFmtNum,  lower: false, async: true },
    { key: 'rRankedScore',  val: (s) => s.ranked_score,        fmt: _vipCmpFmtNum,  lower: false },
    { key: 'rTotalScore',   val: (s) => s.total_score,         fmt: _vipCmpFmtNum,  lower: false },
    { key: 'rTotalHits',    val: (s) => s.total_hits,          fmt: _vipCmpFmtNum,  lower: false },
    { key: 'rSS',           val: (s) => (Number(s.grade_counts?.ss || 0) + Number(s.grade_counts?.ssh || 0)), fmt: _vipCmpFmtNum, lower: false },
    { key: 'rS',            val: (s) => (Number(s.grade_counts?.s  || 0) + Number(s.grade_counts?.sh  || 0)), fmt: _vipCmpFmtNum, lower: false },
    { key: 'rA',            val: (s) => Number(s.grade_counts?.a || 0), fmt: _vipCmpFmtNum, lower: false },
    { key: 'rMaxCombo',     val: (s) => s.maximum_combo,       fmt: _vipCmpFmtNum,  lower: false },
    { key: 'rMissRate',     val: (_, u) => _vipCmpMissRate(_, u),    fmt: _vipCmpFmtMissRate, lower: false, async: true },
    { key: 'rMissPercent',  val: (_, u) => _vipCmpMissPercent(_, u), fmt: _vipCmpFmtPct3, lower: true,  async: true },
    { key: 'rTop1PP',       val: (_, u) => _vipCmpTop1PP(u),   fmt: _vipCmpFmtPP,   lower: false, async: true },
    { key: 'rBonusPP',      val: (_, u) => _vipCmpBonusPP(u),  fmt: _vipCmpFmtPP,   lower: false, async: true },
    { key: 'rPPSpread',     val: (_, u) => _vipCmpPPSpread(u), fmt: _vipCmpFmtPP,   lower: false, async: true },
    { key: 'rAvgPP',        val: (_, u) => _vipCmpAvgPP(u),    fmt: _vipCmpFmtPP,   lower: false, async: true },
    { key: 'rPPperMonth',   val: (_, u) => _vipCmpPPperMonth(u), fmt: _vipCmpFmtPP, lower: false },
    { key: 'rPCperMonth',   val: (_, u) => _vipCmpPCperMonth(u), fmt: _vipCmpFmtDec2, lower: false },
    { key: 'rJoinDate',     val: (_, u) => u.join_date,        fmt: _vipCmpFmtDate, lower: false, dateMode: true },
    { key: 'rAvgMapLen',    val: (_, u) => _vipCmpAvgMapLen(u), fmt: _vipCmpFmtMapLen, lower: false, async: true },
    { key: 'rMedals',       val: (_, u) => _vipCmpMedalsCount(u), fmt: _vipCmpFmtNum, lower: false },
    { key: 'rBadges',       val: (_, u) => _vipCmpBadgesCount(u), fmt: _vipCmpFmtNum, lower: false },
    { key: 'rFollowers',    val: (_, u) => u.follower_count,   fmt: _vipCmpFmtNum,  lower: false },
    { key: 'rReplays',      val: (s) => s.replays_watched_by_others, fmt: _vipCmpFmtNum, lower: false },

]);

const _vipCmpRenderRow = (label, v1, v2, n1, n2, opts) => {
    const o = opts || {};
    const lower = !!o.lower;
    const ignoreTie = !!o.ignoreTie;
    let win = 0;
    if (n1 !== null && n2 !== null && !Number.isNaN(n1) && !Number.isNaN(n2) && n1 !== n2) {
        if (lower) win = (n1 < n2) ? 1 : 2;
        else       win = (n1 > n2) ? 1 : 2;
    }
    if (ignoreTie) win = 0;
    const hintText = o.hideHint ? '' : `<span class="hint">${o.lower ? _vipCmpT('lower') : _vipCmpT('higher')}</span>`;
    const diffText = o.diffHtml || '';
    const winnerPill = `<span class="winner-pill">${_vipCmpT('winner')}</span>`;
    return `
        <tr>
            <td class="col-val ${win === 1 ? 'is-winner' : (win === 2 ? 'is-loser' : '')}">${v1}${win === 1 ? winnerPill : ''}</td>
            <td class="col-metric">${label}${hintText}${diffText}</td>
            <td class="col-val ${win === 2 ? 'is-winner' : (win === 1 ? 'is-loser' : '')}">${v2}${win === 2 ? winnerPill : ''}</td>
        </tr>
    `;
};

const _vipCmpBadgesGalleryCell = (u) => {
    const list = Array.isArray(u && u.badges) ? u.badges : [];
    if (!list.length) return '<span style="opacity:.55;">—</span>';
    // Show ALL badges, not a truncated subset — the user explicitly asked for
    // the full gallery plus a clear total count. Badges are small (24px) and
    // wrap naturally, so even players with 90+ badges stay scannable.
    const total = list.length;
    const imgs = list.map((b) => {
        const src = _vipCmpSafeUrl(b && (b['image@2x_url'] || b.image_url));
        const desc = _vipCmpEsc(b && b.description);
        const href = _vipCmpSafeUrl(b && b.url) || '#';
        return `<a href="${href}" target="_blank" rel="noopener" title="${desc}" style="display:inline-block;line-height:0;"><img src="${src}" alt="" loading="lazy" style="height:24px;margin:2px;border-radius:3px;"></a>`;
    }).join('');
    const totalLabel = `<div style="opacity:.8;font-size:11px;font-weight:700;margin-bottom:4px;text-align:center;">× ${_vipCmpFmtNum(total)}</div>`;
    // No max-height/overflow on the inner row: scrollbars are disallowed by the
    // user, so we let the row grow as tall as it needs. The whole gallery wraps
    // naturally to as many lines as the badge count requires.
    return `<div style="display:flex;flex-direction:column;align-items:center;max-width:320px;margin:0 auto;">${totalLabel}<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:2px;">${imgs}</div></div>`;
};

const _vipCmpRenderTable = () => {
    const wrap = document.querySelector('#vip-cmp-overlay [data-table-wrap]');
    if (!wrap) return;
    const p1 = _vipCmpState.player1;
    const p2 = _vipCmpState.player2;
    if (!p1 || !p2) {
        _vipCmpHideTable();
        return;
    }

    const s1 = p1.statistics || {};
    const s2 = p2.statistics || {};
    const metrics = _vipCmpMetrics();
    const rows = metrics.map((m) => {
        const v1 = m.val(s1, p1);
        const v2 = m.val(s2, p2);
        const n1 = m.dateMode ? (v1 ? new Date(v1).getTime() : null) : (v1 === null || v1 === undefined ? null : Number(v1));
        const n2 = m.dateMode ? (v2 ? new Date(v2).getTime() : null) : (v2 === null || v2 === undefined ? null : Number(v2));
        // dateMode: earlier date wins (lower timestamp = veteran)
        const lower = m.dateMode ? true : m.lower;
        let win = 0; // 0 = tie, 1 = p1, 2 = p2
        if (n1 !== null && n2 !== null && !Number.isNaN(n1) && !Number.isNaN(n2) && n1 !== n2) {
            if (lower) win = (n1 < n2) ? 1 : 2;
            else       win = (n1 > n2) ? 1 : 2;
        }
        // skip rank metrics if either is 0 (means no rank)
        if ((m.key === 'rGlobalRank' || m.key === 'rPeakRank' || m.key === 'rCountryRank') && (n1 === null || n2 === null || n1 === 0 || n2 === 0)) {
            win = 0;
        }
        const hint = m.lower ? _vipCmpT('lower') : _vipCmpT('higher');
        const hintText = (m.key === 'rJoinDate') ? '' : `<span class="hint">${hint}</span>`;
        const winnerPill = `<span class="winner-pill">${_vipCmpT('winner')}</span>`;

        // Compute difference between the two values
        let diffHtml = '';
        if (!m.dateMode && n1 !== null && n2 !== null && !Number.isNaN(n1) && !Number.isNaN(n2) && n1 !== n2) {
            const diff = Math.abs(n1 - n2);
            diffHtml = `<span class="vip-cmp-diff">${m.fmt(diff)}</span>`;
        }

        return `
            <tr>
                <td class="col-val ${win === 1 ? 'is-winner' : (win === 2 ? 'is-loser' : '')}">${m.fmt(v1)}${win === 1 ? winnerPill : ''}</td>
                <td class="col-metric">${_vipCmpT(m.key)}${hintText}${diffHtml}</td>
                <td class="col-val ${win === 2 ? 'is-winner' : (win === 1 ? 'is-loser' : '')}">${m.fmt(v2)}${win === 2 ? winnerPill : ''}</td>
            </tr>
        `;
    }).join('');

    // ELO seasons — one row per known pool (current + historical). For each
    // pool we render rating and rank; the latest pool is labelled "current"
    // and the rest are explicitly tagged so the user can tell them apart.
    const poolIds = _vipCmpKnownPoolIds(p1, p2);
    const currentSeasonBadge = `<span style="margin-left:6px;padding:1px 6px;border-radius:999px;background:rgba(255,215,0,0.16);border:1px solid rgba(255,215,0,0.45);font-size:10px;color:#ffd86b;text-transform:uppercase;letter-spacing:.04em;">current</span>`;
    const historicalSeasonBadge = `<span style="margin-left:6px;padding:1px 6px;border-radius:999px;background:rgba(170,140,255,0.12);border:1px solid rgba(170,140,255,0.35);font-size:10px;color:#b9a8ff;text-transform:uppercase;letter-spacing:.04em;">past</span>`;
    const eloRows = poolIds.map((pid) => {
        const { pool, isCurrent } = _vipCmpPoolInfo(p1, p2, pid, poolIds);
        const a = _vipCmpSeasonByPool(p1, pid);
        const b = _vipCmpSeasonByPool(p2, pid);
        const name = (pool && pool.name) || `Pool ${pid}`;
        const safeName = _vipCmpEsc(name);
        const seasonTag = isCurrent ? currentSeasonBadge : historicalSeasonBadge;
        const r1 = a && Number(a.rating || 0) > 0 ? Number(a.rating) : null;
        const r2 = b && Number(b.rating || 0) > 0 ? Number(b.rating) : null;
        let rateDiffHtml = '';
        if (r1 !== null && r2 !== null && r1 !== r2) {
            rateDiffHtml = `<span class="vip-cmp-diff">${_vipCmpFmtNum(Math.abs(r1 - r2))}</span>`;
        }
        const ratingRow = _vipCmpRenderRow(
            `${_vipCmpT('rELOSeason')}: ${safeName}${seasonTag}`,
            r1 === null ? '—' : _vipCmpFmtNum(r1),
            r2 === null ? '—' : _vipCmpFmtNum(r2),
            r1, r2,
            { lower: false, diffHtml: rateDiffHtml }
        );
        const rk1 = a && Number(a.rank || 0) > 0 ? Number(a.rank) : null;
        const rk2 = b && Number(b.rank || 0) > 0 ? Number(b.rank) : null;
        let rankDiffHtml = '';
        if (rk1 !== null && rk2 !== null && rk1 !== rk2) {
            rankDiffHtml = `<span class="vip-cmp-diff">${_vipCmpFmtNum(Math.abs(rk1 - rk2))}</span>`;
        }
        const rankRow = _vipCmpRenderRow(
            `${_vipCmpT('rEloRank')}: ${safeName}${seasonTag}`,
            rk1 === null ? '—' : _vipCmpFmtRank(rk1),
            rk2 === null ? '—' : _vipCmpFmtRank(rk2),
            rk1, rk2,
            { lower: true, diffHtml: rankDiffHtml }
        );
        return ratingRow + rankRow;
    }).join('');

    // Badges gallery row — visual list of all profile badges per player
    const badgeGalleryRow = _vipCmpRenderRow(
        _vipCmpT('rBadgesGallery'),
        _vipCmpBadgesGalleryCell(p1),
        _vipCmpBadgesGalleryCell(p2),
        null, null,
        { hideHint: true, ignoreTie: true }
    );

    wrap.innerHTML = `
        <table class="vip-cmp-table">
            <thead>
                <tr>
                    <th style="width:39%;">${_vipCmpEsc(p1.username)}</th>
                    <th>${_vipCmpT('metrics')}</th>
                    <th style="width:39%;">${_vipCmpEsc(p2.username)}</th>
                </tr>
            </thead>
            <tbody>${rows}${eloRows}${badgeGalleryRow}</tbody>
        </table>
    `;
    requestAnimationFrame(() => wrap.classList.add('is-shown'));
};


globalThis.VipPlayerCompare=Object.freeze({
    open(userId){
        if(_vipCmpState.overlay?.isConnected) return;
        scope?.dispose(); scope=VipLifecycle.createScope();
        const owner=scope,body=document.body,previousOverflow=body.style.overflow;
        body.style.overflow='hidden';
        owner.own(()=>{if(body.style.overflow==='hidden') body.style.overflow=previousOverflow; document.removeEventListener('keydown',_vipCmpKeyHandler);});
        for(const event of ['turbo:before-visit','turbo:before-cache']) owner.listen(document,event,_vipCmpCloseOverlay);
        owner.listen(window,'popstate',_vipCmpCloseOverlay);
        _vipCmpOpenOverlay(userId);
        owner.listen(document,'keydown',event=>{
            if(event.key!=='Tab') return;
            const controls=[..._vipCmpState.overlay.querySelectorAll('button,input,a[href],[tabindex="0"]')].filter(n=>!n.disabled&&n.getClientRects().length);
            if(!controls.length) return;
            const first=controls[0],last=controls.at(-1);
            if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
            else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
        });
        _vipCmpState.overlay.querySelector('[data-action="close"]').focus();
    },
    close:_vipCmpCloseOverlay,
});
})();
