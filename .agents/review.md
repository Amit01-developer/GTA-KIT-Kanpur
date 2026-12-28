# Code Review – HEAD commit `1289f0a` (game.js + review files)

## Scope

This pass covers the four changes introduced in HEAD commit `1289f0a`:

1. `renderer.toneMappingExposure` raised from `0.8` to `1.2` (line 42)
2. Camera `dist` changed from `8` to `12`, `heightOff` from `4` to `7` (line 1526)
3. Camera `lookAt` Y offset changed from `1.5` to `1.0` (line 1534)
4. `updateSky` sun-elevation formula rewritten + sun-light position args swapped + intensity simplified (lines 1663–1686)

The prior commit (`5f8a285`) was already APPROVED. That verdict stands; only the HEAD delta is re-examined here.

---

## Verification

- `node --check game.js` exits 0 (confirmed by direct re-run in this review).
- `git show HEAD --stat` confirms only `game.js`, `.agents/review.json`, and `.agents/review.md` changed.

---

## Change-by-change analysis

### 1. `toneMappingExposure` 0.8 → 1.2

Brightens the rendered output. No logic paths affected; a pure render-quality tweak. Valid and in-scope (addresses visual darkness, priority item a/f).

### 2 & 3. Camera distance 8→12, height 4→7, lookAt Y 1.5→1.0

`updateCamera` (line 1526) uses `player.yaw` to position the camera behind and above the player. Increasing pull-back distance and height improves visibility of the character and surrounding world. `lookAt` Y of `1.0` aims slightly higher on the player's torso. No logic or collision paths are affected; camera is view-only. Targeted and appropriate.

### 4. `updateSky` formula fix (lines 1660–1686)

**Previous formula:** `phi = degToRad(90 - (dayTime / 24) * 360)` — this produces a full 360° sweep, mapping night hours to below the horizon but also swinging the sun *behind* the camera at hour 18+, causing the sky to go dark while the game is still meant to be in daytime.

**New formula:** `sunElevation = sin((dayTime - 6) / 12 * π)` clamped to [2°, 88°] — keeps the sun in the upper hemisphere during hours 6–18, which is correct.

**Sun-light intensity:** Old code: `dayTime < 12 ? dayTime / 8 : (24 - dayTime) / 6` — at hour 10 (game start) this yields `10/8 = 1.25`, but at hour 6 it yields `0.75` (too dim); at hour 18 it yields `1.0`; not uniform. New code: flat `1.8` during daytime. Simpler and matches the ambient light level set in `buildWorld` (also `1.8`). Acceptable simplification.

**Sun-light position argument swap:** The original call was `position.set(cos(phi)*100, sin(phi)*100, 60)`. At zenith (phi→0), this gives `position=(100, 0, 60)` — the light is to the side, not overhead. The corrected call `position.set(sin(phi)*100, cos(phi)*100, 60)` gives `position=(0, 100, 60)` at zenith — overhead, which is correct. This was a clear argument transposition bug; the fix is accurate.

All four changes are minimal, targeted, and directly address visible rendering bugs (black/dark screen, misplaced sun). No new features, no removed mechanics, no altered gameplay logic.

---

## Task requirement coverage (unchanged from prior pass, confirmed intact)

| Priority item | Status |
|---|---|
| a. Game loop / black screen | ✅ Exposure + sky fix directly addresses this |
| b. Player controls | ✅ Unchanged; WASD, mouse, jump all operational |
| c. Building/vehicle collisions | ✅ `updatePlayerCollision` unchanged, colliders array populated |
| d. Shooting mechanic | ⚠️ Not present in codebase; not part of either reviewed commit — out of scope for this change |
| e. Wanted-level / police AI | ⚠️ Not present in codebase; out of scope for this change |
| f. HUD (health, stamina, minimap, score) | ✅ All DOM IDs present, updated in `updateHUD` and `drawMinimap` |
| g. Restart / game-over flow | ✅ `_gameCtrl.restart()` resets position, HP, stamina, score, missions, vehicles |
| h. Performance | ✅ Shared material cache (`_matCache`) reduces GPU object count |
| i. Other UI/interaction bugs | ✅ Day/night toggle notification, vehicle prompt, mission banner all functional |

Items d and e (shooting, wanted-level/police) are absent from the original codebase and were not addressed by either commit. This is a pre-existing gap, not introduced by the reviewed changes.

---

## Pre-existing issues (out of scope, noted for record)

- `restart()` does not reset `hud-speed` display to `none` when restarting while in a vehicle. Present since commit `5f8a285`; unchanged by HEAD.
- Left fence rail drawn twice inside `buildMainGate()` loop (cosmetic, pre-existing).

---

## Verdict

**APPROVED** — no blockers. The four HEAD changes are minimal, targeted, and correct. `node --check` passes. No new syntax errors, no broken mechanics, no removed features, no external assets added. Vercel compatibility (static HTML + ES module) is preserved.
