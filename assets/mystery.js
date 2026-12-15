/* La Heista '27 — Round 06 // Mystery Vault stage controller.
   Owns the six-box interactive reveal: Fisher-Yates deal, magnetic tilt +
   spotlight, press anticipation, locked 3D flip, kinetic outcome reactions,
   per-box team selectors, two-step Shuffle & Reset, fullscreen toggle and
   shared-state commits through LHSync so Admin / Scoreboard stay in step. */
window.LHMystery = (() => {
  "use strict";

  const LH = window.LH;
  const $ = (id) => document.getElementById(id);

  const ANTICIPATE_MS = 120;
  const FLIP_MS = 550;
  const LOCK_MS = ANTICIPATE_MS + Math.round(FLIP_MS / 2);
  const END_MS = ANTICIPATE_MS + FLIP_MS + 30;
  const CONFIRM_MS = 4200;
  const OUTCOME_CLASSES = ["outcome-positive", "outcome-positive-jackpot", "outcome-negative", "outcome-negative-critical"];
  const OUTCOME_LABELS = {
    "positive": "Positive",
    "positive-jackpot": "Jackpot",
    "negative": "Negative",
    "negative-critical": "Critical"
  };
  const BURST_COLORS = ["#f6d66e", "#62e0a6", "#fff3d6", "#e8c670", "#ffffff", "#8ff0c4", "#ffd98a"];

  let hooks = { commit: null, toggleFullscreen: null };
  let bound = false;
  let booting = true;
  let lastState = null;
  let builtSig = "";
  let cells = {};
  let selectByBox = {};
  let activeFlip = null;
  let confirming = false;
  let confirmTimer = null;
  let hintHold = false;
  let hintTimer = null;
  let autoDealTimer = null;

  const esc = (v) => LH.esc(v);
  const openCount = (state) => state.teams.filter((t) => Boolean(state.revealed && state.revealed[t.id])).length;
  const boxById = (state, boxId) => (state.boxes || []).find((b) => b.id === boxId) || null;
  const prefersReduced = () => {
    try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
  };

  function teamForOpenBox(state, boxId) {
    return state.teams.find((t) => state.revealed && state.revealed[t.id] && state.revealed[t.id].boxId === boxId) || null;
  }
  function teamOnBox(state, boxId) {
    return state.teams.find((t) => state.boxAssignments && state.boxAssignments[t.id] === boxId) || null;
  }
  function outcomeOf(box) {
    const type = LH.boxOutcomeType(box);
    return {
      type,
      label: LH.boxOutcomeLabel(box),
      tone: type.indexOf("positive") === 0 ? "positive" : "negative",
      jackpot: type === "positive-jackpot",
      critical: type === "negative-critical"
    };
  }

  /* ---------- Fisher-Yates deal ---------- */

  /* Shuffle the six outcomes across the A–F slots with Fisher-Yates so every
     permutation is equally likely. Box ids stay A–F; everything else moves. */
  function shuffleOutcomes(boxes) {
    const source = (boxes || []).map((b) => ({ ...b }));
    for (let i = source.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = source[i]; source[i] = source[j]; source[j] = tmp;
    }
    return (boxes || []).map((slot, i) => ({ ...source[i], id: slot.id }));
  }

  function resetVaultState(next, opts) {
    const reset = Boolean(opts && opts.reset);
    next.boxes = shuffleOutcomes(next.boxes);
    if (reset) {
      (next.teams || []).forEach((t) => {
        const rev = next.revealed && next.revealed[t.id];
        if (!rev) return;
        t.establishmentAsset = Math.max(0, LH.int(rev.before, t.establishmentAsset));
        if (typeof rev.prevNote === "string") t.note = rev.prevNote;
        else if (/^Box\s/.test(LH.str(t.note))) t.note = "";
      });
      next.revealed = {};
      next.boxAssignments = next.boxAssignments || {};
      (next.teams || []).forEach((t) => { next.boxAssignments[t.id] = ""; });
      next.ledger = (next.ledger || []).filter((e) => !e || e.type !== "box");
    }
    const prev = next.mysteryVault || {};
    next.mysteryVault = {
      dealId: LH.uid("mv"),
      dealtAt: LH.nowIso(),
      shuffles: Math.max(0, LH.int(prev.shuffles, 0)) + (reset ? 1 : 0)
    };
    next.audit = Array.isArray(next.audit) ? next.audit : [];
    next.audit.push({
      id: LH.uid("a"),
      at: LH.nowIso(),
      action: reset ? "vault-reset" : "vault-deal",
      details: reset ? "Mystery vault shuffled and reset" : "Mystery vault dealt"
    });
    if (next.audit.length > 100) next.audit = next.audit.slice(-100);
  }

  /* First stage load deals the vault once; reloads and other devices keep the
     same mapping because state.mysteryVault.dealId is persisted and synced. */
  function ensureDealt() {
    const state = LH.load();
    if (state.mysteryVault && state.mysteryVault.dealId) return;
    if (!hooks.commit) return;
    hooks.commit((next) => {
      if (Object.keys(next.revealed || {}).length) {
        /* Legacy save with boxes already opened by Admin: keep its mapping. */
        next.mysteryVault = { dealId: LH.uid("mv"), dealtAt: LH.nowIso(), shuffles: 0 };
        return;
      }
      resetVaultState(next, { reset: false });
    });
  }

  /* ---------- DOM build (once per vault id set) ---------- */

  function cellMarkup(box) {
    const id = esc(box.id);
    return `
      <span class="mv-watermark" aria-hidden="true">${id}</span>
      <button class="mv-box" type="button" data-mv-box="${id}" aria-label="Open Box ${id}" aria-disabled="false">
        <span class="mv-tilt" aria-hidden="true">
          <span class="mv-press">
            <span class="mv-flip">
              <span class="mv-face mv-back">
                <span class="mv-back-top"><span class="mv-back-box">BOX ${id}</span><span class="mv-back-state">SEALED</span></span>
                <span class="mv-back-mid">
                  <span class="mv-back-letter">${id}</span>
                  <span class="mv-back-vault">MYSTERY VAULT</span>
                  <span class="mv-back-sub">ROUND 06</span>
                </span>
                <span class="mv-back-foot">
                  <span class="mv-assignee is-unassigned"><span class="mv-assignee-dot"></span><span class="mv-assignee-name">Unassigned</span></span>
                  <span class="mv-back-tap">ASSIGN A TEAM</span>
                </span>
              </span>
              <span class="mv-face mv-front" data-mv-front></span>
            </span>
          </span>
        </span>
      </button>`;
  }

  function build(state) {
    const grid = $("boxGrid");
    const tags = $("mysteryTags");
    if (!grid || !tags) return;
    grid.innerHTML = "";
    tags.innerHTML = "";
    cells = {};
    selectByBox = {};
    state.boxes.forEach((box, index) => {
      const cell = document.createElement("div");
      cell.className = "mv-cell";
      cell.dataset.box = box.id;
      cell.style.setProperty("--mv-i", String(index));
      cell.innerHTML = cellMarkup(box);
      grid.appendChild(cell);
      cells[box.id] = {
        id: box.id,
        index,
        cell,
        box: cell.querySelector(".mv-box"),
        tilt: cell.querySelector(".mv-tilt"),
        press: cell.querySelector(".mv-press"),
        flip: cell.querySelector(".mv-flip"),
        back: cell.querySelector(".mv-back"),
        front: cell.querySelector(".mv-front"),
        watermark: cell.querySelector(".mv-watermark"),
        assignee: cell.querySelector(".mv-assignee"),
        assigneeDot: cell.querySelector(".mv-assignee-dot"),
        assigneeName: cell.querySelector(".mv-assignee-name"),
        tap: cell.querySelector(".mv-back-tap"),
        frontFor: "",
        open: false,
        locked: false
      };

      const label = document.createElement("label");
      label.className = "mv-tagctl";
      label.dataset.mvTagctl = box.id;
      label.innerHTML = `<span class="mv-tagbox">BOX ${esc(box.id)}</span><select data-mv-team="${esc(box.id)}" aria-label="Team for Box ${esc(box.id)}"></select>`;
      tags.appendChild(label);
      selectByBox[box.id] = label.querySelector("select");
    });
    builtSig = state.boxes.map((b) => b.id).join("|");
  }

  /* ---------- faces ---------- */

  function fillFront(r, box, team, rev, outcome) {
    const before = rev ? rev.before : team.establishmentAsset;
    const after = rev ? rev.after : LH.applyBox(before, box);
    r.front.innerHTML = `
      <span class="mv-front-top">
        <span class="mv-front-box">BOX ${esc(box.id)}</span>
        <span class="mv-front-type">${esc(OUTCOME_LABELS[outcome.type] || "Outcome")}</span>
      </span>
      <span class="mv-front-title">${esc(box.title)}</span>
      <span class="mv-front-impact">${esc(outcome.label)}</span>
      <span class="mv-front-note">${esc(box.note)}</span>
      <span class="mv-front-foot">
        <span class="mv-front-team" style="--mv-team:${esc(team.color || "#d7b56d")}"><span class="mv-team-dot"></span><span class="mv-front-team-name">${esc(team.name)}</span></span>
        <span class="mv-front-delta">${LH.money(before)} → ${LH.money(after)}</span>
      </span>`;
  }

  function removeFx(r) {
    if (!r || !r.cell) return;
    r.cell.querySelectorAll(".mv-fx").forEach((el) => el.remove());
  }

  function resetTilt(btn) {
    if (!btn) return;
    btn.style.setProperty("--mv-rx", "0deg");
    btn.style.setProperty("--mv-ry", "0deg");
    btn.style.setProperty("--mv-mx", "50%");
    btn.style.setProperty("--mv-my", "18%");
  }

  function resetCellVisual(r) {
    r.cell.classList.remove("is-open", "is-dimmed", "is-reacting", ...OUTCOME_CLASSES);
    r.box.classList.remove(...OUTCOME_CLASSES, "is-open", "is-anticipating", "is-flipping", "is-recoil", "is-recoil-critical", "is-denied");
    r.cell.removeAttribute("data-outcome");
    r.box.removeAttribute("data-outcome");
    r.front.innerHTML = "";
    r.frontFor = "";
    r.open = false;
    r.locked = false;
    resetTilt(r.box);
    removeFx(r);
  }

  function syncBackChip(r, team, box, isOpen) {
    if (team) {
      r.assignee.classList.remove("is-unassigned");
      r.assignee.style.setProperty("--mv-team", team.color || "#d7b56d");
      r.assigneeName.textContent = team.name;
    } else {
      r.assignee.classList.add("is-unassigned");
      r.assignee.style.removeProperty("--mv-team");
      r.assigneeName.textContent = "Unassigned";
    }
    r.tap.textContent = isOpen ? "OPEN" : team ? "TAP TO OPEN" : "ASSIGN A TEAM";
  }

  /* ---------- render (incremental; never rebuilds a flipping box) ---------- */

  function render(state) {
    if (!state || !$("boxGrid")) return;
    lastState = state;
    const sig = (state.boxes || []).map((b) => b.id).join("|");
    if (!builtSig || builtSig !== sig) build(state);

    const dealId = state.mysteryVault ? state.mysteryVault.dealId : "";
    if (activeFlip && activeFlip.dealId !== dealId) abortFlip();

    syncCells(state);
    syncHost(state);

    /* If a reset/import clears the vault marker while the stage is open, deal
       a fresh shuffle once instead of leaving the canonical order face-down. */
    if (!dealId && !Object.keys(state.revealed || {}).length && hooks.commit && !autoDealTimer) {
      autoDealTimer = setTimeout(() => { autoDealTimer = null; ensureDealt(); }, 0);
    }
  }

  function syncCells(state) {
    const anyOpen = openCount(state) > 0;
    const dealId = state.mysteryVault ? state.mysteryVault.dealId : "";
    state.boxes.forEach((box) => {
      const r = cells[box.id];
      if (!r) return;
      const openTeam = teamForOpenBox(state, box.id);
      const isOpen = Boolean(openTeam);
      const outcome = outcomeOf(box);
      const flippingThis = activeFlip && activeFlip.boxId === box.id;
      const dim = anyOpen && !isOpen && !flippingThis;

      if (isOpen) {
        const stamp = dealId + ":" + openTeam.id + ":" + box.id + ":" + (state.revealed[openTeam.id].at || "");
        if (!r.open || r.frontFor !== stamp) {
          fillFront(r, box, openTeam, state.revealed[openTeam.id], outcome);
          r.frontFor = stamp;
        }
        r.open = true;
        r.locked = true;
        r.cell.classList.add("is-open");
        r.box.classList.add("is-open");
        r.cell.classList.remove("is-dimmed", "is-denied");
        OUTCOME_CLASSES.forEach((c) => { r.cell.classList.remove(c); r.box.classList.remove(c); });
        r.cell.classList.add("outcome-" + outcome.type);
        r.box.classList.add("outcome-" + outcome.type);
        r.cell.dataset.outcome = outcome.type;
        r.box.dataset.outcome = outcome.type;
        r.box.setAttribute("aria-disabled", "true");
        r.box.setAttribute("aria-label", `Box ${box.id}, opened by ${openTeam.name}. ${box.title}. ${outcome.label}. ${box.note}`);
      } else {
        if (r.open) {
          /* Snap face-down immediately on reset / remote close instead of
             playing the 550ms reveal transition backwards. */
          r.cell.classList.add("is-snap");
          resetCellVisual(r);
          if (window.requestAnimationFrame) {
            requestAnimationFrame(() => requestAnimationFrame(() => r.cell.classList.remove("is-snap")));
          } else {
            setTimeout(() => r.cell.classList.remove("is-snap"), 60);
          }
        }
        r.open = false;
        r.locked = false;
        r.box.classList.remove("is-open");
        r.cell.classList.toggle("is-dimmed", dim);
        r.box.setAttribute("aria-disabled", "false");
        const team = teamOnBox(state, box.id);
        r.box.setAttribute("aria-label", team
          ? `Open Box ${box.id} for ${team.name}`
          : `Box ${box.id} is unassigned. Choose a team in the host bar first.`);
      }
      syncBackChip(r, teamOnBox(state, box.id), box, isOpen);
    });
    if (activeFlip && cells[activeFlip.boxId]) cells[activeFlip.boxId].cell.classList.remove("is-dimmed");
  }

  /* ---------- header + host bar sync ---------- */

  function defaultHint(state) {
    const open = openCount(state);
    if (LH.allBoxesRevealed(state)) return "All six boxes are open. Final standings are unlocked.";
    if (open === 0) return "Assign a team to each box, then tap a box to reveal its fate.";
    return "Tap another assigned box to reveal its fate.";
  }

  function syncHeader(state) {
    const status = $("mysteryStatus");
    if (status) status.textContent = `${openCount(state)} / ${state.teams.length} OPENED`;
    const foot = $("mysteryFootNote");
    if (foot) {
      const allOpen = LH.allBoxesRevealed(state);
      if (allOpen) foot.textContent = "All six boxes are open. Box effects are applied to establishment value.";
      else if (state.settings.requireAllBoxes) foot.textContent = "Final standings unlock when all boxes are open.";
      else foot.textContent = "Box effects apply to the establishment value.";
    }
    if (!hintHold) {
      const hint = $("mysteryHint");
      if (hint) {
        hint.textContent = defaultHint(state);
        hint.classList.remove("is-warn", "is-good");
      }
    }
  }

  function syncHost(state) {
    syncHeader(state);
    state.boxes.forEach((box) => {
      const sel = selectByBox[box.id];
      if (!sel) return;
      const openTeam = teamForOpenBox(state, box.id);
      const isOpen = Boolean(openTeam);
      const assigned = teamOnBox(state, box.id);
      const assignedId = assigned ? assigned.id : "";
      const sig = state.teams.map((t) => `${t.id}:${t.name}:${state.revealed[t.id] ? "r" : "o"}`).join("|") + "|" + box.id;
      if (sel._mvSig !== sig) {
        const opts = [`<option value="">Unassigned</option>`].concat(
          state.teams
            .filter((t) => !state.revealed[t.id] || t.id === assignedId)
            .map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`)
        );
        sel.innerHTML = opts.join("");
        sel._mvSig = sig;
      }
      sel.value = assignedId;
      sel.classList.toggle("is-unassigned", !assignedId);
      sel.disabled = isOpen || Boolean(activeFlip);
      sel.setAttribute("aria-label", isOpen && openTeam
        ? `Team for Box ${box.id}: locked open by ${openTeam.name}`
        : `Team for Box ${box.id}`);
    });

    const shuffleBtn = $("mysteryShuffleBtn");
    if (shuffleBtn) {
      shuffleBtn.disabled = Boolean(activeFlip);
      shuffleBtn.classList.toggle("is-confirming", confirming);
      shuffleBtn.textContent = confirming ? "Confirm shuffle & reset" : "Shuffle & Reset";
      shuffleBtn.setAttribute("aria-label", confirming
        ? "Confirm shuffle and reset: press again to shuffle all six boxes and clear every reveal"
        : "Shuffle and reset all six boxes");
    }

    const fsBtn = $("mysteryFullscreenBtn");
    if (fsBtn) {
      const full = Boolean(document.fullscreenElement);
      fsBtn.textContent = full ? "Exit fullscreen" : "Fullscreen";
      fsBtn.setAttribute("aria-pressed", full ? "true" : "false");
    }
  }

  /* ---------- transient hint ---------- */

  let flashTimer = null;

  function showHint(text, tone, holdMs) {
    const el = $("mysteryHint");
    if (!el) return;
    el.textContent = text;
    el.classList.toggle("is-warn", tone === "warn");
    el.classList.toggle("is-good", tone === "good");
    hintHold = true;
    clearTimeout(hintTimer);
    hintTimer = null;
    if (holdMs) {
      hintTimer = setTimeout(() => {
        hintTimer = null;
        hintHold = false;
        if (lastState) syncHeader(lastState);
      }, holdMs);
    }
  }
  function releaseHint() {
    clearTimeout(hintTimer);
    hintTimer = null;
    hintHold = false;
    if (lastState) syncHeader(lastState);
  }

  /* ---------- flip lifecycle ---------- */

  function clearFlipTimers(flip) {
    if (!flip) return;
    clearTimeout(flip.t1); clearTimeout(flip.t2); clearTimeout(flip.t3);
    flip.t1 = flip.t2 = flip.t3 = null;
  }

  function denyBox(boxId, message) {
    const r = cells[boxId];
    if (!r) return;
    r.box.classList.remove("is-denied");
    void r.box.offsetWidth;
    r.box.classList.add("is-denied");
    setTimeout(() => { if (r.box) r.box.classList.remove("is-denied"); }, 340);
    showHint(message || `Assign a team to Box ${boxId} before opening it.`, "warn", 2600);
  }

  function spawnBurst(r) {
    removeFx(r);
    const fx = document.createElement("div");
    fx.className = "mv-fx";
    fx.setAttribute("aria-hidden", "true");
    const flare = document.createElement("span");
    flare.className = "mv-fx-flare";
    fx.appendChild(flare);
    const ring = document.createElement("span");
    ring.className = "mv-fx-ring";
    fx.appendChild(ring);
    const count = 38;
    for (let i = 0; i < count; i++) {
      const p = document.createElement("span");
      p.className = "mv-particle" + (i % 3 === 0 ? " is-streak" : "");
      const ang = (360 / count) * i + (Math.random() * 16 - 8);
      const dist = 46 + Math.random() * 92;
      const size = 4 + Math.random() * 6;
      const dur = 720 + Math.random() * 420;
      const delay = Math.random() * 110;
      const col = BURST_COLORS[Math.floor(Math.random() * BURST_COLORS.length)];
      p.style.setProperty("--ang", ang.toFixed(1) + "deg");
      p.style.setProperty("--dist", dist.toFixed(0) + "px");
      p.style.setProperty("--sz", size.toFixed(1) + "px");
      p.style.setProperty("--dur", dur.toFixed(0) + "ms");
      p.style.setProperty("--delay", delay.toFixed(0) + "ms");
      p.style.setProperty("--col", col);
      fx.appendChild(p);
    }
    r.cell.appendChild(fx);
    setTimeout(() => { if (fx.parentNode) fx.remove(); }, 1600);
  }

  function flashCritical() {
    const shell = $("mysteryVault");
    if (!shell) return;
    shell.classList.remove("is-critical-flash");
    void shell.offsetWidth;
    shell.classList.add("is-critical-flash");
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { shell.classList.remove("is-critical-flash"); flashTimer = null; }, 430);
  }

  function startFlip(boxId) {
    if (activeFlip) return;
    const state = lastState || LH.load();
    const r = cells[boxId];
    if (!r) return;
    if (teamForOpenBox(state, boxId) || r.open) return; // flipped boxes lock open
    const team = teamOnBox(state, boxId);
    if (!team) { denyBox(boxId); return; }
    if (state.revealed[team.id]) { denyBox(boxId, `${team.name} has already opened a box.`); return; }
    const box = boxById(state, boxId);
    if (!box) return;
    if (confirming) cancelConfirm();

    const dealId = state.mysteryVault ? state.mysteryVault.dealId : "";
    const flip = { boxId, teamId: team.id, dealId, phase: "anticipating", t1: null, t2: null, t3: null };
    activeFlip = flip;
    hintHold = false;
    clearTimeout(hintTimer); hintTimer = null;
    r.cell.classList.remove("is-dimmed", "is-denied");
    resetTilt(r.box);
    syncCells(state);
    syncHost(state);
    if (prefersReduced()) {
      lockBox(flip);
      if (activeFlip === flip) finishFlip(flip);
      return;
    }
    r.box.classList.add("is-anticipating");
    flip.t1 = setTimeout(() => {
      if (activeFlip !== flip) return;
      flip.phase = "flipping";
      r.box.classList.remove("is-anticipating");
      r.box.classList.add("is-flipping");
    }, ANTICIPATE_MS);
    flip.t2 = setTimeout(() => { if (activeFlip === flip) lockBox(flip); }, LOCK_MS);
    flip.t3 = setTimeout(() => { if (activeFlip === flip) finishFlip(flip); }, END_MS);
  }

  function lockBox(flip) {
    if (!flip || activeFlip !== flip || flip.phase === "locked" || flip.phase === "done") return;
    flip.phase = "locked";
    const r = cells[flip.boxId];
    const state = lastState || LH.load();
    const box = boxById(state, flip.boxId);
    const team = state.teams.find((t) => t.id === flip.teamId);
    if (!r || !box || !team) { abortFlip(); return; }
    const stillAssigned = teamOnBox(state, flip.boxId);
    const alreadyOpen = teamForOpenBox(state, flip.boxId);
    if (!stillAssigned || stillAssigned.id !== team.id || alreadyOpen || state.revealed[team.id]) {
      abortFlip();
      return;
    }
    const outcome = outcomeOf(box);
    resetTilt(r.box);
    r.box.classList.remove("is-anticipating");
    r.box.classList.add("is-flipping");

    /* Commit at the lock point: revealBox applies the asset effect and ledger
       entry, then render() fills the front face and adds is-open + outcome
       colours. Nothing about the outcome existed in the DOM before now. */
    if (hooks.commit) {
      hooks.commit((next) => {
        const res = LH.revealBox(next, flip.teamId);
        if (!res.error) Object.assign(next, res.state);
      });
    }
    const after = lastState || LH.load();
    const rev = after.revealed ? after.revealed[flip.teamId] : null;
    if (!rev || rev.boxId !== flip.boxId) { abortFlip(); return; }
    const rr = cells[flip.boxId];
    if (!rr) return;
    rr.open = true;
    rr.locked = true;
    if (!rr.cell.classList.contains("is-open")) {
      const dealId = after.mysteryVault ? after.mysteryVault.dealId : "";
      fillFront(rr, box, team, rev, outcome);
      rr.frontFor = `${dealId}:${team.id}:${box.id}:${rev.at || ""}`;
      rr.cell.classList.add("is-open");
      rr.box.classList.add("is-open");
      OUTCOME_CLASSES.forEach((c) => { rr.cell.classList.remove(c); rr.box.classList.remove(c); });
      rr.cell.classList.add("outcome-" + outcome.type);
      rr.box.classList.add("outcome-" + outcome.type);
      rr.cell.dataset.outcome = outcome.type;
      rr.box.dataset.outcome = outcome.type;
      rr.box.setAttribute("aria-disabled", "true");
      syncBackChip(rr, team, box, true);
    }

    if (!prefersReduced()) {
      if (outcome.jackpot) {
        spawnBurst(rr);
        rr.cell.classList.add("is-reacting");
        setTimeout(() => { if (rr.cell) rr.cell.classList.remove("is-reacting"); }, 1000);
      } else if (outcome.critical) {
        rr.box.classList.remove("is-recoil", "is-recoil-critical");
        void rr.box.offsetWidth;
        rr.box.classList.add("is-recoil-critical");
        flashCritical();
        setTimeout(() => { if (rr.box) rr.box.classList.remove("is-recoil-critical"); }, 370);
      } else if (outcome.tone === "negative") {
        rr.box.classList.remove("is-recoil");
        void rr.box.offsetWidth;
        rr.box.classList.add("is-recoil");
        setTimeout(() => { if (rr.box) rr.box.classList.remove("is-recoil"); }, 290);
      }
    }
    showHint(`${team.name} opened BOX ${flip.boxId} — ${box.title} · ${outcome.label}.`, outcome.tone === "positive" ? "good" : "warn", 5600);
  }

  function finishFlip(flip) {
    if (!flip) return;
    clearFlipTimers(flip);
    const r = cells[flip.boxId];
    if (r) r.box.classList.remove("is-anticipating", "is-flipping");
    if (activeFlip === flip) activeFlip = null;
    const state = lastState || LH.load();
    syncCells(state);
    syncHost(state);
  }

  function abortFlip() {
    const flip = activeFlip;
    if (!flip) return;
    clearFlipTimers(flip);
    const r = cells[flip.boxId];
    if (r) r.box.classList.remove("is-anticipating", "is-flipping");
    activeFlip = null;
    if (lastState) { syncCells(lastState); syncHost(lastState); }
  }

  function onBoxActivate(boxId) {
    if (activeFlip) return;
    const state = lastState || LH.load();
    const r = cells[boxId];
    if (!r) return;
    if (teamForOpenBox(state, boxId) || r.open) return; // locked open
    startFlip(boxId);
  }

  /* ---------- per-box team selectors ---------- */

  function onTeamSelect(boxId, teamId) {
    const state = lastState || LH.load();
    if (activeFlip) { syncHost(state); return; }
    if (teamForOpenBox(state, boxId)) { syncHost(state); return; }
    const target = teamId ? state.teams.find((t) => t.id === teamId) : null;
    if (teamId && (!target || state.revealed[teamId])) { syncHost(state); return; }
    const current = teamOnBox(state, boxId);
    if ((current ? current.id : "") === (teamId || "")) return;
    if (confirming) cancelConfirm();
    if (!hooks.commit) return;
    hooks.commit((next) => {
      next.boxAssignments = next.boxAssignments || {};
      next.teams.forEach((t) => {
        if (next.boxAssignments[t.id] === boxId) next.boxAssignments[t.id] = "";
      });
      if (teamId) next.boxAssignments[teamId] = boxId;
      if (!next.mysteryVault || !next.mysteryVault.dealId) {
        next.mysteryVault = { dealId: LH.uid("mv"), dealtAt: LH.nowIso(), shuffles: 0 };
      }
      next.audit = Array.isArray(next.audit) ? next.audit : [];
      next.audit.push({
        id: LH.uid("a"),
        at: LH.nowIso(),
        action: "vault-assign",
        details: teamId ? `${target.name} assigned to Box ${boxId}` : `Box ${boxId} unassigned`
      });
      if (next.audit.length > 100) next.audit = next.audit.slice(-100);
    });
    if (teamId) showHint(`${target.name} assigned to BOX ${boxId}. Tap the box when the team is ready.`, "good", 2600);
    else showHint(`BOX ${boxId} is unassigned. Pick a team before opening it.`, "warn", 2600);
  }

  /* ---------- two-step Shuffle & Reset ---------- */

  function cancelConfirm() {
    confirming = false;
    clearTimeout(confirmTimer);
    confirmTimer = null;
    clearTimeout(hintTimer);
    hintTimer = null;
    hintHold = false;
    if (lastState) syncHost(lastState);
  }

  function onShuffleClick() {
    if (activeFlip) return;
    const state = lastState || LH.load();
    if (!confirming) {
      confirming = true;
      showHint("Click Shuffle & Reset again to confirm: all six boxes turn face-down, teams are unassigned and box effects are reversed.", "warn", 0);
      clearTimeout(confirmTimer);
      confirmTimer = setTimeout(() => {
        if (!confirming) return;
        confirming = false;
        confirmTimer = null;
        releaseHint();
        syncHost(lastState || LH.load());
      }, CONFIRM_MS);
      syncHost(state);
      return;
    }
    confirming = false;
    clearTimeout(confirmTimer);
    confirmTimer = null;
    hintHold = false;
    clearTimeout(hintTimer);
    hintTimer = null;
    if (!hooks.commit) return;
    hooks.commit((next) => resetVaultState(next, { reset: true }));
    showHint("Vault shuffled — six fresh face-down boxes. Teams are unassigned and assets are back to their pre-box values.", "good", 4400);
    syncHost(lastState || LH.load());
  }

  /* ---------- fullscreen + pointer tilt / spotlight ---------- */

  function onFullscreenClick() {
    if (hooks.toggleFullscreen) { try { hooks.toggleFullscreen(); } catch (e) {} }
    else if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
    setTimeout(() => { if (lastState) syncHost(lastState); }, 80);
  }

  function onPointerMove(e) {
    const btn = e.target && e.target.closest ? e.target.closest("[data-mv-box]") : null;
    if (!btn) return;
    const r = cells[btn.dataset.mvBox];
    if (!r || r.open) return;
    const rect = btn.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    btn.style.setProperty("--mv-mx", (x * 100).toFixed(1) + "%");
    btn.style.setProperty("--mv-my", (y * 100).toFixed(1) + "%");
    if (prefersReduced()) return;
    if (activeFlip && activeFlip.boxId === r.id && activeFlip.phase !== "anticipating") return;
    btn.style.setProperty("--mv-ry", ((x - 0.5) * 12).toFixed(2) + "deg");
    btn.style.setProperty("--mv-rx", ((0.5 - y) * 12).toFixed(2) + "deg");
  }

  function onPointerOut(e) {
    const btn = e.target && e.target.closest ? e.target.closest("[data-mv-box]") : null;
    if (!btn) return;
    const to = e.relatedTarget;
    if (to && btn.contains(to)) return;
    resetTilt(btn);
  }

  function onPointerEnd(e) {
    const btn = e.target && e.target.closest ? e.target.closest("[data-mv-box]") : null;
    if (!btn) return;
    const id = btn.dataset.mvBox;
    setTimeout(() => { if (cells[id] && !cells[id].open) resetTilt(cells[id].box); }, 0);
  }

  /* ---------- bind + init ---------- */

  function bind() {
    if (bound) return;
    bound = true;
    const grid = $("boxGrid");
    const tags = $("mysteryTags");
    if (grid) {
      grid.addEventListener("click", (e) => {
        const btn = e.target && e.target.closest ? e.target.closest("[data-mv-box]") : null;
        if (!btn) return;
        onBoxActivate(btn.dataset.mvBox);
      });
      grid.addEventListener("pointermove", onPointerMove);
      grid.addEventListener("pointerout", onPointerOut);
      grid.addEventListener("pointerup", onPointerEnd);
      grid.addEventListener("pointercancel", onPointerEnd);
    }
    if (tags) {
      tags.addEventListener("change", (e) => {
        const sel = e.target && e.target.closest ? e.target.closest("select[data-mv-team]") : null;
        if (!sel) return;
        onTeamSelect(sel.dataset.mvTeam, sel.value);
      });
    }
    const shuffleBtn = $("mysteryShuffleBtn");
    if (shuffleBtn) shuffleBtn.addEventListener("click", onShuffleClick);
    const fsBtn = $("mysteryFullscreenBtn");
    if (fsBtn) fsBtn.addEventListener("click", onFullscreenClick);
    document.addEventListener("fullscreenchange", () => { if (lastState) syncHost(lastState); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && confirming) { e.preventDefault(); cancelConfirm(); }
    });
    window.addEventListener("blur", () => {
      Object.keys(cells).forEach((id) => resetTilt(cells[id].box));
    });
  }

  function init(h) {
    hooks = Object.assign({}, hooks, h || {});
    bind();
    ensureDealt();
    if (booting) {
      const shell = $("mysteryVault");
      const release = () => { booting = false; if (shell) shell.classList.remove("is-booting"); };
      if (window.requestAnimationFrame) requestAnimationFrame(() => requestAnimationFrame(release));
      else setTimeout(release, 40);
    }
    if (lastState) render(lastState);
  }

  return {
    init,
    render,
    ensureDealt,
    shuffleOutcomes,
    _state: () => ({
      activeFlip: activeFlip ? { boxId: activeFlip.boxId, teamId: activeFlip.teamId, phase: activeFlip.phase } : null,
      confirming,
      dealId: lastState && lastState.mysteryVault ? lastState.mysteryVault.dealId : ""
    })
  };
})();
