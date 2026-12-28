/**
 * KIT GTA – Life at KIT Kanpur
 * Main game module – Three.js r160
 */
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

// ─── GLOBALS ─────────────────────────────────────────────────────────────────
const canvas = document.getElementById('game-canvas');
const loadBar = document.getElementById('load-bar');
const loadText = document.getElementById('load-text');

let renderer, scene, camera, sky, sun;
let clock = new THREE.Clock();
let gameRunning = false;
let gamePaused = false;
let gameDestroyed = false;

// Settings (synced from UI sliders)
const settings = { musicVol: 0.5, mouseSens: 3, fogDist: 400 };

// ─── WAIT FOR START SIGNAL ───────────────────────────────────────────────────
function waitForStart() {
  if (window._startGame) {
    init();
  } else {
    setTimeout(waitForStart, 100);
  }
}
waitForStart();

// ─── INIT ─────────────────────────────────────────────────────────────────────
function init() {
  setLoad(5, 'Creating renderer…');

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  // Use window dimensions because the canvas parent (#screen-game) is still
  // display:none at this point, so canvas.clientWidth/Height would be 0.
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x87ceeb, 50, settings.fogDist);

  camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 1200);

  // Settings sliders
  document.getElementById('set-music').addEventListener('input', e => {
    settings.musicVol = e.target.value / 100;
    audioSetVol(settings.musicVol);
  });
  document.getElementById('set-mouse').addEventListener('input', e => {
    settings.mouseSens = +e.target.value;
  });
  document.getElementById('set-fog').addEventListener('input', e => {
    settings.fogDist = +e.target.value;
    if (scene.fog) scene.fog.far = +e.target.value;
  });

  window.addEventListener('resize', onResize);
  buildWorld();
}

function setLoad(pct, msg) {
  if (loadBar) loadBar.style.width = pct + '%';
  if (loadText) loadText.textContent = msg;
}

// ─── CAMPUS WORLD ────────────────────────────────────────────────────────────
let ground, buildings = [], roads = [], trees = [], npcs = [], vehicles = [];
let checkpoints = [];

// Collision boxes for buildings/walls
let colliders = [];

// Animated objects (fountain, etc.)
let animatedObjects = [];

function buildWorld() {
  setLoad(10, 'Building campus ground…');

  // ---- SKY ----
  sky = new Sky();
  sky.scale.setScalar(1000);
  scene.add(sky);
  sun = new THREE.Vector3();
  updateSky(10); // start at 10am

  // ---- AMBIENT + DIRECTIONAL LIGHT ----
  const ambient = new THREE.AmbientLight(0xfff4e0, 0.6);
  scene.add(ambient);
  const dirLight = new THREE.DirectionalLight(0xfff8e7, 1.8);
  dirLight.position.set(80, 120, 60);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  dirLight.shadow.camera.near = 1;
  dirLight.shadow.camera.far = 500;
  dirLight.shadow.camera.left = -200;
  dirLight.shadow.camera.right = 200;
  dirLight.shadow.camera.top = 200;
  dirLight.shadow.camera.bottom = -200;
  scene.add(dirLight);
  window._sunLight = dirLight;

  // ---- GROUND (campus + surroundings) ----
  const groundGeo = new THREE.PlaneGeometry(600, 600);
  const groundMat = new THREE.MeshLambertMaterial({ color: 0x4a7c3f });
  ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Paved inner courtyard
  addBox(0, 0.01, 0, 120, 0.02, 120, 0x8a8a7a, false); // main paved area

  // Grass patches between buildings
  buildGrassPatches();

  setLoad(20, 'Laying roads…');
  buildRoads();

  setLoad(35, 'Placing buildings…');
  buildBuildings();

  setLoad(55, 'Adding trees & props…');
  buildTrees();
  buildProps();
  buildWaterTank();
  buildRoundabout();

  setLoad(68, 'Spawning vehicles…');
  spawnVehicles();

  setLoad(75, 'Spawning NPCs…');
  spawnNPCs();

  setLoad(82, 'Setting up player…');
  setupPlayer();

  setLoad(90, 'Initialising missions…');
  setupMissions();

  setLoad(95, 'Starting audio…');
  audioInit();

  setLoad(100, 'Ready!');
  setTimeout(launchGame, 600);
}

// ─── HELPERS ─────────────────────────────────────────────────────────────────

// Shared materials cache for performance
const _matCache = {};
function sharedMat(color) {
  if (!_matCache[color]) _matCache[color] = new THREE.MeshLambertMaterial({ color });
  return _matCache[color];
}

function addBox(x, y, z, w, h, d, color, shadow = true, label = '') {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = sharedMat(color);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y + h / 2, z);
  if (shadow) { mesh.castShadow = true; mesh.receiveShadow = true; }
  mesh.userData.label = label;
  scene.add(mesh);
  if (h > 0.5) {
    const box = new THREE.Box3().setFromObject(mesh);
    colliders.push({ box, mesh });
  }
  return mesh;
}

function addRoof(x, y, z, w, h, d, color) {
  const geo = new THREE.BoxGeometry(w, 0.3, d);
  const mat = sharedMat(color);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y + h + 0.15, z);
  mesh.castShadow = true;
  scene.add(mesh);
  return mesh;
}

function makeWindow(parent, ox, oy, oz, wide, tall) {
  const geo = new THREE.PlaneGeometry(wide, tall);
  const mat = new THREE.MeshLambertMaterial({ color: 0x88ccff, transparent: true, opacity: 0.7, side: THREE.DoubleSide });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(ox, oy, oz);
  parent.add(m);
}

function addCylinder(x, y, z, rTop, rBot, h, color, shadow = true) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, 10);
  const mat = sharedMat(color);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y + h / 2, z);
  if (shadow) { mesh.castShadow = true; mesh.receiveShadow = true; }
  scene.add(mesh);
  return mesh;
}

// ─── GRASS PATCHES ───────────────────────────────────────────────────────────
function buildGrassPatches() {
  const gm = new THREE.MeshLambertMaterial({ color: 0x3a8c3a });
  const patches = [
    [30, -90, 20, 10], [-30, -90, 20, 10],
    [0, -40, 15, 12], [45, 10, 18, 12],
    [-45, 10, 18, 12], [20, 50, 15, 10],
    [-20, 50, 15, 10], [60, 55, 20, 14],
    [-60, 55, 20, 14], [0, 110, 30, 20],
  ];
  patches.forEach(([x, z, w, d]) => {
    const geo = new THREE.PlaneGeometry(w, d);
    const mesh = new THREE.Mesh(geo, gm);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.015, z);
    mesh.receiveShadow = true;
    scene.add(mesh);
  });
}

// ─── ROADS ───────────────────────────────────────────────────────────────────
function buildRoads() {
  const rm = sharedMat(0x3a3a3a);

  // Main entrance road (south – wider)
  addRoad(0, -155, 14, 220, rm);        // north-south main road (wide)
  addRoad(0, 0, 10, 120, rm);           // inner north road
  addRoad(-80, 20, 180, 10, rm);        // east-west road 1
  addRoad(0, 50, 10, 200, rm);          // inner road around buildings
  addRoad(60, -60, 180, 10, rm);        // internal east-west

  // Central divider with flower beds on entrance road
  buildEntranceDivider();

  // Footpaths – light grey connecting buildings
  buildFootpaths();

  // Kerb markings
  const pmAll = sharedMat(0xd4b800);
  [[0, -155, 14.5, 220], [0, 50, 10.5, 200]].forEach(([x, z, w, d]) =>
    addRoad(x, z, w, d, pmAll, 0.02));
}

function buildEntranceDivider() {
  // Central divider strip
  const divMat = sharedMat(0x2a5f2a);
  const divGeo = new THREE.PlaneGeometry(2, 180);
  const div = new THREE.Mesh(divGeo, divMat);
  div.rotation.x = -Math.PI / 2;
  div.position.set(0, 0.025, -65);
  div.receiveShadow = true;
  scene.add(div);

  // Flower bed boxes along divider (alternating pink/yellow)
  const flowerColors = [0xff6688, 0xffee44, 0xff8844, 0xee44aa];
  for (let i = 0; i < 8; i++) {
    const fz = -130 + i * 20;
    addBox(0, 0, fz, 2, 0.4, 3, flowerColors[i % flowerColors.length], false);
  }
}

function buildFootpaths() {
  const fpMat = new THREE.MeshLambertMaterial({ color: 0xc8c8b8 });
  const fpDefs = [
    // [x, z, w, d] – flat planes at y=0.02
    [-20, -95, 60, 4],   // in front of main building
    [0, -15, 4, 50],     // connecting main building to library
    [0, 15, 60, 4],      // library row
    [45, -35, 4, 60],    // east side
    [-45, -35, 4, 60],   // west side
    [65, 0, 4, 40],      // lab side
    [-68, 0, 4, 40],     // workshop side
    [30, 60, 30, 4],     // canteen front
    [80, 95, 4, 40],     // hostel path
    [-80, 95, 4, 40],    // girls hostel path
    [0, 140, 80, 4],     // sports complex front
  ];
  fpDefs.forEach(([x, z, w, d]) => {
    const geo = new THREE.PlaneGeometry(w, d);
    const mesh = new THREE.Mesh(geo, fpMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.02, z);
    mesh.receiveShadow = true;
    scene.add(mesh);
  });
}

function addRoad(x, z, width, depth, mat, yOff = 0.01) {
  const geo = new THREE.PlaneGeometry(width, depth);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, yOff, z);
  mesh.receiveShadow = true;
  scene.add(mesh);
  roads.push(mesh);
  return mesh;
}

