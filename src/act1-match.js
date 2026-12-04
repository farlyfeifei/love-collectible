/**
 * 拆出照片后，拖到相框配对。各幕共用此交互；相框网格随卡数变化（四张 2×2，六张 2×3，九张 3×3）。
 * 故事正文来自 cards-config.js 各幕 story，配对完成后在右侧栏由虚到实浮现。
 */
import { SHARED_BACKGROUND, ASSET_CACHE } from './cards-config.js?v=20261205-template';

const FRAME_LAYOUT_4 = [
  { left: 8.5, top: 9, rot: -3.6 },
  { left: 40, top: 14.5, rot: 4.2 },
  { left: 11.5, top: 53, rot: 2.4 },
  { left: 43.5, top: 57.5, rot: -2.8 },
];

const FRAME_LAYOUT_9 = [
  { rot: -2.8 },
  { rot: 2.4 },
  { rot: -1.8 },
  { rot: 2.2 },
  { rot: -1.2 },
  { rot: 2.8 },
  { rot: -2.4 },
  { rot: 1.6 },
  { rot: -2.0 },
];

const FRAME_LAYOUT_6 = [
  { rot: -2.6 },
  { rot: 2.2 },
  { rot: -1.8 },
  { rot: 2.4 },
  { rot: -1.4 },
  { rot: 2.0 },
];

function frameLayoutFor(count) {
  if (count > 6) return FRAME_LAYOUT_9;
  if (count > 4) return FRAME_LAYOUT_6;
  return FRAME_LAYOUT_4;
}

function gridColsFor(count) {
  return count > 4 ? 3 : 2;
}

function $(sel) {
  return document.querySelector(sel);
}

function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function clientToPose(clientX, clientY) {
  return {
    x: clientX - window.innerWidth / 2,
    y: clientY - window.innerHeight / 2,
  };
}

function rectCenterPose(rect) {
  return clientToPose(rect.left + rect.width / 2, rect.top + rect.height / 2);
}

