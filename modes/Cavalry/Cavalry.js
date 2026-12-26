(() => {
  "use strict";

  const KH = window.KnightHunt;
  const { utils, modes, coreMechanics } = KH;
  const {
    PIECE_NAMES,
    KNIGHT_OFFSETS,
    inBounds,
    formatTime,
    shuffle,
    doesPieceAttackSquare,
    getDangerSet
  } = utils;

  const STORAGE_KEY = "knight_cavalry_save_v1";
  const PIECE_VALUES = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
  const RECAPTURE_ORDER = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 100 };
  const TARGET_QUEENS = 3;
  const WIN_KNIGHTS = 5;

  const saved = (() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); }
    catch { return {}; }
  })();

  function getCaptureSoundForType(type) {
    if (type === "B" || type === "R") return "captureBR";
    if (type === "Q" || type === "N") return "captureQN";
    return "capture";
  }

  function createInitialState() {
    return {
      friendly: [],
      enemies: [],
      score: 0,
      bestScore: saved.bestScore || 0,
      captures: 0,
      moves: 0,
      wins: saved.wins || 0,
      capturedTypes: { P: 0, N: 0, B: 0, R: 0, Q: 0, K: 0 },
      gameOver: false,
      won: false,
      endReason: "",
      usedDanger: false,
      hasMovedInRun: false,
      nextId: 1
    };
  }

  function saveProgress(st) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        bestScore: st.bestScore,
        wins: st.wins
      }));
    } catch {
      // Ignore storage errors
    }
  }

  function getActiveDangerPenalty(st, showDanger) {
    return st.hasMovedInRun ? st.usedDanger : showDanger;
  }

  function getScoreDivisor(st, showDanger) {
    return getActiveDangerPenalty(st, showDanger) ? 2 : 1;
  }

  function getFinalScore(st, showDanger) {
    return Math.round((st.score / getScoreDivisor(st, showDanger)) * 100) / 100;
  }

  function isOccupied(st, row, col) {
    if (st.friendly.some(f => f && f.row === row && f.col === col)) return true;
    return st.enemies.some(e => e && e.row === row && e.col === col);
  }

  function getFriendlyAt(st, row, col) {
    return st.friendly.find(f => f.row === row && f.col === col) || null;
  }

  function getEnemyAt(st, row, col) {
    return st.enemies.find(e => e.row === row && e.col === col) || null;
  }

  function createsMutualProtection(type, r, c, enemies, friendly = []) {
    for (const other of enemies) {
      const otherProtects = doesPieceAttackSquare(other.type, other.row, other.col, r, c, enemies, friendly);
      const candidateProtects = doesPieceAttackSquare(type, r, c, other.row, other.col, enemies, friendly);
      if (otherProtects && candidateProtects) return true;
    }
    return false;
  }

  function hasTwoSafeMovesForKnight(knight, enemiesList, friendlyList) {
    const danger0 = getDangerSet(enemiesList, friendlyList);
    const s0Key = `${knight.row},${knight.col}`;

    for (const [dr1, dc1] of KNIGHT_OFFSETS) {
      const r1 = knight.row + dr1;
      const c1 = knight.col + dc1;
      if (!inBounds(r1, c1)) continue;
      if (friendlyList.some(f => f.id !== knight.id && f.row === r1 && f.col === c1)) continue;

      const s1Key = `${r1},${c1}`;
      if (s1Key === s0Key) continue;
      if (danger0.has(s1Key)) continue;

      const capturedOn1 = enemiesList.find(e => e.row === r1 && e.col === c1);
      const enemiesAfter1 = capturedOn1
        ? enemiesList.filter(e => e.id !== capturedOn1.id)
        : enemiesList;
      const friendlyAfter1 = friendlyList.map(f =>
        f.id === knight.id ? { ...f, row: r1, col: c1 } : f
      );
      const danger1 = getDangerSet(enemiesAfter1, friendlyAfter1);

      for (const [dr2, dc2] of KNIGHT_OFFSETS) {
        const r2 = r1 + dr2;
        const c2 = c1 + dc2;
        if (!inBounds(r2, c2)) continue;
        if (friendlyList.some(f => f.id !== knight.id && f.row === r2 && f.col === c2)) continue;

        const s2Key = `${r2},${c2}`;
        if (s2Key === s0Key || s2Key === s1Key) continue;
        if (danger1.has(s2Key)) continue;

        return true;
      }
    }
    return false;
  }

  function knightsHaveTwoSafeMoves(enemiesList, friendlyList) {
    const knights = friendlyList.filter(f => f.type === "N");
    if (knights.length === 0) return true;
    return knights.some(k => hasTwoSafeMovesForKnight(k, enemiesList, friendlyList));
  }

  function spawnCavalryQueen(st, { strictOnly = false } = {}) {
    const candidates = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (!isOccupied(st, r, c)) candidates.push({ row: r, col: c });
      }
    }
    if (candidates.length === 0) return null;

    const danger = getDangerSet(st.enemies, st.friendly);
    const shuffledSquares = shuffle(candidates);

    for (const sq of shuffledSquares) {
      if (createsMutualProtection("Q", sq.row, sq.col, st.enemies, st.friendly)) continue;
      if (!coreMechanics.canSpawnQueenAt({
        row: sq.row,
        col: sq.col,
        enemies: st.enemies,
        friendly: st.friendly,
        danger,
        requireUnderHalfControl: false
      })) {
        continue;
      }
      const candidate = { id: st.nextId, type: "Q", row: sq.row, col: sq.col };
      if (!knightsHaveTwoSafeMoves([...st.enemies, candidate], st.friendly)) continue;

      st.nextId += 1;
      st.enemies.push(candidate);
      return candidate;
    }

    if (strictOnly) return null;

    for (const sq of shuffledSquares) {
      if (!coreMechanics.canSpawnQueenAt({
        row: sq.row,
        col: sq.col,
        enemies: st.enemies,
        friendly: st.friendly,
        danger,
        requireUnderHalfControl: false
      })) {
        continue;
      }
      const candidate = { id: st.nextId, type: "Q", row: sq.row, col: sq.col };
      if (!knightsHaveTwoSafeMoves([...st.enemies, candidate], st.friendly)) continue;

      st.nextId += 1;
      st.enemies.push(candidate);
      return candidate;
    }

    for (const sq of shuffledSquares) {
      if (danger.has(`${sq.row},${sq.col}`)) continue;
      const candidate = { id: st.nextId, type: "Q", row: sq.row, col: sq.col };
      if (!knightsHaveTwoSafeMoves([...st.enemies, candidate], st.friendly)) continue;

      st.nextId += 1;
      st.enemies.push(candidate);
      return candidate;
    }

    for (const sq of shuffledSquares) {
      const candidate = { id: st.nextId, type: "Q", row: sq.row, col: sq.col };
      if (!knightsHaveTwoSafeMoves([...st.enemies, candidate], st.friendly)) continue;
      st.nextId += 1;
      st.enemies.push(candidate);
      return candidate;
    }

    const sq = shuffledSquares[0];
    const fallbackQueen = { id: st.nextId++, type: "Q", row: sq.row, col: sq.col };
    st.enemies.push(fallbackQueen);
    return fallbackQueen;
  }

  function spawnWhitePawnForQueen(st) {
    const danger = getDangerSet(st.enemies, st.friendly);
    const candidates = [];
    for (let r = 6; r >= 2; r--) {
      for (let c = 0; c < 8; c++) {
        if (!isOccupied(st, r, c)) candidates.push({ row: r, col: c });
      }
    }
    const safeCandidates = candidates.filter(sq => !danger.has(`${sq.row},${sq.col}`));
    const pool = safeCandidates.length > 0 ? safeCandidates : candidates;
    if (pool.length === 0) return null;

    const validPool = pool.filter(sq => {
      const testFriendly = [...st.friendly, { id: -1, type: "P", row: sq.row, col: sq.col }];
      return knightsHaveTwoSafeMoves(st.enemies, testFriendly);
    });
    const finalPool = validPool.length > 0 ? validPool : pool;
    const chosen = finalPool[Math.floor(Math.random() * finalPool.length)];
    const pawn = { id: st.nextId++, type: "P", row: chosen.row, col: chosen.col };
    st.friendly.push(pawn);
    return pawn;
  }

  function prepareLaunch(st) {
    return {
      immediate: false,
      readyStatus: `Capture Queens for Pawns & promote to ${WIN_KNIGHTS} Knights to win!`,
      spawnKnight() {
        const knight = { id: st.nextId++, type: "N", row: 4, col: 4 };
        st.friendly = [knight];
        return [{ id: knight.id, soundType: "spawn" }];
      },
      spawnInitialEnemies() {
        const savedNextId = st.nextId;
        for (let attempt = 0; attempt < 25; attempt++) {
          st.enemies = [];
          st.nextId = savedNextId;
          let ok = true;
          for (let i = 0; i < TARGET_QUEENS; i++) {
            if (!spawnCavalryQueen(st, { strictOnly: true })) {
              ok = false;
              break;
            }
          }
          if (ok) {
            return st.enemies.map(e => ({ id: e.id, soundType: "spawnQ" }));
          }
        }

        st.enemies = [];
        st.nextId = savedNextId;
        for (let i = 0; i < TARGET_QUEENS; i++) {
          spawnCavalryQueen(st, { strictOnly: false });
        }
        return st.enemies.map(e => ({ id: e.id, soundType: "spawnQ" }));
      }
    };
  }

  function getLegalMoves(st, piece) {
    if (!piece) return [];
    const moves = [];
    if (piece.type === "N") {
      for (const [dr, dc] of KNIGHT_OFFSETS) {
        const r = piece.row + dr;
        const c = piece.col + dc;
        if (!inBounds(r, c)) continue;
        if (!getFriendlyAt(st, r, c)) moves.push({ row: r, col: c });
      }
      return moves;
    }

    const fwdR = piece.row - 1;
    if (inBounds(fwdR, piece.col) && !isOccupied(st, fwdR, piece.col)) {
      moves.push({ row: fwdR, col: piece.col });
    }
    for (const dc of [-1, 1]) {
      const c = piece.col + dc;
      if (inBounds(fwdR, c) && getEnemyAt(st, fwdR, c)) {
        moves.push({ row: fwdR, col: c });
      }
    }
    return moves;
  }

  function selectThreatenedWhitePiece(st, danger, movedPieceId) {
    const candidates = st.friendly.length > 1
      ? st.friendly.filter(f => danger.has(`${f.row},${f.col}`))
      : st.friendly.filter(f => f.id === movedPieceId && danger.has(`${f.row},${f.col}`));

    if (candidates.length === 0) return null;

    candidates.sort((a, b) => {
      const prioA = a.type === "N" ? 0 : 1;
      const prioB = b.type === "N" ? 0 : 1;
      if (prioA !== prioB) return prioA - prioB;
      if (a.id === movedPieceId && b.id !== movedPieceId) return -1;
      if (b.id === movedPieceId && a.id !== movedPieceId) return 1;
      return 0;
    });

    return candidates[0];
  }

  function applyPawnMoveEnemyResponse(st, movedPiece, movedType, excludeEnemyIds, ctx) {
    if (movedType !== "P" || st.gameOver) return null;
    const pawnStillAlive = st.friendly.find(f => f.id === movedPiece.id && f.type === "P") || null;
    const moveRes = coreMechanics.moveEnemyToThreatenAfterPawnMove({
      enemies: st.enemies,
      friendly: st.friendly,
      pawn: pawnStillAlive,
      excludeEnemyIds
    });
    if (moveRes) {
      ctx.onEnemyMoveSlide({
        pieceId: moveRes.enemy.id,
        fromRow: moveRes.fromRow,
        fromCol: moveRes.fromCol,
        toRow: moveRes.toRow,
        toCol: moveRes.toCol
      });
    }
    return moveRes;
  }

  function executeMove(st, pieceId, targetRow, targetCol, ctx) {
    if (st.gameOver) return;
    const piece = st.friendly.find(f => f.id === pieceId);
    if (!piece) return;

    const legal = getLegalMoves(st, piece).some(m => m.row === targetRow && m.col === targetCol);
    if (!legal) return;

    st.moves = (st.moves || 0) + 1;
    if (!ctx.practiceMode) {
      st.hasMovedInRun = true;
      if (ctx.showDanger) st.usedDanger = true;
      ctx.startTimer();
    }

    const enemiesBeforeCapture = st.enemies.map(e => ({ ...e }));
    const capturedEnemy = getEnemyAt(st, targetRow, targetCol);
    const movedType = piece.type;
    let capturedPts = 0;

    piece.row = targetRow;
    piece.col = targetCol;

    if (capturedEnemy) {
      st.enemies = st.enemies.filter(e => e.id !== capturedEnemy.id);
      st.captures += 1;
      if (capturedEnemy.type in st.capturedTypes) {
        st.capturedTypes[capturedEnemy.type] += 1;
      }
      capturedPts = PIECE_VALUES[capturedEnemy.type] ?? 0;
      st.score += capturedPts;

      ctx.onCaptureFx({
        row: targetRow,
        col: targetCol,
        capturedKey: `B${capturedEnemy.type}`,
        scoreText: `+${capturedPts}`,
        isFriendlyLoss: false
      });
    }

    const dangerAfterMove = getDangerSet(st.enemies, st.friendly);

    let promoted = false;
    if (movedType === "P" && targetRow === 0 && !dangerAfterMove.has(`${targetRow},${targetCol}`)) {
      piece.type = "N";
      promoted = true;
      ctx.onPromoteFx({ row: targetRow, col: targetCol });
    }

    const victim = selectThreatenedWhitePiece(st, dangerAfterMove, piece.id);
    let capturer = null;
    let capturerName = null;

    if (victim) {
      const attackers = st.enemies
        .filter(e => doesPieceAttackSquare(e.type, e.row, e.col, victim.row, victim.col, st.enemies, st.friendly))
        .sort((a, b) => (RECAPTURE_ORDER[a.type] || 50) - (RECAPTURE_ORDER[b.type] || 50));
      capturer = attackers[0] || null;
      const lungeFrom = capturer ? { row: capturer.row, col: capturer.col } : null;

      if (capturer) {
        capturer.row = victim.row;
        capturer.col = victim.col;
        capturerName = PIECE_NAMES[capturer.type];
      } else {
        capturerName = "enemy fire";
      }

      st.friendly = st.friendly.filter(f => f.id !== victim.id);
      ctx.onCaptureFx({
        row: victim.row,
        col: victim.col,
        capturedKey: `W${victim.type}`,
        scoreText: null,
        isFriendlyLoss: true,
        lungeFrom,
        lungePieceId: capturer?.id
      });
    }

    if (!promoted && movedType === "P" && targetRow === 0 && st.friendly.some(f => f.id === piece.id)) {
      piece.type = "N";
      promoted = true;
      ctx.onPromoteFx({ row: targetRow, col: targetCol });
    }

    const remainingKnights = st.friendly.filter(f => f.type === "N").length;
    const divisor = getScoreDivisor(st, ctx.showDanger);
    const finalScore = getFinalScore(st, ctx.showDanger);

    if (remainingKnights === 0) {
      st.gameOver = true;
      st.won = false;
      st.endReason = `Your last Knight was captured by ${capturerName}.`;
      ctx.stopTimer();
      if (!ctx.practiceMode && finalScore > st.bestScore) {
        st.bestScore = finalScore;
        saveProgress(st);
      }
      ctx.playSound("gameover");
      const scoreStr = divisor > 1 ? `${finalScore} (${st.score}÷${divisor})` : `${st.score}`;
      const endExtra = ctx.practiceMode
        ? `Practice · Score: ${scoreStr}`
        : `Final: ${scoreStr} · Eff: ${getStatsDisplay(st, ctx.elapsedSeconds, false, ctx).effText}`;
      ctx.setStatus(`Captured by ${capturerName}! ${endExtra} · Press R.`, "gameover");
      return;
    }

    if (remainingKnights >= WIN_KNIGHTS) {
      st.gameOver = true;
      st.won = true;
      st.endReason = `Assembled ${remainingKnights} Knights on the board!`;
      ctx.stopTimer();
      if (!ctx.practiceMode) {
        st.wins += 1;
        if (finalScore > st.bestScore) st.bestScore = finalScore;
        saveProgress(st);
      }
      ctx.playSound("win");
      const scoreStr = divisor > 1 ? `${finalScore} (${st.score}÷${divisor})` : `${st.score}`;
      if (ctx.practiceMode) {
        ctx.setStatus(`Victory (Practice)! ${remainingKnights} Knights · Score: ${scoreStr} · Press R.`, "win");
      } else {
        const eff = getStatsDisplay(st, ctx.elapsedSeconds, false, ctx).effText;
        ctx.setStatus(`Victory in ${formatTime(ctx.elapsedSeconds)}! ${remainingKnights} Knights · Score: ${scoreStr} · Eff: ${eff}`, "win");
      }
      return;
    }

    if (capturedEnemy) {
      const cascade = coreMechanics.collectPostCaptureCascade({
        capturedEnemy,
        enemiesBeforeCapture,
        currentEnemies: st.enemies,
        friendly: st.friendly,
        excludeEnemyId: capturer?.id || null
      });

      const cascadeIds = new Set(cascade.cascadeCaptured.map(c => c.enemy.id));
      let cascadePts = 0;
      const cascadeFxItems = [];

      if (cascade.cascadeCaptured.length > 0) {
        st.enemies = st.enemies.filter(e => !cascadeIds.has(e.id));
        for (const item of cascade.cascadeCaptured) {
          const e = item.enemy;
          const pts = Math.abs(PIECE_VALUES[e.type] ?? 0);
          cascadePts += pts;
          st.score += pts;
          st.captures += 1;
          if (e.type in st.capturedTypes) {
            st.capturedTypes[e.type] += 1;
          }
          cascadeFxItems.push({
            row: e.row,
            col: e.col,
            dist: item.dist,
            delayMs: item.delayMs,
            capturedKey: `B${e.type}`,
            scoreText: `+${pts}`,
            soundType: getCaptureSoundForType(e.type)
          });
        }
      }

      const maxCascadeDelay = ctx.onCascadeFx({
        isKnightBlast: cascade.isKnightBlast,
        origin: cascade.origin,
        controlledSquares: cascade.controlledSquares,
        waves: cascade.waves,
        items: cascadeFxItems
      });
      
      const updatedFinalScore = getFinalScore(st, ctx.showDanger);
      if (!ctx.practiceMode && updatedFinalScore > st.bestScore) {
        st.bestScore = updatedFinalScore;
        saveProgress(st);
      }

      let extraMsg = "";
      const spawnedItems = [];

      const totalQueensCaptured =
        (capturedEnemy.type === "Q" ? 1 : 0) +
        cascade.cascadeCaptured.filter(c => c.enemy.type === "Q").length;
      let pawnsSpawned = 0;
      for (let i = 0; i < totalQueensCaptured; i++) {
        const pawn = spawnWhitePawnForQueen(st);
        if (pawn) {
          spawnedItems.push({ id: pawn.id, soundType: "spawnP" });
          pawnsSpawned += 1;
        }
      }
      if (pawnsSpawned > 0) {
        extraMsg += pawnsSpawned > 1 ? ` · ${pawnsSpawned} White Pawns spawned!` : " · White Pawn spawned!";
      }
      if (promoted) extraMsg += ` · Promoted (${remainingKnights}/${WIN_KNIGHTS} Knights)!`;
      if (victim) extraMsg += ` · Recaptured by ${capturerName}!`;
      if (cascade.cascadeCaptured.length > 0) {
        extraMsg += ` · Cleared ${cascade.cascadeCaptured.length} protected piece${cascade.cascadeCaptured.length > 1 ? "s" : ""}!`;
      }

      const excludeForPawnResponse = new Set(capturer ? [capturer.id] : []);
      const pawnMoveResp = applyPawnMoveEnemyResponse(st, piece, movedType, excludeForPawnResponse, ctx);
      if (pawnMoveResp) {
        extraMsg += pawnMoveResp.targetType === "knight"
          ? ` · ${PIECE_NAMES[pawnMoveResp.enemy.type]} attacks Knight!`
          : ` · ${PIECE_NAMES[pawnMoveResp.enemy.type]} targets Pawn!`;
      }

      while (st.enemies.filter(e => e.type === "Q").length < TARGET_QUEENS) {
        const q = spawnCavalryQueen(st, { strictOnly: false });
        if (!q) break;
        spawnedItems.push({ id: q.id, soundType: "spawnQ" });
      }

      const spawnBaseDelay = maxCascadeDelay > 0 ? maxCascadeDelay + 170 : 120;
      ctx.playSound(promoted ? "promote" : getCaptureSoundForType(capturedEnemy.type));
      if (spawnedItems.length > 0) {
        ctx.onSpawned(spawnedItems, { baseDelayMs: spawnBaseDelay, staggerMs: 90 });
      }

      ctx.setStatus(`Captured ${PIECE_NAMES[capturedEnemy.type]} (+${capturedPts + cascadePts})${extraMsg}`);
      return;
    }

    const excludeForPawnResponse = new Set(capturer ? [capturer.id] : []);
    const pawnMoveResp = applyPawnMoveEnemyResponse(st, piece, movedType, excludeForPawnResponse, ctx);

    ctx.playSound(promoted ? "promote" : victim ? "capture" : "move");

    if (victim) {
      const lostName = PIECE_NAMES[victim.type];
      ctx.setStatus(
        victim.type === "N"
          ? `${lostName} captured by ${capturerName}! ${remainingKnights}/${WIN_KNIGHTS} Knights.`
          : `${lostName} captured by ${capturerName}!`
      );
    } else if (pawnMoveResp) {
      const enemyName = PIECE_NAMES[pawnMoveResp.enemy.type];
      const baseNote = promoted ? `Promoted (${remainingKnights}/${WIN_KNIGHTS} Knights)! ` : "";
      ctx.setStatus(
        pawnMoveResp.targetType === "knight"
          ? `${baseNote}${enemyName} moved to attack your Knight!`
          : `${baseNote}${enemyName} moved to target in front of a Pawn.`
      );
    } else if (promoted) {
      ctx.setStatus(`Pawn promoted! ${remainingKnights}/${WIN_KNIGHTS} Knights on board.`);
    }
  }

  function onAssistToggle(st, assistName, isOn, practiceMode) {
    if (!st || st.gameOver || practiceMode || !st.hasMovedInRun) return;
    if (assistName === "danger" && isOn) st.usedDanger = true;
  }

  function getStatsDisplay(st, elapsedSeconds, practiceMode, assists = {}) {
    const curShowDanger = assists.showDanger !== undefined ? assists.showDanger : st.usedDanger;
    const divisor = getScoreDivisor(st, curShowDanger);
    const finalScore = getFinalScore(st, curShowDanger);
    const eff = practiceMode
      ? "—"
      : ((finalScore / Math.max(1, elapsedSeconds)) * 100).toFixed(1);

    return {
      scoreText: st.gameOver ? String(finalScore) : String(st.score),
      effText: eff,
      capturesText: String(st.captures),
      knightsText: String(st.friendly.filter(f => f.type === "N").length),
      multText: divisor > 1 ? `Score ÷${divisor}` : "Score ×1",
      multPenalized: divisor > 1
    };
  }

  function getEndSummary(st, elapsedSeconds, practiceMode, assists = {}) {
    const curShowDanger = assists.showDanger !== undefined ? assists.showDanger : st.usedDanger;
    const divisor = getScoreDivisor(st, curShowDanger);
    const finalScore = getFinalScore(st, curShowDanger);
    const effText = practiceMode
      ? "—"
      : ((finalScore / Math.max(1, elapsedSeconds)) * 100).toFixed(1);

    return {
      modeName: "Cavalry",
      practiceMode,
      won: Boolean(st.won),
      reason: st.endReason || (st.won ? `Assembled ${WIN_KNIGHTS} Knights!` : "Game over."),
      scoreDisplay: divisor > 1 ? `${finalScore} (${st.score}÷${divisor})` : String(st.score),
      timeText: practiceMode ? "Practice" : formatTime(elapsedSeconds),
      moves: st.moves || 0,
      effText,
      totalCaptures: st.captures || 0,
      capturedTypes: { ...(st.capturedTypes || {}) }
    };
  }

  modes.register({
    id: "cavalry",
    name: "Cavalry",
    footerHint: `Q +9 (spawns Pawn) · Always ${TARGET_QUEENS} Queens · Reach ${WIN_KNIGHTS} Knights to win`,
    createInitialState,
    prepareLaunch,
    getLegalMoves,
    executeMove,
    onAssistToggle,
    getDangerSet(st) {
      return getDangerSet(st.enemies || [], st.friendly || []);
    },
    getPoolDisplay() {
      return {
        visible: true,
        items: [{ key: "Q", label: `Queen ×${TARGET_QUEENS}`, unlocked: true }]
      };
    },
    getBadgeInfo(st, practiceMode) {
      if (practiceMode) return { text: "Practice", tone: "practice" };
      const knights = (st.friendly || []).filter(f => f.type === "N").length;
      return {
        text: `Cavalry · ${knights}/${WIN_KNIGHTS}`,
        tone: knights >= WIN_KNIGHTS ? "finale" : ""
      };
    },
    getStatsDisplay,
    getEndSummary
  });
})();