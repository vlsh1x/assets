// ==UserScript==
// @name         iMessage for MAX — Client X
// @namespace    vlsh1x/assets/iMessage
// @version      9.2.0
// @description  iMessage-клиент для MAX: тема + панель настроек (внешний вид, обои, звук, приватность, фишки), анти-телеметрия, кастомные иконки, код-блоки, фавиконы ссылок, свой рингтон.
// @author       vlsh1x
// @match        *://web.max.ru/*
// @match        *://max.ru/*
// @updateURL    https://cdn.jsdelivr.net/gh/vlsh1x/assets@main/iMessage/server.user.js
// @downloadURL  https://cdn.jsdelivr.net/gh/vlsh1x/assets@main/iMessage/server.user.js
// @grant        unsafeWindow
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM.deleteValue
// @connect      cdn.jsdelivr.net
// @connect      githubusercontent.com
// @connect      google.com
// @connect      gstatic.com
// @connect      duckduckgo.com
// @connect      *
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

    const FADE_IN_MS = 320;
    const FADE_OUT_MS = 260;
    const BACKUP_INTERVAL_MS = 1000;
    const FAVICON_TTL_MS = 14 * 24 * 60 * 60 * 1000;
    const FAVICON_CACHE_KEY = 'imax-favcache-v1';
    const FAVICON_CACHE_LIMIT = 120;
    const SETTINGS_KEY = 'imax-settings-v2';
    const INCOMING_SELECTOR = '[data-testid="calls:incoming-dialog"]';

    /* ======================================================================
       ТЕМА ВСТРОЕНА В СКРИПТ (Stylus больше не обязателен).
       Строка ниже заменяется билдером на полный CSS темы v6.
       ====================================================================== */
    const THEME_CSS = /* ВСТРОЕННАЯ ТЕМА (собирается build_userscript.py) */ `
/* ══════════════════════════════════════════════════════════════════════
   АРХИТЕКТУРА.
   1) Тема переопределяет ПЕРЕМЕННЫЕ приложения (--bubbles-*) на контейнере
      [data-bubbles-variant="incoming|outgoing"]. Цитаты, ответы, упоминания,
      реакции, время — перекрашиваются сами.
   2) ВСЕ селекторы вариантов ДУБЛИРУЮТ атрибут: [data-bubbles-variant="x"][data-bubbles-variant="x"].
      Специфичность (0,2,0) всегда бьёт старые стили вида [data-bubbles-variant="x"] (0,1,0)
      независимо от порядка подключения стилей. Так старый стиль в Stylus больше
      не может «переспорить» тему (чёрный текст, инверсии и т.д.).
   3) Режим исходящих пузырей: html[data-imx-bubbles="white"] (по умолчанию) —
      белая классика; html[data-imx-bubbles="accent"] — цвет акцента.
   4) Токены пользователя --imx-* выставляет userscript Client X v9.2+.
   ══════════════════════════════════════════════════════════════════════ */

/* ════════════ 0. ТОКЕНЫ ТЕМЫ ════════════ */
:root {
    --imx-accent:        #0A84FF;
    --imx-accent-soft:   #6EB8FF;
    --imx-accent-deep:   #0060DF;
    --imx-radius:        18px;
    --imx-font-scale:    1;
    --imx-wallpaper:     none;
    --imx-wallpaper-blur: 0px;
    --imx-wallpaper-dim: 0.30;
    --imx-glass:         rgba(16, 16, 20, 0.62);
    --imx-glass-strong:  rgba(14, 14, 18, 0.80);
    --imx-glass-border:  rgba(255, 255, 255, 0.09);
    --imx-glass-hover:   rgba(255, 255, 255, 0.07);
    --imx-glass-blur:    22px;
    --imx-text-1:        #F5F5F7;
    --imx-text-2:        rgba(245, 245, 247, 0.64);
    --imx-text-3:        rgba(245, 245, 247, 0.40);
    --imx-panel-bg:      rgba(22, 22, 26, 0.78);
    --imx-danger:        #FF453A;
    --imx-green:         #30D158;
}

/* ════════════ 1. ПРОЗРАЧНАЯ ОБОЛОЧКА + ОБОИ ════════════ */
html,
body {
    background: #0B0B0E !important;
}

/* слой обоев (псевдоэлемент не конфликтует ни с чем) */
body::before {
    content: "";
    position: fixed;
    inset: -40px;
    z-index: -2;
    pointer-events: none;
    background-image: var(--imx-wallpaper, none),
        radial-gradient(120% 90% at 20% 0%, #171a2e 0%, transparent 55%),
        radial-gradient(110% 100% at 85% 100%, #101827 0%, transparent 60%),
        linear-gradient(160deg, #0B0B10 0%, #0D0F16 50%, #0A0A0F 100%);
    background-size: cover, cover, cover, cover;
    background-position: center, center, center, center;
    background-repeat: no-repeat;
    filter: blur(var(--imx-wallpaper-blur, 0px)) saturate(1.12);
    transition: filter 0.35s ease;
}

/* затемнение поверх обоев — читаемость */
body::after {
    content: "";
    position: fixed;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    background: rgba(0, 0, 0, var(--imx-wallpaper-dim, 0.30));
}

/* корневые контейнеры — прозрачные (реальные классы из дампа) */
html body,
.main,
.openedChat,
.openedChat > div,
.scrollable,
.scrollListScrollable,
.scrollListContent,
.content.scrollListContent {
    background: transparent !important;
    background-image: none !important;
}

/* ════════════ 2. БОКОВАЯ ПАНЕЛЬ ════════════ */
nav.navigation,
aside.aside {
    background: var(--imx-glass) !important;
    backdrop-filter: blur(var(--imx-glass-blur)) saturate(1.4);
    -webkit-backdrop-filter: blur(var(--imx-glass-blur)) saturate(1.4);
    border-color: var(--imx-glass-border) !important;
    box-shadow: none !important;
    border-right: 1px solid var(--imx-glass-border) !important;
}

/* поиск — iOS-капсула */
aside.aside .input,
aside.aside input[type="text"],
aside.aside input[type="search"] {
    background: rgba(255, 255, 255, 0.08) !important;
    border: 1px solid rgba(255, 255, 255, 0.10) !important;
    border-radius: 10px !important;
    color: var(--imx-text-1) !important;
}

aside.aside .input:focus-within,
aside.aside input:focus {
    border-color: rgba(255, 255, 255, 0.22) !important;
    box-shadow: 0 0 0 3px rgba(10, 132, 255, 0.25) !important;
}

aside.aside .input::placeholder,
aside.aside input::placeholder {
    color: var(--imx-text-3) !important;
}

/* ячейки списка чатов */
.cell {
    border-radius: 12px !important;
    transition: background 0.15s ease;
}

.cell:hover {
    background: var(--imx-glass-hover) !important;
}

.cell:active {
    background: rgba(255, 255, 255, 0.12) !important;
    transition: none;
}

.cell[class*="active"],
.cell[class*="selected"],
.cell[aria-current="true"],
.cell[aria-current="page"] {
    background: linear-gradient(100deg,
            rgba(10, 132, 255, 0.30),
            rgba(10, 132, 255, 0.14)) !important;
    box-shadow: inset 0 0 0 1px rgba(10, 132, 255, 0.25);
}

/* ════════════ 3. ШАПКА ЧАТА + ЗАКРЕП ════════════ */
.openedChat .topbar,
.openedChat .headerWrapper {
    background: linear-gradient(180deg,
            rgba(14, 14, 18, 0.72),
            rgba(14, 14, 18, 0.55)) !important;
    backdrop-filter: blur(var(--imx-glass-blur)) saturate(1.4);
    -webkit-backdrop-filter: blur(var(--imx-glass-blur)) saturate(1.4);
    border-bottom: 1px solid var(--imx-glass-border) !important;
    box-shadow: none !important;
}

.pinned,
.openedChat .pinbar {
    background: rgba(20, 20, 26, 0.55) !important;
    backdrop-filter: blur(18px) saturate(1.3);
    -webkit-backdrop-filter: blur(18px) saturate(1.3);
    border-bottom: 1px solid var(--imx-glass-border) !important;
    color: var(--imx-text-2) !important;
}

.pinned a {
    color: var(--imx-accent-soft, #6EB8FF) !important;
}

/* ════════════ 4. ПУЗЫРИ — ЯДРО ТЕМЫ ════════════
   Удвоенный атрибут = специфичность (0,2,0) и выше: старые стили не перебьют. */

/* ---------- 4.1 ОБЩЕЕ ДЛЯ ОБОИХ ВАРИАНТОВ ---------- */
[data-bubbles-variant="incoming"][data-bubbles-variant="incoming"],
[data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] {
    --bubbles-stroke-reply-outside: var(--imx-accent, #0A84FF) !important;
}

[data-bubbles-variant="incoming"][data-bubbles-variant="incoming"] .bubble,
[data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble {
    border-radius: var(--imx-radius, 18px) !important;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.28),
        0 6px 18px -8px rgba(0, 0, 0, 0.45) !important;
}

.bubble--hideBackground {
    box-shadow: none !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
}

/* «хвостики» iMessage (класс html.imx-tails ставит userscript) */
html.imx-tails .bordersWrapper--undefined--right .bubble,
html.imx-tails .bordersWrapper--bottom--right .bubble {
    border-bottom-right-radius: 6px !important;
}

html.imx-tails .bordersWrapper--undefined--left .bubble,
html.imx-tails .bordersWrapper--bottom--left .bubble {
    border-bottom-left-radius: 6px !important;
}

/* ---------- 4.2 ВХОДЯЩИЕ (тёмное стекло, как было) ---------- */
[data-bubbles-variant="incoming"][data-bubbles-variant="incoming"] {
    --bubbles-background-bubble: rgba(38, 38, 44, 0.92) !important;
    --bubbles-background-bubble-gradient-step-1: #313138E8 !important;
    --bubbles-background-bubble-gradient-step-2: #292930E0 !important;
    --bubbles-background-bubble-gradient-step-3: #212128D9 !important;
    --bubbles-background-bubble-gradient-old-step-1: #313138E8 !important;
    --bubbles-background-bubble-gradient-old-step-2: #212128D9 !important;

    --bubbles-text-body: #F5F5F7 !important;
    --bubbles-text-time: #ffffff9e !important;
    --bubbles-text-author: #F5F5F7 !important;
    --bubbles-text-action: var(--imx-accent-soft, #6EB8FF) !important;
    --bubbles-text-comment: var(--imx-accent-soft, #6EB8FF) !important;
    --bubbles-text-link: var(--imx-accent-soft, #6EB8FF) !important;
    --bubbles-text-link-underline: var(--imx-accent-soft, #6EB8FF) !important;
    --bubbles-text-md-link: var(--imx-accent-soft, #6EB8FF) !important;
    --bubbles-text-forward-name: #fffc !important;
    --bubbles-text-forward-label: #ffffff9e !important;
    --bubbles-text-body-secondary: #ffffff85 !important;

    --bubbles-text-reply-name: var(--imx-accent-soft, #6EB8FF) !important;
    --bubbles-text-reply-body: #ffffff9e !important;
    --bubbles-stroke-reply: #ffffff59 !important;
    --bubbles-icon-reply: #ffffff75 !important;
    --bubbles-icon-reply-forwarded: #ffffff75 !important;
    --bubbles-icon-verification-reply-name: #fffc !important;
    --bubbles-icon-verification-reply-body: #ffffff70 !important;

    --bubbles-background-mention: #ffffff1f !important;
    --bubbles-background-mention-pressed: #ffffff2e !important;
    --bubbles-background-action: var(--imx-accent, #0A84FF) !important;
    --bubbles-background-action-fade: #0A84FF3d !important;
    --bubbles-background-action-secondary: #ffffff1a !important;
    --bubbles-background-surface-secondary: #ffffff14 !important;
    --bubbles-background-icon-item: #ffffff1a !important;
    --bubbles-background-icon-item-negative: #ff5d5d2b !important;
    --bubbles-background-bot-button-default: #ffffff2e !important;
    --bubbles-background-bot-button-hovered: #ffffff3d !important;
    --bubbles-background-bot-button-pressed: #ffffff3d !important;
    --bubbles-background-bot-button-loading: #ffffff2e !important;
    --bubbles-background-text-focus: #ffffff1f !important;

    --icon-themed: #F5F5F7 !important;
    --icon-themed-contrast: #0B0B0E !important;
    --text-themed: #F5F5F7 !important;

    --bubbles-background-reaction-inside-my: var(--imx-accent, #0A84FF) !important;
    --bubbles-text-reaction-inside-my: #FFFFFF !important;
    --bubbles-background-reaction-inside-others: #ffffff1f !important;
    --bubbles-text-reaction-inside-others: #FFFFFF !important;
    --bubbles-background-reaction-outside-my: #ffffff1a !important;
    --bubbles-text-reaction-outside-my: #FFFFFF !important;
    --bubbles-background-reaction-outside-others: #ffffff1a !important;
    --bubbles-text-reaction-outside-others: #FFFFFF !important;
}

/* ---------- 4.3 ИСХОДЯЩИЕ, РЕЖИМ «БЕЛАЯ КЛАССИКА» (по умолчанию) ---------- */
html[data-imx-bubbles="white"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"],
html:not([data-imx-bubbles]) [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] {
    --bubbles-background-bubble: #ffffff !important;
    --bubbles-background-bubble-gradient-step-1: #FFFFFF !important;
    --bubbles-background-bubble-gradient-step-2: #F7F7FA !important;
    --bubbles-background-bubble-gradient-step-3: #EFEFF4 !important;
    --bubbles-background-bubble-gradient-old-step-1: #FFFFFF !important;
    --bubbles-background-bubble-gradient-old-step-2: #F2F2F7 !important;

    --bubbles-text-body: #0B0B0F !important;
    --bubbles-text-time: rgba(0, 0, 0, 0.50) !important;
    --bubbles-text-author: #0B0B0F !important;
    --bubbles-text-action: var(--imx-accent-deep, #0060DF) !important;
    --bubbles-text-action-fade: rgba(0, 0, 0, 0.6) !important;
    --bubbles-text-comment: var(--imx-accent-deep, #0060DF) !important;
    --bubbles-text-link: var(--imx-accent-deep, #0060DF) !important;
    --bubbles-text-link-underline: var(--imx-accent-deep, #0060DF) !important;
    --bubbles-text-md-link: var(--imx-accent-deep, #0060DF) !important;
    --bubbles-text-forward-name: #0B0B0F !important;
    --bubbles-text-forward-label: rgba(0, 0, 0, 0.50) !important;
    --bubbles-text-body-secondary: rgba(0, 0, 0, 0.62) !important;

    /* цитаты внутри белого пузыря — светло-серые, ТЁМНЫЙ текст (фикс «УЖАС») */
    --bubbles-text-reply-name: var(--imx-accent-deep, #0060DF) !important;
    --bubbles-text-reply-body: rgba(0, 0, 0, 0.60) !important;
    --bubbles-stroke-reply: rgba(0, 0, 0, 0.28) !important;
    --bubbles-icon-reply: rgba(0, 0, 0, 0.45) !important;
    --bubbles-icon-reply-forwarded: rgba(0, 0, 0, 0.45) !important;
    --bubbles-icon-verification-reply-name: var(--imx-accent-deep, #0060DF) !important;
    --bubbles-icon-verification-reply-body: rgba(0, 0, 0, 0.55) !important;

    --bubbles-background-mention: rgba(0, 0, 0, 0.06) !important;
    --bubbles-background-mention-pressed: rgba(0, 0, 0, 0.12) !important;
    --bubbles-background-action: var(--imx-accent, #0A84FF) !important;
    --bubbles-background-action-fade: rgba(0, 0, 0, 0.24) !important;
    --bubbles-background-action-secondary: rgba(0, 0, 0, 0.07) !important;
    --bubbles-background-surface-secondary: rgba(0, 0, 0, 0.05) !important;
    --bubbles-background-icon-item: rgba(0, 0, 0, 0.07) !important;
    --bubbles-background-icon-item-negative: rgba(255, 59, 48, 0.14) !important;
    --bubbles-background-bot-button-default: rgba(0, 0, 0, 0.08) !important;
    --bubbles-background-bot-button-hovered: rgba(0, 0, 0, 0.14) !important;
    --bubbles-background-bot-button-pressed: rgba(0, 0, 0, 0.14) !important;
    --bubbles-background-bot-button-loading: rgba(0, 0, 0, 0.08) !important;
    --bubbles-background-text-focus: rgba(0, 0, 0, 0.14) !important;

    --icon-themed: #0B0B0F !important;
    --icon-themed-contrast: #ffffff !important;
    --text-themed: #0B0B0F !important;

    --bubbles-background-reaction-inside-my: rgba(0, 0, 0, 0.09) !important;
    --bubbles-text-reaction-inside-my: #0B0B0F !important;
    --bubbles-background-reaction-inside-others: rgba(0, 0, 0, 0.09) !important;
    --bubbles-text-reaction-inside-others: #0B0B0F !important;
    --bubbles-background-reaction-outside-my: rgba(255, 255, 255, 0.16) !important;
    --bubbles-text-reaction-outside-my: #FFFFFF !important;
    --bubbles-background-reaction-outside-others: rgba(255, 255, 255, 0.16) !important;
    --bubbles-text-reaction-outside-others: #FFFFFF !important;
}

/* ---------- 4.4 ИСХОДЯЩИЕ, РЕЖИМ «АКЦЕНТ» (iMessage-синие) ---------- */
html[data-imx-bubbles="accent"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] {
    --bubbles-background-bubble: var(--imx-accent, #0A84FF) !important;
    --bubbles-background-bubble-gradient-step-1: #0A84FF !important;
    --bubbles-background-bubble-gradient-step-2: #0B78E2 !important;
    --bubbles-background-bubble-gradient-step-3: color-mix(in srgb, var(--imx-accent, #0A84FF) 74%, #001233) !important;
    --bubbles-background-bubble-gradient-step-1: var(--imx-accent, #0A84FF) !important;
    --bubbles-background-bubble-gradient-step-2: var(--imx-accent-deep, #0060DF) !important;
    --bubbles-background-bubble-gradient-old-step-1: var(--imx-accent, #0A84FF) !important;
    --bubbles-background-bubble-gradient-old-step-2: var(--imx-accent-deep, #0060DF) !important;

    --bubbles-text-body: #FFFFFF !important;
    --bubbles-text-time: #ffffffa8 !important;
    --bubbles-text-author: #FFFFFF !important;
    --bubbles-text-action: #FFFFFF !important;
    --bubbles-text-action-fade: #ffffffcc !important;
    --bubbles-text-comment: #FFFFFF !important;
    --bubbles-text-link: #FFFFFF !important;
    --bubbles-text-link-underline: #ffffffcc !important;
    --bubbles-text-md-link: #FFFFFF !important;
    --bubbles-text-forward-name: #fffc !important;
    --bubbles-text-forward-label: #ffffffa8 !important;
    --bubbles-text-body-secondary: #ffffffd9 !important;

    --bubbles-text-reply-name: #FFFFFF !important;
    --bubbles-text-reply-body: #ffffffb3 !important;
    --bubbles-stroke-reply: #ffffff85 !important;
    --bubbles-icon-reply: #ffffff8c !important;
    --bubbles-icon-reply-forwarded: #ffffff8c !important;
    --bubbles-icon-verification-reply-name: #fffc !important;
    --bubbles-icon-verification-reply-body: #ffffff70 !important;

    --bubbles-background-mention: #ffffff2e !important;
    --bubbles-background-mention-pressed: #ffffff45 !important;
    --bubbles-background-action: var(--imx-accent-deep, #0060DF) !important;
    --bubbles-background-action-fade: #ffffff2b !important;
    --bubbles-background-action-secondary: #ffffff24 !important;
    --bubbles-background-surface-secondary: #ffffff1f !important;
    --bubbles-background-icon-item: #ffffff24 !important;
    --bubbles-background-icon-item-negative: #ff5d5d33 !important;
    --bubbles-background-bot-button-default: #ffffff40 !important;
    --bubbles-background-bot-button-hovered: #ffffff4d !important;
    --bubbles-background-bot-button-pressed: #ffffff4d !important;
    --bubbles-background-bot-button-loading: #ffffff40 !important;
    --bubbles-background-text-focus: #00123340 !important;

    --icon-themed: #FFFFFF !important;
    --icon-themed-contrast: #0B0B0E !important;
    --text-themed: #FFFFFF !important;

    --bubbles-background-reaction-inside-my: #FFFFFF !important;
    --bubbles-text-reaction-inside-my: var(--imx-accent, #0A84FF) !important;
    --bubbles-background-reaction-inside-others: #ffffff2e !important;
    --bubbles-text-reaction-inside-others: #FFFFFF !important;
    --bubbles-background-reaction-outside-my: #ffffff1f !important;
    --bubbles-text-reaction-outside-my: #FFFFFF !important;
    --bubbles-background-reaction-outside-others: #ffffff1f !important;
    --bubbles-text-reaction-outside-others: #FFFFFF !important;
}

/* ---------- 4.5 ПРЯМОЕ ПОДАВЛЕНИЕ СТАРЫХ ПРАВИЛ (важнее порядка стилей) ---------- */

/* текст: белый режим → тёмный; акцент → белый. Бьём старое color: rgb(0,0,0) */
html[data-imx-bubbles="white"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .bubbleContent span,
html[data-imx-bubbles="white"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .bubbleContent div,
html:not([data-imx-bubbles]) [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .bubbleContent span,
html:not([data-imx-bubbles]) [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .bubbleContent div {
    color: #0B0B0F !important;
}

html[data-imx-bubbles="accent"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .bubbleContent span,
html[data-imx-bubbles="accent"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .bubbleContent div {
    color: #FFFFFF !important;
}

/* ссылки в исходящих */
html[data-imx-bubbles="white"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .text a,
html:not([data-imx-bubbles]) [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .text a,
html[data-imx-bubbles="white"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .link a,
html:not([data-imx-bubbles]) [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .link a {
    color: var(--imx-accent-deep, #0060DF) !important;
}

html[data-imx-bubbles="accent"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .text a,
html[data-imx-bubbles="accent"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .link a {
    color: #FFFFFF !important;
}

/* svg-иконки: старая тема делала их чёрными принудительно */
[data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .bubbleContent svg,
[data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .bubbleContent svg path {
    color: currentcolor !important;
    fill: currentcolor !important;
}

/* кнопки внутри исходящих */
html[data-imx-bubbles="white"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .bubbleContent button,
html:not([data-imx-bubbles]) [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .bubbleContent button {
    background-color: rgba(0, 0, 0, 0.08) !important;
    color: #0B0B0F !important;
}

html[data-imx-bubbles="accent"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .bubbleContent button {
    background-color: rgba(255, 255, 255, 0.20) !important;
    color: #FFFFFF !important;
}

/* снимаем старую инверсию canvas */
[data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .bubbleContent canvas {
    filter: none !important;
}

/* реакции: старая тема задавала --icon-themed в чёрный всегда */
html[data-imx-bubbles="accent"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] [class*="reaction"],
html[data-imx-bubbles="accent"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] [class*="Reaction"] {
    --icon-themed: #FFFFFF !important;
    --controls-active: #FFFFFF !important;
    --avatar-themed: #FFFFFF !important;
}

/* время в исходящих — по режиму */
html[data-imx-bubbles="white"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .meta .text,
html:not([data-imx-bubbles]) [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .meta .text {
    color: rgba(0, 0, 0, 0.50) !important;
}

html[data-imx-bubbles="accent"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .meta .text {
    color: #ffffffa8 !important;
}

/* ---------- 4.6 ЦИТАТЫ (кликабельные) ---------- */
.bubble .mark {
    border-radius: 10px !important;
    padding-right: var(--size-8, 8px) !important;
    transition: background 0.15s ease;
}

.bubble .mark:hover {
    background: rgba(128, 128, 128, 0.14) !important;
}

/* подложка цитаты: в белом пузыре — светло-серая, в остальных — стекло */
html[data-imx-bubbles="white"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .link .mark,
html:not([data-imx-bubbles]) [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .link .mark {
    background: rgba(0, 0, 0, 0.05) !important;
}

html[data-imx-bubbles="accent"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .link .mark {
    background: rgba(255, 255, 255, 0.14) !important;
}

[data-bubbles-variant="incoming"][data-bubbles-variant="incoming"] .bubble .link .mark {
    background: rgba(255, 255, 255, 0.06) !important;
}

[data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .mark .author {
    color: var(--bubbles-text-reply-name, #0060DF) !important;
}

.mark--removed .removed {
    font-style: italic;
    opacity: 0.75;
}

/* превью ссылок (обёртка .wrapper) */
html[data-imx-bubbles="white"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .wrapper,
html:not([data-imx-bubbles]) [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .wrapper {
    background: rgba(0, 0, 0, 0.05) !important;
    border-left: 2.5px solid rgba(0, 0, 0, 0.28) !important;
}

html[data-imx-bubbles="accent"] [data-bubbles-variant="outgoing"][data-bubbles-variant="outgoing"] .bubble .wrapper {
    background: rgba(255, 255, 255, 0.16) !important;
    border-left: 2.5px solid rgba(255, 255, 255, 0.55) !important;
}

[data-bubbles-variant="incoming"][data-bubbles-variant="incoming"] .bubble .wrapper {
    background: rgba(255, 255, 255, 0.07) !important;
    border-left: 2.5px solid rgba(245, 245, 247, 0.35) !important;
}

/* ---------- 4.7 ВРЕМЯ И СТАТУСЫ ---------- */
.indicators svg {
    color: var(--imx-accent-soft, #6EB8FF);
}

/* размер текста сообщений (настройка клиента) */
.history span.text[data-message-markup] {
    font-size: calc(15px * var(--imx-font-scale, 1));
}

/* ════════════ 5. СИСТЕМНЫЕ КАПСУЛЫ ════════════ */
.systemCapsule,
.capsuleSeparator span {
    background: rgba(20, 20, 26, 0.62) !important;
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    border: 1px solid var(--imx-glass-border) !important;
    border-radius: 999px !important;
    color: var(--imx-text-2) !important;
    font-weight: 600 !important;
    padding: 4px 14px !important;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.25) !important;
}

/* ════════════ 6. КОМПОЗЕР ════════════ */
.composerContainer,
.composerContainer .composer,
.composerBarContainer {
    background: transparent !important;
    box-shadow: none !important;
}

.composerContainer .composer {
    background: var(--imx-glass-strong) !important;
    backdrop-filter: blur(var(--imx-glass-blur)) saturate(1.4);
    -webkit-backdrop-filter: blur(var(--imx-glass-blur)) saturate(1.4);
    border: 1px solid var(--imx-glass-border) !important;
    border-radius: 22px !important;
    box-shadow: 0 8px 32px -12px rgba(0, 0, 0, 0.55) !important;
}

.composer textarea,
.composer [contenteditable="true"] {
    color: var(--imx-text-1) !important;
    caret-color: var(--imx-accent) !important;
}

.composer textarea::placeholder,
.composer [contenteditable="true"]:empty::before {
    color: var(--imx-text-3) !important;
}

.composer button[class*="send"],
.composer [data-testid*="send"] {
    background: var(--imx-accent) !important;
    border-radius: 999px !important;
}

/* ════════════ 7. МЕНЮ, ДИАЛОГИ, ПОДСКАЗКИ ════════════ */
[role="menu"],
[role="dialog"]:not([data-testid="calls:incoming-dialog"]),
[role="listbox"],
[role="tooltip"] {
    background: var(--imx-panel-bg) !important;
    backdrop-filter: blur(28px) saturate(1.5);
    -webkit-backdrop-filter: blur(28px) saturate(1.5);
    border: 1px solid rgba(255, 255, 255, 0.12) !important;
    border-radius: 14px !important;
    box-shadow: 0 18px 60px -12px rgba(0, 0, 0, 0.65) !important;
    color: var(--imx-text-1) !important;
}

[role="menuitem"],
[role="option"] {
    border-radius: 8px !important;
    color: var(--imx-text-1) !important;
    transition: background 0.12s ease;
}

[role="menuitem"]:hover,
[role="option"]:hover,
[role="menuitem"][aria-selected="true"] {
    background: rgba(255, 255, 255, 0.10) !important;
}

[role="tooltip"] {
    font-size: 12px !important;
    padding: 6px 10px !important;
}

[class*="toast"],
[class*="snackbar"] {
    background: var(--imx-panel-bg) !important;
    backdrop-filter: blur(24px);
    -webkit-backdrop-filter: blur(24px);
    border: 1px solid var(--imx-glass-border) !important;
    border-radius: 14px !important;
    color: var(--imx-text-1) !important;
    box-shadow: 0 14px 44px -10px rgba(0, 0, 0, 0.6) !important;
}

/* ════════════ 8. НАСТРОЙКИ MAX ════════════ */
input[type="checkbox"],
[role="switch"] {
    accent-color: var(--imx-accent) !important;
}

/* ════════════ 9. ЗВОНКИ ════════════ */
[data-testid="calls:incoming-dialog"] {
    background: var(--imx-panel-bg) !important;
    backdrop-filter: blur(32px) saturate(1.5);
    -webkit-backdrop-filter: blur(32px) saturate(1.5);
    border: 1px solid rgba(255, 255, 255, 0.14) !important;
    border-radius: 24px !important;
    box-shadow: 0 30px 90px -20px rgba(0, 0, 0, 0.75) !important;
}

[data-testid="calls:incoming-dialog"] button[class*="accept"],
[data-testid="calls:incoming-dialog"] button[class*="answer"] {
    background: var(--imx-green) !important;
}

[data-testid="calls:incoming-dialog"] button[class*="decline"],
[data-testid="calls:incoming-dialog"] button[class*="reject"] {
    background: var(--imx-danger) !important;
}

/* ════════════ 10. КОД-БЛОКИ (userscript-обёртки) ════════════ */
.max-code-wrapper {
    background: rgba(0, 0, 0, 0.42) !important;
    border: 1px solid rgba(255, 255, 255, 0.10) !important;
    border-radius: 12px !important;
    overflow: hidden;
    margin: 6px 0;
}

.max-code-wrapper pre,
.max-code-wrapper code {
    background: transparent !important;
    color: #E8E8ED !important;
    font-family: "SF Mono", ui-monospace, Menlo, Consolas, monospace !important;
    font-size: 13px !important;
    line-height: 1.5 !important;
    margin: 0 !important;
    padding: 12px 14px !important;
    overflow-x: auto;
}

.max-copy-code-btn {
    background: rgba(255, 255, 255, 0.10) !important;
    border: 1px solid rgba(255, 255, 255, 0.14) !important;
    border-radius: 8px !important;
    color: var(--imx-text-2) !important;
    cursor: pointer;
    font-size: 11px !important;
    padding: 3px 10px !important;
    transition: all 0.15s ease;
}

.max-copy-code-btn:hover {
    background: rgba(255, 255, 255, 0.18) !important;
    color: var(--imx-text-1) !important;
}

/* ════════════ 11. УСИЛЕННЫЕ ССЫЛКИ ════════════ */
a.max-enhanced-link {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: inherit !important;
    text-decoration: underline;
    text-decoration-color: currentcolor;
    text-underline-offset: 3px;
    border-radius: 4px;
}

a.max-enhanced-link img.max-link-favicon,
a.max-enhanced-link img.max-favicon {
    width: 14px;
    height: 14px;
    border-radius: 4px;
    vertical-align: -2px;
    background: rgba(128, 128, 128, 0.25);
    object-fit: cover;
}

[class*="linkPreview"],
[class*="urlPreview"] {
    background: rgba(128, 128, 128, 0.14) !important;
    border: 1px solid rgba(128, 128, 128, 0.22) !important;
    border-radius: 12px !important;
    overflow: hidden;
}

/* ════════════ 12. РЕАКЦИИ ════════════ */
.reactionsBar,
[class*="reactionPicker"] {
    background: var(--imx-panel-bg) !important;
    backdrop-filter: blur(26px) saturate(1.5);
    -webkit-backdrop-filter: blur(26px) saturate(1.5);
    border: 1px solid rgba(255, 255, 255, 0.12) !important;
    border-radius: 999px !important;
    box-shadow: 0 14px 44px -10px rgba(0, 0, 0, 0.6) !important;
}

/* ════════════ 13. МЕДИА ════════════ */
.sticker,
.bubble img,
.bubble video,
.bubble [class*="media"] {
    border-radius: 14px !important;
}

.bubble--hideBackground img,
.bubble--hideBackground video {
    border-radius: var(--imx-radius, 18px) !important;
}

/* ════════════ 14. СКРОЛЛБАРЫ ════════════ */
* {
    scrollbar-width: thin;
    scrollbar-color: rgba(255, 255, 255, 0.22) transparent;
}

*::-webkit-scrollbar {
    width: 8px;
    height: 8px;
}

*::-webkit-scrollbar-track {
    background: transparent;
}

*::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.18);
    border-radius: 999px;
    border: 2px solid transparent;
    background-clip: padding-box;
}

*::-webkit-scrollbar-thumb:hover {
    background: rgba(255, 255, 255, 0.32);
    background-clip: padding-box;
}

/* ════════════ 15. ПРИВАТНОСТЬ ════════════ */
html.imx-privacy .cell img,
html.imx-privacy .cell .name,
html.imx-privacy .authorAvatar img,
html.imx-privacy .avatar,
html.imx-privacy .pinned,
html.imx-privacy span.text[data-message-markup],
html.imx-privacy .mark .text,
html.imx-privacy .composer textarea,
html.imx-privacy .composer [contenteditable="true"] {
    filter: blur(7px) saturate(0.8);
    transition: filter 0.25s ease;
}

html.imx-privacy:hover .cell,
html.imx-privacy .composer:focus-within textarea,
html.imx-privacy .composer:focus-within [contenteditable="true"] {
    filter: none;
}

/* ════════════ 16. РЕЖИМЫ-ПЕРЕКЛЮЧАТЕЛИ ════════════ */
html.imx-noanim *,
html.imx-noanim *::before,
html.imx-noanim *::after {
    transition: none !important;
    animation: none !important;
}

html.imx-compact .bubble {
    box-shadow: none !important;
}

/* ════════════ 17. A11Y И ФОЛБЭКИ ════════════ */
:focus-visible {
    outline: 2px solid var(--imx-accent, #0A84FF) !important;
    outline-offset: 2px;
    border-radius: 6px;
}

@supports not (backdrop-filter: blur(1px)) {

    nav.navigation,
    aside.aside,
    .openedChat .topbar,
    .openedChat .headerWrapper,
    .composerContainer .composer,
    [role="menu"],
    [role="dialog"],
    .systemCapsule,
    .pinned {
        background: rgba(18, 18, 23, 0.96) !important;
    }
}

@media (prefers-reduced-motion: reduce) {

    *,
    *::before,
    *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
    }
}

::selection {
    background: rgba(10, 132, 255, 0.45);
    color: #fff;
}

/* ════════════ 18. БРЕНД ЗАГОЛОВКА (совместимо со старым стилем) ════════════ */
#aside-header-title {
    font-size: 0px !important;
    line-height: 0 !important;
    display: inline-flex !important;
    align-items: center !important;
    gap: 9px !important;
    width: max-content !important;
    max-width: none !important;
    overflow: visible !important;
    white-space: nowrap !important;
}

#aside-header-title::before {
    content: "" !important;
    display: block !important;
    width: 26px !important;
    height: 26px !important;
    min-width: 26px !important;
    border-radius: 7px !important;
    background-image: var(--custom-header-icon) !important;
    background-size: cover !important;
    background-position: center center !important;
    background-repeat: no-repeat !important;
    box-shadow: rgba(0, 0, 0, 0.35) 0px 2px 8px !important;
    flex-shrink: 0 !important;
}

#aside-header-title::after {
    content: "iMessage" !important;
    display: block !important;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif !important;
    font-size: 21px !important;
    font-weight: 700 !important;
    line-height: 1 !important;
    letter-spacing: -0.025em !important;
    color: #F5F5F7 !important;
    white-space: nowrap !important;
    flex-shrink: 0 !important;
}
`;

    /* ======================================================================
       НАСТРОЙКИ (значения по умолчанию + движок)
       ====================================================================== */
    const DEFAULTS = {
        // внешний вид
        accent: '#0A84FF',
        radius: 18,
        fontScale: 1,
        tails: false,
        animations: true,
        compact: false,
        bubbleStyle: 'white',          // white | accent
        // обои
        wallpaperMode: 'default',      // default | none | custom
        wallpaperUrl: '',
        wallpaperBlur: 0,
        wallpaperDim: 0.30,
        // звук
        ringtoneVolume: 0.85,
        uiSounds: true,
        uiSoundsVolume: 0.5,
        // приватность / защита
        antiTelemetry: true,
        privacyBlur: false,
        forceDark: true,
        // фишки
        customFaviconUrl: '',
        titleText: '',               // пусто = не трогать заголовок вкладки
        codeBlocks: true,
        linkFavicons: true
    };

    let settings = { ...DEFAULTS };

    // GM-хранилище с фолбэком на localStorage
    const gmGet = (typeof GM_getValue === 'function') ? GM_getValue : null;
    const gmSet = (typeof GM_setValue === 'function') ? GM_setValue : null;

    function loadSettings() {
        try {
            if (gmGet) {
                const raw = gmGet(SETTINGS_KEY);
                if (raw) settings = { ...DEFAULTS, ...JSON.parse(raw) };
            } else {
                const raw = localStorage.getItem(SETTINGS_KEY);
                if (raw) settings = { ...DEFAULTS, ...JSON.parse(raw) };
            }
        } catch (e) {
            settings = { ...DEFAULTS };
        }
    }

    function saveSettings() {
        const raw = JSON.stringify(settings);
        try {
            if (gmSet) gmSet(SETTINGS_KEY, raw);
            else localStorage.setItem(SETTINGS_KEY, raw);
        } catch (e) { /* ignore */ }
    }

    function setSetting(key, value) {
        settings[key] = value;
        saveSettings();
        applySettings();
        refreshPanelValues();
    }

    function resetSettings() {
        settings = { ...DEFAULTS };
        saveSettings();
        applySettings();
        buildPanelContent();
    }

    /* ======================================================================
       УТИЛИТЫ
       ====================================================================== */
    const log = (...a) => { if (DEBUG) console.log('[iMessage X]', ...a); };
    const warn = (...a) => console.warn('[iMessage X]', ...a);
    const error = (...a) => console.error('[iMessage X]', ...a);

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
        try { storage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
    }

    async function dataUrlToBlobUrl(dataUrl) {
        const blob = await (await fetch(dataUrl)).blob();
        return URL.createObjectURL(blob);
    }

    // Смешивание hex-цветов: t=0 → a, t=1 → b
    function mixHex(a, b, t) {
        const pa = a.replace('#', '');
        const pb = b.replace('#', '');
        const na = [0, 2, 4].map((i) => parseInt(pa.slice(i, i + 2), 16));
        const nb = [0, 2, 4].map((i) => parseInt(pb.slice(i, i + 2), 16));
        const out = na.map((v, i) => Math.round(v + (nb[i] - v) * t)
            .toString(16).padStart(2, '0'));
        return '#' + out.join('');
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
    const faviconMemCache = new Map();
    let lastOutgoingCount = -1;
    let lastIncomingCount = -1;
    let uiAudioCtx = null;

    /* ======================================================================
       АНТИ-ТЕЛЕМЕТРИЯ — только по хостам, свой домен никогда не блокируется
       ====================================================================== */
    const TRACKER_HOSTS = [
        'sentry.io', 'sentry-cdn.com', 'getsentry.com',
        'google-analytics.com', 'googletagmanager.com', 'googletagservices.com',
        'doubleclick.net', 'googleadservices.com',
        'appmetrica.ru', 'mc.yandex.ru', 'an.yandex.ru', 'ad.metrika.cc',
        'amplitude.com', 'mixpanel.com', 'segment.io', 'segment.com', 'statsig.com',
        'posthog.com', 'crashlytics.com', 'flurry.com', 'branch.io', 'appsflyer.com',
        'adjust.com', 'datadoghq.com', 'bugsnag.com', 'hotjar.com', 'fullstory.com',
        'clarity.ms', 'top100.ru', 'adriver.ru', 'adfox.ru', 'admachine.io',
        'criteo.com', 'taboola.com', 'outbrain.com', 'facebook.net', 'connect.facebook.com'
    ];
    const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const TRACKER_HOST_RE = new RegExp('(^|\\.)(' + TRACKER_HOSTS.map(escapeRe).join('|') + ')$', 'i');
    let blockedCount = 0;
    const blockedListeners = new Set();

    function isOwnOrigin(urlStr) {
        try {
            const u = new URL(urlStr, location.href);
            return u.hostname === location.hostname || u.hostname.endsWith('.max.ru') || u.hostname.endsWith('.vk.com');
        } catch (e) { return true; }
    }

    function isTelemetryUrl(url) {
        try {
            if (!url) return false;
            const u = String(url);
            if (u.startsWith('blob:') || u.startsWith('data:') || u.startsWith('wss://localhost.invalid')) return false;
            if (isOwnOrigin(u)) return false;          // свой API — никогда не трогаем
            const hostname = new URL(u, location.href).hostname;
            return TRACKER_HOST_RE.test(hostname);
        } catch (e) { return false; }
    }

    function markBlocked(kind, url) {
        blockedCount++;
        log('Заблокирован ' + kind + ':', url);
        blockedListeners.forEach((fn) => { try { fn(blockedCount); } catch (e) { /* ignore */ } });
    }

    function installAntiTelemetry() {
        if (!settings.antiTelemetry) return;
        try {

        const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

        // fetch
        const origFetch = win.fetch;
        win.fetch = function (input, init) {
            const url = (input && typeof input === 'object' && input.url) ? input.url : input;
            if (settings.antiTelemetry && isTelemetryUrl(url)) {
                markBlocked('fetch', url);
                return Promise.resolve(new Response('', { status: 204, statusText: 'No Content' }));
            }
            return origFetch.apply(this, arguments);
        };

        // XMLHttpRequest
        const origOpen = win.XMLHttpRequest.prototype.open;
        win.XMLHttpRequest.prototype.open = function (method, url) {
            if (settings.antiTelemetry && isTelemetryUrl(url)) {
                markBlocked('xhr', url);
                this.__imaxBlocked = true;
                arguments[1] = 'data:text/plain,';
            }
            return origOpen.apply(this, arguments);
        };
        const origSend = win.XMLHttpRequest.prototype.send;
        win.XMLHttpRequest.prototype.send = function () {
            if (this.__imaxBlocked) return;
            return origSend.apply(this, arguments);
        };

        // sendBeacon
        if (navigator.sendBeacon) {
            const origBeacon = navigator.sendBeacon.bind(navigator);
            navigator.sendBeacon = function (url) {
                if (settings.antiTelemetry && isTelemetryUrl(url)) {
                    markBlocked('beacon', url);
                    return true;
                }
                return origBeacon.apply(navigator, arguments);
            };
        }

        // WebSocket
        const OrigWS = win.WebSocket;
        function PatchedWS(url, protocols) {
            if (settings.antiTelemetry && isTelemetryUrl(url)) {
                markBlocked('ws', url);
                url = 'wss://localhost.invalid/blocked';
            }
            if (protocols !== undefined) return new OrigWS(url, protocols);
            return new OrigWS(url);
        }
        PatchedWS.prototype = OrigWS.prototype;
        PatchedWS.CONNECTING = OrigWS.CONNECTING;
        PatchedWS.OPEN = OrigWS.OPEN;
        PatchedWS.CLOSING = OrigWS.CLOSING;
        PatchedWS.CLOSED = OrigWS.CLOSED;
        win.WebSocket = PatchedWS;

        // EventSource
        if (win.EventSource) {
            const OrigES = win.EventSource;
            function PatchedES(url, cfg) {
                if (settings.antiTelemetry && isTelemetryUrl(url)) {
                    markBlocked('sse', url);
                    url = 'https://localhost.invalid/blocked';
                }
                return new OrigES(url, cfg);
            }
            PatchedES.prototype = OrigES.prototype;
            PatchedES.CONNECTING = OrigES.CONNECTING;
            PatchedES.OPEN = OrigES.OPEN;
            PatchedES.CLOSED = OrigES.CLOSED;
            win.EventSource = PatchedES;
        }

        log('Анти-телеметрия установлена');
        } catch (e) {
            error('Анти-телеметрия не установлена (не критично):', e);
        }
    }

    /* ======================================================================
       ВСТРОЕННАЯ ТЕМА + СОВМЕСТИМОСТЬ С STYLUS
       ====================================================================== */
    function injectTheme() {
        try {
            if (!THEME_CSS || THEME_CSS === '__IMX_THEME_CSS__') return;
            if (document.getElementById('imx-embedded-theme')) return;
            const style = document.createElement('style');
            style.id = 'imx-embedded-theme';
            style.textContent = THEME_CSS;
            (document.head || document.documentElement).appendChild(style);
            log('Встроенная тема применена, байт:', THEME_CSS.length);
        } catch (e) {
            error('injectTheme:', e);
        }
    }

    /* ======================================================================
       ПРИМЕНЕНИЕ НАСТРОЕК ТЕМЫ (CSS-переменные --imx-* + классы)
       ====================================================================== */
    function applySettings() {
        const root = document.documentElement;
        const accent = /^#[0-9a-fA-F]{6}$/.test(settings.accent) ? settings.accent : DEFAULTS.accent;

        root.style.setProperty('--imx-accent', accent);
        root.style.setProperty('--imx-accent-soft', mixHex(accent, '#FFFFFF', 0.52));
        root.style.setProperty('--imx-accent-deep', mixHex(accent, '#001233', 0.30));
        root.style.setProperty('--imx-radius', settings.radius + 'px');
        root.style.setProperty('--imx-font-scale', String(settings.fontScale));
        root.style.setProperty('--imx-wallpaper-blur', settings.wallpaperBlur + 'px');
        root.style.setProperty('--imx-wallpaper-dim', String(settings.wallpaperDim));

        root.classList.toggle('imx-tails', !!settings.tails);
        root.classList.toggle('imx-privacy', !!settings.privacyBlur);
        root.classList.toggle('imx-noanim', !settings.animations);
        root.classList.toggle('imx-compact', !!settings.compact);
        root.setAttribute('data-imx-bubbles', settings.bubbleStyle === 'accent' ? 'accent' : 'white');

        if (settings.forceDark) {
            root.setAttribute('data-color-scheme', 'dark');
        }
        applyWallpaper();
        applyFaviconAndTitle();
    }

    /* ======================================================================
       ОБОИ
       ====================================================================== */
    // Хосты для обоев: совместимость со старым CSS v5 (там использовался <img>)
    const WALLPAPER_HOSTS = ['.background', '.history.svelte-3850xr', '.openedChat.svelte-1prjz03', 'main'];
    let wallpaperImg = null;

    function applyWallpaper() {
        const root = document.documentElement;
        if (wallpaperBlobUrl) {
            root.style.setProperty('--imx-wallpaper', `url("${wallpaperBlobUrl}")`);
            root.style.setProperty('--custom-wallpaper', `url("${wallpaperBlobUrl}")`, 'important');
        } else if (settings.wallpaperMode === 'none') {
            root.style.setProperty('--imx-wallpaper', 'none');
        }
        injectWallpaperImg();
    }

    // <img>-вариант для старого Stylus-CSS v5 (если пользователь ещё не обновил стиль)
    function injectWallpaperImg() {
        if (!wallpaperBlobUrl) return;
        try {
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
            }
            if (wallpaperImg.src !== wallpaperBlobUrl) {
                wallpaperImg.src = wallpaperBlobUrl;
                wallpaperImg.decode && wallpaperImg.decode().catch(() => {});
            }
        } catch (e) { /* не критично */ }
    }

    async function resolveWallpaper() {
        if (settings.wallpaperMode === 'custom' && settings.wallpaperUrl) {
            try {
                wallpaperBlobUrl = await fetchAsBlobUrl(settings.wallpaperUrl);
            } catch (e) {
                warn('Кастомные обои не загрузились:', e.message);
                wallpaperBlobUrl = '';
            }
        } else if (settings.wallpaperMode === 'none') {
            wallpaperBlobUrl = '';
        } else {
            try {
                wallpaperBlobUrl = await loadFirstAvailable(ASSETS.wallpaper.urls, 1);
            } catch (e) {
                wallpaperBlobUrl = '';
            }
        }
        applyWallpaper();
    }

    /* ======================================================================
       FAVICON & ЗАГОЛОВОК
       ====================================================================== */
    function extractUnreadCount(title) {
        const leading = title.match(/^\((\d+)\)\s*/);
        if (leading) return { count: parseInt(leading[1], 10), raw: leading[0] };
        const trailing = title.match(/\s*\((\d+)\)\s*$/);
        if (trailing) return { count: parseInt(trailing[1], 10), raw: trailing[0] };
        return null;
    }

    function applyFaviconAndTitle() {
        const label = (settings.titleText || '').trim();
        // Заголовок трогаем ТОЛЬКО если пользователь задал свой текст
        if (label) {
            const unread = extractUnreadCount(document.title);
            const targetTitle = unread ? `(${unread.count}) ${label}` : label;
            if (document.title !== targetTitle) {
                document.title = targetTitle;
            }
        }

        const iconSrc = customFaviconBlobUrl || faviconBlobUrl;
        if (!iconSrc || !document.head) return;
        document.documentElement.style.setProperty('--custom-header-icon', `url("${iconSrc}")`, 'important');

        const links = document.querySelectorAll("link[rel*='icon']");
        if (links.length > 0) {
            links.forEach((link) => {
                if (link.href !== iconSrc) {
                    link.href = iconSrc;
                    link.type = 'image/png';
                }
            });
        } else {
            const newLink = document.createElement('link');
            newLink.rel = 'icon';
            newLink.type = 'image/png';
            newLink.href = iconSrc;
            document.head.appendChild(newLink);
        }
    }

    let customFaviconBlobUrl = '';

    async function resolveCustomFavicon() {
        if (!settings.customFaviconUrl) { customFaviconBlobUrl = ''; return; }
        try {
            customFaviconBlobUrl = await fetchAsBlobUrl(settings.customFaviconUrl);
        } catch (e) {
            warn('Кастомная иконка не загрузилась:', e.message);
            customFaviconBlobUrl = '';
        }
        applyFaviconAndTitle();
    }

    /* ======================================================================
       ЗАГРУЗКА АССЕТОВ
       ====================================================================== */
    async function loadAssets() {
        try {
            const [ring, fav] = await Promise.all([
                loadFirstAvailable(ASSETS.ringtone.urls),
                loadFirstAvailable(ASSETS.favicon.urls)
            ]);
            ringtoneBlobUrl = ring;
            faviconBlobUrl = fav;
            log('Ассеты загружены');
            applyFaviconAndTitle();
        } catch (err) {
            error('Ошибка загрузки ассетов, повтор через 8 секунд:', err);
            setTimeout(loadAssets, 8000);
        }
        await resolveWallpaper();
    }

    /* ======================================================================
       ЗВУКИ ИНТЕРФЕЙСА (WebAudio-синтез)
       ====================================================================== */
    function ensureUIAudio() {
        if (!uiAudioCtx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return null;
            uiAudioCtx = new Ctx();
        }
        if (uiAudioCtx.state === 'suspended') uiAudioCtx.resume().catch(() => {});
        return uiAudioCtx;
    }

    function tone(ctx, freq, when, dur, vol, type = 'sine', glideTo = null) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, when);
        if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, when + dur);
        gain.gain.setValueAtTime(0, when);
        gain.gain.linearRampToValueAtTime(vol, when + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
        osc.connect(gain).connect(ctx.destination);
        osc.start(when);
        osc.stop(when + dur + 0.02);
    }

    function playUISound(kind) {
        if (!settings.uiSounds) return;
        const ctx = ensureUIAudio();
        if (!ctx) return;
        const v = Math.max(0, Math.min(1, settings.uiSoundsVolume)) * 0.35;
        const t = ctx.currentTime + 0.01;
        try {
            if (kind === 'send') {
                tone(ctx, 1240, t, 0.09, v, 'sine', 830);
            } else if (kind === 'receive') {
                tone(ctx, 660, t, 0.10, v, 'sine');
                tone(ctx, 880, t + 0.10, 0.12, v, 'sine');
            } else if (kind === 'toggle') {
                tone(ctx, 980, t, 0.06, v * 0.8, 'triangle');
            }
        } catch (e) { /* ignore */ }
    }

    function countBubbles() {
        let outgoing = 0;
        let incoming = 0;
        document.querySelectorAll('[data-bubbles-variant="outgoing"]').forEach((el) => {
            if (el.querySelector('.bubble')) outgoing++;
        });
        document.querySelectorAll('[data-bubbles-variant="incoming"]').forEach((el) => {
            if (el.querySelector('.bubble')) incoming++;
        });
        return { outgoing, incoming };
    }

    function checkMessageSounds() {
        if (!settings.uiSounds) { lastOutgoingCount = lastIncomingCount = -1; return; }
        const { outgoing, incoming } = countBubbles();
        if (lastOutgoingCount >= 0 && lastIncomingCount >= 0) {
            if (outgoing > lastOutgoingCount) playUISound('send');
            else if (incoming > lastIncomingCount) playUISound('receive');
        }
        lastOutgoingCount = outgoing;
        lastIncomingCount = incoming;
    }

    /* ======================================================================
       ФАВИКОНЫ ССЫЛОК
       ====================================================================== */
    function readFaviconDiskCache() {
        const data = safeGetJSON(FAVICON_CACHE_KEY);
        return (data && typeof data === 'object') ? data : {};
    }

    function writeFaviconDiskCache(cache) {
        const now = Date.now();
        const entries = Object.entries(cache)
            .filter(([, v]) => v && v.t && (now - v.t) < FAVICON_TTL_MS)
            .sort((a, b) => b[1].t - a[1].t)
            .slice(0, FAVICON_CACHE_LIMIT);
        safeSetJSON(FAVICON_CACHE_KEY, Object.fromEntries(entries));
    }

    async function getFaviconBlob(domain) {
        if (faviconMemCache.has(domain)) return faviconMemCache.get(domain);

        const disk = readFaviconDiskCache();
        const cached = disk[domain];
        if (cached && cached.d && (Date.now() - cached.t) < FAVICON_TTL_MS) {
            try {
                const blobUrl = await dataUrlToBlobUrl(cached.d);
                faviconMemCache.set(domain, blobUrl);
                return blobUrl;
            } catch (e) { /* идём в сеть */ }
        }

        const sources = [
            `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`,
            `https://icons.duckduckgo.com/ip3/${domain}.ico`
        ];
        for (const url of sources) {
            try {
                const blobUrl = await fetchAsBlobUrl(url, 8000);
                faviconMemCache.set(domain, blobUrl);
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
            } catch (e) { /* следующий источник */ }
        }

        faviconMemCache.set(domain, null);
        return null;
    }

    function enhanceLinks(root = document.body) {
        if (!settings.linkFavicons || !root || !root.querySelectorAll) return;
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
       РИНГТОН
       ====================================================================== */
    function ringtoneVolume() {
        return Math.max(0, Math.min(1, settings.ringtoneVolume));
    }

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
                audio.volume = ringtoneVolume();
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
        const src = ringtoneBlobUrl;
        if (!src) return;
        try {
            if (!customAudio || customAudio.src !== src) {
                if (customAudio) { customAudio.pause(); }
                customAudio = new Audio(src);
                customAudio.loop = true;
                customAudio.volume = 0;
            }
            customAudio.currentTime = 0;
            customAudio.volume = 0;
            const playPromise = customAudio.play();
            if (playPromise && playPromise.catch) {
                playPromise
                    .then(() => fadeIn(customAudio, ringtoneVolume(), FADE_IN_MS))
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
                    .then(() => fadeIn(customAudio, ringtoneVolume(), FADE_IN_MS))
                    .catch(() => {});
            }
        };
        window.addEventListener('pointerdown', retry, true);
        window.addEventListener('keydown', retry, true);
    }

    /* ======================================================================
       ВХОДЯЩИЙ ЗВОНОК — ДЕТЕКЦИЯ
       ====================================================================== */
    function isElementVisible(el) {
        if (!el) return false;
        if (typeof el.checkVisibility === 'function') {
            try {
                return el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: false, checkDisplayNone: true });
            } catch (e) { /* фолбэк ниже */ }
        }
        if (el.getClientRects().length === 0) return false;
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden';
    }

    function pauseForeignMedia() {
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
       ЗАГЛУШКА РОДНОГО РИНГТОНА (WebAudio + media elements)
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
       КОД-БЛОКИ
       ====================================================================== */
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
        if (!settings.codeBlocks || !root || !root.querySelectorAll) return;

        const textNodes = root.querySelectorAll('.bubbleContent .text, .bubbleContent [class*="text"]');

        textNodes.forEach((el) => {
            if (el.dataset.codeParsed === '1' || el.querySelector('.max-code-wrapper')) return;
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
       ПАНЕЛЬ НАСТРОЕК (Shadow DOM, стиль клиента)
       ====================================================================== */
    let panelHost = null;
    let panelShadow = null;
    let panelOpen = false;
    let activeTab = 'look';

    const ACCENT_PRESETS = ['#0A84FF', '#5E5CE6', '#BF5AF2', '#FF375F', '#FF9F0A', '#30D158', '#64D2FF', '#AC8E68'];
    const WALLPAPER_PRESETS = [
        { label: 'Тема по умолчанию', mode: 'default' },
        { label: 'Без обоев (чистый тёмный)', mode: 'none' }
    ];

    function buildPanelHost() {
        if (panelHost) return;
        panelHost = document.createElement('div');
        panelHost.id = 'imx-root';
        panelHost.style.cssText = 'all: initial; position: fixed; z-index: 2147483600; pointer-events: none;';
        panelShadow = panelHost.attachShadow({ mode: 'open' });
        panelShadow.innerHTML = `
            <style>${panelCSS()}</style>
            <div id="fab" title="Настройки iMessage (Ctrl+Alt+Z)">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
                    <circle cx="12" cy="12" r="3.2"></circle>
                    <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.08A1.7 1.7 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.08A1.7 1.7 0 0 0 20.91 10H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"></path>
                </svg>
                <span id="fab-badge" hidden></span>
            </div>
            <div id="panel" hidden>
                <header>
                    <div class="title">
                        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 3C6.9 3 2.8 6.4 2.8 10.6c0 2.4 1.3 4.5 3.4 5.9-.1 1.2-.6 2.3-1.5 3.2-.3.3-.1.8.3.8 1.9 0 3.6-.7 4.9-1.7.7.1 1.4.2 2.1.2 5.1 0 9.2-3.4 9.2-7.6S17.1 3 12 3z"/></svg>
                        <span>iMessage — настройки</span>
                    </div>
                    <button id="panel-close" title="Закрыть">✕</button>
                </header>
                <div class="body">
                    <nav id="tabs"></nav>
                    <div id="tab-content"></div>
                </div>
                <footer>Client X · v9.0.0 · <span id="blocked-inline"></span></footer>
            </div>
        `;
        document.documentElement.appendChild(panelHost);

        panelShadow.getElementById('fab').addEventListener('click', togglePanel);
        panelShadow.getElementById('panel-close').addEventListener('click', togglePanel);

        const tabs = [
            { id: 'look', label: 'Вид' },
            { id: 'wall', label: 'Обои' },
            { id: 'sound', label: 'Звук' },
            { id: 'privacy', label: 'Защита' },
            { id: 'extras', label: 'Фишки' },
            { id: 'about', label: 'О теме' }
        ];
        const nav = panelShadow.getElementById('tabs');
        tabs.forEach((t) => {
            const b = document.createElement('button');
            b.textContent = t.label;
            b.dataset.tab = t.id;
            b.addEventListener('click', () => { activeTab = t.id; buildPanelContent(); playUISound('toggle'); });
            nav.appendChild(b);
        });
    }

    function panelCSS() {
        return `
            * { box-sizing: border-box; }
            #fab {
                all: unset; pointer-events: auto; cursor: pointer;
                position: absolute; right: 18px; bottom: 18px;
                width: 46px; height: 46px; border-radius: 50%;
                display: flex; align-items: center; justify-content: center;
                background: rgba(28, 28, 34, 0.82); color: #F5F5F7;
                border: 1px solid rgba(255,255,255,0.14);
                backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
                box-shadow: 0 10px 30px -8px rgba(0,0,0,0.6);
                transition: transform .15s ease, background .15s ease;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            }
            #fab:hover { transform: scale(1.08); background: rgba(40, 40, 48, 0.9); }
            #fab-badge {
                position: absolute; top: -4px; right: -4px;
                background: #FF453A; color: #fff; font-size: 10px; font-weight: 700;
                min-width: 17px; height: 17px; border-radius: 999px;
                display: flex; align-items: center; justify-content: center; padding: 0 4px;
            }
            #panel {
                all: initial; pointer-events: auto;
                position: absolute; right: 18px; bottom: 74px;
                width: 420px; max-width: calc(100vw - 36px);
                max-height: calc(100vh - 110px);
                display: flex; flex-direction: column;
                font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
                background: rgba(22, 22, 28, 0.86); color: #F5F5F7;
                border: 1px solid rgba(255,255,255,0.14);
                border-radius: 18px;
                backdrop-filter: blur(30px) saturate(1.5); -webkit-backdrop-filter: blur(30px) saturate(1.5);
                box-shadow: 0 30px 90px -20px rgba(0,0,0,0.8);
                animation: imx-slide .22s cubic-bezier(.2,.9,.3,1.15) both;
            }
            @keyframes imx-slide { from { opacity: 0; transform: translateY(14px) scale(.97); } to { opacity: 1; transform: none; } }
            #panel header {
                display: flex; align-items: center; justify-content: space-between;
                padding: 14px 16px; border-bottom: 1px solid rgba(255,255,255,0.09);
            }
            #panel header .title { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 14px; }
            #panel-close {
                all: unset; cursor: pointer; width: 26px; height: 26px; border-radius: 50%;
                display: flex; align-items: center; justify-content: center;
                background: rgba(255,255,255,0.10); font-size: 12px;
            }
            #panel-close:hover { background: rgba(255,255,255,0.2); }
            .body { display: flex; overflow: hidden; flex: 1; min-height: 0; }
            #tabs { display: flex; flex-direction: column; gap: 2px; padding: 10px 8px; border-right: 1px solid rgba(255,255,255,0.09); min-width: 86px; }
            #tabs button {
                all: unset; cursor: pointer; padding: 7px 10px; border-radius: 9px;
                font-size: 12.5px; color: rgba(245,245,247,0.7); text-align: left;
            }
            #tabs button:hover { background: rgba(255,255,255,0.08); color: #fff; }
            #tabs button.active { background: var(--imx-accent, #0A84FF); color: #fff; font-weight: 600; }
            #tab-content { flex: 1; overflow-y: auto; padding: 14px 16px 18px; font-size: 13px; }
            #tab-content::-webkit-scrollbar { width: 6px; }
            #tab-content::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.2); border-radius: 999px; }
            .sec { margin-bottom: 16px; }
            .sec h4 { margin: 0 0 8px; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: rgba(245,245,247,0.45); font-weight: 700; }
            .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 0; }
            .row label { flex: 1; color: rgba(245,245,247,0.92); }
            .row .hint { font-size: 11px; color: rgba(245,245,247,0.4); margin-top: 2px; }
            .sw { position: relative; width: 44px; height: 26px; flex-shrink: 0; cursor: pointer; }
            .sw input { display: none; }
            .sw i {
                position: absolute; inset: 0; border-radius: 999px;
                background: rgba(255,255,255,0.16); transition: background .18s ease;
            }
            .sw i::after {
                content: ""; position: absolute; top: 3px; left: 3px; width: 20px; height: 20px;
                background: #fff; border-radius: 50%; transition: transform .18s ease;
                box-shadow: 0 1px 3px rgba(0,0,0,.4);
            }
            .sw input:checked + i { background: var(--imx-accent, #0A84FF); }
            .sw input:checked + i::after { transform: translateX(18px); }
            input[type="range"] { width: 130px; accent-color: var(--imx-accent, #0A84FF); }
            .val { min-width: 38px; text-align: right; font-variant-numeric: tabular-nums; color: rgba(245,245,247,0.6); font-size: 12px; }
            .swatches { display: flex; flex-wrap: wrap; gap: 8px; }
            .swatch {
                width: 26px; height: 26px; border-radius: 50%; cursor: pointer;
                border: 2px solid transparent; transition: transform .12s ease, border-color .12s ease;
            }
            .swatch:hover { transform: scale(1.12); }
            .swatch.active { border-color: #fff; }
            input[type="color"] { width: 30px; height: 26px; border: none; background: none; cursor: pointer; padding: 0; }
            input[type="text"] {
                all: unset; background: rgba(255,255,255,0.09); border: 1px solid rgba(255,255,255,0.12);
                border-radius: 8px; padding: 6px 9px; color: #F5F5F7; font-size: 12px;
                width: 100%; font-family: inherit;
            }
            input[type="text"]:focus { border-color: var(--imx-accent, #0A84FF); }
            .btn {
                all: unset; cursor: pointer; display: inline-block; text-align: center;
                background: rgba(255,255,255,0.10); border: 1px solid rgba(255,255,255,0.14);
                border-radius: 9px; padding: 6px 12px; font-size: 12.5px; color: #F5F5F7;
                transition: background .15s ease;
            }
            .btn:hover { background: rgba(255,255,255,0.18); }
            .btn.primary { background: var(--imx-accent, #0A84FF); border-color: transparent; color: #fff; font-weight: 600; }
            .btn.danger { background: rgba(255,69,58,0.16); border-color: rgba(255,69,58,0.4); color: #FF9a93; }
            .wpopts { display: flex; flex-direction: column; gap: 6px; }
            .wpopt { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 10px; cursor: pointer; background: rgba(255,255,255,0.06); border: 1px solid transparent; }
            .wpopt:hover { background: rgba(255,255,255,0.10); }
            .wpopt.active { border-color: var(--imx-accent, #0A84FF); background: color-mix(in srgb, var(--imx-accent, #0A84FF) 18%, transparent); }
            textarea {
                all: unset; width: 100%; min-height: 70px; background: rgba(255,255,255,0.07);
                border: 1px solid rgba(255,255,255,0.12); border-radius: 8px; padding: 8px;
                font-size: 11px; font-family: ui-monospace, monospace; color: rgba(245,245,247,0.8);
            }
            footer { padding: 9px 16px; border-top: 1px solid rgba(255,255,255,0.09); font-size: 11px; color: rgba(245,245,247,0.45); }
            .stat { display: flex; gap: 8px; align-items: baseline; }
            .stat b { font-size: 20px; color: var(--imx-accent, #0A84FF); }
            .kv { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; font-size: 12px; color: rgba(245,245,247,0.7); }
            .kv b { color: #F5F5F7; }
        `;
    }

    function el(html) {
        const t = document.createElement('template');
        t.innerHTML = html.trim();
        return t.content.firstElementChild;
    }

    function mkToggle(label, key, hint) {
        const row = el(`<div class="row"><div style="flex:1"><label>${label}</label>${hint ? `<div class="hint">${hint}</div>` : ''}</div>
            <span class="sw"><input type="checkbox" data-key="${key}" ${settings[key] ? 'checked' : ''}><i></i></span></div>`);
        row.querySelector('input').addEventListener('change', (e) => setSetting(key, e.target.checked));
        return row;
    }

    function mkSlider(label, key, min, max, step, unit) {
        const row = el(`<div class="row"><label>${label}</label>
            <input type="range" data-key="${key}" min="${min}" max="${max}" step="${step}" value="${settings[key]}">
            <span class="val">${settings[key]}${unit || ''}</span></div>`);
        const input = row.querySelector('input');
        const val = row.querySelector('.val');
        input.addEventListener('input', () => {
            const v = parseFloat(input.value);
            val.textContent = v + (unit || '');
            settings[key] = v;
            saveSettings();
            applySettings();
        });
        input.addEventListener('change', () => setSetting(key, parseFloat(input.value)));
        return row;
    }

    function mkText(label, key, placeholder) {
        const row = el(`<div class="row" style="flex-direction:column;align-items:stretch;gap:6px">
            <label>${label}</label>
            <input type="text" data-key="${key}" placeholder="${placeholder || ''}" value="${settings[key] || ''}"></div>`);
        const input = row.querySelector('input');
        input.addEventListener('change', () => setSetting(key, input.value.trim()));
        return row;
    }

    function buildPanelContent() {
        if (!panelShadow) return;
        const nav = panelShadow.getElementById('tabs');
        nav.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.tab === activeTab));
        const c = panelShadow.getElementById('tab-content');
        c.innerHTML = '';

        if (activeTab === 'look') {
            const bs = el('<div class="sec"><h4>Исходящие пузыри</h4></div>');
            const bso = el('<div class="wpopts"></div>');
            const bsopts = [
                { id: 'white', label: 'Белые — классика iMessage (тёмный текст)' },
                { id: 'accent', label: 'Акцентные — синие/цветные (белый текст)' }
            ];
            bsopts.forEach((p) => {
                const o = el(`<div class="wpopt ${settings.bubbleStyle === p.id ? 'active' : ''}">${p.label}</div>`);
                o.addEventListener('click', () => { setSetting('bubbleStyle', p.id); buildPanelContent(); playUISound('toggle'); });
                bso.appendChild(o);
            });
            bs.appendChild(bso);
            c.appendChild(bs);

            c.appendChild(el('<div class="sec"><h4>Акцентный цвет</h4></div>'));
            const sw = el('<div class="swatches"></div>');
            ACCENT_PRESETS.forEach((col) => {
                const s = el(`<span class="swatch ${settings.accent.toLowerCase() === col.toLowerCase() ? 'active' : ''}" style="background:${col}" title="${col}"></span>`);
                s.addEventListener('click', () => { setSetting('accent', col); buildPanelContent(); playUISound('toggle'); });
                sw.appendChild(s);
            });
            const picker = el('<input type="color" title="Свой цвет" value="' + settings.accent + '">');
            picker.addEventListener('input', () => setSetting('accent', picker.value));
            sw.appendChild(picker);
            c.appendChild(sw);

            const g = el('<div class="sec"><h4>Геометрия и текст</h4></div>');
            g.appendChild(mkSlider('Радиус пузырей', 'radius', 8, 26, 1, 'px'));
            g.appendChild(mkSlider('Размер текста', 'fontScale', 0.85, 1.35, 0.05, '×'));
            g.appendChild(mkToggle('Хвостики пузырей (iMessage)', 'tails', 'Уголок на последнем пузыре группы'));
            g.appendChild(mkToggle('Компактный режим', 'compact'));
            g.appendChild(mkToggle('Анимации', 'animations'));
            c.appendChild(g);
        }

        if (activeTab === 'wall') {
            const g = el('<div class="sec"><h4>Обои чата</h4></div>');
            const opts = el('<div class="wpopts"></div>');
            WALLPAPER_PRESETS.forEach((p) => {
                const o = el(`<div class="wpopt ${settings.wallpaperMode === p.mode ? 'active' : ''}">${p.label}</div>`);
                o.addEventListener('click', () => { setSetting('wallpaperMode', p.mode); resolveWallpaper(); buildPanelContent(); });
                opts.appendChild(o);
            });
            const custom = el(`<div class="wpopt ${settings.wallpaperMode === 'custom' ? 'active' : ''}">Своя картинка по ссылке</div>`);
            custom.addEventListener('click', () => { setSetting('wallpaperMode', 'custom'); resolveWallpaper(); buildPanelContent(); });
            opts.appendChild(custom);
            g.appendChild(opts);
            c.appendChild(g);

            const u = el('<div class="sec"><h4>Ссылка на картинку</h4></div>');
            u.appendChild(mkText('', 'wallpaperUrl', 'https://... .jpg / .png'));
            u.querySelector('input').addEventListener('change', () => { resolveWallpaper(); });
            c.appendChild(u);

            const b = el('<div class="sec"><h4>Обработка</h4></div>');
            b.appendChild(mkSlider('Размытие', 'wallpaperBlur', 0, 30, 1, 'px'));
            b.appendChild(mkSlider('Затемнение', 'wallpaperDim', 0, 0.8, 0.05, ''));
            c.appendChild(b);
        }

        if (activeTab === 'sound') {
            const g = el('<div class="sec"><h4>Рингтон звонка</h4></div>');
            g.appendChild(mkSlider('Громкость', 'ringtoneVolume', 0, 1, 0.05, ''));
            const test = el('<div class="row"><button class="btn primary" id="test-ring">▶ Проверить рингтон</button></div>');
            test.querySelector('#test-ring').addEventListener('click', () => {
                if (isIncomingActive) return;
                const prev = isIncomingActive;
                isIncomingActive = true;
                startCustomRingtone();
                setTimeout(() => {
                    isIncomingActive = prev;
                    stopCustomRingtone();
                }, 3000);
            });
            g.appendChild(test);
            c.appendChild(g);

            const u = el('<div class="sec"><h4>Звуки интерфейса</h4></div>');
            u.appendChild(mkToggle('Звуки отправки/получения', 'uiSounds', 'Лёгкие iMessage-попы'));
            u.appendChild(mkSlider('Громкость звуков UI', 'uiSoundsVolume', 0, 1, 0.05, ''));
            c.appendChild(u);
        }

        if (activeTab === 'privacy') {
            const g = el('<div class="sec"><h4>Анти-телеметрия</h4></div>');
            g.appendChild(mkToggle('Блокировать трекеры и аналитику', 'antiTelemetry', 'fetch, XHR, WebSocket, sendBeacon, SSE'));
            const stat = el(`<div class="stat" style="padding:8px 0 2px"><b>${blockedCount}</b><span>трекинговых запросов заблокировано</span></div>`);
            g.appendChild(stat);
            c.appendChild(g);

            const p = el('<div class="sec"><h4>Приватность</h4></div>');
            p.appendChild(mkToggle('Скрывать содержимое (blur)', 'privacyBlur', 'Имена, аватарки, сообщения размыты, пока курсор вне окна'));
            p.appendChild(mkToggle('Принудительно тёмная схема', 'forceDark', 'Даже если MAX переключён на светлую тему'));
            c.appendChild(p);
        }

        if (activeTab === 'extras') {
            const i = el('<div class="sec"><h4>Иконка и заголовок</h4></div>');
            i.appendChild(mkText('Ссылка на свою иконку вкладки', 'customFaviconUrl', 'https://... .png'));
            const favIn = i.querySelector('input');
            favIn.addEventListener('change', () => { resolveCustomFavicon(); });
            i.appendChild(mkText('Текст заголовка вкладки', 'titleText', 'iMessage'));
            c.appendChild(i);

            const f = el('<div class="sec"><h4>Форматирование</h4></div>');
            f.appendChild(mkToggle('Код-блоки ``` с кнопкой «Копировать»', 'codeBlocks'));
            f.appendChild(mkToggle('Фавиконы в ссылках', 'linkFavicons'));
            c.appendChild(f);
        }

        if (activeTab === 'about') {
            const a = el(`<div class="sec"><h4>iMessage for MAX — Client X</h4>
                <div class="kv">
                    <b>Версия:</b><span>9.0.0</span>
                    <b>Тема:</b><span>CSS v6.0.0 (Stylus)</span>
                    <b>Заблокировано:</b><span id="blocked-big">${blockedCount}</span>
                </div>
                <p class="hint" style="margin-top:10px">Горячая клавиша панели: Ctrl+Alt+Z. Все настройки хранятся локально.</p>
            </div>`);
            c.appendChild(a);

            const x = el('<div class="sec"><h4>Экспорт / импорт настроек</h4></div>');
            const ta = document.createElement('textarea');
            ta.value = JSON.stringify(settings, null, 1);
            x.appendChild(ta);
            const btns = el('<div class="row" style="gap:8px"><button class="btn" id="exp">Копировать</button><button class="btn" id="imp">Применить из поля</button><button class="btn danger" id="rst">Сбросить всё</button></div>');
            btns.querySelector('#exp').addEventListener('click', async () => {
                ta.value = JSON.stringify(settings, null, 1);
                await copyText(ta.value);
                btns.querySelector('#exp').textContent = 'Скопировано ✓';
                setTimeout(() => { btns.querySelector('#exp').textContent = 'Копировать'; }, 1500);
            });
            btns.querySelector('#imp').addEventListener('click', () => {
                try {
                    settings = { ...DEFAULTS, ...JSON.parse(ta.value) };
                    saveSettings();
                    applySettings();
                    resolveWallpaper();
                    resolveCustomFavicon();
                    buildPanelContent();
                } catch (e) { alert('Некорректный JSON'); }
            });
            btns.querySelector('#rst').addEventListener('click', () => {
                if (confirm('Сбросить все настройки темы?')) resetSettings();
            });
            x.appendChild(btns);
            c.appendChild(x);
        }

        const inline = panelShadow.getElementById('blocked-inline');
        if (inline) inline.textContent = `заблокировано трекеров: ${blockedCount}`;
    }

    function refreshPanelValues() {
        const inline = panelShadow && panelShadow.getElementById('blocked-inline');
        if (inline) inline.textContent = `заблокировано трекеров: ${blockedCount}`;
        const big = panelShadow && panelShadow.getElementById('blocked-big');
        if (big) big.textContent = String(blockedCount);
        const badge = panelShadow && panelShadow.getElementById('fab-badge');
        if (badge && blockedCount > 0) {
            badge.hidden = false;
            badge.textContent = blockedCount > 99 ? '99+' : String(blockedCount);
        }
    }

    function togglePanel() {
        buildPanelHost();
        panelOpen = !panelOpen;
        const panel = panelShadow.getElementById('panel');
        panel.hidden = !panelOpen;
        if (panelOpen) buildPanelContent();
        playUISound('toggle');
    }

    blockedListeners.add(() => refreshPanelValues());

    /* ======================================================================
       OBSERVERS & STARTUP
       ====================================================================== */
    function startObservers() {
        if (!document.body) {
            requestAnimationFrame(startObservers);
            return;
        }
        applySettings();
        buildPanelHost();
        enhanceLinks();
        enhanceCodeBlocks();

        const pendingNodes = new Set();
        let scheduled = false;

        function processPending() {
            scheduled = false;
            applyFaviconAndTitle();
            checkIncomingDialog();
            checkMessageSounds();
            if (settings.forceDark) {
                document.documentElement.setAttribute('data-color-scheme', 'dark');
            }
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

        let tick = 0;
        setInterval(() => {
            tick++;
            applyFaviconAndTitle();
            checkIncomingDialog();
            if (tick % 2 === 0) {
                enhanceLinks();
                enhanceCodeBlocks();
            }
        }, BACKUP_INTERVAL_MS);
    }

    // Горячая клавиша панели
    window.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.altKey && (e.code === 'KeyZ' || e.key === 'z' || e.key === 'я' || e.key === 'Я')) {
            e.preventDefault();
            togglePanel();
        }
    }, true);

    loadSettings();
    injectTheme();
    try { installAntiTelemetry(); } catch (e) { error('antiTelemetry:', e); }
    try { applySettings(); } catch (e) { error('applySettings:', e); }
    try { loadAssets(); } catch (e) { error('loadAssets:', e); }
    try { startObservers(); } catch (e) { error('startObservers:', e); }
})();