export function createAct1Match({ sound, prefersReducedMotion, liveStatus, onRequestNextPack, hasNextPack, onBingoCelebrate } = {}) {
  const nextBtn = $('#nextStepBtn');
  const layer = $('#matchLayer');
  const board = $('#matchBoard');
  const bgImg = $('#matchBgImg');
  const bingoWord = $('#bingoWord');
  const storyPanel = $('#storyPanel');
  const matchHint = $('#matchHint');
  const comingSoon = $('#comingSoonToast');
  const shutterFlash = $('#shutterFlash');
  const skipBtn = $('#matchSkipBtn');
  const reviewMode = (() => {
    try {
      return new URLSearchParams(window.location.search).get('review') === '1';
    } catch {
      return false;
    }
  })();

  if (bgImg && SHARED_BACKGROUND) {
    bgImg.src = `${SHARED_BACKGROUND}?v=${ASSET_CACHE}`;
  }

  let active = false;
  let currentAct = null;
  let storyAppeared = false;
  let storyReady = false;
  let cardsRef = [];
  let drag = null;
  let longPressTimer = 0;
  let lastTapAt = 0;
  let suppressClickUntil = 0;
  let comingSoonTimer = 0;
  let bingoTimer = 0;
  let storyTimer = 0;

  function isActive() {
    return active;
  }

  function isBusyDrag() {
    return Boolean(drag);
  }

  function clearTimers() {
    clearTimeout(longPressTimer);
    clearTimeout(comingSoonTimer);
    clearTimeout(bingoTimer);
    clearTimeout(storyTimer);
    longPressTimer = 0;
  }

  function isPortraitMatch() {
    return window.innerHeight > window.innerWidth * 1.05;
  }

  function isShortLandscape() {
    return window.innerWidth >= window.innerHeight && window.innerHeight <= 540;
  }

  function applyMatchShell() {
    const portrait = isPortraitMatch();
    document.body.classList.toggle('match-portrait', active && portrait);
    document.body.classList.toggle('match-short', active && isShortLandscape());
    document.body.classList.toggle('match-complete', active && storyAppeared);
    const n = frameSourceCards().length;
    document.body.classList.toggle('match-grid-9', active && n >= 9);
    document.body.classList.toggle('match-grid-6', active && n > 4 && n < 9);
    // 不再显示「把右边/下面的卡拖进对应的相框」提示
  }

  function applyStoryCopy(act) {
    if (!storyPanel || !act) return;
    const kicker = storyPanel.querySelector('.story-kicker');
    if (kicker) kicker.textContent = act.storyKicker || act.title || '';
    const body = storyPanel.querySelector('.story-body');
    if (body) body.textContent = act.story || '';
    if (bgImg && act.background) {
      bgImg.src = `${act.background}?v=${ASSET_CACHE}`;
    }
  }

  function wrapStoryLines(ctx, text, maxWidth) {
    const lines = [];
    const src = String(text || '');
    if (!src) return lines;
    let buf = '';
    for (const ch of src) {
      if (ch === '\n') {
        lines.push(buf);
        buf = '';
        continue;
      }
      const trial = buf + ch;
      if (buf && ctx.measureText(trial).width > maxWidth) {
        lines.push(buf);
        buf = ch;
      } else {
        buf = trial;
      }
    }
    if (buf) lines.push(buf);
    return lines;
  }

  function frameSourceCards() {
    // 相框必须跟本包实际抽出的卡走，绝不用可能错位的另一份 act.cards
    if (cardsRef.length) return cardsRef.map((c) => c.def);
    return currentAct?.cards?.length ? currentAct.cards : [];
  }

  function railMetrics() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardEl = cardsRef[0]?.el;
    const baseW = cardEl?.offsetWidth || 160;
    const baseH = cardEl?.offsetHeight || baseW * 1.4;
    const n = Math.max(1, cardsRef.length);
    const multi = n > 4;

    if (isPortraitMatch()) {
      const railTop = vh * (n >= 9 ? 0.56 : multi ? 0.50 : 0.62);
      const railH = Math.max(96, vh - railTop);
      const sidePad = Math.max(12, vw * (multi ? 0.04 : 0.05));
      const usableW = Math.max(120, vw - sidePad * 2);
      const usableH = Math.max(80, railH * 0.86);
      if (multi) {
        const cols = gridColsFor(n);
        const rows = Math.ceil(n / cols);
        const gapX = Math.max(8, usableW * 0.04);
        const gapY = Math.max(6, usableH * 0.04);
        const s = Math.min(
          (usableW - gapX * (cols - 1)) / (cols * baseW),
          (usableH - gapY * (rows - 1)) / (rows * baseH),
          0.62,
        );
        const gridW = cols * baseW * s + (cols - 1) * gapX;
        const gridH = rows * baseH * s + (rows - 1) * gapY;
        const originX = vw / 2 - gridW / 2 + (baseW * s) / 2;
        const originY = railTop + (railH - gridH) / 2 + (baseH * s) / 2;
        return { mode: 'portrait-grid', s, cols, gapX, gapY, originX, originY, baseW, baseH };
      }
      const s = Math.min((usableH * 0.92) / baseH, (usableW / n) * 0.86 / baseW, 0.92);
      const step = n === 1 ? 0 : Math.min(baseW * s * 1.16, (usableW - baseW * s) / (n - 1));
      const firstX = vw / 2 - (step * (n - 1)) / 2;
      const cy = railTop + railH * 0.52;
      return { mode: 'portrait', s, step, firstX, cy, baseW, baseH };
    }

    const railLeft = vw * 0.75;
    const railW = vw * 0.25;
    const topPad = Math.max(isShortLandscape() ? 48 : 72, vh * 0.1);
    const botPad = Math.max(isShortLandscape() ? 16 : 28, vh * 0.05);
    const usableH = Math.max(120, vh - topPad - botPad);
    const stack = multi ? Math.max(3.2, 1 + (n - 1) * 0.36) : 3.05;
    const s = Math.min((railW * 0.78) / baseW, usableH / (baseH * stack), 0.78);
    const step = Math.min(baseH * s * (multi ? 0.52 : 0.72), (usableH - baseH * s) / Math.max(1, n - 1));
    const firstY = topPad + (baseH * s) / 2;
    return { mode: 'landscape', railLeft, railW, s, step, firstY, baseW, baseH };
  }

  function computeRailPose(card) {
    const m = railMetrics();
    const order = [...cardsRef].filter((c) => c.matchState !== 'placed').sort((a, b) => a.slot - b.slot);
    const idx = Math.max(0, order.indexOf(card));
    const mid = (order.length - 1) / 2;
    if (m.mode === 'portrait-grid') {
      const col = idx % m.cols;
      const row = Math.floor(idx / m.cols);
      const cx = m.originX + col * (m.baseW * m.s + m.gapX);
      const cy = m.originY + row * (m.baseH * m.s + m.gapY);
      return { ...clientToPose(cx, cy), s: m.s, rz: (col - 1) * 2.2, z: 80 + idx };
    }
    if (m.mode === 'portrait') {
      const cx = m.firstX + idx * m.step;
      return { ...clientToPose(cx, m.cy), s: m.s, rz: (idx - mid) * 2.2, z: 80 + idx };
    }
    const cx = m.railLeft + m.railW * 0.5;
    const cy = m.firstY + idx * m.step;
    return { ...clientToPose(cx, cy), s: m.s, rz: (idx - mid) * 2.2, z: 80 + idx };
  }


  function layoutStoryColumn() {
    if (!storyPanel) return;
    if (!active || isPortraitMatch()) {
      storyPanel.style.removeProperty('--story-min-left');
      return;
    }
    const gap = isShortLandscape() ? 8 : 12;
    let frameRight = 0;
    for (const el of frameEls()) {
      const r = el.getBoundingClientRect();
      if (r.width) frameRight = Math.max(frameRight, r.right);
      const cap = el.querySelector('.photo-frame-caption');
      if (cap) {
        const cr = cap.getBoundingClientRect();
        if (cr.width) frameRight = Math.max(frameRight, cr.right);
      }
    }
    for (const c of cardsRef) {
      if (c.matchState === 'placed' && c.el) {
        const r = c.el.getBoundingClientRect();
        if (r.width) frameRight = Math.max(frameRight, r.right);
      }
    }
    if (!frameRight) frameRight = window.innerWidth * 0.62;
    const minLeft = Math.min(frameRight + gap, window.innerWidth * 0.72);
    storyPanel.style.setProperty('--story-min-left', `${Math.round(minLeft)}px`);
  }

  function layoutFrames() {
    const els = frameEls();
    if (!els.length || !board) return;
    const boardRect = board.getBoundingClientRect();
    if (!boardRect.width || !boardRect.height) return;
    const portrait = isPortraitMatch();
    const short = isShortLandscape();
    const count = els.length;
    const cols = gridColsFor(count);
    const rows = Math.ceil(count / cols);
    const layout = frameLayoutFor(count);
    const nine = cols === 3;
    // 行距必须放下至少两行框名，避免下一行相框/相片压住上一行标题
    const captionGap = nine ? (short ? 5 : 7) : (short ? 7 : 8);
    const linePx = nine
      ? (short ? 13 : portrait ? 16 : 16)
      : (short ? 15 : portrait ? 19 : 20);
    const caption = captionGap + linePx * 2 + 6;
    const padX = Math.max(nine ? 8 : 10, boardRect.width * (nine ? (portrait ? 0.035 : 0.04) : (portrait ? 0.06 : 0.07)));
    const padY = Math.max(nine ? 8 : 10, boardRect.height * (short ? (nine ? 0.04 : 0.06) : (nine ? 0.05 : 0.08)));
    const gapX = Math.max(nine ? 8 : 10, boardRect.width * (nine ? (portrait ? 0.03 : 0.032) : (portrait ? 0.07 : 0.06)));
    const gapY = Math.max(nine ? 8 : 10, boardRect.height * (short ? (nine ? 0.024 : 0.045) : (nine ? 0.032 : 0.06)));
    const maxW = (boardRect.width - padX * 2 - gapX * (cols - 1)) / cols;
    const rowCaption = caption;
    const maxH = (boardRect.height - padY * 2 - (gapY + rowCaption) * (rows - 1) - caption) / rows;
    let w = maxW;
    let h = w * 1.4;
    if (h > maxH) {
      h = Math.max(54, maxH);
      w = h / 1.4;
    }
    const gridW = w * cols + gapX * (cols - 1);
    const gridH = h * rows + (gapY + rowCaption) * (rows - 1) + caption;
    const startX = Math.max(padX, (boardRect.width - gridW) / 2);
    const minTop = portrait || short ? 8 : 6;
    const startY = Math.max(minTop, (boardRect.height - gridH) / 2);
    els.forEach((el, i) => {
      const slot = layout[i] || { rot: 0 };
      const col = i % cols;
      const row = Math.floor(i / cols);
      const jitterX = (!short && !portrait && !nine && slot.left != null) ? (slot.left - 24) * 0.15 : 0;
      const jitterY = (!short && !portrait && !nine && slot.top != null) ? (slot.top - 30) * 0.12 : 0;
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      el.style.left = `${startX + col * (w + gapX) + jitterX}px`;
      el.style.top = `${startY + row * (h + gapY + rowCaption) + jitterY}px`;
      el.dataset.rot = String(slot.rot);
      el.style.transform = `rotate(${slot.rot}deg)`;
    });
    layoutStoryColumn();
  }

  function computeFramePose(frameEl) {
    const rect = frameEl.getBoundingClientRect();
    const cardEl = cardsRef[0]?.el;
    const baseW = cardEl?.offsetWidth || 160;
    const baseH = cardEl?.offsetHeight || baseW * 1.4;
    // 用未旋转的相框尺寸做 contain，避免 getBoundingClientRect 外接矩形把卡放得过大、伸出盖住框名
    const frameW = frameEl.offsetWidth || rect.width;
    const frameH = frameEl.offsetHeight || rect.height;
    const s = Math.min(frameW / baseW, frameH / baseH);
    const pose = rectCenterPose(rect);
    const rot = Number(frameEl.dataset.rot || 0);
    return { ...pose, s, rz: rot, z: 36 };
  }

  function buildFrames() {
    board.innerHTML = '';
    const names = shuffle(frameSourceCards().map((c) => ({ id: c.id, name: c.name })));
    const layout = frameLayoutFor(names.length);
    names.forEach((item, i) => {
      const slot = layout[i] || { rot: 0, left: 0, top: 0 };
      const el = document.createElement('div');
      el.className = 'photo-frame';
      el.dataset.cardId = item.id;
      el.dataset.rot = String(slot.rot);
      if (slot.left != null) el.style.left = `${slot.left}%`;
      if (slot.top != null) el.style.top = `${slot.top}%`;
      el.style.transform = `rotate(${slot.rot}deg)`;
      el.innerHTML =
        `<div class="photo-frame-mat" aria-hidden="true"></div>` +
        `<p class="photo-frame-caption">${item.name}</p>`;
      board.append(el);
    });
  }

  function frameEls() {
    return [...board.querySelectorAll('.photo-frame')];
  }

  function showNextButton(show) {
    if (!nextBtn) return;
    nextBtn.hidden = !show;
  }

  function syncNextButton(stageState, cards) {
    if (active) {
      showNextButton(false);
      return;
    }
    const ready = stageState === 'spread' && cards.length > 0 && cards.every((c) => c.revealed);
    showNextButton(ready);
  }

  function start(cards, act) {
    cardsRef = cards;
    currentAct = act || currentAct;
    active = true;
    storyAppeared = false;
    storyReady = false;
    drag = null;
    clearTimers();
    document.body.classList.add('act1-match');
    document.body.classList.remove('match-complete');
    layer.hidden = false;
    layer.classList.add('visible');
    storyPanel.hidden = true;
    storyPanel.classList.remove('visible');
    applyStoryCopy(currentAct);
    bingoWord.hidden = true;
    bingoWord.classList.remove('play');
      bingoWord.classList.remove('bingo-art');
    comingSoon.hidden = true;
    showNextButton(false);
    applyMatchShell();
    if (matchHint) {
      matchHint.textContent = '';
      matchHint.hidden = true;
    }
    if (skipBtn) {
      skipBtn.hidden = !reviewMode;
      skipBtn.classList.toggle('visible', reviewMode);
    }
    buildFrames();
    layoutFrames();

    for (const c of cardsRef) {
      c.matchState = 'rail';
      c.placedFrame = null;
      c.shakeUntil = 0;
      c.el.classList.remove('match-placed', 'match-dragging');
      c.el.style.cursor = 'grab';
      const rail = computeRailPose(c);
      c.pose.x.configure(0.55, 0.22);
      c.pose.y.configure(0.55, 0.22);
      c.pose.s.configure(0.5, 0.2);
      c.pose.x.to = rail.x;
      c.pose.y.to = rail.y;
      c.pose.s.to = rail.s;
      c.pose.z.to = rail.z;
      c.pose.rz.to = rail.rz;
      c.pose.rx.to = 0;
      c.pose.ry.to = 0;
    }

    if (liveStatus) liveStatus.textContent = '配对开始。';
  }

  function reset() {
    active = false;
    storyAppeared = false;
    storyReady = false;
    drag = null;
    cardsRef = [];
    clearTimers();
    document.body.classList.remove('act1-match', 'match-portrait', 'match-short', 'match-complete', 'match-grid-9', 'match-grid-6');
    if (layer) {
      layer.hidden = true;
      layer.classList.remove('visible');
    }
    if (storyPanel) {
      storyPanel.hidden = true;
      storyPanel.classList.remove('visible');
    }
    if (bingoWord) {
      bingoWord.hidden = true;
      bingoWord.classList.remove('play');
      bingoWord.classList.remove('bingo-art');
    }
    if (comingSoon) comingSoon.hidden = true;
    if (board) board.innerHTML = '';
    showNextButton(false);
    if (matchHint) matchHint.hidden = true;
    if (skipBtn) {
      skipBtn.hidden = true;
      skipBtn.classList.remove('visible');
    }
  }

  function applyRailOrFrameTargets(card) {
    const p = card.pose;
    if (card.matchState === 'placed' && card.placedFrame) {
      const t = computeFramePose(card.placedFrame);
      p.x.to = t.x;
      p.y.to = t.y;
      p.s.to = t.s;
      p.rz.to = t.rz;
      p.z.to = t.z;
      p.rx.to = 0;
      p.ry.to = 0;
      return;
    }
    if (card.matchState === 'dragging' && drag && drag.card === card) {
      p.x.x = p.x.to = drag.x;
      p.y.x = p.y.to = drag.y;
      p.x.v = p.y.v = 0;
      p.z.to = 220;
      p.s.to = drag.scale;
      p.rz.to = 0;
      p.rx.to = 0;
      p.ry.to = 0;
      return;
    }
    if (card.matchState === 'returning' && card.shakeUntil) {
      const rail = computeRailPose(card);
      const remain = card.shakeUntil;
      // remain is an absolute clock deadline set by the host via setShake
      return { rail, waiting: true };
    }
    const rail = computeRailPose(card);
    p.x.to = rail.x + (card.shakeX || 0);
    p.y.to = rail.y;
    p.s.to = rail.s;
    p.rz.to = rail.rz;
    p.z.to = rail.z;
    p.rx.to = 0;
    p.ry.to = 0;
  }

  function stepPoses(clockSec) {
    if (!active) return;
    for (const c of cardsRef) {
      if (c.matchState === 'returning' && c.shakeUntil) {
        const rail = computeRailPose(c);
        if (clockSec < c.shakeUntil) {
          const progress = 1 - (c.shakeUntil - clockSec) / 0.42;
          // two full shakes
          c.shakeX = Math.sin(progress * Math.PI * 4) * 18;
          c.pose.x.to = (c.dropX ?? rail.x) + c.shakeX;
          c.pose.y.to = c.dropY ?? rail.y;
          c.pose.s.to = rail.s * 1.02;
          c.pose.rz.to = 0;
        } else {
          c.shakeUntil = 0;
          c.shakeX = 0;
          c.matchState = 'rail';
          c.pose.x.configure(0.48, 0.26);
          c.pose.y.configure(0.48, 0.26);
          const back = computeRailPose(c);
          c.pose.x.to = back.x;
          c.pose.y.to = back.y;
          c.pose.s.to = back.s;
          c.pose.rz.to = back.rz;
          c.pose.z.to = back.z;
        }
      } else {
        applyRailOrFrameTargets(c);
      }
    }
  }

  function hitFrame(clientX, clientY) {
    const hits = frameEls()
      .map((el) => {
        const r = el.getBoundingClientRect();
        const pad = 18;
        const inside =
          clientX >= r.left - pad &&
          clientX <= r.right + pad &&
          clientY >= r.top - pad &&
          clientY <= r.bottom + pad;
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const dist = Math.hypot(clientX - cx, clientY - cy);
        return { el, inside, dist, taken: el.classList.contains('filled') };
      })
      .filter((h) => h.inside && !h.taken)
      .sort((a, b) => a.dist - b.dist);
    return hits[0]?.el || null;
  }

  function beginDrag(card, event) {
    if (!active || storyAppeared) return false;
    if (card.matchState === 'placed') return false;
    if (drag) return false;
    zoomOff(card);
    const pose = clientToPose(event.clientX, event.clientY);
    const m = railMetrics();
    drag = {
      card,
      pointerId: event.pointerId,
      offsetX: card.pose.x.x - pose.x,
      offsetY: card.pose.y.x - pose.y,
      x: card.pose.x.x,
      y: card.pose.y.x,
      scale: Math.min(1, m.s * 1.12),
    };
    card.matchState = 'dragging';
    card.el.classList.add('match-dragging');
    card.el.style.cursor = 'grabbing';
    try {
      card.el.setPointerCapture(event.pointerId);
    } catch {}
    if (event.cancelable) event.preventDefault();
    return true;
  }

  function zoomOff() {
    // placeholder; main.js clears zoomedCard itself
  }

  function moveDrag(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const pose = clientToPose(event.clientX, event.clientY);
    drag.x = pose.x + drag.offsetX;
    drag.y = pose.y + drag.offsetY;
    const over = hitFrame(event.clientX, event.clientY);
    for (const el of frameEls()) {
      el.classList.toggle('drop-hover', el === over);
    }
  }

  function endDrag(event, clockSec) {
    if (!drag || (event && event.pointerId !== drag.pointerId)) return;
    const card = drag.card;
    const clientX = event?.clientX ?? window.innerWidth / 2 + card.pose.x.x;
    const clientY = event?.clientY ?? window.innerHeight / 2 + card.pose.y.x;
    const frame = hitFrame(clientX, clientY);
    card.el.classList.remove('match-dragging');
    card.el.style.cursor = 'grab';
    try {
      if (event) card.el.releasePointerCapture(event.pointerId);
    } catch {}
    for (const el of frameEls()) el.classList.remove('drop-hover');

    if (frame && frame.dataset.cardId === card.def.id) {
      card.matchState = 'placed';
      card.placedFrame = frame;
      frame.classList.add('filled');
      card.el.classList.add('match-placed');
      card.el.style.cursor = 'default';
      const t = computeFramePose(frame);
      card.pose.x.configure(0.42, 0.22);
      card.pose.y.configure(0.42, 0.22);
      card.pose.s.configure(0.4, 0.18);
      card.pose.x.to = t.x;
      card.pose.y.to = t.y;
      card.pose.s.to = t.s;
      card.pose.rz.to = t.rz;
      sound.call('cardLand', card.slot);
      sound.call('relief');
      drag = null;
      if (cardsRef.every((c) => c.matchState === 'placed')) {
        onAllMatched();
      }
      return;
    }

    // 放错：原地抖两下，再跑回右边
    sound.call('boing');
    card.matchState = 'returning';
    card.dropX = card.pose.x.x;
    card.dropY = card.pose.y.x;
    card.shakeUntil = clockSec + 0.42;
    drag = null;
    if (liveStatus) liveStatus.textContent = '不是这个相框，卡会回到原来的位置。';
  }

  function onAllMatched() {
    matchHint.hidden = true;
    if (skipBtn) {
      skipBtn.hidden = true;
      skipBtn.classList.remove('visible');
    }
    if (liveStatus) liveStatus.textContent = '相框都对上了。';
    bingoWord.hidden = false;
    bingoWord.classList.remove('play');
      bingoWord.classList.remove('bingo-art');
    bingoWord.classList.remove('bingo-art');
    void bingoWord.offsetWidth;
    bingoWord.classList.add('bingo-art', 'play');
    bingoWord.setAttribute('aria-label', 'Bingo');
    sound.call('burst', false);
    if (typeof onBingoCelebrate === 'function') onBingoCelebrate();
    const bingoMs = prefersReducedMotion ? 220 : 2100;
    clearTimeout(bingoTimer);
    bingoTimer = setTimeout(() => {
      bingoWord.classList.remove('play');
      bingoWord.classList.remove('bingo-art');
      bingoWord.hidden = true;
      fadeInStory();
    }, bingoMs);
  }

  function fadeInStory() {
    storyAppeared = true;
    if (skipBtn) {
      skipBtn.hidden = true;
      skipBtn.classList.remove('visible');
    }
    applyMatchShell();
    storyPanel.hidden = false;
    layoutStoryColumn();
    requestAnimationFrame(() => {
      storyPanel.classList.add('visible');
      layoutStoryColumn();
    });
    const fadeMs = prefersReducedMotion ? 80 : 1000;
    clearTimeout(storyTimer);
    storyTimer = setTimeout(() => {
      storyReady = true;
      const more = typeof hasNextPack === 'function' ? hasNextPack() : true;
      // 不再在画面上显示「双击截图」提示条（会拉成大黑柱），手势逻辑仍可用
      if (matchHint) {
        matchHint.textContent = '';
        matchHint.hidden = true;
      }
      if (liveStatus) {
        liveStatus.textContent = more
          ? '故事区已出现。双击可截图；长按进入下一包。'
          : '故事区已出现。双击可截图；长按进入爱心终章。';
      }
    }, fadeMs);
  }


  function skipMatchReview() {
    if (!reviewMode || !active) return;
    clearTimers();
    if (bingoWord) {
      bingoWord.hidden = true;
      bingoWord.classList.remove('play', 'bingo-art');
    }
    if (skipBtn) {
      skipBtn.hidden = true;
      skipBtn.classList.remove('visible');
    }
    // 跳过拖拽与 Bingo：把卡按 id 放进对应相框并立刻对齐，方便检查框名与故事
    const frames = frameEls();
    for (const c of cardsRef) {
      if (c.matchState === 'placed' && c.placedFrame) continue;
      const frame = frames.find((el) => el.dataset.cardId === c.def.id);
      if (!frame) continue;
      c.matchState = 'placed';
      c.placedFrame = frame;
      frame.classList.add('filled');
      c.el.classList.add('match-placed');
      c.el.style.cursor = 'default';
      const tpose = computeFramePose(frame);
      c.pose.x.configure(0.42, 0.22);
      c.pose.y.configure(0.42, 0.22);
      c.pose.s.configure(0.4, 0.18);
      c.pose.x.x = c.pose.x.to = tpose.x;
      c.pose.y.x = c.pose.y.to = tpose.y;
      c.pose.s.x = c.pose.s.to = tpose.s;
      c.pose.rz.x = c.pose.rz.to = tpose.rz;
      c.pose.z.to = tpose.z;
      if (c.pose.x.v != null) c.pose.x.v = 0;
      if (c.pose.y.v != null) c.pose.y.v = 0;
      if (c.pose.s.v != null) c.pose.s.v = 0;
    }
    for (const el of frames) el.classList.add('filled');
    fadeInStory();
    if (liveStatus) liveStatus.textContent = '已跳过配对（检查模式）。长按进入下一幕。';
  }

  if (skipBtn) {
    skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.call('click');
      skipMatchReview();
    });
  }

  function showComingSoon() {
    comingSoon.hidden = false;
    comingSoon.classList.add('visible');
    clearTimeout(comingSoonTimer);
    comingSoonTimer = setTimeout(() => {
      comingSoon.classList.remove('visible');
      comingSoon.hidden = true;
    }, 2600);
    if (liveStatus) liveStatus.textContent = '下一包还没开放，先在这里等等吧。';
  }

  async function captureScene() {
    if (shutterFlash) {
      shutterFlash.hidden = false;
      shutterFlash.classList.remove('play');
      void shutterFlash.offsetWidth;
      shutterFlash.classList.add('play');
      setTimeout(() => {
        shutterFlash.classList.remove('play');
        shutterFlash.hidden = true;
      }, 380);
    }
    sound.call('click');

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scale = Math.min(2, (window.devicePixelRatio || 1) * 1.25);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vw * scale);
    canvas.height = Math.round(vh * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    ctx.fillStyle = '#1a1410';
    ctx.fillRect(0, 0, vw, vh);

    const bg = bgImg;
    if (bg && bg.naturalWidth) {
      const leftW = vw * 0.75;
      const iw = bg.naturalWidth;
      const ih = bg.naturalHeight;
      const s = Math.max(leftW / iw, vh / ih);
      const dw = iw * s;
      const dh = ih * s;
      const dx = (leftW - dw) / 2;
      const dy = (vh - dh) / 2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, leftW, vh);
      ctx.clip();
      ctx.filter = 'blur(7px)';
      ctx.drawImage(bg, dx, dy, dw, dh);
      ctx.filter = 'none';
      ctx.fillStyle = 'rgba(20, 12, 10, 0.18)';
      ctx.fillRect(0, 0, leftW, vh);
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(8, 10, 12, 0.72)';
    ctx.fillRect(vw * 0.75, 0, vw * 0.25, vh);

    for (const frame of frameEls()) {
      const r = frame.getBoundingClientRect();
      const card = cardsRef.find((c) => c.placedFrame === frame);
      const rot = (Number(frame.dataset.rot) || 0) * Math.PI / 180;
      ctx.save();
      ctx.translate(r.left + r.width / 2, r.top + r.height / 2);
      ctx.rotate(rot);
      const fw = r.width;
      const fh = r.height;
      ctx.fillStyle = '#f4efe6';
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
      ctx.shadowColor = 'transparent';
      const inset = Math.max(7, fw * 0.07);
      if (card) {
        const img = card.el.querySelector('.card-full-art');
        if (img && img.naturalWidth) {
          const cw = fw - inset * 2;
          const ch = fh - inset * 2;
          const is = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
          const sw = cw / is;
          const sh = ch / is;
          const sx = (img.naturalWidth - sw) / 2;
          const sy = (img.naturalHeight - sh) / 2;
          ctx.drawImage(img, sx, sy, sw, sh, -cw / 2, -ch / 2, cw, ch);
        } else {
          ctx.fillStyle = '#2a221c';
          ctx.fillRect(-fw / 2 + inset, -fh / 2 + inset, fw - inset * 2, fh - inset * 2);
        }
      }
      ctx.restore();

      const caption = frame.querySelector('.photo-frame-caption');
      if (caption) {
        const cr = caption.getBoundingClientRect();
        ctx.save();
        ctx.font = `600 ${Math.max(12, cr.height * 0.42)}px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif`;
        ctx.fillStyle = 'rgba(255, 246, 236, 0.94)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,0.55)';
        ctx.shadowBlur = 6;
        const lines = (caption.textContent || '').split('\n');
        // wrap long names
        const text = caption.textContent || '';
        const maxW = Math.max(r.width, cr.width);
        const words = text;
        const drawLines = [];
        if (ctx.measureText(words).width <= maxW) {
          drawLines.push(words);
        } else {
          let buf = '';
          for (const ch of words) {
            const trial = buf + ch;
            if (ctx.measureText(trial).width > maxW && buf) {
              drawLines.push(buf);
              buf = ch;
            } else buf = trial;
          }
          if (buf) drawLines.push(buf);
        }
        drawLines.forEach((line, i) => {
          ctx.fillText(line, cr.left + cr.width / 2, cr.top + cr.height / 2 + (i - (drawLines.length - 1) / 2) * 18);
        });
        ctx.restore();
      }
    }

    if (storyAppeared) {
      const panel = storyPanel.getBoundingClientRect();
      if (panel.width && panel.height) {
        ctx.save();
        const x = panel.left;
        const y = panel.top;
        const w = panel.width;
        const h = panel.height;
        // 只画实字 + 极淡光晕，不再画奶油色圆角底
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.shadowColor = 'rgba(255, 248, 240, 0.92)';
        ctx.shadowBlur = 12;
        ctx.fillStyle = '#4a3526';
        ctx.font = '600 15.6px "PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillText((currentAct?.storyKicker || currentAct?.title || ''), x + 10, y + 28);
        ctx.fillStyle = '#2a1e16';
        ctx.font = '400 19.5px "PingFang SC","Microsoft YaHei",sans-serif';
        const maxW = w - 20;
        const lineH = 34;
        const bodyTop = y + 56;
        const lines = wrapStoryLines(ctx, currentAct?.story || '', maxW);
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
        for (let i = 0; i < lines.length; i += 1) {
          const yy = bodyTop + i * lineH;
          if (yy > y + h - 8) break;
          ctx.fillText(lines[i], x + 10, yy);
        }
        ctx.restore();
        ctx.restore();
      }
    }

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${currentAct?.title || '这一幕'}-场景.jpg`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    if (liveStatus) liveStatus.textContent = '已保存这一幕的截图。';
  }

  function onScenePointerDown(event) {
    if (!storyReady || drag) return;
    if (event.target.closest('button, a, .console-dock, .utility-cluster, .story-panel, #matchSkipBtn')) return;
    clearTimeout(longPressTimer);
    const startX = event.clientX;
    const startY = event.clientY;
    longPressTimer = setTimeout(() => {
      longPressTimer = 0;
      suppressClickUntil = performance.now() + 800;
      lastTapAt = 0;
      const moved = typeof onRequestNextPack === 'function' ? onRequestNextPack() : false;
      if (!moved) showComingSoon();
    }, 650);

    const move = (ev) => {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 12) {
        clearTimeout(longPressTimer);
        longPressTimer = 0;
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = 0;
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  function onSceneClick(event) {
    if (!storyReady || drag) return;
    if (event.target.closest('button, a, .console-dock, .utility-cluster, .story-panel, #matchSkipBtn')) return;
    if (performance.now() < suppressClickUntil) return;
    const now = performance.now();
    if (now - lastTapAt < 420) {
      lastTapAt = 0;
      event.preventDefault();
      captureScene();
    } else {
      lastTapAt = now;
    }
  }

  const stageEl = document.getElementById('stage') || document;
  stageEl.addEventListener('pointerdown', onScenePointerDown);
  stageEl.addEventListener('click', onSceneClick);
  stageEl.addEventListener('dblclick', (event) => {
    if (!storyReady || drag) return;
    if (event.target.closest('button, a, .console-dock, .utility-cluster, .story-panel, #matchSkipBtn')) return;
    event.preventDefault();
    lastTapAt = 0;
    captureScene();
  });

  function relayoutMatch() {
    if (!active) return;
    applyMatchShell();
    layoutFrames();
    for (const c of cardsRef) applyRailOrFrameTargets(c);
    layoutStoryColumn();
  }

  window.addEventListener('resize', relayoutMatch);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', relayoutMatch);
  }

  return {
    isActive,
    isBusyDrag,
    syncNextButton,
    start,
    reset,
    skipReview: skipMatchReview,
    stepPoses,
    beginDrag,
    moveDrag,
    endDrag,
    get draggingCard() {
      return drag?.card || null;
    },
  };
}