// ─── BUILDINGS ───────────────────────────────────────────────────────────────
function buildBuildings() {
  // ── Main Gate / Entrance (enhanced) ──
  buildMainGate();

  // ── Academic Block A (Main Building) – detailed KIT replica ──
  buildMainBuilding();

  // ── Academic Block B – red-brick 3-story (like inner courtyard blocks) ──
  buildBrickBlock(55, 0, -50, 38, 18, 24, 'Block B');

  // ── Academic Block C ──
  buildBrickBlock(-58, 0, -50, 34, 18, 24, 'Block C');

  // ── Library ──
  buildBlock(0, 0, 30, 45, 12, 30, 0x8a9fb8, 0x2244aa, 'Library');
  // Dome on library
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(10, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0x1a3399 })
  );
  dome.position.set(0, 12, 30);
  dome.castShadow = true;
  scene.add(dome);

  // ── Laboratories ──
  buildBlock(60, 0, 20, 35, 14, 20, 0xa0b8a0, 0x206040, 'Lab Block');
  buildBlock(-65, 0, 20, 30, 12, 20, 0xa8b0a8, 0x204030, 'Workshop');

  // ── Canteen ──
  buildBlock(30, 0, 70, 30, 6, 20, 0xe8d8b0, 0xc84820, 'Canteen');
  addBox(30, 6, 60, 32, 0.4, 8, 0xc84820, false); // awning

  // ── Admin Block / Director's Office ──
  buildBlock(-30, 0, -100, 25, 18, 20, 0xd0c0a0, 0xb84000, 'Admin Block');

  // ── Boys' Hostel ──
  buildBlock(80, 0, 80, 40, 18, 25, 0xa0b8d8, 0x2255aa, 'Boys Hostel');
  buildBlock(80, 0, 115, 40, 18, 25, 0xa0b8d8, 0x2255aa, 'Boys Hostel 2');

  // ── Girls' Hostel ──
  buildBlock(-80, 0, 80, 35, 16, 22, 0xd8a0b8, 0xaa2255, 'Girls Hostel');

  // ── Examination Hall (new) ──
  buildBlock(50, 0, -100, 45, 10, 30, 0xd8c8a0, 0x906020, 'Exam Hall');
  // Prominent entrance steps for exam hall
  addBox(50, 0, -83, 20, 0.4, 2, 0xbcaa88, false);
  addBox(50, 0.4, -84, 18, 0.4, 2, 0xbcaa88, false);
  addBox(50, 0.8, -85, 16, 0.4, 2, 0xbcaa88, false);

  // ── Placement Cell / Training & Placement block (new) ──
  buildBlock(-55, 0, -100, 30, 12, 20, 0xc0d0c0, 0x205030, 'Placement Cell');

  // ── Medical Centre (new) – small with red cross ──
  buildMedicalCentre();

  // ── Gymnasium (new) ──
  buildBlock(100, 0, 20, 30, 10, 25, 0xb0c0d0, 0x304060, 'Gymnasium');

  // ── Sports Complex (enhanced) ──
  buildSportsComplex();

  // ── Parking lots ──
  buildParkingLot(-30, -130, 40, 25); // near main building
  buildParkingLot(80, 60, 25, 15);    // near hostel

  // ── Campus boundary wall (detailed) ──
  buildWall();

  // ── Street lamps ──
  buildStreetLamps();
}

function buildMainGate() {
  // Tall ornate pillars (height ~12)
  addBox(-10, 0, -155, 4, 12, 4, 0xd4c5a0, true, 'Gate Pillar L');
  addBox(10, 0, -155, 4, 12, 4, 0xd4c5a0, true, 'Gate Pillar R');

  // Pillar caps
  addBox(-10, 12, -155, 5, 1, 5, 0xe08000, false);
  addBox(10, 12, -155, 5, 1, 5, 0xe08000, false);

  // Arch over gate
  addBox(0, 12, -155, 24, 1.8, 3.5, 0xd4c5a0, false);
  // Arch curve (top of arch)
  addBox(0, 14, -155, 20, 1, 3, 0xd0c090, false);

  // 'KIT KANPUR' signage plane on arch
  const signGeo = new THREE.PlaneGeometry(10, 1.6);
  const signMat = new THREE.MeshLambertMaterial({ color: 0xe08000, side: THREE.DoubleSide });
  const sign = new THREE.Mesh(signGeo, signMat);
  sign.position.set(0, 13, -153.2);
  scene.add(sign);
  // Overlay text color band
  const textGeo = new THREE.PlaneGeometry(9.5, 1.0);
  const textMat = new THREE.MeshLambertMaterial({ color: 0xfff0c0, side: THREE.DoubleSide });
  const textPlane = new THREE.Mesh(textGeo, textMat);
  textPlane.position.set(0, 13, -153.1);
  scene.add(textPlane);

  // Decorative iron fence on both sides of entrance road
  for (let i = 0; i < 8; i++) {
    const fx = 12 + i * 4;
    addBox(-fx, 0, -155, 0.3, 3, 0.3, 0x333333, false);  // left side fence post
    addBox(fx, 0, -155, 0.3, 3, 0.3, 0x333333, false);   // right side fence post
    if (i < 7) {
      // Horizontal fence rail
      addBox(-(fx + 2), 0, -155, 3.5, 0.15, 0.15, 0x333333, false);
      addBox((fx + 2), 0, -155, 3.5, 0.15, 0.15, 0x333333, false);
      addBox(-(fx + 2), 0, -155, 3.5, 0.15, 0.15, 0x333333, false);
    }
  }

  // Billboard / Welcome banner near gate
  buildWelcomeBillboard();

  // Guard post
  addBox(-18, 0, -150, 5, 4, 5, 0xc8b89a, true, 'Security');
  addRoof(-18, 0, -150, 5.5, 4, 5.5, 0x8b6a3e);
}

function buildWelcomeBillboard() {
  // Large board (~8 wide x 3 tall) near gate
  // Post
  addBox(28, 0, -158, 0.4, 5, 0.4, 0x888888, false);
  addBox(-28, 0, -158, 0.4, 5, 0.4, 0x888888, false);
  // Board backing
  const boardGeo = new THREE.PlaneGeometry(8, 3);
  const boardMat = new THREE.MeshLambertMaterial({ color: 0x1a3a8a, side: THREE.DoubleSide });
  const board = new THREE.Mesh(boardGeo, boardMat);
  board.position.set(28, 5.5, -158);
  scene.add(board);
  // Color overlay simulating 'WELCOME TO KIT KANPUR'
  const overlayGeo = new THREE.PlaneGeometry(7.6, 2.6);
  const overlayMat = new THREE.MeshLambertMaterial({ color: 0xffd060, side: THREE.DoubleSide });
  const overlay = new THREE.Mesh(overlayGeo, overlayMat);
  overlay.position.set(28, 5.5, -157.9);
  scene.add(overlay);
}

