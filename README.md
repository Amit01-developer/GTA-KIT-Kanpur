# KIT GTA – Life at KIT Kanpur

An open-world GTA-style 3D campus game set at **Kanpur Institute of Technology (KIT), Kanpur** (26.3700°N, 80.4242°E).

---

## How to Run

### Option 1 – Double-click (Windows)
Double-click **`START_GAME.bat`** — it starts a local server and opens the game in your browser.

### Option 2 – Node.js (any platform)
```bash
cd "GTA KIT Kanpur"
node serve.mjs
```
Then open http://localhost:8080 in your browser.

### Option 3 – Python
```bash
cd "GTA KIT Kanpur"
python -m http.server 8080
```
Then open http://localhost:8080.

> **Important:** The game uses ES modules (import maps), so it **must** be served over HTTP, not opened as a file:// URL.

---

## Controls

| Key | Action |
|-----|--------|
| W / A / S / D | Move player / steer vehicle |
| Mouse | Look around |
| Shift | Sprint |
| Space | Jump (on foot) / Handbrake (in vehicle) |
| E | Enter / Exit vehicle |
| T | Toggle day / night |
| M | Toggle minimap |
| Esc | Pause menu |
| Arrow keys | Alternative vehicle controls |

**Click the game window** to enable mouse look (pointer lock).

---

## Missions

| # | Mission | Objective |
|---|---------|-----------|
| 1 | Campus Entry | Reach the main gate |
| 2 | Main Building | Find and reach the main academic block |
| 3 | Drive to Hostel | Get in a vehicle and drive to the Boys Hostel |
| 4 | Collect Checkpoints | Collect 4 checkpoints around campus |
| 5 | Campus Explorer | Visit 5 key campus locations |

---

## Campus Locations

- Main Gate with security post
- Admin Block / Director's Office
- Main Academic Building (Block A)
- Block B and Block C
- Library with dome
- Laboratory and Workshop blocks
- Canteen
- Boys' Hostel (×2 blocks)
- Girls' Hostel
- Sports ground with football field
- Parking lot
- Campus boundary wall
- Street lamps, trees, benches throughout

---

## File Structure

```
GTA KIT Kanpur/
├── index.html      – Main menu, loading screen, HUD, pause overlay
├── game.js         – Three.js game engine (player, vehicles, NPCs, missions, audio)
├── serve.mjs       – Minimal Node.js HTTP server
├── START_GAME.bat  – One-click launcher (Windows)
└── README.md       – This file
```

---

## Technology

- **Three.js r160** (via CDN, no install needed)
- **Sky** add-on from Three.js examples
- Pure HTML / CSS / JavaScript — no build step, no npm, no paid APIs
- Web Audio API for synthesized music and SFX
- ES module import map

---

## Notes

- Campus layout is a close approximation of the real KIT campus based on the Google Maps reference.
- All 3D models are procedurally generated primitives; no external assets required.
- The game is optimised for mid-range hardware. Lower the **Draw Distance** slider in Settings if performance is poor.
- This is an unofficial fan-made game, not affiliated with KIT Kanpur.
