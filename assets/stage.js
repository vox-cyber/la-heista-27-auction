/* La Heista '27 Auction Game — read-only projector stage. Admin writes, stage shows. */
(() => {
  "use strict";

  const LH = window.LH;
  const $ = (id) => document.getElementById(id);
  const qa = (sel, root = document) => [...root.querySelectorAll(sel)];

  let state = LH.load();
  let lastRaw = rawState();
  let tickHandle = null;

  function rawState() {
    try { return localStorage.getItem(LH.STATE_KEY) || ""; } catch (e) { return ""; }
  }

  function fmtTime(totalSec) {
    const s = Math.max(0, Math.ceil(totalSec));
    return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  }

  function timerRemaining() {
    if (!state.timer.running || !state.timer.endsAt) return Math.max(0, state.timer.remainingSec || 0);
    return Math.max(0, (state.timer.endsAt - Date.now()) / 1000);
  }

  function applyTheme() {
    document.documentElement.dataset.theme = LH.getTheme(state);
  }

  function effectiveView() {
    let scene = state.phase.scene;
    let roundPhase = state.phase.roundPhase || "intro";
    if (scene === "reveal") { scene = "round"; roundPhase = "reveal"; }
    else if (scene === "summary") { scene = "round"; roundPhase = "summary"; }
    if (scene === "round" && !["intro", "live", "reveal", "summary"].includes(roundPhase)) roundPhase = "intro";
    return { scene, roundPhase };
  }

  function render() {
    applyTheme();
    const view = effectiveView();
    renderTopbar();
    const backBtn = $("stageBackBtn");
    if (backBtn) backBtn.hidden = view.scene === "standby" || view.scene === "rules";
    renderSceneVisibility(view);
    renderStandby();
    renderRules();
    renderRound(view);
    renderMystery();
    renderFinal();
    renderFooter();
  }

  function renderTopbar() {
    $("metaDate").textContent = state.event.date || "";
    $("metaVenue").textContent = state.event.venue || "";
    $("metaStrap").textContent = state.event.strapline || "";
    $("clock").textContent = LH.formatClock(new Date());
  }

  function renderSceneVisibility(view) {
    qa(".scene").forEach((el) => {
      const name = el.id.replace("scene-", "");
      const active = name === view.scene;
      el.classList.toggle("is-active", active);
      el.hidden = !active;
    });
  }

  function renderStandby() {
    $("heroKicker").textContent = state.event.strapline || "";
    $("heroFest").textContent = (state.event.fest || "LA HEISTA").toUpperCase();
    $("heroEdition").textContent = state.event.edition || "";
    $("heroAuction").textContent = (state.event.subtitle || "Asset Auction").toUpperCase();
    $("heroTagline").textContent = (state.event.tagline || "").toUpperCase();
    const beginBtn = $("beginBtn");
    if (beginBtn) beginBtn.innerHTML = LH.esc(state.event.startLabel || "Enter the auction") + ' <span class="btn-arrow" aria-hidden="true">&rarr;</span>';
    $("heroFacts").innerHTML = `
      <div class="fact"><span class="fact-v">${state.teams.length}</span><span class="fact-l">Teams</span></div>
      <div class="fact"><span class="fact-v">${state.rounds.length}</span><span class="fact-l">Rounds</span></div>
      <div class="fact"><span class="fact-v">1</span><span class="fact-l">Final reveal</span></div>`;
  }

  function renderRules() {
    const rules = state.rules || {};
    $("rulesKicker").textContent = rules.kicker || "";
    $("rulesTitle").textContent = rules.title || "Rules of the room";
    $("rulesResourceHeading").textContent = rules.resourceHeading || "The resources";
    $("rulesPriceLabel").textContent = rules.priceLabel || "Starting price";
    $("rulesHowHeading").textContent = rules.howHeading || "How the room runs";
    $("rulesScheduleHeading").textContent = rules.scheduleHeading || "Round schedule";
    $("rulesTimerLabel").textContent = rules.scheduleTimerLabel || "Timer";
    $("rulesRoundCount").textContent = state.rounds.length + " rounds";

    $("rulesResourceTable").innerHTML = state.resources.map((r, i) => `
      <div class="res-row">
        <span class="res-n">${String(i + 1).padStart(2, "0")}</span>
        <span class="res-name">${LH.esc(r.name)}</span>
        <span class="res-price">${LH.money(r.price)}</span>
      </div>`).join("");

    $("rulesNotes").innerHTML = [rules.budget, rules.limit, rules.bidding]
      .filter(Boolean)
      .map((line) => `<p>${LH.esc(line)}</p>`)
      .join("");

    const steps = (rules.steps || []).filter((s) => LH.str(s).trim());
    $("rulesList").innerHTML = steps.map((step, i) => `
      <li><span class="rule-n">${String(i + 1).padStart(2, "0")}</span><span>${LH.esc(step)}</span></li>`).join("");

    const finalMinutes = Math.max(0, LH.int(state.settings.finalMinutes, 5));
    $("rulesSchedule").innerHTML = state.rounds.map((r) => `
      <div class="sched-row">
        <span class="sched-n">${String(r.number).padStart(2, "0")}</span>
        <span class="sched-name">${LH.esc(r.title)}</span>
        <span class="sched-type">${LH.esc(r.type)}</span>
        <span class="sched-time">${LH.int(r.minutes, 10)}:00</span>
      </div>`).join("") + (finalMinutes > 0 ? `
      <div class="sched-row">
        <span class="sched-n">—</span>
        <span class="sched-name">Final scoring</span>
        <span class="sched-type">close</span>
        <span class="sched-time">${finalMinutes}:00</span>
      </div>` : "");

    $("rulesFootNote").textContent = `${state.event.fest || "La Heista"} ${state.event.edition || ""} · ${state.event.date || ""}`;
  }

  function renderRound(view) {
    const round = LH.currentRound(state);
    if (!round) return;
    $("roundNum").textContent = String(round.number).padStart(2, "0");
    $("roundOf").textContent = `ROUND ${String(round.number).padStart(2, "0")} OF ${String(state.rounds.length).padStart(2, "0")}`;
    $("roundKicker").textContent = (round.kicker || "").toUpperCase();
    $("roundTitle").textContent = round.title;
    $("roundDesc").textContent = round.description || "";
    renderProgress(round, view.roundPhase);
    updateTimerDisplay();
    $("roundBody").innerHTML = renderRoundBody(round, view.roundPhase);
    $("roundFootNote").textContent = roundFootNote(round, view.roundPhase);
  }

  function renderProgress(round, roundPhase) {
    $("roundProgress").innerHTML = state.rounds.map((r) => {
      let cls = "prog-pill";
      if (r.id === round.id) cls += roundPhase === "live" ? " is-live" : " is-current";
      else if (r.number < round.number) cls += " is-done";
      return `<span class="${cls}">${String(r.number).padStart(2, "0")} ${LH.esc(r.title)}</span>`;
    }).join("");
  }

  function updateTimerDisplay() {
    const rem = timerRemaining();
    const running = Boolean(state.timer.running);
    const el = $("timerDisplay");
    if (!el) return;
    el.textContent = fmtTime(rem);
    el.className = "timer" + (rem <= 0 ? " done" : rem <= 10 ? " danger" : rem <= 60 ? " warn" : "");
    const status = $("timerStatus");
    if (!status) return;
    if (running) { status.textContent = "LIVE"; status.className = "timer-status live"; }
    else if (rem <= 0) { status.textContent = "TIME"; status.className = "timer-status done"; }
    else if (rem < (state.timer.durationSec || 0)) { status.textContent = "PAUSED"; status.className = "timer-status paused"; }
    else { status.textContent = "READY"; status.className = "timer-status"; }
  }

  function renderRoundBody(round, roundPhase) {
    if (roundPhase === "live") return renderLive(round);
    if (roundPhase === "reveal") return renderReveal(round);
    if (roundPhase === "summary") return renderSummary(round);
    return renderIntro(round);
  }

  function renderIntro(round) {
    const kindLabel = {
      buy: "Buy resources",
      swap: "Swap resources",
      rebuy: "Re-buy resources",
      sell: "Sell resources",
      mystery: "Open mystery boxes"
    }[round.type] || "Round activity";
    const sits = round.situations.length;
    return `
      <div class="phase-card">
        <h3>ROUND ${String(round.number).padStart(2, "0")} · ${LH.esc(round.type).toUpperCase()}</h3>
        <div class="big">${LH.esc(round.title)}</div>
        <p>${LH.esc(round.description)}</p>
        <p class="phase-meta">${LH.esc(kindLabel)} · ${LH.int(round.minutes, 10)} minutes${sits ? ` · ${sits} situation${sits === 1 ? "" : "s"} after the timer` : ""}</p>
      </div>`;
  }

  function renderLive(round) {
    const ranked = LH.rankedTeams(state);
    const resCards = state.resources.map((r) => {
      const owner = LH.ownerOfResource(state, r.id);
      const sold = Boolean(owner) || r.stock <= 0;
      return `
        <div class="res-card ${sold ? "is-sold" : ""}">
          <div class="res-card-top">
            <span class="res-card-name">${LH.esc(r.name)}</span>
            <span class="res-card-price">${LH.money(r.price)}</span>
          </div>
          <div class="res-card-owner" ${owner ? `style="color:${LH.esc(owner.color)}"` : ""}>${sold ? (owner ? `<span class="owner-dot" style="background:${LH.esc(owner.color)}"></span>${LH.esc(owner.short)} · ${LH.esc(owner.name)}` : "SOLD") : "AVAILABLE"}</div>
        </div>`;
    }).join("");

    const rail = ranked.map((t) => `
      <div class="mini-team">
        <div class="mini-rank">${String(t.rank).padStart(2, "0")}</div>
        <div>
          <div class="mini-name"><span class="team-dot" style="background:${LH.esc(t.color)}"></span>${LH.esc(t.name)}</div>
          <div class="mini-sub">${LH.esc(t.establishment || "No establishment")} · ${t.resources.length}/${state.settings.maxResources} resources</div>
        </div>
        <div>
          <div class="mini-total">${LH.money(t.total)}</div>
          <div class="mini-cash">${LH.money(t.cash)} cash</div>
        </div>
      </div>`).join("");

    const hint = {
      buy: "Teams bid for resources. The highest valid bid wins.",
      rebuy: "Teams may buy more resources within their cash and the four-resource limit.",
      swap: "Teams trade resources. Both teams must agree.",
      sell: "Teams offer resources for sale. Buyer and seller agree on the price."
    }[round.type] || "";
    const soldCount = state.resources.filter((r) => LH.ownerOfResource(state, r.id) || r.stock <= 0).length;

    return `
      <div class="round-layout">
        <div class="board-panel">
          <div class="board-panel-head">
            <h3>${round.type === "swap" ? "Resource board" : round.type === "sell" ? "Resources in play" : "The resources"}</h3>
            <span>${soldCount} of ${state.resources.length} sold</span>
          </div>
          <div class="resource-cards">${resCards}</div>
          ${hint ? `<p class="board-hint">${LH.esc(hint)}</p>` : ""}
        </div>
        <div class="board-panel">
          <div class="board-panel-head">
            <h3>Live standings</h3>
            <span>cash + resources + asset change</span>
          </div>
          <div class="team-rail">${rail}</div>
        </div>
      </div>`;
  }

  function renderReveal(round) {
    const sits = round.situations || [];
    if (!sits.length) {
      return `
        <div class="phase-card">
          <h3>NO SITUATIONS</h3>
          <div class="big">Clear round</div>
          <p>This round has no crisis or hike cards.</p>
        </div>`;
    }

    const cards = sits.map((s, idx) => {
      const changes = (s.changes || []).map((c) => `${LH.money(c.before)} → ${LH.money(c.after)}`).join(" · ");
      const result = s.applied
        ? (changes || "No team owns this establishment — no effect.")
        : "Waiting to be applied.";
      return `
        <div class="sit-card ${s.kind === "hike" ? "hike" : "crisis"} ${s.applied ? "is-applied" : ""}">
          <div class="sit-kind">${s.kind === "hike" ? "Hike" : "Crisis"} ${String(idx + 1).padStart(2, "0")}</div>
          <div class="sit-impact">${LH.esc(LH.effectLabel(s))}</div>
          <h3 class="sit-title">${LH.esc(s.title)}</h3>
          <div class="sit-target">${LH.esc(s.establishment)}</div>
          <div class="sit-result">${result}</div>
        </div>`;
    }).join("");

    return `
      <div>
        <div class="board-panel-head" style="margin-bottom:18px;">
          <h3>Round situations</h3>
          <span>${sits.filter((s) => s.applied).length} of ${sits.length} applied</span>
        </div>
        <div class="situation-grid">${cards}</div>
      </div>`;
  }

  function renderSummary(round) {
    const ranked = LH.rankedTeams(state);
    const showMove = state.settings.showMovement !== false;
    const rows = ranked.map((t) => {
      const mv = LH.movement(t, t.rank);
      const mvCls = mv.dir === "up" ? "move-up" : mv.dir === "down" ? "move-down" : "move-same";
      return `
        <tr class="${t.rank === 1 ? "leader-row" : ""}">
          <td class="col-rank">${String(t.rank).padStart(2, "0")}</td>
          <td class="col-team"><span class="team-dot" style="background:${LH.esc(t.color)}"></span>${LH.esc(t.name)}</td>
          <td class="col-est">${LH.esc(t.establishment || "—")}</td>
          <td class="col-num">${LH.money(t.establishmentAsset)}</td>
          <td class="col-num">${LH.money(t.resourceValue)}</td>
          <td class="col-num">${LH.money(t.cash)}</td>
          <td class="col-num"><strong>${LH.money(t.total)}</strong></td>
          ${showMove ? `<td class="col-move ${mvCls}">${mv.label}</td>` : ""}
        </tr>`;
    }).join("");

    const applied = (round.situations || []).filter((s) => s.applied);
    const changeRows = applied.length ? applied.map((s) => {
      const changes = (s.changes || []).map((c) => `${LH.money(c.before)} → ${LH.money(c.after)}`).join(" · ");
      return `
        <div class="summary-log-item">
          <div class="summary-log-title"><span class="pill ${s.kind === "hike" ? "hike" : "crisis"}">${LH.esc(LH.effectLabel(s))}</span> ${LH.esc(s.title)}</div>
          <div class="summary-log-meta">${LH.esc(s.establishment)} · ${changes || "No team owns this establishment — no effect."}</div>
        </div>`;
    }).join("") : `<p class="summary-empty">No situations were applied in this round.</p>`;

    return `
      <div class="summary-wrap">
        <div class="board-panel" style="padding:14px 16px;">
          <div class="board-panel-head">
            <h3>Standings after Round ${String(round.number).padStart(2, "0")}</h3>
            <span>Total = cash + resources + asset change</span>
          </div>
          <table class="stand-table">
            <thead>
              <tr>
                <th>#</th><th>Team</th><th class="col-est">Establishment</th>
                <th style="text-align:right">Asset</th>
                <th style="text-align:right">Resources</th>
                <th style="text-align:right">Cash</th>
                <th style="text-align:right">Total</th>
                ${showMove ? `<th style="text-align:right">Move</th>` : ""}
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <div class="board-panel">
          <div class="board-panel-head"><h3>What changed</h3><span>Round ${String(round.number).padStart(2, "0")}</span></div>
          <div>${changeRows}</div>
        </div>
      </div>`;
  }

  function roundFootNote(round, roundPhase) {
    const n = String(round.number).padStart(2, "0");
    if (roundPhase === "intro") return `ROUND ${n} · ${LH.int(round.minutes, 10)} MINUTES`;
    if (roundPhase === "live") return `ROUND ${n} · ${state.timer.running ? "TIMER RUNNING" : "TIMER PAUSED"}`;
    if (roundPhase === "reveal") return `ROUND ${n} · SITUATIONS`;
    return `ROUND ${n} COMPLETE · TOTAL = CASH + RESOURCES + ASSET CHANGE`;
  }

  function renderMystery() {
    const revealedCount = state.teams.filter((t) => state.revealed[t.id]).length;
    $("mysteryStatus").textContent = `${revealedCount} of ${state.teams.length} opened`;

    $("boxGrid").innerHTML = state.teams.map((t) => {
      const boxId = state.boxAssignments[t.id];
      const box = state.boxes.find((b) => b.id === boxId);
      const rev = state.revealed[t.id];
      const opened = Boolean(rev);
      const kind = box ? box.kind : "hike";
      return `
        <div class="mbox ${opened ? "is-open " + kind : ""}">
          <div class="mbox-id">Box ${LH.esc(boxId || "?")}</div>
          <div class="mbox-team">${LH.esc(t.name)}</div>
          <div class="mbox-est">${LH.esc(t.establishment || "No establishment")}</div>
          <div class="mbox-seal">
            ${opened ? `
              <div class="mbox-effect">${LH.esc(LH.boxLabel(box))}</div>
              <div class="mbox-title">${LH.esc(box ? box.title : "")}</div>
              <div class="mbox-note">${LH.esc(box ? box.note : "")}</div>
              <div class="mbox-delta">${LH.money(rev.before)} → ${LH.money(rev.after)}</div>
            ` : `
              <div class="mbox-sealed">Sealed</div>
              <div class="mbox-note" style="margin-top:14px;">Assigned. Waiting to be opened.</div>
            `}
          </div>
        </div>`;
    }).join("");

    const allOpen = LH.allBoxesRevealed(state);
    $("mysteryFootNote").textContent = state.settings.requireAllBoxes && !allOpen
      ? "Final standings unlock when all boxes are open."
      : "Box effects apply to the establishment value.";
  }

  function renderFinal() {
    const ranked = LH.rankedTeams(state);
    const showMove = state.settings.showMovement !== false;
    const top = [ranked[1], ranked[0], ranked[2]].filter(Boolean);
    $("podium").innerHTML = top.map((t) => `
      <div class="pod place-${t.rank}">
        <div class="pod-place">${t.rank === 1 ? "Winner" : "Rank " + String(t.rank).padStart(2, "0")}</div>
        <div class="pod-name">${LH.esc(t.short || t.name)}</div>
        <div class="pod-team">${LH.esc(t.name)}</div>
        <div class="pod-score">${LH.money(t.total)} <span class="pod-pts">${LH.esc(state.event.currency || "pts")}</span></div>
        <div class="pod-sub">Asset ${LH.money(t.establishmentAsset)} · Resources ${LH.money(t.resourceValue)} · Cash ${LH.money(t.cash)}</div>
      </div>`).join("");

    const rows = ranked.map((t) => {
      const mv = LH.movement(t, t.rank);
      const mvCls = mv.dir === "up" ? "move-up" : mv.dir === "down" ? "move-down" : "move-same";
      const box = state.boxes.find((b) => b.id === state.boxAssignments[t.id]);
      const rev = state.revealed[t.id];
      const boxText = rev && box ? `Box ${box.id} ${LH.boxLabel(box)}` : "—";
      return `
        <tr class="${t.rank === 1 ? "leader-row" : ""}">
          <td class="col-rank">${String(t.rank).padStart(2, "0")}</td>
          <td class="col-team"><span class="team-dot" style="background:${LH.esc(t.color)}"></span>${LH.esc(t.name)}</td>
          <td class="col-est">${LH.esc(t.establishment || "—")}</td>
          <td class="col-num">${LH.money(t.establishmentAsset)}</td>
          <td class="col-num">${LH.money(t.resourceValue)}</td>
          <td class="col-num">${LH.money(t.cash)}</td>
          <td class="col-num"><strong>${LH.money(t.total)}</strong></td>
          <td class="col-num col-box">${LH.esc(boxText)}</td>
          ${showMove ? `<td class="col-move ${mvCls}">${mv.label}</td>` : ""}
        </tr>`;
    }).join("");

    $("finalTable").innerHTML = `
      <table class="stand-table">
        <thead>
          <tr>
            <th>#</th><th>Team</th><th class="col-est">Establishment</th>
            <th style="text-align:right">Asset</th>
            <th style="text-align:right">Resources</th>
            <th style="text-align:right">Cash</th>
            <th style="text-align:right">Total</th>
            <th style="text-align:right">Box</th>
            ${showMove ? `<th style="text-align:right">Move</th>` : ""}
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>`;

    const winner = ranked[0];
    $("winnerBanner").innerHTML = winner
      ? `<span><strong>Winner</strong> · ${LH.esc(winner.name)} · ${LH.money(winner.total)} ${LH.esc(state.event.currency || "pts")}</span><span>Asset ${LH.money(winner.establishmentAsset)} · Resources ${LH.money(winner.resourceValue)} · Cash ${LH.money(winner.cash)}</span>`
      : "";
    const formulaLabels = {
      asset_plus_cash: "Score = 1,000 + cash change + resources + asset change from 1,000",
      asset_cash: "Score = cash left + asset change from 1,000",
      resource_cash: "Score = cash left + resource values"
    };
    $("finalFoot").textContent = formulaLabels[state.settings.scoreFormula] || formulaLabels.asset_plus_cash;
  }

  function renderFooter() {
    $("footLeft").textContent = "LIVE SCOREBOARD";
    $("footCenter").textContent = `${(state.event.fest || "LA HEISTA").toUpperCase()} ${state.event.edition || ""}`.trim();
    $("footRight").textContent = "F FULLSCREEN · UPDATES LIVE";
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  }

  /* Title / rules buttons write the same show state an admin device writes,
     then publish it so the phone admin and the scoreboard follow along. */
  function stopTimerIn(next) {
    if (!next.timer.running) return;
    const rem = Math.max(0, Math.ceil((next.timer.endsAt - Date.now()) / 1000));
    next.timer.running = false;
    next.timer.remainingSec = rem;
    next.timer.endsAt = 0;
  }

  function commitShow(fn) {
    const next = LH.clone(state);
    fn(next);
    state = window.LHSync ? window.LHSync.commit(next) : LH.save(next);
    render();
  }

  function enterRules() {
    commitShow((next) => {
      stopTimerIn(next);
      next.phase.scene = "rules";
      next.phase.roundPhase = "intro";
    });
  }

  function backToTitle() {
    commitShow((next) => {
      stopTimerIn(next);
      next.phase.scene = "standby";
      next.phase.roundPhase = "intro";
    });
  }

  function startFirstRound() {
    const round = state.rounds[0];
    if (!round) return;
    commitShow((next) => {
      const r = next.rounds.find((x) => x.id === round.id) || next.rounds[0];
      const mins = Math.max(1, LH.int(r.minutes, 10));
      next.phase.roundId = r.id;
      next.phase.scene = r.type === "mystery" ? "mystery" : "round";
      next.phase.roundPhase = "intro";
      next.timer = { roundId: r.id, durationSec: mins * 60, remainingSec: mins * 60, endsAt: 0, running: false };
    });
  }

  function tick() {
    $("clock").textContent = LH.formatClock(new Date());
    updateTimerDisplay();
    const raw = rawState();
    if (raw !== lastRaw) {
      lastRaw = raw;
      state = LH.load();
      render();
    }
  }

  function init() {
    state = LH.load();
    lastRaw = rawState();
    bind();
    render();
    if (window.LHSync) LHSync.init("display");
    clearInterval(tickHandle);
    tickHandle = setInterval(tick, 250);
  }

  function bind() {
    document.addEventListener("keydown", (e) => {
      if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFullscreen();
      }
    });

    const beginBtn = $("beginBtn");
    const rulesBtn = $("rulesBtn");
    const rulesBackBtn = $("rulesBackBtn");
    const startFirstBtn = $("startFirstBtn");
    const stageBackBtn = $("stageBackBtn");
    if (beginBtn) beginBtn.addEventListener("click", enterRules);
    if (rulesBtn) rulesBtn.addEventListener("click", enterRules);
    if (rulesBackBtn) rulesBackBtn.addEventListener("click", backToTitle);
    if (startFirstBtn) startFirstBtn.addEventListener("click", startFirstRound);
    if (stageBackBtn) stageBackBtn.addEventListener("click", backToTitle);

    window.addEventListener("lh:state", () => {
      lastRaw = rawState();
      state = LH.load();
      render();
    });

    window.addEventListener("storage", (e) => {
      if (e.key === LH.STATE_KEY) {
        lastRaw = rawState();
        state = LH.load();
        render();
      } else if (e.key === LH.THEME_KEY) {
        applyTheme();
      } else if (e.key === LH.COMMAND_KEY) {
        const cmd = LH.readCommand();
        if (cmd && cmd.type === "reload") {
          lastRaw = rawState();
          state = LH.load();
          render();
        }
      }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