function buildMainBuilding() {
  // ═══════════════════════════════════════════════════════════════
  //  KIT KANPUR – Main Administrative Building (SKIT)
  //  Reference: white structure, green accent panels, curved central
  //  portico with 6 columns, 2-story side wings, solar panels on roof,
  //  circular garden driveway in front, Indian flag on rooftop.
  //  Positioned at x=0, z=-75  (south end of campus, faces south)
  // ═══════════════════════════════════════════════════════════════

  const BX = 0, BZ = -75; // building centre

  // ── 1. LEFT WING (2-story, white) ──────────────────────────────
  addBox(BX - 32, 0, BZ, 20, 14, 22, 0xf0eeea, true, 'Main Building L');
  // Green accent vertical panels on left wing
  addBox(BX - 42, 0, BZ, 2, 14, 22, 0x2e7d32, false); // far-left green strip
  addBox(BX - 22, 0, BZ, 1.5, 14, 22, 0x2e7d32, false); // inner green strip
  // Left wing roof (flat parapet)
  addBox(BX - 32, 14, BZ, 22, 1, 23, 0xf0eeea, false);
  // Left wing windows (2 rows x 3 cols)
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const wx = BX - 39 + col * 6;
      const wy = 3.5 + row * 6;
      // Window frame (dark)
      addBox(wx, wy, BZ - 11.1, 3.5, 3, 0.2, 0x1a237e, false);
      // Glass (light blue)
      addBox(wx, wy, BZ - 11, 3, 2.5, 0.1, 0x4fc3f7, false);
    }
  }

  // ── 2. RIGHT WING (mirror of left) ─────────────────────────────
  addBox(BX + 32, 0, BZ, 20, 14, 22, 0xf0eeea, true, 'Main Building R');
  addBox(BX + 42, 0, BZ, 2, 14, 22, 0x2e7d32, false);
  addBox(BX + 22, 0, BZ, 1.5, 14, 22, 0x2e7d32, false);
  addBox(BX + 32, 14, BZ, 22, 1, 23, 0xf0eeea, false);
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const wx = BX + 25 + col * 6;
      const wy = 3.5 + row * 6;
      addBox(wx, wy, BZ - 11.1, 3.5, 3, 0.2, 0x1a237e, false);
      addBox(wx, wy, BZ - 11, 3, 2.5, 0.1, 0x4fc3f7, false);
    }
  }

  // ── 3. CENTRAL BLOCK (taller, 3-story) ─────────────────────────
  addBox(BX, 0, BZ, 28, 20, 22, 0xf0eeea, true, 'Main Building C');
  // Central block roof parapet
  addBox(BX, 20, BZ, 30, 1.2, 23, 0xf0eeea, false);
  // Green accent top-band on central block
  addBox(BX, 19, BZ, 29, 1.5, 22.5, 0x2e7d32, false);
  // Central windows (3 rows x 3 cols each side)
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const wx = BX - 8 + col * 8;
      const wy = 3 + row * 6;
      addBox(wx, wy, BZ - 11.1, 5, 4, 0.2, 0x1a237e, false);
      addBox(wx, wy, BZ - 11, 4.4, 3.5, 0.1, 0x4fc3f7, false);
    }
  }

  // ── 4. PORTICO / ENTRANCE CANOPY ───────────────────────────────
  // Curved canopy roof (flat approximation, slightly forward)
  addBox(BX, 8, BZ - 14, 22, 0.6, 8, 0xf0eeea, false); // canopy slab
  // Canopy underside green accent
  addBox(BX, 7.6, BZ - 14, 21, 0.3, 7.5, 0x2e7d32, false);
  // 6 round columns under portico
  const porticoCols = [-9, -5.4, -1.8, 1.8, 5.4, 9];
  porticoCols.forEach(cx => {
    addCylinder(BX + cx, 0, BZ - 14, 0.45, 0.45, 8.6, 0xfafafa, false);
  });
  // Steps leading up to portico (3 steps)
  addBox(BX, 0.15, BZ - 17,   20, 0.3, 2.5, 0xe0ddd5, false);
  addBox(BX, 0.45, BZ - 15.5, 18, 0.3, 2,   0xe0ddd5, false);
  addBox(BX, 0.75, BZ - 14,   16, 0.3, 1.5, 0xe0ddd5, false);

  // ── 5. SKIT SIGN BOARD (yellow/green logo area) ────────────────
  // Yellow backing board on portico fascia
  const signBoardGeo = new THREE.PlaneGeometry(10, 3);
  const signBoardMat = new THREE.MeshLambertMaterial({ color: 0xf9d100, side: THREE.DoubleSide });
  const signBoard = new THREE.Mesh(signBoardGeo, signBoardMat);
  signBoard.position.set(BX, 5, BZ - 18.1);
  scene.add(signBoard);
  // 'SKIT' logo circle (green)
  const logoGeo = new THREE.CircleGeometry(1, 16);
  const logoMat = new THREE.MeshLambertMaterial({ color: 0x2e7d32, side: THREE.DoubleSide });
  const logo = new THREE.Mesh(logoGeo, logoMat);
  logo.position.set(BX, 5.3, BZ - 18.15);
  scene.add(logo);
  // 'Kanpur Institute of Technology' text band (white strip below sign)
  const textBandGeo = new THREE.PlaneGeometry(14, 1);
  const textBandMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const textBand = new THREE.Mesh(textBandGeo, textBandMat);
  textBand.position.set(BX, 3.2, BZ - 18.1);
  scene.add(textBand);
  // Dark text colour strip on name band
  const textColorGeo = new THREE.PlaneGeometry(13.5, 0.7);
  const textColorMat = new THREE.MeshLambertMaterial({ color: 0x1a237e, side: THREE.DoubleSide });
  const textColor = new THREE.Mesh(textColorGeo, textColorMat);
  textColor.position.set(BX, 3.2, BZ - 18.05);
  scene.add(textColor);

  // ── 6. SOLAR PANELS on rooftops ────────────────────────────────
  // Left wing solar panels
  for (let i = 0; i < 4; i++) {
    const sx = BX - 40 + i * 5;
    const panelGeo = new THREE.PlaneGeometry(4, 3);
    const panelMat = new THREE.MeshLambertMaterial({ color: 0x1a237e, side: THREE.DoubleSide });
    const panel = new THREE.Mesh(panelGeo, panelMat);
    panel.rotation.x = -Math.PI / 2 + 0.25; // slight tilt
    panel.position.set(sx, 15.2, BZ - 2);
    scene.add(panel);
  }
  // Right wing solar panels
  for (let i = 0; i < 4; i++) {
    const sx = BX + 22 + i * 5;
    const panelGeo = new THREE.PlaneGeometry(4, 3);
    const panelMat = new THREE.MeshLambertMaterial({ color: 0x1a237e, side: THREE.DoubleSide });
    const panel = new THREE.Mesh(panelGeo, panelMat);
    panel.rotation.x = -Math.PI / 2 + 0.25;
    panel.position.set(sx, 15.2, BZ - 2);
    scene.add(panel);
  }

  // ── 7. INDIAN FLAG on central rooftop ──────────────────────────
  // Flag pole
  addBox(BX, 20, BZ - 5, 0.15, 7, 0.15, 0xaaaaaa, false);
  // Tricolour flag (3 horizontal stripes)
  const flagColors = [0xff9900, 0xffffff, 0x138808]; // saffron, white, green
  flagColors.forEach((col, i) => {
    const fg = new THREE.PlaneGeometry(3, 0.67);
    const fm = new THREE.MeshLambertMaterial({ color: col, side: THREE.DoubleSide });
    const ff = new THREE.Mesh(fg, fm);
    ff.position.set(BX + 1.5, 25.7 - i * 0.67, BZ - 5);
    scene.add(ff);
  });
  // Navy blue Ashoka chakra dot
  const chakraGeo = new THREE.CircleGeometry(0.2, 12);
  const chakraMat = new THREE.MeshLambertMaterial({ color: 0x000080, side: THREE.DoubleSide });
  const chakra = new THREE.Mesh(chakraGeo, chakraMat);
  chakra.position.set(BX + 1.5, 25.35, BZ - 4.98);
  scene.add(chakra);

  // ── 8. DECORATIVE GREEN CORNER PILLARS (distinctive KIT style) ─
  const cornerPillars = [
    [BX - 44, BZ - 11], [BX - 44, BZ + 11],
    [BX + 44, BZ - 11], [BX + 44, BZ + 11],
    [BX - 21, BZ - 11], [BX + 21, BZ - 11],
  ];
  cornerPillars.forEach(([px, pz]) => {
    // White pillar body
    addBox(px, 0, pz, 2.5, 16, 2.5, 0xf0eeea, false);
    // Green top cap
    addBox(px, 15.5, pz, 3, 2, 3, 0x2e7d32, false);
    // Green diamond accent mid-height
    addBox(px, 8, pz, 2, 2, 2, 0x2e7d32, false);
  });

  // ── 9. CIRCULAR GARDEN / ROUNDABOUT in front ───────────────────
  // Red-white striped kerb (alternating short boxes)
  for (let i = 0; i < 20; i++) {
    const angle = (i / 20) * Math.PI * 2;
    const kx = BX + Math.cos(angle) * 11;
    const kz = BZ - 30 + Math.sin(angle) * 11;
    const col = i % 2 === 0 ? 0xcc1111 : 0xffffff;
    addBox(kx, 0.1, kz, 1.8, 0.4, 1.8, col, false);
  }
  // Green grass circle inside kerb
  const gardenGeo = new THREE.CircleGeometry(10, 32);
  const gardenMat = new THREE.MeshLambertMaterial({ color: 0x33a833 });
  const garden = new THREE.Mesh(gardenGeo, gardenMat);
  garden.rotation.x = -Math.PI / 2;
  garden.position.set(BX, 0.05, BZ - 30);
  scene.add(garden);
  // Small decorative bush in centre
  addCylinder(BX, 0.05, BZ - 30, 3, 2.5, 1.5, 0x2d8c2d, false);
  // Driveway path from gate to garden (asphalt strip)
  addBox(BX, 0.02, BZ - 100, 18, 0.05, 60, 0x484848, false);

  // ── 10. POTTED PLANTS along entrance steps ──────────────────────
  const plantPositions = [-10, -6, 6, 10];
  plantPositions.forEach(px => {
    // Pot
    addCylinder(BX + px, 0, BZ - 19, 0.4, 0.5, 0.8, 0xc1440e, false);
    // Plant
    const pg = new THREE.SphereGeometry(0.6, 6, 5);
    const pm = new THREE.MeshLambertMaterial({ color: 0x2d7a2d });
    const plant = new THREE.Mesh(pg, pm);
    plant.position.set(BX + px, 1.3, BZ - 19);
    scene.add(plant);
  });
}

function buildMedicalCentre() {
  buildBlock(100, 0, -60, 18, 8, 15, 0xf0f0f0, 0xdd2222, 'Medical Centre');
  // Red cross marker (two overlapping thin boxes)
  addBox(100, 8.5, -52, 3, 0.3, 0.8, 0xdd2222, false);  // horizontal bar
  addBox(100, 8.5, -52, 0.8, 0.3, 3, 0xdd2222, false);  // vertical bar
}

function buildSportsComplex() {
  // Ground walls
  addBox(0, 0, 150, 90, 1.5, 1, 0x888870, false);
  addBox(0, 0, 100, 90, 1.5, 1, 0x888870, false);
  addBox(-45, 0, 125, 1, 1.5, 50, 0x888870, false);
  addBox(45, 0, 125, 1, 1.5, 50, 0x888870, false);

  // Football field grass
  const fieldGeo = new THREE.PlaneGeometry(88, 48);
  const fieldMat = new THREE.MeshLambertMaterial({ color: 0x2a8c2a });
  const field = new THREE.Mesh(fieldGeo, fieldMat);
  field.rotation.x = -Math.PI / 2;
  field.position.set(0, 0.02, 125);
  field.receiveShadow = true;
  scene.add(field);

  // Cricket pitch (brown strip in center)
  const pitchGeo = new THREE.PlaneGeometry(3, 20);
  const pitchMat = new THREE.MeshLambertMaterial({ color: 0x8b6914 });
  const pitch = new THREE.Mesh(pitchGeo, pitchMat);
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.set(0, 0.03, 125);
  scene.add(pitch);

  // Running track (TorusGeometry ring on ground)
  const trackGeo = new THREE.TorusGeometry(42, 4, 6, 40);
  const trackMat = new THREE.MeshLambertMaterial({ color: 0xcc4400 });
  const track = new THREE.Mesh(trackGeo, trackMat);
  track.rotation.x = Math.PI / 2;
  track.position.set(0, 0.04, 125);
  scene.add(track);

  // Basketball court markings (white line planes)
  const lineMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  // Court outline
  [[0, 0, 28, 0.2], [0, 0, 0.2, 15], [0, 7.5, 28, 0.2], [14, 3.75, 0.2, 7.5], [-14, 3.75, 0.2, 7.5]].forEach(([lx, lz, lw, ld]) => {
    const lg = new THREE.PlaneGeometry(lw, ld);
    const lm = new THREE.Mesh(lg, lineMat);
    lm.rotation.x = -Math.PI / 2;
    lm.position.set(lx, 0.05, 155 + lz);
    scene.add(lm);
  });
}

function buildParkingLot(x, z, w, d) {
  // Base asphalt
  addBox(x, 0, z, w, 0.1, d, 0x505050, false);
  // Alternating stripes
  const stripeW = w / 6;
  for (let i = 0; i < 6; i++) {
    const sx = x - w / 2 + stripeW * i + stripeW / 2;
    const color = i % 2 === 0 ? 0x444444 : 0x666666;
    const geo = new THREE.PlaneGeometry(stripeW - 0.3, d - 0.5);
    const mat = sharedMat(color);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(sx, 0.11, z);
    scene.add(mesh);
  }
}

