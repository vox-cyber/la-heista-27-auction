/* La Heista '27 Auction Game — read-only vertical scoreboard. */
(() => {
  "use strict";

  const LH = window.LH;
  const $ = (id) => document.getElementById(id);

  let state = LH.load();
  let lastRaw = rawState();
  let tickHandle = null;

  function rawState() {
    try { return localStorage.getItem(LH.STATE_KEY) || ""; } catch (e) { return ""; }
  }

  function applyTheme() {
    document.documentElement.dataset.theme = LH.getTheme(state);
  }

  function effectiveScene() {
    let scene = state.phase.scene;
    if (scene === "reveal" || scene === "summary") scene = "round";
    return scene;
  }

  function phaseInfo() {
    const scene = effectiveScene();
    const round = LH.currentRound(state);
    const roundPhase = state.phase.roundPhase || "intro";
    if (scene === "standby") {
      return {
        pill: "READY",
        kicker: "GET READY",
        title: "Scoreboard",
        sub: `${state.teams.length} teams · ${state.resources.length} resources · ${state.rounds.length} rounds`
      };
    }
    if (scene === "rules") {
      return {
        pill: "READY",
        kicker: "RULES OF THE ROOM",
        title: "Scoreboard",
        sub: "Rules and prices are on the main screen."
      };
    }
    if (scene === "mystery") {
      return {
        pill: "LIVE",
        kicker: "ROUND 06 · MYSTERY",
        title: "Final stretch",
        sub: "Mystery boxes are opening. Scores will move."
      };
    }
    if (scene === "final") {
      return {
        pill: "FINAL",
        kicker: "FINAL RESULT",
        title: "Final standings",
        sub: "The room settles. Final scores are below."
      };
    }
    const n = String(round.number).padStart(2, "0");
    if (roundPhase === "summary") {
      return {
        pill: "LIVE",
        kicker: `ROUND ${n} OF ${String(state.rounds.length).padStart(2, "0")}`,
        title: "Round summary",
        sub: `${round.title} · standings after the situations`
      };
    }
    if (roundPhase === "reveal") {
      return {
        pill: "LIVE",
        kicker: `ROUND ${n} OF ${String(state.rounds.length).padStart(2, "0")}`,
        title: "After the situations",
        sub: `${round.title} · crisis and hike cards applied`
      };
    }
    return {
      pill: "LIVE",
      kicker: `ROUND ${n} OF ${String(state.rounds.length).padStart(2, "0")}`,
      title: roundPhase === "live" ? "Live standings" : "Scoreboard",
      sub: `${round.title} · ${state.timer.running ? "timer running" : "waiting for the round to start"}`
    };
  }

  function render() {
    applyTheme();
    const e = state.event;
    const info = phaseInfo();
    const showMove = state.settings.showMovement !== false;
    const ranked = LH.rankedTeams(state);

    $("sbFest").textContent = `${(e.fest || "LA HEISTA").toUpperCase()} ${e.edition || ""}`.trim();
    $("sbDate").textContent = e.date || "";
    $("sbVenue").textContent = e.venue || "";
    $("sbPillText").textContent = info.pill;
    $("sbPill").classList.toggle("is-final", info.pill === "FINAL");
    $("sbPhaseKicker").textContent = info.kicker;
    $("sbTitle").textContent = info.title;
    $("sbSub").textContent = info.sub;
    $("sbFoot").textContent = `${(e.fest || "LA HEISTA").toUpperCase()} ${e.edition || ""} · UPDATES LIVE`.trim();
    $("sbClock").textContent = LH.formatClock(new Date());

    const isFinal = effectiveScene() === "final";
    const winnerBox = $("sbWinner");
    winnerBox.hidden = !isFinal;
    if (isFinal && ranked[0]) {
      const w = ranked[0];
      winnerBox.innerHTML = `<strong>Winner</strong> · ${LH.esc(w.name)} · ${LH.money(w.total)} ${LH.esc(e.currency || "pts")} &nbsp;·&nbsp; Asset ${LH.money(w.establishmentAsset)} · Resources ${LH.money(w.resourceValue)} · Cash ${LH.money(w.cash)}`;
    } else {
      winnerBox.innerHTML = "";
    }

    const list = $("sbList");
    list.style.setProperty("--count", String(Math.max(1, ranked.length)));
    list.innerHTML = ranked.map((t) => {
      const mv = LH.movement(t, t.rank);
      const mvCls = mv.dir === "up" ? "move-up" : mv.dir === "down" ? "move-down" : "move-same";
      const box = state.boxes.find((b) => b.id === state.boxAssignments[t.id]);
      const rev = state.revealed[t.id];
      const boxText = rev && box ? `Box ${box.id} ${LH.boxLabel(box)}` : "";
      return `
        <div class="sb-row ${t.rank === 1 ? "is-leader" : ""}" style="--team:${LH.esc(t.color)}">
          <div class="sb-rank">${String(t.rank).padStart(2, "0")}</div>
          <div class="sb-main">
            <div class="sb-name-row">
              <span class="sb-name">${LH.esc(t.name)}</span>
              ${showMove ? `<span class="sb-move ${mvCls}">${mv.label}</span>` : ""}
            </div>
            <div class="sb-sub">${LH.esc(t.establishment || "No establishment")} · ${t.resources.length}/${state.settings.maxResources} resources${boxText ? " · " + LH.esc(boxText) : ""}</div>
            <div class="sb-parts">
              <span>Asset <b>${LH.money(t.establishmentAsset)}</b></span>
              <span>Resources <b>${LH.money(t.resourceValue)}</b></span>
              <span>Cash <b>${LH.money(t.cash)}</b></span>
            </div>
          </div>
          <div class="sb-total">
            <div class="sb-total-label">Total</div>
            <div class="sb-total-num">${LH.money(t.total)}</div>
          </div>
        </div>`;
    }).join("");
  }

  function tick() {
    $("sbClock").textContent = LH.formatClock(new Date());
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
    applyTheme();
    render();
    if (window.LHSync) LHSync.init("display");
    clearInterval(tickHandle);
    tickHandle = setInterval(tick, 300);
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
