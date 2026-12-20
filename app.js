(() => {
  "use strict";

  const state = {
    catalog: null,
    sessionId: "",
    source: "NETWORK",
    isProlific: false,
    isProlificPreview: false,
    prolificPid: "",
    studyId: "",
    prolificSessionId: "",
    demographics: {},
    pairs: [],
    currentIndex: 0,
    surveyStartTime: 0,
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
  const introDesc = document.getElementById("intro-desc");
  const privacyText = document.getElementById("privacy-text");
  const finishDesc = document.getElementById("finish-desc");
  const btnBack = document.getElementById("btn-back");
  const progressText = document.getElementById("progress-text");
  const progressFill = document.getElementById("progress-fill");
  const questionTitle = document.getElementById("question-title");
  const cardLeft = document.getElementById("card-left");
  const cardRight = document.getElementById("card-right");
  const imgLeft = document.getElementById("img-left");
  const imgRight = document.getElementById("img-right");
  const imcTileLeft = document.getElementById("imc-tile-left");
  const imcTileRight = document.getElementById("imc-tile-right");
  const labelLeftTop = document.getElementById("label-left-top");
  const labelRightTop = document.getElementById("label-right-top");
  const labelLeftBottom = document.getElementById("label-left-bottom");
  const labelRightBottom = document.getElementById("label-right-bottom");
  const zoomLinks = document.querySelectorAll(".link-zoom");
  const commentsInput = document.getElementById("comments");
  const btnBackFromFinish = document.getElementById("btn-back-from-finish");
  const btnSubmit = document.getElementById("btn-submit");
  const submitStatus = document.getElementById("submit-status");
  const thanksMsg = document.getElementById("thanks-msg");
  const backupWrap = document.getElementById("backup-wrap");
  const btnDownloadCsv = document.getElementById("btn-download-csv");

  const prolificBox = document.getElementById("prolific-complete-box");
  const prolificRedirectNote = document.getElementById("prolific-redirect-note");
  const prolificCodeRow = document.getElementById("prolific-code-row");
  const prolificCodeValue = document.getElementById("prolific-code-value");
  const btnCopyCode = document.getElementById("btn-copy-code");
  const btnProlificReturn = document.getElementById("btn-prolific-return");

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

  function getOrCreateAnonId() {
    let id = safeStorageGet(STORAGE_ANON_ID);
    if (!id) {
      id = "anon-" + randomShortId();
      safeStorageSet(STORAGE_ANON_ID, id);
    }
    return id;
  }

  function getSubmittedKey() {
    if (state.isProlific) {
      return `hl2_prolific_done_${state.studyId || "study"}_${state.prolificPid}`;
    }
    return STORAGE_SUBMITTED;
  }

  function makeSessionId() {
    if (state.isProlific) {
      return state.prolificSessionId
        ? `prolific-${state.prolificSessionId}`
        : `prolific-${state.prolificPid}-${randomShortId().slice(0, 6)}`;
    }
    const anonId = getOrCreateAnonId();
    const prevRuns = parseInt(safeStorageGet(STORAGE_RUN_COUNT) || "0", 10) || 0;
    return prevRuns === 0 ? anonId : `${anonId}_r${prevRuns + 1}`;
  }

  function showScreen(name) {
    Object.values(screens).forEach((el) => el.classList.remove("active"));
    screens[name].classList.add("active");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // Build a mathematically balanced 30-pair session for every respondent:
  // - 28 core pairs: exact category stratification (28 distinct materials),
  //   base 24 balanced pairs + random directed 4-cycle -> EXACT 7 Left / 7 Right per pipeline
  // - 2 hidden flipped consistency checks -> 30 real material pairs total
  // - For Prolific users (when ENABLE_PROLIFIC_IMCS is true): +2 explicit Prolific-compliant
  //   Instructional Manipulation Checks (logged in Respondents only, never polluting Votes)
  function generateSessionPairs(catalog) {
    const byCat = {};
    for (const m of catalog.materials) {
      if (!byCat[m.cat]) byCat[m.cat] = [];
      byCat[m.cat].push(m);
    }

    // 1. Stratified sample of 28 distinct materials
    const chosenMats = [];
    const chosenIds = new Set();
    for (const [cat, quota] of Object.entries(catalog.category_quota)) {
      const pool = shuffle(byCat[cat] || []);
      const pickedSlice = pool.slice(0, quota);
      pickedSlice.forEach((m) => chosenIds.add(m.id));
      chosenMats.push(...pickedSlice);
    }
    const shuffledMats = shuffle(chosenMats);

    // 2. Exact balanced directed pipeline pairs (7 Left / 7 Right per pipeline)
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
        isImc: false,
        expectedSide: "",
        promptHtml: "",
      };
    });

    // 3. Pick 2 originals from first 10 pairs for hidden flipped consistency checks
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
        isImc: false,
        expectedSide: "",
        promptHtml: "",
      };
      full.splice(insertPositions[k], 0, flipped);
    });

    // Renumber real material pairs 1..30
    full.forEach((p, idx) => {
      p.pairIndex = idx + 1;
    });

    // 4. For Prolific users, insert 2 unambiguous Instructional Manipulation Checks (IMCs)
    //    using unused materials so they never overlap with core pairs or pollute Votes.
    const enableImcs = Boolean(
      state.isProlific && window.SURVEY_CONFIG && window.SURVEY_CONFIG.ENABLE_PROLIFIC_IMCS
    );
    if (enableImcs) {
      const unused = shuffle(catalog.materials.filter((m) => !chosenIds.has(m.id)));
      const imcMat1 = unused[0] || catalog.materials[0];
      const imcMat2 = unused[1] || catalog.materials[1];

      const imc1 = {
        pairIndex: 0,
        materialCode: imcMat1.id,
        category: imcMat1.cat,
        leftCode: "A",
        rightCode: "B",
        leftImg: `images/${imcMat1.id}_A.jpg?v=${imgVer}`,
        rightImg: `images/${imcMat1.id}_B.jpg?v=${imgVer}`,
        isConsistencyCheck: false,
        consistencyOf: "",
        isImc: true,
        expectedSide: "A",
        promptHtml:
          'Attention Check: To confirm you are paying attention, please select <strong>Option A (Left)</strong> below. <span class="req">*</span>',
      };
      const imc2 = {
        pairIndex: 0,
        materialCode: imcMat2.id,
        category: imcMat2.cat,
        leftCode: "C",
        rightCode: "D",
        leftImg: `images/${imcMat2.id}_C.jpg?v=${imgVer}`,
        rightImg: `images/${imcMat2.id}_D.jpg?v=${imgVer}`,
        isConsistencyCheck: false,
        consistencyOf: "",
        isImc: true,
        expectedSide: "B",
        promptHtml:
          'Attention Check: To confirm you are paying attention, please select <strong>Option B (Right)</strong> below. <span class="req">*</span>',
      };
      // Insert around Question 10 and Question 23 (out of 32 total steps)
      full.splice(9, 0, imc1);
      full.splice(22, 0, imc2);
    }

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

    const leftBox = imgLeft.parentElement;
    const rightBox = imgRight.parentElement;

    if (p.isImc) {
      questionTitle.innerHTML = p.promptHtml;
      questionTitle.classList.add("imc-prompt");
      imgLeft.classList.add("hidden");
      imgRight.classList.add("hidden");
      imcTileLeft.classList.remove("hidden");
      imcTileRight.classList.remove("hidden");
      leftBox.classList.add("imc-mode");
      rightBox.classList.add("imc-mode");
      zoomLinks.forEach((z) => z.classList.add("hidden"));
      labelLeftTop.textContent = "Option A";
      labelRightTop.textContent = "Option B";
      labelLeftBottom.textContent = "Option A (Left)";
      labelRightBottom.textContent = "Option B (Right)";
    } else {
      questionTitle.innerHTML = 'Which material looks more realistic? <span class="req">*</span>';
      questionTitle.classList.remove("imc-prompt");
      imgLeft.classList.remove("hidden");
      imgRight.classList.remove("hidden");
      imcTileLeft.classList.add("hidden");
      imcTileRight.classList.add("hidden");
      leftBox.classList.remove("imc-mode");
      rightBox.classList.remove("imc-mode");
      zoomLinks.forEach((z) => z.classList.remove("hidden"));
      labelLeftTop.textContent = "Material A";
      labelRightTop.textContent = "Material B";
      labelLeftBottom.textContent = "Material A (Left)";
      labelRightBottom.textContent = "Material B (Right)";
      imgLeft.src = p.leftImg;
      imgRight.src = p.rightImg;
    }

    cardLeft.classList.remove("picked");
    cardRight.classList.remove("picked");
    if (state.answers[state.currentIndex]) {
      if (state.answers[state.currentIndex].picked_side === "A") cardLeft.classList.add("picked");
      if (state.answers[state.currentIndex].picked_side === "B") cardRight.classList.add("picked");
    }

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
      is_imc: p.isImc,
      imc_correct: p.isImc ? side === p.expectedSide : null,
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
      "source",
      "prolific_pid",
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
          payload.source,
          payload.prolific_pid,
        ]
          .map(esc)
          .join(",")
      );
    }
    return rows.join("\n");
  }

  function showProlificCompletion() {
    if (!state.isProlific) return;
    prolificBox.classList.remove("hidden");

    const code = ((window.SURVEY_CONFIG && window.SURVEY_CONFIG.PROLIFIC_COMPLETION_CODE) || "").trim();
    if (!code) {
      prolificRedirectNote.textContent =
        "Your responses have been recorded. (Note to researcher: paste your Prolific Completion Code into config.js before publishing this study on Prolific.)";
      return;
    }

    const redirectUrl = `https://app.prolific.com/submissions/complete?cc=${encodeURIComponent(code)}`;
    prolificCodeValue.textContent = code;
    prolificCodeRow.classList.remove("hidden");
    btnProlificReturn.href = redirectUrl;
    btnProlificReturn.classList.remove("hidden");

    btnCopyCode.onclick = () => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(() => {
          btnCopyCode.textContent = "Copied!";
          setTimeout(() => { btnCopyCode.textContent = "Copy"; }, 1800);
        }).catch(() => {});
      }
    };

    let secs = Number((window.SURVEY_CONFIG && window.SURVEY_CONFIG.PROLIFIC_AUTO_REDIRECT_SECONDS) ?? 3);
    if (secs <= 0 || Number.isNaN(secs)) {
      prolificRedirectNote.textContent = "Click the button below to return to Prolific and register your completion.";
      return;
    }

    prolificRedirectNote.textContent = `Redirecting you back to Prolific in ${secs} seconds to register your completion…`;
    const timer = setInterval(() => {
      secs -= 1;
      if (secs <= 0) {
        clearInterval(timer);
        prolificRedirectNote.textContent = "Redirecting to Prolific now… If nothing happens, click the button below.";
        window.location.href = redirectUrl;
      } else {
        prolificRedirectNote.textContent = `Redirecting you back to Prolific in ${secs} second${secs === 1 ? "" : "s"} to register your completion…`;
      }
    }, 1000);
  }

  async function submitSurvey() {
    btnSubmit.disabled = true;
    submitStatus.textContent = "Submitting responses…";

    const realVotes = state.answers.filter((a) => a && !a.is_imc);
    const imcAnswers = state.answers.filter((a) => a && a.is_imc);
    const imcPassedStr =
      imcAnswers.length > 0
        ? `${imcAnswers.filter((a) => a.imc_correct).length}/${imcAnswers.length}`
        : "";
    const totalDurationSec = Math.max(1, Math.round((performance.now() - state.surveyStartTime) / 1000));

    const payload = {
      survey_version: (window.SURVEY_CONFIG && window.SURVEY_CONFIG.SURVEY_VERSION) || "hl2-web-v2",
      timestamp: new Date().toISOString(),
      session_id: state.sessionId,
      source: state.source,
      prolific_pid: state.prolificPid,
      study_id: state.studyId,
      prolific_session_id: state.prolificSessionId,
      total_duration_s: totalDurationSec,
      imc_passed: imcPassedStr,
      demographics: state.demographics,
      comments: commentsInput.value.trim(),
      votes: realVotes,
    };

    const submitUrl = ((window.SURVEY_CONFIG && window.SURVEY_CONFIG.SUBMIT_URL) || "").trim();

    if (!submitUrl) {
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
      showProlificCompletion();
      return;
    }

    try {
      await fetch(submitUrl, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
      });
      if (!state.isProlific) {
        const prevRuns = parseInt(safeStorageGet(STORAGE_RUN_COUNT) || "0", 10) || 0;
        safeStorageSet(STORAGE_RUN_COUNT, String(prevRuns + 1));
      }
      if (!state.isProlificPreview) {
        safeStorageSet(getSubmittedKey(), new Date().toISOString());
      }
      showScreen("thanks");
      showProlificCompletion();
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
    const consentEl = document.getElementById("consent-check");
    if (!artEl || !gameEl || !dispEl || (consentEl && !consentEl.checked)) return;

    state.sessionId = makeSessionId();
    state.demographics = {
      art_knowledge: artEl.value,
      gaming_freq: gameEl.value,
      display_type: dispEl.value,
    };
    state.pairs = generateSessionPairs(state.catalog);
    state.answers = new Array(state.pairs.length);
    state.currentIndex = 0;
    state.surveyStartTime = performance.now();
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
    const params = new URLSearchParams(window.location.search);

    // Parse Prolific URL parameters if present
    const rawPid = (params.get("PROLIFIC_PID") || "").trim();
    const rawStudy = (params.get("STUDY_ID") || "").trim();
    const rawSess = (params.get("SESSION_ID") || "").trim();
    const customSrc = (params.get("src") || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");

    if (rawPid) {
      state.isProlific = true;
      state.prolificPid = rawPid;
      state.studyId = rawStudy;
      state.prolificSessionId = rawSess;
      state.source = "PROLIFIC";
      state.isProlificPreview =
        rawPid.includes("{{") || rawPid.toUpperCase().includes("PREVIEW") || rawPid.toUpperCase().startsWith("TEST_");

      // Update copy dynamically for Prolific participants
      if (privacyText) {
        privacyText.innerHTML =
          "<strong>Privacy &amp; Prolific ID:</strong> Your Prolific ID is recorded solely to verify completion and approve your reward, and will be removed prior to any publication. No name, email, or IP address is collected.";
      }
      if (window.SURVEY_CONFIG && window.SURVEY_CONFIG.ENABLE_PROLIFIC_IMCS) {
        if (introDesc) {
          introDesc.innerHTML =
            "Thank you for taking part in this graduation research survey (approx. 5–7 minutes). " +
            "You will compare 30 pairs of 3D material renders (plus 2 brief attention checks) and choose which material looks <strong>more realistic</strong>. There are no right or wrong answers on material comparisons.";
        }
        if (finishDesc) {
          finishDesc.innerHTML =
            "You have completed all comparisons. Click <strong>Submit</strong> below to record your answers and return to Prolific to claim your reward.";
        }
      }
    } else {
      state.source = customSrc ? `NETWORK_${customSrc.toUpperCase()}` : "NETWORK";
    }

    // Allow developer reset via ?reset=1 for local testing
    if (params.get("reset") === "1") {
      safeStorageRemove(getSubmittedKey());
      safeStorageRemove(STORAGE_SUBMITTED);
    }

    getOrCreateAnonId();

    // Prevent accidental repeat submissions (skipped during Prolific Preview)
    if (
      !state.isProlificPreview &&
      safeStorageGet(getSubmittedKey()) &&
      window.SURVEY_CONFIG &&
      window.SURVEY_CONFIG.SUBMIT_URL
    ) {
      thanksMsg.textContent =
        "You have already completed this survey from this browser. Thank you for participating in this graduation research!";
      showScreen("thanks");
      if (state.isProlific) {
        showProlificCompletion();
      }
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