// ─── BRICK ACADEMIC BLOCK (red brick, white railings, arched windows) ───────
// Matches the inner courtyard blocks in KIT photos
function buildBrickBlock(x, y, z, w, h, d, label) {
  const floors = 3;
  const floorH = h / floors;

  // Main body – red brick colour
  addBox(x, y, z, w, h, d, 0x9e3a1a, true, label);

  // White balcony overhangs per floor (like in photos)
  for (let f = 1; f < floors; f++) {
    const fy = floorH * f;
    // Front face balcony slab
    addBox(x, fy, z - d / 2 - 0.6, w + 1, 0.4, 1.2, 0xf0eeea, false);
    // White balcony railing posts
    const postCount = Math.floor(w / 3);
    for (let p = 0; p <= postCount; p++) {
      const px = x - w / 2 + p * (w / postCount);
      addBox(px, fy + 0.4, z - d / 2 - 0.6, 0.15, 0.9, 0.15, 0xfafafa, false);
    }
    // Railing top bar
    addBox(x, fy + 1.3, z - d / 2 - 0.6, w + 1, 0.15, 0.15, 0xfafafa, false);
  }

  // White columns on front face (every ~4 units)
  const colCount = Math.floor(w / 4);
  for (let c = 0; c <= colCount; c++) {
    const cx = x - w / 2 + c * (w / colCount);
    addCylinder(cx, 0, z - d / 2, 0.3, 0.3, h, 0xfafafa, false);
  }

  // Arched windows (approximated as tall thin blue boxes with rounded top)
  for (let f = 0; f < floors; f++) {
    const cols = Math.floor(w / 4.5);
    for (let c = 0; c < cols; c++) {
      const wx = x - w / 2 + 2.5 + c * (w / cols);
      const wy = floorH * f + floorH * 0.25;
      const wh = floorH * 0.6;
      // Window frame (white)
      addBox(wx, wy, z - d / 2 - 0.1, 2.2, wh + 0.3, 0.3, 0xfafafa, false);
      // Glass
      addBox(wx, wy, z - d / 2 - 0.05, 1.8, wh, 0.1, 0x1565c0, false);
    }
  }

  // Flat roof with white parapet
  addBox(x, h, z, w + 0.5, 0.6, d + 0.5, 0xf0eeea, false);
}

function buildBlock(x, y, z, w, h, d, wallColor, roofColor, label) {
  addBox(x, y, z, w, h, d, wallColor, true, label);
  addRoof(x, y, z, w + 0.4, h, d + 0.4, roofColor);

  // Windows
  const parent = new THREE.Object3D();
  parent.position.set(x, y + h / 2, z + d / 2 + 0.01);
  scene.add(parent);
  const cols = Math.floor(w / 5);
  const rows = Math.floor(h / 4);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      makeWindow(parent,
        -w / 2 + 2.5 + c * (w / cols), -h / 2 + 2 + r * 4, 0, 1.6, 2);
    }
  }
  return parent;
}

function addBuildingLabel(z, text, x = 0, yOff = 15) {
  // Labels are drawn on the minimap canvas; skip 3D text to keep perf
}

function addLamp(x, z) {
  // Pole
  addBox(x, 0, z, 0.2, 7, 0.2, 0x555555, false);
  // Head
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.3, 0.6),
    sharedMat(0xaaaaaa)
  );
  head.position.set(x, 7.3, z);
  scene.add(head);
  // Point light
  const pl = new THREE.PointLight(0xfff4c0, 0.6, 20);
  pl.position.set(x, 7.5, z);
  scene.add(pl);
}

function buildStreetLamps() {
  // Along main entrance road (~20-unit intervals)
  for (let z = -155; z <= -20; z += 20) {
    addLamp(-8, z);
    addLamp(8, z);
  }
  // Inner ring road
  for (let z = -20; z <= 80; z += 20) {
    addLamp(45, z);
    addLamp(-45, z);
  }
  // Existing campus lights
  [[0, -40], [0, 10], [0, 60],
   [40, -60], [-40, -60], [70, 20], [-70, 20],
   [80, 70], [-80, 70], [0, 110]].forEach(([x, z]) => addLamp(x, z));
}

function buildWall() {
  const wallH = 3, wallT = 1;

  // South wall – gate gap
  addBox(-82, 0, -175, 136, wallH, wallT, 0xd4c08a, false);
  addBox(82, 0, -175, 136, wallH, wallT, 0xd4c08a, false);
  addBox(0, 0, -175, 10, wallH + 2, wallT, 0xe08000, false); // gate area highlight

  // North wall
  addBox(0, 0, 175, 300, wallH, wallT, 0xd4c08a, false);
  // East wall
  addBox(150, 0, 0, wallT, wallH, 350, 0xd4c08a, false);
  // West wall
  addBox(-150, 0, 0, wallT, wallH, 350, 0xd4c08a, false);

  // Decorative pillars along walls every ~30 units
  const pillarColor = 0xc8b070;
  // South wall pillars
  for (let x = -150; x <= 150; x += 30) {
    if (Math.abs(x) > 12) addBox(x, 0, -175, 2, wallH + 1, 2, pillarColor, false);
  }
  // North wall pillars
  for (let x = -150; x <= 150; x += 30) {
    addBox(x, 0, 175, 2, wallH + 1, 2, pillarColor, false);
  }
  // East wall pillars
  for (let z = -175; z <= 175; z += 30) {
    addBox(150, 0, z, 2, wallH + 1, 2, pillarColor, false);
  }
  // West wall pillars
  for (let z = -175; z <= 175; z += 30) {
    addBox(-150, 0, z, 2, wallH + 1, 2, pillarColor, false);
  }
}

// ─── WATER TANK ───────────────────────────────────────────────────────────────
function buildWaterTank() {
  const tx = 120, tz = -80;
  const legH = 12;
  // Four legs
  [[-3, -3], [3, -3], [-3, 3], [3, 3]].forEach(([dx, dz]) => {
    addBox(tx + dx, 0, tz + dz, 0.8, legH, 0.8, 0x888888, true);
  });
  // Tank body (CylinderGeometry on top of legs)
  const tankGeo = new THREE.CylinderGeometry(4, 4, 6, 14);
  const tankMat = sharedMat(0x336699);
  const tank = new THREE.Mesh(tankGeo, tankMat);
  tank.position.set(tx, legH + 3, tz);
  tank.castShadow = true;
  scene.add(tank);
  // Tank cap
  const capGeo = new THREE.CylinderGeometry(4.2, 4.2, 0.4, 14);
  const cap = new THREE.Mesh(capGeo, sharedMat(0x224477));
  cap.position.set(tx, legH + 6.2, tz);
  scene.add(cap);
}

// ─── ROUNDABOUT ──────────────────────────────────────────────────────────────
function buildRoundabout() {
  const cx = 0, cz = -20;

  // Roundabout road ring
  const roadRingGeo = new THREE.TorusGeometry(12, 5, 6, 36);
  const roadRingMat = new THREE.MeshLambertMaterial({ color: 0x3a3a3a });
  const roadRing = new THREE.Mesh(roadRingGeo, roadRingMat);
  roadRing.rotation.x = Math.PI / 2;
  roadRing.position.set(cx, 0.03, cz);
  roadRing.receiveShadow = true;
  scene.add(roadRing);

  // Inner grass circle
  const innerGeo = new THREE.CircleGeometry(7, 32);
  const innerMat = new THREE.MeshLambertMaterial({ color: 0x3a8c3a });
  const inner = new THREE.Mesh(innerGeo, innerMat);
  inner.rotation.x = -Math.PI / 2;
  inner.position.set(cx, 0.04, cz);
  scene.add(inner);

  // Fountain base
  const fbaseGeo = new THREE.CylinderGeometry(3, 3.5, 0.6, 16);
  const fbaseMat = sharedMat(0xc8c8b0);
  const fbase = new THREE.Mesh(fbaseGeo, fbaseMat);
  fbase.position.set(cx, 0.3, cz);
  scene.add(fbase);

  // Fountain pillar
  addCylinder(cx, 0.6, cz, 0.4, 0.5, 2.5, 0xd0c8b0, true);

  // Fountain water jet geometry (animated bob)
  const jetGeo = new THREE.SphereGeometry(0.5, 8, 6);
  const jetMat = new THREE.MeshLambertMaterial({ color: 0x44aaff, transparent: true, opacity: 0.75 });
  const jet = new THREE.Mesh(jetGeo, jetMat);
  jet.position.set(cx, 3.5, cz);
  scene.add(jet);
  animatedObjects.push({ type: 'fountain', mesh: jet, baseY: 3.5, phase: 0 });

  // Extra water drops around the fountain
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const dropGeo = new THREE.SphereGeometry(0.22, 6, 5);
    const drop = new THREE.Mesh(dropGeo, jetMat);
    const dx = Math.cos(angle) * 1.2;
    const dz = Math.sin(angle) * 1.2;
    drop.position.set(cx + dx, 2.8, cz + dz);
    scene.add(drop);
    animatedObjects.push({ type: 'fountain', mesh: drop, baseY: 2.8, phase: (i / 5) * Math.PI * 2 });
  }
}

// ─── TREES ───────────────────────────────────────────────────────────────────
function buildTrees() {
  // Original campus trees
  const positions = [
    [25, -80], [-25, -80],
    [30, -40], [-30, -40], [25, 10], [-25, 10],
    [50, 50], [-50, 50], [65, -80], [-65, -80],
    [100, 0], [-100, 0], [110, -60], [-110, -60],
    [20, 90], [-20, 90], [55, 90], [-55, 90],
    [100, 110], [-100, 110], [5, 165], [-5, 165],
    [40, 160], [-40, 160]
  ];
  positions.forEach(([x, z]) => addTree(x, z));

  // Avenue of trees along entrance road (both sides)
  for (let z = -155; z <= -20; z += 15) {
    addTree(-10, z);
    addTree(10, z);
  }
}

function addTree(x, z) {
  const h = 4 + Math.random() * 3;
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.3, h, 6),
    sharedMat(0x5c3d1e)
  );
  trunk.position.set(x, h / 2, z);
  trunk.castShadow = true;
  scene.add(trunk);
  // Canopy
  [[0, h + 1.2, 0, 2.5], [0.5, h + 2.2, 0.3, 2]].forEach(([dx, dy, dz, r]) => {
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(r, 7, 5),
      sharedMat(0x2d7a2d)
    );
    canopy.position.set(x + dx, dy, z + dz);
    canopy.castShadow = true;
    scene.add(canopy);
  });
  trees.push({ x, z });
}

// ─── PROPS ───────────────────────────────────────────────────────────────────
function buildProps() {
  // Benches
  [[10, -70], [-10, -70], [15, 20], [-15, 20], [30, 55], [-30, 55]].forEach(([x, z]) => addBench(x, z));

  // Dustbins
  [[5, -90], [-5, -90], [25, 30], [-25, 30]].forEach(([x, z]) => {
    addBox(x, 0, z, 0.6, 1.2, 0.6, 0x334433, false);
  });

  // Flag pole
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 15, 6),
    sharedMat(0xaaaaaa)
  );
  pole.position.set(0, 7.5, -85);
  scene.add(pole);
  // Flag
  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(3, 2),
    new THREE.MeshLambertMaterial({ color: 0xff9900, side: THREE.DoubleSide })
  );
  flag.position.set(1.5, 14, -85);
  scene.add(flag);
}

