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
    return {
      pill: scene === "final" ? "FINAL" : scene === "standby" ? "READY" : "LIVE",
      kicker: scene === "final" ? "FINAL STANDINGS" : "LIVE STANDINGS",
      title: "Scoreboard"
    };
  }

  function render() {
    applyTheme();
    const e = state.event;
    const info = phaseInfo();
    const ordered = LH.scoreboardTeams(state);
    const currency = e.currency || "pts";

    $("sbFest").textContent = `${(e.fest || "LA HEISTA").toUpperCase()} ${e.edition || ""}`.trim();
    $("sbDate").textContent = e.date || "";
    $("sbVenue").textContent = e.venue || "";
    $("sbPillText").textContent = info.pill;
    $("sbPill").classList.toggle("is-final", info.pill === "FINAL");
    $("sbPhaseKicker").textContent = info.kicker;
    $("sbTitle").textContent = info.title;
    $("sbFoot").textContent = `${(e.fest || "LA HEISTA").toUpperCase()} ${e.edition || ""} · UPDATES LIVE`.trim();
    $("sbClock").textContent = LH.formatClock(new Date());

    const list = $("sbList");
    list.style.setProperty("--count", String(Math.max(1, ordered.length)));
    list.innerHTML = ordered.map((t, i) => {
      const rank = i + 1;
      return `
        <div class="sb-row ${rank === 1 ? "is-leader" : ""}" style="--team:${LH.esc(t.color)}">
          <div class="sb-rank">${String(rank).padStart(2, "0")}</div>
          <div class="sb-name">${LH.esc(t.name)}</div>
          <div class="sb-credits">
            <div class="sb-credits-label">Credits left</div>
            <div class="sb-credits-num">${LH.money(t.cash)}<span class="sb-credits-unit">${LH.esc(currency)}</span></div>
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
