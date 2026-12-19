// ==UserScript==
// @name         iMessage Dark — Assets, Ringtone, Favicon & Utilities for MAX
// @namespace    https://github.com/vlsh1x/assets
// @version      8.1
// @description  Apple iMessage Liquid Glass suite for web.max.ru: wallpaper, custom call ringtone with fade, favicon & tab title, link favicons, code blocks with copy button
// @author       vlsh1x
// @match        *://web.max.ru/*
// @match        *://max.ru/*
// @updateURL    https://cdn.jsdelivr.net/gh/vlsh1x/assets@main/iMessage/server.user.js
// @downloadURL  https://cdn.jsdelivr.net/gh/vlsh1x/assets@main/iMessage/server.user.js
// @grant        unsafeWindow
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @connect      cdn.jsdelivr.net
// @connect      githubusercontent.com
// @connect      google.com
// @connect      gstatic.com
// @connect      duckduckgo.com
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    /* ======================================================================
       CONFIG
       ====================================================================== */
    const DEBUG = false;

    const RAW_BASE = 'https://cdn.jsdelivr.net/gh/vlsh1x/assets@main/';
    const RAW_FALLBACK = 'https://raw.githubusercontent.com/vlsh1x/assets/main/';

    // Каждый ассет: список источников (пробуются по очереди до успеха)
    const ASSETS = {
        wallpaper: {
            urls: [RAW_BASE + '7d7f8dca5fd0fe45850ebd0f23dd6ef5.jpg',
                   RAW_FALLBACK + '7d7f8dca5fd0fe45850ebd0f23dd6ef5.jpg']
        },
        ringtone: {
            urls: [RAW_BASE + 'Mitski%20-%20Washing%20Machine%20Heart.mp3',
                   RAW_FALLBACK + 'Mitski%20-%20Washing%20Machine%20Heart.mp3']
        },
        favicon: {
            urls: [RAW_BASE + 'Dia___Dark__Liquid_Glass__OLc3Gb7dDH_lowResPng-305345ee12.png',
                   RAW_FALLBACK + 'Dia___Dark__Liquid_Glass__OLc3Gb7dDH_lowResPng-305345ee12.png']
        }
    };

    const RINGTONE_VOLUME = 0.85;
    const FADE_IN_MS = 320;
    const FADE_OUT_MS = 260;
    const BACKUP_INTERVAL_MS = 1000;
    const FAVICON_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 дней
    const FAVICON_CACHE_KEY = 'imax-favcache-v1';
    const FAVICON_CACHE_LIMIT = 120;
    const INCOMING_SELECTOR = '[data-testid="calls:incoming-dialog"]';

    /* ======================================================================
       UTILITIES
       ====================================================================== */
    const log = (...args) => { if (DEBUG) console.log('[iMessage Theme]', ...args); };
    const warn = (...args) => console.warn('[iMessage Theme]', ...args);
    const error = (...args) => console.error('[iMessage Theme]', ...args);

    // GM-совместимый слой: GM_xmlhttpRequest / GM.xmlHttpRequest / fetch
    const gmXhr = (() => {
        if (typeof GM_xmlhttpRequest === 'function') return GM_xmlhttpRequest;
        if (typeof GM !== 'undefined' && typeof GM.xmlHttpRequest === 'function') return GM.xmlHttpRequest.bind(GM);
        return null;
    })();

    function fetchAsBlobUrl(url, timeoutMs = 20000) {
        return new Promise((resolve, reject) => {
            if (gmXhr) {
                let settled = false;
                const done = (fn, arg) => { if (!settled) { settled = true; fn(arg); } };
                try {
                    gmXhr({
                        method: 'GET',
                        url: url,
                        responseType: 'blob',
                        timeout: timeoutMs,
                        onload: (res) => {
                            if (res.status >= 200 && res.status < 300 && res.response) {
                                done(resolve, URL.createObjectURL(res.response));
                            } else {
                                done(reject, new Error('HTTP ' + res.status + ' for ' + url));
                            }
                        },
                        onerror: () => done(reject, new Error('Network error for ' + url)),
                        ontimeout: () => done(reject, new Error('Timeout for ' + url))
                    });
                } catch (e) {
                    done(reject, e);
                }
            } else {
                // Фолбэк без GM (работает для CDN с CORS-заголовками)
                fetch(url, { cache: 'force-cache' })
                    .then((res) => {
                        if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
                        return res.blob();
                    })
                    .then((blob) => resolve(URL.createObjectURL(blob)))
                    .catch(reject);
            }
        });
    }

    // Пробует источники по очереди, между попытками — пауза
    async function loadFirstAvailable(urls, retries = 2) {
        let lastErr = null;
        for (let attempt = 0; attempt <= retries; attempt++) {
            for (const url of urls) {
                try {
                    return await fetchAsBlobUrl(url);
                } catch (e) {
                    lastErr = e;
                    warn('Источник недоступен, пробую следующий:', e.message);
                }
            }
            if (attempt < retries) {
                await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
            }
        }
        throw lastErr || new Error('Все источники недоступны');
    }

    // Безопасный localStorage (может быть запрещён в приватных режимах)
    const storage = (() => {
        try {
            const t = '__imax_test__';
            localStorage.setItem(t, '1');
            localStorage.removeItem(t);
            return localStorage;
        } catch (e) { return null; }
    })();

    function safeGetJSON(key) {
        if (!storage) return null;
        try { return JSON.parse(storage.getItem(key)); } catch (e) { return null; }
    }

    function safeSetJSON(key, value) {
        if (!storage) return;
        try { storage.setItem(key, JSON.stringify(value)); } catch (e) { /* переполнение — игнорируем */ }
    }

    async function dataUrlToBlobUrl(dataUrl) {
        const blob = await (await fetch(dataUrl)).blob();
        return URL.createObjectURL(blob);
    }

    /* ======================================================================
       STATE
       ====================================================================== */
    let wallpaperBlobUrl = '';
    let ringtoneBlobUrl = '';
    let faviconBlobUrl = '';
    let customAudio = null;
    let isIncomingActive = false;
    let fadeTimer = null;
    let wallpaperImg = null;
    const faviconMemCache = new Map(); // domain -> blobUrl | null

    /* ======================================================================
       WALLPAPER
       ====================================================================== */
    // Хосты для обоев: .background выпилен из нового DOM MAX — пробуем по порядку
    const WALLPAPER_HOSTS = ['.background', '.history.svelte-3850xr', '.openedChat.svelte-1prjz03', 'main'];

    function applyWallpaper() {
        if (!wallpaperBlobUrl) return;
        const root = document.documentElement;
        if (root.style.getPropertyValue('--custom-wallpaper') === '') {
            root.style.setProperty('--custom-wallpaper', `url("${wallpaperBlobUrl}")`, 'important');
        }

        let bg = null;
        for (const sel of WALLPAPER_HOSTS) {
            bg = document.querySelector(sel);
            if (bg) break;
        }
        if (!bg) return;

        if (!wallpaperImg || !bg.contains(wallpaperImg)) {
            wallpaperImg = bg.querySelector('#max-custom-wp-img');
            if (!wallpaperImg) {
                wallpaperImg = document.createElement('img');
                wallpaperImg.id = 'max-custom-wp-img';
                wallpaperImg.alt = '';
                wallpaperImg.setAttribute('aria-hidden', 'true');
                wallpaperImg.draggable = false;
                // absolute внутри хоста: .history имеет position:relative и overflow:hidden,
                // fixed при отсутствии .background перекрыл бы сайдбар
                const isAppLayer = bg.classList.contains('background');
                Object.assign(wallpaperImg.style, {
                    position: isAppLayer ? 'fixed' : 'absolute',
                    inset: '0',
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    zIndex: '0',
                    pointerEvents: 'none'
                });
                bg.prepend(wallpaperImg);
            }
            wallpaperImg.src = wallpaperBlobUrl;
            wallpaperImg.decode && wallpaperImg.decode().catch(() => {});
        }
    }

    /* ======================================================================
       FAVICON & TAB TITLE
       ====================================================================== */
    function extractUnreadCount(title) {
        const leading = title.match(/^\((\d+)\)\s*/);
        if (leading) return { count: parseInt(leading[1], 10), raw: leading[0] };
        const trailing = title.match(/\s*\((\d+)\)\s*$/);
        if (trailing) return { count: parseInt(trailing[1], 10), raw: trailing[0] };
        return null;
    }

    function applyFaviconAndTitle() {
        // Заголовок: "(N) iMessage" или "iMessage"
        const unread = extractUnreadCount(document.title);
        const targetTitle = unread ? `(${unread.count}) iMessage` : 'iMessage';
        if (document.title !== targetTitle) {
            document.title = targetTitle;
        }

        if (!faviconBlobUrl || !document.head) return;
        document.documentElement.style.setProperty('--custom-header-icon', `url("${faviconBlobUrl}")`, 'important');

        const links = document.querySelectorAll("link[rel*='icon']");
        if (links.length > 0) {
            links.forEach((link) => {
                if (link.href !== faviconBlobUrl) {
                    link.href = faviconBlobUrl;
                    link.type = 'image/png';
                }
            });
        } else {
            const newLink = document.createElement('link');
            newLink.rel = 'icon';
            newLink.type = 'image/png';
            newLink.href = faviconBlobUrl;
            document.head.appendChild(newLink);
        }
    }

    /* ======================================================================
       ASSET LOADING (с ретраями)
       ====================================================================== */
    async function loadAssets() {
        try {
            const [wp, ring, fav] = await Promise.all([
                loadFirstAvailable(ASSETS.wallpaper.urls),
                loadFirstAvailable(ASSETS.ringtone.urls),
                loadFirstAvailable(ASSETS.favicon.urls)
            ]);
            wallpaperBlobUrl = wp;
            ringtoneBlobUrl = ring;
            faviconBlobUrl = fav;
            log('Все ассеты загружены');
            applyWallpaper();
            applyFaviconAndTitle();
        } catch (err) {
            error('Ошибка загрузки ассетов, повтор через 8 секунд:', err);
            setTimeout(loadAssets, 8000);
        }
    }

    /* ======================================================================
       LINK FAVICONS (с кэшем в localStorage и DDG-фолбэком)
       ====================================================================== */
    function readFaviconDiskCache() {
        const data = safeGetJSON(FAVICON_CACHE_KEY);
        return (data && typeof data === 'object') ? data : {};
    }

    function writeFaviconDiskCache(cache) {
        // Чистим просроченные и ограничиваем размер
        const now = Date.now();
        const entries = Object.entries(cache)
            .filter(([, v]) => v && v.t && (now - v.t) < FAVICON_TTL_MS)
            .sort((a, b) => b[1].t - a[1].t)
            .slice(0, FAVICON_CACHE_LIMIT);
        safeSetJSON(FAVICON_CACHE_KEY, Object.fromEntries(entries));
    }

    async function getFaviconBlob(domain) {
        if (faviconMemCache.has(domain)) return faviconMemCache.get(domain);

        // 1. Дисковый кэш (data URL)
        const disk = readFaviconDiskCache();
        const cached = disk[domain];
        if (cached && cached.d && (Date.now() - cached.t) < FAVICON_TTL_MS) {
            try {
                const blobUrl = await dataUrlToBlobUrl(cached.d);
                faviconMemCache.set(domain, blobUrl);
                return blobUrl;
            } catch (e) { /* кэш повреждён — идём в сеть */ }
        }

        // 2. Сеть: Google S2, затем DuckDuckGo
        const sources = [
            `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`,
            `https://icons.duckduckgo.com/ip3/${domain}.ico`
        ];
        for (const url of sources) {
            try {
                const blobUrl = await fetchAsBlobUrl(url, 8000);
                faviconMemCache.set(domain, blobUrl);
                // Сохраняем как data URL в кэш
                try {
                    const res = await fetch(blobUrl);
                    const blob = await res.blob();
                    if (blob && blob.size > 0 && blob.size < 64 * 1024) {
                        const reader = new FileReader();
                        const dataUrl = await new Promise((resolve, reject) => {
                            reader.onload = () => resolve(reader.result);
                            reader.onerror = reject;
                            reader.readAsDataURL(blob);
                        });
                        disk[domain] = { d: dataUrl, t: Date.now() };
                        writeFaviconDiskCache(disk);
                    }
                } catch (e) { /* кэш не критичен */ }
                return blobUrl;
            } catch (e) { /* пробуем следующий источник */ }
        }

        faviconMemCache.set(domain, null);
        return null;
    }

    function enhanceLinks(root = document.body) {
        if (!root || !root.querySelectorAll) return;
        const links = root.querySelectorAll('.bubbleContent a[href^="http"]');

        links.forEach(async (link) => {
            if (
                link.querySelector('.max-link-favicon') ||
                link.dataset.faviconLoading === '1' ||
                link.closest('aside, nav, .wrapper') ||
                link.hostname.includes('max.ru') ||
                link.querySelector('img, svg, div')
            ) {
                return;
            }

            try {
                const domain = new URL(link.href).hostname;
                if (!domain) return;

                link.dataset.faviconLoading = '1';
                link.classList.add('max-enhanced-link');
                link.setAttribute('rel', 'noopener noreferrer');

                const blobUrl = await getFaviconBlob(domain);
                delete link.dataset.faviconLoading;

                if (!blobUrl || link.querySelector('.max-link-favicon')) return;

                const icon = document.createElement('img');
                icon.className = 'max-link-favicon';
                icon.src = blobUrl;
                icon.alt = '';
                icon.loading = 'lazy';
                icon.draggable = false;
                link.prepend(icon);
            } catch (e) {
                delete link.dataset.faviconLoading;
            }
        });
    }

    /* ======================================================================
       RINGTONE (с плавным появлением/затуханием)
       ====================================================================== */
    function fadeIn(audio, targetVolume, durationMs) {
        stopFades();
        const startVolume = 0;
        const startTime = performance.now();
        const step = (now) => {
            if (!isIncomingActive || audio !== customAudio) return;
            const p = Math.min(1, (now - startTime) / durationMs);
            audio.volume = startVolume + (targetVolume - startVolume) * p;
            if (p < 1) fadeTimer = requestAnimationFrame(step);
        };
        fadeTimer = requestAnimationFrame(step);
    }

    function fadeOutAndPause(audio, durationMs) {
        stopFades();
        const startVolume = audio.volume;
        const startTime = performance.now();
        const step = (now) => {
            if (audio !== customAudio) return;
            const p = Math.min(1, (now - startTime) / durationMs);
            audio.volume = startVolume * (1 - p);
            if (p < 1) {
                fadeTimer = requestAnimationFrame(step);
            } else {
                audio.pause();
                audio.currentTime = 0;
                audio.volume = RINGTONE_VOLUME;
            }
        };
        fadeTimer = requestAnimationFrame(step);
    }

    function stopFades() {
        if (fadeTimer) {
            cancelAnimationFrame(fadeTimer);
            fadeTimer = null;
        }
    }

    function startCustomRingtone() {
        if (!ringtoneBlobUrl) return;
        try {
            if (!customAudio || customAudio.src !== ringtoneBlobUrl) {
                if (customAudio) { customAudio.pause(); }
                customAudio = new Audio(ringtoneBlobUrl);
                customAudio.loop = true;
                customAudio.volume = 0;
            }
            customAudio.currentTime = 0;
            customAudio.volume = 0;
            const playPromise = customAudio.play();
            if (playPromise && playPromise.catch) {
                playPromise
                    .then(() => fadeIn(customAudio, RINGTONE_VOLUME, FADE_IN_MS))
                    .catch((err) => {
                        log('Автовоспроизведение заблокировано, жду жест пользователя:', err && err.name);
                        armAutoplayRecovery();
                    });
            }
        } catch (e) { /* ignore */ }
    }

    function stopCustomRingtone() {
        if (!customAudio) return;
        try {
            fadeOutAndPause(customAudio, FADE_OUT_MS);
        } catch (e) {
            customAudio.pause();
        }
    }

    // Если браузер заблокировал autoplay — запускаем рингтон после первого клика/клавиши
    let autoplayRecoveryArmed = false;
    function armAutoplayRecovery() {
        if (autoplayRecoveryArmed || !isIncomingActive || !customAudio) return;
        autoplayRecoveryArmed = true;
        const retry = () => {
            window.removeEventListener('pointerdown', retry, true);
            window.removeEventListener('keydown', retry, true);
            autoplayRecoveryArmed = false;
            if (isIncomingActive && customAudio) {
                customAudio.play()
                    .then(() => fadeIn(customAudio, RINGTONE_VOLUME, FADE_IN_MS))
                    .catch(() => {});
            }
        };
        window.addEventListener('pointerdown', retry, true);
        window.addEventListener('keydown', retry, true);
    }

    /* ======================================================================
       INCOMING CALL DETECTION
       ====================================================================== */
    function isElementVisible(el) {
        if (!el) return false;
        if (typeof el.checkVisibility === 'function') {
            try {
                return el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: false, checkDisplayNone: true });
            } catch (e) { /* фолбэк ниже */ }
        }
        // offsetParent === null у position:fixed — проверяем клиентские прямоугольники
        if (el.getClientRects().length === 0) return false;
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden';
    }

    function pauseForeignMedia() {
        // Глушим уже играющие медиа при входящем звонке (не наш рингтон)
        document.querySelectorAll('video, audio').forEach((m) => {
            if (m === customAudio) return;
            try {
                if (!m.paused) m.pause();
                m.muted = true;
            } catch (e) { /* ignore */ }
        });
    }

    function checkIncomingDialog() {
        const dialog = document.querySelector(INCOMING_SELECTOR);
        const visible = isElementVisible(dialog);

        if (visible && !isIncomingActive) {
            isIncomingActive = true;
            pauseForeignMedia();
            startCustomRingtone();
        } else if (!visible && isIncomingActive) {
            isIncomingActive = false;
            stopCustomRingtone();
        }
    }

    /* ======================================================================
       SILENCE NATIVE RINGTONE (WebAudio + Media elements)
       ====================================================================== */
    const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

    const OrigAudioContext = pageWin.AudioContext || pageWin.webkitAudioContext;
    if (OrigAudioContext) {
        const origCreateBufferSource = OrigAudioContext.prototype.createBufferSource;
        OrigAudioContext.prototype.createBufferSource = function () {
            const source = origCreateBufferSource.apply(this, arguments);
            const origStart = source.start;
            source.start = function () {
                if (isIncomingActive || document.querySelector(INCOMING_SELECTOR)) return;
                return origStart.apply(this, arguments);
            };
            return source;
        };
    }

    const origMediaPlay = pageWin.HTMLMediaElement.prototype.play;
    pageWin.HTMLMediaElement.prototype.play = function () {
        const isIncoming = isIncomingActive || Boolean(document.querySelector(INCOMING_SELECTOR));
        if (isIncoming && this !== customAudio) {
            this.muted = true;
            try { this.pause(); } catch (e) { /* ignore */ }
            return Promise.resolve();
        }
        return origMediaPlay.apply(this, arguments);
    };

    /* ======================================================================
       CODE BLOCKS (``` fences, язык, кнопка копирования)
       ====================================================================== */
    // Язык распознаётся только если после него есть перенос строки,
    // поэтому инлайн-конструкции вида ```foo``` считаются кодом
    const FENCE_RE = /```(?:([a-zA-Z0-9_+\-#.]*)[ \t]*\r?\n)?([\s\S]*?)```/g;

    function parseCodeSegments(raw) {
        FENCE_RE.lastIndex = 0;
        const segments = [];
        let last = 0;
        let m;
        while ((m = FENCE_RE.exec(raw)) !== null) {
            if (m.index > last) segments.push({ type: 'text', value: raw.slice(last, m.index) });
            segments.push({
                type: 'code',
                lang: (m[1] || '').trim(),
                value: m[2].replace(/\r/g, '').replace(/^\n+|\n+$/g, '')
            });
            last = FENCE_RE.lastIndex;
        }
        if (last < raw.length) segments.push({ type: 'text', value: raw.slice(last) });
        return segments.some((s) => s.type === 'code') ? segments : null;
    }

    async function copyText(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (e) {
            // Фолбэк для не-secure контекста
            try {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
                document.body.appendChild(ta);
                ta.select();
                const ok = document.execCommand('copy');
                ta.remove();
                return ok;
            } catch (e2) {
                return false;
            }
        }
    }

    function enhanceCodeBlocks(root = document.body) {
        if (!root || !root.querySelectorAll) return;

        const textNodes = root.querySelectorAll('.bubbleContent .text, .bubbleContent [class*="text"]');

        textNodes.forEach((el) => {
            if (el.dataset.codeParsed === '1' || el.querySelector('.max-code-wrapper')) return;
            // Не трогаем элементы, где есть «богатый» контент — иначе потеряем ссылки/картинки
            if (el.querySelector('a[href], img, video, audio, iframe, button, table')) return;
            const raw = el.innerText || '';
            if (!raw.includes('```')) return;

            const segments = parseCodeSegments(raw);
            if (!segments) return;

            el.dataset.codeParsed = '1';
            el.innerHTML = '';

            segments.forEach((seg) => {
                if (!seg.value && seg.type === 'text') return;

                if (seg.type === 'text') {
                    const span = document.createElement('span');
                    span.textContent = seg.value;
                    el.appendChild(span);
                } else {
                    const codeBox = document.createElement('div');
                    codeBox.className = 'max-code-wrapper';
                    codeBox.setAttribute('data-lang', (seg.lang || 'CODE').toUpperCase());
                    codeBox.textContent = seg.value;

                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'max-copy-code-btn';
                    btn.textContent = 'Копировать';

                    btn.onclick = async (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const ok = await copyText(seg.value);
                        btn.textContent = ok ? 'Скопировано ✓' : 'Ошибка';
                        setTimeout(() => { btn.textContent = 'Копировать'; }, 1500);
                    };

                    codeBox.appendChild(btn);
                    el.appendChild(codeBox);
                }
            });
        });
    }

    /* ======================================================================
       OBSERVERS & STARTUP
       ====================================================================== */
    function startObservers() {
        if (!document.body) {
            requestAnimationFrame(startObservers);
            return;
        }
        applyWallpaper();
        applyFaviconAndTitle();
        enhanceLinks();
        enhanceCodeBlocks();

        // rAF-батчинг: обрабатываем мутации один раз на кадр, а не на каждую
        const pendingNodes = new Set();
        let scheduled = false;

        function processPending() {
            scheduled = false;
            applyWallpaper();
            applyFaviconAndTitle();
            checkIncomingDialog();
            if (pendingNodes.size) {
                for (const node of pendingNodes) {
                    if (node && node.nodeType === 1 && document.contains(node)) {
                        enhanceLinks(node);
                        enhanceCodeBlocks(node);
                    }
                }
                pendingNodes.clear();
            }
        }

        function schedule() {
            if (!scheduled) {
                scheduled = true;
                requestAnimationFrame(processPending);
            }
        }

        const observer = new MutationObserver((mutations) => {
            for (const m of mutations) {
                for (const node of m.addedNodes) {
                    if (node.nodeType === 1) pendingNodes.add(node);
                }
            }
            schedule();
        });
        observer.observe(document.documentElement, { childList: true, subtree: true });

        // Страховочный цикл: дешёвые проверки + полный проход по ссылкам/коду
        let tick = 0;
        setInterval(() => {
            tick++;
            applyFaviconAndTitle();
            checkIncomingDialog();
            applyWallpaper();
            if (tick % 2 === 0) {
                enhanceLinks();
                enhanceCodeBlocks();
            }
        }, BACKUP_INTERVAL_MS);
    }

    loadAssets();
    startObservers();
})();