function addBench(x, z) {
  addBox(x, 0, z, 2, 0.4, 0.4, 0x8b6a3e, false); // seat
  addBox(x, 0.4, z, 2, 0.8, 0.1, 0x8b6a3e, false);  // back
  [-0.8, 0.8].forEach(dx => addBox(x + dx, 0, z, 0.1, 0.4, 0.4, 0x6b4a2e, false)); // legs
}

// ─── VEHICLES ────────────────────────────────────────────────────────────────
function spawnVehicles() {
  // Cars parked near entrance, hostel, canteen
  [
    { x: -20, z: -128, color: 0xcc2222, name: 'Red Car' },
    { x: -30, z: -122, color: 0x2266cc, name: 'Blue Car' },
    { x: -40, z: -128, color: 0xeedd00, name: 'Yellow Car' },
    { x: 70, z: 70, color: 0x228844, name: 'Green Car' },
    { x: -75, z: 75, color: 0xaa44aa, name: 'Purple Car' },
    { x: 25, z: 65, color: 0xffffff, name: 'White Car' },
  ].forEach(cfg => spawnCar(cfg));

  // Bikes
  spawnBike({ x: 10, z: -128, color: 0xff6600, name: 'Bike' });
  spawnBike({ x: -60, z: 15, color: 0x444444, name: 'Bike 2' });

  // Auto-rickshaw
  spawnAutoRickshaw({ x: 15, z: -140, color: 0xffcc00, name: 'Auto Rickshaw' });

  // Campus bus
  spawnBus({ x: -100, z: -50, color: 0x1a3a8a, name: 'Campus Bus' });
}

function spawnCar({ x, z, color, name }) {
  const group = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(4, 1.4, 8),
    new THREE.MeshLambertMaterial({ color })
  );
  body.position.y = 0.9;
  body.castShadow = true;
  group.add(body);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 1.0, 4.5),
    new THREE.MeshLambertMaterial({ color })
  );
  roof.position.set(0, 2.0, -0.3);
  roof.castShadow = true;
  group.add(roof);

  const wsGeo = new THREE.PlaneGeometry(3.2, 0.9);
  const wsMat = new THREE.MeshLambertMaterial({ color: 0x88ccff, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
  const ws = new THREE.Mesh(wsGeo, wsMat);
  ws.rotation.x = 0.4;
  ws.position.set(0, 2.0, 2.2);
  group.add(ws);

  const wGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.4, 10);
  const wMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
  [[-2.1, 0.45, 2.5], [2.1, 0.45, 2.5], [-2.1, 0.45, -2.5], [2.1, 0.45, -2.5]].forEach(([wx, wy, wz]) => {
    const wheel = new THREE.Mesh(wGeo, wMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, wy, wz);
    group.add(wheel);
  });

  [[1.3, 0.9, 4.0], [-1.3, 0.9, 4.0]].forEach(([lx, ly, lz]) => {
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.2, 6, 4), new THREE.MeshLambertMaterial({ color: 0xffffee }));
    hl.position.set(lx, ly, lz);
    group.add(hl);
  });

  group.position.set(x, 0, z);
  scene.add(group);

  const hitbox = new THREE.Box3().setFromObject(group);
  const vehicle = {
    type: 'car', mesh: group, name, color, pos: group.position,
    vel: new THREE.Vector3(), rot: 0, speed: 0, maxSpeed: 25,
    accel: 12, brake: 20, turnRate: 1.8,
    occupied: false, hitbox
  };
  vehicles.push(vehicle);
  return vehicle;
}

function spawnBike({ x, z, color, name }) {
  const group = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.9, 3.5),
    new THREE.MeshLambertMaterial({ color })
  );
  body.position.y = 0.7;
  body.castShadow = true;
  group.add(body);

  const wGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.25, 10);
  const wMat = new THREE.MeshLambertMaterial({ color: 0x111111 });
  [[0, 0.4, 1.5], [0, 0.4, -1.5]].forEach(([wx, wy, wz]) => {
    const w = new THREE.Mesh(wGeo, wMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, wy, wz);
    group.add(w);
  });

  group.position.set(x, 0, z);
  scene.add(group);

  const vehicle = {
    type: 'bike', mesh: group, name, color, pos: group.position,
    vel: new THREE.Vector3(), rot: 0, speed: 0, maxSpeed: 35,
    accel: 18, brake: 25, turnRate: 2.5,
    occupied: false
  };
  vehicles.push(vehicle);
  return vehicle;
}

function spawnAutoRickshaw({ x, z, color, name }) {
  const group = new THREE.Group();

  // Body
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(3, 1.5, 4),
    new THREE.MeshLambertMaterial({ color })
  );
  body.position.y = 1.0;
  body.castShadow = true;
  group.add(body);

  // Roof (open auto style)
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 0.25, 3),
    new THREE.MeshLambertMaterial({ color: 0xdd9900 })
  );
  roof.position.set(0, 2.0, 0);
  group.add(roof);

  // Three wheels (auto = 3-wheeler)
  const wGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.35, 10);
  const wMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
  // Front single wheel
  const fw = new THREE.Mesh(wGeo, wMat); fw.rotation.z = Math.PI / 2;
  fw.position.set(0, 0.38, 1.7); group.add(fw);
  // Rear two wheels
  [[-1.4, 0.38, -1.7], [1.4, 0.38, -1.7]].forEach(([wx, wy, wz]) => {
    const w = new THREE.Mesh(wGeo, wMat); w.rotation.z = Math.PI / 2;
    w.position.set(wx, wy, wz); group.add(w);
  });

  // Windshield
  const wsGeo = new THREE.PlaneGeometry(2.6, 1.2);
  const wsMat = new THREE.MeshLambertMaterial({ color: 0x88ccff, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
  const ws = new THREE.Mesh(wsGeo, wsMat);
  ws.rotation.x = 0.3; ws.position.set(0, 1.5, 2.0); group.add(ws);

  group.position.set(x, 0, z);
  scene.add(group);

  const vehicle = {
    type: 'auto', mesh: group, name, color, pos: group.position,
    vel: new THREE.Vector3(), rot: 0, speed: 0, maxSpeed: 18,
    accel: 10, brake: 16, turnRate: 2.0,
    occupied: false
  };
  vehicles.push(vehicle);
  return vehicle;
}

function spawnBus({ x, z, color, name }) {
  const group = new THREE.Group();

  // Main body (long box)
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(5, 2.5, 14),
    new THREE.MeshLambertMaterial({ color })
  );
  body.position.y = 1.5;
  body.castShadow = true;
  group.add(body);

  // Windows along the side
  const winMat = new THREE.MeshLambertMaterial({ color: 0xaaddff, transparent: true, opacity: 0.6, side: THREE.DoubleSide });
  for (let i = -2; i <= 2; i++) {
    const wgeo = new THREE.PlaneGeometry(1.2, 0.9);
    const wLeft = new THREE.Mesh(wgeo, winMat);
    wLeft.position.set(-2.51, 1.9, i * 2.4);
    wLeft.rotation.y = Math.PI / 2;
    group.add(wLeft);
    const wRight = new THREE.Mesh(wgeo, winMat);
    wRight.position.set(2.51, 1.9, i * 2.4);
    wRight.rotation.y = -Math.PI / 2;
    group.add(wRight);
  }

  // Roof
  const roofMesh = new THREE.Mesh(
    new THREE.BoxGeometry(5.1, 0.3, 14.1),
    new THREE.MeshLambertMaterial({ color: 0x112266 })
  );
  roofMesh.position.y = 2.9; group.add(roofMesh);

  // Wheels (6)
  const wGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.5, 12);
  const wMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
  [[-2.5, 0.55, 5], [2.5, 0.55, 5], [-2.5, 0.55, 0], [2.5, 0.55, 0],
   [-2.5, 0.55, -5], [2.5, 0.55, -5]].forEach(([wx, wy, wz]) => {
    const w = new THREE.Mesh(wGeo, wMat); w.rotation.z = Math.PI / 2;
    w.position.set(wx, wy, wz); group.add(w);
  });

  // Destination board (front)
  const destGeo = new THREE.PlaneGeometry(3.5, 0.6);
  const destMat = new THREE.MeshLambertMaterial({ color: 0xffee00, side: THREE.DoubleSide });
  const dest = new THREE.Mesh(destGeo, destMat);
  dest.position.set(0, 2.4, 7.1); group.add(dest);

  group.position.set(x, 0, z);
  scene.add(group);

  const vehicle = {
    type: 'bus', mesh: group, name, color, pos: group.position,
    vel: new THREE.Vector3(), rot: 0, speed: 0, maxSpeed: 15,
    accel: 6, brake: 10, turnRate: 1.0,
    occupied: false
  };
  vehicles.push(vehicle);
  return vehicle;
}

// ─── NPCs ─────────────────────────────────────────────────────────────────────
function spawnNPCs() {
  const configs = [
    // Students near canteen
    { x: 25, z: 60, color: 0x2244cc, name: 'Student' },
    { x: 35, z: 65, color: 0xcc4422, name: 'Student' },
    { x: 28, z: 55, color: 0x44aa44, name: 'Student' },
    // Students near library
    { x: 10, z: 25, color: 0x4466aa, name: 'Student' },
    { x: -10, z: 35, color: 0xaa6644, name: 'Student' },
    // Students near main building
    { x: -15, z: -55, color: 0x226688, name: 'Student' },
    { x: -25, z: -65, color: 0x882266, name: 'Student' },
    { x: -10, z: -70, color: 0x558844, name: 'Student' },
    // Students at entrance
    { x: 5, z: -90, color: 0x2244cc, name: 'Student' },
    { x: -5, z: -88, color: 0xcc4422, name: 'Student' },
    // General campus wanderers
    { x: 20, z: 10, color: 0x4466aa, name: 'Student' },
    { x: -20, z: 15, color: 0xaa6644, name: 'Student' },
    { x: 50, z: 15, color: 0x33aa66, name: 'Student' },
    { x: -55, z: 15, color: 0xaa3366, name: 'Student' },
    // Professor (darker coat color)
    { x: 10, z: -70, color: 0x1a1a6e, name: 'Professor' },
    { x: -30, z: 30, color: 0x1a1a6e, name: 'Professor' },
    // Security guard near gate (uniform 0x2a4a2a)
    { x: -15, z: -148, color: 0x2a4a2a, name: 'Guard' },
    { x: 15, z: -148, color: 0x2a4a2a, name: 'Guard' },
    // Hostel area students
    { x: 75, z: 85, color: 0x2244cc, name: 'Student' },
    { x: -75, z: 85, color: 0xcc4422, name: 'Student' },
  ];
  configs.forEach(cfg => spawnNPC(cfg));
}

