/* La Heista '27 — scoreboard control dashboard. Edits only the manual team order. */
(() => {
  "use strict";

  const LH = window.LH;
  const $ = (id) => document.getElementById(id);
  const q = (sel, root = document) => root.querySelector(sel);
  const qa = (sel, root = document) => [...root.querySelectorAll(sel)];
  const pad2 = (n) => String(n).padStart(2, "0");
  const attr = (v) => (window.CSS && CSS.escape ? CSS.escape(String(v)) : String(v).replace(/["\\]/g, "\\$&"));

  function hasLocalState() {
    try { return Boolean(localStorage.getItem(LH.STATE_KEY)); } catch (e) { return false; }
  }
  function orderIds(s) {
    return LH.scoreboardTeams(s).map((t) => t.id);
  }
  function sameOrder(a, b) {
    return a.length === b.length && a.every((id, i) => id === b[i]);
  }

  let state = LH.load();
  let draft = orderIds(state);
  let ready = hasLocalState() || !window.LHSync;
  let dirty = false;
  let savingNow = false;
  let draggedId = null;
  let readyTimer = null;
  let toastTimer = null;
  let savedTimer = null;
  let tickHandle = null;

  /* ---------- small helpers ---------- */

  function applyTheme() {
    document.documentElement.dataset.theme = LH.getTheme(state);
  }

  function toast(message, isError = false) {
    const el = $("toast");
    if (!el) return;
    el.textContent = message || "";
    el.className = "admin-toast is-on" + (isError ? " is-error" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = "admin-toast"; }, 3200);
  }

  function updateHeader() {
    const line = $("scoresEventLine");
    if (line) line.textContent = `${state.event.fest || "La Heista"} ${state.event.edition || ""}`.trim();
    const clk = $("scoresClock");
    if (clk) clk.textContent = LH.formatClock(new Date());
  }

  function updateSyncUi(status) {
    const el = $("syncState");
    if (!el) return;
    el.classList.remove("is-online", "is-connecting", "is-offline");
    if (status === "online") {
      el.classList.add("is-online");
      el.textContent = "Synced live";
      el.title = "Connected. Publishing updates the scoreboard on every device.";
      if (!ready && window.LHSync) {
        clearTimeout(readyTimer);
        readyTimer = setTimeout(unlockWhenReady, 900);
      }
    } else if (status === "connecting") {
      el.classList.add("is-connecting");
      el.textContent = "Connecting…";
      el.title = "Trying to reach the scoreboard.";
    } else {
      el.classList.add("is-offline");
      el.textContent = "Offline — retrying";
      el.title = "No connection right now. Positions stay on this device until it reconnects.";
      if (!ready) unlockWhenReady();
    }
  }

  function unlockWhenReady() {
    clearTimeout(readyTimer);
    document.body.classList.remove("is-loading");
    if (ready) return;
    ready = true;
    render();
  }

  /* ---------- draft + rendering ---------- */

  function syncDraftWithTeams() {
    const known = new Set(state.teams.map((t) => t.id));
    const next = [];
    const seen = new Set();
    draft.forEach((id) => {
      if (known.has(id) && !seen.has(id)) { seen.add(id); next.push(id); }
    });
    state.teams.forEach((t) => {
      if (!seen.has(t.id)) { seen.add(t.id); next.push(t.id); }
    });
    draft = next;
  }

  function paintStatus() {
    dirty = !sameOrder(draft, orderIds(state));

    const dirtyEl = $("dirtyState");
    if (dirtyEl) {
      dirtyEl.className = "scores-dirty " + (!ready ? "" : dirty ? "is-dirty" : "is-clean");
      dirtyEl.textContent = !ready
        ? "Loading latest…"
        : dirty
          ? "Unsaved order — press Publish to update the scoreboard."
          : "Published — live on the scoreboard.";
    }

    const publishBtn = $("publishBtn");
    if (publishBtn) {
      publishBtn.disabled = !ready || !dirty;
      publishBtn.textContent = dirty ? "Publish to scoreboard" : "Published";
    }

    const discardBtn = $("discardBtn");
    if (discardBtn) {
      discardBtn.hidden = !dirty;
      discardBtn.disabled = !ready;
    }

    const saveEl = $("saveState");
    if (saveEl) {
      saveEl.textContent = !ready ? "Loading latest…" : savingNow ? "Saving…" : dirty ? "Unsaved changes" : "Published";
      saveEl.classList.toggle("is-saving", !ready || savingNow || dirty);
    }
  }

  function rowHtml(team, index, total) {
    const id = attr(team.id);
    const name = LH.esc(team.name);
    return `<div class="score-row ${index === 0 ? "is-leader" : ""}" data-team-id="${id}" style="--team:${LH.esc(team.color)}">
      <div class="score-rank" aria-label="Position ${index + 1}">${pad2(index + 1)}</div>
      <div class="score-team"><div class="score-team-name">${name}</div></div>
      <span class="score-drag" draggable="true" aria-hidden="true" title="Drag to reorder">&#8942;&#8942;</span>
      <div class="score-moves">
        <button class="score-move" type="button" data-move="up" data-team-id="${id}" aria-label="Move ${name} up" ${!ready || index === 0 ? "disabled" : ""}><span aria-hidden="true">&#9650;</span><span class="move-word">Up</span></button>
        <button class="score-move" type="button" data-move="down" data-team-id="${id}" aria-label="Move ${name} down" ${!ready || index === total - 1 ? "disabled" : ""}><span aria-hidden="true">&#9660;</span><span class="move-word">Down</span></button>
      </div>
    </div>`;
  }

  function render(focus) {
    syncDraftWithTeams();
    applyTheme();
    updateHeader();

    const byId = new Map(state.teams.map((t) => [t.id, t]));
    const rows = draft.map((id) => byId.get(id)).filter(Boolean);
    const list = $("scoresList");
    if (list) list.innerHTML = rows.map((team, i) => rowHtml(team, i, rows.length)).join("");
    const countEl = $("scoresCount");
    if (countEl) countEl.textContent = `${rows.length} team${rows.length === 1 ? "" : "s"}`;

    paintStatus();

    if (focus && focus.teamId && list) {
      const exact = q(`[data-team-id="${attr(focus.teamId)}"] [data-move="${focus.move}"]`, list);
      const btn = exact && !exact.disabled ? exact : q(`[data-team-id="${attr(focus.teamId)}"] [data-move]:not(:disabled)`, list);
      if (btn) btn.focus({ preventScroll: true });
    }
  }

  /* ---------- reordering ---------- */

  function moveBy(teamId, direction) {
    const index = draft.indexOf(teamId);
    const target = index + (direction === "up" ? -1 : 1);
    if (index < 0 || target < 0 || target >= draft.length) return;
    const tmp = draft[index];
    draft[index] = draft[target];
    draft[target] = tmp;
    render({ teamId, move: direction });
  }

  function moveToIndex(teamId, targetIndex) {
    const from = draft.indexOf(teamId);
    if (from < 0) return false;
    const to = Math.max(0, Math.min(draft.length - 1, targetIndex));
    if (from === to) return false;
    draft.splice(from, 1);
    draft.splice(to, 0, teamId);
    return true;
  }

  function onClick(event) {
    const btn = event.target.closest("[data-move]");
    if (!btn || !ready) return;
    moveBy(btn.dataset.teamId, btn.dataset.move);
  }

  function cleanupDrag() {
    draggedId = null;
    const list = $("scoresList");
    if (!list) return;
    qa(".score-row.is-dragging, .score-row.is-dragover", list).forEach((el) => {
      el.classList.remove("is-dragging", "is-dragover");
    });
  }

  function onDragStart(event) {
    if (!ready) { event.preventDefault(); return; }
    const handle = event.target.closest(".score-drag");
    if (!handle) { event.preventDefault(); return; }
    const row = handle.closest(".score-row");
    if (!row) return;
    draggedId = row.dataset.teamId;
    row.classList.add("is-dragging");
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      try { event.dataTransfer.setData("text/plain", draggedId); } catch (e) {}
    }
  }

  function onDragOver(event) {
    if (!draggedId || !ready) return;
    const row = event.target.closest(".score-row");
    const list = $("scoresList");
    if (!row || !list) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    qa(".score-row.is-dragover", list).forEach((el) => { if (el !== row) el.classList.remove("is-dragover"); });
    if (row.dataset.teamId !== draggedId) row.classList.add("is-dragover");
  }

  function onDragLeave(event) {
    const row = event.target.closest(".score-row");
    if (row) row.classList.remove("is-dragover");
  }

  function onDrop(event) {
    if (!draggedId || !ready) { cleanupDrag(); return; }
    const row = event.target.closest(".score-row");
    if (!row) { cleanupDrag(); return; }
    event.preventDefault();
    const sourceId = draggedId;
    const targetId = row.dataset.teamId;
    cleanupDrag();
    if (!targetId || targetId === sourceId) return;
    const targetIndex = draft.indexOf(targetId);
    if (targetIndex < 0) return;
    if (moveToIndex(sourceId, targetIndex)) render();
  }

  /* ---------- publish / discard ---------- */

  function flashSaving() {
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => {
      savingNow = false;
      paintStatus();
    }, 550);
  }

  function publishOrder() {
    if (!ready) return;
    syncDraftWithTeams();
    if (sameOrder(draft, orderIds(state))) { paintStatus(); return; }

    const next = LH.clone(state);
    next.scoreboardOrder = draft.slice();
    if (window.LHSync) next.syncRev = LHSync.nextRev(state, next.syncRev);
    else next.syncRev = Math.max(Date.now(), LH.num(next.syncRev, 0) + 1);

    state = LH.save(next);
    LH.sendCommand({ type: "reload", source: "scores" });
    if (window.LHSync) LHSync.publish(state);

    draft = orderIds(state);
    savingNow = true;
    render();
    flashSaving();
    toast("Scoreboard positions published.");
  }

  function discardDraft() {
    if (!ready) return;
    draft = orderIds(state);
    render();
    toast("Unpublished position changes discarded.");
  }

  /* ---------- sync + init ---------- */

  function reloadFromStore(remote) {
    const hadDirty = dirty;
    state = LH.load();
    if (!hadDirty) draft = orderIds(state);
    render();
    if (!ready) unlockWhenReady();
    if (remote && hadDirty) toast("Live data updated. Your position changes are still unpublished.");
  }

  function init() {
    applyTheme();
    if (!ready) {
      document.body.classList.add("is-loading");
      readyTimer = setTimeout(unlockWhenReady, 3000);
    }
    render();

    const list = $("scoresList");
    if (list) {
      list.addEventListener("click", onClick);
      list.addEventListener("dragstart", onDragStart);
      list.addEventListener("dragover", onDragOver);
      list.addEventListener("dragleave", onDragLeave);
      list.addEventListener("drop", onDrop);
      list.addEventListener("dragend", cleanupDrag);
    }
    const publishBtn = $("publishBtn");
    if (publishBtn) publishBtn.addEventListener("click", publishOrder);
    const discardBtn = $("discardBtn");
    if (discardBtn) discardBtn.addEventListener("click", discardDraft);

    window.addEventListener("lh:state", (event) => {
      if (!event.detail || !event.detail.remote) return;
      reloadFromStore(true);
    });
    window.addEventListener("storage", (event) => {
      if (event.key === LH.THEME_KEY) { applyTheme(); return; }
      if (event.key === LH.STATE_KEY && event.newValue) reloadFromStore(false);
    });

    if (window.LHSync) {
      LHSync.onStatus(updateSyncUi);
      LHSync.init("admin");
    } else {
      unlockWhenReady();
    }

    clearInterval(tickHandle);
    tickHandle = setInterval(updateHeader, 1000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
