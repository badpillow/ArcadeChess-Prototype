(() => {
  "use strict";

  const KH = window.KnightHunt;
  const { utils, modes, coreMechanics } = KH;
  const {
    PIECE_NAMES,
    KNIGHT_OFFSETS,
    BISHOP_DIRS,
    ROOK_DIRS,
    QUEEN_DIRS,
    inBounds,
    formatTime,
    shuffle,
    doesPieceAttackSquare,
    getPieceControlledSquares,
    getDangerSet
  } = utils;

  const STORAGE_KEY = "knight_hunt_save_v2";
  const PIECE_VALUES = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
  const RECAPTURE_ORDER = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 100 };
  const PHASE_LIMITS = { 1: 5, 2: 7, 3: 9, 4: 11 };
  const KING_CAPTURE_THRESHOLD = 50;

  const PIECE_CAPS = {
    P: 5,
    B: 3,
    R: 2,
    Q: 1,
    N: 2
  };

  const POWERUP_TIERS = {
    good:      { rank: 1, morphType: "B", mult: 2, durationMs: 4000 },
    great:     { rank: 2, morphType: "R", mult: 2, durationMs: 6000 },
    brilliant: { rank: 3, morphType: "Q", mult: 2, durationMs: 8000 }
  };

  function getPieceCapForType(st, type) {
    if (type === "B") return st.poolStage === 2 ? 2 : 3;
    return PIECE_CAPS[type] ?? 99;
  }

  const saved = (() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); }
    catch { return {}; }
  })();

  function getSpawnSoundForType(type) {
    if (type === "P") return "spawnP";
    if (type === "B") return "spawnB";
    if (type === "R") return "spawnR";
    if (type === "Q") return "spawnQ";
    if (type === "N") return "spawnBN";
    if (type === "K") return "kingArrive";
    return "spawn";
  }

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
      moveRatings: { good: 0, great: 0, brilliant: 0 },
      comboMultiplier: 1,
      multiplierExpiresAt: 0,
      poolStage: 1,
      recoveryTimers: [],
      kingActive: false,
      gameOver: false,
      won: false,
      endReason: "",
      usedDanger: false,
      hasMovedInRun: false,
      nextId: 1,
      activePowerup: null,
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

  function getScoreDivisor(st, _showMoves, showDanger) {
    return getActiveDangerPenalty(st, showDanger) ? 2 : 1;
  }

  function getFinalScore(st, showMoves, showDanger) {
    return Math.round((st.score / getScoreDivisor(st, showMoves, showDanger)) * 100) / 100;
  }

  function getActivePowerup(st) {
    const pu = st.activePowerup;
    if (!pu) return null;
    if (Date.now() > pu.expiresAt) {
      st.activePowerup = null;
      st.comboMultiplier = 1;
      st.multiplierExpiresAt = 0;
      return null;
    }
    return pu;
  }

  function getPieceDisplayType(st, piece) {
    if (!piece) return "N";
    const pu = getActivePowerup(st);
    return pu && pu.pieceId === piece.id ? pu.morphType : piece.type;
  }

  function getPowerupExpiresAt(st) {
    const pu = getActivePowerup(st);
    return pu ? pu.expiresAt : 0;
  }

  function syncPowerupExpiry(st, ctx) {
    if (!st.activePowerup) return false;
    if (Date.now() < st.activePowerup.expiresAt) return false;
    st.activePowerup = null;
    st.comboMultiplier = 1;
    st.multiplierExpiresAt = 0;
    ctx?.playSound?.("powerdown");
    return true;
  }

  function getActiveMultiplier(st) {
    const pu = getActivePowerup(st);
    return pu ? pu.multiplier : 1;
  }

  function applyChainBadgeMultiplier(st, badge, triggerPiece, ctx) {
    const def = POWERUP_TIERS[badge];
    if (!def || !triggerPiece || triggerPiece.type !== "N") return;

    const now = Date.now();
    const cur = getActivePowerup(st);

    // Lower tier while stronger power-up is active -> ignore (no downgrade)
    if (cur && def.rank < cur.rank) return;

    // Same tier -> keep piece and refill timer to full cap
    if (cur && def.rank === cur.rank) {
      cur.expiresAt = now + def.durationMs;
      cur.pieceId = triggerPiece.id;
      st.comboMultiplier = def.mult;
      st.multiplierExpiresAt = cur.expiresAt;
      ctx?.onPowerupChanged?.(cur);
      return;
    }

    // New activation or higher-tier upgrade -> morph piece and play powerup sound
    st.activePowerup = {
      pieceId: triggerPiece.id,
      tier: badge,
      rank: def.rank,
      morphType: def.morphType,
      multiplier: def.mult,
      expiresAt: now + def.durationMs
    };
    st.comboMultiplier = def.mult;
    st.multiplierExpiresAt = st.activePowerup.expiresAt;
    ctx?.playSound?.("powerup", { col: triggerPiece.col });
    ctx?.onPowerupChanged?.(st.activePowerup);
  }

  function getPoolStageForCaptures(captures) {
    if (captures < 6) return 1;
    if (captures < 12) return 2;
    if (captures < 24) return 3;
    return 4;
  }

  function getPhasePieceLimit(st) {
    return PHASE_LIMITS[st.poolStage] || 8;
  }

  function checkPoolStageAdvancement(st) {
    const newStage = getPoolStageForCaptures(st.captures);
    if (newStage > st.poolStage) {
      st.poolStage = newStage;
      return true;
    }
    return false;
  }

  function getSpawnTable(st) {
    if (st.poolStage === 1) return [{ type: "P", weight: 100 }];
    if (st.poolStage === 2) {
      return [
        { type: "P", weight: 70 },
        { type: "B", weight: 30 }
      ];
    }
    if (st.poolStage === 3) {
      return [
        { type: "P", weight: 50 },
        { type: "B", weight: 30 },
        { type: "R", weight: 20 }
      ];
    }
    return [
      { type: "P", weight: 45 },
      { type: "B", weight: 25 },
      { type: "R", weight: 20 },
      { type: "Q", weight: 10 }
    ];
  }

  function getUnlockedPool(st) {
    return getSpawnTable(st).map(entry => entry.type);
  }

  function pickWeightedPoolType(st, pool) {
    const table = getSpawnTable(st).filter(entry => pool.includes(entry.type));
    if (table.length === 0) return "P";
    const total = table.reduce((sum, entry) => sum + entry.weight, 0);
    let roll = Math.random() * total;
    for (const entry of table) {
      roll -= entry.weight;
      if (roll <= 0) return entry.type;
    }
    return table[0].type;
  }

  function isOccupied(st, row, col, ignoreEnemyId = null) {
    if (st.friendly.some(f => f && f.row === row && f.col === col)) return true;
    return st.enemies.some(e => e && e.id !== ignoreEnemyId && e.row === row && e.col === col);
  }

  function getFriendlyAt(st, row, col) {
    return st.friendly.find(f => f.row === row && f.col === col) || null;
  }

  function getEnemyAt(st, row, col) {
    return st.enemies.find(e => e.row === row && e.col === col) || null;
  }

  function getProtectorsOf(st, row, col, enemies = st.enemies, friendly = st.friendly) {
    return enemies.filter(e => doesPieceAttackSquare(e.type, e.row, e.col, row, col, enemies, friendly));
  }

  function isInsideEnemyKnightZone(row, col, enemies) {
    return enemies.some(e => {
      if (e.type !== "N") return false;
      return getPieceControlledSquares({ type: "N", row: e.row, col: e.col }, enemies).some(
        sq => sq.row === row && sq.col === col
      );
    });
  }

  function hasReachableCapture(knight, enemiesList, friendlyList) {
    // Exclude this Knight so slider rays through its starting square are revealed on later hops
    const friendlyWithoutKnight = friendlyList.filter(f => f.id !== knight.id);
    const controlled = getDangerSet(enemiesList, friendlyWithoutKnight);
    const startKey = `${knight.row},${knight.col}`;
    const visited = new Set([startKey]);
    const queue = [{ row: knight.row, col: knight.col }];

    while (queue.length > 0) {
      const curr = queue.shift();
      for (const [dr, dc] of KNIGHT_OFFSETS) {
        const nr = curr.row + dr;
        const nc = curr.col + dc;
        if (!inBounds(nr, nc)) continue;

        const key = `${nr},${nc}`;
        if (visited.has(key) || controlled.has(key)) continue;
        if (friendlyWithoutKnight.some(f => f.row === nr && f.col === nc)) continue;

        const target = enemiesList.find(e => e.row === nr && e.col === nc);
        if (target && target.type !== "N") {
          return true;
        }

        visited.add(key);
        queue.push({ row: nr, col: nc });
      }
    }
    return false;
  }

  function anyKnightHasReachableCapture(enemiesList, friendlyList) {
    const knights = friendlyList.filter(f => f.type === "N");
    if (knights.length === 0) return true;
    return knights.some(k => hasReachableCapture(k, enemiesList, friendlyList));
  }

  function knightsHaveReachableCapture(enemiesList, friendlyList) {
    if (!anyKnightHasReachableCapture(enemiesList, friendlyList)) return false;

    // Also simulate Black capturing any threatened friendly White Pawn (weakest attacker takes)
    // so spawns cannot turn a Pawn recapture into a soft-lock on the very next move.
    const pawns = friendlyList.filter(f => f.type === "P");
    if (pawns.length > 0 && friendlyList.some(f => f.type === "N")) {
      for (const pawn of pawns) {
        let weakestAttacker = null;
        let weakestOrder = 999;

        for (const e of enemiesList) {
          if (doesPieceAttackSquare(e.type, e.row, e.col, pawn.row, pawn.col, enemiesList, friendlyList)) {
            const order = RECAPTURE_ORDER[e.type] ?? 50;
            if (order < weakestOrder) {
              weakestOrder = order;
              weakestAttacker = e;
            }
          }
        }

        if (weakestAttacker) {
          const enemiesAfterRecap = enemiesList.map(e =>
            e.id === weakestAttacker.id ? { ...e, row: pawn.row, col: pawn.col } : e
          );
          const friendlyAfterRecap = friendlyList.filter(f => f.id !== pawn.id);
          if (!anyKnightHasReachableCapture(enemiesAfterRecap, friendlyAfterRecap)) {
            return false;
          }
        }
      }
    }

    return true;
  }

  function buildWeightedOrder(st, preferredPool) {
    const remaining = [...new Set(preferredPool)].filter(t => t !== "N");
    const ordered = [];
    while (remaining.length > 0) {
      const picked = remaining.length === 1 ? remaining[0] : pickWeightedPoolType(st, remaining);
      ordered.push(picked);
      const idx = remaining.indexOf(picked);
      if (idx >= 0) remaining.splice(idx, 1);
      else break;
    }
    return ordered.length > 0 ? ordered : ["P"];
  }

  function spawnSafeEnemy(st, preferredPool, { allowProtectors = false, minProtectors = 0 } = {}) {
    const candidates = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (!isOccupied(st, r, c)) candidates.push({ row: r, col: c });
      }
    }
    if (candidates.length === 0) return null;

    const danger = getDangerSet(st.enemies, st.friendly);
    const halfControlled = coreMechanics.isBoardHalfControlled(st.enemies, danger, st.friendly);

    let typesToTry;
    if (halfControlled) {
      typesToTry = ["P"];
    } else {
      const first = preferredPool[0] && preferredPool[0] !== "N" ? preferredPool[0] : null;
      const rest = buildWeightedOrder(st, preferredPool.filter(t => t !== first));
      typesToTry = first ? [first, ...rest] : rest;
    }

    typesToTry = typesToTry.filter(t => {
      const currentCount = st.enemies.filter(e => e.type === t).length;
      return currentCount < getPieceCapForType(st, t);
    });
    if (typesToTry.length === 0) typesToTry = ["P"];

    const shuffledSquares = shuffle(candidates);

    function canPlacePieceOnSquare(type, sq) {
      if (halfControlled && type !== "P") return false;
      if (type === "Q") {
        return coreMechanics.canSpawnQueenAt({
          row: sq.row,
          col: sq.col,
          enemies: st.enemies,
          friendly: st.friendly,
          danger,
          requireUnderHalfControl: true
        });
      }
      if (type === "R") {
        if (!coreMechanics.canSpawnRookAt({ row: sq.row, col: sq.col, enemies: st.enemies })) {
          return false;
        }
      }
      return true;
    }

    // Pass 1: strict placement rules (protector chance, knight zone, no cycle, BFS safe capture)
    for (const type of typesToTry) {
      for (const sq of shuffledSquares) {
        if (!canPlacePieceOnSquare(type, sq)) continue;
        const protectors = getProtectorsOf(st, sq.row, sq.col);
        if (minProtectors > 0 && protectors.length < minProtectors) continue;
        if (!allowProtectors && protectors.length > 0 && Math.random() < 0.65) continue;
        if (isInsideEnemyKnightZone(sq.row, sq.col, st.enemies)) continue;
        if (
          coreMechanics.createsProtectionCycle({
            type,
            row: sq.row,
            col: sq.col,
            enemies: st.enemies,
            friendly: st.friendly
          })
        ) {
          continue;
        }

        const candidate = { id: st.nextId, type, row: sq.row, col: sq.col, ageCaptures: 0 };
        if (!knightsHaveReachableCapture([...st.enemies, candidate], st.friendly)) continue;

        st.nextId += 1;
        st.enemies.push(candidate);
        return candidate;
      }
    }

    // Pass 2: relaxed placement (still requires no protection cycle and BFS safe capture)
    for (const type of typesToTry) {
      for (const sq of shuffledSquares) {
        if (!canPlacePieceOnSquare(type, sq)) continue;
        if (
          coreMechanics.createsProtectionCycle({
            type,
            row: sq.row,
            col: sq.col,
            enemies: st.enemies,
            friendly: st.friendly
          })
        ) {
          continue;
        }

        const candidate = { id: st.nextId, type, row: sq.row, col: sq.col, ageCaptures: 0 };
        if (!knightsHaveReachableCapture([...st.enemies, candidate], st.friendly)) continue;

        st.nextId += 1;
        st.enemies.push(candidate);
        return candidate;
      }
    }

    // No valid spawn found: skip spawning instead of forcing a fallback piece
    return null;
  }

  function spawnMultipleSequentially(st, count, spawnFn) {
    const spawned = [];
    for (let i = 0; i < count; i++) {
      const piece = spawnFn(st);
      if (!piece) break;
      spawned.push(piece);
    }
    return spawned;
  }

  function canEscalatePawnToKnight(st, pawn) {
    const others = st.enemies.filter(e => e.id !== pawn.id);
    if (coreMechanics.createsProtectionCycle({ type: "N", row: pawn.row, col: pawn.col, enemies: others, friendly: st.friendly })) {
      return false;
    }
    const simulated = st.enemies.map(e => (e.id === pawn.id ? { ...e, type: "N" } : e));
    return knightsHaveReachableCapture(simulated, st.friendly);
  }

  function spawnEscalatedBlackKnightOnPawn(st, eligiblePawn) {
    eligiblePawn.id = st.nextId++;
    eligiblePawn.type = "N";
    eligiblePawn.ageCaptures = 0;
    return eligiblePawn;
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
      return knightsHaveReachableCapture(st.enemies, testFriendly);
    });
    const finalPool = validPool.length > 0 ? validPool : pool;
    const chosen = finalPool[Math.floor(Math.random() * finalPool.length)];
    const pawn = { id: st.nextId++, type: "P", row: chosen.row, col: chosen.col };
    st.friendly.push(pawn);
    return pawn;
  }

  function findGuardForKing(baseEnemies, kingSq, friendly, kingCand, excludedKeys, { checkCycle = true, checkBfs = true } = {}) {
    const halfControlled = coreMechanics.isBoardHalfControlled(baseEnemies, null, st.friendly);
    const guardPool = (halfControlled ? ["P"] : ["P", "B", "R"]).filter(
      t => baseEnemies.filter(e => e.type === t).length < (t === "B" ? 2 : (PIECE_CAPS[t] ?? 99))
    );
    if (guardPool.length === 0) return null;

    const coords = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (r === kingSq.row && c === kingSq.col) continue;
        if (excludedKeys.has(`${r},${c}`)) continue;
        if (baseEnemies.some(e => e.row === r && e.col === c)) continue;
        if (friendly.some(f => f.row === r && f.col === c)) continue;
        if (isInsideEnemyKnightZone(r, c, baseEnemies)) continue;
        coords.push({ row: r, col: c });
      }
    }

    for (const sq of shuffle(coords)) {
      for (const t of shuffle(guardPool)) {
        if (t === "R" && !coreMechanics.canSpawnRookAt({ row: sq.row, col: sq.col, enemies: baseEnemies })) {
          continue;
        }
        const guardCand = { id: -3, type: t, row: sq.row, col: sq.col, ageCaptures: 0 };
        const withGuard = [...baseEnemies, guardCand];
        const withGuardAndKing = [...withGuard, kingCand];

        if (!doesPieceAttackSquare(t, sq.row, sq.col, kingSq.row, kingSq.col, withGuardAndKing, friendly)) continue;
        if (doesPieceAttackSquare("K", kingSq.row, kingSq.col, sq.row, sq.col, withGuardAndKing, friendly)) continue;
        if (checkCycle && coreMechanics.createsProtectionCycle({ type: t, row: sq.row, col: sq.col, enemies: baseEnemies, friendly })) continue;
        if (checkCycle && coreMechanics.createsProtectionCycle({ type: "K", row: kingSq.row, col: kingSq.col, enemies: withGuard, friendly })) continue;
        if (getProtectorsOf({ enemies: withGuard, friendly }, kingSq.row, kingSq.col, withGuard, friendly).length < 2) continue;
        if (checkBfs && !knightsHaveReachableCapture(withGuardAndKing, friendly)) continue;

        return { type: t, row: sq.row, col: sq.col };
      }
    }
    return null;
  }

  function spawnKingFinale(st, ctx, { allowGuardAdditions = true, baseDelayMs = 60 } = {}) {
    st.kingActive = true;
    const phaseLimit = getPhasePieceLimit(st);
    const knightCount = st.enemies.filter(e => e.type === "N").length;
    let kingSpawned = null;
    let knightSpawned = null;
    const extraGuardSpawns = [];

    const emptySquares = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (!isOccupied(st, r, c)) emptySquares.push({ row: r, col: c });
      }
    }

    if (knightCount >= 2) {
      // 2 Black Knights already exist: do NOT spawn another Knight.
      // King MUST spawn on a square controlled by an existing Black Knight.
      const knightControlled = shuffle(
        emptySquares.filter(sq => isInsideEnemyKnightZone(sq.row, sq.col, st.enemies))
      );

      for (const sq of knightControlled) {
        const protectors = getProtectorsOf(st, sq.row, sq.col);
        if (
          protectors.length >= 2 &&
          !coreMechanics.createsProtectionCycle({ type: "K", row: sq.row, col: sq.col, enemies: st.enemies, friendly: st.friendly }) &&
          knightsHaveReachableCapture([...st.enemies, { id: -2, type: "K", row: sq.row, col: sq.col }], st.friendly)
        ) {
          kingSpawned = { id: st.nextId++, type: "K", row: sq.row, col: sq.col, ageCaptures: 0 };
          st.enemies.push(kingSpawned);
          break;
        }
      }

      if (!kingSpawned && allowGuardAdditions) {
        for (const sq of knightControlled) {
          const needed = Math.max(0, 2 - getProtectorsOf(st, sq.row, sq.col).length);
          if (needed !== 1 || st.enemies.length + 2 > phaseLimit) continue;
          const kingCand = { id: -2, type: "K", row: sq.row, col: sq.col, ageCaptures: 0 };
          const guardDef = findGuardForKing(st.enemies, sq, st.friendly, kingCand, new Set(), { checkCycle: true, checkBfs: true });
          if (guardDef) {
            const guard = { id: st.nextId++, type: guardDef.type, row: guardDef.row, col: guardDef.col, ageCaptures: 0 };
            st.enemies.push(guard);
            extraGuardSpawns.push(guard);
            kingSpawned = { id: st.nextId++, type: "K", row: sq.row, col: sq.col, ageCaptures: 0 };
            st.enemies.push(kingSpawned);
            break;
          }
        }
      }

      if (!kingSpawned) {
        const fallbackSq =
          knightControlled.find(sq =>
            knightsHaveReachableCapture([...st.enemies, { id: -2, type: "K", row: sq.row, col: sq.col }], st.friendly)
          ) ||
          knightControlled[0] ||
          emptySquares.find(sq =>
            knightsHaveReachableCapture([...st.enemies, { id: -2, type: "K", row: sq.row, col: sq.col }], st.friendly)
          ) ||
          emptySquares[0];

        if (fallbackSq) {
          kingSpawned = { id: st.nextId++, type: "K", row: fallbackSq.row, col: fallbackSq.col, ageCaptures: 0 };
          st.enemies.push(kingSpawned);
        }
      }
    } else {
      // 0 or 1 Black Knights: spawn 1 new Black Knight protecting the King (0/2->1/2 or 1/2->2/2).
      const kingCandidates = shuffle(emptySquares);

      function tryPairForKing(kingSq, { requireTwoProtectors, allowExtraGuard, checkCycle, checkBfs }) {
        const knightSquares = shuffle(
          KNIGHT_OFFSETS
            .map(([dr, dc]) => ({ row: kingSq.row + dr, col: kingSq.col + dc }))
            .filter(s => inBounds(s.row, s.col) && !isOccupied(st, s.row, s.col))
        );

        for (const nSq of knightSquares) {
          const knightCand = { id: -1, type: "N", row: nSq.row, col: nSq.col, ageCaptures: 0 };
          const kingCand = { id: -2, type: "K", row: kingSq.row, col: kingSq.col, ageCaptures: 0 };
          const withKnight = [...st.enemies, knightCand];

          if (checkCycle) {
            if (coreMechanics.createsProtectionCycle({ type: "N", row: nSq.row, col: nSq.col, enemies: st.enemies, friendly: st.friendly })) continue;
            if (coreMechanics.createsProtectionCycle({ type: "K", row: kingSq.row, col: kingSq.col, enemies: withKnight, friendly: st.friendly })) continue;
          }

          const protectorsWithKnight = getProtectorsOf({ enemies: withKnight, friendly: st.friendly }, kingSq.row, kingSq.col, withKnight, st.friendly).length;
          if (protectorsWithKnight >= 2) {
            if (!checkBfs || knightsHaveReachableCapture([...withKnight, kingCand], st.friendly)) {
              return { kingSq, nSq, guard: null };
            }
          } else if (requireTwoProtectors && allowExtraGuard && st.enemies.length + 3 <= phaseLimit) {
            const guard = findGuardForKing(withKnight, kingSq, st.friendly, kingCand, new Set([`${nSq.row},${nSq.col}`]), { checkCycle, checkBfs });
            if (guard) return { kingSq, nSq, guard };
          } else if (!requireTwoProtectors) {
            if (!checkBfs || knightsHaveReachableCapture([...withKnight, kingCand], st.friendly)) {
              return { kingSq, nSq, guard: null };
            }
          }
        }
        return null;
      }

      if (st.enemies.length + 2 <= phaseLimit) {
        const passes = [
          { requireTwoProtectors: true, allowExtraGuard: false, checkCycle: true, checkBfs: true },
          ...(allowGuardAdditions ? [{ requireTwoProtectors: true, allowExtraGuard: true, checkCycle: true, checkBfs: true }] : []),
          { requireTwoProtectors: true, allowExtraGuard: allowGuardAdditions, checkCycle: false, checkBfs: true },
          { requireTwoProtectors: false, allowExtraGuard: false, checkCycle: false, checkBfs: true },
          { requireTwoProtectors: false, allowExtraGuard: false, checkCycle: false, checkBfs: false }
        ];

        let placed = null;
        for (const opts of passes) {
          for (const sq of kingCandidates) {
            placed = tryPairForKing(sq, opts);
            if (placed) break;
          }
          if (placed) break;
        }

        if (placed) {
          if (placed.guard) {
            const guard = { id: st.nextId++, type: placed.guard.type, row: placed.guard.row, col: placed.guard.col, ageCaptures: 0 };
            st.enemies.push(guard);
            extraGuardSpawns.push(guard);
          }
          kingSpawned = { id: st.nextId++, type: "K", row: placed.kingSq.row, col: placed.kingSq.col, ageCaptures: 0 };
          st.enemies.push(kingSpawned);
          knightSpawned = { id: st.nextId++, type: "N", row: placed.nSq.row, col: placed.nSq.col, ageCaptures: 0 };
          st.enemies.push(knightSpawned);
        }
      } else {
        // Custom/full-board fallback (e.g. Debug Sandbox): convert 1 non-King/non-Knight enemy attacking King square
        const replaceable = shuffle(st.enemies.filter(e => e.type !== "K" && e.type !== "N"));
        let chosen = null;
        for (const sq of kingCandidates) {
          const validReps = replaceable.filter(e =>
            KNIGHT_OFFSETS.some(([dr, dc]) => e.row + dr === sq.row && e.col + dc === sq.col)
          );
          for (const rep of validReps) {
            const simulated = st.enemies.map(e => (e.id === rep.id ? { ...e, type: "N" } : e));
            if (knightsHaveReachableCapture([...simulated, { id: -2, type: "K", row: sq.row, col: sq.col }], st.friendly)) {
              chosen = { sq, rep };
              break;
            }
          }
          if (chosen) break;
        }
        if (chosen) {
          chosen.rep.id = st.nextId++;
          chosen.rep.type = "N";
          chosen.rep.ageCaptures = 0;
          knightSpawned = chosen.rep;
          kingSpawned = { id: st.nextId++, type: "K", row: chosen.sq.row, col: chosen.sq.col, ageCaptures: 0 };
          st.enemies.push(kingSpawned);
        } else if (kingCandidates[0]) {
          kingSpawned = { id: st.nextId++, type: "K", row: kingCandidates[0].row, col: kingCandidates[0].col, ageCaptures: 0 };
          st.enemies.push(kingSpawned);
        }
      }
    }

    const kingAndGuardItems = [
      ...extraGuardSpawns.map(g => ({ id: g.id, col: g.col, soundType: getSpawnSoundForType(g.type) })),
      ...(kingSpawned ? [{ id: kingSpawned.id, col: kingSpawned.col, soundType: "kingArrive" }] : [])
    ];
    ctx.onSpawned(kingAndGuardItems, { baseDelayMs, staggerMs: 70 });

    if (knightSpawned) {
      ctx.onSpawned(
        [{ id: knightSpawned.id, col: knightSpawned.col, soundType: "spawnBN" }],
        { baseDelayMs: baseDelayMs + 460, staggerMs: 0 }
      );
      ctx.setStatus("Black King & protecting Black Knight arrived! Capture the King to win.", "win");
    } else if (knightCount >= 2) {
      ctx.setStatus("The Black King has arrived under Knight guard! Capture the King to win.", "win");
    } else {
      ctx.setStatus("The Black King has arrived! Capture the King to win.", "win");
    }
  }

  function spawnOneFromPool(st) {
    if (st.enemies.length >= getPhasePieceLimit(st)) return null;
    if (coreMechanics.isBoardHalfControlled(st.enemies, null, st.friendly)) {
      return spawnSafeEnemy(st, ["P"], { allowProtectors: true });
    }
    const pool = getUnlockedPool(st);
    const chosen = pickWeightedPoolType(st, pool);
    return spawnSafeEnemy(st, [chosen, ...pool], { allowProtectors: true });
  }

  function prepareLaunch(st) {
    return {
      immediate: false,
      readyStatus: `Capture pawns to unlock pieces. Reach ${KING_CAPTURE_THRESHOLD} captures for the King!`,
      spawnKnight() {
        const knight = { id: st.nextId++, type: "N", row: 4, col: 4 };
        st.friendly = [knight];
        return [{ id: knight.id, col: knight.col, soundType: "spawn" }];
      },
      spawnInitialEnemies() {
        const spawned = spawnMultipleSequentially(st, 5, (s) => spawnSafeEnemy(s, ["P"], { allowProtectors: true }));
        return spawned.map(e => ({ id: e.id, col: e.col, soundType: getSpawnSoundForType(e.type) }));
      }
    };
  }

  function getLegalMoves(st, piece) {
    if (!piece) return [];
    const moves = [];
    const effType = getPieceDisplayType(st, piece);

    if (effType === "N") {
      for (const [dr, dc] of KNIGHT_OFFSETS) {
        const r = piece.row + dr;
        const c = piece.col + dc;
        if (!inBounds(r, c)) continue;
        if (!getFriendlyAt(st, r, c)) moves.push({ row: r, col: c });
      }
      return moves;
    }

    if (effType === "B" || effType === "R" || effType === "Q") {
      const dirs = effType === "B" ? BISHOP_DIRS : effType === "R" ? ROOK_DIRS : QUEEN_DIRS;
      for (const [dr, dc] of dirs) {
        let r = piece.row + dr;
        let c = piece.col + dc;
        while (inBounds(r, c)) {
          if (getFriendlyAt(st, r, c)) break;
          moves.push({ row: r, col: c });
          if (getEnemyAt(st, r, c)) break;
          r += dr;
          c += dc;
        }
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

    let recoveryReady = false;
    if (st.recoveryTimers.length > 0) {
      const nextTimers = [];
      for (const t of st.recoveryTimers) {
        const dec = t - 1;
        if (dec <= 0) recoveryReady = true;
        else nextTimers.push(dec);
      }
      st.recoveryTimers = nextTimers;
    }

    const enemiesBeforeCapture = st.enemies.map(e => ({ ...e }));
    const capturedEnemy = getEnemyAt(st, targetRow, targetCol);
    const knightsBeforeCapture = st.enemies.filter(e => e.type === "N").length;
    const movedType = piece.type;
    let baseCapturedPts = 0;
    let currentMult = getActiveMultiplier(st);

    piece.row = targetRow;
    piece.col = targetCol;

    if (capturedEnemy) {
      st.enemies = st.enemies.filter(e => e.id !== capturedEnemy.id);
      st.captures += 1;
      if (capturedEnemy.type in st.capturedTypes) {
        st.capturedTypes[capturedEnemy.type] += 1;
      }
      baseCapturedPts = PIECE_VALUES[capturedEnemy.type] ?? 0;
      const awarded = baseCapturedPts * currentMult;
      st.score += awarded;

      ctx.onCaptureFx({
        row: targetRow,
        col: targetCol,
        capturedKey: `B${capturedEnemy.type}`,
        scoreText: capturedEnemy.type === "K" ? "WIN!" : (currentMult > 1 ? `+${awarded} (×${currentMult})` : `+${awarded}`),
        isFriendlyLoss: false
      });
    }

    const capturedKing = Boolean(capturedEnemy && capturedEnemy.type === "K");
    const dangerAfterMove = getDangerSet(st.enemies, st.friendly);

    let promoted = false;
    if (movedType === "P" && targetRow === 0 && !dangerAfterMove.has(`${targetRow},${targetCol}`)) {
      piece.type = "N";
      promoted = true;
      ctx.onPromoteFx({ row: targetRow, col: targetCol });
    }

    let victim = selectThreatenedWhitePiece(st, dangerAfterMove, piece.id);
    if (capturedKing && (!victim || victim.id !== piece.id) && st.friendly.filter(f => f.type === "N").length >= 1) {
      victim = null;
    }

    let capturer = null;
    let capturerName = null;
    let victimLungeFrom = null;
    let shieldSaved = false;
    let shieldMorphType = null;
    if (victim) {
      const attackers = st.enemies
        .filter(e => doesPieceAttackSquare(e.type, e.row, e.col, victim.row, victim.col, st.enemies, st.friendly))
        .sort((a, b) => (RECAPTURE_ORDER[a.type] || 50) - (RECAPTURE_ORDER[b.type] || 50));
      capturer = attackers[0] || null;
      victimLungeFrom = capturer ? { row: capturer.row, col: capturer.col } : null;

      if (capturer) {
        capturer.row = victim.row;
        capturer.col = victim.col;
        capturerName = PIECE_NAMES[capturer.type];
      } else {
        capturerName = "enemy fire";
      }

      const activePu = getActivePowerup(st);
      if (activePu && activePu.pieceId === victim.id) {
        // Free-death shield: attacker disappears, piece reverts to Knight, effect ends
        shieldSaved = true;
        shieldMorphType = activePu.morphType;
        if (capturer) {
          st.enemies = st.enemies.filter(e => e.id !== capturer.id);
        }
        st.activePowerup = null;
        st.comboMultiplier = 1;
        st.multiplierExpiresAt = 0;
        ctx.onPowerupChanged?.(null);
      } else {
        st.friendly = st.friendly.filter(f => f.id !== victim.id);
      }
    }

    if (!promoted && movedType === "P" && targetRow === 0 && st.friendly.some(f => f.id === piece.id)) {
      piece.type = "N";
      promoted = true;
      ctx.onPromoteFx({ row: targetRow, col: targetCol });
    }

    const remainingKnights = st.friendly.filter(f => f.type === "N").length;
    const isBlunderLoss = Boolean(victim && remainingKnights === 0);

    if (victim) {
      if (shieldSaved) {
        ctx.playSound("blunder", { col: victim.col });
        ctx.onCaptureFx({
          row: victim.row,
          col: victim.col,
          capturedKey: `W${shieldMorphType}`,
          scoreText: "SAVED!",
          isFriendlyLoss: true,
          lungeFrom: victimLungeFrom,
          lungePieceId: capturer?.id,
          lungeDelayMs: 0,
          delayMs: 120
        });
        if (capturer) {
          ctx.onCaptureFx({
            row: victim.row,
            col: victim.col,
            capturedKey: `B${capturer.type}`,
            scoreText: null,
            isFriendlyLoss: false,
            delayMs: 220
          });
        }
      } else {
        if (isBlunderLoss) {
          ctx.onMoveBadgeFx({
            row: victim.row,
            col: victim.col,
            badge: "blunder",
            delayMs: 0
          });
        } else if (!capturedKing) {
          ctx.playSound("blunder", { col: victim.col });
        }
        ctx.onCaptureFx({
          row: victim.row,
          col: victim.col,
          capturedKey: `W${victim.type}`,
          scoreText: null,
          isFriendlyLoss: true,
          lungeFrom: victimLungeFrom,
          lungePieceId: capturer?.id,
          lungeDelayMs: isBlunderLoss ? 90 : 0,
          delayMs: isBlunderLoss ? 180 : 0
        });
      }
    }

    const divisor = getScoreDivisor(st, ctx.showMoves, ctx.showDanger);
    const finalScore = getFinalScore(st, ctx.showMoves, ctx.showDanger);

    if (capturedKing) {
      st.gameOver = true;
      ctx.stopTimer();
      if (!ctx.practiceMode && finalScore > st.bestScore) {
        st.bestScore = finalScore;
      }

      const scoreStr = divisor > 1 ? `${finalScore} (${st.score}÷${divisor})` : `${st.score}`;
      if (remainingKnights === 0) {
        st.won = false;
        st.endReason = `Captured by ${capturerName} after taking the King.`;
        if (!ctx.practiceMode) saveProgress(st);
        ctx.playSound("gameover");
        const endExtra = ctx.practiceMode
          ? `Practice · Score: ${scoreStr}`
          : `Final: ${scoreStr} · Eff: ${getStatsDisplay(st, ctx.elapsedSeconds, false, ctx).effText}`;
        ctx.setStatus(`Captured by ${capturerName} after taking the King! ${endExtra} · Press R.`, "gameover");
      } else {
        st.won = true;
        ctx.onMoveBadgeFx({
          row: targetRow,
          col: targetCol,
          badge: "checkmate",
          delayMs: 0
        });
        const recapNote = victim ? ` (lost ${PIECE_NAMES[victim.type]} to ${capturerName})` : "";
        st.endReason = victim
          ? `Black King captured! (Lost ${PIECE_NAMES[victim.type]} to ${capturerName})`
          : "Black King captured!";
        if (!ctx.practiceMode) {
          st.wins += 1;
          saveProgress(st);
        }
        ctx.playSound("win");
        if (ctx.practiceMode) {
          ctx.setStatus(`Victory (Practice)${recapNote}! Score: ${scoreStr} · Press R.`, "win");
        } else {
          const eff = getStatsDisplay(st, ctx.elapsedSeconds, false, ctx).effText;
          ctx.setStatus(`Victory in ${formatTime(ctx.elapsedSeconds)}${recapNote}! Score: ${scoreStr} · Eff: ${eff}`, "win");
        }
      }
      return;
    }

    if (remainingKnights === 0) {
      st.gameOver = true;
      st.won = false;
      st.endReason = `Your last Knight was captured by ${capturerName}.`;
      ctx.stopTimer();
      if (!ctx.practiceMode && finalScore > st.bestScore) {
        st.bestScore = finalScore;
      }
      ctx.playSound("gameover");
      const scoreStr = divisor > 1 ? `${finalScore} (${st.score}÷${divisor})` : `${st.score}`;
      const endExtra = ctx.practiceMode
        ? `Practice · Score: ${scoreStr}`
        : `Final: ${scoreStr} · Eff: ${getStatsDisplay(st, ctx.elapsedSeconds, false, ctx).effText}`;
      ctx.setStatus(`Captured by ${capturerName}! ${endExtra} · Press R.`, "gameover");
      return;
    }

    if (capturedEnemy) {
      const stageBeforeDirect = st.poolStage;

      const cascade = coreMechanics.collectPostCaptureCascade({
        capturedEnemy,
        enemiesBeforeCapture,
        currentEnemies: st.enemies,
        friendly: st.friendly,
        excludeEnemyId: capturer?.id || null
      });

      const cascadeIds = new Set(cascade.cascadeCaptured.map(c => c.enemy.id));
      let baseCascadePts = 0;
      let totalAwardedCascadePts = 0;
      const cascadeFxItems = [];

      if (cascade.cascadeCaptured.length > 0) {
        st.enemies = st.enemies.filter(e => !cascadeIds.has(e.id));
        for (const item of cascade.cascadeCaptured) {
          const e = item.enemy;
          const pts = Math.abs(PIECE_VALUES[e.type] ?? 0);
          baseCascadePts += pts;
          const awarded = pts * currentMult;
          totalAwardedCascadePts += awarded;
          st.score += awarded;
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
            scoreText: currentMult > 1 ? `+${awarded} (×${currentMult})` : `+${awarded}`,
            soundType: getCaptureSoundForType(e.type)
          });
        }
      }

      const chainPoints = baseCascadePts;
      const chainBadge = coreMechanics.getChainBadge(chainPoints);
      if (chainBadge) {
        if (!st.moveRatings) st.moveRatings = { good: 0, great: 0, brilliant: 0 };
        st.moveRatings[chainBadge] = (st.moveRatings[chainBadge] || 0) + 1;
        applyChainBadgeMultiplier(st, chainBadge, piece, ctx);
        ctx.onMoveBadgeFx({
          row: targetRow,
          col: targetCol,
          badge: chainBadge,
          delayMs: 0
        });
      }

      const maxCascadeDelay = ctx.onCascadeFx({
        isKnightBlast: cascade.isKnightBlast,
        origin: cascade.origin,
        controlledSquares: cascade.controlledSquares,
        waves: cascade.waves,
        items: cascadeFxItems
      });

      checkPoolStageAdvancement(st);
      const phaseChanged = st.poolStage > stageBeforeDirect;
      const phaseLimit = getPhasePieceLimit(st);
      const updatedFinalScore = getFinalScore(st, ctx.showMoves, ctx.showDanger);

      if (!ctx.practiceMode && updatedFinalScore > st.bestScore) {
        st.bestScore = updatedFinalScore;
        saveProgress(st);
      }

      let escalatedKnight = null;
      const blackKnightCaptured = capturedEnemy.type === "N" || cascade.cascadeCaptured.some(c => c.enemy.type === "N");
      const knightsRemainingNow = st.enemies.filter(e => e.type === "N").length;

      if (knightsBeforeCapture >= 2 && knightsRemainingNow >= 2) {
        for (const e of st.enemies) {
          if (e.type === "P") e.ageCaptures = 0;
        }
      } else if (knightsBeforeCapture >= 2 && blackKnightCaptured) {
        for (const e of st.enemies) {
          if (e.type === "P") e.ageCaptures = 0;
        }
      } else {
        const eligiblePawns = st.enemies.filter(e => e.type === "P" && e.ageCaptures >= 10);
        if (knightsRemainingNow < 2 && eligiblePawns.length > 0) {
          for (const pawn of shuffle(eligiblePawns)) {
            if (Math.random() < 0.05 && canEscalatePawnToKnight(st, pawn)) {
              escalatedKnight = spawnEscalatedBlackKnightOnPawn(st, pawn);
              break;
            }
          }
        }
        for (const e of st.enemies) {
          if (e.type === "P" && e.id !== escalatedKnight?.id) {
            e.ageCaptures += 1;
          }
        }
        if (st.enemies.filter(e => e.type === "N").length >= 2) {
          for (const e of st.enemies) {
            if (e.type === "P") e.ageCaptures = 0;
          }
        }
      }

      let extraMsg = "";
      const spawnedItems = [];

      if (capturedEnemy.type === "Q") {
        const pawn = spawnWhitePawnForQueen(st);
        if (pawn) {
          spawnedItems.push({ id: pawn.id, col: pawn.col, soundType: "spawnP" });
          extraMsg += " · White Pawn spawned!";
        }
      }
      if (promoted) extraMsg += " · Promoted to 2nd Knight!";
      if (victim) extraMsg += ` · Recaptured by ${capturerName}!`;
      if (shieldSaved) extraMsg += " · Shield broke!";
      if (cascade.cascadeCaptured.length > 0) {
        extraMsg += cascade.isKnightBlast
          ? ` · Shockwave cleared ${cascade.cascadeCaptured.length}!`
          : ` · Cleared ${cascade.cascadeCaptured.length} piece${cascade.cascadeCaptured.length > 1 ? "s" : ""}!`;
      }
      if (escalatedKnight) extraMsg += " · Aged Pawn became a Black Knight!";

      let pawnMoveResp = null;
      if (!victim) {
        const excludeForPawnResponse = new Set(capturer ? [capturer.id] : []);
        pawnMoveResp = applyPawnMoveEnemyResponse(st, piece, movedType, excludeForPawnResponse, ctx);
        if (pawnMoveResp) {
          extraMsg += pawnMoveResp.targetType === "knight"
            ? ` · ${PIECE_NAMES[pawnMoveResp.enemy.type]} attacks Knight!`
            : ` · ${PIECE_NAMES[pawnMoveResp.enemy.type]} blocks Pawn!`;
        }
      }

      const spawnBaseDelay = maxCascadeDelay > 0 ? maxCascadeDelay + 170 : 120;
      const kingTriggered = !st.kingActive && st.captures >= KING_CAPTURE_THRESHOLD;

      if (kingTriggered) {
        ctx.playSound(promoted ? "promote" : getCaptureSoundForType(capturedEnemy.type), { col: targetCol });

        const currentKnightCount = st.enemies.filter(e => e.type === "N").length;
        const slotsReservedForFinale = currentKnightCount < 2 ? 2 : 1;
        const cascadeReplenishCount = Math.min(
          cascade.cascadeCaptured.length,
          Math.max(0, (phaseLimit - slotsReservedForFinale) - st.enemies.length)
        );
        const replenished = spawnMultipleSequentially(st, cascadeReplenishCount, spawnOneFromPool);
        for (const spawned of replenished) {
          spawnedItems.push({ id: spawned.id, col: spawned.col, soundType: getSpawnSoundForType(spawned.type) });
        }
        if (spawnedItems.length > 0) {
          ctx.onSpawned(spawnedItems, { baseDelayMs: spawnBaseDelay, staggerMs: 90 });
        }
        spawnKingFinale(st, ctx, {
          allowGuardAdditions: true,
          baseDelayMs: spawnBaseDelay + spawnedItems.length * 90
        });
        return;
      }

      if (victim) {
        const cascadeReplenishCount = Math.min(
          cascade.cascadeCaptured.length,
          Math.max(0, phaseLimit - st.enemies.length)
        );
        const replenished = spawnMultipleSequentially(st, cascadeReplenishCount, () => spawnOneFromPool(st));
        for (const spawned of replenished) {
          spawnedItems.push({ id: spawned.id, col: spawned.col, soundType: getSpawnSoundForType(spawned.type) });
        }
        if (st.enemies.length < phaseLimit && st.recoveryTimers.length === 0) {
          st.recoveryTimers.push(5);
        }
        if (escalatedKnight) {
          spawnedItems.push({ id: escalatedKnight.id, col: escalatedKnight.col, soundType: "spawnBN" });
        }
      } else if (escalatedKnight) {
        spawnedItems.push({ id: escalatedKnight.id, col: escalatedKnight.col, soundType: "spawnBN" });
        const cascadeReplenishCount = Math.min(
          cascade.cascadeCaptured.length,
          Math.max(0, phaseLimit - st.enemies.length)
        );
        const replenished = spawnMultipleSequentially(st, cascadeReplenishCount, () => spawnOneFromPool(st));
        for (const spawned of replenished) {
          spawnedItems.push({ id: spawned.id, col: spawned.col, soundType: getSpawnSoundForType(spawned.type) });
        }
        if (recoveryReady && st.enemies.length < phaseLimit) {
          st.recoveryTimers.push(1);
        }
      } else {
        const directDesired = phaseChanged ? 2 : 1;
        const totalDesired = directDesired + cascade.cascadeCaptured.length;
        const allowedCount = Math.max(0, phaseLimit - st.enemies.length);
        const spawnCount = Math.min(totalDesired, allowedCount);

        const replenished = spawnMultipleSequentially(st, spawnCount, () => spawnOneFromPool(st));
        for (const spawned of replenished) {
          spawnedItems.push({ id: spawned.id, col: spawned.col, soundType: getSpawnSoundForType(spawned.type) });
        }
        if (recoveryReady && st.enemies.length < phaseLimit) {
          const recovered = spawnOneFromPool(st);
          if (recovered) {
            spawnedItems.push({ id: recovered.id, col: recovered.col, soundType: getSpawnSoundForType(recovered.type) });
          }
          if (st.enemies.length < phaseLimit && st.recoveryTimers.length === 0) {
            st.recoveryTimers.push(5);
          }
        }
      }

      ctx.playSound(promoted ? "promote" : getCaptureSoundForType(capturedEnemy.type), { col: targetCol });
      if (spawnedItems.length > 0) {
        ctx.onSpawned(spawnedItems, { baseDelayMs: spawnBaseDelay, staggerMs: 90 });
      }

      if (blackKnightCaptured && knightsBeforeCapture >= 2) {
        extraMsg += " · Knight cycle reset!";
      }
      const totalPointsAwarded = (baseCapturedPts * currentMult) + totalAwardedCascadePts;
      ctx.setStatus(`Captured ${PIECE_NAMES[capturedEnemy.type]} (+${totalPointsAwarded})${extraMsg}`);
      return;
    }

    let pawnMoveResp = null;
    if (!victim) {
      const excludeForPawnResponse = new Set(capturer ? [capturer.id] : []);
      pawnMoveResp = applyPawnMoveEnemyResponse(st, piece, movedType, excludeForPawnResponse, ctx);
    }

    const phaseLimit = getPhasePieceLimit(st);
    const recoveryItems = [];
    if (recoveryReady && !victim && st.enemies.length < phaseLimit) {
      const recovered = spawnOneFromPool(st);
      if (recovered) {
        recoveryItems.push({ id: recovered.id, col: recovered.col, soundType: getSpawnSoundForType(recovered.type) });
      }
      if (st.enemies.length < phaseLimit && st.recoveryTimers.length === 0) {
        st.recoveryTimers.push(5);
      }
    } else if (recoveryReady && victim && st.enemies.length < phaseLimit) {
      st.recoveryTimers.push(1);
    }

    if (victim && st.enemies.length < phaseLimit && st.recoveryTimers.length === 0) {
      st.recoveryTimers.push(5);
    }

    if (!victim) {
      ctx.playSound(promoted ? "promote" : "move", { col: targetCol });
    }

    if (recoveryItems.length > 0) {
      ctx.onSpawned(recoveryItems, { baseDelayMs: 110, staggerMs: 90 });
    }

    if (victim && shieldSaved) {
      ctx.setStatus(`Shield broke! ${capturerName} vanished — back to Knight.`);
    } else if (victim) {
      const lostName = PIECE_NAMES[victim.type];
      ctx.setStatus(
        victim.type === "N"
          ? `${lostName} captured by ${capturerName}! ${remainingKnights} Knight left.`
          : `${lostName} captured by ${capturerName}!`
      );
    } else if (pawnMoveResp) {
      const enemyName = PIECE_NAMES[pawnMoveResp.enemy.type];
      const baseNote = promoted ? "Pawn promoted! " : "";
      ctx.setStatus(
        pawnMoveResp.targetType === "knight"
          ? `${baseNote}${enemyName} moved to attack your Knight!`
          : `${baseNote}${enemyName} moved to guard in front of your Pawn.`
      );
    } else if (promoted) {
      ctx.setStatus("Pawn promoted to 2nd Knight! Extra life active.");
    } else if (recoveryItems.length > 0) {
      ctx.setStatus("5 moves elapsed · Reinforcements arrived.");
    }
  }

  function onAssistToggle(st, assistName, isOn, practiceMode) {
    if (!st || st.gameOver || practiceMode || !st.hasMovedInRun) return;
    if (assistName === "danger" && isOn) st.usedDanger = true;
  }

  function computeEfficiencyPct(finalScore, captures, moves) {
    if (!captures || captures <= 0 || !moves || moves <= 0) return 0;
    return 0.5 * ((finalScore / captures) + (captures / moves)) * 100;
  }

  function getStatsDisplay(st, _elapsedSeconds, practiceMode, assists = {}) {
    const curShowMoves = assists.showMoves !== undefined ? assists.showMoves : false;
    const curShowDanger = assists.showDanger !== undefined ? assists.showDanger : st.usedDanger;

    const divisor = getScoreDivisor(st, curShowMoves, curShowDanger);
    const finalScore = getFinalScore(st, curShowMoves, curShowDanger);
    const effPct = computeEfficiencyPct(finalScore, st.captures || 0, st.moves || 0);

    const eff = practiceMode ? "—" : `${effPct.toFixed(1)}%`;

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
    const curShowMoves = assists.showMoves !== undefined ? assists.showMoves : false;
    const curShowDanger = assists.showDanger !== undefined ? assists.showDanger : st.usedDanger;
    const divisor = getScoreDivisor(st, curShowMoves, curShowDanger);
    const finalScore = getFinalScore(st, curShowMoves, curShowDanger);
    const effPct = computeEfficiencyPct(finalScore, st.captures || 0, st.moves || 0);
    const effText = practiceMode ? "—" : `${effPct.toFixed(1)}%`;

    return {
      modeId: "hunt",
      modeName: "Hunt",
      practiceMode,
      won: Boolean(st.won),
      reason: st.endReason || (st.won ? "Black King captured!" : "Game over."),
      scoreDisplay: divisor > 1 ? `${finalScore} (${st.score}÷${divisor})` : String(st.score),
      finalScore,
      efficiencyPct: practiceMode ? null : effPct,
      timeText: practiceMode ? "Practice" : formatTime(elapsedSeconds),
      moves: st.moves || 0,
      effText,
      totalCaptures: st.captures || 0,
      capturedTypes: { ...(st.capturedTypes || {}) },
      moveRatings: { ...(st.moveRatings || { good: 0, great: 0, brilliant: 0 }) }
    };
  }

  modes.register({
    id: "hunt",
    name: "Hunt",
    footerHint: "P+1 · N/B+3 · R+5 · Q+9 · K Win@50 cap (+0)",
    createInitialState,
    prepareLaunch,
    getLegalMoves,
    executeMove,
    onAssistToggle,
    getPieceDisplayType,
    getPowerupExpiresAt,
    syncPowerupExpiry,
    getDangerSet(st) {
      return getDangerSet(st.enemies || [], st.friendly || []);
    },
    getBlinkingSquares(st) {
      const set = new Set();
      const enemies = st.enemies || [];
      if (enemies.filter(e => e.type === "N").length >= 2) return set;
      for (const e of enemies) {
        if (e.type === "P" && e.ageCaptures >= 10) {
          set.add(`${e.row},${e.col}`);
        }
      }
      return set;
    },
    getPoolDisplay(st) {
      const unlocked = new Set(getUnlockedPool(st));
      return {
        visible: true,
        items: ["P", "B", "R", "Q"].map(t => ({
          key: t,
          label: PIECE_NAMES[t],
          unlocked: unlocked.has(t)
        }))
      };
    },
    getBadgeInfo(st, practiceMode) {
      if (practiceMode) return { text: "Practice", tone: "practice" };
      if (st.kingActive) return { text: "King Finale", tone: "finale" };
      return { text: `Hunt · ${Math.min(st.captures, KING_CAPTURE_THRESHOLD)}/${KING_CAPTURE_THRESHOLD}`, tone: "" };
    },
    getStatsDisplay,
    getEndSummary
  });
})();
