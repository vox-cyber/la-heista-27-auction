/* La Heista '27 — admin HTML templates. Logic lives in admin.js. */
window.LHAdminViews = (() => {
  "use strict";

  const LH = window.LH;
  const esc = LH.esc;
  const pad2 = (n) => String(n).padStart(2, "0");
  const money = LH.money;

  const ROUND_TYPES = [
    ["buy", "Buy"],
    ["swap", "Swap"],
    ["rebuy", "Re-Buy"],
    ["sell", "Sell"],
    ["mystery", "Mystery"]
  ];

  function sectionOpen(n, id, title, help) {
    return `<section class="admin-section" id="admin-${id}">
      <div class="section-head">
        <span class="section-num">${n}</span>
        <div>
          <h2>${title}</h2>
          <p class="section-help">${help}</p>
        </div>
      </div>`;
  }

  function teamTotalHtml(state, team) {
    const p = LH.teamScoreParts(state, team);
    const parts = [`Cash ${money(p.cash)}`];
    if (p.resources !== null) parts.push(`Resources ${money(p.resources)}`);
    if (p.assetDelta !== null) parts.push(`Asset change ${p.assetDelta > 0 ? "+" : ""}${money(p.assetDelta)}`);
    return `${parts.join(" + ")} = <strong>${money(p.total)} ${esc(state.event.currency || "pts")}</strong>`;
  }

  function resourceStatus(state, res) {
    const owner = LH.ownerOfResource(state, res.id);
    return owner
      ? { text: "Owned by " + owner.name, cls: "hike" }
      : { text: "Available", cls: "neutral" };
  }

  function sitTagText(sit) {
    return (sit.applied ? "Applied · " : "") + LH.effectLabel(sit);
  }

  function roundMetaText(r) {
    return `${LH.int(r.minutes, 10)} min · ${r.type} · ${r.situations.length} situation${r.situations.length === 1 ? "" : "s"}`;
  }

  function boxEffectKey(box) {
    if (box.factor === null || box.factor === undefined) return "percent";
    if (box.factor === 2) return "x2";
    if (box.factor === 0.5) return "half";
    if (box.factor === 1.5) return "x1.5";
    return "x" + box.factor;
  }

  function boxEffectOptions(box) {
    const key = boxEffectKey(box);
    const opts = [
      ["percent", "Percent (+/−)"],
      ["x2", "×2 (double)"],
      ["half", "÷2 (half)"],
      ["x1.5", "×1.5 (1.5 times)"]
    ];
    if (!opts.some((o) => o[0] === key)) opts.push([key, "×" + box.factor]);
    return opts.map((o) => `<option value="${esc(o[0])}" ${o[0] === key ? "selected" : ""}>${esc(o[1])}</option>`).join("");
  }

  function boxBadgeText(box) {
    return `${LH.boxLabel(box)} · ${box.kind === "hike" ? "Hike" : "Crisis"}`;
  }

  /* 1 — SHOW NOW */
  function renderNowSection(state) {
    const round = LH.currentRound(state);
    const roundOpts = state.rounds.map((r) => `<option value="${esc(r.id)}">Round ${pad2(r.number)} · ${esc(r.title)}</option>`).join("");
    return `${sectionOpen(1, "now", "Show now", "Run the projector from here. Use the big next-step button, or choose any screen yourself.")}
      <div class="card now-card">
        <div class="now-grid">
          <div class="now-block">
            <div class="big-label">Projector is showing</div>
            <div class="now-screen" id="nowScreen">—</div>
            <div class="now-note" id="nowHint"></div>
            <div class="big-btn-row" id="nowSteps" style="margin-top:16px;"></div>
          </div>
          <div class="now-block">
            <div class="big-label">Round timer</div>
            <div class="item-title" id="nowRoundLabel" style="margin:4px 0;">—</div>
            <div class="admin-timer" id="nowTimer">--:--</div>
            <div class="timer-hint" id="nowTimerHint"></div>
            <div class="big-btn-row">
              <button class="big-btn primary" type="button" id="nowTimerToggle" data-timer-action="toggle">Start timer</button>
              <button class="big-btn soft" type="button" id="nowTimerSkip" data-timer-action="skip">Skip time</button>
              <button class="big-btn soft" type="button" id="nowTimerReset" data-timer-action="reset">Reset timer</button>
            </div>
            <div class="field-help" style="margin-top:8px;">Start or stop the clock, skip the rest of the time, or reset it to the full round time.</div>
          </div>
        </div>
        <div class="field-block">
          <div class="edit-grid">
            <label class="field">
              <span class="field-label">Round</span>
              <select id="nowRoundSelect">${roundOpts}</select>
              <span class="field-help">Choose the round you want to show or run. Its timer starts fresh.</span>
            </label>
            <label class="field">
              <span class="field-label">Screen on the projector</span>
              <select id="nowScreenSelect">
                <option value="standby">Title screen</option>
                <option value="rules">Rules and prices</option>
                <option value="round-intro" id="nowOptIntro">Round introduction</option>
                <option value="round-live" id="nowOptLive">Live board</option>
                <option value="round-reveal" id="nowOptReveal">Situations</option>
                <option value="round-summary" id="nowOptSummary">Round summary</option>
                <option value="mystery">Mystery boxes</option>
                <option value="final" id="nowOptFinal">Final standings</option>
              </select>
              <span class="field-help">Pick any screen to jump straight to it.</span>
            </label>
          </div>
        </div>
      </div>
    </section>`;
  }

  /* 2 — EVENT DETAILS */
  function renderEventSection(state) {
    const e = state.event;
    return `${sectionOpen(2, "event", "Event details", "These words appear on the title screen and along the top of the projector.")}
      <div class="card">
        <div class="edit-grid">
          <label class="field">
            <span class="field-label">Festival name</span>
            <input type="text" data-event-field="fest" value="${esc(e.fest)}" autocomplete="off">
          </label>
          <label class="field">
            <span class="field-label">Edition</span>
            <input type="text" data-event-field="edition" value="${esc(e.edition)}" autocomplete="off">
            <span class="field-help">For example: '27</span>
          </label>
          <label class="field span-2">
            <span class="field-label">Small label under the festival name</span>
            <input type="text" data-event-field="subtitle" value="${esc(e.subtitle)}" autocomplete="off">
            <span class="field-help">Shown as the small red “Asset Auction” line on the title screen.</span>
          </label>
          <label class="field span-2">
            <span class="field-label">Slogan below it</span>
            <input type="text" data-event-field="tagline" value="${esc(e.tagline)}" autocomplete="off">
            <span class="field-help">For example: Six teams. Three rounds. One final reveal.</span>
          </label>
          <label class="field span-2">
            <span class="field-label">Small line above the festival name</span>
            <input type="text" data-event-field="strapline" value="${esc(e.strapline)}" autocomplete="off">
          </label>
          <label class="field">
            <span class="field-label">Date</span>
            <input type="text" data-event-field="date" value="${esc(e.date)}" autocomplete="off">
          </label>
          <label class="field">
            <span class="field-label">Place</span>
            <input type="text" data-event-field="venue" value="${esc(e.venue)}" autocomplete="off">
          </label>
          <label class="field">
            <span class="field-label">Points word</span>
            <input type="text" data-event-field="currency" value="${esc(e.currency)}" autocomplete="off">
            <span class="field-help">Shown after scores. For example: pts</span>
          </label>
          <label class="field">
            <span class="field-label">Accent colour</span>
            <input type="color" data-event-field="accent" value="${esc(e.accent)}">
            <span class="field-help">Used for Asset Auction and highlights.</span>
          </label>
          <label class="field span-2">
            <span class="field-label">Words on the big start button</span>
            <input type="text" data-event-field="startLabel" value="${esc(e.startLabel || "Enter the auction")}" autocomplete="off">
            <span class="field-help">Shown on the title screen. For example: Enter the auction.</span>
          </label>
        </div>
      </div>
    </section>`;
  }

  /* 3 — RULES */
  function renderRulesSection(state) {
    const r = state.rules;
    return `${sectionOpen(3, "rules", "Rules", "Words shown on the Rules screen. Edit any box and it saves by itself.")}
      <div class="item-list">
        <div class="card">
          <div class="field-block-title">Headings</div>
          <div class="edit-grid">
            <label class="field">
              <span class="field-label">Small line above the page title</span>
              <input type="text" data-rule-field="kicker" value="${esc(r.kicker)}" autocomplete="off">
            </label>
            <label class="field">
              <span class="field-label">Rules page title</span>
              <input type="text" data-rule-field="title" value="${esc(r.title)}" autocomplete="off">
            </label>
            <label class="field">
              <span class="field-label">Heading above resource prices</span>
              <input type="text" data-rule-field="resourceHeading" value="${esc(r.resourceHeading)}" autocomplete="off">
            </label>
            <label class="field">
              <span class="field-label">Word beside the prices</span>
              <input type="text" data-rule-field="priceLabel" value="${esc(r.priceLabel)}" autocomplete="off">
            </label>
            <label class="field">
              <span class="field-label">Heading above how the room runs</span>
              <input type="text" data-rule-field="howHeading" value="${esc(r.howHeading)}" autocomplete="off">
            </label>
            <label class="field">
              <span class="field-label">Heading above the round list</span>
              <input type="text" data-rule-field="scheduleHeading" value="${esc(r.scheduleHeading)}" autocomplete="off">
            </label>
            <label class="field span-2">
              <span class="field-label">Word beside each round time</span>
              <input type="text" data-rule-field="scheduleTimerLabel" value="${esc(r.scheduleTimerLabel)}" autocomplete="off">
            </label>
          </div>
        </div>

        <div class="card">
          <div class="field-block-title">Lines under the resource prices</div>
          <div class="edit-grid">
            <label class="field span-2">
              <span class="field-label">Budget line</span>
              <textarea data-rule-field="budget" rows="2">${esc(r.budget)}</textarea>
            </label>
            <label class="field span-2">
              <span class="field-label">Resource limit line</span>
              <textarea data-rule-field="limit" rows="2">${esc(r.limit)}</textarea>
            </label>
            <label class="field span-2">
              <span class="field-label">Bidding line</span>
              <textarea data-rule-field="bidding" rows="2">${esc(r.bidding)}</textarea>
            </label>
          </div>
        </div>

        <div class="card">
          <div class="field-block-title">How the room runs</div>
          <p class="field-help" style="margin:0 0 12px;">These are the steps on the Rules screen. Edit any step.</p>
          <div class="item-list">
            ${(r.steps || []).map((step, i) => `
              <label class="field">
                <span class="field-label">Step ${i + 1}</span>
                <textarea data-rule-step="${i}" rows="2">${esc(step)}</textarea>
              </label>`).join("")}
          </div>
        </div>
      </div>
    </section>`;
  }

  /* 4 — RESOURCES */
  function renderResourcesSection(state) {
    return `${sectionOpen(4, "resources", "Resources", "Change a resource name or its starting price. Teams and totals update by themselves.")}
      <div class="resource-grid">
        ${state.resources.map((r, i) => {
          const status = resourceStatus(state, r);
          return `<div class="item-card compact" data-resource-card="${esc(r.id)}">
            <div class="item-head">
              <div class="item-title">Resource ${pad2(i + 1)}</div>
              <span class="tag ${status.cls}" data-resource-status="${esc(r.id)}">${esc(status.text)}</span>
            </div>
            <div class="edit-grid">
              <label class="field">
                <span class="field-label">Name</span>
                <input type="text" data-resource-id="${esc(r.id)}" data-resource-field="name" value="${esc(r.name)}" autocomplete="off">
              </label>
              <label class="field">
                <span class="field-label">Starting price</span>
                <input type="number" min="0" step="5" data-resource-id="${esc(r.id)}" data-resource-field="price" value="${LH.int(r.price, 0)}">
              </label>
            </div>
          </div>`;
        }).join("")}
      </div>
    </section>`;
  }

  /* 5 — TEAMS */
  function renderTeamsSection(state) {
    return `${sectionOpen(5, "teams", "Teams", "Edit each team's establishment, asset value and cash. Tick a resource when the team wins or receives it. A tick means the team owns it.")}
      <p class="field-help" style="margin:-4px 0 14px; font-size:16px;">Only want to type each team's money? <a href="money.html" style="color:var(--a-accent); font-weight:700;">Open the Team money dashboard &rarr;</a></p>
      <div class="item-list">
        ${state.teams.map((t, idx) => `
          <div class="item-card" data-team-card="${esc(t.id)}">
            <div class="item-head">
              <div>
                <div class="item-title">
                  <span class="team-dot" data-team-dot="${esc(t.id)}" style="background:${esc(t.color)}"></span>
                  <span data-team-title="${esc(t.id)}">${esc(t.name)}</span>
                </div>
                <div class="item-meta">Team ${idx + 1}</div>
              </div>
              <span class="tag neutral" data-team-count="${esc(t.id)}">${t.resources.length} of ${state.settings.maxResources} resources</span>
            </div>

            <div class="edit-grid three">
              <label class="field span-2">
                <span class="field-label">Team name</span>
                <input type="text" data-team-id="${esc(t.id)}" data-team-field="name" value="${esc(t.name)}" autocomplete="off">
              </label>
              <label class="field">
                <span class="field-label">Short code</span>
                <input type="text" data-team-id="${esc(t.id)}" data-team-field="short" value="${esc(t.short)}" maxlength="4" autocomplete="off">
                <span class="field-help">Up to 4 letters.</span>
              </label>
              <label class="field span-2">
                <span class="field-label">Establishment</span>
                <input type="text" data-team-id="${esc(t.id)}" data-team-field="establishment" value="${esc(t.establishment)}" autocomplete="off">
                <span class="field-help">This links the team to crisis and hike situations.</span>
              </label>
              <label class="field">
                <span class="field-label">Colour</span>
                <input type="color" data-team-id="${esc(t.id)}" data-team-field="color" value="${esc(t.color)}">
              </label>
              <label class="field">
                <span class="field-label">Asset value</span>
                <input type="number" min="0" step="10" data-team-id="${esc(t.id)}" data-team-field="establishmentAsset" value="${LH.int(t.establishmentAsset, 0)}">
              </label>
              <label class="field">
                <span class="field-label">Cash left</span>
                <input type="number" min="0" step="10" data-team-id="${esc(t.id)}" data-team-field="cash" value="${LH.int(t.cash, 0)}">
              </label>
            </div>

            <div class="field-block">
              <div class="field-block-title">Resources this team owns</div>
              <div class="check-grid">
                ${state.resources.map((r) => {
                  const checked = t.resources.includes(r.id);
                  return `<label class="check-line ${checked ? "is-checked" : ""}">
                    <input type="checkbox" data-team-id="${esc(t.id)}" data-resource-check="${esc(r.id)}" ${checked ? "checked" : ""}>
                    <span><span data-resource-check-name="${esc(r.id)}">${esc(r.name)}</span><span class="check-meta"><span data-resource-check-price="${esc(r.id)}">${money(r.price)}</span> pts</span></span>
                  </label>`;
                }).join("")}
              </div>
            </div>

            <div class="total-strip" data-team-total="${esc(t.id)}">${teamTotalHtml(state, t)}</div>
          </div>`).join("")}
      </div>
    </section>`;
  }

  /* 6 — ROUNDS */
  function renderSituation(s, roundId, idx) {
    const id = esc(s.id);
    const rid = esc(roundId);
    return `<div class="situation-edit" data-situation-card="${id}">
      <div class="situation-head">
        <strong>Situation ${idx + 1}${s.applied ? " · already applied" : ""}</strong>
        <span class="tag ${s.kind}" data-situation-tag>${esc(sitTagText(s))}</span>
      </div>
      <div class="edit-grid three">
        <label class="field span-2">
          <span class="field-label">Situation name</span>
          <input type="text" data-round-id="${rid}" data-situation-id="${id}" data-situation-field="title" value="${esc(s.title)}" autocomplete="off">
        </label>
        <label class="field">
          <span class="field-label">Change to asset value (%)</span>
          <input type="number" step="5" data-round-id="${rid}" data-situation-id="${id}" data-situation-field="impact" value="${LH.int(s.impact, 0)}">
          <span class="field-help">Minus lowers it. Plus raises it.</span>
        </label>
        <label class="field span-2">
          <span class="field-label">Establishment affected</span>
          <input type="text" list="establishment-options" data-round-id="${rid}" data-situation-id="${id}" data-situation-field="establishment" value="${esc(s.establishment)}" autocomplete="off">
        </label>
        <label class="field">
          <span class="field-label">Effect</span>
          <select data-round-id="${rid}" data-situation-id="${id}" data-situation-field="kind">
            <option value="crisis" ${s.kind === "crisis" ? "selected" : ""}>Crisis (lowers value)</option>
            <option value="hike" ${s.kind === "hike" ? "selected" : ""}>Hike (raises value)</option>
          </select>
        </label>
      </div>
    </div>`;
  }

  function renderRoundsSection(state) {
    const currentId = state.phase.roundId;
    return `${sectionOpen(6, "rounds", "Rounds", "Open a round to edit its name, timer, description and its two situations. Each round is a separate card.")}
      <div class="item-list">
        ${state.rounds.map((r) => `
          <details class="card round-card" data-round-card="${esc(r.id)}" ${r.id === currentId ? "open" : ""}>
            <summary class="round-summary">
              <span class="round-summary-num">${pad2(r.number)}</span>
              <span class="round-summary-main">
                <strong data-round-summary-title="${esc(r.id)}">${esc(r.title)}</strong>
                <span data-round-meta="${esc(r.id)}">${esc(roundMetaText(r))}</span>
              </span>
              <span class="tag neutral">${r.id === currentId ? "On projector now" : "Edit"}</span>
            </summary>
            <div class="round-edit-body">
              <div class="edit-grid three">
                <label class="field span-2">
                  <span class="field-label">Round name</span>
                  <input type="text" data-round-id="${esc(r.id)}" data-round-field="title" value="${esc(r.title)}" autocomplete="off">
                </label>
                <label class="field">
                  <span class="field-label">Timer (minutes)</span>
                  <input type="number" min="1" step="1" data-round-id="${esc(r.id)}" data-round-field="minutes" value="${LH.int(r.minutes, 10)}">
                </label>
                <label class="field span-2">
                  <span class="field-label">Small line above the round name</span>
                  <input type="text" data-round-id="${esc(r.id)}" data-round-field="kicker" value="${esc(r.kicker)}" autocomplete="off">
                </label>
                <label class="field">
                  <span class="field-label">Round type</span>
                  <select data-round-id="${esc(r.id)}" data-round-field="type">
                    ${ROUND_TYPES.map(([val, label]) => `<option value="${val}" ${r.type === val ? "selected" : ""}>${label}</option>`).join("")}
                  </select>
                </label>
                <label class="field span-3">
                  <span class="field-label">What happens in this round</span>
                  <textarea data-round-id="${esc(r.id)}" data-round-field="description" rows="2">${esc(r.description)}</textarea>
                </label>
              </div>

              <div class="field-block">
                <div class="field-block-title">Situations shown after the timer</div>
                <p class="field-help" style="margin:0 0 10px;">Each situation changes the asset value of one establishment. A minus number is a crisis; a plus number is a hike. Once a situation is applied, changing its numbers will not undo the score change.</p>
                ${r.situations.length
                  ? r.situations.map((s, j) => renderSituation(s, r.id, j)).join("")
                  : `<p class="field-help">This round has no situations.</p>`}
              </div>
            </div>
          </details>`).join("")}
      </div>
      <datalist id="establishment-options">
        ${[...new Set(state.teams.map((t) => t.establishment).filter(Boolean))].map((name) => `<option value="${esc(name)}"></option>`).join("")}
      </datalist>
    </section>`;
  }

  /* 7 — MYSTERY BOXES */
  function renderBoxesSection(state) {
    return `${sectionOpen(7, "boxes", "Mystery boxes", "Each box has a name, a short note and an effect. Percent changes add or subtract from the asset value; × and ÷ change the whole asset value.")}
      <div class="boxes-grid">
        ${state.boxes.map((b) => `
          <div class="item-card compact" data-box-card="${esc(b.id)}">
            <div class="item-head">
              <div class="item-title"><span class="section-num box-letter">${esc(b.id)}</span> Box ${esc(b.id)}</div>
              <span class="tag ${b.kind}" data-box-badge>${esc(boxBadgeText(b))}</span>
            </div>
            <div class="edit-grid">
              <label class="field span-2">
                <span class="field-label">Box name</span>
                <input type="text" data-box-id="${esc(b.id)}" data-box-field="title" value="${esc(b.title)}" autocomplete="off">
              </label>
              <label class="field">
                <span class="field-label">Effect</span>
                <select data-box-id="${esc(b.id)}" data-box-field="effect">${boxEffectOptions(b)}</select>
              </label>
              <label class="field" data-box-percent ${b.factor === null ? "" : "hidden"}>
                <span class="field-label">Percent change</span>
                <input type="number" step="5" data-box-id="${esc(b.id)}" data-box-field="impact" value="${LH.int(b.impact, 0)}">
              </label>
              <label class="field span-2">
                <span class="field-label">Short note shown when opened</span>
                <input type="text" data-box-id="${esc(b.id)}" data-box-field="note" value="${esc(b.note)}" autocomplete="off">
              </label>
            </div>
          </div>`).join("")}
      </div>

      <div class="card" style="margin-top:14px;">
        <div class="item-title">Who gets which box</div>
        <p class="field-help" style="margin:6px 0 8px;">Each team opens one box. You can change a box only before that team opens it. Use Unassigned to leave a team without a box.</p>
        <div class="box-team-list">
          ${state.teams.map((t) => {
            const assigned = state.boxAssignments[t.id] || "";
            const rev = state.revealed[t.id];
            const box = state.boxes.find((b) => b.id === assigned);
            return `<div class="box-team-row">
              <div class="box-team-info">
                <div class="box-team-name" data-box-team-name="${esc(t.id)}">${esc(t.name)}</div>
                <div class="box-team-est" data-box-team-est="${esc(t.id)}">${esc(t.establishment || "No establishment")}</div>
              </div>
              <label class="field">
                <span class="field-label">Box</span>
                <select data-assignment-team="${esc(t.id)}">
                  <option value="" ${assigned ? "" : "selected"}>Unassigned</option>
                  ${state.boxes.map((b) => `<option value="${esc(b.id)}" data-box-option="${esc(b.id)}" ${b.id === assigned ? "selected" : ""}>Box ${esc(b.id)} · ${esc(LH.boxLabel(b))} · ${esc(b.title)}</option>`).join("")}
                </select>
              </label>
              <div class="box-result">${rev ? `${money(rev.before)} → ${money(rev.after)}` : (assigned ? "Still sealed" : "No box assigned")}</div>
              ${rev
                ? `<span class="tag ${box ? box.kind : "neutral"}">Opened ${box ? esc(LH.boxLabel(box)) : ""}</span>`
                : `<button class="big-btn small" type="button" data-open-box="${esc(t.id)}" ${assigned ? "" : "disabled"}>Open box</button>`}
            </div>`;
          }).join("")}
        </div>
        <div class="big-btn-row" style="margin-top:14px;">
          <button class="big-btn soft" type="button" data-open-next>Open next sealed box</button>
          <button class="big-btn soft" type="button" data-open-all>Open all boxes</button>
        </div>
      </div>
    </section>`;
  }

  /* 8 — SCORING */
  function renderScoringSection(state) {
    const s = state.settings;
    return `${sectionOpen(8, "scoring", "Scoring", "The rules for working out scores and a few projector choices.")}
      <div class="card">
        <p class="field-help" style="margin:0 0 14px;">Every team starts with a score of <strong>1,000 points</strong>: 1,000 cash, plus one establishment worth 1,000. The score is cash left + resource values + asset change (asset value minus its 1,000 starting value). Paying the listed price for a resource keeps the score at 1,000.</p>
        <div class="edit-grid three">
          <label class="field">
            <span class="field-label">Most resources per team</span>
            <input type="number" min="1" step="1" data-setting-field="maxResources" value="${LH.int(s.maxResources, 4)}">
            <span class="field-help">The purchase limit for every team.</span>
          </label>
          <label class="field span-2">
            <span class="field-label">How the final score is worked out</span>
            <select data-setting-field="scoreFormula">
              <option value="asset_plus_cash" ${s.scoreFormula === "asset_plus_cash" ? "selected" : ""}>Cash left + resource values + asset change</option>
              <option value="asset_cash" ${s.scoreFormula === "asset_cash" ? "selected" : ""}>Cash left + asset change</option>
              <option value="resource_cash" ${s.scoreFormula === "resource_cash" ? "selected" : ""}>Cash left + resource values</option>
            </select>
            <span class="field-help">The default adds all three together. Every option starts at 1,000.</span>
          </label>
          <label class="field">
            <span class="field-label">Final scoring time (minutes)</span>
            <input type="number" min="1" step="1" data-setting-field="finalMinutes" value="${LH.int(s.finalMinutes, 5)}">
          </label>
        </div>

        <div class="field-block">
          <div class="field-block-title">Projector choices</div>
          <div class="check-grid">
            <label class="check-line ${s.showMovement ? "is-checked" : ""}">
              <input type="checkbox" data-setting-field="showMovement" ${s.showMovement ? "checked" : ""}>
              <span>Show ▲▼ movement arrows<span class="check-meta">On the round summary and final table</span></span>
            </label>
            <label class="check-line ${s.requireAllBoxes ? "is-checked" : ""}">
              <input type="checkbox" data-setting-field="requireAllBoxes" ${s.requireAllBoxes ? "checked" : ""}>
              <span>Final standings wait for all boxes<span class="check-meta">The final screen unlocks only after every box is open</span></span>
            </label>
            <label class="check-line ${s.sound ? "is-checked" : ""}">
              <input type="checkbox" data-setting-field="sound" ${s.sound ? "checked" : ""}>
              <span>Beep when a timer reaches zero<span class="check-meta">Plays on this device</span></span>
            </label>
          </div>
        </div>
      </div>
    </section>`;
  }

  /* 9 — BACKUP */
  function renderBackupSection(state, hasStart) {
    return `${sectionOpen(9, "backup", "Backup", "Rarely needed. Save a copy before the show, or go back to a saved moment if something goes wrong.")}
      <div class="card backup-card">
        <p class="backup-note">A backup file keeps every team, score, round and edit. Keep it in a safe folder or send it to your own phone.</p>
        <div class="backup-actions">
          <button class="big-btn soft" type="button" data-action="export">Download a backup file</button>
          <button class="big-btn soft" type="button" data-action="import">Load a backup file</button>
          <input id="importFile" type="file" accept="application/json,.json" hidden>
        </div>
        <p class="backup-note">${hasStart ? "A start point is saved. Restoring it brings back that moment." : "No start point saved yet. Save one before the show begins."}</p>
        <div class="backup-actions">
          <button class="big-btn soft" type="button" data-action="save-start">Save this as the start point</button>
          <button class="big-btn soft" type="button" data-action="restore-start" ${hasStart ? "" : "disabled"}>Restore the start point</button>
        </div>
        <div class="backup-actions">
          <button class="big-btn danger" type="button" data-action="reset-all">Reset everything to the starting demo</button>
        </div>
      </div>
    </section>`;
  }

  function renderAll(state, hasStart) {
    return [
      renderNowSection(state),
      renderEventSection(state),
      renderRulesSection(state),
      renderResourcesSection(state),
      renderTeamsSection(state),
      renderRoundsSection(state),
      renderBoxesSection(state),
      renderScoringSection(state),
      renderBackupSection(state, hasStart)
    ].join("");
  }

  return {
    renderAll,
    teamTotalHtml,
    resourceStatus,
    sitTagText,
    roundMetaText,
    boxEffectKey,
    boxEffectOptions,
    boxBadgeText
  };
})();
