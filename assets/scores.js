/* La Heista '27 — scoreboard positions dashboard. Edits only the manual team order. */
(() => {
  "use strict";

  const LH = window.LH;
  const $ = (id) => document.getElementById(id);
  const q = (sel, root = document) => root.querySelector(sel);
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
  let pending = false;
  let pendingTimer = null;
  let toastTimer = null;
  let savedTimer = null;
  let readyTimer = null;
  let tickHandle = null;
  let listSig = "";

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

  function markSavedNow() {
    clearTimeout(savedTimer);
    savedTimer = null;
    if (pending) return;
    const el = $("saveState");
    if (!el) return;
    el.textContent = "All changes saved";
    el.classList.remove("is-saving");
  }

  function flashSaving() {
    const el = $("saveState");
    if (!el) return;
    el.textContent = "Saving…";
    el.classList.add("is-saving");
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => {
      savedTimer = null;
      if (!pending) {
        el.textContent = "All changes saved";
        el.classList.remove("is-saving");
      }
    }, 450);
  }

  function showLoadingUi() {
    const el = $("saveState");
    if (el) {
      el.textContent = "Loading latest…";
      el.classList.add("is-saving");
    }
    document.body.classList.add("is-loading");
  }

  function updateSyncUi(status) {
    const el = $("syncState");
    if (!el) return;
    el.classList.remove("is-online", "is-connecting", "is-offline");
    if (status === "online") {
      el.classList.add("is-online");
      el.textContent = "Live on scoreboard";
      el.title = "Connected. Position changes update the scoreboard on other devices.";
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
      el.title = "No connection right now. Changes stay saved on this device and are sent when it reconnects.";
      if (!ready) unlockWhenReady();
    }
  }

  function unlockWhenReady() {
    if (ready) return;
    ready = true;
    clearTimeout(readyTimer);
    readyTimer = null;
    document.body.classList.remove("is-loading");
    syncDom();
    markSavedNow();
  }

  function updateHeader() {
    const line = $("scoresEventLine");
    if (line) line.textContent = `${state.event.fest || "La Heista"} ${state.event.edition || ""}`.trim();
    const clk = $("scoresClock");
    if (clk) clk.textContent = LH.formatClock(new Date());
  }

  /* ---------- rendering ---------- */

  function teamSig() {
    return state.teams.map((t) => [t.id, t.name, t.short || "", t.color || ""].join("~")).join("|");
  }

  function rowHtml(team, index, total) {
    const id = attr(team.id);
    const name = LH.esc(team.name);
    const short = team.short ? `${LH.esc(team.short)} &middot; ` : "";
    return `<div class="score-row ${index === 0 ? "is-leader" : ""}" role="listitem" data-score-row="${id}" style="--team:${LH.esc(team.color)}">
      <div class="score-team">
        <span class="team-dot" aria-hidden="true"></span>
        <div class="score-team-text">
          <div class="score-team-name">${name}</div>
          <div class="score-team-sub">${short}<span data-rank-label="${id}">Rank ${pad2(index + 1)}</span></div>
        </div>
      </div>
      <label class="score-pos">
        <span class="score-pos-label" aria-hidden="true">Position</span>
        <span class="score-input-wrap">
          <input class="score-input" id="pos-${id}" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" data-position-input="${id}" value="${index + 1}" aria-label="Position for ${name}" ${ready ? "" : "disabled"}>
          <span class="score-unit" aria-hidden="true">of ${total}</span>
        </span>
      </label>
    </div>`;
  }

  function renderList() {
    const list = $("scoresList");
    if (!list) return;
    const sig = teamSig();
    if (sig !== listSig) {
      const rows = state.teams.filter((t) => draft.includes(t.id));
      list.innerHTML = rows.map((t) => rowHtml(t, Math.max(0, draft.indexOf(t.id)), rows.length)).join("");
      listSig = sig;
    }
    const countEl = $("scoresCount");
    if (countEl) countEl.textContent = `${draft.length} team${draft.length === 1 ? "" : "s"}`;
  }

  function syncDom(includeActive = false) {
    const list = $("scoresList");
    if (!list) return;
    const byId = new Map(state.teams.map((t) => [t.id, t]));
    draft.forEach((id, index) => {
      const row = q(`[data-score-row="${attr(id)}"]`, list);
      if (!row) return;
      row.classList.toggle("is-leader", index === 0);
      const rank = q(`[data-rank-label="${attr(id)}"]`, row);
      if (rank) rank.textContent = `Rank ${pad2(index + 1)}`;
      const unit = q(".score-unit", row);
      if (unit) unit.textContent = `of ${draft.length}`;
      const input = q("[data-position-input]", row);
      if (input) {
        const team = byId.get(id);
        input.disabled = !ready;
        if (team) input.setAttribute("aria-label", `Position for ${team.name}`);
        if (includeActive || input !== document.activeElement) input.value = String(index + 1);
      }
    });
    updateHeader();
  }

  /* ---------- editing positions ---------- */

  function queueSave() {
    clearTimeout(pendingTimer);
    pendingTimer = null;
    if (sameOrder(draft, orderIds(state))) {
      pending = false;
      markSavedNow();
      return;
    }
    pending = true;
    clearTimeout(savedTimer);
    savedTimer = null;
    const el = $("saveState");
    if (el) {
      el.textContent = "Saving…";
      el.classList.add("is-saving");
    }
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      flushPending();
    }, 400);
  }

  function flushPending() {
    clearTimeout(pendingTimer);
    pendingTimer = null;
    if (!pending) return;
    if (sameOrder(draft, orderIds(state))) {
      pending = false;
      markSavedNow();
      return;
    }
    pending = false;
    const next = LH.clone(state);
    next.scoreboardOrder = draft.slice();
    if (window.LHSync) next.syncRev = LHSync.nextRev(state, next.syncRev);
    else next.syncRev = Math.max(Date.now(), LH.num(next.syncRev, 0) + 1);
    state = LH.save(next);
    draft = orderIds(state);
    LH.sendCommand({ type: "reload", source: "scores" });
    if (window.LHSync) LHSync.publish(state);
    flashSaving();
    syncDom();
  }

  function setTeamPosition(teamId, position) {
    const from = draft.indexOf(teamId);
    if (from < 0) return;
    const to = Math.max(0, Math.min(draft.length - 1, position - 1));
    if (from !== to) {
      const otherId = draft[to];
      draft[to] = teamId;
      draft[from] = otherId;
    }
    syncDom();
    queueSave();
  }

  function onFocusIn(event) {
    const el = event.target.closest("[data-position-input]");
    if (!el) return;
    setTimeout(() => {
      if (document.activeElement === el) {
        try { el.select(); } catch (e) {}
      }
    }, 0);
  }

  function onInput(event) {
    const el = event.target.closest("[data-position-input]");
    if (!el || !ready) return;
    const teamId = el.dataset.positionInput;
    const digits = String(el.value || "").replace(/\D/g, "");
    el.classList.remove("is-invalid");
    if (!digits) {
      el.value = "";
      return;
    }
    const total = draft.length;
    const digit = digits.slice(-1);
    const pos = parseInt(digit, 10);
    if (pos >= 1 && pos <= total) {
      el.value = digit;
      setTeamPosition(teamId, pos);
      return;
    }
    const current = draft.indexOf(teamId) + 1;
    el.value = current > 0 ? String(current) : "";
    el.classList.add("is-invalid");
    toast(`Enter a position from 1 to ${total}.`, true);
    try { el.select(); } catch (e) {}
  }

  function onFocusOut(event) {
    const el = event.target.closest("[data-position-input]");
    if (!el) return;
    const teamId = el.dataset.positionInput;
    const pos = draft.indexOf(teamId) + 1;
    el.classList.remove("is-invalid");
    if (pos > 0) el.value = String(pos);
    if (pending) flushPending();
  }

  function onKeyDown(event) {
    const el = event.target.closest("[data-position-input]");
    if (!el) return;
    if (event.key === "Enter") {
      event.preventDefault();
      el.blur();
    }
  }

  /* ---------- sync + init ---------- */

  function reloadFromStore() {
    state = LH.load();
    if (!pending) draft = orderIds(state);
    applyTheme();
    renderList();
    syncDom(!pending);
  }

  function init() {
    applyTheme();
    if (!ready) {
      showLoadingUi();
      readyTimer = setTimeout(unlockWhenReady, 3000);
    }
    renderList();
    syncDom();

    const main = $("scoresMain");
    if (main) {
      main.addEventListener("input", onInput);
      main.addEventListener("focusin", onFocusIn);
      main.addEventListener("focusout", onFocusOut);
      main.addEventListener("keydown", onKeyDown);
    }

    window.addEventListener("lh:state", (event) => {
      if (!event.detail || !event.detail.remote) return;
      reloadFromStore();
      if (!ready) unlockWhenReady();
    });
    window.addEventListener("storage", (event) => {
      if (event.key === LH.THEME_KEY) { applyTheme(); return; }
      if (event.key === LH.STATE_KEY && event.newValue) reloadFromStore();
    });
    window.addEventListener("pagehide", flushPending);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushPending();
    });

    if (window.LHSync) {
      LHSync.onStatus(updateSyncUi);
      LHSync.init("admin");
    } else {
      unlockWhenReady();
    }

    clearInterval(tickHandle);
    tickHandle = setInterval(() => {
      const clk = $("scoresClock");
      if (clk) clk.textContent = LH.formatClock(new Date());
    }, 1000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
