# ♠ Shuffle Club ♥

A flashy, LAN-hosted euchre tournament app. It covers:

- player photos and avatars
- smart table assignment that keeps mixing up who plays with whom
- VS-style table reveals
- live scoreboards on every phone
- an award-show finale

**To set it up on a PC, see [SETUP.md](SETUP.md).** Short version: install Node.js LTS, then double-click `Start Shuffle Club.bat`.

---

## How table and player assignment works each round

Every round is built by `startRound` in `src/engine.ts` in two steps: pick who sits out, then seat everyone else.

### Step 1 — Choosing who sits out (`chooseSittingOut`)

A table needs exactly 4 players, up to 6 tables (24 seated). Any leftover players sit out that round. Who sits out is picked fairly:

1. Count each player's lifetime sit-outs so far.
2. Sort players by fewest sit-outs first (players who sat last round are deprioritized further, so nobody sits twice in a row while others still haven't).
3. Ties are broken randomly so the order is unpredictable.
4. Take the first N players as the sitters.

If the player count fills tables exactly (4, 8, 12, 16, 20, 24), nobody sits out.

### Step 2 — Assigning tables (`assignTables`)

The goal is **maximum social mixing**: nobody should be at the same table — and especially not on the same team — as someone they've already played with, if it can be avoided.

1. **Build a familiarity matrix** (`relationships`): for every pair of players, count how much they've interacted across all past rounds. Playing at the same table adds 1; being partners adds 2 (partners interact far more).
2. **Score candidate arrangements**: for each possible grouping of players into tables, compute the resulting familiarity. The quality metric is:
   - first, the **maximum familiarity** of any pair (we want the worst-experienced pair to suffer as little as possible),
   - then, the **sum of squared familiarities** (spreads repeat contact evenly instead of piling it on one unlucky pair).
3. **Search**: the code does 37 random restarts. Each restart shuffles players, then runs a hill-climbing loop (up to 180 steps) that swaps two random players and keeps the swap if it improves (or ties) the score. The best arrangement across all restarts wins.
4. **Partner split**: within each group of 4, positions [0,1] are team one and [2,3] are team two — so same-table pairs gain only +1 familiarity, while partners gain +2.

This is a heuristic, not a proof of optimality — the search space for even 12 players is enormous — but in practice it converges on near-perfect mixing: with 8 players, round 2 reaches the theoretical minimum familiarity.

The "Reshuffle" button on the reveal screen discards the just-dealt round and re-runs this whole process with a fresh random seed.

---

## What could be done to update or improve it

### Assignment algorithm upgrades

- **Backtracking / exact solver for small groups**: for ≤ 12 players, a full backtracking search could guarantee the mathematically optimal (minimum-maximum-familiarity) assignment instead of a heuristic guess.
- **Swiss-system pairing**: replace familiarity-minimization with a Swiss tournament model — rank players by current standings and pair winners against winners. This makes later rounds more competitive, at the cost of some social mixing.
- **Familiarity "decay"**: weight recent rounds more heavily than early ones (e.g. multiply familiarity by 0.9 per round), so a pairing from round 1 is less of a deterrent by round 6.
- **Fixed partner mode**: some tournaments play fixed partners all night. Add a "keep teams together" toggle so `assignTables` shuffles tables but not partners.
- **Constraint input**: let the host flag pairs who must (couples, kids) or must-not (siblings, rivals) share a table, and enforce those as hard constraints in the search.

### Sit-out policy upgrades

- **Fair byes over the whole event**: instead of greedily picking fewest-byes each round, plan sit-outs for all rounds up front so every player sits the same number of times, including across partial-round counts where a perfectly even split isn't possible.
- **Player-set fairness**: currently only counts *how many* times someone sits. It could also guarantee the specific *groups* of sitters rotate, so the same trio isn't benched together twice.

### Seated-players-per-round variability

- **Late joins / leaves mid-tournament**: currently the number of tables is fixed by the starting player count. Supporting players joining or dropping after round 1 would need the table count to be recomputed each round (it already is, since `tableCount` is called fresh in `startRound`) plus a way to add/remove players mid-tournament — currently blocked by the `removePlayer` phase check.
- **Odd-player recovery**: with 13 or 17 players, someone must sit or a table runs a 3-handed game. Adding a 3-player euchre variant would reduce forced sit-outs.

### Quality-of-life

- **Familiarity heatmap on the host screen**: visualize the familiarity matrix so the host can see how well-mixed the event has been.
- **Export round assignments**: a printable per-round sheet (who's at which table) for people without a phone.
- **Manual override**: let the host swap two players between tables after the deal, for when someone can't reach the table they were assigned.
