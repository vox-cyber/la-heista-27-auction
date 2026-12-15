/* La Heista '27 Auction Game — friendly show admin. Everything saves by itself. */
(() => {
  "use strict";

  const LH = window.LH;
  const V = window.LHAdminViews;
  const $ = (id) => document.getElementById(id);
  const q = (sel, root = document) => root.querySelector(sel);
  const qa = (sel, root = document) => [...root.querySelectorAll(sel)];
  const pad2 = (n) => String(n).padStart(2, "0");
  const attr = (v) => (window.CSS && CSS.escape ? CSS.escape(String(v)) : String(v).replace(/["\\]/g, "\\$&"));

  let state = LH.load();
  let toastTimer = null;
  let savedTimer = null;
  let tickHandle = null;
  let lastZeroEndsAt = null;
  let zeroRefreshKey = null;
  let main = null;

  /* ---------- small helpers ---------- */

  function fmtTime(totalSec) {
    const s = Math.max(0, Math.ceil(totalSec));
    return pad2(Math.floor(s / 60)) + ":" + pad2(s % 60);
  }

  function timerRemaining() {
    if (state.timer.running && state.timer.endsAt) return Math.max(0, (state.timer.endsAt - Date.now()) / 1000);
    return Math.max(0, state.timer.remainingSec || 0);
  }

  function effectiveView() {
    let scene = state.phase.scene;
    let roundPhase = state.phase.roundPhase || "intro";
    if (scene === "reveal") { scene = "round"; roundPhase = "reveal"; }
    else if (scene === "summary") { scene = "round"; roundPhase = "summary"; }
    if (scene === "round" && !["intro", "live", "reveal", "summary"].includes(roundPhase)) roundPhase = "intro";
    return { scene, roundPhase };
  }

  function screenValue(view) {
    return view.scene === "round" ? "round-" + view.roundPhase : view.scene;
  }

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

  function flashSaving() {
    const el = $("saveState");
    if (!el) return;
    el.textContent = "Saving…";
    el.classList.add("is-saving");
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => {
      el.textContent = "All changes saved";
      el.classList.remove("is-saving");
    }, 500);
  }

  function updateSyncUi(status) {
    const el = $("syncState");
    if (!el) return;
    el.classList.remove("is-online", "is-connecting", "is-offline");
    if (status === "online") {
      el.classList.add("is-online");
      el.textContent = "Live on projector";
      el.title = "Connected. Changes update the projector and scoreboard on other devices.";
    } else if (status === "connecting") {
      el.classList.add("is-connecting");
      el.textContent = "Connecting…";
      el.title = "Trying to reach the projector.";
    } else {
      el.classList.add("is-offline");
      el.textContent = "Offline — retrying";
      el.title = "No connection to the projector right now. Changes stay saved on this device and are sent when it reconnects.";
    }
  }

  function persist(next, message) {
    if (window.LHSync) next.syncRev = LHSync.nextRev(state, next.syncRev);
    state = LH.save(next);
    LH.sendCommand({ type: "reload", source: "admin" });
    if (window.LHSync) LHSync.publish(state);
    flashSaving();
    if (message) toast(message);
    return state;
  }

  function edit(fn, message) {
    const next = LH.clone(state);
    fn(next);
    return persist(next, message);
  }

  function updateHeader() {
    const line = $("adminEventLine");
    if (line) line.textContent = `${state.event.fest || "La Heista"} ${state.event.edition || ""}`.trim();
    const clk = $("adminClock");
    if (clk) clk.textContent = LH.formatClock(new Date());
  }

  /* ---------- timer + show state helpers ---------- */

  function resetTimerForRound(next, round) {
    const mins = Math.max(1, LH.int(round.minutes, 10));
    next.timer = { roundId: round.id, durationSec: mins * 60, remainingSec: mins * 60, endsAt: 0, running: false };
  }

  function pauseTimerInState(next) {
    if (!next.timer.running) return;
    const rem = Math.max(0, Math.ceil((next.timer.endsAt - Date.now()) / 1000));
    next.timer.running = false;
    next.timer.remainingSec = rem;
    next.timer.endsAt = 0;
  }

  function applyAllPending(nextState, roundId) {
    let next = nextState;
    let count = 0;
    const source = next.rounds.find((r) => r.id === roundId);
    if (!source) return { state: next, count };
    for (const sit of source.situations.slice()) {
      const round = next.rounds.find((r) => r.id === roundId);
      const current = round && round.situations.find((s) => s.id === sit.id);
      if (!current || current.applied) continue;
      const result = LH.applySituation(next, roundId, sit.id);
      if (!result.error) { next = result.state; count += 1; }
    }
    return { state: next, count };
  }

  function timerControlAllowed() {
    const view = effectiveView();
    const round = LH.currentRound(state);
    return view.scene === "round" && ["intro", "live"].includes(view.roundPhase) && round.type !== "mystery";
  }

  function nextAction() {
    const view = effectiveView();
    const round = LH.currentRound(state);
    const scene = view.scene;
    const rp = view.roundPhase;
    const allOpen = LH.allBoxesRevealed(state);

    if (scene === "standby") {
      return { label: "Show the rules", action: "rules", hint: "Opens the rules and resource prices on the projector." };
    }
    if (scene === "rules") {
      return { label: `Start Round ${pad2(round.number)} · ${round.title}`, action: "begin-round", arg: round.id, hint: "Shows the round introduction and gets the timer ready." };
    }
    if (scene === "round") {
      if (rp === "intro") {
        const paused = state.timer.remainingSec > 0 && state.timer.remainingSec < (state.timer.durationSec || 0);
        return { label: paused ? "Continue the timer" : "Start the timer", action: "start-timer", hint: "Shows the live board and starts the clock for this round." };
      }
      if (rp === "live") {
        return { label: "Show the situations", action: "show-situations", hint: "Applies the crisis and hike cards, then shows them on the projector." };
      }
      if (rp === "reveal") {
        return { label: "Show the round summary", action: "show-summary", hint: "Shows the standings after this round's situations." };
      }
      const idx = state.rounds.findIndex((r) => r.id === round.id);
      const next = state.rounds[idx + 1];
      if (next) {
        if (next.type === "mystery") {
          return { label: "Go to mystery boxes", action: "mystery", hint: `Round ${pad2(next.number)} is the mystery-box finale.` };
        }
        return { label: `Start Round ${pad2(next.number)} · ${next.title}`, action: "begin-round", arg: next.id, hint: "Moves to the next round introduction and resets the timer." };
      }
      if (allOpen || !state.settings.requireAllBoxes) {
        return { label: "Show final standings", action: "final", hint: "The final board is ready." };
      }
      if (state.rounds.some((r) => r.type === "mystery")) {
        return { label: "Go to mystery boxes", action: "mystery", hint: "Open the mystery boxes before the final standings." };
      }
    }
    if (scene === "mystery") {
      if (allOpen || !state.settings.requireAllBoxes) {
        return {
          label: "Show final standings",
          action: "final",
          hint: allOpen ? "Every box is open. The final board is ready." : "Mystery boxes are not required. You can show the final board now."
        };
      }
      return null;
    }
    if (scene === "final") {
      return { label: "Back to the title screen", action: "standby", hint: "" };
    }
    return null;
  }

  function updateNowStatus() {
    const view = effectiveView();
    const scene = view.scene;
    const rp = view.roundPhase;
    const round = LH.currentRound(state);
    const openCount = state.teams.filter((t) => state.revealed[t.id]).length;
    const allOpen = LH.allBoxesRevealed(state);
    const next = nextAction();
    let screen = "";
    let hint = "";

    if (scene === "standby") {
      screen = "Title screen";
    } else if (scene === "rules") {
      screen = "Rules and prices";
      hint = "The room rules, resource prices and round schedule are on screen.";
    } else if (scene === "round") {
      const base = `Round ${pad2(round.number)} · ${round.title}`;
      if (rp === "intro") {
        screen = base + " — Introduction";
        hint = "The round introduction is on screen. Start the timer when the teams are ready.";
      } else if (rp === "live") {
        screen = base + " — In progress";
        if (state.timer.running && timerRemaining() > 0) hint = "The live board and timer are running on the projector.";
        else if (timerRemaining() <= 0) hint = "Time is up. Show the situations when ready.";
        else hint = "The live board is on screen. Start the timer when teams are ready.";
      } else if (rp === "reveal") {
        screen = base + " — Situations";
        hint = "Both situations are on screen. Their effects are already in the scores.";
      } else {
        screen = base + " — Summary";
        hint = "The standings after this round are on screen.";
      }
    } else if (scene === "mystery") {
      screen = "Mystery boxes";
    } else if (scene === "final") {
      screen = "Final standings";
      const w = LH.rankedTeams(state)[0];
      hint = w ? `Winner: ${w.name} with ${LH.money(w.total)} ${state.event.currency || "pts"}.` : "Final standings are on screen.";
    }

    if (scene === "standby") hint = next ? next.hint : "The title screen is on the projector.";
    if (scene === "rules" || (scene === "round" && rp === "summary")) hint = next ? `${hint} ${next.hint}` : hint;
    if (scene === "mystery") {
      hint = allOpen || !state.settings.requireAllBoxes
        ? (next ? next.hint : "The final board is ready.")
        : `${openCount} of ${state.teams.length} boxes opened. Open every box to unlock the final standings.`;
    }
    if (scene === "final" && next) hint = `${hint} Press the button to return to the title.`;

    $("nowScreen").textContent = screen;
    $("nowHint").textContent = hint;

    const steps = $("nowSteps");
    const backToTitle = scene !== "standby" && !(next && next.action === "standby")
      ? `<button class="big-btn soft" type="button" data-next-action="standby">Back to title screen</button>`
      : "";
    if (next) {
      steps.innerHTML = `<button class="big-btn primary" type="button" data-next-action="${attr(next.action)}" data-next-arg="${LH.esc(next.arg || "")}">${LH.esc(next.label)}</button>${backToTitle}`;
    } else {
      steps.innerHTML = `<button class="big-btn" type="button" disabled>Open all mystery boxes first</button>${backToTitle}`;
    }

    $("nowOptIntro").textContent = `Round ${pad2(round.number)} · Introduction`;
    $("nowOptLive").textContent = `Round ${pad2(round.number)} · Live board`;
    $("nowOptReveal").textContent = `Round ${pad2(round.number)} · Situations`;
    $("nowOptSummary").textContent = `Round ${pad2(round.number)} · Summary`;
    $("nowOptFinal").disabled = Boolean(state.settings.requireAllBoxes && !allOpen);
    $("nowRoundSelect").value = round.id;
    $("nowScreenSelect").value = screenValue(view);
    $("nowRoundLabel").textContent = `Round ${pad2(round.number)} · ${round.title}`;

    const allowed = timerControlAllowed();
    $("nowTimerToggle").disabled = !allowed;
    $("nowTimerReset").disabled = !allowed;
    if ($("nowTimerSkip")) $("nowTimerSkip").disabled = !allowed || timerRemaining() <= 0;
    updateNowTimer();
  }

  function updateNowTimer() {
    const el = $("nowTimer");
    if (!el) return;
    const view = effectiveView();
    const round = LH.currentRound(state);
    const rem = timerRemaining();
    const running = state.timer.running && rem > 0;
    const total = state.timer.durationSec || round.minutes * 60;
    el.textContent = fmtTime(rem);
    el.className = "admin-timer" + (rem <= 10 ? " is-danger" : rem <= 60 ? " is-warn" : "");

    let hint = "";
    let label = "Start timer";
    if (!timerControlAllowed()) {
      if (view.scene === "mystery") hint = "Mystery boxes do not use the round timer.";
      else if (view.scene === "final") hint = "The show is at the final standings.";
      else if (view.scene === "round") hint = "The timer is finished for this round.";
      else hint = "Timers run inside a round. Choose a round to begin.";
    } else if (running) {
      hint = "Timer is running on the projector. Press Stop timer to pause it.";
      label = "Stop timer";
    } else if (rem <= 0) {
      hint = "Time is up. Press the big next button to show the situations.";
      label = "Start again";
    } else if (rem < total - 0.5) {
      hint = "Timer is stopped. Press Continue timer when ready.";
      label = "Continue timer";
    } else {
      hint = "Timer is ready. Press Start timer when teams are ready.";
      label = "Start timer";
    }
    $("nowTimerHint").textContent = hint;
    $("nowTimerToggle").textContent = label;
    const skipBtn = $("nowTimerSkip");
    if (skipBtn) skipBtn.disabled = !timerControlAllowed() || rem <= 0;

    if (state.timer.running && rem <= 0 && state.timer.endsAt && lastZeroEndsAt !== state.timer.endsAt) {
      lastZeroEndsAt = state.timer.endsAt;
      if (state.settings.sound) beep();
    }
  }

  function beep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.5);
      setTimeout(() => { try { ctx.close(); } catch (e) {} }, 900);
    } catch (e) {}
  }

  function tick() {
    updateHeader();
    updateNowTimer();
    const rem = timerRemaining();
    const key = state.timer.running && rem <= 0 && state.timer.endsAt ? state.timer.endsAt : null;
    if (key && key !== zeroRefreshKey) {
      zeroRefreshKey = key;
      updateNowStatus();
    }
  }

  /* ---------- show actions ---------- */

  function beginRound(roundId) {
    const source = state.rounds.find((r) => r.id === roundId) || LH.currentRound(state);
    edit((next) => {
      const round = next.rounds.find((r) => r.id === source.id) || source;
      next.phase.roundId = round.id;
      resetTimerForRound(next, round);
      next.phase.scene = round.type === "mystery" ? "mystery" : "round";
      next.phase.roundPhase = "intro";
    });
    zeroRefreshKey = null;
    lastZeroEndsAt = null;
    updateNowStatus();
  }

  function goScreen(value) {
    const view = effectiveView();
    if (view.scene === "mystery" && value === "mystery") { updateNowStatus(); return; }
    const allOpen = LH.allBoxesRevealed(state);
    if (value === "final" && state.settings.requireAllBoxes && !allOpen) {
      toast("Open all mystery boxes first. The final standings unlock after every box is open.", true);
      updateNowStatus();
      return;
    }

    let next = LH.clone(state);
    let appliedCount = 0;

    if (value === "mystery") {
      const mr = next.rounds.find((r) => r.type === "mystery") || next.rounds[next.rounds.length - 1];
      if (mr) {
        next.phase.roundId = mr.id;
        resetTimerForRound(next, mr);
      } else {
        pauseTimerInState(next);
      }
      next.phase.scene = "mystery";
      next.phase.roundPhase = "intro";
    } else if (value.startsWith("round-")) {
      const phase = value.slice(6);
      if (phase === "reveal" || phase === "summary") {
        const applied = applyAllPending(next, next.phase.roundId);
        next = applied.state;
        appliedCount = applied.count;
      }
      next.phase.scene = "round";
      next.phase.roundPhase = ["intro", "live", "reveal", "summary"].includes(phase) ? phase : "intro";
      if (phase !== "live") pauseTimerInState(next);
    } else {
      next.phase.scene = ["standby", "rules", "final"].includes(value) ? value : "standby";
      next.phase.roundPhase = "intro";
      pauseTimerInState(next);
    }

    persist(next);
    zeroRefreshKey = null;
    lastZeroEndsAt = null;
    updateNowStatus();
    if (appliedCount) toast(appliedCount === 1 ? "Situation applied to the scores." : "Both situations applied to the scores.");
  }

  function runNextStep(action, arg) {
    if (action === "rules") return goScreen("rules");
    if (action === "begin-round") return beginRound(arg || state.phase.roundId);
    if (action === "start-timer") return timerAction("toggle");
    if (action === "show-situations") return goScreen("round-reveal");
    if (action === "show-summary") return goScreen("round-summary");
    if (action === "mystery") return goScreen("mystery");
    if (action === "final") return goScreen("final");
    if (action === "standby") return goScreen("standby");
    return null;
  }

  function timerAction(kind) {
    if (!timerControlAllowed()) {
      toast("Choose a round first, then start its timer.", true);
      return;
    }
    if (kind === "reset") {
      edit((next) => {
        const round = next.rounds.find((r) => r.id === next.phase.roundId) || next.rounds[0];
        resetTimerForRound(next, round);
      });
      zeroRefreshKey = null;
      lastZeroEndsAt = null;
      updateNowStatus();
      return;
    }

    if (kind === "skip") {
      /* End the countdown right now and show the live board at 00:00.
         The big next button then says "Show the situations". */
      const round = LH.currentRound(state);
      edit((next) => {
        const r = next.rounds.find((x) => x.id === round.id) || round;
        const mins = Math.max(1, LH.int(r.minutes, 10));
        next.phase.roundId = r.id;
        next.phase.scene = "round";
        next.phase.roundPhase = "live";
        next.timer = { roundId: r.id, durationSec: mins * 60, remainingSec: 0, endsAt: 0, running: false };
      });
      zeroRefreshKey = null;
      lastZeroEndsAt = null;
      updateNowStatus();
      toast("Time skipped. The next button is Show the situations.");
      return;
    }

    const running = state.timer.running && timerRemaining() > 0;
    if (running) {
      edit((next) => { pauseTimerInState(next); });
      updateNowStatus();
      return;
    }

    const round = LH.currentRound(state);
    const total = Math.max(1, round.minutes * 60);
    let rem = timerRemaining();
    if (!rem || rem <= 0.05 || state.timer.roundId !== round.id) rem = total;

    edit((next) => {
      next.phase.scene = "round";
      next.phase.roundPhase = "live";
      next.timer.roundId = round.id;
      next.timer.durationSec = total;
      next.timer.remainingSec = Math.ceil(rem);
      next.timer.running = true;
      next.timer.endsAt = Date.now() + rem * 1000;
    });
    zeroRefreshKey = null;
    lastZeroEndsAt = null;
    updateNowStatus();
  }

  /* ---------- mystery boxes ---------- */

  function openBoxFor(teamId) {
    const team = LH.teamById(state, teamId);
    if (!team) return;
    if (state.revealed[teamId]) { toast(`${team.name}'s box is already open.`, true); return; }
    const result = LH.revealBox(state, teamId);
    if (result.error) { toast(result.error, true); return; }
    const box = result.box;
    persist(result.state);
    const allOpen = LH.allBoxesRevealed(state);
    toast(`Box ${box.id} opened for ${team.name}: ${LH.boxLabel(box)}.` + (allOpen && state.settings.requireAllBoxes ? " All boxes are open — final standings are ready." : ""));
    renderAll();
  }

  function restoreBoxReveal(next, team) {
    const rev = next.revealed[team.id];
    if (!rev) return false;
    team.establishmentAsset = Math.max(0, LH.int(rev.before, team.establishmentAsset));
    if (typeof rev.prevNote === "string") team.note = rev.prevNote;
    else if (/^Box\s/.test(LH.str(team.note))) team.note = "";
    delete next.revealed[team.id];
    return true;
  }

  function openNextBox() {
    const unrevealed = state.teams.filter((t) => !state.revealed[t.id]);
    if (!unrevealed.length) { toast("All boxes are already open."); return; }
    const nextTeam = unrevealed.find((t) => state.boxAssignments[t.id]);
    if (!nextTeam) { toast("Assign a box to each remaining team before opening them.", true); return; }
    openBoxFor(nextTeam.id);
  }

  function openAllBoxes() {
    let next = LH.clone(state);
    let count = 0;
    for (const t of next.teams.slice()) {
      if (next.revealed[t.id]) continue;
      const result = LH.revealBox(next, t.id);
      if (!result.error) { next = result.state; count += 1; }
    }
    if (!count) { toast("All boxes are already open."); return; }
    persist(next, count === 1 ? "1 box opened. Final standings are ready." : `All ${count} boxes opened. Final standings are ready.`);
    renderAll();
  }

  function assignBox(teamId, boxId) {
    const team = LH.teamById(state, teamId);
    if (!team || state.boxAssignments[teamId] === boxId) return;
    const rev = state.revealed[teamId];
    /* A box belongs to one team only. Taking a box that another team already
       holds releases that team; if either open box loses its box, undo it. */
    const displaced = boxId
      ? state.teams.find((t) => t.id !== teamId && state.boxAssignments[t.id] === boxId) || null
      : null;
    const displacedRev = displaced ? state.revealed[displaced.id] : null;
    if (rev || displacedRev) {
      const msg = rev
        ? `${team.name}'s box is already open. Change the box and remove the old effect?`
        : `${displaced.name}'s open box is being reassigned. Continue and remove its effect?`;
      if (!confirm(msg)) { renderAll(); return; }
    }
    edit((next) => {
      const t = LH.teamById(next, teamId);
      restoreBoxReveal(next, t);
      next.teams.forEach((other) => {
        if (other.id === teamId) return;
        if (boxId && next.boxAssignments[other.id] === boxId) {
          restoreBoxReveal(next, other);
          next.boxAssignments[other.id] = "";
        }
      });
      next.boxAssignments[teamId] = boxId || "";
      next.audit.push({ id: LH.uid("a"), at: LH.nowIso(), action: "box-assign", details: boxId ? `${team.name} box set to ${boxId}` : `${team.name} box unassigned` });
    }, rev || displacedRev ? "Box changed. The old box result was removed." : "Box assignment changed.");
    renderAll();
  }

  /* ---------- live DOM refreshes after edits ---------- */

  function updateTeamTotalDom(teamId) {
    const team = LH.teamById(state, teamId);
    if (!team) return;
    const total = q(`[data-team-total="${attr(teamId)}"]`);
    if (total) total.innerHTML = V.teamTotalHtml(state, team);
    const count = q(`[data-team-count="${attr(teamId)}"]`);
    if (count) count.textContent = `${team.resources.length} of ${state.settings.maxResources} resources`;
    const title = q(`[data-team-title="${attr(teamId)}"]`);
    if (title) title.textContent = team.name;
  }

  function refreshAllTeamTotals() {
    state.teams.forEach((t) => updateTeamTotalDom(t.id));
  }

  function refreshResourceStatus(resId) {
    const res = LH.resourceById(state, resId);
    if (!res) return;
    const status = V.resourceStatus(state, res);
    qa(`[data-resource-status="${attr(resId)}"]`).forEach((el) => {
      el.textContent = status.text;
      el.className = "tag " + status.cls;
    });
  }

  function refreshResourceLabels(resId) {
    const res = LH.resourceById(state, resId);
    if (!res) return;
    qa(`[data-resource-check-name="${attr(resId)}"]`).forEach((el) => { el.textContent = res.name; });
    qa(`[data-resource-check-price="${attr(resId)}"]`).forEach((el) => { el.textContent = LH.money(res.price); });
  }

  function refreshBoxOptionLabels(boxId) {
    const box = state.boxes.find((b) => b.id === boxId);
    if (!box) return;
    qa(`option[data-box-option="${attr(boxId)}"]`).forEach((opt) => {
      opt.textContent = `Box ${box.id} · ${LH.boxLabel(box)} · ${box.title}`;
    });
  }

  function refreshTeamLabels(teamId) {
    const team = LH.teamById(state, teamId);
    if (!team) return;
    qa(`[data-box-team-name="${attr(teamId)}"]`).forEach((el) => { el.textContent = team.name; });
    qa(`[data-box-team-est="${attr(teamId)}"]`).forEach((el) => { el.textContent = team.establishment || "No establishment"; });
  }

  function updateRoundLabels(roundId) {
    const round = LH.roundById(state, roundId);
    if (!round) return;
    qa(`[data-round-summary-title="${attr(roundId)}"]`).forEach((el) => { el.textContent = round.title; });
    qa(`[data-round-meta="${attr(roundId)}"]`).forEach((el) => { el.textContent = V.roundMetaText(round); });
    const opt = q(`#nowRoundSelect option[value="${attr(roundId)}"]`);
    if (opt) opt.textContent = `Round ${pad2(round.number)} · ${round.title}`;
  }

  function syncSituationDom(roundId, sitId) {
    const round = LH.roundById(state, roundId);
    const sit = round && round.situations.find((s) => s.id === sitId);
    const card = q(`[data-round-card="${attr(roundId)}"] [data-situation-card="${attr(sitId)}"]`);
    if (!sit || !card) return;
    const impact = q('[data-situation-field="impact"]', card);
    const kind = q('[data-situation-field="kind"]', card);
    const tag = q("[data-situation-tag]", card);
    if (impact) impact.value = LH.int(sit.impact, 0);
    if (kind) kind.value = sit.kind;
    if (tag) { tag.textContent = V.sitTagText(sit); tag.className = "tag " + sit.kind; }
  }

  function syncBoxDom(boxId) {
    const box = state.boxes.find((b) => b.id === boxId);
    const card = q(`[data-box-card="${attr(boxId)}"]`);
    if (!box || !card) return;
    const pctField = q("[data-box-percent]", card);
    if (pctField) pctField.hidden = box.factor !== null && box.factor !== undefined;
    const impact = q('[data-box-field="impact"]', card);
    if (impact) impact.value = LH.int(box.impact, 0);
    const select = q('[data-box-field="effect"]', card);
    if (select) {
      const key = V.boxEffectKey(box);
      if (![...select.options].some((o) => o.value === key)) {
        const opt = document.createElement("option");
        opt.value = key;
        opt.textContent = "×" + box.factor;
        select.appendChild(opt);
      }
      select.value = key;
    }
    const badge = q("[data-box-badge]", card);
    if (badge) { badge.textContent = V.boxBadgeText(box); badge.className = "tag " + box.kind; }
    refreshBoxOptionLabels(boxId);
  }

  function handleResourceToggle(el) {
    const teamId = el.dataset.teamId;
    const resId = el.dataset.resourceCheck;
    const checked = el.checked;
    const team = LH.teamById(state, teamId);
    const res = LH.resourceById(state, resId);
    if (!team || !res) { el.checked = !checked; return; }
    const owner = LH.ownerOfResource(state, resId);

    if (checked) {
      if (owner && owner.id !== teamId) {
        el.checked = false;
        toast(`${res.name} already belongs to ${owner.name}. Untick it there first.`, true);
        return;
      }
      if (team.resources.length >= state.settings.maxResources) {
        el.checked = false;
        toast(`${team.name} already has ${state.settings.maxResources} resources, the limit.`, true);
        return;
      }
      if (team.resources.includes(resId)) return;
      edit((next) => {
        const t = LH.teamById(next, teamId);
        const r = LH.resourceById(next, resId);
        t.resources.push(resId);
        r.stock = 0;
        r.sold = Math.max(1, LH.int(r.sold, 0));
      }, `${res.name} added to ${team.name}.`);
    } else {
      edit((next) => {
        const t = LH.teamById(next, teamId);
        const r = LH.resourceById(next, resId);
        t.resources = t.resources.filter((id) => id !== resId);
        r.stock = 1;
        r.sold = Math.max(0, LH.int(r.sold, 0) - 1);
      }, `${res.name} removed from ${team.name}.`);
    }

    const label = el.closest(".check-line");
    if (label) label.classList.toggle("is-checked", el.checked);
    updateTeamTotalDom(teamId);
    refreshResourceStatus(resId);
  }

  /* ---------- text input handler (saves while typing) ---------- */

  function handleTextInput(el) {
    if (el.matches("[data-event-field]")) {
      const field = el.dataset.eventField;
      edit((next) => { next.event[field] = el.value; });
      if (field === "fest" || field === "edition") updateHeader();
      return true;
    }
    if (el.matches("[data-rule-field]")) {
      const field = el.dataset.ruleField;
      edit((next) => { next.rules[field] = el.value; });
      return true;
    }
    if (el.matches("[data-rule-step]")) {
      const idx = Number(el.dataset.ruleStep);
      edit((next) => { if (next.rules.steps[idx] !== undefined) next.rules.steps[idx] = el.value; });
      return true;
    }
    if (el.matches("[data-resource-field]")) {
      if (el.dataset.resourceField !== "name") return true;
      const id = el.dataset.resourceId;
      edit((next) => { const r = next.resources.find((x) => x.id === id); if (r) r.name = el.value; });
      refreshResourceLabels(id);
      return true;
    }
    if (el.matches("[data-team-field]")) {
      const id = el.dataset.teamId;
      const field = el.dataset.teamField;
      if (field === "short") el.value = el.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
      edit((next) => { const t = next.teams.find((x) => x.id === id); if (t) t[field] = el.value; });
      if (field === "short") {
        const t = LH.teamById(state, id);
        if (t && !el.value.trim()) el.value = t.short;
      }
      if (field === "name") updateTeamTotalDom(id);
      if (field === "name" || field === "establishment") refreshTeamLabels(id);
      return true;
    }
    if (el.matches("[data-round-field]")) {
      const id = el.dataset.roundId;
      const field = el.dataset.roundField;
      edit((next) => { const r = next.rounds.find((x) => x.id === id); if (r) r[field] = el.value; });
      if (field === "title") { updateRoundLabels(id); updateNowStatus(); }
      return true;
    }
    if (el.matches("[data-situation-field]")) {
      const roundId = el.dataset.roundId;
      const sitId = el.dataset.situationId;
      const field = el.dataset.situationField;
      edit((next) => {
        const r = next.rounds.find((x) => x.id === roundId);
        const s = r && r.situations.find((x) => x.id === sitId);
        if (s) s[field] = el.value;
      });
      return true;
    }
    if (el.matches("[data-box-field]")) {
      const id = el.dataset.boxId;
      const field = el.dataset.boxField;
      edit((next) => { const b = next.boxes.find((x) => x.id === id); if (b) b[field] = el.value; });
      if (field === "title" || field === "note") refreshBoxOptionLabels(id);
      return true;
    }
    return false;
  }

  /* ---------- change handler (numbers, selects, colours, checkboxes) ---------- */

  function handleChange(el) {
    if (el.id === "nowRoundSelect") { beginRound(el.value); return; }
    if (el.id === "nowScreenSelect") { goScreen(el.value); return; }
    if (el.id === "importFile") { handleImport(el); return; }
    if (el.matches("[data-resource-check]")) { handleResourceToggle(el); return; }
    if (el.matches("[data-assignment-team]")) { assignBox(el.dataset.assignmentTeam, el.value); return; }

    if (el.matches("[data-setting-field]")) {
      const field = el.dataset.settingField;
      if (el.type === "checkbox") {
        edit((next) => { next.settings[field] = el.checked; });
        const line = el.closest(".check-line");
        if (line) line.classList.toggle("is-checked", el.checked);
        updateNowStatus();
        return;
      }
      edit((next) => { next.settings[field] = el.value; });
      if (el.type === "number") el.value = state.settings[field];
      if (field === "maxResources") refreshAllTeamTotals();
      updateNowStatus();
      return;
    }

    if (el.matches("[data-event-field]")) {
      if (el.dataset.eventField !== "accent") return;
      edit((next) => { next.event.accent = el.value; });
      return;
    }

    if (el.matches("[data-resource-field]")) {
      if (el.dataset.resourceField !== "price") return;
      const id = el.dataset.resourceId;
      edit((next) => { const r = next.resources.find((x) => x.id === id); if (r) r.price = Math.max(0, LH.int(el.value, 0)); });
      const res = LH.resourceById(state, id);
      if (res) el.value = res.price;
      refreshResourceLabels(id);
      refreshAllTeamTotals();
      return;
    }

    if (el.matches("[data-team-field]")) {
      const id = el.dataset.teamId;
      const field = el.dataset.teamField;
      if (field === "color") {
        edit((next) => { const t = next.teams.find((x) => x.id === id); if (t) t.color = el.value; });
        qa(`[data-team-dot="${attr(id)}"]`).forEach((dot) => { dot.style.background = el.value; });
        return;
      }
      if (field === "short") {
        const t = LH.teamById(state, id);
        if (t) el.value = t.short;
        return;
      }
      if (field === "establishmentAsset" || field === "cash") {
        edit((next) => { const t = next.teams.find((x) => x.id === id); if (t) t[field] = Math.max(0, LH.int(el.value, 0)); });
        const t = LH.teamById(state, id);
        if (t) el.value = t[field];
        updateTeamTotalDom(id);
      }
      return;
    }

    if (el.matches("[data-round-field]")) {
      const id = el.dataset.roundId;
      const field = el.dataset.roundField;
      if (field === "minutes") {
        edit((next) => {
          const r = next.rounds.find((x) => x.id === id);
          if (!r) return;
          r.minutes = Math.max(1, LH.int(el.value, 10));
          if (next.phase.roundId === id && next.timer.roundId === id && !next.timer.running) resetTimerForRound(next, r);
        });
        const r = LH.roundById(state, id);
        if (r) el.value = r.minutes;
        updateRoundLabels(id);
        updateNowStatus();
      } else if (field === "type") {
        edit((next) => { const r = next.rounds.find((x) => x.id === id); if (r) r.type = el.value; });
        updateRoundLabels(id);
        updateNowStatus();
      }
      return;
    }

    if (el.matches("[data-situation-field]")) {
      const roundId = el.dataset.roundId;
      const sitId = el.dataset.situationId;
      const field = el.dataset.situationField;
      if (field === "impact") {
        const value = LH.int(el.value, 0);
        edit((next) => {
          const r = next.rounds.find((x) => x.id === roundId);
          const s = r && r.situations.find((x) => x.id === sitId);
          if (!s) return;
          s.impact = value;
          if (value !== 0) s.kind = value < 0 ? "crisis" : "hike";
        });
        syncSituationDom(roundId, sitId);
      } else if (field === "kind") {
        const kind = el.value === "hike" ? "hike" : "crisis";
        edit((next) => {
          const r = next.rounds.find((x) => x.id === roundId);
          const s = r && r.situations.find((x) => x.id === sitId);
          if (!s) return;
          s.kind = kind;
          if (s.impact !== 0) s.impact = kind === "hike" ? Math.abs(s.impact) : -Math.abs(s.impact);
        });
        syncSituationDom(roundId, sitId);
      }
      return;
    }

    if (el.matches("[data-box-field]")) {
      const id = el.dataset.boxId;
      const field = el.dataset.boxField;
      if (field === "effect") {
        const value = el.value;
        edit((next) => {
          const b = next.boxes.find((x) => x.id === id);
          if (!b) return;
          if (value === "percent") {
            b.factor = null;
            if (!b.impact) b.impact = 10;
            b.kind = b.impact < 0 ? "crisis" : "hike";
          } else {
            const map = { x2: 2, half: 0.5, "x1.5": 1.5 };
            const factor = map[value] !== undefined ? map[value] : Number(value.slice(1));
            if (Number.isFinite(factor) && factor > 0) {
              b.factor = factor;
              b.impact = 0;
              b.kind = factor < 1 ? "crisis" : "hike";
            }
          }
        });
        syncBoxDom(id);
      } else if (field === "impact") {
        edit((next) => {
          const b = next.boxes.find((x) => x.id === id);
          if (!b) return;
          b.factor = null;
          b.impact = LH.int(el.value, 0);
          b.kind = b.impact < 0 ? "crisis" : "hike";
        });
        syncBoxDom(id);
      }
      return;
    }
  }

  /* ---------- backup + reset ---------- */

  function handleImport(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("bad backup");
        if (!confirm("Load this backup? It replaces everything on the projector and scoreboard.")) return;
        persist(LH.normalize(parsed), "Backup loaded.");
        zeroRefreshKey = null;
        lastZeroEndsAt = null;
        renderAll();
      } catch (err) {
        toast("That file is not a valid La Heista backup.", true);
      }
    };
    reader.readAsText(file);
    input.value = "";
  }

  function handleAction(action) {
    if (action === "export") {
      const d = new Date();
      const stamp = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}`;
      LH.downloadJson(`la-heista-27-backup-${stamp}.json`, state);
      toast("Backup file downloaded.");
      return;
    }
    if (action === "import") { const input = $("importFile"); if (input) input.click(); return; }
    if (action === "save-start") {
      LH.saveStart(state);
      toast("Start point saved.");
      renderAll();
      return;
    }
    if (action === "restore-start") {
      const snap = LH.loadStart();
      if (!snap) { toast("No start point saved yet.", true); return; }
      if (!confirm("Restore the saved start point? Current scores and edits will be replaced.")) return;
      persist(LH.normalize(snap), "Start point restored.");
      zeroRefreshKey = null;
      lastZeroEndsAt = null;
      renderAll();
      return;
    }
    if (action === "reset-all") {
      if (!confirm("Reset the show to the starting demo? Current edits and scores will be replaced.")) return;
      if (!confirm("Are you sure? This cannot be undone.")) return;
      persist(LH.normalize(LH.clone(LH.seed)), "Everything reset to the starting demo.");
      zeroRefreshKey = null;
      lastZeroEndsAt = null;
      renderAll();
    }
  }

  /* ---------- render + events ---------- */

  function renderAll() {
    const y = window.scrollY;
    main.innerHTML = V.renderAll(state, Boolean(LH.loadStart()));
    updateHeader();
    updateNowStatus();
    if (Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y);
  }

  function onClick(event) {
    const btn = event.target.closest("button");
    if (!btn || btn.disabled) return;
    if (btn.dataset.timerAction) { timerAction(btn.dataset.timerAction); return; }
    if (btn.dataset.nextAction) { runNextStep(btn.dataset.nextAction, btn.dataset.nextArg || ""); return; }
    if (btn.dataset.openBox) { openBoxFor(btn.dataset.openBox); return; }
    if (btn.dataset.openNext !== undefined) { openNextBox(); return; }
    if (btn.dataset.openAll !== undefined) { openAllBoxes(); return; }
    if (btn.dataset.action) handleAction(btn.dataset.action);
  }

  function onInput(event) {
    const el = event.target;
    if (!el || !el.matches) return;
    if (el.tagName === "TEXTAREA" || el.type === "text") handleTextInput(el);
  }

  function onChange(event) {
    const el = event.target;
    if (!el || !el.matches) return;
    handleChange(el);
  }

  function init() {
    main = $("adminMain");
    applyTheme();
    main.addEventListener("click", onClick);
    main.addEventListener("input", onInput);
    main.addEventListener("change", onChange);
    window.addEventListener("storage", (event) => {
      if (event.key === LH.THEME_KEY) { applyTheme(); return; }
      if (event.key === LH.STATE_KEY && event.newValue) {
        try {
          state = LH.load();
          renderAll();
        } catch (e) {}
      }
    });
    window.addEventListener("lh:state", (event) => {
      if (!event.detail || !event.detail.remote) return;
      try {
        state = LH.load();
        renderAll();
      } catch (e) {}
    });
    if (window.LHSync) {
      LHSync.onStatus(updateSyncUi);
      LHSync.init("admin");
    }
    renderAll();
    clearInterval(tickHandle);
    tickHandle = setInterval(tick, 250);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