function spawnNPC({ x, z, color, name }) {
  const group = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.3, 1.2, 4, 8),
    new THREE.MeshLambertMaterial({ color })
  );
  body.position.y = 1.1;
  body.castShadow = true;
  group.add(body);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.3, 8, 6),
    new THREE.MeshLambertMaterial({ color: 0xd4a877 })
  );
  head.position.y = 2.0;
  head.castShadow = true;
  group.add(head);

  group.position.set(x, 0, z);
  scene.add(group);

  const npc = {
    mesh: group, name,
    pos: group.position.clone(),
    target: new THREE.Vector3(x + (Math.random() - 0.5) * 20, 0, z + (Math.random() - 0.5) * 20),
    speed: 0.8 + Math.random() * 0.5,
    waitTimer: 0
  };
  npcs.push(npc);
  return npc;
}

// ─── PLAYER ───────────────────────────────────────────────────────────────────
let player = {
  pos: new THREE.Vector3(0, 0, -145),
  vel: new THREE.Vector3(),
  yaw: 0, pitch: 0,
  hp: 100, stamina: 100,
  onGround: true,
  sprinting: false,
  mesh: null,
  inVehicle: null,
  score: 0
};

const keys = {};
const mouse = { dx: 0, dy: 0, locked: false };

function setupPlayer() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.35, 1.2, 4, 8),
    new THREE.MeshLambertMaterial({ color: 0xff6600 })
  );
  body.position.y = 1.0;
  body.castShadow = true;
  group.add(body);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.35, 8, 6),
    new THREE.MeshLambertMaterial({ color: 0xd4a877 })
  );
  head.position.y = 1.9;
  head.castShadow = true;
  group.add(head);

  group.position.copy(player.pos);
  scene.add(group);
  player.mesh = group;

  document.addEventListener('keydown', e => { keys[e.code] = true; onKeyDown(e); });
  document.addEventListener('keyup', e => { keys[e.code] = false; });
  canvas.addEventListener('click', () => canvas.requestPointerLock());
  document.addEventListener('pointerlockchange', () => {
    mouse.locked = document.pointerLockElement === canvas;
  });
  document.addEventListener('mousemove', e => {
    if (mouse.locked) { mouse.dx += e.movementX; mouse.dy += e.movementY; }
  });
}

function onKeyDown(e) {
  if (e.code === 'Escape') togglePause();
  if (e.code === 'KeyE') tryVehicleInteract();
  if (e.code === 'KeyT') toggleDayNight();
  if (e.code === 'KeyM') {
    const mm = document.getElementById('minimap');
    mm.style.display = mm.style.display === 'none' ? 'block' : 'block';
  }
}

function togglePause() {
  if (!gameRunning) return;
  gamePaused = !gamePaused;
  const po = document.getElementById('pause-overlay');
  po.style.display = gamePaused ? 'flex' : 'none';
  if (gamePaused) {
    if (mouse.locked) document.exitPointerLock();
  } else {
    canvas.requestPointerLock();
    clock.getDelta();
  }
}

// ─── MISSIONS ────────────────────────────────────────────────────────────────
const MISSIONS = [
  {
    id: 0, title: 'Mission 1: Campus Entry',
    desc: 'Reach the KIT campus main gate.',
    checkpoint: new THREE.Vector3(0, 0, -145),
    radius: 12, reward: 100, complete: false
  },
  {
    id: 1, title: 'Mission 2: Main Building',
    desc: 'Find and reach the Main Building.',
    checkpoint: new THREE.Vector3(-20, 0, -60),
    radius: 15, reward: 150, complete: false
  },
  {
    id: 2, title: 'Mission 3: Drive to Hostel',
    desc: 'Get in a vehicle and drive to the Boys Hostel.',
    checkpoint: new THREE.Vector3(80, 0, 85),
    radius: 18, reward: 200, complete: false,
    requireVehicle: true
  },
  {
    id: 3, title: 'Mission 4: Collect Checkpoints',
    desc: 'Collect 4 checkpoints around campus.',
    sub: [], reward: 250, complete: false, collected: 0,
    subCheckpoints: [
      new THREE.Vector3(0, 0, 30),
      new THREE.Vector3(60, 0, 20),
      new THREE.Vector3(-65, 0, 20),
      new THREE.Vector3(30, 0, 70)
    ]
  },
  {
    id: 4, title: 'Mission 5: Campus Explorer',
    desc: 'Visit 5 key campus locations.',
    sub: [], reward: 300, complete: false, visited: 0,
    subCheckpoints: [
      new THREE.Vector3(-30, 0, -100),
      new THREE.Vector3(0, 0, 30),
      new THREE.Vector3(-80, 0, 80),
      new THREE.Vector3(0, 0, 125),
      new THREE.Vector3(0, 0, -155)
    ]
  }
];

let currentMission = 0;
let checkpointMeshes = [];

function setupMissions() {
  activateMission(0);
}

function activateMission(idx) {
  currentMission = idx;
  if (idx >= MISSIONS.length) {
    document.getElementById('mission-name').textContent = '✓ ALL MISSIONS COMPLETE!';
    document.getElementById('mission-desc').textContent = 'Free roam the KIT campus.';
    notify('🎉 All missions complete! Final score: ' + player.score, 6000);
    return;
  }
  const m = MISSIONS[idx];
  document.getElementById('mission-name').textContent = m.title;
  document.getElementById('mission-desc').textContent = m.desc;
  clearCheckpointMeshes();

  if (m.checkpoint) {
    spawnCheckpointMarker(m.checkpoint);
  } else if (m.subCheckpoints) {
    if (m.id === 3) m.collected = 0;
    if (m.id === 4) m.visited = 0;
    m.subCheckpoints.forEach(p => spawnCheckpointMarker(p));
  }
  notify('▶ ' + m.title, 4000);
}

function spawnCheckpointMarker(pos) {
  const geo = new THREE.CylinderGeometry(2.5, 2.5, 0.2, 16);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffcc00, transparent: true, opacity: 0.8 });
  const disc = new THREE.Mesh(geo, mat);
  disc.position.copy(pos);
  disc.position.y = 0.1;
  scene.add(disc);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 6, 6),
    new THREE.MeshLambertMaterial({ color: 0xffcc00 })
  );
  pole.position.copy(pos);
  pole.position.y = 3.1;
  scene.add(pole);

  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.0),
    new THREE.MeshLambertMaterial({ color: 0xffaa00, side: THREE.DoubleSide })
  );
  flag.position.copy(pos);
  flag.position.y = 5.8;
  flag.position.x += 0.75;
  scene.add(flag);

  checkpointMeshes.push({ disc, pole, flag, pos: pos.clone() });
}

function clearCheckpointMeshes() {
  checkpointMeshes.forEach(c => {
    scene.remove(c.disc);
    scene.remove(c.pole);
    scene.remove(c.flag);
  });
  checkpointMeshes = [];
}

// ─── VEHICLE INTERACTION ─────────────────────────────────────────────────────
let nearVehicle = null;

function tryVehicleInteract() {
  if (player.inVehicle) {
    exitVehicle();
  } else if (nearVehicle) {
    enterVehicle(nearVehicle);
  }
}

function enterVehicle(v) {
  v.occupied = true;
  player.inVehicle = v;
  player.mesh.visible = false;
  document.getElementById('hud-speed').style.display = 'block';
  document.getElementById('vehicle-prompt').style.display = 'none';
  notify('Entered ' + v.name + ' — press E to exit', 3000);
  sfx('engine_start');
}

function exitVehicle() {
  const v = player.inVehicle;
  v.occupied = false;
  const offset = new THREE.Vector3(3, 0, 0).applyQuaternion(v.mesh.quaternion);
  player.pos.copy(v.pos).add(offset);
  player.mesh.position.copy(player.pos);
  player.mesh.visible = true;
  player.inVehicle = null;
  player.vel.set(0, 0, 0);
  document.getElementById('hud-speed').style.display = 'none';
  notify('Exited vehicle.', 2000);
}

// ─── UPDATE ───────────────────────────────────────────────────────────────────
let dayTime = 10;
let dayToggleTimer = 0;

function update(dt) {
  if (!gameRunning || gamePaused) return;

  const sens = settings.mouseSens * 0.001;
  player.yaw -= mouse.dx * sens;
  player.pitch -= mouse.dy * sens;
  player.pitch = Math.max(-Math.PI / 3, Math.min(Math.PI / 4, player.pitch));
  mouse.dx = 0; mouse.dy = 0;

  if (player.inVehicle) {
    updateVehicle(dt);
  } else {
    updatePlayerMovement(dt);
    updatePlayerCollision();
  }

  updateNPCs(dt);
  updateCheckpoints();
  updateVehicleProximity();
  updateCamera();
  updateHUD();
  animateCheckpoints(dt);
  animateObjects(dt);

  dayToggleTimer -= dt;
}

function animateObjects(dt) {
  animatedObjects.forEach(obj => {
    if (obj.type === 'fountain') {
      obj.phase += dt * 2.5;
      obj.mesh.position.y = obj.baseY + Math.sin(obj.phase) * 0.3;
    }
  });
}

