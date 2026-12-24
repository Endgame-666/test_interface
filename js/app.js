'use strict';

const BOT_URL = 'https://t.me/voice_changer_6_bot';
const WAVE_RATE = 20; // отсчётов громкости в секунду, как в tools/add_voice.py
const BARS = 42;

const tg = window.Telegram && window.Telegram.WebApp;
const insideTelegram = Boolean(tg && tg.platform && tg.platform !== 'unknown');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

const page = document.documentElement;
const cast = document.getElementById('cast');
const template = document.getElementById('voice-template');
const cta = document.getElementById('cta');
const player = new Audio();

const rows = [];
let open = null; // раскрытая строка
let openedAt = 0;
let frame = 0;

/* Память о любимых и последнем голосе живёт в браузере Telegram */

function recall(key, fallback) {
    try {
        const value = JSON.parse(localStorage.getItem(key));
        return value === null ? fallback : value;
    } catch {
        return fallback;
    }
}

function remember(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // хранилище закрыто: выбор просто не запомнится
    }
}

const favourites = new Set(recall('favorites', []).map(Number));

/* Цвета */

function luminance(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return 0.299 * r + 0.587 * g + 0.114 * b;
}

/** В тёмной теме фоном всегда становится тёмный цвет из пары. */
function colorsOf({ color, ink }) {
    const dark = insideTelegram ? tg.colorScheme === 'dark' : systemDark.matches;
    return dark && luminance(color) > luminance(ink) ? { bg: ink, ink: color } : { bg: color, ink };
}

function paint(element, { bg, ink }) {
    element.style.setProperty('--bg', bg);
    element.style.setProperty('--ink', ink);
}

/** Красит страницу и рамку Telegram в цвета голоса. */
function paintPage(voice) {
    const colors = colorsOf(voice);
    paint(page, colors);
    if (!insideTelegram) return;
    if (tg.isVersionAtLeast('6.9')) tg.setHeaderColor(colors.bg);
    if (tg.isVersionAtLeast('6.1')) tg.setBackgroundColor(colors.bg);
    if (tg.isVersionAtLeast('7.10')) tg.setBottomBarColor(colors.bg);
    tg.MainButton.setParams({ color: colors.ink, text_color: colors.bg });
}

function repaint() {
    rows.forEach((row) => paint(row.element, colorsOf(row.voice)));
    paintPage((open || rows[0]).voice);
}

/* Строка голоса */

function createRow(voice) {
    const element = template.content.firstElementChild.cloneNode(true);
    const find = (selector) => element.querySelector(selector);
    const row = {
        voice,
        element,
        levels: [...voice.wave].map((digit) => parseInt(digit, 16) / 15),
        name: find('.voice__name'),
        about: find('.voice__about'),
        like: find('.voice__like'),
        play: find('.voice__play'),
        seek: find('.wave__seek'),
        time: find('.voice__time'),
        letters: [],
        heights: [],
        bars: [],
    };

    element.style.setProperty('--size', voice.type.size);
    element.style.setProperty('--stretch', `${voice.type.stretch}%`);
    element.style.setProperty('--weight', voice.type.weight);
    element.classList.toggle('voice--tail', /[ДЦЩдруфцщgjpqy]/.test(voice.name));
    element.classList.toggle('voice--hat', /[ЁЙ]/.test(voice.name));

    row.name.setAttribute('aria-label', voice.name);
    for (const symbol of voice.name) {
        const letter = document.createElement('span');
        letter.className = 'letter';
        letter.setAttribute('aria-hidden', 'true');
        letter.textContent = symbol;
        row.name.append(letter);
        row.letters.push(letter);
    }
    const letterPeaks = peaks(row.levels, row.letters.length);
    const [low, high] = [Math.min(...letterPeaks), Math.max(...letterPeaks)];
    row.rest = letterPeaks.map((peak) => 1.05 + 0.8 * (high > low ? (peak - low) / (high - low) : 0.5));

    const wave = find('.wave__bars');
    for (const level of peaks(row.levels, BARS)) {
        const bar = document.createElement('i');
        bar.style.setProperty('--level', level.toFixed(2));
        wave.append(bar);
        row.bars.push(bar);
    }

    row.about.textContent = voice.about;
    row.seek.max = Math.round(voice.seconds * 10);
    showProgress(row, 0);
    showLike(row);

    row.name.addEventListener('click', () => (row === open ? togglePlay() : select(row, true)));
    row.play.addEventListener('click', togglePlay);
    row.like.addEventListener('click', () => toggleLike(row));
    row.seek.addEventListener('input', () => {
        player.currentTime = row.seek.value / 10;
        showProgress(row, player.currentTime);
    });
    return row;
}

/** Самое громкое место в каждом из count равных кусков записи. */
function peaks(levels, count) {
    const part = levels.length / count;
    return Array.from({ length: count }, (_, i) => {
        const from = Math.floor(i * part);
        return Math.max(...levels.slice(from, Math.max(from + 1, Math.floor((i + 1) * part))));
    });
}

function setHeights(row, heights) {
    row.heights = heights;
    row.letters.forEach((letter, i) => {
        letter.style.transform = heights[i] === 1 ? '' : `scaleY(${heights[i].toFixed(3)})`;
    });
}

