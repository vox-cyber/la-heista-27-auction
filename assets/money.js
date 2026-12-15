/* La Heista '27 — team money dashboard. Edits only each team's cash / credits. */
(() => {
  "use strict";

  const LH = window.LH;
  const $ = (id) => document.getElementById(id);
  const q = (sel, root = document) => root.querySelector(sel);
  const qa = (sel, root = document) => [...root.querySelectorAll(sel)];
  const pad2 = (n) => String(n).padStart(2, "0");
  const attr = (v) => (window.CSS && CSS.escape ? CSS.escape(String(v)) : String(v).replace(/["\\]/g, "\\$&"));
  const MAX_CASH = 999999999;

  function hasLocalState() {
    try { return Boolean(localStorage.getItem(LH.STATE_KEY)); } catch (e) { return false; }
  }

  let state = LH.load();
  let ready = hasLocalState() || !window.LHSync;
  let readyTimer = null;
  let pending = null;
  let pendingTimer = null;
  let toastTimer = null;
  let savedTimer = null;
  let tickHandle = null;

  /* ---------- small helpers ---------- */

  function currency() { return state.event.currency || "pts"; }

  function toast(message, isError = false) {
    const el = $("toast");
    if (!el) return;
    el.textContent = message || "";
    el.className = "admin-toast is-on" + (isError ? " is-error" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = "admin-toast"; }, 3200);
  }

  function markSavedNow() {
    const el = $("saveState");
    if (!el) return;
    clearTimeout(savedTimer);
    el.textContent = "All changes saved";
    el.classList.remove("is-saving");
  }

  function flashSaving() {
    const el = $("saveState");
    if (!el) return;
    el.textContent = "Saving…";
    el.classList.add("is-saving");
    clearTimeout(savedTimer);
    savedTimer = setTimeout(markSavedNow, 450);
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
      el.textContent = "Live on projector";
      el.title = "Connected. Changes update the projector and scoreboard on other devices.";
      if (!ready && window.LHSync) {
        clearTimeout(readyTimer);
        readyTimer = setTimeout(unlockWhenReady, 900);
      }
    } else if (status === "connecting") {
      el.classList.add("is-connecting");
      el.textContent = "Connecting…";
      el.title = "Trying to reach the projector.";
    } else {
      el.classList.add("is-offline");
      el.textContent = "Offline — retrying";
      el.title = "No connection to the projector right now. Changes stay saved on this device and are sent when it reconnects.";
      if (!ready) unlockWhenReady();
    }
  }

  function applyTheme() {
    document.documentElement.dataset.theme = LH.getTheme(state);
  }

  function unlockWhenReady() {
    if (ready) return;
    ready = true;
    clearTimeout(readyTimer);
    document.body.classList.remove("is-loading");
    qa("[data-money-input]").forEach((el) => { el.disabled = false; });
    markSavedNow();
  }

  /* ---------- rendering ---------- */

  function teamCardHtml(t) {
    const id = escAttr(t.id);
    const resText = `${t.resources.length} of ${state.settings.maxResources} resources`;
    const p = LH.teamScoreParts(state, t);
    return `<article class="money-card" data-money-card="${id}" style="--team:${LH.esc(t.color)}">
      <div class="money-card-head">
        <div class="money-team">
          <span class="team-dot" aria-hidden="true"></span>
          <div>
            <h2 class="money-team-name" data-team-name="${id}">${LH.esc(t.name)}</h2>
            <div class="money-team-sub"><span data-team-est="${id}">${LH.esc(t.establishment || "No establishment")}</span> · <span data-team-res="${id}">${LH.esc(resText)}</span></div>
          </div>
        </div>
        <span class="tag neutral" data-team-short="${id}">${LH.esc(t.short)}</span>
      </div>
      <label class="money-field" for="money-${id}">
        <span class="field-label">Money left (credits)</span>
        <span class="money-input-wrap">
          <input class="money-input" id="money-${id}" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="9" autocomplete="off" enterkeyhint="done" data-money-input="${id}" value="${LH.int(t.cash, 0)}" aria-describedby="money-help-${id}" ${ready ? "" : "disabled"}>
          <span class="money-unit" aria-hidden="true">${LH.esc(currency())}</span>
        </span>
      </label>
      <p class="money-help" id="money-help-${id}">Type the number only. It saves by itself.</p>
      <div class="money-card-foot">
        <span class="money-formatted" data-money-formatted="${id}">${LH.money(t.cash)} ${LH.esc(currency())}</span>
        <span class="money-score" data-money-score="${id}">Score now: ${LH.money(p.total)} ${LH.esc(currency())}</span>
      </div>
    </article>`;
  }

  function escAttr(v) { return LH.esc(v); }

  function setText(root, sel, text) {
    const el = q(sel, root);
    if (el && el.textContent !== text) el.textContent = text;
  }

  function refreshTeamCard(teamId) {
    const t = LH.teamById(state, teamId);
    if (!t) return;
    const card = q(`[data-money-card="${attr(teamId)}"]`);
    if (!card) return;
    card.style.setProperty("--team", t.color);
    setText(card, `[data-team-name="${attr(teamId)}"]`, t.name);
    setText(card, `[data-team-est="${attr(teamId)}"]`, t.establishment || "No establishment");
    setText(card, `[data-team-res="${attr(teamId)}"]`, `${t.resources.length} of ${state.settings.maxResources} resources`);
    setText(card, `[data-team-short="${attr(teamId)}"]`, t.short);
    const unit = q(".money-unit", card);
    if (unit) unit.textContent = currency();
    const input = q(`[data-money-input="${attr(teamId)}"]`, card);
    if (input) {
      input.disabled = !ready;
      if (input !== document.activeElement) input.value = String(LH.int(t.cash, 0));
    }
    const part = LH.teamScoreParts(state, t);
    setText(card, `[data-money-formatted="${attr(teamId)}"]`, `${LH.money(t.cash)} ${currency()}`);
    setText(card, `[data-money-score="${attr(teamId)}"]`, `Score now: ${LH.money(part.total)} ${currency()}`);
  }

  function updatePreview(teamId, raw) {
    const t = LH.teamById(state, teamId);
    if (!t) return;
    const card = q(`[data-money-card="${attr(teamId)}"]`);
    if (!card) return;
    const clean = String(raw || "").replace(/[^\d]/g, "");
    const val = clean === "" ? LH.int(t.cash, 0) : Math.min(MAX_CASH, parseInt(clean, 10) || 0);
    const temp = { ...t, cash: val };
    const part = LH.teamScoreParts(state, temp);
    setText(card, `[data-money-formatted="${attr(teamId)}"]`, `${LH.money(val)} ${currency()}`);
    setText(card, `[data-money-score="${attr(teamId)}"]`, `Score now: ${LH.money(part.total)} ${currency()}`);
  }

  function formatScene(state) {
    const view = (() => {
      let scene = state.phase.scene;
      let rp = state.phase.roundPhase || "intro";
      if (scene === "reveal") { scene = "round"; rp = "reveal"; }
      else if (scene === "summary") { scene = "round"; rp = "summary"; }
      if (scene === "round" && !["intro", "live", "reveal", "summary"].includes(rp)) rp = "intro";
      return { scene, rp };
    })();
    const round = LH.currentRound(state);
    if (view.scene === "standby") return "Title screen";
    if (view.scene === "rules") return "Rules and prices";
    if (view.scene === "mystery") return "Mystery boxes";
    if (view.scene === "final") return "Final standings";
    const phase = view.rp === "intro" ? "Intro" : view.rp === "live" ? "Live" : view.rp === "reveal" ? "Situations" : "Summary";
    return `Round ${pad2(round.number)} · ${round.title} — ${phase}`;
  }

  function updateHeader() {
    const line = $("moneyEventLine");
    if (line) line.textContent = `${state.event.fest || "La Heista"} ${state.event.edition || ""}`.trim();
    const now = $("moneyNow");
    if (now) now.textContent = `On projector: ${formatScene(state)}`;
    const clk = $("moneyClock");
    if (clk) clk.textContent = LH.formatClock(new Date());
  }

  function refreshTeams() {
    const list = $("moneyList");
    if (!list) return;
    const ids = state.teams.map((t) => t.id).join("|");
    if (list.dataset.teamIds !== ids) {
      list.innerHTML = state.teams.map(teamCardHtml).join("");
      list.dataset.teamIds = ids;
    }
    state.teams.forEach((t) => refreshTeamCard(t.id));
    updateHeader();
  }

  /* ---------- saving money ---------- */

  function persistTeamCash(teamId, raw) {
    const t = LH.teamById(state, teamId);
    if (!t) return false;
    const clean = String(raw || "").replace(/[^\d]/g, "").slice(0, 9);
    if (clean === "") return false;
    const value = Math.max(0, Math.min(MAX_CASH, parseInt(clean, 10) || 0));
    if (value === LH.int(t.cash, 0)) return true;

    const next = LH.clone(state);
    const nt = LH.teamById(next, teamId);
    if (!nt) return false;
    nt.cash = value;
    next.audit.push({
      id: LH.uid("a"),
      at: LH.nowIso(),
      action: "cash-set",
      details: `${nt.name} money set to ${LH.money(value)} pts`
    });
    if (window.LHSync) next.syncRev = LHSync.nextRev(state, next.syncRev);
    else next.syncRev = Math.max(Date.now(), LH.num(next.syncRev, 0) + 1);

    state = LH.save(next);
    LH.sendCommand({ type: "reload", source: "money" });
    if (window.LHSync) LHSync.publish(state);
    flashSaving();
    refreshTeams();
    return true;
  }

  function flushPending() {
    clearTimeout(pendingTimer);
    pendingTimer = null;
    if (!pending) return;
    const item = pending;
    pending = null;
    persistTeamCash(item.teamId, item.raw);
  }

  function queueCash(teamId, raw) {
    const clean = String(raw || "").replace(/[^\d]/g, "").slice(0, 9);
    if (clean === "") {
      clearTimeout(pendingTimer);
      pendingTimer = null;
      pending = null;
      markSavedNow();
      return;
    }
    pending = { teamId, raw: clean };
    const el = $("saveState");
    if (el) {
      el.textContent = "Saving…";
      el.classList.add("is-saving");
    }
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      flushPending();
    }, 400);
  }

  function onInput(event) {
    const el = event.target.closest("[data-money-input]");
    if (!el || !ready) return;
    const clean = el.value.replace(/[^\d]/g, "").slice(0, 9);
    if (el.value !== clean) el.value = clean;
    const teamId = el.dataset.moneyInput;
    updatePreview(teamId, clean);
    queueCash(teamId, clean);
  }

  function onChange(event) {
    const el = event.target.closest("[data-money-input]");
    if (!el) return;
    if (pending && pending.teamId === el.dataset.moneyInput) flushPending();
  }

  function onFocusOut(event) {
    const el = event.target.closest("[data-money-input]");
    if (!el) return;
    if (pending && pending.teamId === el.dataset.moneyInput) flushPending();
    const teamId = el.dataset.moneyInput;
    const t = LH.teamById(state, teamId);
    if (t) el.value = String(LH.int(t.cash, 0));
    refreshTeamCard(teamId);
  }

  function onKeyDown(event) {
    const el = event.target.closest("[data-money-input]");
    if (!el) return;
    if (event.key === "Enter") {
      event.preventDefault();
      el.blur();
    }
  }

  /* ---------- sync + init ---------- */

  function reloadFromStore() {
    try {
      state = LH.load();
      applyTheme();
      refreshTeams();
    } catch (e) {}
  }

  function init() {
    applyTheme();
    if (!ready) {
      showLoadingUi();
      document.body.classList.add("is-loading");
      readyTimer = setTimeout(unlockWhenReady, 3000);
    } else {
      markSavedNow();
    }
    refreshTeams();

    const main = $("moneyMain");
    if (main) {
      main.addEventListener("input", onInput);
      main.addEventListener("change", onChange);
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
      const clk = $("moneyClock");
      if (clk) clk.textContent = LH.formatClock(new Date());
    }, 1000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