function updatePlayerMovement(dt) {
  const speed = keys['ShiftLeft'] || keys['ShiftRight'] ? 10 : 4.5;
  player.sprinting = keys['ShiftLeft'] || keys['ShiftRight'];

  if (player.sprinting && (keys['KeyW'] || keys['KeyS'])) {
    player.stamina = Math.max(0, player.stamina - dt * 20);
  } else {
    player.stamina = Math.min(100, player.stamina + dt * 15);
  }
  const effSpeed = (player.stamina > 10 ? speed : 2) * dt;

  const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  const move = new THREE.Vector3();

  if (keys['KeyW']) move.addScaledVector(fwd, effSpeed);
  if (keys['KeyS']) move.addScaledVector(fwd, -effSpeed * 0.6);
  if (keys['KeyA']) move.addScaledVector(right, -effSpeed * 0.75);
  if (keys['KeyD']) move.addScaledVector(right, effSpeed * 0.75);

  if (keys['Space'] && player.onGround) {
    player.vel.y = 6;
    player.onGround = false;
  }

  if (!player.onGround) {
    player.vel.y -= 18 * dt;
  }

  player.pos.add(move);
  player.pos.y += player.vel.y * dt;

  if (player.pos.y <= 0) {
    player.pos.y = 0;
    player.vel.y = 0;
    player.onGround = true;
  }

  player.pos.x = Math.max(-148, Math.min(148, player.pos.x));
  player.pos.z = Math.max(-178, Math.min(178, player.pos.z));

  player.mesh.position.copy(player.pos);
  player.mesh.rotation.y = player.yaw;
}

function updatePlayerCollision() {
  const pBox = new THREE.Box3(
    new THREE.Vector3(player.pos.x - 0.4, player.pos.y, player.pos.z - 0.4),
    new THREE.Vector3(player.pos.x + 0.4, player.pos.y + 2, player.pos.z + 0.4)
  );
  for (const c of colliders) {
    if (pBox.intersectsBox(c.box)) {
      const center = c.box.getCenter(new THREE.Vector3());
      const dx = player.pos.x - center.x;
      const dz = player.pos.z - center.z;
      const size = c.box.getSize(new THREE.Vector3());
      const overlapX = size.x / 2 + 0.4 - Math.abs(dx);
      const overlapZ = size.z / 2 + 0.4 - Math.abs(dz);
      if (overlapX < overlapZ) {
        player.pos.x += Math.sign(dx) * overlapX;
      } else {
        player.pos.z += Math.sign(dz) * overlapZ;
      }
      player.mesh.position.copy(player.pos);
    }
  }
}

function updateVehicle(dt) {
  const v = player.inVehicle;
  const fwd = new THREE.Vector3(-Math.sin(v.rot), 0, -Math.cos(v.rot));

  if (keys['KeyW'] || keys['ArrowUp']) {
    v.speed = Math.min(v.maxSpeed, v.speed + v.accel * dt);
  } else if (keys['KeyS'] || keys['ArrowDown']) {
    v.speed = Math.max(-v.maxSpeed * 0.4, v.speed - v.brake * dt);
  } else {
    v.speed *= (1 - 2.5 * dt);
    if (Math.abs(v.speed) < 0.1) v.speed = 0;
  }

  if (Math.abs(v.speed) > 0.2) {
    const steerDir = v.speed > 0 ? 1 : -1;
    if (keys['KeyA'] || keys['ArrowLeft']) v.rot += v.turnRate * dt * steerDir;
    if (keys['KeyD'] || keys['ArrowRight']) v.rot -= v.turnRate * dt * steerDir;
  }

  if (keys['Space']) v.speed *= (1 - 8 * dt);

  v.pos.addScaledVector(fwd, v.speed * dt);
  v.pos.x = Math.max(-145, Math.min(145, v.pos.x));
  v.pos.z = Math.max(-175, Math.min(175, v.pos.z));
  v.mesh.position.copy(v.pos);
  v.mesh.rotation.y = v.rot;

  player.pos.copy(v.pos);
  player.yaw = v.rot;

  document.getElementById('speed-val').textContent = Math.abs(Math.round(v.speed * 3.6));
}

function updateNPCs(dt) {
  npcs.forEach(npc => {
    if (npc.waitTimer > 0) { npc.waitTimer -= dt; return; }
    const dir = npc.target.clone().sub(npc.mesh.position);
    dir.y = 0;
    const dist = dir.length();
    if (dist < 1.5) {
      // Pick new target within campus bounds
      npc.target.set(
        -145 + Math.random() * 290,
        0,
        -175 + Math.random() * 350
      );
      npc.waitTimer = 1 + Math.random() * 3;
      return;
    }
    dir.normalize();
    npc.mesh.position.addScaledVector(dir, npc.speed * dt);
    npc.mesh.rotation.y = Math.atan2(-dir.x, -dir.z);
  });
}

function updateCheckpoints() {
  if (currentMission >= MISSIONS.length) return;
  const m = MISSIONS[currentMission];
  if (m.complete) return;

  const pPos = player.pos;

  if (m.checkpoint) {
    const dist = pPos.distanceTo(m.checkpoint);
    if (dist < m.radius) {
      if (!m.requireVehicle || player.inVehicle) {
        completeMission(m);
      } else if (m.requireVehicle) {
        showMsg('Get in a vehicle first! (Press E near a car)', 3000);
      }
    }
  } else if (m.subCheckpoints) {
    checkpointMeshes.forEach((cm, i) => {
      if (!cm.collected && pPos.distanceTo(cm.pos) < 6) {
        cm.collected = true;
        scene.remove(cm.disc);
        scene.remove(cm.pole);
        scene.remove(cm.flag);
        if (m.id === 3) {
          m.collected++;
          notify(`Checkpoint ${m.collected}/4 collected!`, 2000);
          addScore(50);
          if (m.collected >= 4) completeMission(m);
        } else if (m.id === 4) {
          m.visited++;
          notify(`Location ${m.visited}/5 visited!`, 2000);
          addScore(60);
          if (m.visited >= 5) completeMission(m);
        }
      }
    });
  }
}

function completeMission(m) {
  m.complete = true;
  addScore(m.reward);
  clearCheckpointMeshes();
  showBanner('MISSION COMPLETE!', '#ffcc00');
  sfx('complete');
  setTimeout(() => {
    hideBanner();
    activateMission(currentMission + 1);
  }, 3000);
}

function updateVehicleProximity() {
  if (player.inVehicle) {
    nearVehicle = null;
    document.getElementById('vehicle-prompt').style.display = 'none';
    return;
  }
  nearVehicle = null;
  let minDist = 5;
  vehicles.forEach(v => {
    const d = player.pos.distanceTo(v.pos);
    if (d < minDist && !v.occupied) {
      minDist = d;
      nearVehicle = v;
    }
  });
  document.getElementById('vehicle-prompt').style.display = nearVehicle ? 'block' : 'none';
}

function updateCamera() {
  const dist = 12, heightOff = 7;
  const camX = player.pos.x + Math.sin(player.yaw) * dist;
  const camY = player.pos.y + heightOff;
  const camZ = player.pos.z + Math.cos(player.yaw) * dist;

  camera.position.set(camX, camY, camZ);
  const lookAt = new THREE.Vector3(
    player.pos.x,
    player.pos.y + 1.0,
    player.pos.z
  );
  camera.lookAt(lookAt);
}

function updateHUD() {
  document.getElementById('bar-hp').style.width = player.hp + '%';
  document.getElementById('val-hp').textContent = Math.round(player.hp);
  document.getElementById('bar-sta').style.width = player.stamina + '%';
  document.getElementById('val-sta').textContent = Math.round(player.stamina);
  drawMinimap();
}

function animateCheckpoints(dt) {
  checkpointMeshes.forEach(cm => {
    if (cm.disc) cm.disc.rotation.y += dt * 1.5;
    if (cm.flag) cm.flag.rotation.y += dt * 1.0;
  });
}

// ─── MINIMAP ─────────────────────────────────────────────────────────────────
function drawMinimap() {
  const mm = document.getElementById('minimap');
  const ctx = mm.getContext('2d');
  const W = mm.width, H = mm.height, R = W / 2;
  const SCALE = 0.55;

  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.beginPath(); ctx.arc(R, R, R, 0, Math.PI * 2); ctx.clip();

  // Background
  ctx.fillStyle = '#1a2a1a';
  ctx.fillRect(0, 0, W, H);

  // Roads
  ctx.fillStyle = '#3a3a3a';
  [[0, -155, 14, 220], [0, 0, 10, 120], [-80, 20, 180, 10], [0, 50, 10, 200], [60, -60, 180, 10]].forEach(([x, z, w, d]) => {
    const sx = R + (x - player.pos.x) * SCALE;
    const sz = R + (z - player.pos.z) * SCALE;
    ctx.fillRect(sx - w * SCALE / 2, sz - d * SCALE / 2, w * SCALE, d * SCALE);
  });

  // Roundabout circle
  ctx.strokeStyle = '#3a3a3a';
  ctx.lineWidth = 5 * SCALE;
  const rsx = R + (0 - player.pos.x) * SCALE;
  const rsz = R + (-20 - player.pos.z) * SCALE;
  ctx.beginPath(); ctx.arc(rsx, rsz, 12 * SCALE, 0, Math.PI * 2); ctx.stroke();

  // Buildings (orange)
  ctx.fillStyle = '#c05010';
  [
    [-20, -60, 60, 30],   // Main Building
    [50, -50, 40, 25],    // Block B
    [-60, -50, 35, 22],   // Block C
    [0, 30, 45, 30],      // Library
    [60, 20, 35, 20],     // Lab Block
    [-65, 20, 30, 20],    // Workshop
    [30, 70, 30, 20],     // Canteen
    [80, 80, 40, 25],     // Boys Hostel
    [80, 115, 40, 25],    // Boys Hostel 2
    [-80, 80, 35, 22],    // Girls Hostel
    [-30, -100, 25, 20],  // Admin Block
    [50, -100, 45, 30],   // Exam Hall (new)
    [-55, -100, 30, 20],  // Placement Cell (new)
    [100, -60, 18, 15],   // Medical Centre (new)
    [100, 20, 30, 25],    // Gymnasium (new)
  ].forEach(([x, z, w, d]) => {
    const sx = R + (x - player.pos.x) * SCALE;
    const sz = R + (z - player.pos.z) * SCALE;
    ctx.fillRect(sx - w * SCALE / 2, sz - d * SCALE / 2, w * SCALE, d * SCALE);
  });

  // Water tank (cyan dot)
  ctx.fillStyle = '#44aaff';
  const wtx = R + (120 - player.pos.x) * SCALE;
  const wtz = R + (-80 - player.pos.z) * SCALE;
  ctx.beginPath(); ctx.arc(wtx, wtz, 4, 0, Math.PI * 2); ctx.fill();

  // Checkpoints
  ctx.fillStyle = '#ffcc00';
  checkpointMeshes.forEach(cm => {
    if (cm.collected) return;
    const sx = R + (cm.pos.x - player.pos.x) * SCALE;
    const sz = R + (cm.pos.z - player.pos.z) * SCALE;
    ctx.beginPath(); ctx.arc(sx, sz, 3, 0, Math.PI * 2); ctx.fill();
  });

  // NPCs
  ctx.fillStyle = '#44ff44';
  npcs.forEach(npc => {
    const sx = R + (npc.mesh.position.x - player.pos.x) * SCALE;
    const sz = R + (npc.mesh.position.z - player.pos.z) * SCALE;
    ctx.beginPath(); ctx.arc(sx, sz, 2, 0, Math.PI * 2); ctx.fill();
  });

  // Vehicles
  vehicles.forEach(v => {
    ctx.fillStyle = v === nearVehicle ? '#00ffff' : '#dddddd';
    const sx = R + (v.pos.x - player.pos.x) * SCALE;
    const sz = R + (v.pos.z - player.pos.z) * SCALE;
    ctx.fillRect(sx - 3, sz - 2, 6, 4);
  });

  // Player arrow
  ctx.save();
  ctx.translate(R, R);
  ctx.rotate(player.yaw);
  ctx.fillStyle = '#ff6600';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -6); ctx.lineTo(5, 5); ctx.lineTo(0, 2); ctx.lineTo(-5, 5);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();

  // Ring overlay
  ctx.strokeStyle = 'rgba(240,165,0,.5)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(R, R, R * 0.95, 0, Math.PI * 2); ctx.stroke();

  ctx.restore();
}

