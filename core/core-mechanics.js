(() => {
  "use strict";

  const KH = (window.KnightHunt = window.KnightHunt || {});
  const {
    KNIGHT_OFFSETS,
    KING_OFFSETS,
    BISHOP_DIRS,
    ROOK_DIRS,
    QUEEN_DIRS,
    inBounds,
    shuffle,
    doesPieceAttackSquare,
    getPieceControlledSquares,
    getDangerSet
  } = KH.utils;

  const CASCADE_VALUES = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };

  function getChainBadge(chainPoints) {
    if (chainPoints >= 9) return "brilliant";
    if (chainPoints >= 5) return "great";
    if (chainPoints >= 1) return "good";
    return null;
  }

  // Strictly more than 50% of the 64-square board (> 32 squares)
  function isBoardHalfControlled(enemies, danger = null, friendly = []) {
    const dangerSet = danger || getDangerSet(enemies, friendly);
    return dangerSet.size > 32;
  }

  function canSpawnQueenAt({ row, col, enemies, friendly = [], danger = null, requireUnderHalfControl = true }) {
    const dangerBefore = danger || getDangerSet(enemies, friendly);
    if (requireUnderHalfControl && dangerBefore.size > 32) return false;
    if (dangerBefore.has(`${row},${col}`)) return false;

    const ring1 = [];
    for (const [dr1, dc1] of KNIGHT_OFFSETS) {
      const r1 = row + dr1;
      const c1 = col + dc1;
      if (!inBounds(r1, c1)) continue;
      if (!dangerBefore.has(`${r1},${c1}`)) {
        ring1.push({ row: r1, col: c1 });
      }
    }
    if (ring1.length < 2) return false;

    const queenCandidate = { id: -1, type: "Q", row, col };
    const dangerWithQueen = getDangerSet([...enemies, queenCandidate], friendly);

    const seenRing2 = new Set();
    for (const sq1 of ring1) {
      for (const [dr2, dc2] of KNIGHT_OFFSETS) {
        const r2 = sq1.row + dr2;
        const c2 = sq1.col + dc2;
        if (!inBounds(r2, c2)) continue;
        if (r2 === row && c2 === col) continue;
        const key2 = `${r2},${c2}`;
        if (seenRing2.has(key2)) continue;
        seenRing2.add(key2);
        if (!dangerWithQueen.has(key2)) {
          return true;
        }
      }
    }

    return false;
  }

  // No two rooks may occupy the same or adjacent ("next") row or column
  function canSpawnRookAt({ row, col, enemies }) {
    for (const e of enemies) {
      if (e.type !== "R") continue;
      if (Math.abs(e.row - row) <= 1 || Math.abs(e.col - col) <= 1) {
        return false;
      }
    }
    return true;
  }

  // General N-piece protection cycle check:
  // Projects protection outward from the candidate spawn piece, then from every
  // piece it protects down the chain; cancels if any projection returns to (row, col).
  function createsProtectionCycle({ type, row, col, enemies, friendly = [] }) {
    const candidate = { id: -999, type, row, col };
    const testEnemies = [...enemies, candidate];
    const visitedIds = new Set();
    const queue = [candidate];

    while (queue.length > 0) {
      const current = queue.shift();
      const projected = getPieceControlledSquares(current, testEnemies, friendly);

      for (const sq of projected) {
        if (current !== candidate && sq.row === row && sq.col === col) {
          return true;
        }
        const protectedEnemy = enemies.find(e => e.row === sq.row && e.col === sq.col);
        if (protectedEnemy && !visitedIds.has(protectedEnemy.id)) {
          visitedIds.add(protectedEnemy.id);
          queue.push(protectedEnemy);
        }
      }
    }

    return false;
  }

  function collectSingleCascadeTargets({
    triggerEnemy,
    enemiesSnapshot,
    remainingEnemies,
    friendly = [],
    excludeEnemyId = null
  }) {
    const origin = { row: triggerEnemy.row, col: triggerEnemy.col };
    const controlledSquares = getPieceControlledSquares(triggerEnemy, enemiesSnapshot, friendly);
    const isKnightBlast = triggerEnemy.type === "N";
    const capturedVal = CASCADE_VALUES[triggerEnemy.type] ?? 0;

    const hits = [];

    if (isKnightBlast) {
      for (const enemy of remainingEnemies) {
        if (enemy.id === excludeEnemyId) continue;
        if (enemy.type !== "B" && enemy.type !== "R" && enemy.type !== "Q") continue;
        const dist = Math.max(Math.abs(enemy.row - origin.row), Math.abs(enemy.col - origin.col));
        hits.push({ enemy, dist, reason: "knightRing" });
      }
    } else {
      for (const enemy of remainingEnemies) {
        if (enemy.id === excludeEnemyId) continue;
        if (enemy.type === "K") continue;
        const enemyVal = CASCADE_VALUES[enemy.type] ?? 0;
        if (enemyVal > capturedVal) continue;
        if (doesPieceAttackSquare(triggerEnemy.type, origin.row, origin.col, enemy.row, enemy.col, enemiesSnapshot, friendly)) {
          const dist = Math.max(Math.abs(enemy.row - origin.row), Math.abs(enemy.col - origin.col));
          hits.push({ enemy, dist, reason: "protectedPiece" });
        }
      }
    }

    hits.sort((a, b) => a.dist - b.dist);
    return {
      isKnightBlast,
      origin,
      controlledSquares,
      hits
    };
  }

  function collectPostCaptureCascade({
    capturedEnemy,
    enemiesBeforeCapture,
    currentEnemies,
    friendly = [],
    excludeEnemyId = null
  }) {
    let remaining = [...currentEnemies];
    const capturedIds = new Set();
    const cascadeCaptured = [];
    const waves = [];

    const queue = [{
      enemy: capturedEnemy,
      baseDelayMs: 0,
      snapshot: enemiesBeforeCapture
    }];

    while (queue.length > 0) {
      queue.sort((a, b) => a.baseDelayMs - b.baseDelayMs);
      const current = queue.shift();
      const enemiesSnapshot = current.snapshot || [current.enemy, ...remaining];

      const step = collectSingleCascadeTargets({
        triggerEnemy: current.enemy,
        enemiesSnapshot,
        remainingEnemies: remaining,
        friendly,
        excludeEnemyId
      });

      const waveExcludeKeys = new Set();
      step.hits.forEach((hit, idx) => {
        if (capturedIds.has(hit.enemy.id)) return;
        capturedIds.add(hit.enemy.id);
        waveExcludeKeys.add(`${hit.enemy.row},${hit.enemy.col}`);

        const hitDelayMs = current.baseDelayMs + Math.max(75, hit.dist * 60) + idx * 45;
        cascadeCaptured.push({
          enemy: hit.enemy,
          dist: hit.dist,
          delayMs: hitDelayMs,
          reason: hit.reason
        });

        queue.push({
          enemy: hit.enemy,
          baseDelayMs: hitDelayMs,
          snapshot: null
        });
      });

      if (capturedIds.size > 0) {
        remaining = remaining.filter(e => !capturedIds.has(e.id));
      }

      waves.push({
        isKnightBlast: step.isKnightBlast,
        origin: step.origin,
        controlledSquares: step.controlledSquares,
        baseDelayMs: current.baseDelayMs,
        excludeKeys: waveExcludeKeys
      });
    }

    const firstWave = waves[0] || {
      isKnightBlast: capturedEnemy.type === "N",
      origin: { row: capturedEnemy.row, col: capturedEnemy.col },
      controlledSquares: []
    };

    return {
      isKnightBlast: firstWave.isKnightBlast,
      origin: firstWave.origin,
      controlledSquares: firstWave.controlledSquares,
      waves,
      cascadeCaptured
    };
  }

  function getEnemyLegalMoves(enemy, enemies, friendly) {
    const moves = [];
    const isFree = (r, c) =>
      inBounds(r, c) &&
      !enemies.some(e => e.row === r && e.col === c) &&
      !friendly.some(f => f.row === r && f.col === c);

    if (enemy.type === "P") {
      const r = enemy.row + 1;
      const c = enemy.col;
      if (isFree(r, c)) moves.push({ row: r, col: c });
      return moves;
    }

    if (enemy.type === "N") {
      for (const [dr, dc] of KNIGHT_OFFSETS) {
        const r = enemy.row + dr;
        const c = enemy.col + dc;
        if (isFree(r, c)) moves.push({ row: r, col: c });
      }
      return moves;
    }

    if (enemy.type === "K") {
      for (const [dr, dc] of KING_OFFSETS) {
        const r = enemy.row + dr;
        const c = enemy.col + dc;
        if (isFree(r, c)) moves.push({ row: r, col: c });
      }
      return moves;
    }

    const dirs = enemy.type === "B" ? BISHOP_DIRS : enemy.type === "R" ? ROOK_DIRS : QUEEN_DIRS;
    for (const [sr, sc] of dirs) {
      let r = enemy.row + sr;
      let c = enemy.col + sc;
      while (inBounds(r, c)) {
        if (!isFree(r, c)) break;
        moves.push({ row: r, col: c });
        r += sr;
        c += sc;
      }
    }
    return moves;
  }

  function moveEnemyToThreatenAfterPawnMove({ enemies, friendly, pawn, excludeEnemyIds = new Set() }) {
    const nonKingMovers = shuffle(enemies.filter(e => e.type !== "K" && !excludeEnemyIds.has(e.id)));
    const kingMovers = shuffle(enemies.filter(e => e.type === "K" && !excludeEnemyIds.has(e.id)));
    const moverGroups = [nonKingMovers, kingMovers];

    const whiteKnights = friendly.filter(f => f.type === "N");

    function findBestMoveForTargets(movers, targets) {
      if (targets.length === 0) return null;

      const freshCandidates = [];
      const fallbackCandidates = [];

      for (const enemy of movers) {
        const alreadyAttacksTarget = targets.some(t =>
          doesPieceAttackSquare(enemy.type, enemy.row, enemy.col, t.row, t.col, enemies, friendly)
        );
        const legalMoves = shuffle(getEnemyLegalMoves(enemy, enemies, friendly));
        for (const sq of legalMoves) {
          const otherEnemies = enemies.filter(o => o.id !== enemy.id);
          if (
            createsProtectionCycle({
              type: enemy.type,
              row: sq.row,
              col: sq.col,
              enemies: otherEnemies,
              friendly
            })
          ) {
            continue;
          }
          const simEnemies = [...otherEnemies, { ...enemy, row: sq.row, col: sq.col }];
          const hitsTarget = targets.some(t =>
            doesPieceAttackSquare(enemy.type, sq.row, sq.col, t.row, t.col, simEnemies, friendly)
          );
          if (hitsTarget) {
            const option = { enemy, fromRow: enemy.row, fromCol: enemy.col, toRow: sq.row, toCol: sq.col };
            if (!alreadyAttacksTarget) freshCandidates.push(option);
            else fallbackCandidates.push(option);
          }
        }
      }

      if (freshCandidates.length > 0) {
        return freshCandidates[Math.floor(Math.random() * freshCandidates.length)];
      }
      if (fallbackCandidates.length > 0) {
        return fallbackCandidates[Math.floor(Math.random() * fallbackCandidates.length)];
      }
      return null;
    }

    for (const group of moverGroups) {
      const choice = findBestMoveForTargets(group, whiteKnights);
      if (choice) {
        choice.enemy.row = choice.toRow;
        choice.enemy.col = choice.toCol;
        return { ...choice, targetType: "knight" };
      }
    }

    const pawnFrontTargets = [];
    if (pawn && pawn.row - 1 >= 0) {
      pawnFrontTargets.push({ row: pawn.row - 1, col: pawn.col });
    }
    for (const f of friendly) {
      if (f.type === "P" && f.row - 1 >= 0 && (!pawn || f.id !== pawn.id)) {
        pawnFrontTargets.push({ row: f.row - 1, col: f.col });
      }
    }

    if (pawnFrontTargets.length > 0) {
      for (const group of moverGroups) {
        const choice = findBestMoveForTargets(group, pawnFrontTargets);
        if (choice) {
          choice.enemy.row = choice.toRow;
          choice.enemy.col = choice.toCol;
          return { ...choice, targetType: "pawnFront" };
        }
      }
    }

    return null;
  }

  KH.coreMechanics = {
    getChainBadge,
    isBoardHalfControlled,
    canSpawnQueenAt,
    canSpawnRookAt,
    createsProtectionCycle,
    collectPostCaptureCascade,
    moveEnemyToThreatenAfterPawnMove
  };
})();
