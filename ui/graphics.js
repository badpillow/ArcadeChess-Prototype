(() => {
  "use strict";

  const KH = (window.KnightHunt = window.KnightHunt || {});

  const BOARD_STYLES = {
    classic: {
      id: "classic",
      name: "Classic Green",
      light: "#eeeed2",
      dark: "#769656",
      bg: "#111613",
      bgTop: "#1b251f",
      panel: "#19211c",
      panel35: "rgba(25, 33, 28, 0.35)",
      panelBorder: "#2b3830",
      surface: "#141b17",
      surfaceBorder: "#26322b",
      controlBg: "#232e27",
      controlHover: "#2c3a31",
      controlBorder: "#36473c",
      tagBg: "#202b24",
      tagBorder: "#334439",
      muted: "#9fb0a5"
    },
    wood: {
      id: "wood",
      name: "Walnut Wood",
      light: "#edd6b0",
      dark: "#b88762",
      bg: "#17120e",
      bgTop: "#271d16",
      panel: "#211914",
      panel35: "rgba(33, 25, 20, 0.35)",
      panelBorder: "#3d2e24",
      surface: "#1a1410",
      surfaceBorder: "#33271f",
      controlBg: "#2d221b",
      controlHover: "#382b22",
      controlBorder: "#4a382c",
      tagBg: "#281e18",
      tagBorder: "#443328",
      muted: "#b8a394"
    },
    slate: {
      id: "slate",
      name: "Slate Blue",
      light: "#dee3e6",
      dark: "#73899e",
      bg: "#0f141a",
      bgTop: "#1a232e",
      panel: "#161e27",
      panel35: "rgba(22, 30, 39, 0.35)",
      panelBorder: "#2a3949",
      surface: "#121820",
      surfaceBorder: "#243140",
      controlBg: "#202c38",
      controlHover: "#293847",
      controlBorder: "#35495d",
      tagBg: "#1c2733",
      tagBorder: "#304254",
      muted: "#98aab9"
    },
    obsidian: {
      id: "obsidian",
      name: "Obsidian",
      light: "#6d7885",
      dark: "#3a424d",
      bg: "#0e1013",
      bgTop: "#1a1d22",
      panel: "#15181c",
      panel35: "rgba(21, 24, 28, 0.35)",
      panelBorder: "#292e36",
      surface: "#111317",
      surfaceBorder: "#23272e",
      controlBg: "#1f232a",
      controlHover: "#282e37",
      controlBorder: "#353c47",
      tagBg: "#1c2026",
      tagBorder: "#303640",
      muted: "#9ea5b0"
    }
  };

  const PIECE_STYLES = {
    classic: {
      id: "classic",
      name: "Classic",
      white: { fill: "#ffffff", stroke: "#1b1f1c", detail: "#1b1f1c" },
      black: { fill: "#1f2421", stroke: "#000000", detail: "#eef3ef", kingStroke: "#f0c44d" },
      ui: {
        accent: "#7fa650",
        accentSoft: "rgba(127, 166, 80, 0.18)",
        accentBorder: "rgba(127, 166, 80, 0.35)",
        accentText: "#d6efb0",
        badgeText: "#c6e09e",
        gold: "#f0c44d",
        goldSoft: "rgba(240, 196, 77, 0.18)",
        goldBorder: "rgba(240, 196, 77, 0.45)",
        selectRing: "rgba(240, 196, 77, 0.9)",
        captureRing: "rgba(46, 175, 92, 0.9)"
      }
    },
    ivory: {
      id: "ivory",
      name: "Ivory & Ebony",
      white: { fill: "#f7eed7", stroke: "#4a3525", detail: "#4a3525" },
      black: { fill: "#2a1d17", stroke: "#120c09", detail: "#e0b85c", kingStroke: "#f0c44d" },
      ui: {
        accent: "#d4a64a",
        accentSoft: "rgba(212, 166, 74, 0.18)",
        accentBorder: "rgba(212, 166, 74, 0.42)",
        accentText: "#fae3b0",
        badgeText: "#f3d48c",
        gold: "#f5c962",
        goldSoft: "rgba(245, 201, 98, 0.2)",
        goldBorder: "rgba(245, 201, 98, 0.5)",
        selectRing: "rgba(245, 201, 98, 0.95)",
        captureRing: "rgba(163, 217, 119, 0.9)"
      }
    },
    neon: {
      id: "neon",
      name: "Neon",
      white: { fill: "#38bdf8", stroke: "#082f49", detail: "#082f49" },
      black: { fill: "#f43f5e", stroke: "#310812", detail: "#ffe4e6", kingStroke: "#fde047" },
      ui: {
        accent: "#38bdf8",
        accentSoft: "rgba(56, 189, 248, 0.18)",
        accentBorder: "rgba(56, 189, 248, 0.45)",
        accentText: "#bae6fd",
        badgeText: "#7dd3fc",
        gold: "#fde047",
        goldSoft: "rgba(253, 224, 71, 0.18)",
        goldBorder: "rgba(253, 224, 71, 0.5)",
        selectRing: "rgba(56, 189, 248, 0.95)",
        captureRing: "rgba(52, 211, 153, 0.95)"
      }
    },
    minimal: {
      id: "minimal",
      name: "Minimal",
      white: { fill: "#f8fafc", stroke: "#18181b", detail: "#18181b" },
      black: { fill: "#18181b", stroke: "#09090b", detail: "#f8fafc", kingStroke: "#f0c44d" },
      ui: {
        accent: "#cbd5e1",
        accentSoft: "rgba(203, 213, 225, 0.16)",
        accentBorder: "rgba(203, 213, 225, 0.4)",
        accentText: "#f8fafc",
        badgeText: "#e2e8f0",
        gold: "#fbbf24",
        goldSoft: "rgba(251, 191, 36, 0.18)",
        goldBorder: "rgba(251, 191, 36, 0.45)",
        selectRing: "rgba(248, 250, 252, 0.92)",
        captureRing: "rgba(74, 222, 128, 0.9)"
      }
    }
  };

  function applyBoardStyle(styleId) {
    const theme = BOARD_STYLES[styleId] || BOARD_STYLES.classic;
    const s = document.documentElement.style;
    s.setProperty("--light-sq", theme.light);
    s.setProperty("--dark-sq", theme.dark);
    s.setProperty("--bg", theme.bg);
    s.setProperty("--bg-top", theme.bgTop);
    s.setProperty("--panel", theme.panel);
    s.setProperty("--panel-35", theme.panel35);
    s.setProperty("--panel-border", theme.panelBorder);
    s.setProperty("--surface", theme.surface);
    s.setProperty("--surface-border", theme.surfaceBorder);
    s.setProperty("--control-bg", theme.controlBg);
    s.setProperty("--control-hover", theme.controlHover);
    s.setProperty("--control-border", theme.controlBorder);
    s.setProperty("--tag-bg", theme.tagBg);
    s.setProperty("--tag-border", theme.tagBorder);
    s.setProperty("--muted", theme.muted);
  }

  function applyPieceStyle(styleId) {
    const pal = PIECE_STYLES[styleId] || PIECE_STYLES.classic;
    const u = pal.ui;
    const s = document.documentElement.style;
    s.setProperty("--accent", u.accent);
    s.setProperty("--accent-soft", u.accentSoft);
    s.setProperty("--accent-border", u.accentBorder);
    s.setProperty("--accent-text", u.accentText);
    s.setProperty("--badge-text", u.badgeText);
    s.setProperty("--gold", u.gold);
    s.setProperty("--gold-soft", u.goldSoft);
    s.setProperty("--gold-border", u.goldBorder);
    s.setProperty("--select-ring", u.selectRing);
    s.setProperty("--capture-ring", u.captureRing);
  }

  function renderMinimalSvg(pieceKey, pal) {
    const side = pieceKey[0];
    const type = pieceKey[1];
    const p = side === "W" ? pal.white : pal.black;
    const stroke = side === "B" && type === "K" ? p.kingStroke : p.stroke;

    switch (type) {
      case "P":
        return `<svg viewBox="0 0 45 45" width="100%" height="100%">
          <g fill="${p.fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round">
            <circle cx="22.5" cy="14" r="5.5"/>
            <path d="M13 38h19l-3.5-15h-12z"/>
          </g>
        </svg>`;
      case "N":
        return `<svg viewBox="0 0 45 45" width="100%" height="100%">
          <g fill="${p.fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round">
            <path d="M13 38h21V24c0-8-5-14-12-16l-2 3-5 1-4 8 5 3 4-2c-1 5-7 7-7 17z"/>
            <circle cx="17.5" cy="17" r="1.4" fill="${p.detail}" stroke="none"/>
          </g>
        </svg>`;
      case "B":
        return `<svg viewBox="0 0 45 45" width="100%" height="100%">
          <g fill="${p.fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round">
            <circle cx="22.5" cy="8.5" r="2.5"/>
            <path d="M22.5 11.5c-6 5-7.5 12-4.5 18.5h9c3-6.5 1.5-13.5-4.5-18.5z"/>
            <rect x="13" y="33" width="19" height="5" rx="2"/>
          </g>
        </svg>`;
      case "R":
        return `<svg viewBox="0 0 45 45" width="100%" height="100%">
          <g fill="${p.fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round">
            <path d="M11 10h5v4h4v-4h5v4h4v-4h5v8H11z"/>
            <rect x="14" y="18" width="17" height="14"/>
            <rect x="11" y="32" width="23" height="6" rx="1.5"/>
          </g>
        </svg>`;
      case "Q":
        return `<svg viewBox="0 0 45 45" width="100%" height="100%">
          <g fill="${p.fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round">
            <path d="M8 15l7 11 7.5-14L30 26l7-11-3 18H11z"/>
            <rect x="11" y="33" width="23" height="5" rx="1.5"/>
            <circle cx="8" cy="13" r="2"/><circle cx="22.5" cy="10" r="2"/><circle cx="37" cy="13" r="2"/>
          </g>
        </svg>`;
      case "K":
        return `<svg viewBox="0 0 45 45" width="100%" height="100%">
          <g fill="${p.fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round">
            <path d="M22.5 7v8M18.5 10.5h8" stroke="${stroke}" stroke-linecap="round"/>
            <path d="M12 20c0-4 5-6 10.5-2 5.5-4 10.5-2 10.5 2 0 5-3.5 11-3.5 11h-14S12 25 12 20z"/>
            <rect x="12" y="33" width="21" height="5" rx="1.5"/>
          </g>
        </svg>`;
      default:
        return "";
    }
  }

  function renderStauntonSvg(pieceKey, pal) {
    const side = pieceKey[0];
    const type = pieceKey[1];
    const p = side === "W" ? pal.white : pal.black;
    const stroke = side === "B" && type === "K" ? p.kingStroke : p.stroke;

    switch (type) {
      case "N":
        return `<svg viewBox="0 0 45 45" width="100%" height="100%">
          <g fill="${p.fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/>
            <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3"/>
            <circle cx="15" cy="15.5" r="1.25" fill="${p.detail}" stroke="none"/>
          </g>
        </svg>`;
      case "P":
        return `<svg viewBox="0 0 45 45" width="100%" height="100%">
          <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03C15.41 27.09 11 31.58 11 39.5H34c0-7.92-4.41-12.41-7.41-13.47C28.06 24.84 29 23.03 29 21c0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="${p.fill}" stroke="${stroke}" stroke-width="1.6"/>
        </svg>`;
      case "B":
        return `<svg viewBox="0 0 45 45" width="100%" height="100%">
          <g fill="${p.fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"/>
            <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/>
            <circle cx="22.5" cy="8" r="2.5"/>
            <path d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5" stroke="${p.detail}"/>
          </g>
        </svg>`;
      case "R":
        return `<svg viewBox="0 0 45 45" width="100%" height="100%">
          <g fill="${p.fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 39h27v-3H9v3zM12.5 32l1.5-2.5h17l1.5 2.5h-20zM12 36v-4h21v4H12z"/>
            <path d="M14 29.5v-13h17v13H14z"/>
            <path d="M14 16.5L11 14h23l-3 2.5H14zM11 14V9h4v2h5V9h5v2h5V9h4v5H11z"/>
          </g>
        </svg>`;
      case "Q":
        return `<svg viewBox="0 0 45 45" width="100%" height="100%">
          <g fill="${p.fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="6" cy="12" r="2"/><circle cx="14" cy="9" r="2"/><circle cx="22.5" cy="8" r="2"/><circle cx="31" cy="9" r="2"/><circle cx="39" cy="12" r="2"/>
            <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5-7.5 11-3.5-14.5-4 13.5-3-13.5-3.5 14.5-7.5-11L9 26z"/>
            <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/>
          </g>
        </svg>`;
      case "K":
        return `<svg viewBox="0 0 45 45" width="100%" height="100%">
          <g fill="${p.fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22.5 11.63V6M20 8h5" stroke="${stroke}"/>
            <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"/>
            <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4v3.5-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10.5 5 10.5v7z"/>
          </g>
        </svg>`;
      default:
        return "";
    }
  }

  function getPieceSvg(pieceKey, styleId) {
    const pal = PIECE_STYLES[styleId] || PIECE_STYLES.classic;
    if (pal.id === "minimal") return renderMinimalSvg(pieceKey, pal);
    return renderStauntonSvg(pieceKey, pal);
  }

  function buildEndModalHtml(
    summary,
    pieceStyle,
    { primaryLabel = "Play Again", secondaryLabel = "View Board", comparison = null } = {}
  ) {
    const title = summary.won ? "Victory!" : "Defeat";
    const toneClass = summary.won ? "win" : "gameover";
    const stickerClass = summary.won ? "checkmate" : "blunder";
    const stickerText = summary.won ? "#" : "??";
    const modeTag = summary.practiceMode ? `${summary.modeName} · Practice` : summary.modeName;
    const captureOrder = ["P", "B", "R", "Q", "N", "K"];
    const names = KH.utils.PIECE_NAMES;

    const scoreClass = comparison?.scoreClass || "";
    const effClass = comparison?.effClass || "";
    const scoreHint = comparison?.scoreHint ? `<div class="end-stat-sub">${comparison.scoreHint}</div>` : "";
    const effHint = comparison?.effHint ? `<div class="end-stat-sub">${comparison.effHint}</div>` : "";

    const chipsHtml = captureOrder
      .filter(t => t !== "K" || (summary.capturedTypes[t] || 0) > 0)
      .map(t => {
        const count = summary.capturedTypes[t] || 0;
        return `<div class="end-cap-chip ${count === 0 ? "empty" : ""}" title="${names[t]} × ${count}">
          <span class="end-cap-icon">${getPieceSvg(`B${t}`, pieceStyle)}</span>
          <span class="end-cap-count">× ${count}</span>
        </div>`;
      })
      .join("");

    const ratings = summary.moveRatings || { good: 0, great: 0, brilliant: 0 };
    const ratingDefs = [
      { key: "good", symbol: "👍", label: "Good" },
      { key: "great", symbol: "!", label: "Great" },
      { key: "brilliant", symbol: "!!", label: "Brilliant" }
    ];
    const ratingsHtml = ratingDefs
      .map(r => {
        const count = ratings[r.key] || 0;
        return `<div class="end-cap-chip ${count === 0 ? "empty" : ""}" title="${r.label} × ${count}">
          <span class="end-rating-badge ${r.key}"><span>${r.symbol}</span></span>
          <span class="end-cap-count">× ${count}</span>
        </div>`;
      })
      .join("");

    return `
      <div class="end-modal-header ${toneClass}">
        <span class="end-modal-mode">${modeTag}</span>
        <div class="end-title-wrap">
          <h2 id="endModalTitle">${title}</h2>
          <span class="end-title-sticker ${stickerClass}" aria-hidden="true">${stickerText}</span>
        </div>
        <p class="end-modal-reason">${summary.reason}</p>
      </div>

      <div class="end-modal-stats">
        <div class="end-stat">
          <div class="end-stat-label">Score</div>
          <div class="end-stat-value ${scoreClass}">${summary.scoreDisplay}</div>
          ${scoreHint}
        </div>
        <div class="end-stat">
          <div class="end-stat-label">Time</div>
          <div class="end-stat-value">${summary.timeText}</div>
        </div>
        <div class="end-stat">
          <div class="end-stat-label">Moves</div>
          <div class="end-stat-value">${summary.moves}</div>
        </div>
        <div class="end-stat">
          <div class="end-stat-label">Efficiency</div>
          <div class="end-stat-value ${effClass}">${summary.effText}</div>
          ${effHint}
        </div>
      </div>

      <div class="end-modal-captures">
        <div class="end-cap-title">Captures · Total ${summary.totalCaptures}</div>
        <div class="end-cap-grid">${chipsHtml}</div>
      </div>

      <div class="end-modal-captures">
        <div class="end-cap-title">Cascades</div>
        <div class="end-cap-grid">${ratingsHtml}</div>
      </div>

      <div class="end-modal-actions">
        <button id="endModalPrimaryBtn" class="end-btn-primary" type="button">${primaryLabel}</button>
        <button id="endModalCloseBtn" type="button">${secondaryLabel}</button>
        <button id="endModalStatsBtn" type="button">Statistics</button>
        <span class="publish-wrap" tabindex="0">
          <button id="endModalPublishBtn" class="end-btn-publish" type="button" aria-disabled="true">Publish!</button>
          <span class="publish-tooltip" role="tooltip">Make an account Bozo!</span>
        </span>
      </div>
    `;
  }

  function buildStatsModalHtml(modeName, avg) {
    const hasGames = avg.games > 0;
    const winPct = hasGames ? `${((avg.wins / avg.games) * 100).toFixed(1)}%` : "0.0%";
    const lossPct = hasGames ? `${((avg.losses / avg.games) * 100).toFixed(1)}%` : "0.0%";

    return `
      <div class="end-modal-header stats-header">
        <div class="stats-top-row">
          <h2 id="statsModalTitle" class="stats-title">Statistics</h2>
          <div id="statsModeDropdown" class="mode-dropdown" aria-label="Statistics Mode"></div>
        </div>
        <p class="end-modal-reason">${hasGames ? `${modeName} · Lifetime non-practice runs` : `No completed ${modeName} games yet`}</p>
      </div>

      <div class="end-modal-stats stats-grid">
        <div class="end-stat stats-span-2">
          <div class="end-stat-label">Total Games Played</div>
          <div class="end-stat-value">${avg.games}</div>
        </div>
        <div class="end-stat">
          <div class="end-stat-label">Wins</div>
          <div class="end-stat-value better">${avg.wins}</div>
          <div class="end-stat-sub">${winPct}</div>
        </div>
        <div class="end-stat">
          <div class="end-stat-label">Losses</div>
          <div class="end-stat-value worse">${avg.losses}</div>
          <div class="end-stat-sub">${lossPct}</div>
        </div>
        <div class="end-stat">
          <div class="end-stat-label">Average Score</div>
          <div class="end-stat-value">${hasGames ? avg.avgScore.toFixed(1) : "—"}</div>
        </div>
        <div class="end-stat">
          <div class="end-stat-label">Average Efficiency</div>
          <div class="end-stat-value">${hasGames ? `${avg.avgEff.toFixed(1)}%` : "—"}</div>
        </div>
        <div class="end-stat">
          <div class="end-stat-label">Average Moves</div>
          <div class="end-stat-value">${hasGames ? avg.avgMoves.toFixed(1) : "—"}</div>
        </div>
        <div class="end-stat">
          <div class="end-stat-label">Total Brilliant Moves</div>
          <div class="end-stat-value">${avg.totalBrilliant}</div>
        </div>
      </div>

      <div class="end-modal-actions stats-actions">
        <button id="statsModalCloseBtn" class="end-btn-primary" type="button">Close</button>
      </div>
    `;
  }

  const openDropdownClosers = new Set();

  function closeAllCustomSelects(exceptClose = null) {
    for (const closeFn of openDropdownClosers) {
      if (closeFn !== exceptClose) closeFn();
    }
  }

  function createCustomSelect({ rootEl, options, value, onChange }) {
    rootEl.classList.add("custom-select");
    rootEl.innerHTML = `
      <button class="custom-select-btn" type="button" aria-haspopup="listbox" aria-expanded="false">
        <span class="custom-select-label"></span>
        <span class="custom-select-caret">▾</span>
      </button>
      <div class="custom-select-menu" role="listbox" hidden></div>
    `;

    const btnEl = rootEl.querySelector(".custom-select-btn");
    const labelEl = rootEl.querySelector(".custom-select-label");
    const menuEl = rootEl.querySelector(".custom-select-menu");

    let currentOptions = options || [];
    let currentValue = value;

    function close() {
      menuEl.hidden = true;
      btnEl.setAttribute("aria-expanded", "false");
    }

    openDropdownClosers.add(close);

    function renderOptions() {
      const selectedOpt = currentOptions.find(o => o.value === currentValue) || currentOptions[0];
      if (selectedOpt) {
        currentValue = selectedOpt.value;
        labelEl.textContent = selectedOpt.label;
      }
      menuEl.innerHTML = currentOptions
        .map(o => `<button class="dropdown-option ${o.value === currentValue ? "selected" : ""}" type="button" role="option" data-value="${o.value}">${o.label}</button>`)
        .join("");

      menuEl.querySelectorAll(".dropdown-option").forEach(optBtn => {
        optBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const newVal = optBtn.dataset.value;
          close();
          if (newVal !== currentValue) {
            currentValue = newVal;
            renderOptions();
            onChange(newVal);
          }
        });
      });
    }

    btnEl.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = menuEl.hidden;
      closeAllCustomSelects(close);
      menuEl.hidden = !willOpen;
      btnEl.setAttribute("aria-expanded", String(willOpen));
    });

    renderOptions();

    return {
      getValue() {
        return currentValue;
      },
      setValue(val) {
        currentValue = val;
        renderOptions();
      },
      setOptions(opts, val) {
        currentOptions = opts;
        if (val !== undefined) currentValue = val;
        renderOptions();
      },
      close
    };
  }

  let audioHooksAttached = false;

  function attachUiAudioHooks() {
    if (audioHooksAttached) return;
    audioHooksAttached = true;

    let lastHoverTarget = null;
    const hoverSelector = "button:not(:disabled), .custom-select-btn:not(:disabled), .dropdown-option, .dbg-check, input[type='range']";
    const clickSelector = "button:not(:disabled), .custom-select-btn:not(:disabled), .dropdown-option, .dbg-check, .launch-gate";

    document.addEventListener("pointerover", (e) => {
      if (e.pointerType === "touch") return;
      const target = e.target.closest?.(hoverSelector) || null;
      if (!target) {
        lastHoverTarget = null;
        return;
      }
      if (target !== lastHoverTarget) {
        lastHoverTarget = target;
        KH.audio.play("hover");
      }
    }, true);

    document.addEventListener("pointerout", (e) => {
      if (!lastHoverTarget) return;
      const related = e.relatedTarget?.closest?.(hoverSelector) || null;
      if (!related) {
        lastHoverTarget = null;
      }
    }, true);

    document.addEventListener("mouseleave", () => {
      lastHoverTarget = null;
    });

    document.addEventListener("pointerdown", (e) => {
      if (e.target.closest?.("input[type='range']")) {
        KH.audio.unlockFromGesture();
        KH.audio.play("click");
      }
    }, true);

    document.addEventListener("click", (e) => {
      const clickable = e.target.closest?.(clickSelector);
      if (!clickable) return;
      if (clickable.classList.contains("palette-piece-btn")) return;
      if (clickable.tagName === "LABEL" && e.target.tagName !== "INPUT") return;
      KH.audio.unlockFromGesture();
      KH.audio.play("click");
    }, true);

    document.addEventListener("click", () => {
      closeAllCustomSelects();
    });
  }

  KH.graphics = {
    BOARD_STYLES,
    PIECE_STYLES,
    applyBoardStyle,
    applyPieceStyle,
    getPieceSvg,
    buildEndModalHtml,
    buildStatsModalHtml,
    createCustomSelect,
    closeAllCustomSelects,
    attachUiAudioHooks
  };
})();