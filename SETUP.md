# NanniEuchre — Setup Instructions

How to get the euchre tournament app running on a **new Windows PC** (e.g. the PC at the venue).
The PC acts as the "main stage" (plug it into a TV or projector); players join from their phones over the venue Wi-Fi.
No internet domain or account is needed. Internet is only needed the **first time** (to download Node.js and the app's packages).

> Keep this document up to date whenever setup steps change.

---

## Quick start (TL;DR)

1. Install **Node.js LTS** (one time): open PowerShell and run `winget install OpenJS.NodeJS.LTS`
   (or download it from <https://nodejs.org>). The launcher can also do this for you.
2. Copy this project folder onto the PC (see [Getting the code](#1-getting-the-code-onto-the-pc)).
3. Connect the PC to the **same Wi-Fi** the players will use.
4. Double-click **`Start NanniEuchre.bat`**. Answer **Y** to the prompts and click **Yes** on the admin popup.
5. The app opens in the browser. Players scan the QR code on the setup screen (or type the address shown).

Keep the black launcher window open during the tournament. Closing it stops the app, but progress is saved automatically.

---

## Requirements

| What | Details |
| --- | --- |
| OS | Windows 10 or 11 |
| Node.js | **22.18 or newer** (LTS recommended). Check with `node -v` |
| Browser | Edge or Chrome on the main-stage PC. Phones: any modern browser |
| Network | The PC and phones on the same Wi-Fi/router. The network must allow devices to talk to each other (see [Troubleshooting](#troubleshooting)) |
| Optional | Webcam on the PC for player photos. A TV/projector and speakers for the full effect |

---

## 1. Getting the code onto the PC

Pick one:

- **Git:** `git clone <repo-url>` and then `cd` into the folder.
- **Zip/USB:** copy the project folder. You can skip the `node_modules`, `dist` and `data` folders; they are rebuilt automatically.
  If you want to carry over an in-progress or past tournament, copy the `data` folder too.

Put it somewhere simple, for example `C:\NanniEuchre`. Avoid OneDrive-synced folders because syncing can lock files mid-save.

## 2. First run

Double-click **`Start NanniEuchre.bat`**. The launcher (`scripts\start.ps1`) will:

1. **Check Node.js.** If it is missing or too old, it offers to install it with `winget`.
2. **Install packages** (`npm ci`). This takes about a minute the first time and only re-runs when `package-lock.json` changes.
3. **Build the app** into `dist\`. This only re-runs when the source changes.
4. **Check the network:**
   - If the Wi-Fi is marked **Public**, it offers to switch it to **Private**. Windows blocks incoming connections on Public networks.
   - It offers to add a Windows Firewall rule named **"NanniEuchre"** allowing TCP port 8080 on Private and Domain networks.
   - Both changes need one admin approval (a UAC popup).
5. **Start the server** and open `http://localhost:8080` in the default browser.

If Windows shows its own "Allow Node.js to communicate on networks" popup, tick **Private networks** and click **Allow**.

**Tip:** to make a desktop shortcut, right-click `Start NanniEuchre.bat`, choose **Send to → Desktop (create shortcut)**.

## Spectator displays (secondary PCs and TVs)

- Connect a second laptop/PC/TV browser to the **same network** as the host computer.
- Open the same address and port printed by the host server, such as `http://192.168.1.105:8080`. On screens 800px wide and larger this automatically opens the read-only spectator view.
- For a direct link that works on **any** screen (including tablets and phones), append **`/viewer`**, e.g. `http://192.168.1.105:8080/viewer`. The host top bar also includes a **Viewer link** shortcut.
- Viewer screens show the tournament's player list while waiting, then live tables, scores, standings, table reveals, and the finale. They have **no score-entry or host administration controls**. The host remains in charge of all round and ceremony transitions.
- Players continue to use the usual QR code on their phones. If a PC is being used by a player rather than a spectator, append `?phone=1` to open the player signup and score entry interface.
- Press the fullscreen button on the spectator display for a TV-friendly view.

**Security note:** Viewer mode is read-only in the interface, not a separate account-based permission system. Host controls are still protected by the server's local-computer check; public player registration and score submission remain available on the LAN. Keep the tournament Wi-Fi trusted.

## 3. Running a tournament

- **Main stage (the PC):** has full control. Add players (webcam photo or preset avatar), set the rounds, deal, reveal tables, enter scores, and declare victory.
  Press **F11** or use the fullscreen button for the big screen.
  Host controls only work on the PC itself (requests from `localhost` or the PC's own IP), so phones can't hijack the show.
- **Phones:** scan the QR code on the setup screen, or type the `http://<pc-ip>:8080` address printed in the launcher window. Phones can:
  - join with their name and a selfie (before the tournament starts)
  - see their table
  - enter their own table's score
  - watch the live scoreboard and the reveal/finale animations
- **Sound:** sound effects are on by default on the PC and on phones. Phones play sound after the first tap on the page (a browser rule). Anyone can tap the speaker icon to mute their own device.

The PC's IP address comes from the router, so it can change between events. The QR code always shows the current address.

## 4. Saving, resuming, and backups

- Everything autosaves after every action to **`data\tournament.json`**. Photos are saved in **`data\photos\`**.
  The previous save is kept as `tournament.json.previous`.
- **If the app or PC closes mid-tournament:** double-click the launcher again. It picks up exactly where you left off, with photos, scores, and round included.
  Phones reconnect automatically.
- **Backup file:** use the download button in the top bar, or **Save results** on the final screen. This creates a single `.json` file with the photos inside.
  Use the upload button in the top bar to restore it, even on a different PC.
- **Start over:** use **New tournament** in the top bar. You can keep the players or clear everything.
  To wipe everything by hand, stop the app and delete the `data` folder.

## 5. Options

Run these from a PowerShell window in the project folder:

| Task | Command |
| --- | --- |
| Use a different port (e.g. 8090) | `& '.\Start NanniEuchre.bat' -Port 8090` |
| Skip the firewall/network checks | `& '.\Start NanniEuchre.bat' -SkipFirewall` |
| Store data somewhere else | `$env:SHUFFLE_DATA_DIR = 'D:\ShuffleData'; & '.\Start NanniEuchre.bat'` |
| Start manually without the launcher | `npm ci`, then `npm run build`, then `npm start` |

If you change the port, accept the launcher's offer to update the firewall rule.

## 6. Updating the app

- **Git:** `git pull`, then double-click the launcher. It reinstalls and rebuilds only if needed.
- **Zip:** replace everything **except** the `data` folder, then run the launcher.

---

## Troubleshooting

**Phones can't open the page**

1. Make sure the phone is on the **same Wi-Fi** as the PC, not on mobile data and not on a different "guest" network.
2. Check that the network is **Private**: Settings → Network & internet → Wi-Fi → (your network) → Network profile type → **Private**.
3. Firewall: re-run the launcher and accept the firewall prompt.
   - Or add the rule by hand in an **admin** PowerShell:
     `New-NetFirewallRule -DisplayName 'NanniEuchre' -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow -Profile Private,Domain`
   - If you ever clicked **Cancel/Block** on the Node.js popup, Windows created *block* rules that override allow rules.
     Open "Windows Defender Firewall with Advanced Security" → Inbound Rules, find **Node.js JavaScript Runtime** entries with a red block icon, and delete or allow them.
4. **Guest Wi-Fi or "client isolation":** many venue and guest networks stop devices from seeing each other, so it can't work there no matter what.
   - Try the main (non-guest) network.
   - Or turn on **Mobile hotspot** on the PC (Settings → Network & internet → Mobile hotspot) and have phones join that.
   - Or bring a cheap travel router.
5. **VPN on the PC:** VPN apps such as **Cloudflare WARP** (1.1.1.1), corporate VPNs, or Tailscale can block phones from connecting even when everything else is set up correctly; phones just spin and time out. Pause or disconnect the VPN while hosting.
6. **Test from the PC itself:** if `http://<pc-ip>:8080` opens on the PC but not on phones, it is a firewall or network issue, not the app.

**The QR code or address shows the wrong IP**
The launcher window lists every address the PC has; the best guess is listed first.
VPNs (e.g. Tailscale, corporate VPN), Hyper-V and WSL adapters can add extra addresses. Try the one that matches your Wi-Fi (usually `192.168.x.x` or `10.x.x.x`), or disconnect the VPN.

**"Port 8080 is busy"**
Either NanniEuchre is already running (the launcher detects this and just opens the browser), or another program uses the port. Start on another port: `& '.\Start NanniEuchre.bat' -Port 8090`.

**"Node.js is not installed" right after installing it**
Close the window and run the launcher again so it sees the updated PATH.

**`npm ci` fails**
You need internet for the first install. On restricted or corporate networks, try another connection.
Warnings such as `npm warn install-scripts ... esbuild` are harmless.

**No webcam on the PC / camera blocked**
Allow camera access when the browser asks, or pick a preset avatar. Phones use the phone's own camera through the photo picker.

**PowerShell says scripts are disabled**
Always start through `Start NanniEuchre.bat`; it bypasses the execution policy for this script only.

---

## For developers

| Command | What it does |
| --- | --- |
| `npm run dev` | Server with live-reloading UI on <http://localhost:8080> (phones can connect too) |
| `npm test` | Run the unit tests (pairing engine, scoring, permissions) |
| `npm run build` | Type-check and build to `dist\` |
| `npm start` | Serve the built app |

Project layout:

- `server/server.ts`: the LAN server. Handles saving, live updates (SSE), photos, and host detection.
- `src/engine.ts`: table assignment, scoring rules, standings, and awards.
- `src/actions.ts`: every allowed change to the tournament, and who may make it.
- `src/*.tsx`: screens (Setup, Reveal, Play, Finale, Scoreboard).
- `src/sound.ts`: synthesized sound effects.
- `scripts/start.ps1`: the launcher used by `Start NanniEuchre.bat`.
