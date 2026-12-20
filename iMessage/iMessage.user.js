// ==UserScript==
// @name         iMessage
// @namespace    https://github.com/vlsh1x/assets
// @version      6.3.0
// @description  Additional script for the proper functioning of iMessage
// @author       vlsh1x <https://github.com/vlsh1x>
// @homepageURL  https://github.com/vlsh1x/assets/tree/main/iMessage
// @supportURL   https://github.com/vlsh1x/assets/issues
// @updateURL    https://raw.githubusercontent.com/vlsh1x/assets/main/iMessage/iMessage.user.js
// @downloadURL  https://raw.githubusercontent.com/vlsh1x/assets/main/iMessage/iMessage.user.js
// @license      MIT
// @match        *://web.max.ru/*
// @match        *://max.ru/*
// @grant        unsafeWindow
// @grant        GM_xmlhttpRequest
// @connect      githubusercontent.com
// @connect      google.com
// @connect      gstatic.com
// @connect      cdn.jsdelivr.net
// @run-at       document-start
// ==/UserScript==


(function () {
    'use strict';

    const RAW_BASE = 'https://cdn.jsdelivr.net/gh/vlsh1x/assets@main/';
    const ASSETS_URL = {
        wallpaper: RAW_BASE + '7d7f8dca5fd0fe45850ebd0f23dd6ef5.jpg',
        ringtone:  RAW_BASE + 'Mitski%20-%20Washing%20Machine%20Heart.mp3',
        favicon:   RAW_BASE + 'Dia___Dark__Liquid_Glass__OLc3Gb7dDH_lowResPng-305345ee12.png'
    };

    let wallpaperBlobUrl = '';
    let ringtoneBlobUrl = '';
    let faviconBlobUrl = '';
    const RINGTONE_VOLUME = 0.85;
    let customAudio = null;
    let isIncomingActive = false;
    const faviconCache = new Map();

    function fetchAsBlobUrl(url) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url: url,
                responseType: 'blob',
                onload: (res) => {
                    if (res.status >= 200 && res.status < 300 && res.response) {
                        resolve(URL.createObjectURL(res.response));
                    } else {
                        reject(new Error('HTTP ' + res.status));
                    }
                },
                onerror: reject
            });
        });
    }

    function applyWallpaper() {
        if (!wallpaperBlobUrl) return;
        document.documentElement.style.setProperty('--custom-wallpaper', `url("${wallpaperBlobUrl}")`, 'important');
        const bg = document.querySelector('.background');
        if (bg) {
            let img = bg.querySelector('#max-custom-wp-img');
            if (!img) {
                img = document.createElement('img');
                img.id = 'max-custom-wp-img';
                Object.assign(img.style, {
                    position: 'fixed',
                    inset: '0',
                    width: '100vw',
                    height: '100vh',
                    objectFit: 'cover',
                    zIndex: '0',
                    pointerEvents: 'none'
                });
                bg.prepend(img);
            }
            if (img.src !== wallpaperBlobUrl) img.src = wallpaperBlobUrl;
        }
    }

    // ======================================================================
    // КАСТОМНАЯ ИКОНКА ВКЛАДКИ (FAVICON)
    // ======================================================================
    function applyFavicon() {
        if (!faviconBlobUrl || !document.head) return;
        document.documentElement.style.setProperty('--custom-header-icon', `url("${faviconBlobUrl}")`, 'important');

        const links = document.querySelectorAll("link[rel*='icon']");
        if (links.length > 0) {
            links.forEach(link => {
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

    // ======================================================================
    // КАСТОМНОЕ НАЗВАНИЕ ВКЛАДКИ (TITLE)
    // ======================================================================
    function applyTitle() {
        if (document.title && document.title !== 'iMessage') {
            document.title = 'iMessage';
        }
    }


    async function loadAssets() {
        try {
            const [wp, ring, fav] = await Promise.all([
                fetchAsBlobUrl(ASSETS_URL.wallpaper),
                fetchAsBlobUrl(ASSETS_URL.ringtone),
                fetchAsBlobUrl(ASSETS_URL.favicon)
            ]);
            wallpaperBlobUrl = wp;
            ringtoneBlobUrl = ring;
            faviconBlobUrl = fav;
            applyWallpaper();
            applyFavicon();
            applyTitle();
        } catch (err) {
            console.error('[MAX Theme] Ошибка загрузки ресурсов:', err);
        }
    }

    // ======================================================================
    // МИНИ-ЛОГОТИПЫ (FAVICONS) ДЛЯ ССЫЛОК
    // ======================================================================
    async function getFaviconBlob(domain) {
        if (faviconCache.has(domain)) return faviconCache.get(domain);
        const url = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`;
        try {
            const blobUrl = await fetchAsBlobUrl(url);
            faviconCache.set(domain, blobUrl);
            return blobUrl;
        } catch (e) {
            faviconCache.set(domain, null);
            return null;
        }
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

                const blobUrl = await getFaviconBlob(domain);
                delete link.dataset.faviconLoading;

                if (!blobUrl || link.querySelector('.max-link-favicon')) return;

                const icon = document.createElement('img');
                icon.className = 'max-link-favicon';
                icon.src = blobUrl;
                icon.alt = '';
                link.prepend(icon);
            } catch (e) {
                delete link.dataset.faviconLoading;
            }
        });
    }

    // ======================================================================
    // КАСТОМНЫЙ РИНГТОН И ГЛУШЕНИЕ СТАНДАРТНОГО ЗВУКА
    // ======================================================================
    function startCustomRingtone() {
        if (!ringtoneBlobUrl) return;
        try {
            if (!customAudio || customAudio.src !== ringtoneBlobUrl) {
                customAudio = new Audio(ringtoneBlobUrl);
                customAudio.loop = true;
                customAudio.volume = RINGTONE_VOLUME;
            }
            customAudio.currentTime = 0;
            customAudio.play().catch(() => {});
        } catch (e) {}
    }

    function stopCustomRingtone() {
        if (customAudio) {
            customAudio.pause();
            customAudio.currentTime = 0;
        }
    }

    function checkIncomingDialog() {
        const dialog = document.querySelector('[data-testid="calls:incoming-dialog"]');
        const visible = Boolean(dialog && dialog.offsetParent !== null);

        if (visible && !isIncomingActive) {
            isIncomingActive = true;
            startCustomRingtone();
        } else if (!visible && isIncomingActive) {
            isIncomingActive = false;
            stopCustomRingtone();
        }
    }

    const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

    const OrigAudioContext = pageWin.AudioContext || pageWin.webkitAudioContext;
    if (OrigAudioContext) {
        const origCreateBufferSource = OrigAudioContext.prototype.createBufferSource;
        OrigAudioContext.prototype.createBufferSource = function () {
            const source = origCreateBufferSource.apply(this, arguments);
            const origStart = source.start;
            source.start = function () {
                if (isIncomingActive || document.querySelector('[data-testid="calls:incoming-dialog"]')) return;
                return origStart.apply(this, arguments);
            };
            return source;
        };
    }

    const origMediaPlay = pageWin.HTMLMediaElement.prototype.play;
    pageWin.HTMLMediaElement.prototype.play = function () {
        const isIncoming = isIncomingActive || Boolean(document.querySelector('[data-testid="calls:incoming-dialog"]'));
        if (isIncoming && this.src !== ringtoneBlobUrl) {
            this.muted = true;
            this.pause();
            return Promise.resolve();
        }
        return origMediaPlay.apply(this, arguments);
    };

    // ======================================================================
    // УМНЫЙ ПАРСИНГ ```КОДА``` И КНОПКА КОПИРОВАНИЯ В ОДИН КЛИК
    // ======================================================================
    function enhanceCodeBlocks(root = document.body) {
        if (!root || !root.querySelectorAll) return;

        const textNodes = root.querySelectorAll('.bubbleContent .text, .bubbleContent [class*="text"]');

        textNodes.forEach((el) => {
            if (el.dataset.codeParsed === '1' || el.querySelector('.max-code-wrapper')) return;
            const raw = el.innerText || '';
            if (!raw.includes('```')) return;

            el.dataset.codeParsed = '1';

            const parts = raw.split(/```(?:[a-zA-Z0-9_-]+\r?\n)?([\s\S]*?)```/g);
            if (parts.length < 3) return;

            el.innerHTML = '';
            parts.forEach((part, idx) => {
                if (!part) return;
                if (idx % 2 === 0) {
                    const span = document.createElement('span');
                    span.textContent = part;
                    el.appendChild(span);
                } else {
                    const codeBox = document.createElement('div');
                    codeBox.className = 'max-code-wrapper';
                    codeBox.textContent = part.trim();

                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'max-copy-code-btn';
                    btn.textContent = 'Копировать';

                    btn.onclick = async (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        try {
                            await navigator.clipboard.writeText(part.trim());
                            btn.textContent = 'Скопировано ✓';
                            setTimeout(() => { btn.textContent = 'Копировать'; }, 1500);
                        } catch (err) {
                            btn.textContent = 'Ошибка';
                        }
                    };

                    codeBox.appendChild(btn);
                    el.appendChild(codeBox);
                }
            });
        });
    }

    function startObservers() {
        if (!document.body) {
            requestAnimationFrame(startObservers);
            return;
        }
        const syncUI = () => {
            applyWallpaper();
            applyFavicon();
            applyTitle();
            checkIncomingDialog();
        };
        syncUI();
        enhanceLinks();
        enhanceCodeBlocks();

        new MutationObserver((mutations) => {
            syncUI();
            mutations.forEach(m => m.addedNodes.forEach(n => {
                if (n.nodeType === 1) { enhanceLinks(n); enhanceCodeBlocks(n); }
            }));
        }).observe(document.documentElement, { childList: true, subtree: true });

        setInterval(() => { syncUI(); enhanceLinks(); enhanceCodeBlocks(); }, 500);
    }

    loadAssets();
    startObservers();
})();
