// Read-only MAIN-world bridge for osu! Kai features (currentUser & currentLocale).
(() => {
    'use strict';
    if (window.__vipOsuKaiBridge) return;
    window.__vipOsuKaiBridge = true;

    window.addEventListener('message', (event) => {
        if (event.source !== window || event.origin !== location.origin || event.data?.type !== 'VIP_KAI_GET_USER') return;

        const cu = window.currentUser;
        const rawLocale = window.currentLocale;
        const locale = typeof rawLocale === 'string' && rawLocale.trim() ? rawLocale.trim().slice(0, 32) : null;
        const rawId = cu?.id;
        const id = rawId != null && Number.isSafeInteger(Number(rawId)) && Number(rawId) > 0 ? Number(rawId) : null;

        let friends = null;
        if (id !== null && Array.isArray(cu?.friends)) {
            friends = [];
            for (const rel of cu.friends) {
                if (!rel || typeof rel !== 'object') continue;
                const targetId = Number(rel.target_id);
                if (!Number.isSafeInteger(targetId) || targetId <= 0) continue;
                const entry = {
                    target_id: targetId,
                    relation_type: typeof rel.relation_type === 'string' ? rel.relation_type : null,
                };
                if ('mutual' in rel) entry.mutual = Boolean(rel.mutual);
                friends.push(entry);
            }
        }

        window.postMessage(
            {
                type: 'VIP_KAI_USER_DATA',
                reqId: String(event.data.reqId || ''),
                user: { id, locale, friends },
            },
            location.origin,
        );
    });
})();