// ─── DAY/NIGHT ───────────────────────────────────────────────────────────────
function updateSky(hour) {
  dayTime = ((hour % 24) + 24) % 24;
  // phi: sun elevation. At hour=6 → horizon (90°), hour=12 → zenith (0°), hour=18 → horizon again.
  // Map 0–24h to a half-circle above horizon so sun stays visible during daytime.
  const sunElevation = Math.sin((dayTime - 6) / 12 * Math.PI); // 0 at 6h, 1 at 12h, 0 at 18h
  const phi = THREE.MathUtils.degToRad(90 - Math.max(2, sunElevation * 88));
  const theta = THREE.MathUtils.degToRad(180);
  sun.setFromSphericalCoords(1, phi, theta);

  if (sky.material && sky.material.uniforms) {
    const u = sky.material.uniforms;
    u.sunPosition.value.copy(sun);
    u.turbidity.value = 10;
    u.rayleigh.value = dayTime < 6 || dayTime > 20 ? 0.5 : 2.5;
    u.mieCoefficient.value = 0.005;
    u.mieDirectionalG.value = 0.8;
  }

  if (window._sunLight) {
    const night = dayTime < 6 || dayTime > 21;
    window._sunLight.intensity = night ? 0.1 : 1.8;
    window._sunLight.position.set(
      Math.sin(phi) * 100,
      Math.cos(phi) * 100,
      60
    );
  }

  if (scene && scene.fog) {
    if (dayTime < 6 || dayTime > 21) {
      scene.fog.color.set(0x020510);
    } else {
      scene.fog.color.set(0x87ceeb);
    }
  }
}

let _dayDir = 1;
function toggleDayNight() {
  updateSky(dayTime + 6 * _dayDir);
  notify(dayTime < 6 || dayTime > 20 ? '🌙 Night time' : '☀ Day time', 2000);
}

// ─── NOTIFICATIONS ───────────────────────────────────────────────────────────
let _notifTimer = null;

function notify(msg, duration = 3000) {
  const wrap = document.getElementById('notifications');
  const el = document.createElement('div');
  el.className = 'notif';
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity .4s';
    setTimeout(() => el.remove(), 450);
  }, duration);
}

function showMsg(msg, duration = 3000) {
  const el = document.getElementById('hud-msg');
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(_notifTimer);
  _notifTimer = setTimeout(() => { el.style.display = 'none'; }, duration);
}

function showBanner(text, color = '#fff') {
  const b = document.getElementById('banner');
  b.textContent = text;
  b.style.color = color;
  b.style.display = 'block';
}

function hideBanner() {
  document.getElementById('banner').style.display = 'none';
}

function addScore(points) {
  player.score += points;
  document.getElementById('score-val').textContent = player.score;
}

// ─── AUDIO (Web Audio API) ────────────────────────────────────────────────────
let audioCtx = null, masterGain = null, musicGain = null;
let musicPlaying = false;
let _birdChirpTimeout = null;

function audioInit() {
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = settings.musicVol;
    masterGain.connect(audioCtx.destination);
    musicGain = audioCtx.createGain();
    musicGain.gain.value = 0.3;
    musicGain.connect(masterGain);
    startAmbience();
  } catch (e) { /* audio unavailable */ }
}

function audioSetVol(v) {
  if (masterGain) masterGain.gain.setTargetAtTime(v, audioCtx.currentTime, 0.3);
}

function startAmbience() {
  if (!audioCtx) return;
  // Wind noise
  const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * 2, audioCtx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = audioCtx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'bandpass'; filter.frequency.value = 300; filter.Q.value = 0.6;
  const g = audioCtx.createGain(); g.gain.value = 0.04;
  src.connect(filter); filter.connect(g); g.connect(musicGain);
  src.start();
  playBeats();
  scheduleBirdChirps();
}

// Bird chirps – short sine tone bursts at 1200–2000 Hz, daytime only
function scheduleBirdChirps() {
  if (!audioCtx) return;
  function chirpLoop() {
    if (dayTime >= 6 && dayTime <= 20) {
      playBirdChirp();
    }
    _birdChirpTimeout = setTimeout(chirpLoop, 2000 + Math.random() * 4000);
  }
  _birdChirpTimeout = setTimeout(chirpLoop, 1500);
}

function playBirdChirp() {
  if (!audioCtx) return;
  const t = audioCtx.currentTime + 0.01;
  const chirpCount = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < chirpCount; i++) {
    const freq = 1200 + Math.random() * 800;
    tone('sine', freq, t + i * 0.12, 0.005, 0.07, 0.08);
  }
}

function playBeats() {
  if (!audioCtx) return;
  const BPM = 108;
  const beatLen = 60 / BPM;
  const startT = audioCtx.currentTime + 0.1;
  const BARS = 32;

  for (let i = 0; i < BARS * 4; i++) {
    const t = startT + i * beatLen;
    const beat = i % 4;
    if (beat === 0 || beat === 2) tone('sine', 80, t, 0.002, 0.2, 0.7, 0, 30);
    noiseBlip(t + (beat === 1 ? 0 : beat === 3 ? 0 : -1), 0.04, 0.12, 8000);
    if (beat === 1 || beat === 3) {
      tone('triangle', 220, t, 0.003, 0.1, 0.4);
      noiseBlip(t, 0.08, 0.3, 2000);
    }
    if (beat === 0) {
      const notes = [65.41, 65.41, 73.42, 65.41];
      tone('sawtooth', notes[Math.floor(i / 4) % notes.length], t, 0.01, 0.35, 0.3, 300);
    }
  }
  setTimeout(playBeats, BARS * 4 * beatLen * 1000 - 200);
}

function tone(type, f, t, a, d, pk, lpFreq = 0, f2 = 0) {
  if (!audioCtx) return;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d);
  let out = o;
  if (lpFreq) {
    const fl = audioCtx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lpFreq;
    o.connect(fl); out = fl;
  }
  out.connect(g); g.connect(musicGain);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(pk, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  o.start(t); o.stop(t + a + d + 0.05);
}

function noiseBlip(t, d, pk, freq) {
  if (!audioCtx || t < 0) return;
  const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * d, audioCtx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = audioCtx.createBufferSource();
  src.buffer = buf;
  const fl = audioCtx.createBiquadFilter(); fl.type = 'highpass'; fl.frequency.value = freq;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(pk, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(fl); fl.connect(g); g.connect(musicGain);
  src.start(t); src.stop(t + d + 0.05);
}

function sfx(name) {
  if (!audioCtx) return;
  const t = audioCtx.currentTime + 0.01;
  if (name === 'complete') {
    [0, 0.18, 0.36, 0.54].forEach((d, i) => {
      tone('square', [392, 494, 587, 784][i], t + d, 0.005, 0.25, 0.3, 1800);
    });
  }
  if (name === 'engine_start') {
    tone('sawtooth', 80, t, 0.05, 0.4, 0.4, 400, 160);
    tone('sawtooth', 100, t + 0.3, 0.02, 0.3, 0.2, 500, 180);
  }
  if (name === 'footstep') {
    noiseBlip(t, 0.06, 0.2, 400);
  }
}

// ─── RENDER LOOP ─────────────────────────────────────────────────────────────
function launchGame() {
  document.getElementById('screen-loading').style.display = 'none';
  document.getElementById('screen-game').style.display = 'block';
  // Force a resize now that the canvas container is visible.
  onResize();
  gameRunning = true;
  clock.start();
  renderer.setAnimationLoop(renderLoop);
  notify('Welcome to KIT Kanpur! Press Esc to pause.', 5000);
  notify('Click the game to enable mouse look.', 4000);
}

function renderLoop() {
  if (gameDestroyed) return;
  const dt = Math.min(clock.getDelta(), 0.05);
  update(dt);
  renderer.render(scene, camera);
}

// ─── RESIZE ───────────────────────────────────────────────────────────────────
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

// ─── GLOBAL CONTROLS (exposed to index.html) ─────────────────────────────────
window._gameCtrl = {
  resume() {
    gamePaused = false;
    document.getElementById('pause-overlay').style.display = 'none';
    canvas.requestPointerLock();
  },
  restart() {
    document.getElementById('pause-overlay').style.display = 'none';
    player.pos.set(0, 0, -145);
    player.vel.set(0, 0, 0);
    player.hp = 100; player.stamina = 100; player.score = 0;
    player.inVehicle = null; player.mesh.visible = true;
    player.mesh.position.copy(player.pos);
    vehicles.forEach(v => { v.occupied = false; v.speed = 0; });
    MISSIONS.forEach(m => { m.complete = false; if (m.collected !== undefined) m.collected = 0; if (m.visited !== undefined) m.visited = 0; });
    clearCheckpointMeshes();
    activateMission(0);
    addScore(-player.score);
    document.getElementById('score-val').textContent = '0';
    gamePaused = false;
    canvas.requestPointerLock();
  },
  destroy() {
    gameDestroyed = true;
    gameRunning = false;
    renderer.setAnimationLoop(null);
    if (_birdChirpTimeout) clearTimeout(_birdChirpTimeout);
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }
};
