import { API_URL, bgFetch, account } from './session.js';
import { translations, currentLang, localizeMessage } from './strings.js';
import { CATBOX_MAX_BYTES, uploadImageBySize } from './uploads.js';
const NEWS_SEEN_STORAGE_KEY = "popupNewsLastSeenV1";

export function mountMessages({ bugButton, notificationsButton, newsButton }) {
    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[ch]));
    }

    async function loadNotifications() {
        const countEl = document.getElementById('notification-count');
        const listEl = document.getElementById('notifications-content');
        if (!countEl || !listEl) return;
        const t = translations[currentLang] || translations.en;

        if (!account.username) {
            countEl.style.display = 'none';
            listEl.innerHTML = `<div class="notification-empty">${t.bugLoginReq}</div>`;
            return;
        }

        try {
            const res = await bgFetch(`${API_URL}/api/notifications`, {});
            const data = await res.json();
            const unread = Number(data.unread || 0);
            countEl.innerText = unread > 99 ? '99+' : String(unread);
            countEl.style.display = unread > 0 ? 'inline-flex' : 'none';

            if (data.status !== 'success' || !data.data || data.data.length === 0) {
                listEl.innerHTML = `<div class="notification-empty">${t.noNotifications}</div>`;
                return;
            }

            const hintOpen = t.notifClickHint || 'Click to open chat ↗';
            listEl.innerHTML = data.data.map(item => {
                const type = item.type || '';
                const isClickable = (type === 'support_reply');
                const cls = `notification-item ${item.is_read ? '' : 'unread'}${isClickable ? ' clickable' : ''}`;
                const hint = isClickable ? `<div class="notification-item-hint">${escapeHtml(hintOpen)}</div>` : '';
                return `
                <div class="${cls}" data-notif-id="${escapeHtml(item.id)}" data-notif-type="${escapeHtml(type)}" data-notif-rel="${escapeHtml(item.related_report_id || '')}">
                    <div class="notification-item-title">${escapeHtml(item.title || 'Notification')}</div>
                    <div class="notification-item-date">${escapeHtml(item.date || '')}</div>
                    <div class="notification-item-message">${escapeHtml(item.message || '')}</div>
                    ${hint}
                </div>`;
            }).join('');
            // Attach click handlers (support replies → open chat)
            listEl.querySelectorAll('.notification-item.clickable').forEach(el => {
                el.addEventListener('click', () => onNotificationClick(el));
            });
        } catch (e) {
            countEl.style.display = 'none';
            listEl.innerHTML = `<div class="notification-empty">${t.bugError}</div>`;
        }
    }

    async function markNotificationsRead() {
        try {
            await bgFetch(`${API_URL}/api/notifications/read`, {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({notification_ids: []})
            });
            await loadNotifications();
        } catch (e) {
            console.log("Notifications read error", e);
        }
    }

    async function onNotificationClick(el) {
        const type = el.getAttribute('data-notif-type') || '';
        const id = parseInt(el.getAttribute('data-notif-id') || '0', 10);
        // Mark just this one as read
        if (id) {
            try {
                await bgFetch(`${API_URL}/api/notifications/read`, {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({notification_ids: [id]})
                });
            } catch (_) {}
        }
        if (type === 'support_reply') {
            // Close notifications modal, open support modal
            if (modalNotifications) modalNotifications.style.display = 'none';
            if (typeof openSupportModal === 'function') openSupportModal();
        }
        // Refresh list (to clear unread highlight)
        await loadNotifications();
    }

    const modalBug = document.getElementById('modal-bug');
    const modalNotifications = document.getElementById('modal-notifications');
    const modalSupport = document.getElementById('modal-support');

    // Purchases live on the website, where the osu! session identifies the user.
    document.getElementById('btn-vip').addEventListener('click', () => {
        chrome.tabs.create({ url: `${API_URL}/donate` });
    });

    let supportPollTimer = null;
    let supportLastMessageId = 0;
    let supportThreadStatus = 'open';
    let supportThreadLoading = false;
    let supportThreadSnapshot = null;

    function escapeHtmlSafe(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[ch]));
    }

    function formatSupportTime(ts) {
        if (!ts) return '';
        try {
            const d = new Date(ts * 1000);
            const pad = n => String(n).padStart(2, '0');
            return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
        } catch (_) { return ''; }
    }

    function setSupportLoggedOutState() {
        const lr = document.getElementById('support-login-required');
        const msgs = document.getElementById('support-messages');
        const inp = document.getElementById('support-input-wrap');
        const status = document.getElementById('support-status-line');
        if (lr) lr.style.display = 'block';
        if (msgs) msgs.style.display = 'none';
        if (inp) inp.style.display = 'none';
        if (status) status.style.display = 'none';
    }

    function setSupportLoggedInState() {
        const lr = document.getElementById('support-login-required');
        const msgs = document.getElementById('support-messages');
        const inp = document.getElementById('support-input-wrap');
        if (lr) lr.style.display = 'none';
        if (msgs) msgs.style.display = 'flex';
        if (inp) inp.style.display = 'block';
    }

    function renderSupportThread(thread, messages) {
        supportThreadSnapshot = { thread, messages };
        const t = (translations[currentLang] || translations.en);
        const box = document.getElementById('support-messages');
        if (!box) return;
        const wasNearBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 60;

        const status = thread ? thread.status : 'open';
        supportThreadStatus = status;
        const statusLine = document.getElementById('support-status-line');
        const pill = document.getElementById('support-status-pill');
        if (statusLine && pill) {
            if (thread) {
                statusLine.style.display = 'block';
                pill.textContent = (status === 'open' ? (t.supportStatusOpen || 'open') : (t.supportStatusClosed || 'closed'));
                pill.className = 'pill ' + (status === 'open' ? 'open' : 'closed');
            } else {
                statusLine.style.display = 'none';
            }
        }

        if (!messages || messages.length === 0) {
            box.innerHTML = `<div class="support-empty" id="support-empty-text">${escapeHtmlSafe(t.supportEmpty || 'No messages yet.')}</div>`;
            supportLastMessageId = 0;
            return;
        }

        let html = '';
        messages.forEach(m => {
            const cls = (m.sender === 'admin') ? 'admin' : 'user';
            let who;
            if (m.sender === 'admin') {
                const adminLabel = t.supportAdmin || 'Support';
                who = m.sender_name ? `${adminLabel} • ${m.sender_name}` : adminLabel;
            } else {
                who = t.supportYou || 'You';
            }
            const imgHtml = m.image_url
                ? `<a class="img-link" href="${escapeHtmlSafe(m.image_url)}" target="_blank" rel="noopener"><img src="${escapeHtmlSafe(m.image_url)}" alt=""></a>`
                : '';
            const textHtml = m.message ? `<div>${escapeHtmlSafe(m.message)}</div>` : '';
            html += `<div class="support-msg ${cls}">${textHtml}${imgHtml}<span class="who">${escapeHtmlSafe(who)} · ${escapeHtmlSafe(formatSupportTime(m.created_at))}</span></div>`;
        });
        if (status === 'closed') {
            html += `<div class="support-empty" style="color:#bbb;">${escapeHtmlSafe(t.supportClosedNote || '')}</div>`;
        }
        box.innerHTML = html;
        supportLastMessageId = messages[messages.length - 1].id || 0;
        if (wasNearBottom) {
            box.scrollTop = box.scrollHeight;
        }
    }

    async function loadSupportThread(scrollToBottom) {
        if (supportThreadLoading || document.hidden) return;
        if (!account.userId) {
            setSupportLoggedOutState();
            return;
        }
        setSupportLoggedInState();
        supportThreadLoading = true;
        try {
            const res = await bgFetch(`${API_URL}/api/support/thread`, {});
            const data = await res.json();
            if (data.status !== 'success') {
                const t = (translations[currentLang] || translations.en);
                const box = document.getElementById('support-messages');
                if (box) box.innerHTML = `<div class="support-empty" style="color:#ffaa66;">${escapeHtmlSafe(t.supportLoadError || 'Could not load chat.')}</div>`;
                return;
            }
            renderSupportThread(data.thread, data.messages || []);
            if (scrollToBottom) {
                const box = document.getElementById('support-messages');
                if (box) box.scrollTop = box.scrollHeight;
            }
            const unread = Number(data.unread || 0);
            // Write read state only when there are actually unseen replies.
            if (data.thread && unread > 0 && modalSupport?.style.display === 'flex' && !document.hidden) {
                try {
                    const seenResponse = await bgFetch(`${API_URL}/api/support/seen`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({})
                    });
                    const seen = await seenResponse.json();
                    if (seen.status === 'success') {
                        await loadNotifications();
                    }
                } catch (_) {}
            }
        } catch (e) {
            console.log('support load error', e);
        } finally {
            supportThreadLoading = false;
        }
    }

    let supportPollGeneration = 0;
    function startSupportPolling() {
        stopSupportPolling();
        if (!account.userId) return;
        const generation = supportPollGeneration;
        const poll = async () => {
            if (generation !== supportPollGeneration) return;
            if (!document.hidden && modalSupport && modalSupport.style.display === 'flex') await loadSupportThread(false);
            if (generation === supportPollGeneration) supportPollTimer = setTimeout(poll, 30000);
        };
        supportPollTimer = setTimeout(poll, 30000);
    }

    function stopSupportPolling() {
        supportPollGeneration += 1;
        if (supportPollTimer) {
            clearTimeout(supportPollTimer);
            supportPollTimer = null;
        }
    }

    // Currently-selected support image URL (already uploaded)
    let supportPendingImage = '';
    let bugPendingImage = '';

    function clearSupportAttach() {
        supportPendingImage = '';
        const fi = document.getElementById('support-file-input');
        if (fi) fi.value = '';
        const wrap = document.getElementById('support-attach-preview');
        if (wrap) wrap.style.display = 'none';
    }

    function clearBugAttach() {
        bugPendingImage = '';
        const fi = document.getElementById('bug-file-input');
        if (fi) fi.value = '';
        const wrap = document.getElementById('bug-attach-preview');
        if (wrap) wrap.style.display = 'none';
    }

    // Upload small images to our server; send larger ones to catbox.moe.
    async function uploadAttachmentImage(file) {
        if (!file) throw new Error('no file');
        const mime = (file.type || '').toLowerCase();
        if (!mime.startsWith('image/')) {
            const t = (translations[currentLang] || translations.en);
            throw new Error(t.attachWrongType || 'Only image files allowed');
        }
        if (file.size > CATBOX_MAX_BYTES) {
            const t = (translations[currentLang] || translations.en);
            throw new Error(t.attachTooBig || 'Image is too big');
        }
        return await uploadImageBySize(file);
    }

    async function handleSupportFile(file) {
        const t = (translations[currentLang] || translations.en);
        const wrap = document.getElementById('support-attach-preview');
        const thumb = document.getElementById('support-attach-thumb');
        const statusEl = document.getElementById('support-attach-status');
        if (!wrap || !thumb || !statusEl) return;
        wrap.style.display = 'flex';
        try { thumb.src = URL.createObjectURL(file); } catch (_) {}
        statusEl.textContent = t.attachUploading || 'Uploading...';
        try {
            const url = await uploadAttachmentImage(file);
            supportPendingImage = url || '';
            statusEl.textContent = localizeMessage(t.attachReady || 'Ready ✓');
        } catch (e) {
            supportPendingImage = '';
            statusEl.textContent = localizeMessage((e && e.message) ? e.message : (t.attachFailed || 'Upload failed'));
        }
    }

    async function handleBugFile(file) {
        const t = (translations[currentLang] || translations.en);
        const wrap = document.getElementById('bug-attach-preview');
        const thumb = document.getElementById('bug-attach-thumb');
        const statusEl = document.getElementById('bug-attach-status');
        if (!wrap || !thumb || !statusEl) return;
        wrap.style.display = 'flex';
        try { thumb.src = URL.createObjectURL(file); } catch (_) {}
        statusEl.textContent = t.attachUploading || 'Uploading...';
        try {
            const url = await uploadAttachmentImage(file);
            bugPendingImage = url || '';
            statusEl.textContent = localizeMessage(t.attachReady || 'Ready ✓');
        } catch (e) {
            bugPendingImage = '';
            statusEl.textContent = localizeMessage((e && e.message) ? e.message : (t.attachFailed || 'Upload failed'));
        }
    }

    async function sendSupportMessage() {
        const ta = document.getElementById('support-text');
        const btn = document.getElementById('btn-support-send');
        const t = (translations[currentLang] || translations.en);
        if (!ta || !btn) return;
        const msg = (ta.value || '').trim();
        const img = supportPendingImage || '';
        if (!msg && !img) return;
        if (!account.userId) {
            alert(t.supportLoginRequired || 'Please log in first.');
            return;
        }
        const orig = btn.textContent;
        btn.disabled = true;
        btn.textContent = t.supportSending || 'Sending...';
        try {
            const res = await bgFetch(`${API_URL}/api/support/send`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: msg, image_url: img, topic: 'subscription' })
            });
            const data = await res.json();
            if (data.status !== 'success') {
                alert(data.detail || t.supportSendError || 'Could not send.');
                return;
            }
            ta.value = '';
            clearSupportAttach();
            await loadSupportThread(true);
        } catch (e) {
            alert(t.supportSendError || 'Could not send.');
        } finally {
            btn.disabled = false;
            btn.textContent = orig;
        }
    }

    function openSupportModal() {
        if (!modalSupport) return;
        modalSupport.style.display = 'flex';
        if (!account.userId) {
            setSupportLoggedOutState();
        } else {
            setSupportLoggedInState();
            loadSupportThread(true);
        }
        startSupportPolling();
    }

    function closeSupportModal() {
        if (modalSupport) modalSupport.style.display = 'none';
        stopSupportPolling();
    }

    const _btnSupportChat = document.getElementById('btn-support-chat');
    if (_btnSupportChat) {
        _btnSupportChat.addEventListener('click', () => {
            if (modalNotifications) modalNotifications.style.display = 'none';
            openSupportModal();
        });
    }
    const _closeSupport = document.getElementById('close-support');
    if (_closeSupport) {
        _closeSupport.addEventListener('click', () => {
            closeSupportModal();
        });
    }
    const _btnSupportSend = document.getElementById('btn-support-send');
    if (_btnSupportSend) {
        _btnSupportSend.addEventListener('click', () => {
            sendSupportMessage();
        });
    }
    const _supportText = document.getElementById('support-text');
    if (_supportText) {
        _supportText.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                sendSupportMessage();
            }
        });
    }
    // Support attach (paperclip) wiring
    const _btnSupportAttach = document.getElementById('btn-support-attach');
    const _supportFileInput = document.getElementById('support-file-input');
    if (_btnSupportAttach && _supportFileInput) {
        _btnSupportAttach.addEventListener('click', () => _supportFileInput.click());
        _supportFileInput.addEventListener('change', (ev) => {
            const f = ev.target.files && ev.target.files[0];
            if (f) handleSupportFile(f);
        });
    }
    const _supportAttachClear = document.getElementById('support-attach-clear');
    if (_supportAttachClear) _supportAttachClear.addEventListener('click', clearSupportAttach);
    // Bug-report attach wiring
    const _btnBugAttach = document.getElementById('btn-bug-attach');
    const _bugFileInput = document.getElementById('bug-file-input');
    if (_btnBugAttach && _bugFileInput) {
        _btnBugAttach.addEventListener('click', () => _bugFileInput.click());
        _bugFileInput.addEventListener('change', (ev) => {
            const f = ev.target.files && ev.target.files[0];
            if (f) handleBugFile(f);
        });
    }
    const _bugAttachClear = document.getElementById('bug-attach-clear');
    if (_bugAttachClear) _bugAttachClear.addEventListener('click', clearBugAttach);

    const newsBadge = document.getElementById('news-new-badge');
    let newsLatestPublished = null;
    let newsVisitIntent = false;

    const setNewsBadgeVisible = (visible) => {
        if (newsBadge) newsBadge.hidden = !visible;
    };

    const getNewsSeen = () => new Promise((resolve) => {
        try {
            chrome.storage.local.get([NEWS_SEEN_STORAGE_KEY], (stored) => {
                resolve(stored && stored[NEWS_SEEN_STORAGE_KEY]);
            });
        } catch (_) {
            resolve(undefined);
        }
    });

    const saveNewsSeen = (news) => new Promise((resolve) => {
        const value = {
            id: news && Number.isSafeInteger(news.id) ? news.id : null,
            publishedAt: news && news.publishedAt ? news.publishedAt : null,
            visitedAt: Date.now()
        };
        try {
            chrome.storage.local.set({ [NEWS_SEEN_STORAGE_KEY]: value }, resolve);
        } catch (_) {
            resolve();
        }
    });

    const fetchLatestPublishedNews = async () => {
        const response = await bgFetch(`${API_URL}/api/news?page=1&page_size=1`, { method: 'GET', cache: 'no-store' });
        if (!response || !response.ok) throw new Error(`news-api-${response ? response.status : 'unavailable'}`);
        const payload = await response.json();
        const items = Array.isArray(payload && payload.data) ? payload.data : [];
        const published = items.filter((item) => item && (!item.status || item.status === 'published'));
        if (!published.length) return null;
        const item = published[0];
        const id = Number(item.id);
        const publishedAt = item.published_at || item.publishedAt || item.created_at || item.createdAt || null;
        return {
            id: Number.isSafeInteger(id) ? id : null,
            publishedAt: typeof publishedAt === 'string' ? publishedAt : null
        };
    };

    const isNewsNewerThanSeen = (latest, seen) => {
        if (!latest || !seen) return false;
        const latestTime = Date.parse(latest.publishedAt || '');
        const seenTime = Date.parse(seen.publishedAt || '');
        if (Number.isFinite(latestTime) && Number.isFinite(seenTime)) {
            if (latestTime !== seenTime) return latestTime > seenTime;
            return Number.isSafeInteger(latest.id) && Number.isSafeInteger(seen.id) && latest.id > seen.id;
        }
        if (Number.isFinite(latestTime) && Number.isFinite(Number(seen.visitedAt))) {
            return latestTime > Number(seen.visitedAt);
        }
        return Number.isSafeInteger(latest.id) && Number.isSafeInteger(seen.id) && latest.id > seen.id;
    };

    const isNewsTab = (url) => {
        try {
            const parsed = new URL(url);
            const apiHost = new URL(API_URL).hostname;
            return parsed.hostname === apiHost && (parsed.pathname === '/news' || parsed.pathname.startsWith('/news/'));
        } catch (_) {
            return false;
        }
    };

    const getActiveTabUrl = () => new Promise((resolve) => {
        try {
            chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => resolve(tabs && tabs[0] && tabs[0].url || ''));
        } catch (_) {
            resolve('');
        }
    });

    setNewsBadgeVisible(false);
    const newsInitialization = (async () => {
        try {
            const [seen, activeTabUrl, latest] = await Promise.all([
                getNewsSeen(),
                getActiveTabUrl(),
                fetchLatestPublishedNews()
            ]);
            newsLatestPublished = latest;
            if (newsVisitIntent || isNewsTab(activeTabUrl)) {
                await saveNewsSeen(latest);
                setNewsBadgeVisible(false);
                return;
            }
            if (typeof seen === 'undefined') {
                // On first run, existing posts become the baseline instead of falsely appearing new.
                await saveNewsSeen(latest);
                return;
            }
            setNewsBadgeVisible(isNewsNewerThanSeen(latest, seen));
        } catch (error) {
            // Keep the badge hidden until the server confirms a published update.
            console.debug('[news] Could not refresh published news:', error && error.message);
            setNewsBadgeVisible(false);
            const seen = await getNewsSeen();
            if (typeof seen === 'undefined') {
                // Preserve this first check as the baseline so a later successful refresh
                // can still detect articles published after the API was temporarily down.
                await saveNewsSeen(null);
            }
        }
    })();

    newsButton.addEventListener('click', async () => {
        newsVisitIntent = true;
        setNewsBadgeVisible(false);
        await newsInitialization;
        await saveNewsSeen(newsLatestPublished);
        chrome.tabs.create({ url: `${API_URL}/news?lang=${currentLang === 'ua' ? 'uk' : 'en'}` });
    });

    bugButton.addEventListener('click', () => {
        modalBug.style.display = 'flex';
        document.getElementById('bug-msg').innerText = '';
        document.getElementById('bug-text').value = '';
        if (typeof clearBugAttach === 'function') clearBugAttach();
    });

    notificationsButton.addEventListener('click', async () => {
        modalNotifications.style.display = 'flex';
        await loadNotifications();
    });

    document.getElementById('close-bug').addEventListener('click', () => modalBug.style.display = 'none');
    document.getElementById('close-notifications').addEventListener('click', () => modalNotifications.style.display = 'none');
    document.getElementById('btn-mark-notifications').addEventListener('click', markNotificationsRead);
    document.getElementById('btn-submit-bug').addEventListener('click', async () => {
        const t = translations[currentLang] || translations.en;
        const text = document.getElementById('bug-text').value.trim();
        const msgDiv = document.getElementById('bug-msg');
        const img = (typeof bugPendingImage !== 'undefined' && bugPendingImage) ? bugPendingImage : '';

        if(!account.username) {
            msgDiv.style.color = '#ff4444';
            msgDiv.innerText = t.bugLoginReq;
            return;
        }
        if(text.length < 5 && !img) return;

        const btn = document.getElementById('btn-submit-bug');
        btn.innerText = t.bugSending;
        btn.style.pointerEvents = 'none';

        try {
            let res = await bgFetch(`${API_URL}/api/bug_report`, {
                method: "POST", headers: {"Content-Type": "application/json"},
                body: JSON.stringify({message: text, image_url: img})
            });
            let data = await res.json();
            if (data.status === 'success') {
                msgDiv.style.color = '#00c882';
                msgDiv.innerText = t.bugSuccess;
                if (typeof clearBugAttach === 'function') clearBugAttach();
                setTimeout(() => modalBug.style.display = 'none', 1500);
            } else {
                msgDiv.style.color = '#ff4444';
                msgDiv.innerText = data.detail || t.bugError;
            }
        } catch (e) {
            msgDiv.style.color = '#ff4444';
            msgDiv.innerText = t.bugError;
        }

        btn.innerText = t.bugSubmit;
        btn.style.pointerEvents = 'auto';
    });
    return {
        loadNotifications,
        refreshLanguage() {
            if (supportThreadSnapshot) renderSupportThread(supportThreadSnapshot.thread, supportThreadSnapshot.messages);
            void loadNotifications();
        },
    };
}
