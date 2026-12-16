/* La Heista '27 Auction Game — seed + helpers (v3). No dependencies. */
window.LH = (() => {
  "use strict";

  const VERSION = 3;
  const STATE_KEY = "lh27_game_state_v3";
  const START_KEY = "lh27_game_start_v3";
  const COMMAND_KEY = "lh27_game_command_v3";
  const THEME_KEY = "lh27_game_theme";
  const PALETTE = ["#6fa8dc", "#e0a458", "#9db4c0", "#e2606b", "#7fb069", "#f4d35e", "#b39ddb", "#8ecae6"];

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const str = (v, d = "") => (v === undefined || v === null ? d : String(v));
  const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
  const int = (v, d = 0) => Math.round(num(v, d));
  const esc = (v) => str(v).replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
  const uid = (p) => p + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  const pad2 = (v) => String(v).padStart(2, "0");
  const isHex = (v) => /^#[0-9a-f]{6}$/i.test(str(v));
  const nowIso = () => new Date().toISOString();
  const money = (v) => int(v).toLocaleString("en-IN");

  function initials(name) {
    const words = str(name).trim().split(/\s+/).filter(Boolean);
    if (!words.length) return "TEAM";
    const letters = words.map((w) => w[0]).join("").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    return (letters || words[0]).slice(0, 4);
  }

  const seed = {
    version: VERSION,
    syncRev: 0,
    updatedAt: "",
    phase: { scene: "standby", roundId: "r1", revealIndex: 0 },
    timer: { roundId: "r1", durationSec: 600, remainingSec: 600, endsAt: 0, running: false },
    event: {
      fest: "La Heista",
      edition: "'27",
      subtitle: "Asset Auction",
      date: "16 DEC 2026",
      venue: "THRISSUR · KERALA",
      strapline: "MANAGEMENT FEST / ASSET AUCTION",
      tagline: "Six teams. Three rounds. One final reveal.",
      startLabel: "Enter the auction",
      currency: "pts",
      accent: "#f04b23",
      theme: "light"
    },
    rules: {
      kicker: "BEFORE THE FIRST BID",
      title: "Rules of the room",
      resourceHeading: "The resources",
      priceLabel: "Starting price",
      budget: "Budget: 1,000 points per team.",
      limit: "Limit: maximum 4 resources per team for the whole game.",
      bidding: "Bidding: the listed price is the starting point. The winning team pays the final accepted bid.",
      howHeading: "How the room runs",
      steps: [
        "Each round will have at least two events.",
        "Events may include one Crisis and one Hike, two Crises, or two Hikes.",
        "Only the team owning the affected establishment will receive the impact.",
        "A Crisis decreases the asset value.",
        "A Hike increases the asset value.",
        "All changes must be calculated and recorded in the score sheet.",
        "The updated asset value will be used for the next round.",
        "In the Mystery Box Round, each team will receive one different mystery box.",
        "Final score = cash left + resource values + asset value."
      ],
      scheduleHeading: "Round schedule",
      scheduleTimerLabel: "Timer"
    },
    settings: {
      startingBudget: 1000,
      startingAsset: 0,
      maxResources: 4,
      scoreFormula: "asset_plus_cash",
      finalMinutes: 5,
      sound: true,
      showMovement: true,
      requireAllBoxes: true,
      fontScale: 1
    },
    resources: [
      { id: "res-space", name: "Space", price: 95, stock: 1, sold: 0 },
      { id: "res-energy", name: "Energy", price: 85, stock: 1, sold: 0 },
      { id: "res-land", name: "Land", price: 110, stock: 1, sold: 0 },
      { id: "res-equipment", name: "Equipment", price: 100, stock: 1, sold: 0 },
      { id: "res-technology", name: "Technology", price: 80, stock: 1, sold: 0 },
      { id: "res-security", name: "Security", price: 95, stock: 1, sold: 0 },
      { id: "res-water", name: "Water Supply", price: 100, stock: 1, sold: 0 },
      { id: "res-staff", name: "Staff", price: 110, stock: 1, sold: 0 },
      { id: "res-med-sup", name: "Medical Supplies", price: 90, stock: 1, sold: 0 },
      { id: "res-med-assist", name: "Medical Assistance", price: 90, stock: 1, sold: 0 }
    ],
    teams: [
      { id: "t-01", name: "Team Ace",   short: "ACE", color: "#6fa8dc", establishment: "", establishmentAsset: 0, cash: 1000, resources: [], prevRank: 0, note: "" },
      { id: "t-02", name: "Team Blaze", short: "BLZ", color: "#e0a458", establishment: "", establishmentAsset: 0, cash: 1000, resources: [], prevRank: 0, note: "" },
      { id: "t-03", name: "Team Storm", short: "STM", color: "#9db4c0", establishment: "", establishmentAsset: 0, cash: 1000, resources: [], prevRank: 0, note: "" },
      { id: "t-04", name: "Team Alpha", short: "ALP", color: "#e2606b", establishment: "", establishmentAsset: 0, cash: 1000, resources: [], prevRank: 0, note: "" },
      { id: "t-05", name: "Team Nova",  short: "NOV", color: "#7fb069", establishment: "", establishmentAsset: 0, cash: 1000, resources: [], prevRank: 0, note: "" },
      { id: "t-06", name: "Team Spark", short: "SPK", color: "#f4d35e", establishment: "", establishmentAsset: 0, cash: 1000, resources: [], prevRank: 0, note: "" }
    ],
    scoreboardOrder: ["t-01", "t-02", "t-03", "t-04", "t-05", "t-06"],
    rounds: [
      { id:"r1", number:1, type:"buy",   title:"Buy Round",   kicker:"The opening bid",  description:"Buy resources through bidding, within the team budget and purchase limit.", minutes:10, status:"upcoming",
        situations:[
          { id:"s1-1", establishment:"Hospital", title:"Medical Supply Shortage", impact:-15, kind:"crisis", applied:false },
          { id:"s1-2", establishment:"Air Force", title:"New Defence Contract", impact:10, kind:"hike", applied:false }
        ]},
      { id:"r2", number:2, type:"swap",  title:"Swap Round",   kicker:"The trade",       description:"Exchange resources with another team. Both teams must agree.", minutes:8, status:"upcoming",
        situations:[
          { id:"s2-1", establishment:"Police Station", title:"Security System Failure", impact:-15, kind:"crisis", applied:false },
          { id:"s2-2", establishment:"Hotel & Restaurant", title:"Tourism Development", impact:20, kind:"hike", applied:false }
        ]},
      { id:"r3", number:3, type:"rebuy", title:"Re-Buy Round",kicker:"The squeeze",     description:"Purchase additional resources or fill missing requirements through bidding, within the remaining budget and purchase limit.", minutes:10, status:"upcoming",
        situations:[
          { id:"s3-1", establishment:"Garage", title:"Major Equipment Breakdown", impact:-20, kind:"crisis", applied:false },
          { id:"s3-2", establishment:"Hospital", title:"New Medical Technology", impact:15, kind:"hike", applied:false }
        ]},
      { id:"r4", number:4, type:"swap",  title:"Swap Round",   kicker:"The counter",     description:"Make another exchange. Teams may swap resources or agree on a resource-plus-cash deal.", minutes:8, status:"upcoming",
        situations:[
          { id:"s4-1", establishment:"Air Force", title:"International Defence Support", impact:15, kind:"hike", applied:false },
          { id:"s4-2", establishment:"Garage", title:"New Business Partnership", impact:10, kind:"hike", applied:false }
        ]},
      { id:"r5", number:5, type:"sell",  title:"Sell Round",  kicker:"The last hand",    description:"Offer unwanted resources for sale. Buyer and seller must agree on the price.", minutes:9, status:"upcoming",
        situations:[
          { id:"s5-1", establishment:"Hotel & Restaurant", title:"Food Safety Issue", impact:-20, kind:"crisis", applied:false },
          { id:"s5-2", establishment:"Police Station", title:"Government Security Grant", impact:15, kind:"hike", applied:false }
        ]},
      { id:"r6", number:6, type:"mystery",title:"Mystery Box Challenge", kicker:"The final twist", description:"The final round brings an unexpected twist! Each of the six teams will receive one mystery box. Every box contains a different financial surprise that can change the final value of their assets. Teams must open their boxes to discover their fate.", minutes:10, status:"upcoming",
        situations:[]}
    ],
    boxes: [
      { id:"A", title:"LUCKY BONUS",        impact:25,  factor:null, kind:"hike",   note:"Your establishment receives a special financial bonus." },
      { id:"B", title:"FINANCIAL CRISIS",   impact:-20, factor:null, kind:"crisis", note:"Your establishment faces an unexpected financial loss." },
      { id:"C", title:"GOLDEN OPPORTUNITY", impact:30,  factor:null, kind:"hike",   note:"Your establishment receives a golden business opportunity." },
      { id:"D", title:"EMERGENCY REPAIR",   impact:-15, factor:null, kind:"crisis", note:"An unexpected emergency requires major repair expenses." },
      { id:"E", title:"DOUBLE ASSET VALUE", impact:0,   factor:2,    kind:"hike",   note:"A special opportunity doubles the total value of your establishment." },
      { id:"F", title:"ASSET VALUE CUT",    impact:0,   factor:0.5,  kind:"crisis", note:"An unexpected financial disaster cuts your establishment’s value in half." }
    ],
    boxAssignments: { "t-01":"A", "t-02":"C", "t-03":"B", "t-04":"E", "t-05":"D", "t-06":"F" },
    mysteryVault: { dealId: "", dealtAt: "", shuffles: 0 },
    revealed: {},
    ledger: [],
    audit: []
  };

  const LEGACY_DATE = /^25\s+jan\s+2027$/i;
  const LEGACY_STEP_1 = "Each team starts with 1,000 points cash and one establishment worth 1,000 points.";
  const LEGACY_STEP_6 = "In Round 6, each team opens one mystery box. The final score is asset value plus resource value plus cash left.";
  /* Default rule lists from earlier builds; swapped for the official rules on load. */
  const OLD_DEFAULT_STEPS_A = [
    "Each team starts with 1,000 points cash and one establishment worth 1,000 points.",
    "Buy up to four resources in total. You cannot spend more cash than you have.",
    "The highest valid bid wins the resource and pays the final bid amount.",
    "Swaps need both teams to agree. A swap may include cash, and the organiser records it.",
    "Each round ends with two situations. A crisis lowers an establishment's value; a hike raises it. Only the affected establishment changes.",
    "In Round 6, each team opens one mystery box. The final score is asset value plus resource value plus cash left."
  ];
  const OLD_DEFAULT_STEPS_B = [
    "Each team starts with 1,000 points cash and one establishment worth 1,000 points. Every team's score starts at 1,000.",
    "Buy up to four resources in total. You cannot spend more cash than you have.",
    "The highest valid bid wins the resource and pays the final bid amount.",
    "Swaps need both teams to agree. A swap may include cash, and the organiser records it.",
    "Each round ends with two situations. A crisis lowers an establishment's value; a hike raises it. Only the affected establishment changes.",
    "In Round 6, each team opens one mystery box. The final score is cash left + resource values + the change in asset value (asset value minus its 1,000 starting value)."
  ];
  const OLD_ROUND_DEFAULTS = {
    1: { title: "Swap Round 1" },
    2: { description: "Purchase additional resources or fill missing requirements within remaining budget and limit." },
    3: { title: "Swap Round 2" },
    5: { title: "Mystery Deal", description: "Each team receives one sealed mystery box and follows its outcome." }
  };
  const OLD_BOX_NOTES = {
    A: "A special financial bonus.",
    B: "An unexpected financial loss.",
    C: "A golden business opportunity.",
    D: "Major repair expenses.",
    E: "Asset value doubles.",
    F: "Asset value cut in half."
  };
  const OLD_BOX_TITLES = {
    A: "Lucky Bonus",
    B: "Financial Crisis",
    C: "Golden Opportunity",
    D: "Emergency Repair",
    E: "Double Asset Value",
    F: "Asset Value Cut"
  };
  const OLD_BOX_FULL_NOTES = {
    A: "Your establishment receives a special financial bonus.",
    B: "Your establishment faces an unexpected financial loss.",
    C: "Your establishment receives a golden business opportunity.",
    D: "An unexpected emergency requires major repair expenses.",
    E: "A special opportunity doubles the total value of your establishment.",
    F: "An unexpected financial disaster cuts your establishment's value in half."
  };
  const sameList = (a, b) => Array.isArray(a) && a.length === b.length && a.every((x, i) => x === b[i]);

  function normalize(raw) {
    const s = raw && typeof raw === "object" ? clone(raw) : clone(seed);
    s.version = VERSION;
    s.syncRev = Math.max(0, num(s.syncRev, 0));
    s.updatedAt = str(s.updatedAt, "");
    s.event = { ...seed.event, ...(s.event || {}) };
    Object.keys(seed.event).forEach((k) => { s.event[k] = str(s.event[k], seed.event[k]); });
    if (LEGACY_DATE.test(s.event.date.trim())) s.event.date = seed.event.date;
    s.event.startLabel = s.event.startLabel.trim() || seed.event.startLabel;
    delete s.event.note;
    if (!isHex(s.event.accent)) s.event.accent = seed.event.accent;
    if (s.event.theme !== "dark") s.event.theme = "light";
    s.rules = { ...seed.rules, ...(s.rules || {}) };
    Object.keys(seed.rules).forEach((k) => { if (k !== "steps") s.rules[k] = str(s.rules[k], seed.rules[k]); });
    const seedSteps = clone(seed.rules.steps);
    const rawSteps = Array.isArray(s.rules.steps) ? s.rules.steps : seedSteps;
    s.rules.steps = rawSteps.map((x, i) => str(x, seedSteps[i] || "")).slice(0, 12);
    s.rules.steps = s.rules.steps.map((x, i) => {
      if (i === 0 && x === LEGACY_STEP_1) return OLD_DEFAULT_STEPS_B[0];
      if (i === 5 && x === LEGACY_STEP_6) return OLD_DEFAULT_STEPS_B[5];
      return x;
    });
    if (sameList(s.rules.steps, OLD_DEFAULT_STEPS_A) || sameList(s.rules.steps, OLD_DEFAULT_STEPS_B)) {
      s.rules.steps = clone(seedSteps);
    }
    s.settings = { ...seed.settings, ...(s.settings || {}) };
    s.settings.startingBudget = Math.max(0, int(s.settings.startingBudget, 1000));
    s.settings.startingAsset = Math.max(0, int(s.settings.startingAsset, 0));
    s.settings.maxResources = Math.max(1, int(s.settings.maxResources, 4));
    s.settings.finalMinutes = Math.max(1, int(s.settings.finalMinutes, 5));
    s.settings.fontScale = Math.min(1.4, Math.max(0.8, num(s.settings.fontScale, 1)));
    if (!["asset_plus_cash", "asset_cash", "resource_cash"].includes(s.settings.scoreFormula)) s.settings.scoreFormula = "asset_plus_cash";
    ["sound", "showMovement", "requireAllBoxes"].forEach((k) => { s.settings[k] = s.settings[k] !== false && s.settings[k] !== "false"; });

    const usedTeamIds = new Set();
    s.teams = (Array.isArray(s.teams) ? s.teams : clone(seed.teams)).map((t, i) => {
      const team = { ...seed.teams[i] || {}, ...(t || {}) };
      let id = str(team.id).trim() || uid("t");
      while (usedTeamIds.has(id)) id = uid("t");
      usedTeamIds.add(id);
      team.id = id;
      team.name = str(team.name, "Team " + (i + 1)).trim() || "Team " + (i + 1);
      team.short = (str(team.short, initials(team.name)).trim().toUpperCase() || initials(team.name)).slice(0, 4);
      team.color = isHex(team.color) ? team.color : PALETTE[i % PALETTE.length];
      team.establishment = str(team.establishment).trim();
      team.establishmentAsset = Math.max(0, int(team.establishmentAsset, s.settings.startingAsset));
      team.cash = Math.max(0, int(team.cash, s.settings.startingBudget));
      team.resources = Array.isArray(team.resources) ? team.resources.map(String) : [];
      team.prevRank = Number.isFinite(Number(team.prevRank)) ? int(team.prevRank, i + 1) : i + 1;
      team.note = str(team.note);
      return team;
    });
    const teamIds = new Set(s.teams.map((t) => t.id));
    const orderSeen = new Set();
    const boardOrder = [];
    (Array.isArray(s.scoreboardOrder) ? s.scoreboardOrder : []).forEach((id) => {
      const tid = str(id).trim();
      if (teamIds.has(tid) && !orderSeen.has(tid)) { orderSeen.add(tid); boardOrder.push(tid); }
    });
    s.teams.forEach((t) => { if (!orderSeen.has(t.id)) { orderSeen.add(t.id); boardOrder.push(t.id); } });
    s.scoreboardOrder = boardOrder;
    const resSource = Array.isArray(s.resources) && s.resources.length ? s.resources : clone(seed.resources);
    s.resources = resSource.map((r, i) => {
      const res = { ...seed.resources[i] || {}, ...(r || {}) };
      res.id = str(res.id).trim() || "res-" + i;
      res.name = str(res.name, "Resource " + (i + 1)).trim();
      res.price = Math.max(0, int(res.price, 0));
      res.stock = Math.max(0, int(res.stock, 1));
      res.sold = Math.max(0, int(res.sold, 0));
      return res;
    });
    const resIds = new Set(s.resources.map((r) => r.id));
    s.teams.forEach((t) => { t.resources = t.resources.filter((id) => resIds.has(id)); });
    const roundSource = Array.isArray(s.rounds) && s.rounds.length ? s.rounds : clone(seed.rounds);
    s.rounds = roundSource.map((r, i) => {
      const base = seed.rounds[i] || seed.rounds[0];
      const round = { ...base, ...(r || {}) };
      round.id = str(round.id).trim() || "r" + (i + 1);
      round.number = i + 1;
      round.type = str(round.type, base.type);
      round.title = str(round.title, "Round " + (i + 1));
      round.kicker = str(round.kicker, "");
      round.description = str(round.description, "");
      const oldDefault = OLD_ROUND_DEFAULTS[i];
      if (oldDefault) {
        if (oldDefault.title && round.title === oldDefault.title) round.title = base.title;
        if (oldDefault.description && round.description === oldDefault.description) round.description = base.description;
      }
      round.minutes = Math.max(1, int(round.minutes, base.minutes || 10));
      round.status = ["upcoming","live","completed"].includes(round.status) ? round.status : "upcoming";
      round.situations = (Array.isArray(round.situations) ? round.situations : []).map((sit, j) => {
        const x = { ...(sit || {}) };
        x.id = str(x.id).trim() || round.id + "-s" + (j + 1);
        x.establishment = str(x.establishment).trim();
        x.title = str(x.title).trim();
        x.impact = int(x.impact, 0);
        x.kind = x.kind === "hike" ? "hike" : "crisis";
        x.applied = Boolean(x.applied);
        return x;
      });
      return round;
    });
    s.boxes = (Array.isArray(s.boxes) && s.boxes.length ? s.boxes : clone(seed.boxes)).map((b, i) => {
      const box = { ...seed.boxes[i] || {}, ...(b || {}) };
      box.id = str(box.id).trim() || String.fromCharCode(65 + i);
      box.title = str(box.title, "Box " + box.id);
      box.impact = int(box.impact, 0);
      box.factor = box.factor === null || box.factor === undefined || box.factor === "" ? null : Number(box.factor);
      if (box.factor !== null && (!Number.isFinite(box.factor) || box.factor <= 0)) box.factor = null;
      box.kind = box.kind === "crisis" ? "crisis" : "hike";
      box.note = str(box.note);
      const seedBox = seed.boxes.find((x) => x.id === box.id);
      if (seedBox) {
        if (box.title === OLD_BOX_TITLES[box.id]) box.title = seedBox.title;
        if (box.note === OLD_BOX_NOTES[box.id] || box.note === OLD_BOX_FULL_NOTES[box.id]) box.note = seedBox.note;
      }
      return box;
    });
    const boxIds = new Set(s.boxes.map((b) => b.id));
    /* Explicit empty assignments mean "Unassigned" and must survive normalize.
       Missing keys (very old saves) still fall back to the next unused box.
       A box can only be assigned to one team. */
    const rawAssign = s.boxAssignments && typeof s.boxAssignments === "object" ? s.boxAssignments : {};
    s.boxAssignments = {};
    const claimedBoxes = new Set();
    s.teams.forEach((t, i) => {
      const has = Object.prototype.hasOwnProperty.call(rawAssign, t.id);
      let want = has ? str(rawAssign[t.id]).trim() : "";
      if (!has) want = s.boxes[i] ? s.boxes[i].id : "";
      else if (want && !boxIds.has(want)) want = s.boxes[i] ? s.boxes[i].id : "";
      if (want && claimedBoxes.has(want)) want = "";
      if (want) claimedBoxes.add(want);
      s.boxAssignments[t.id] = want;
    });
    s.revealed = s.revealed && typeof s.revealed === "object" ? s.revealed : {};
    Object.keys(s.revealed).forEach((k) => { if (!teamIds.has(k) || !s.revealed[k]) delete s.revealed[k]; });
    const vault = s.mysteryVault && typeof s.mysteryVault === "object" ? s.mysteryVault : {};
    s.mysteryVault = {
      dealId: str(vault.dealId),
      dealtAt: str(vault.dealtAt),
      shuffles: Math.max(0, int(vault.shuffles, 0))
    };
    s.ledger = Array.isArray(s.ledger) ? s.ledger : [];
    s.audit = Array.isArray(s.audit) ? s.audit.slice(-100) : [];
    const roundIds = new Set(s.rounds.map((r) => r.id));
    if (!s.phase || typeof s.phase !== "object") s.phase = clone(seed.phase);
    if (!roundIds.has(s.phase.roundId)) s.phase.roundId = s.rounds[0].id;
    if (!["standby","rules","round","reveal","summary","mystery","final"].includes(s.phase.scene)) s.phase.scene = "standby";
    s.phase.revealIndex = Math.max(0, int(s.phase.revealIndex, 0));
    const curRound = s.rounds.find((r) => r.id === s.phase.roundId) || s.rounds[0];
    if (!s.timer || typeof s.timer !== "object") s.timer = clone(seed.timer);
    s.timer.roundId = roundIds.has(s.timer.roundId) ? s.timer.roundId : curRound.id;
    s.timer.durationSec = Math.max(1, int(s.timer.durationSec, curRound.minutes * 60));
    s.timer.remainingSec = Math.max(0, int(s.timer.remainingSec, s.timer.durationSec));
    s.timer.endsAt = Math.max(0, num(s.timer.endsAt, 0));
    s.timer.running = Boolean(s.timer.running);
    if (s.timer.running && s.timer.endsAt) {
      const rem = Math.ceil((s.timer.endsAt - Date.now()) / 1000);
      if (rem <= 0) { s.timer.running = false; s.timer.remainingSec = 0; s.timer.endsAt = 0; }
      else { s.timer.remainingSec = rem; }
    }
    return s;
  }

  function load() { try { const raw = localStorage.getItem(STATE_KEY); if (raw) return normalize(JSON.parse(raw)); } catch (e) {} return normalize(seed); }
  function save(state) { const next = normalize(state); next.updatedAt = nowIso(); try { localStorage.setItem(STATE_KEY, JSON.stringify(next)); } catch (e) {} return next; }
  function reset() { try { localStorage.removeItem(STATE_KEY); } catch (e) {} return normalize(seed); }
  function saveStart(stateToSave) {
    const snap = normalize(stateToSave || seed);
    snap.updatedAt = nowIso();
    try { localStorage.setItem(START_KEY, JSON.stringify(snap)); } catch (e) {}
    return snap;
  }
  function loadStart() {
    try {
      const raw = localStorage.getItem(START_KEY);
      if (raw) return normalize(JSON.parse(raw));
    } catch (e) {}
    return null;
  }
  function clearStart() { try { localStorage.removeItem(START_KEY); } catch (e) {} }

  function resourceById(state, id) { return state.resources.find((r) => r.id === id) || null; }
  function teamById(state, id) { return state.teams.find((t) => t.id === id) || null; }
  function roundById(state, id) { return state.rounds.find((r) => r.id === id) || null; }
  function currentRound(state) { return roundById(state, state.phase.roundId) || state.rounds[0]; }
  function teamResourceValue(state, team) { return (team.resources || []).reduce((sum, rid) => { const res = resourceById(state, rid); return sum + (res ? res.price : 0); }, 0); }
  /* Every team starts with a score of 1,000: 1,000 cash and asset value 0. The score is
     cash left + resource values + asset value. Paying the listed price for a resource
     moves cash into resource value, so the total stays 1,000. */
  const SCORE_BASE_CASH = seed.settings.startingBudget;
  const SCORE_BASE_ASSET = seed.settings.startingAsset;
  function teamScoreParts(state, team) {
    const rv = teamResourceValue(state, team);
    const assetDelta = team.establishmentAsset - SCORE_BASE_ASSET;
    const formula = state.settings.scoreFormula;
    if (formula === "asset_cash") return { total: team.cash + assetDelta, cash: team.cash, resources: null, assetDelta };
    if (formula === "resource_cash") return { total: team.cash + rv, cash: team.cash, resources: rv, assetDelta: null };
    return { total: team.cash + rv + assetDelta, cash: team.cash, resources: rv, assetDelta };
  }
  function teamTotal(state, team) { return teamScoreParts(state, team).total; }
  function rankedTeams(state) {
    return [...state.teams].map((t) => ({ ...t, resourceValue: teamResourceValue(state, t), total: teamTotal(state, t) }))
      .sort((a, b) => b.total - a.total || b.establishmentAsset - a.establishmentAsset || b.cash - a.cash || a.name.localeCompare(b.name))
      .map((t, i) => ({ ...t, rank: i + 1 }));
  }
  function scoreboardTeams(state) {
    const seen = new Set();
    const teams = [];
    const order = Array.isArray(state.scoreboardOrder) ? state.scoreboardOrder : [];
    order.forEach((id) => {
      const t = teamById(state, id);
      if (t && !seen.has(t.id)) { seen.add(t.id); teams.push(t); }
    });
    state.teams.forEach((t) => { if (!seen.has(t.id)) { seen.add(t.id); teams.push(t); } });
    return teams;
  }
  function movement(team, rank) {
    const prev = Number(team.prevRank);
    if (!Number.isFinite(prev) || prev <= 0 || prev === rank) return { dir: "same", label: "—", delta: 0 };
    if (prev > rank) return { dir: "up", label: "▲ " + (prev - rank), delta: prev - rank };
    return { dir: "down", label: "▼ " + (rank - prev), delta: rank - prev };
  }
  function fmtPts(v, state) { const unit = state && state.event && state.event.currency ? state.event.currency : "pts"; return money(v) + " " + unit; }
  function effectLabel(situation) { const impact = int(situation.impact, 0); return (impact > 0 ? "+" : "") + impact + "%"; }
  function boxLabel(box) { if (!box) return "—"; if (box.factor) return box.factor === 2 ? "×2" : box.factor === 0.5 ? "÷2" : "×" + box.factor; return effectLabel(box); }
  /* Round 6 stage wording: official outcome labels and outcome types (verbatim). */
  function boxOutcomeType(box) {
    if (!box) return "positive";
    if (box.factor) return Number(box.factor) >= 1 ? "positive-jackpot" : "negative-critical";
    return int(box.impact, 0) < 0 ? "negative" : "positive";
  }
  function boxOutcomeLabel(box) {
    if (!box) return "—";
    if (box.factor) {
      const f = Number(box.factor);
      if (f === 2) return "Asset Value × 2";
      if (f === 0.5) return "Asset Value ÷ 2";
      return "Asset Value × " + f;
    }
    const imp = int(box.impact, 0);
    return Math.abs(imp) + "% " + (imp < 0 ? "Decrease" : "Increase");
  }
  function applyImpact(asset, impact) { return Math.max(0, Math.round(asset * (1 + int(impact, 0) / 100))); }
  function applyBox(asset, box) { if (!box) return asset; if (box.factor) return Math.max(0, Math.round(asset * Number(box.factor))); return applyImpact(asset, box.impact); }
  function ownerOfResource(state, resourceId) { return state.teams.find((t) => (t.resources || []).includes(resourceId)) || null; }

  function canBuy(state, teamId, resourceId, bid) {
    const team = teamById(state, teamId); const res = resourceById(state, resourceId); const amount = int(bid, 0);
    if (!team) return { ok:false, reason:"Team not found." };
    if (!res) return { ok:false, reason:"Resource not found." };
    if (res.stock <= 0) return { ok:false, reason: res.name + " is already sold out." };
    if (team.resources.includes(res.id)) return { ok:false, reason: team.name + " already owns " + res.name + "." };
    if (team.resources.length >= state.settings.maxResources) return { ok:false, reason: team.name + " already has " + state.settings.maxResources + " resources." };
    if (amount <= 0) return { ok:false, reason:"Bid must be greater than 0." };
    if (amount > team.cash) return { ok:false, reason: team.name + " only has " + money(team.cash) + " pts cash." };
    return { ok:true, reason:"OK", amount };
  }
  function doBuy(state, teamId, resourceId, bid) {
    const check = canBuy(state, teamId, resourceId, bid); if (!check.ok) return { state, error: check.reason };
    const next = clone(state); const team = teamById(next, teamId); const res = resourceById(next, resourceId);
    const before = { asset: team.establishmentAsset, resourceValue: teamResourceValue(next, team), cash: team.cash, total: teamTotal(next, team) };
    team.cash -= check.amount; team.resources.push(res.id); res.stock -= 1; res.sold += 1;
    const after = { asset: team.establishmentAsset, resourceValue: teamResourceValue(next, team), cash: team.cash, total: teamTotal(next, team) };
    next.ledger.push({ id: uid("l"), at: nowIso(), roundId: next.phase.roundId, type: "buy", teamId, teamName: team.name, resourceId: res.id, resourceName: res.name, amount: check.amount, before, after, note: team.name + " bought " + res.name + " for " + check.amount + " pts" });
    next.audit.push({ id: uid("a"), at: nowIso(), action: "buy", details: team.name + " bought " + res.name + " for " + check.amount });
    return { state: next, error: null };
  }
  function canSell(state, sellerId, buyerId, resourceId, price) {
    const seller = teamById(state, sellerId); const buyer = teamById(state, buyerId); const res = resourceById(state, resourceId); const amount = int(price, 0);
    if (!seller || !buyer) return { ok:false, reason:"Seller or buyer not found." };
    if (seller.id === buyer.id) return { ok:false, reason:"Seller and buyer must be different teams." };
    if (!res) return { ok:false, reason:"Resource not found." };
    if (!seller.resources.includes(res.id)) return { ok:false, reason: seller.name + " does not own " + res.name + "." };
    if (buyer.resources.includes(res.id)) return { ok:false, reason: buyer.name + " already owns " + res.name + "." };
    if (buyer.resources.length >= state.settings.maxResources) return { ok:false, reason: buyer.name + " already has " + state.settings.maxResources + " resources." };
    if (amount <= 0) return { ok:false, reason:"Sale price must be greater than 0." };
    if (amount > buyer.cash) return { ok:false, reason: buyer.name + " only has " + money(buyer.cash) + " pts cash." };
    return { ok:true, reason:"OK", amount };
  }
  function doSell(state, sellerId, buyerId, resourceId, price) {
    const check = canSell(state, sellerId, buyerId, resourceId, price); if (!check.ok) return { state, error: check.reason };
    const next = clone(state); const seller = teamById(next, sellerId); const buyer = teamById(next, buyerId); const res = resourceById(next, resourceId);
    seller.resources = seller.resources.filter((id) => id !== res.id); buyer.resources.push(res.id); seller.cash += check.amount; buyer.cash -= check.amount;
    next.ledger.push({ id: uid("l"), at: nowIso(), roundId: next.phase.roundId, type: "sell", sellerId, buyerId, sellerName: seller.name, buyerName: buyer.name, resourceId: res.id, resourceName: res.name, amount: check.amount, note: seller.name + " sold " + res.name + " to " + buyer.name + " for " + check.amount + " pts" });
    next.audit.push({ id: uid("a"), at: nowIso(), action: "sell", details: seller.name + " sold " + res.name + " to " + buyer.name + " for " + check.amount });
    return { state: next, error: null };
  }
  function canSwap(state, teamAId, resAId, teamBId, resBId, cashAtoB) {
    const a = teamById(state, teamAId); const b = teamById(state, teamBId); const resA = resAId ? resourceById(state, resAId) : null; const resB = resBId ? resourceById(state, resBId) : null; const cash = int(cashAtoB, 0);
    if (!a || !b) return { ok:false, reason:"Both teams are required." };
    if (a.id === b.id) return { ok:false, reason:"Choose two different teams." };
    if (!resA && !resB) return { ok:false, reason:"Select at least one resource to swap." };
    if (resA && !a.resources.includes(resA.id)) return { ok:false, reason: a.name + " does not own " + resA.name + "." };
    if (resB && !b.resources.includes(resB.id)) return { ok:false, reason: b.name + " does not own " + resB.name + "." };
    if (cash > 0 && a.cash < cash) return { ok:false, reason: a.name + " only has " + money(a.cash) + " pts cash." };
    if (cash < 0 && b.cash < Math.abs(cash)) return { ok:false, reason: b.name + " only has " + money(b.cash) + " pts cash." };
    const aCount = a.resources.length - (resA ? 1 : 0) + (resB ? 1 : 0);
    const bCount = b.resources.length - (resB ? 1 : 0) + (resA ? 1 : 0);
    if (aCount > state.settings.maxResources) return { ok:false, reason: a.name + " would exceed the " + state.settings.maxResources + "-resource limit." };
    if (bCount > state.settings.maxResources) return { ok:false, reason: b.name + " would exceed the " + state.settings.maxResources + "-resource limit." };
    return { ok:true, reason:"OK", cash };
  }
  function doSwap(state, teamAId, resAId, teamBId, resBId, cashAtoB) {
    const check = canSwap(state, teamAId, resAId, teamBId, resBId, cashAtoB); if (!check.ok) return { state, error: check.reason };
    const next = clone(state); const a = teamById(next, teamAId); const b = teamById(next, teamBId); const resA = resAId ? resourceById(next, resAId) : null; const resB = resBId ? resourceById(next, resBId) : null;
    if (resA) { a.resources = a.resources.filter((id) => id !== resA.id); b.resources.push(resA.id); }
    if (resB) { b.resources = b.resources.filter((id) => id !== resB.id); a.resources.push(resB.id); }
    if (check.cash > 0) { a.cash -= check.cash; b.cash += check.cash; }
    if (check.cash < 0) { b.cash -= Math.abs(check.cash); a.cash += Math.abs(check.cash); }
    const parts = []; if (resA) parts.push(a.name + " gives " + resA.name); if (resB) parts.push(b.name + " gives " + resB.name); if (check.cash !== 0) parts.push((check.cash > 0 ? a.name : b.name) + " pays " + Math.abs(check.cash) + " pts");
    next.ledger.push({ id: uid("l"), at: nowIso(), roundId: next.phase.roundId, type: "swap", teamAId, teamBId, resAId: resA ? resA.id : "", resBId: resB ? resB.id : "", cash: check.cash, note: parts.join(" · ") });
    next.audit.push({ id: uid("a"), at: nowIso(), action: "swap", details: parts.join(" · ") });
    return { state: next, error: null };
  }
  function applySituation(state, roundId, situationId) {
    const next = clone(state); const round = roundById(next, roundId); if (!round) return { state, error: "Round not found." };
    const sit = round.situations.find((s) => s.id === situationId); if (!sit) return { state, error: "Situation not found." };
    if (sit.applied) return { state, error: "Situation already applied." };
    const target = str(sit.establishment).trim().toLowerCase();
    const affected = next.teams.filter((t) => str(t.establishment).trim().toLowerCase() === target);
    const changes = [];
    affected.forEach((team) => { const before = team.establishmentAsset; team.establishmentAsset = applyImpact(before, sit.impact); team.note = "R" + round.number + " · " + sit.title + " " + effectLabel(sit); changes.push({ teamId: team.id, teamName: team.name, before, after: team.establishmentAsset }); });
    sit.applied = true; sit.appliedAt = nowIso(); sit.changes = changes;
    next.ledger.push({ id: uid("l"), at: nowIso(), roundId, type: "situation", situationId: sit.id, title: sit.title, establishment: sit.establishment, impact: sit.impact, changes, note: "R" + round.number + " " + sit.title + " (" + effectLabel(sit) + ") applied to " + (changes.length ? changes.map((c)=>c.teamName).join(", ") : "no owner") });
    next.audit.push({ id: uid("a"), at: nowIso(), action: "situation", details: "R" + round.number + " " + sit.title + " " + effectLabel(sit) + " · " + changes.length + " team(s)" });
    return { state: next, error: null, changes };
  }
  function revealBox(state, teamId) {
    const next = clone(state); const team = teamById(next, teamId); if (!team) return { state, error: "Team not found." };
    if (next.revealed[teamId]) return { state, error: "Box already revealed." };
    const boxId = next.boxAssignments[teamId]; const box = next.boxes.find((b) => b.id === boxId); if (!box) return { state, error: "No box assigned to this team." };
    const before = team.establishmentAsset; const prevNote = str(team.note); team.establishmentAsset = applyBox(before, box); team.note = "Box " + box.id + " · " + box.title + " " + boxLabel(box);
    next.revealed[teamId] = { boxId: box.id, at: nowIso(), before, after: team.establishmentAsset, prevNote, effectLabel: boxOutcomeLabel(box), outcomeType: boxOutcomeType(box) };
    next.ledger.push({ id: uid("l"), at: nowIso(), roundId: "r6", type: "box", teamId, teamName: team.name, boxId: box.id, boxTitle: box.title, effect: boxLabel(box), before, after: team.establishmentAsset, note: team.name + " opened Box " + box.id + " (" + box.title + " " + boxLabel(box) + ")" });
    next.audit.push({ id: uid("a"), at: nowIso(), action: "box", details: team.name + " opened Box " + box.id + " " + box.title + " " + boxLabel(box) });
    return { state: next, error: null, box };
  }
  function allBoxesRevealed(state) { return state.teams.every((t) => state.revealed[t.id]); }
  function snapshotRanks(state) { const ranked = rankedTeams(state); const next = clone(state); ranked.forEach((t, i) => { const team = teamById(next, t.id); if (team) team.prevRank = i + 1; }); return next; }
  function sendCommand(cmd) { const payload = { ...cmd, ts: Date.now(), id: uid("cmd") }; try { localStorage.setItem(COMMAND_KEY, JSON.stringify(payload)); } catch (e) {} return payload; }
  function readCommand() { try { const raw = localStorage.getItem(COMMAND_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } }
  function getTheme(state) { try { const t = localStorage.getItem(THEME_KEY); if (t === "dark" || t === "light") return t; } catch (e) {} return state && state.event && state.event.theme === "dark" ? "dark" : "light"; }
  function setTheme(mode) { const t = mode === "dark" ? "dark" : "light"; document.documentElement.dataset.theme = t; try { localStorage.setItem(THEME_KEY, t); } catch (e) {} return t; }
  function toggleTheme() { return setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"); }
  function formatClock(d) { const dt = d instanceof Date ? d : new Date(); return dt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false }); }
  function downloadJson(filename, data) { const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }

  return {
    VERSION, STATE_KEY, START_KEY, COMMAND_KEY, THEME_KEY, PALETTE,
    clone, str, num, int, esc, uid, pad2, nowIso, money, initials,
    seed, normalize, load, save, reset, saveStart, loadStart, clearStart,
    resourceById, teamById, roundById, currentRound,
    teamResourceValue, teamScoreParts, teamTotal, rankedTeams, scoreboardTeams, movement,
    fmtPts, effectLabel, boxLabel, boxOutcomeType, boxOutcomeLabel, applyImpact, applyBox, ownerOfResource,
    canBuy, doBuy, canSell, doSell, canSwap, doSwap,
    applySituation, revealBox, allBoxesRevealed, snapshotRanks,
    sendCommand, readCommand, getTheme, setTheme, toggleTheme,
    formatClock, downloadJson
  };
})();
