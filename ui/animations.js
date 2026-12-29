(() => {
  "use strict";

  const KH = (window.KnightHunt = window.KnightHunt || {});

  const BADGE_SYMBOLS = {
    good: "👍",
    great: "!",
    brilliant: "!!",
    blunder: "??",
    checkmate: "#"
  };

  let introTimers = [];
  let fxTimers = [];
  const spawnMarks = new Map();
  const slideMarks = new Map();
  let fxLayerEl = null;

  function init(fxEl) {
    fxLayerEl = fxEl;
  }

  function cancelAll() {
    introTimers.forEach(id => clearTimeout(id));
    introTimers = [];
    fxTimers.forEach(id => clearTimeout(id));
    fxTimers = [];
    spawnMarks.clear();
    slideMarks.clear();
    if (fxLayerEl) fxLayerEl.innerHTML = "";
  }

  function scheduleLaunch({
    isInitialLaunch,
    onEmpty,
    onKnightSpawn,
    onEnemiesSpawn,
    onComplete
  }) {
    cancelAll();

    onEmpty();
    KH.audio.play("gameStart");

    const knightDelay = isInitialLaunch ? 500 : 440;
    const enemiesDelay = isInitialLaunch ? 820 : 740;

    const t1 = window.setTimeout(() => {
      onKnightSpawn({ animate: true });
    }, knightDelay);

    const t2 = window.setTimeout(() => {
      onEnemiesSpawn({ animate: true });
      onComplete();
    }, enemiesDelay);

    introTimers.push(t1, t2);
  }

  function markSpawned(items, { baseDelayMs = 0, staggerMs = 0, skipAudio = false } = {}) {
    items.forEach((item, idx) => {
      const pieceId = typeof item === "object" ? item.id : item;
      const soundType = typeof item === "object" ? item.soundType : null;
      const col = typeof item === "object" ? item.col : undefined;
      const visualDelay = baseDelayMs + idx * staggerMs;

      spawnMarks.set(pieceId, { delayMs: visualDelay });

      if (!skipAudio && soundType) {
        if (visualDelay <= 0) {
          KH.audio.play(soundType, { col });
        } else {
          const tid = window.setTimeout(() => {
            KH.audio.play(soundType, { col });
          }, visualDelay);
          fxTimers.push(tid);
        }
      }
    });
  }

  function markSlide(pieceId, toRow, toCol, fromRow, fromCol, delayMs = 0) {
    slideMarks.set(pieceId, {
      row: toRow,
      col: toCol,
      rowDiff: fromRow - toRow,
      colDiff: fromCol - toCol,
      delayMs
    });
  }

  function consumePieceAnim(pieceId, row, col) {
    const spawn = spawnMarks.get(pieceId) || null;
    const s = slideMarks.get(pieceId);
    const lunge = s && s.row === row && s.col === col ? s : null;
    return { spawn, lunge };
  }

  function flushPieceAnims() {
    spawnMarks.clear();
    slideMarks.clear();
  }

  function appendTransientFx(node, lifetimeMs) {
    if (!fxLayerEl) return;
    fxLayerEl.appendChild(node);
    const tid = window.setTimeout(() => {
      node.remove();
    }, lifetimeMs);
    fxTimers.push(tid);
  }

  function spawnCaptureFx({ row, col, capturedKey, pieceStyle, scoreText, isFriendlyLoss, isCascade = false, delayMs = 0 }) {
    if (!fxLayerEl) return;

    if (delayMs > 0 && capturedKey) {
      const holdCell = document.createElement("div");
      holdCell.className = "fx-cell";
      holdCell.style.left = `${col * 12.5}%`;
      holdCell.style.top = `${row * 12.5}%`;

      const pending = document.createElement("div");
      pending.className = "fx-pending-piece";
      pending.innerHTML = KH.graphics.getPieceSvg(capturedKey, pieceStyle);
      holdCell.appendChild(pending);
      appendTransientFx(holdCell, delayMs);
    }

    const trigger = () => {
      const cell = document.createElement("div");
      cell.className = "fx-cell";
      cell.style.left = `${col * 12.5}%`;
      cell.style.top = `${row * 12.5}%`;

      const ring = document.createElement("div");
      ring.className = `fx-ring ${isFriendlyLoss ? "loss" : isCascade ? "cascade" : ""}`.trim();
      cell.appendChild(ring);

      if (capturedKey) {
        const ghost = document.createElement("div");
        ghost.className = `fx-ghost ${isFriendlyLoss ? "loss" : ""}`.trim();
        ghost.innerHTML = KH.graphics.getPieceSvg(capturedKey, pieceStyle);
        cell.appendChild(ghost);
      }

      if (scoreText) {
        const label = document.createElement("div");
        label.className = `fx-float-score ${scoreText === "WIN!" ? "king" : isCascade ? "cascade" : ""}`.trim();
        label.textContent = scoreText;
        cell.appendChild(label);
      }

      appendTransientFx(cell, 700);
    };

    if (delayMs > 0) {
      const tid = window.setTimeout(trigger, delayMs);
      fxTimers.push(tid);
    } else {
      trigger();
    }
  }

  // Unified "Badge" Animation:
  // Placed dead center in the EventSquare behind pieces (z-index: 2).
  // Instant appear at 100% scale and opacity, then expands to 400% scale while fading to 0 over 1200ms.
  function spawnBadgeFx({ row, col, badgeKey, delayMs = 0 }) {
    if (!fxLayerEl || !badgeKey || !BADGE_SYMBOLS[badgeKey]) return;

    const trigger = () => {
      const cell = document.createElement("div");
      cell.className = "fx-cell fx-badge-cell";
      cell.style.left = `${col * 12.5}%`;
      cell.style.top = `${row * 12.5}%`;

      const badge = document.createElement("div");
      badge.className = `badge-sticker ${badgeKey}`;
      badge.innerHTML = `<span>${BADGE_SYMBOLS[badgeKey]}</span>`;
      cell.appendChild(badge);

      appendTransientFx(cell, 1260);
    };

    if (delayMs > 0) {
      const tid = window.setTimeout(trigger, delayMs);
      fxTimers.push(tid);
    } else {
      trigger();
    }
  }

  function emitCascadeDots(squares, origin, excludeKeys = new Set(), baseDelayMs = 0) {
    if (!fxLayerEl || !squares || squares.length === 0) return baseDelayMs;

    const stepMs = 55;
    const seen = new Set();
    let maxDist = 0;

    for (const sq of squares) {
      const key = `${sq.row},${sq.col}`;
      if (seen.has(key) || excludeKeys.has(key)) continue;
      seen.add(key);

      const dist = Math.max(Math.abs(sq.row - origin.row), Math.abs(sq.col - origin.col));
      if (dist < 1) continue;
      if (dist > maxDist) maxDist = dist;

      const delay = baseDelayMs + dist * stepMs;
      const cell = document.createElement("div");
      cell.className = "fx-dot-cell";
      cell.style.left = `${sq.col * 12.5}%`;
      cell.style.top = `${sq.row * 12.5}%`;

      const dot = document.createElement("div");
      dot.className = "fx-blast-dot";
      dot.style.animationDelay = `${delay}ms`;
      cell.appendChild(dot);

      appendTransientFx(cell, delay + 260);
    }

    return baseDelayMs + maxDist * stepMs;
  }

  function spawnKnightBlastRing({ origin, excludeKeys = new Set(), baseDelayMs = 0 }) {
    if (!fxLayerEl) return 0;

    const allSquares = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        allSquares.push({ row: r, col: c });
      }
    }
    return emitCascadeDots(allSquares, origin, excludeKeys, baseDelayMs);
  }

  function spawnControlledWave({ origin, controlledSquares, excludeKeys = new Set(), baseDelayMs = 0 }) {
    if (!fxLayerEl || !controlledSquares || controlledSquares.length === 0) return 0;
    return emitCascadeDots(controlledSquares, origin, excludeKeys, baseDelayMs);
  }

  function playCascadeWaves({ waves }) {
    if (!fxLayerEl || !waves || waves.length === 0) return 0;

    let maxEnd = 0;
    for (const wave of waves) {
      let end = wave.baseDelayMs || 0;
      if (wave.isKnightBlast) {
        end = spawnKnightBlastRing({
          origin: wave.origin,
          excludeKeys: wave.excludeKeys,
          baseDelayMs: wave.baseDelayMs || 0
        });
      } else if (wave.controlledSquares && wave.controlledSquares.length > 0) {
        end = spawnControlledWave({
          origin: wave.origin,
          controlledSquares: wave.controlledSquares,
          excludeKeys: wave.excludeKeys,
          baseDelayMs: wave.baseDelayMs || 0
        });
      }
      if (end > maxEnd) maxEnd = end;
    }
    return maxEnd;
  }

  function spawnCascadeCaptures({ items, pieceStyle }) {
    if (!items || items.length === 0) return 0;

    let maxDelay = 0;
    items.forEach((item, idx) => {
      const delay = item.delayMs !== undefined
        ? item.delayMs
        : (Math.max(75, item.dist * 60) + idx * 55);
      if (delay > maxDelay) maxDelay = delay;

      if (fxLayerEl) {
        const holdCell = document.createElement("div");
        holdCell.className = "fx-cell";
        holdCell.style.left = `${item.col * 12.5}%`;
        holdCell.style.top = `${item.row * 12.5}%`;

        const pending = document.createElement("div");
        pending.className = "fx-pending-piece";
        pending.innerHTML = KH.graphics.getPieceSvg(item.capturedKey, pieceStyle);
        holdCell.appendChild(pending);
        appendTransientFx(holdCell, delay);
      }

      const tid = window.setTimeout(() => {
        if (item.soundType) KH.audio.play(item.soundType, { col: item.col });
        spawnCaptureFx({
          row: item.row,
          col: item.col,
          capturedKey: item.capturedKey,
          pieceStyle,
          scoreText: item.scoreText,
          isFriendlyLoss: false,
          isCascade: true
        });
      }, delay);

      fxTimers.push(tid);
    });

    return maxDelay;
  }

  function spawnPromoteFx({ row, col }) {
    if (!fxLayerEl) return;

    const cell = document.createElement("div");
    cell.className = "fx-cell";
    cell.style.left = `${col * 12.5}%`;
    cell.style.top = `${row * 12.5}%`;

    const ring = document.createElement("div");
    ring.className = "fx-ring promote";
    cell.appendChild(ring);

    const label = document.createElement("div");
    label.className = "fx-float-score king";
    label.textContent = "KNIGHT!";
    cell.appendChild(label);

    appendTransientFx(cell, 700);
  }

  KH.animations = {
    init,
    cancelAll,
    scheduleLaunch,
    markSpawned,
    markSlide,
    consumePieceAnim,
    flushPieceAnims,
    spawnCaptureFx,
    spawnBadgeFx,
    spawnKnightBlastRing,
    spawnControlledWave,
    playCascadeWaves,
    spawnCascadeCaptures,
    spawnPromoteFx
  };
})();