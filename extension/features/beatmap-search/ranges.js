// Advanced controls edit the site's query. osu! still owns results, URLs and pagination.
(() => {
    const labels = {
        uk: ['Дата рангу', 'Від', 'До', 'Скинути', 'Зірки', 'Довжина'],
        en: ['Ranked date', 'From', 'To', 'Reset', 'Stars', 'Length'],
        de: ['Ranglistendatum', 'Von', 'Bis', 'Zurücksetzen', 'Sterne', 'Länge'],
        pl: ['Data rankingu', 'Od', 'Do', 'Wyczyść', 'Gwiazdki', 'Długość'],
        ja: ['ランク日', '開始', '終了', 'リセット', '星の数', '長さ'],
        zh: ['上架日期', '从', '至', '重置', '星级', '时长'],
    };
    const nameLabels = {
        uk: ['Виконавець', 'Автор мапи'],
        en: ['Artist', 'Mapper'],
        de: ['Künstler', 'Mapper'],
        pl: ['Wykonawca', 'Autor mapy'],
        ja: ['アーティスト', 'マッパー'],
        zh: ['艺术家', '谱师'],
    };
    const tagLabels = {
        uk: ['Стиль / теги', 'Пошук тегів…', 'Тегів не знайдено', 'Очистити всі теги'],
        en: ['Style / Tags', 'Search tags…', 'No tags found', 'Clear all tags'],
        de: ['Stil / Tags', 'Tags suchen…', 'Keine Tags gefunden', 'Alle Tags löschen'],
        pl: ['Styl / Tagi', 'Szukaj tagów…', 'Nie znaleziono tagów', 'Wyczyść wszystkie tagi'],
        ja: ['スタイル / タグ', 'タグを検索…', 'タグが見つかりません', 'タグを全解除'],
        zh: ['风格 / 标签', '搜索标签…', '未找到标签', '清除所有标签'],
    };
    const limits = { stars: 15, bpm: 400, ar: 10, od: 10, hp: 10, cs: 10, length: 600 };
    const aliases = {star:'stars', dr:'hp'};
    const iso = date => date.toISOString().slice(0, 10);
    const day = (value, delta = 0) => iso(new Date(Date.parse(value) + delta * 86400000));
    const firstOfMonth = value => value.slice(0, 7) + '-01';
    const monthOffset = (value, offset) => {
        const date = new Date(firstOfMonth(value));
        date.setUTCMonth(date.getUTCMonth() + offset);
        return iso(date);
    };

    // Treat quoted titles and tags as opaque, even when they contain filter-like text.
    function parseQuery(text) {
        const tokens = text.match(/(?:[^\s"]|"(?:[^"\\]|\\.)*"?)+/g) || [];
        const filters = new Map();
        for (const [index, token] of tokens.entries()) {
            const name = /^(artist|creator)[=:](?:"((?:[^"\\]|\\.)*)"|([^\s"]+))$/i.exec(token);
            if (name) {
                const key = name[1].toLowerCase();
                const entry = filters.get(key) || {indices:[]};
                entry.indices.push(index);
                entry.text = name[3] ?? name[2].replace(/\\(["\\])/g, '$1');
                filters.set(key, entry);
                continue;
            }
            const tag = /^tag[=:](?:"([^"]+)"|([^\s"]+))$/i.exec(token);
            if (tag) {
                const entry = filters.get('tag') || { indices:[], tags:new Map() };
                entry.indices.push(index);
                entry.tags.set((tag[1] || tag[2]).toLowerCase(), token);
                filters.set('tag', entry);
                continue;
            }
            const match = /^(ranked|stars?|bpm|ar|od|hp|dr|cs|length)([<>]=?|=)(.+)$/i.exec(token);
            if (!match) continue;
            const key = aliases[match[1].toLowerCase()] || match[1].toLowerCase();
            const [, , op, raw] = match;
            let lo, hi;
            if (key === 'ranked') {
                if (!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(raw)) continue;
                const start = raw.padEnd(10, '-01');
                if (!Number.isFinite(Date.parse(start)) || day(start) !== start) continue;
                const end = raw.length === 10 ? start : day(monthOffset(start, raw.length === 4 ? 12 : 1), -1);
                if (op === '=' || op.startsWith('>')) lo = op === '>' ? day(end, 1) : start;
                if (op === '=' || op.startsWith('<')) hi = op === '<' ? day(start, -1) : end;
            } else {
                if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) || !Number.isFinite(+raw)) continue;
                if (op === '=' || op.startsWith('>')) lo = +raw;
                if (op === '=' || op.startsWith('<')) hi = +raw;
            }
            const entry = filters.get(key) || { indices:[] };
            entry.indices.push(index);
            if (lo != null) { entry.lo = lo; entry.lower = op === '>' ? '>' : '>='; }
            if (hi != null) { entry.hi = hi; entry.upper = op === '<' ? '<' : '<='; }
            filters.set(key, entry);
        }
        return { tokens, filters };
    }

    function replaceFilter(text, key, values) {
        const {tokens, filters} = parseQuery(text);
        const indices = filters.get(key)?.indices || [];
        const insertAt = indices[0] ?? tokens.length;
        for (const index of indices.reverse()) tokens.splice(index, 1);
        const parts = [];
        if (key === 'artist' || key === 'creator') {
            const text = values.text.trim();
            if (text) parts.push(key + '=' + (/[\s"\\]/.test(text) ? JSON.stringify(text) : text));
        } else if (key === 'tag') {
            parts.push(...values.tags.values());
        } else if (key === 'ranked') {
            if (values.lo) parts.push('ranked>=' + values.lo);
            // The upper bound is midnight after the last selected day, in UTC.
            if (values.hi) parts.push('ranked<' + day(values.hi, 1));
        } else {
            if (values.lo != null) parts.push(key + (values.lower || '>=') + values.lo);
            if (values.hi != null) parts.push(key + (values.upper || '<=') + values.hi);
        }
        tokens.splice(insertAt, 0, ...parts);
        return tokens.join(' ');
    }

    const create = (parent, tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        parent.append(node);
        return node;
    };
    function iconButton(parent, icon, name) {
        const button = create(parent, 'button', 'vip-range-action');
        button.type = 'button';
        button.setAttribute('aria-label', name);
        create(button, 'i', 'fas fa-' + icon).setAttribute('aria-hidden', 'true');
        return button;
    }

    const displayDate = value => value ? value.split('-').reverse().join('.') : '';
    function clampDateDigits(digits) {
        if (digits.length < 2) return digits;
        const pad = n => String(n).padStart(2, '0');
        const date = Math.max(1, +digits.slice(0, 2));
        if (digits.length < 4) return pad(Math.min(date, 31)) + digits.slice(2);
        const month = Math.min(12, Math.max(1, +digits.slice(2, 4)));
        // Keep February 29 available until the user finishes the year.
        const year = digits.length === 8 ? +digits.slice(4) : 2000;
        const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
        return pad(Math.min(date, last)) + pad(month) + digits.slice(4);
    }

    function dateField(parent, name, locale, today, commit, advance) {
        const label = create(parent, 'label', '', name);
        const field = create(label, 'input');
        field.type = 'text';
        field.inputMode = 'numeric';
        field.autocomplete = 'off';
        field.placeholder = locale.startsWith('uk') ? 'ДД.ММ.РРРР' : 'DD.MM.YYYY';
        // Keep the untyped part out of the editable value and the search query.
        const mask = create(label, 'span', 'vip-date-mask');
        mask.setAttribute('aria-hidden', 'true');
        const prefix = create(mask, 'span');
        function updateMask() {
            prefix.textContent = field.value;
            mask.dataset.rest = field.value ? '00.00.2000'.slice(field.value.length) : '';
        }
        const picker = create(parent, 'input', 'vip-date-picker');
        picker.type = 'date';
        picker.tabIndex = -1;
        picker.setAttribute('aria-label', name);
        picker.min = '2007-01-01';
        picker.max = today;
        picker.onchange = () => {
            if (picker.validity.valid) commit(picker.value);
        };
        // Extend a native deletion across the separator to the next digit.
        field.onbeforeinput = event => {
            const pos = field.selectionStart;
            if (pos !== field.selectionEnd) return;
            if (event.inputType === 'deleteContentBackward' && pos === 8 && field.value.endsWith('.20')) {
                field.setSelectionRange(4, pos);
            } else if (event.inputType === 'deleteContentBackward' && field.value[pos-1] === '.') {
                field.setSelectionRange(pos-2, pos);
            } else if (event.inputType === 'deleteContentForward' && field.value[pos] === '.') {
                field.setSelectionRange(pos, pos+2);
            }
        };
        let advanceTimer;
        field.oninput = event => {
            clearTimeout(advanceTimer);
            const raw = field.value;
            const pastedIso = /^\d{4}-\d{2}-\d{2}$/.test(raw);
            let digits = (pastedIso ? displayDate(raw) : raw).replace(/\D/g, '');
            const appending = event.inputType?.startsWith('insert') && field.selectionStart === raw.length;
            if (appending && digits.length === 4) digits += '20';
            // A pasted DDMMYY has no auto-inserted century.
            if (appending && digits.length === 6 && event.data?.replace(/\D/g, '').length === 6) {
                digits = digits.slice(0,4) + '20' + digits.slice(4);
            }
            // Accept a full year typed after the automatic century as well.
            if (appending && digits.length > 8 && digits.slice(4,8) === '2020') {
                digits = digits.slice(0,4) + digits.slice(6);
            }
            digits = digits.slice(0,8);
            // Deleting or replacing a selection can temporarily shift the remaining digits.
            if (appending || digits.length === 8) digits = clampDateDigits(digits);
            let formatted = [digits.slice(0,2), digits.slice(2,4), digits.slice(4)].filter(Boolean).join('.');
            if (appending && digits.length === 2) formatted += '.';
            if (formatted !== raw) {
                const count = raw.slice(0, field.selectionStart).replace(/\D/g, '').length;
                const caret = appending ? formatted.length : count + Number(count > 2) + Number(count > 4);
                field.value = formatted;
                field.setSelectionRange(caret, caret);
            }
            updateMask();
            const value = formatted.split('.').reverse().join('-');
            const valid = digits.length === 8 && value >= picker.min && value <= today
                && Number.isFinite(Date.parse(value)) && day(value) === value;
            field.setAttribute('aria-invalid', String(digits.length === 8 && !valid));
            if (!digits || valid) commit(value);
            if (valid && appending && advance && document.activeElement === field) {
                // "20" can also be the start of a manually typed four-digit year.
                if (digits.endsWith('2020') && event.data === '0') {
                    advanceTimer = setTimeout(advance, 350);
                } else advance();
            }
        };
        field.onkeydown = event => {
            if (event.key === 'Escape' || event.key.startsWith('Arrow')) clearTimeout(advanceTimer);
            if (event.key === 'Enter') { event.preventDefault(); field.blur(); }
            if (event.key === 'Escape') {
                field.value = displayDate(picker.value);
                updateMask();
                field.removeAttribute('aria-invalid');
            }
        };
        field.onblur = () => {
            clearTimeout(advanceTimer);
            if (field.value !== displayDate(picker.value)) field.setAttribute('aria-invalid', 'true');
        };
        function update(value) {
            clearTimeout(advanceTimer);
            picker.value = value || '';
            const text = displayDate(value);
            if (field.value !== text) {
                field.value = text;
                updateMask();
            }
            field.removeAttribute('aria-invalid');
        }
        return {field, update};
    }

    function calendar(parent, words, locale, write) {
        const [title, from, to, reset] = words;
        const card = create(parent, 'div', 'vip-ranked-calendar');
        const head = create(card, 'div', 'vip-range-head');
        create(head, 'i', 'far fa-calendar-alt');
        create(head, 'strong', '', title);
        const clear = iconButton(head, 'undo', reset + ' · ' + title);
        clear.onclick = () => write('ranked', {});
        const today = iso(new Date());
        const dates = create(card, 'div', 'vip-ranked-dates');
        const fields = [from, to].map((name, i) =>
            dateField(create(dates, 'div', 'vip-date-field'), name, locale, today, value => {
                const start = i ? lo : value;
                const end = i ? value : hi;
                write('ranked', start && end && start > end ? {lo:value, hi:value} : {lo:start, hi:end});
            }, i ? null : () => {
                fields[1].field.focus({preventScroll:true});
                fields[1].field.select();
            })
        );
        fields[1].field.addEventListener('keydown', event => {
            if (event.key !== 'Backspace' || event.currentTarget.value || event.isComposing) return;
            event.preventDefault();
            const start = fields[0].field;
            start.focus({preventScroll:true});
            start.setSelectionRange(start.value.length, start.value.length);
        });
        const nav = create(card, 'div', 'vip-ranked-nav');
        const month = create(nav, 'select');
        const year = create(nav, 'select');
        const format = opts => new Intl.DateTimeFormat(locale, {...opts, timeZone:'UTC'});
        const monthName = format({month:'long'});
        for (let i=0; i<12; i++) month.add(new Option(monthName.format(Date.UTC(2020,i,1)), String(i+1).padStart(2,'0')));
        for (let y=+today.slice(0,4); y>=2007; y--) year.add(new Option(String(y)));
        const units = new Intl.DisplayNames(locale, {type:'dateTimeField'});
        month.setAttribute('aria-label', units.of('month'));
        year.setAttribute('aria-label', units.of('year'));
        const weekdays = create(card, 'div', 'vip-ranked-weekdays');
        const weekday = format({weekday:'short'});
        const fullDate = format({dateStyle:'long'});
        for (let i=0; i<7; i++) create(weekdays, 'span', '', weekday.format(Date.UTC(2024,0,1+i)));
        const days = create(card, 'div', 'vip-ranked-days');
        let cursor = firstOfMonth(today);
        let lo, hi;
        function showMonth(value) {
            cursor = firstOfMonth(value < '2007-01-01' ? '2007-01-01' : value > today ? today : value);
            year.value = cursor.slice(0,4);
            month.value = cursor.slice(5,7);
            for (const option of month.options) option.disabled = year.value + '-' + option.value > today.slice(0,7);
            const offset = (new Date(cursor).getUTCDay()+6)%7;
            const count = new Date(Date.parse(monthOffset(cursor, 1)) - 86400000).getUTCDate();
            days.replaceChildren();
            for (let i=0; i<count; i++) {
                const value = day(cursor,i);
                const button = create(days, 'button', '', i+1);
                if (!i) button.style.gridColumnStart = offset+1;
                button.type = 'button';
                button.dataset.date = value;
                button.disabled = value > today;
                button.setAttribute('aria-label', fullDate.format(new Date(value)));
                button.setAttribute('aria-pressed', String(value === lo || value === hi));
                if (value === today) button.setAttribute('aria-current', 'date');
                if (value > lo && value < hi) button.classList.add('in-range');
            }
        }
        nav.onchange = () => showMonth(year.value + '-' + month.value + '-01');
        days.onclick = event => {
            const value = event.target.dataset.date;
            if (!value) return;
            if (!lo || hi) write('ranked', {lo:value});
            else write('ranked', value < lo ? {lo:value, hi:lo} : {lo, hi:value});
        };
        return (values, initial) => {
            if (!initial && values.lo === lo && values.hi === hi) return;
            const anchor = values.hi !== hi && values.hi ? values.hi : values.lo;
            ({lo, hi} = values);
            fields[0].update(lo);
            fields[1].update(hi);
            clear.disabled = !lo && !hi;
            showMonth(anchor || cursor);
        };
    }

    function nameField(parent, key, title, write) {
        const label = create(parent, 'label', 'vip-range-name');
        label.dataset.filter = key;
        const input = create(label, 'input');
        input.type = 'search';
        input.placeholder = ' ';
        input.autocomplete = 'off';
        create(label, 'span', '', title);
        input.oninput = () => write(key, {text:input.value});
        return ({text = ''}) => {
            // Preserve the caret and trailing space while typing a multi-word name.
            if (input.value.trim() !== text) input.value = text;
        };
    }

    // The query and range inputs always use seconds. Only the editable fields show m:ss.
    function formatLength(seconds) {
        const total = Math.round(seconds);
        return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
    }

    function parseLength(text) {
        const time = /^(\d+):([0-5]?\d)$/.exec(text);
        const seconds = time ? Number(time[1]) * 60 + Number(time[2]) : Number(text);
        return (time || /^\d+$/.test(text)) && Number.isSafeInteger(seconds) ? seconds : NaN;
    }

    function slider(parent, key, words, write) {
        const isLength = key === 'length';
        const format = isLength ? formatLength : String;
        const name = key === 'stars' ? words[4] : isLength ? words[5] : key.toUpperCase();
        const unbounded = key === 'stars' || key === 'bpm' || isLength;
        const card = create(parent, 'div', 'vip-range-card');
        card.dataset.filter = key;
        create(card, 'strong', '', name);
        const controls = create(card, 'div', 'vip-range-controls');
        const clear = iconButton(card, 'undo', words[3] + ' · ' + name);
        clear.onclick = () => write(key, {});
        const rail = create(controls, 'div', 'vip-range-rail');
        let values = {}, max = limits[key];
        const fields = ['lo','hi'].map((side, i) => {
            const label = name + ' · ' + words[i+1];
            const number = create(controls, 'input', 'vip-range-number');
            if (isLength) {
                number.type = 'text';
                number.autocomplete = 'off';
                number.title = label + ' (m:ss)';
            } else {
                number.type = 'number';
                number.step = '0.1';
                number.min = '0';
            }
            number.setAttribute('aria-label', label);
            const thumb = create(rail, 'input', 'vip-setting-range');
            thumb.type = 'range';
            thumb.min = '0';
            thumb.step = key === 'bpm' || isLength ? '1' : number.step;
            thumb.setAttribute('aria-label', label);
            const change = value => {
                const next = {...values};
                if (value != null) {
                    const minValue = i ? values.lo ?? 0 : 0;
                    const maxValue = i ? Infinity : values.hi ?? Infinity;
                    value = Math.max(minValue, Math.min(maxValue, value));
                }
                next[side] = value;
                next[i ? 'upper' : 'lower'] = i ? '<=' : '>=';
                write(key, next);
            };
            thumb.oninput = () => change(+thumb.value === (i ? max : 0) ? null : +thumb.value);
            const readValue = () => isLength ? parseLength(number.value.trim()) : number.valueAsNumber;
            number.onchange = () => {
                if (!number.value.trim()) return change(null);
                const value = readValue();
                if (Number.isFinite(value)) change(value);
                else number.value = values[side] == null ? '' : format(values[side]);
            };
            const step = up => {
                const value = readValue();
                if (Number.isFinite(value)) thumb.value = value;
                if (up) thumb.stepUp();
                else thumb.stepDown();
                thumb.dispatchEvent(new Event('input'));
            };
            number.addEventListener('wheel', event => {
                if (event.ctrlKey || !event.deltaY) return;
                event.preventDefault();
                step(event.deltaY < 0);
            }, {passive:false});
            number.onkeydown = event => {
                if (event.key === 'Enter') { event.preventDefault(); number.blur(); }
                if (isLength && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
                    event.preventDefault();
                    step(event.key === 'ArrowUp');
                }
            };
            return {thumb, number};
        });
        // A press on the track keeps the same thumb for the entire drag.
        let drag;
        function moveBound(event) {
            if (event.pointerId !== drag?.id) return;
            const {thumb, left, length} = drag;
            const previous = thumb.value;
            thumb.value = max * (event.clientX - left) / length;
            if (thumb.value !== previous) thumb.dispatchEvent(new Event('input'));
        }
        rail.onpointerdown = event => {
            if (drag || event.target !== rail || event.button !== 0) return;
            event.preventDefault();
            rail.setPointerCapture(event.pointerId);
            const rect = rail.getBoundingClientRect();
            const width = parseFloat(getComputedStyle(rail).getPropertyValue('--vip-range-thumb'));
            const left = rect.left + width / 2;
            const length = rect.width - width;
            const value = max * (event.clientX - left) / length;
            const middle = (+fields[0].thumb.value + +fields[1].thumb.value) / 2;
            const {thumb} = fields[Number(value > middle)];
            drag = {id:event.pointerId, thumb, left, length};
            thumb.focus({preventScroll:true});
            moveBound(event);
        };
        rail.onpointermove = moveBound;
        rail.onpointerup = rail.onpointercancel = rail.onlostpointercapture = event => {
            if (event.pointerId !== drag?.id) return;
            if (event.type === 'pointerup') moveBound(event);
            drag = null;
        };
        return (next, force) => {
            if (!force && next.lo === values.lo && next.hi === values.hi) {
                values = next;
                return;
            }
            values = next;
            max = Math.max(limits[key], Math.ceil(next.hi || 0), Math.ceil(next.lo || 0));
            for (const [i, {thumb, number}] of fields.entries()) {
                const value = i ? next.hi : next.lo;
                const end = i ? max : 0;
                thumb.max = max;
                thumb.value = value ?? end;
                number.placeholder = i && unbounded ? '∞' : format(end);
                number.value = value == null ? '' : format(value);
                if (isLength) thumb.setAttribute('aria-valuetext', number.value || number.placeholder);
                rail.style.setProperty(i ? '--high' : '--low', (100 * +thumb.value / max) + '%');
            }
            fields[0].thumb.style.zIndex = next.hi === max && next.lo === max ? '2' : '';
            clear.disabled = next.lo == null && next.hi == null;
            card.classList.toggle('has-value', !clear.disabled);
        };
    }

    function tagPicker(box, language, catalog, write) {
        const {groups, display} = catalog;
        const [title, placeholder, noResults, clearLabel] = tagLabels[language] || tagLabels.en;
        box.setAttribute('aria-label', title);
        const head = create(box, 'div', 'vip-tags-head');
        const search = create(head, 'input', 'vip-tags-search');
        search.type = 'search';
        search.autofocus = true;
        search.placeholder = placeholder;
        search.setAttribute('aria-label', placeholder);
        const clearAll = create(head, 'button', 'vip-tags-clear', clearLabel);
        clearAll.type = 'button';
        const list = create(box, 'div', 'vip-tags-list');
        const empty = create(box, 'div', 'vip-tags-empty', noResults);
        const options = new Map();
        let selected;
        for (const {group, items} of groups) {
            const section = create(list, 'div');
            create(section, 'strong', '', group);
            for (const name of items) {
                const key = name.toLowerCase();
                const label = create(section, 'label');
                const check = create(label, 'input');
                check.type = 'checkbox';
                check.value = name;
                create(label, 'span', '', display(name));
                options.set(key, check);
                check.onchange = () => {
                    const tags = new Map(selected);
                    if (check.checked) tags.set(key, 'tag="' + name + '"');
                    else tags.delete(key);
                    write('tag', {tags});
                };
            }
        }
        clearAll.onclick = () => write('tag', {tags:new Map()});
        search.oninput = () => {
            const terms = search.value.trim().toLowerCase().split(/\s+/);
            for (const [key, check] of options) {
                check.parentElement.hidden = !terms.every(term => key.includes(term));
            }
            for (const section of list.children) section.hidden = !section.querySelector('label:not([hidden])');
            empty.hidden = !!list.querySelector('label:not([hidden])');
            list.scrollTop = 0;
        };
        empty.hidden = true;
        box.addEventListener('beforetoggle', event => {
            if (event.newState === 'closed' && search.value) {
                search.value = '';
                search.oninput();
            }
        });
        search.onkeydown = event => {
            if (event.key === 'Enter') event.preventDefault();
            if (event.key === 'Escape') {
                event.preventDefault();
                box.hidePopover();
            }
        };
        return ({tags = new Map()}) => {
            if (tags.size === selected?.size && [...tags].every(([key, token]) => selected.get(key) === token)) return;
            selected = tags;
            for (const [key, check] of options) check.checked = tags.has(key);
            clearAll.hidden = !tags.size;
        };
    }

    let sequence = 0;
    function mount(row, createMore, updateMore, catalog) {
        const root = row.closest('.beatmapsets-search:not(.beatmapsets-search--sticky)');
        const selector = 'input.beatmapsets-search__input:not(:disabled)';
        const input = root?.querySelector(selector);
        if (!input) return;
        const container = document.createElement('div');
        container.className = 'vip-search-ranges';
        const more = createMore('vip-search-more', '');
        const panel = create(container, 'div', 'vip-range-panel');
        container.append(more);
        panel.id = 'vip-range-panel-' + ++sequence;
        panel.hidden = true;
        more.setAttribute('aria-controls', panel.id);
        updateMore(more, false);
        row.after(container);

        const controller = new AbortController();
        const {signal} = controller;
        const editors = new Map();
        const locale = document.documentElement.lang.replaceAll('_','-') || 'en';
        const language = locale.toLowerCase().split('-')[0];
        const tagButton = catalog && root.querySelector('button.beatmapsets-search__icon:has(.fa-tag), button.beatmapsets-search__icon--tags');
        const tagBox = tagButton && create(container, 'div', 'vip-tags-box');
        let lastQuery;
        function sync(query, force = false) {
            if (panel.hidden && !tagBox?.matches(':popover-open')) return;
            if (!force && query === lastQuery) return;
            lastQuery = query;
            const {filters} = parseQuery(query);
            for (const [key, update] of editors) {
                if (key === 'tag' ? tagBox.matches(':popover-open') : !panel.hidden) {
                    update(filters.get(key) || {}, force);
                }
            }
        }
        function write(key, values) {
            const field = root.querySelector(selector);
            if (!field) return;
            const next = replaceFilter(field.value, key, values);
            if (next === field.value) {
                // Restore a thumb that was dragged past the other bound.
                editors.get(key)(parseQuery(next).filters.get(key) || {}, true);
                return;
            }
            // Use the native setter so React receives the same change as typed input.
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, next);
            field.dispatchEvent(new Event('input', {bubbles:true}));
            sync(field.value);
        }
        if (tagBox) {
            tagBox.id = panel.id + '-tags';
            tagBox.popover = 'auto';
            const originalTarget = tagButton.getAttribute('popovertarget');
            tagButton.setAttribute('popovertarget', tagBox.id);
            // Let the button's popover action run without also opening osu!'s React picker.
            tagButton.addEventListener('click', event => event.stopPropagation(), {capture:true, signal});
            function positionTags() {
                const rect = tagButton.getBoundingClientRect();
                const gap = 6, edge = 8;
                const viewport = document.documentElement.clientWidth;
                const width = Math.min(500, viewport - 2 * edge);
                const below = innerHeight - rect.bottom;
                const above = below < 240 && rect.top > below;
                tagBox.style.width = width + 'px';
                tagBox.style.left = Math.max(edge, Math.min(rect.right - width, viewport - width - edge)) + 'px';
                tagBox.style.top = above ? 'auto' : rect.bottom + gap + 'px';
                tagBox.style.bottom = above ? innerHeight - rect.top + gap + 'px' : 'auto';
                tagBox.style.maxHeight = Math.min(400, (above ? rect.top : below) - gap - edge) + 'px';
            }
            tagBox.addEventListener('beforetoggle', event => {
                if (event.newState === 'closed') {
                    window.removeEventListener('resize', positionTags);
                    window.removeEventListener('scroll', positionTags);
                    return;
                }
                if (!editors.has('tag')) editors.set('tag', tagPicker(tagBox, language, catalog, write));
                editors.get('tag')(parseQuery(root.querySelector(selector)?.value || '').filters.get('tag') || {});
                positionTags();
                window.addEventListener('resize', positionTags, {signal});
                window.addEventListener('scroll', positionTags, {signal});
            }, {signal});
            signal.addEventListener('abort', () => {
                if (originalTarget == null) tagButton.removeAttribute('popovertarget');
                else tagButton.setAttribute('popovertarget', originalTarget);
            });
        }
        function build() {
            const words = labels[language] || labels.en;
            editors.set('ranked', calendar(panel, words, locale, write));
            const filters = create(panel, 'div', 'vip-range-filters');
            const [artist, creator] = nameLabels[language] || nameLabels.en;
            editors.set('artist', nameField(filters, 'artist', artist, write));
            editors.set('creator', nameField(filters, 'creator', creator, write));
            const sliders = create(filters, 'div', 'vip-range-sliders');
            for (const key of Object.keys(limits)) editors.set(key, slider(sliders, key, words, write));
        }
        more.onclick = () => {
            if (!editors.has('ranked')) build();
            panel.hidden = !panel.hidden;
            updateMore(more, !panel.hidden);
            if (!panel.hidden) sync(root.querySelector(selector)?.value || '', true);
        };
        document.addEventListener('input', event => {
            if (event.target.matches?.(selector)) sync(event.target.value);
        }, {signal});
        const observer = new MutationObserver(() => sync(root.querySelector(selector)?.value || ''));
        observer.observe(input, {attributes:true, attributeFilter:['value']});
        return () => {
            controller.abort();
            observer.disconnect();
            container.remove();
        };
    }
    globalThis.VipBeatmapSearchRanges = Object.freeze({mount});
})();
