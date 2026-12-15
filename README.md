# La Heista '27 — Asset Auction

16 December 2026 · Thrissur, Kerala

Four-page static live show app:

- `index.html` — projector stage (title with start button, rules, rounds, situations, mystery boxes and final standings)
- `scoreboard.html` — vertical live scoreboard for a second screen
- `admin.html` — simple auto-saving controller for the operator's phone or laptop
- `money.html` — team money dashboard: enter only each team's cash / credits; saves by itself and updates the projector, scoreboard and Show Admin live

## Run locally

```powershell
python -m http.server 8080 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8080/index.html`, `/scoreboard.html`, `/admin.html` and `/money.html`.

## Live sync (phone admin → laptop projector)

All four pages keep working through browser `localStorage` for tabs on the same
device, and also sync across devices through two free public relays, both used
at the same time (either one working is enough):

- HiveMQ public MQTT broker over secure WebSocket (`wss://broker.hivemq.com:8884/mqtt`) with a retained state message
- ntfy.sh topic (`laheista27-auction-v3-k7q2m9x4`) with gzip-compressed state

Open `admin.html` on the phone and `index.html` / `scoreboard.html` on the
laptop connected to the projector. The Admin header shows **Live on projector**
when connected. Every edit bumps a revision and publishes the whole state; the
stage and scoreboard adopt any newer revision and ignore echoes. The latest
state is retained, so a freshly opened stage/scoreboard catches up on load.
The title screen's **Enter the auction** and the rules screen's **Start Round 01**
buttons update the same shared state, so the phone follows them too.

This uses public relays (no sign-up), so treat the link as private to the event
and keep the backup file nearby. If the internet drops, Admin keeps saving on
the device and re-sends when it reconnects.

## Running the show from Admin

Open `admin.html` (phone or laptop). The **Show now** card (section 1) holds every
control:

- **Projector is showing** — the big button always tells you the next step
  (`Show the rules` → `Start Round 01 · Buy Round` → `Start the timer` →
  `Show the situations` → `Show the round summary` → next round / final standings).
  On the projector's title screen the **Enter the auction →** button does the
  same as "Show the rules", and **Start Round 01 →** on the rules screen starts
  the first round.
- **Round timer** — `Start timer` / `Stop timer`, `Continue timer`, `Skip time`
  (ends the countdown at once and shows the live board at 00:00, ready for
  `Show the situations`), and `Reset timer`. These four work while a round is in
  its introduction or live phase.
- **Round** and **Screen on the projector** pickers jump straight to any round or screen.
- **Back to title screen** — whenever the show is past the title, a second button
  appears next to the big next-step button and returns the projector to the
  opening title screen. The projector itself also has a small **Back to title**
  button in the top-right corner on round, mystery and final screens (the rules
  screen has its own **Back to title** button). Going back to the title keeps all
  team scores, resources and cash; it only changes the screen and pauses the timer.
  To wipe the demo data and start completely fresh, use **Reset everything to the
  starting demo** in Backup.

### Round 6 — Mystery Vault stage

The projector's Round 6 screen (`assets/mystery.js` + `assets/mystery.css`) is a
host-driven vault of six sealed 3D boxes (`BOX A`–`BOX F`):

- **Deal** — the six official outcomes are shuffled across A–F with Fisher-Yates
  the first time the stage opens (and on every Shuffle & Reset). The mapping is
  saved in the shared state (`mysteryVault.dealId`), so reloads and other devices
  keep the same boxes. The back faces never contain an outcome before a box locks.
- **Host bar** — each box has a team selector (`Unassigned` or any team without an
  open box) so the operator can arrange boxes from the stage. Taking a team or box
  releases the previous holder. An unassigned box cannot be opened.
- **Opening a box** — magnetic tilt and spotlight follow the cursor or finger; a
  click plays a 120ms press beat, then a 550ms 3D flip. The outcome locks halfway
  through (about 395ms after the click): the face fills with the exact title,
  description and effect, the asset value updates, the opened box takes the
  spotlight while the other unflipped boxes dim, and the selector locks open.
  Positive results pulse a golden/emerald aura (`DOUBLE ASSET VALUE` adds a
  particle burst); negative results flash crimson and recoil (`ASSET VALUE CUT`
  adds the strongest recoil and a screen flash). A flipped box stays locked open.
- **Shuffle & Reset** — press once to arm (label becomes **Confirm shuffle & reset**;
  press `Esc` or wait about 4 seconds to cancel) and press again to deal a fresh
  permutation. Every team is unassigned, all six boxes turn face-down, each open
  box's asset effect and note are reverted to their pre-box values, `revealed` is
  cleared, box ledger rows are removed, and the vault gets a new `dealId`. The
  button is disabled while a flip is in progress.
- **Fullscreen** — the host bar's fullscreen button (or the `F` key) toggles the
  browser fullscreen mode.
- **Reduced motion** — when the device prefers reduced motion, a click locks and
  opens immediately without tilt, anticipation, particles or recoil.
- **Admin** — Round 6 in Show Admin shows the same boxes with an `Unassigned`
  option per team, disables **Open box** for unassigned teams, and follows stage
  reveals and resets live.

For entering only team money, open `money.html` (also linked as **Team money only**
at the top of Show Admin). It shows one large box per team with the team's **Money
left (credits)** — the same value as **Cash left** in Show Admin → Teams. Type a
new number and it auto-saves and syncs live; the team's score and projector
standings update automatically.

## Scoring

Every team starts with a score of **1,000**:

- 1,000 cash and one establishment worth 1,000 (the baseline).
- Score = cash left + resource values + asset change (current asset value − 1,000).
- Paying the listed price for a resource moves value from cash into resources, so the total stays 1,000.

## Deploy

Deploy the contents of this folder as the site root on GitHub Pages (branch `main`, folder `/ (root)`).
