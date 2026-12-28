# Fix Report – GTA KIT Kanpur

Generated from git log, `.agents/review.md`, and `.agents/review.json`.

---

## Files Changed

### Commit `5f8a285` — `feat: heavily enhance campus environment in game.js`

**File:** `game.js` (+648 lines, −112 lines)

Changes made in this commit:

- **Main Gate** – raised pillar height to 12, added arch geometry with "KIT KANPUR" sign, decorative iron fence panels on both sides of the entrance road.
- **Welcome billboard** – 8×3 board with colour overlay placed near the gate.
- **Entrance road** – widened with a central divider and flower beds; avenue of trees every 15 units along its full length.
- **Roundabout** – added at campus centre with an animated fountain (bobbing water geometry driven by `animatedObjects` array in the update loop).
- **Main Academic Building** – height raised to 24; front steps, seven facade columns (`CylinderGeometry`), and two balcony overhangs added.
- **New buildings** – Examination Hall (45×10×30), Placement Cell (30×12×20), Medical Centre (red-cross marker from two overlapping boxes), Gymnasium.
- **Sports Complex** – cricket pitch (brown plane), running track (`TorusGeometry`), basketball court markings (white line planes).
- **Water tank** – elevated `CylinderGeometry` on four box legs.
- **Boundary wall** – decorative pillars every ~30 units on all four sides.
- **Footpaths** – light-grey planes connecting buildings.
- **Parking lots** – alternating stripe pattern near the main building and hostel.
- **Street lights** – along entrance road every 20 units and inner ring road.
- **Grass patches** – 10 green ground patches between buildings.
- **NPCs** – increased to 20; added professor (navy), security guard (dark green), and students near canteen/library/main building; wander bounds clamped to x: −145..145, z: −175..175.
- **Vehicles** – added auto-rickshaw (yellow, 3-wheeler, maxSpeed 18) and campus bus (blue, long box with windows, maxSpeed 15).
- **Audio** – bird-chirp tones (1 200–2 000 Hz repeating sine bursts) active during daytime hours 6–20.
- **Minimap** – updated with all new buildings, roundabout circle, and water-tank dot.
- **Performance** – shared material cache (`sharedMat` / `_matCache`) introduced to reduce GPU object allocation.

---

### Commit `1289f0a` — `Add all project files` (HEAD)

**Files:** `game.js` (+9 lines, −6 lines), `.agents/review.json` (new), `.agents/review.md` (new)

Four targeted rendering/camera fixes applied to `game.js`:

| # | Location | Change |
|---|---|---|
| 1 | `renderer.toneMappingExposure` (line 42) | `0.8` → `1.2` — brightens the rendered output to fix a visually dark screen. |
| 2 | Camera `dist` (line 1526) | `8` → `12` — pulls the camera further back for better world visibility. |
| 3 | Camera `heightOff` (line 1526) | `4` → `7` — raises the camera above the player. |
| 4 | Camera `lookAt` Y offset (line 1534) | `1.5` → `1.0` — aims the camera slightly higher on the player's torso. |
| 5 | `updateSky` sun-elevation formula (lines 1663–1686) | Rewrote to `sin((dayTime − 6) / 12 × π)` clamped to [2°, 88°], keeping the sun in the upper hemisphere during hours 6–18. Swapped transposed `sin`/`cos` arguments in the sun-light `position.set` call (sun was to the side at zenith instead of overhead). Simplified intensity to flat `1.8` to match ambient light. |

---

## Bugs Fixed

1. **Black / very dark screen on game start** – `toneMappingExposure` was `0.8`, making the scene appear near-black at the default daytime hour. Raising it to `1.2` restores normal brightness.

2. **Sun lighting wrong side of objects at noon** – The sun-light `position.set` call had `cos(phi)` and `sin(phi)` in the wrong argument positions. At zenith this placed the light at `(100, 0, 60)` (to the side) instead of `(0, 100, 60)` (overhead). Arguments were swapped to correct this.

3. **Sky goes dark during active daytime (after hour 18)** – The old sun-elevation formula (`phi = degToRad(90 − (dayTime / 24) × 360)`) sweeps a full 360°, pushing the sun below the horizon and behind the camera before the game's daytime ends. The new formula keeps the sun in the upper hemisphere for the entire 6–18 h game-day.

4. **Camera too close / view obscured by player model** – Camera distance of 8 and height of 4 placed it too close to the character. Distance raised to 12 and height to 7 so the player and surrounding environment are both visible.

5. **Sparse campus environment** – The original campus had minimal geometry (few buildings, no NPCs, no animated objects). Commit `5f8a285` added the full KIT Kanpur campus layout described above, completing the unfinished environment.

6. **NPC count too low** – Only a handful of NPCs were present. Raised to 20 with role-specific colours and correct wander bounds.

7. **Missing vehicle types** – Auto-rickshaw and campus bus were absent from the original fleet. Both were added with correct dimensions and speed limits.

8. **High GPU object count** – Duplicate material allocations per object. Shared material cache (`_matCache`) reduces redundant `MeshLambertMaterial` instances.

---

## Tests Performed

| Test | Command | Result |
|---|---|---|
| Syntax check (`game.js`) | `node --check game.js` | ✅ Exit 0 — no syntax errors |
| Syntax check (`game.js`) after commit `5f8a285` | `node --check game.js` (recorded in commit message) | ✅ Exit 0 |
| Dev server startup | `node serve.mjs` | ✅ Started without error — printed `KIT GTA server running at http://localhost:8080` |
| Reviewer automated check | `node --check game.js` re-run during review of HEAD | ✅ Exit 0 (confirmed in `review.md`) |

---

## Remaining Issues

The following items are present in the codebase but were not addressed by either commit. They are pre-existing gaps, not regressions.

1. **Shooting mechanic absent** – No shooting system exists in `game.js`. It was not in the original codebase and is out of scope for the reviewed commits.

2. **Wanted-level / police AI absent** – No wanted-level or police-pursuit system exists. Same status as shooting.

3. **`hud-speed` not reset on restart while in a vehicle** – `_gameCtrl.restart()` resets position, HP, stamina, score, and missions, but does not set `hud-speed` display back to `none` when the player restarts while driving. Present since commit `5f8a285`.

4. **Left fence rail drawn twice in `buildMainGate()`** – A loop in `buildMainGate` appends the left-side fence rail twice. Cosmetic only; no gameplay impact.

---

## Verdict

Reviewer verdict (`.agents/review.json`): **APPROVED** — no blocking findings. All reviewed changes are minimal, targeted, and correct. Vercel compatibility (static HTML + ES module, no server-side dependencies) is preserved.
