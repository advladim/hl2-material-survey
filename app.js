(() => {
  "use strict";

  const state = {
    catalog: null,
    sessionId: "",
    demographics: {},
    pairs: [],
    currentIndex: 0,
    pairStartTime: 0,
    answers: [],
    locked: false,
  };

  // DOM Elements
  const screens = {
    intro: document.getElementById("screen-intro"),
    compare: document.getElementById("screen-compare"),
    finish: document.getElementById("screen-finish"),
    thanks: document.getElementById("screen-thanks"),
  };

  const demoForm = document.getElementById("demo-form");
  const demoBanner = document.getElementById("demo-banner");
  const btnBack = document.getElementById("btn-back");
  const progressText = document.getElementById("progress-text");
  const progressFill = document.getElementById("progress-fill");
  const cardLeft = document.getElementById("card-left");
  const cardRight = document.getElementById("card-right");
  const imgLeft = document.getElementById("img-left");
  const imgRight = document.getElementById("img-right");
  const commentsInput = document.getElementById("comments");
  const btnBackFromFinish = document.getElementById("btn-back-from-finish");
  const btnSubmit = document.getElementById("btn-submit");
  const submitStatus = document.getElementById("submit-status");
  const thanksMsg = document.getElementById("thanks-msg");
  const backupWrap = document.getElementById("backup-wrap");
  const btnDownloadCsv = document.getElementById("btn-download-csv");

  const zoomModal = document.getElementById("zoom-modal");
  const zoomTitle = document.getElementById("zoom-title");
  const zoomImg = document.getElementById("zoom-img");
  const btnCloseZoom = document.getElementById("btn-close-zoom");

  // Utilities
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const STORAGE_ANON_ID = "hl2_survey_anon_id";
  const STORAGE_SUBMITTED = "hl2_survey_submitted";
  const STORAGE_RUN_COUNT = "hl2_survey_run_count";

  function safeStorageGet(key) {
    try { return window.localStorage.getItem(key); } catch (_) { return null; }
  }

  function safeStorageSet(key, val) {
    try { window.localStorage.setItem(key, val); } catch (_) {}
  }

  function safeStorageRemove(key) {
    try { window.localStorage.removeItem(key); } catch (_) {}
  }

  function randomShortId() {
    if (window.crypto && crypto.getRandomValues) {
      const bytes = new Uint8Array(6);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
    return Math.random().toString(16).slice(2, 14).padEnd(12, "0");
  }

  // Persistent anonymous browser ID (stays the same across visits on this browser)
  function getOrCreateAnonId() {
    let id = safeStorageGet(STORAGE_ANON_ID);
    if (!id) {
      id = "anon-" + randomShortId();
      safeStorageSet(STORAGE_ANON_ID, id);
    }
    return id;
  }

  function makeSessionId() {
    const anonId = getOrCreateAnonId();
    const prevRuns = parseInt(safeStorageGet(STORAGE_RUN_COUNT) || "0", 10) || 0;
    return prevRuns === 0 ? anonId : `${anonId}_r${prevRuns + 1}`;
  }

  function showScreen(name) {
    Object.values(screens).forEach((el) => el.classList.remove("active"));
    screens[name].classList.add("active");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // Build a mathematically balanced 30-pair session for this respondent:
  // - 28 core pairs: exact category stratification (28 distinct materials),
  //   base 24 balanced pairs (4x each of 6 unordered pairs, 2L/2R) + 4 extra pairs
  //   forming a random directed 4-cycle over A/B/C/D -> EXACT 7 Left / 7 Right per pipeline!
  // - 2 hidden flipped consistency checks placed >= 10 pairs after originals -> 30 total
  function generateSessionPairs(catalog) {
    const byCat = {};
    for (const m of catalog.materials) {
      if (!byCat[m.cat]) byCat[m.cat] = [];
      byCat[m.cat].push(m);
    }

    // 1. Stratified sample of distinct materials (28)
    const chosenMats = [];
    for (const [cat, quota] of Object.entries(catalog.category_quota)) {
      const pool = shuffle(byCat[cat] || []);
      chosenMats.push(...pool.slice(0, quota));
    }
    const shuffledMats = shuffle(chosenMats);

    // 2. Exact balanced directed pipeline pairs
    const codes = catalog.codes; // ["A", "B", "C", "D"]
    const directedPairs = [];
    for (let i = 0; i < codes.length; i++) {
      for (let j = i + 1; j < codes.length; j++) {
        directedPairs.push([codes[i], codes[j]]);
        directedPairs.push([codes[i], codes[j]]);
        directedPairs.push([codes[j], codes[i]]);
        directedPairs.push([codes[j], codes[i]]);
      }
    }
    // Add random directed 4-cycle(s) if core count > 24 (preserves exact 50/50 L/R per pipeline)
    while (directedPairs.length < shuffledMats.length) {
      const perm = shuffle(codes);
      for (let k = 0; k < perm.length && directedPairs.length < shuffledMats.length; k++) {
        directedPairs.push([perm[k], perm[(k + 1) % perm.length]]);
      }
    }
    const shuffledPairs = shuffle(directedPairs);

    const imgVer = catalog.version || 2;
    const core = shuffledMats.map((mat, idx) => {
      const [leftCode, rightCode] = shuffledPairs[idx];
      return {
        pairIndex: idx + 1,
        materialCode: mat.id,
        category: mat.cat,
        leftCode,
        rightCode,
        leftImg: `images/${mat.id}_${leftCode}.jpg?v=${imgVer}`,
        rightImg: `images/${mat.id}_${rightCode}.jpg?v=${imgVer}`,
        isConsistencyCheck: false,
        consistencyOf: "",
      };
    });

    // 3. Pick 2 originals from first 10 pairs (distinct categories & pipeline pairs)
    const candidates = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const picked = [];
    const seenCats = new Set();
    const seenPairs = new Set();
    for (const idx of candidates) {
      const p = core[idx];
      const key = [p.leftCode, p.rightCode].sort().join("-");
      if (!seenCats.has(p.category) && !seenPairs.has(key)) {
        picked.push(p);
        seenCats.add(p.category);
        seenPairs.add(key);
      }
      if (picked.length === (catalog.consistency_checks || 2)) break;
    }

    const full = core.slice();
    const insertPositions = [Math.max(18, full.length - 7), full.length - 1];
    picked.forEach((orig, k) => {
      const flipped = {
        pairIndex: 0,
        materialCode: orig.materialCode,
        category: orig.category,
        leftCode: orig.rightCode,
        rightCode: orig.leftCode,
        leftImg: orig.rightImg,
        rightImg: orig.leftImg,
        isConsistencyCheck: true,
        consistencyOf: `${orig.materialCode}:${[orig.leftCode, orig.rightCode].sort().join("-")}`,
      };
      full.splice(insertPositions[k], 0, flipped);
    });

    // Renumber sequentially 1..30
    full.forEach((p, idx) => {
      p.pairIndex = idx + 1;
    });
    return full;
  }

  function preloadPair(idx) {
    if (idx < 0 || idx >= state.pairs.length) return;
    const p = state.pairs[idx];
    const i1 = new Image();
    const i2 = new Image();
    i1.src = p.leftImg;
    i2.src = p.rightImg;
  }

  function renderCurrentPair() {
    const total = state.pairs.length;
    const p = state.pairs[state.currentIndex];
    progressText.textContent = `Question ${state.currentIndex + 1} of ${total}`;
    progressFill.style.width = `${(state.currentIndex / total) * 100}%`;
    btnBack.disabled = state.currentIndex === 0;

    cardLeft.classList.remove("picked");
    cardRight.classList.remove("picked");
    if (state.answers[state.currentIndex]) {
      if (state.answers[state.currentIndex].picked_side === "A") cardLeft.classList.add("picked");
      if (state.answers[state.currentIndex].picked_side === "B") cardRight.classList.add("picked");
    }

    imgLeft.src = p.leftImg;
    imgRight.src = p.rightImg;

    // Preload next 2 pairs for instant transitions
    preloadPair(state.currentIndex + 1);
    preloadPair(state.currentIndex + 2);

    state.pairStartTime = performance.now();
    state.locked = false;
  }

  function recordChoice(side) {
    if (state.locked) return;
    state.locked = true;

    const p = state.pairs[state.currentIndex];
    const rtMs = Math.round(performance.now() - state.pairStartTime);
    const winnerCode = side === "A" ? p.leftCode : p.rightCode;
    const loserCode = side === "A" ? p.rightCode : p.leftCode;

    state.answers[state.currentIndex] = {
      pair_index: p.pairIndex,
      material_code: p.materialCode,
      category: p.category,
      left_code: p.leftCode,
      right_code: p.rightCode,
      picked_side: side,
      winner_code: winnerCode,
      loser_code: loserCode,
      is_consistency_check: p.isConsistencyCheck,
      consistency_of: p.consistencyOf,
      reaction_ms: rtMs,
    };

    const card = side === "A" ? cardLeft : cardRight;
    card.classList.add("picked");

    setTimeout(() => {
      if (state.currentIndex + 1 < state.pairs.length) {
        state.currentIndex += 1;
        renderCurrentPair();
      } else {
        progressFill.style.width = "100%";
        showScreen("finish");
      }
    }, 150);
  }

  // Zoom Modal
  function openZoom(side) {
    const p = state.pairs[state.currentIndex];
    zoomTitle.textContent = side === "left" ? "Material A (Left)" : "Material B (Right)";
    zoomImg.src = side === "left" ? p.leftImg : p.rightImg;
    zoomModal.classList.remove("hidden");
  }

  function closeZoom() {
    zoomModal.classList.add("hidden");
  }

  // Build CSV string (compatible with analyze_results.py)
  function buildCsvFromPayload(payload) {
    const headers = [
      "timestamp",
      "session_id",
      "art_knowledge",
      "gaming_freq",
      "display_type",
      "pair_index",
      "material_code",
      "category",
      "left_code",
      "right_code",
      "picked_side",
      "winner_code",
      "loser_code",
      "is_consistency_check",
      "consistency_of",
      "reaction_ms",
      "comments",
    ];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [headers.join(",")];
    for (const a of payload.votes) {
      rows.push(
        [
          payload.timestamp,
          payload.session_id,
          payload.demographics.art_knowledge,
          payload.demographics.gaming_freq,
          payload.demographics.display_type,
          a.pair_index,
          a.material_code,
          a.category,
          a.left_code,
          a.right_code,
          a.picked_side,
          a.winner_code,
          a.loser_code,
          a.is_consistency_check,
          a.consistency_of,
          a.reaction_ms,
          payload.comments,
        ]
          .map(esc)
          .join(",")
      );
    }
    return rows.join("\n");
  }

  async function submitSurvey() {
    btnSubmit.disabled = true;
    submitStatus.textContent = "Submitting responses…";

    const payload = {
      survey_version: (window.SURVEY_CONFIG && window.SURVEY_CONFIG.SURVEY_VERSION) || "hl2-web-v1",
      timestamp: new Date().toISOString(),
      session_id: state.sessionId,
      demographics: state.demographics,
      comments: commentsInput.value.trim(),
      votes: state.answers,
    };

    const submitUrl = (window.SURVEY_CONFIG && window.SURVEY_CONFIG.SUBMIT_URL || "").trim();

    if (!submitUrl) {
      // Demo mode (no Google Apps Script URL configured yet)
      thanksMsg.textContent = "Survey finished in Demo Mode (no Google Sheet URL configured in config.js yet).";
      backupWrap.classList.remove("hidden");
      btnDownloadCsv.onclick = () => {
        const blob = new Blob([buildCsvFromPayload(payload)], { type: "text/csv;charset=utf-8" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `hl2_survey_${state.sessionId.slice(0, 8)}.csv`;
        a.click();
      };
      showScreen("thanks");
      return;
    }

    try {
      // Google Apps Script Web App accepts text/plain with no-cors cleanly (no CORS preflight failure)
      await fetch(submitUrl, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
      });
      const prevRuns = parseInt(safeStorageGet(STORAGE_RUN_COUNT) || "0", 10) || 0;
      safeStorageSet(STORAGE_RUN_COUNT, String(prevRuns + 1));
      safeStorageSet(STORAGE_SUBMITTED, new Date().toISOString());
      showScreen("thanks");
    } catch (err) {
      console.error("Submission error:", err);
      submitStatus.textContent = "Network error — please try again, or click below to download a backup file.";
      btnSubmit.disabled = false;
      backupWrap.classList.remove("hidden");
      btnDownloadCsv.onclick = () => {
        const blob = new Blob([buildCsvFromPayload(payload)], { type: "text/csv;charset=utf-8" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `hl2_survey_backup_${state.sessionId.slice(0, 8)}.csv`;
        a.click();
      };
    }
  }

  // Event Listeners
  demoForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!state.catalog) return;
    const artEl = demoForm.querySelector('input[name="art_knowledge"]:checked');
    const gameEl = demoForm.querySelector('input[name="gaming_freq"]:checked');
    const dispEl = demoForm.querySelector('input[name="display_type"]:checked');
    if (!artEl || !gameEl || !dispEl) return;

    state.sessionId = makeSessionId();
    state.demographics = {
      art_knowledge: artEl.value,
      gaming_freq: gameEl.value,
      display_type: dispEl.value,
    };
    state.pairs = generateSessionPairs(state.catalog);
    state.answers = new Array(state.pairs.length);
    state.currentIndex = 0;
    showScreen("compare");
    renderCurrentPair();
  });

  cardLeft.addEventListener("click", (e) => {
    if (e.target.closest(".link-zoom")) return;
    recordChoice("A");
  });

  cardRight.addEventListener("click", (e) => {
    if (e.target.closest(".link-zoom")) return;
    recordChoice("B");
  });

  document.querySelectorAll(".link-zoom").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openZoom(btn.dataset.side);
    });
  });

  btnCloseZoom.addEventListener("click", closeZoom);
  zoomModal.addEventListener("click", (e) => {
    if (e.target === zoomModal) closeZoom();
  });

  btnBack.addEventListener("click", () => {
    if (state.currentIndex > 0) {
      state.currentIndex -= 1;
      renderCurrentPair();
    }
  });

  btnBackFromFinish.addEventListener("click", () => {
    showScreen("compare");
    renderCurrentPair();
  });

  btnSubmit.addEventListener("click", submitSurvey);

  document.addEventListener("keydown", (e) => {
    if (!zoomModal.classList.contains("hidden")) {
      if (e.key === "Escape") closeZoom();
      return;
    }
    if (!screens.compare.classList.contains("active")) return;
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
      e.preventDefault();
      recordChoice("A");
    } else if (e.key === "ArrowRight" || e.key === "b" || e.key === "B") {
      e.preventDefault();
      recordChoice("B");
    }
  });

  // Init
  async function init() {
    // Allow developer reset via ?reset=1 for local testing
    const params = new URLSearchParams(window.location.search);
    if (params.get("reset") === "1") {
      safeStorageRemove(STORAGE_SUBMITTED);
    }

    // Ensure anonymous ID is initialized for this browser
    getOrCreateAnonId();

    // Prevent accidental repeat submissions from the same browser
    if (safeStorageGet(STORAGE_SUBMITTED) && window.SURVEY_CONFIG && window.SURVEY_CONFIG.SUBMIT_URL) {
      thanksMsg.textContent =
        "You have already completed this survey from this browser. Thank you for participating in this graduation research!";
      showScreen("thanks");
      return;
    }

    if (!window.SURVEY_CONFIG || !window.SURVEY_CONFIG.SUBMIT_URL) {
      demoBanner.classList.remove("hidden");
    }
    try {
      const res = await fetch("materials.json?v=2", { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.catalog = await res.json();
    } catch (err) {
      console.error("Failed to load materials.json", err);
      demoBanner.textContent = "Error loading materials.json — serve via a local web server or GitHub Pages.";
      demoBanner.classList.remove("hidden");
    }
  }

  init();
})();