function showProgress(row, seconds) {
    const share = seconds / row.voice.seconds;
    row.bars.forEach((bar, i) => bar.classList.toggle('is-past', share > 0 && i / BARS <= share));
    row.seek.value = Math.round(seconds * 10);
    const left = Math.max(0, Math.round(row.voice.seconds - seconds));
    row.time.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

/* Выбор и прослушивание */

function select(row, withSound) {
    const previous = open;
    const start = row.element.getBoundingClientRect().top;
    open = row;
    openedAt = performance.now();
    if (previous) {
        previous.element.classList.remove('is-open', 'is-playing');
        previous.name.setAttribute('aria-expanded', 'false');
        setHeights(previous, previous.letters.map(() => 1));
        showProgress(previous, 0);
    }
    row.element.classList.add('is-open');
    row.name.setAttribute('aria-expanded', 'true');
    setHeights(row, row.rest);
    paintPage(row.voice);
    holdInView(row.element, start);

    player.src = `audio/${row.voice.slug}.mp3`;
    if (withSound) {
        play();
        if (insideTelegram && tg.isVersionAtLeast('6.1')) tg.HapticFeedback.selectionChanged();
    }
    if (insideTelegram) {
        tg.MainButton.setParams({ text: 'Выбрать этот голос', is_visible: true });
    } else {
        cta.href = botLink(row.voice);
        cta.hidden = false;
    }
}

/** Пока строки растут и сжимаются, держит выбранную под пальцем и целиком на экране. */
function holdInView(element, start) {
    const duration = calm.matches ? 0 : 380;
    const began = performance.now();
    const step = (now) => {
        const share = duration ? Math.min(1, (now - began) / duration) : 1;
        const box = element.getBoundingClientRect();
        const bottom = window.innerHeight - (cta.hidden ? 0 : cta.offsetHeight);
        const target = Math.max(0, Math.min(start, bottom - box.height));
        window.scrollBy(0, box.top - (start + (target - start) * share));
        if (share < 1 && element === open?.element) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

/** Кнопка Telegram появляется вместе с первым выбором и отнимает место снизу. */
window.addEventListener('resize', () => {
    if (open && performance.now() - openedAt < 1000) {
        holdInView(open.element, open.element.getBoundingClientRect().top);
    }
});

function togglePlay() {
    if (player.paused) play();
    else player.pause();
}

async function play() {
    const row = open;
    try {
        await player.play();
    } catch (error) {
        // AbortError: человек уже нажал на другое имя
        if (error.name !== 'AbortError' && row === open) row.about.textContent = 'Пример не загрузился, но голос выбрать можно';
    }
}

player.addEventListener('play', () => {
    open.element.classList.add('is-playing');
    open.play.setAttribute('aria-label', 'Пауза');
    cancelAnimationFrame(frame);
    speak();
});

player.addEventListener('pause', settle);
player.addEventListener('ended', () => {
    settle();
    showProgress(open, 0);
});

/** Имя «говорит»: каждая буква растёт вместе с громкостью, волна бежит слева направо. */
function speak() {
    const row = open;
    if (player.paused) return;
    showProgress(row, player.currentTime);
    if (!calm.matches) {
        setHeights(row, row.heights.map((height, i) => {
            const place = Math.max(0, (player.currentTime - i * 0.04) * WAVE_RATE);
            const index = Math.min(row.levels.length - 1, Math.floor(place));
            const next = Math.min(row.levels.length - 1, index + 1);
            const level = row.levels[index] + (row.levels[next] - row.levels[index]) * (place % 1);
            return height + (0.95 + 1.05 * level - height) * 0.45;
        }));
    }
    frame = requestAnimationFrame(speak);
}

function settle() {
    cancelAnimationFrame(frame);
    open.element.classList.remove('is-playing');
    open.play.setAttribute('aria-label', 'Слушать');
    setHeights(open, open.rest);
}

/* Избранное: любимые голоса в следующий раз окажутся первыми */

function showLike(row) {
    const liked = favourites.has(row.voice.id);
    row.element.classList.toggle('is-liked', liked);
    row.like.setAttribute('aria-pressed', String(liked));
}

function toggleLike(row) {
    const { id, about } = row.voice;
    if (favourites.has(id)) favourites.delete(id);
    else favourites.add(id);
    remember('favorites', [...favourites]);
    showLike(row);
    if (insideTelegram && tg.isVersionAtLeast('6.1')) tg.HapticFeedback.impactOccurred('light');

    clearTimeout(row.notice);
    row.about.textContent = favourites.has(id) ? 'В следующий раз будет первым' : about;
    row.notice = setTimeout(() => { row.about.textContent = about; }, 2000);
}

/* Запуск */

/** Ссылка на бота, которая сразу выбирает голос. */
function botLink(voice) {
    return `${BOT_URL}?start=voice_${voice.id}`;
}

function choose() {
    player.pause();
    remember('lastVoice', open.voice.id);
    if (tg.initData) { // открыли из профиля бота или по ссылке: sendData работает только с кнопки «Выбрать голос»
        tg.openTelegramLink(botLink(open.voice));
        tg.close();
    } else {
        tg.sendData(JSON.stringify({ characterId: open.voice.id })); // Telegram сам закроет приложение
    }
}

async function start() {
    const response = await fetch('voices.json', { cache: 'no-cache' });
    const voices = await response.json();
    const isLiked = (voice) => favourites.has(voice.id);
    for (const voice of [...voices.filter(isLiked), ...voices.filter((voice) => !isLiked(voice))]) {
        const row = createRow(voice);
        rows.push(row);
        cast.append(row.element);
    }

    if (insideTelegram) {
        tg.expand();
        if (tg.isVersionAtLeast('7.7')) tg.disableVerticalSwipes();
        tg.onEvent('themeChanged', repaint);
        tg.MainButton.onClick(choose);
    }
    systemDark.addEventListener('change', repaint);
    repaint();

    const last = rows.find((row) => row.voice.id === recall('lastVoice', 0));
    if (last) select(last, false);
}

start()
    .catch(() => {
        cast.textContent = 'Голоса не загрузились. Проверь интернет и открой список ещё раз.';
        cast.className = 'hint';
    })
    .finally(() => insideTelegram && tg.ready());
