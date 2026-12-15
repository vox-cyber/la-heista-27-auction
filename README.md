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
