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
  renderer.setSize(canvas.clientWidth, canvas.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.8;

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x87ceeb, 50, settings.fogDist);

  camera = new THREE.PerspectiveCamera(70, canvas.clientWidth / canvas.clientHeight, 0.1, 1200);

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

  setLoad(20, 'Laying roads…');
  buildRoads();

  setLoad(35, 'Placing buildings…');
  buildBuildings();

  setLoad(55, 'Adding trees & props…');
  buildTrees();
  buildProps();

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
function addBox(x, y, z, w, h, d, color, shadow = true, label = '') {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshLambertMaterial({ color });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y + h / 2, z);
  if (shadow) { mesh.castShadow = true; mesh.receiveShadow = true; }
  mesh.userData.label = label;
  scene.add(mesh);
  if (h > 0.5) {
    // Add collision box
    const box = new THREE.Box3().setFromObject(mesh);
    colliders.push({ box, mesh });
  }
  return mesh;
}

function addRoof(x, y, z, w, h, d, color) {
  const geo = new THREE.BoxGeometry(w, 0.3, d);
  const mat = new THREE.MeshLambertMaterial({ color });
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

// ─── ROADS ───────────────────────────────────────────────────────────────────
function buildRoads() {
  const rm = new THREE.MeshLambertMaterial({ color: 0x3a3a3a });

  // Main entrance road (south)
  addRoad(0, -180, 10, 300, rm);        // north-south main road
  addRoad(-80, 20, 180, 10, rm);        // east-west road 1
  addRoad(0, 50, 10, 200, rm);          // inner road around buildings
  addRoad(60, -60, 180, 10, rm);        // internal east-west

  // Footpaths / yellow kerb markings
  const pmAll = new THREE.MeshLambertMaterial({ color: 0xd4b800 });
  [[0, -180, 10.5, 300], [0, 50, 10.5, 200]].forEach(([x, z, w, d]) =>
    addRoad(x, z, w, d, pmAll, 0.02));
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
  // ── Main Gate / Entrance ──
  // Gate pillars
  addBox(-8, 0, -155, 3, 8, 3, 0xd4c5a0, true, 'Gate Pillar L');
  addBox(8, 0, -155, 3, 8, 3, 0xd4c5a0, true, 'Gate Pillar R');
  // Gate arch
  addBox(0, 8, -155, 19, 1.5, 3, 0xd4c5a0, false);
  // Gate sign (orange top)
  addBox(0, 10, -155, 18, 0.6, 2.5, 0xe08000, false);
  addBuildingLabel(-155, 'MAIN GATE – KIT KANPUR', 0, 12);

  // Guard post
  addBox(-15, 0, -150, 5, 4, 5, 0xc8b89a, true, 'Security');
  addRoof(-15, 0, -150, 5.5, 4, 5.5, 0x8b6a3e);

  // ── Academic Block A (Main Building) ──
  buildBlock(-20, 0, -60, 60, 20, 30, 0xd4c5a0, 0xe08000, 'Main Building');

  // ── Academic Block B ──
  buildBlock(50, 0, -50, 40, 16, 25, 0xc8b89a, 0xc07020, 'Block B');

  // ── Academic Block C ──
  buildBlock(-60, 0, -50, 35, 14, 22, 0xbcae98, 0xb06818, 'Block C');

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
  // Canteen shade/awning
  addBox(30, 6, 60, 32, 0.4, 8, 0xc84820, false);

  // ── Admin Block / Director's Office ──
  buildBlock(-30, 0, -100, 25, 18, 20, 0xd0c0a0, 0xb84000, 'Admin Block');

  // ── Boys' Hostel ──
  buildBlock(80, 0, 80, 40, 18, 25, 0xa0b8d8, 0x2255aa, 'Boys Hostel');
  buildBlock(80, 0, 115, 40, 18, 25, 0xa0b8d8, 0x2255aa, 'Boys Hostel 2');

  // ── Girls' Hostel ──
  buildBlock(-80, 0, 80, 35, 16, 22, 0xd8a0b8, 0xaa2255, 'Girls Hostel');

  // ── Sports Ground walls ──
  addBox(0, 0, 150, 90, 1.5, 1, 0x888870, false); // north
  addBox(0, 0, 100, 90, 1.5, 1, 0x888870, false); // south
  addBox(-45, 0, 125, 1, 1.5, 50, 0x888870, false); // west
  addBox(45, 0, 125, 1, 1.5, 50, 0x888870, false);  // east
  // Football field grass
  const field = new THREE.Mesh(new THREE.PlaneGeometry(88, 48), new THREE.MeshLambertMaterial({ color: 0x2a8c2a }));
  field.rotation.x = -Math.PI / 2;
  field.position.set(0, 0.02, 125);
  field.receiveShadow = true;
  scene.add(field);

  // ── Parking lot ──
  addBox(-30, 0, -130, 40, 0.1, 25, 0x505050, false);

  // ── Campus boundary wall ──
  buildWall();

  // ── Street lamps ──
  [[-5, -130], [5, -130], [0, -80], [0, -40], [0, 10], [0, 60],
   [40, -60], [-40, -60], [70, 20], [-70, 20],
   [80, 70], [-80, 70]].forEach(([x, z]) => addLamp(x, z));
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
  const pole = addBox(x, 0, z, 0.2, 7, 0.2, 0x555555, false);
  // Head
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.3, 0.6),
    new THREE.MeshLambertMaterial({ color: 0xaaaaaa })
  );
  head.position.set(x, 7.3, z);
  scene.add(head);
  // Point light
  const pl = new THREE.PointLight(0xfff4c0, 0.6, 20);
  pl.position.set(x, 7.5, z);
  scene.add(pl);
}

function buildWall() {
  const wm = new THREE.MeshLambertMaterial({ color: 0xd4c08a });
  const wallH = 3, wallT = 1;
  // South wall (main road goes through gap)
  addBox(-75, 0, -175, 150, wallH, wallT, 0xd4c08a, false);
  addBox(0, 0, -175, 10, wallH + 2, wallT, 0xe08000, false); // gate area
  // North wall
  addBox(0, 0, 175, 300, wallH, wallT, 0xd4c08a, false);
  // East wall
  addBox(150, 0, 0, wallT, wallH, 350, 0xd4c08a, false);
  // West wall
  addBox(-150, 0, 0, wallT, wallH, 350, 0xd4c08a, false);
}

// ─── TREES ───────────────────────────────────────────────────────────────────
function buildTrees() {
  const positions = [
    [15, -100], [-15, -100], [25, -80], [-25, -80],
    [30, -40], [-30, -40], [25, 10], [-25, 10],
    [50, 50], [-50, 50], [65, -80], [-65, -80],
    [100, 0], [-100, 0], [110, -60], [-110, -60],
    [20, 90], [-20, 90], [55, 90], [-55, 90],
    [100, 110], [-100, 110], [5, 165], [-5, 165],
    [40, 160], [-40, 160]
  ];
  positions.forEach(([x, z]) => addTree(x, z));
}

function addTree(x, z) {
  const h = 4 + Math.random() * 3;
  // Trunk
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.3, h, 6),
    new THREE.MeshLambertMaterial({ color: 0x5c3d1e })
  );
  trunk.position.set(x, h / 2, z);
  trunk.castShadow = true;
  scene.add(trunk);
  // Canopy (two overlapping spheres)
  [[0, h + 1.2, 0, 2.5], [0.5, h + 2.2, 0.3, 2]].forEach(([dx, dy, dz, r]) => {
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(r, 7, 5),
      new THREE.MeshLambertMaterial({ color: 0x2d7a2d })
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
  const benchPos = [[10, -70], [-10, -70], [15, 20], [-15, 20], [30, 55], [-30, 55]];
  benchPos.forEach(([x, z]) => addBench(x, z));

  // Dustbins
  [[5, -90], [-5, -90], [25, 30], [-25, 30]].forEach(([x, z]) => {
    addBox(x, 0, z, 0.6, 1.2, 0.6, 0x334433, false);
  });

  // Flag pole
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 15, 6),
    new THREE.MeshLambertMaterial({ color: 0xaaaaaa })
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
  addBox(x, 0, z, 2, 0.8, 0.1, 0x8b6a3e, false);  // back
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

  // Bike
  spawnBike({ x: 10, z: -128, color: 0xff6600, name: 'Bike' });
  spawnBike({ x: -60, z: 15, color: 0x444444, name: 'Bike 2' });
}

function spawnCar({ x, z, color, name }) {
  const group = new THREE.Group();

  // Body
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(4, 1.4, 8),
    new THREE.MeshLambertMaterial({ color })
  );
  body.position.y = 0.9;
  body.castShadow = true;
  group.add(body);

  // Roof (cabin)
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 1.0, 4.5),
    new THREE.MeshLambertMaterial({ color })
  );
  roof.position.set(0, 2.0, -0.3);
  roof.castShadow = true;
  group.add(roof);

  // Windshield
  const wsGeo = new THREE.PlaneGeometry(3.2, 0.9);
  const wsMat = new THREE.MeshLambertMaterial({ color: 0x88ccff, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
  const ws = new THREE.Mesh(wsGeo, wsMat);
  ws.rotation.x = 0.4;
  ws.position.set(0, 2.0, 2.2);
  group.add(ws);

  // Wheels
  const wGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.4, 10);
  const wMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
  [[-2.1, 0.45, 2.5], [2.1, 0.45, 2.5], [-2.1, 0.45, -2.5], [2.1, 0.45, -2.5]].forEach(([wx, wy, wz]) => {
    const wheel = new THREE.Mesh(wGeo, wMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, wy, wz);
    group.add(wheel);
  });

  // Headlights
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

// ─── NPCs ─────────────────────────────────────────────────────────────────────
function spawnNPCs() {
  const configs = [
    { x: 5, z: -90, color: 0x2244cc, name: 'Student' },
    { x: -5, z: -88, color: 0xcc4422, name: 'Student' },
    { x: 10, z: -70, color: 0x44aa44, name: 'Professor' },
    { x: -10, z: -72, color: 0xaa4444, name: 'Student' },
    { x: 20, z: 10, color: 0x4466aa, name: 'Student' },
    { x: -20, z: 15, color: 0xaa6644, name: 'Student' },
    { x: 35, z: 65, color: 0x226688, name: 'Student' },
    { x: -35, z: 65, color: 0x882266, name: 'Student' },
    { x: -15, z: -100, color: 0x888822, name: 'Guard' },
    { x: 15, z: -100, color: 0x888822, name: 'Guard' },
  ];
  configs.forEach(cfg => spawnNPC(cfg));
}

function spawnNPC({ x, z, color, name }) {
  const group = new THREE.Group();

  // Body
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.3, 1.2, 4, 8),
    new THREE.MeshLambertMaterial({ color })
  );
  body.position.y = 1.1;
  body.castShadow = true;
  group.add(body);

  // Head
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
  // Player capsule mesh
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

  // Input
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
    clock.getDelta(); // consume delta while paused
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

  // Rotating flag pole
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
  // Place player beside vehicle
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
let dayTime = 10; // hours 0–24
let dayToggleTimer = 0;

function update(dt) {
  if (!gameRunning || gamePaused) return;

  // Mouse look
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

  // Day/night key T held
  dayToggleTimer -= dt;
}

function updatePlayerMovement(dt) {
  const speed = keys['ShiftLeft'] || keys['ShiftRight'] ? 10 : 4.5;
  player.sprinting = keys['ShiftLeft'] || keys['ShiftRight'];

  // Stamina
  if (player.sprinting && (keys['KeyW'] || keys['KeyS'])) {
    player.stamina = Math.max(0, player.stamina - dt * 20);
  } else {
    player.stamina = Math.min(100, player.stamina + dt * 15);
  }
  const effSpeed = (player.stamina > 10 ? speed : 2) * dt;

  // Direction from yaw
  const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  const move = new THREE.Vector3();

  if (keys['KeyW']) move.addScaledVector(fwd, effSpeed);
  if (keys['KeyS']) move.addScaledVector(fwd, -effSpeed * 0.6);
  if (keys['KeyA']) move.addScaledVector(right, -effSpeed * 0.75);
  if (keys['KeyD']) move.addScaledVector(right, effSpeed * 0.75);

  // Jump
  if (keys['Space'] && player.onGround) {
    player.vel.y = 6;
    player.onGround = false;
  }

  // Gravity
  if (!player.onGround) {
    player.vel.y -= 18 * dt;
  }

  // Apply horizontal
  player.pos.add(move);
  // Apply vertical
  player.pos.y += player.vel.y * dt;

  // Ground clamp
  if (player.pos.y <= 0) {
    player.pos.y = 0;
    player.vel.y = 0;
    player.onGround = true;
  }

  // Bounds clamp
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
      // Simple push-back: move player to nearest edge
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

  // Throttle
  if (keys['KeyW'] || keys['ArrowUp']) {
    v.speed = Math.min(v.maxSpeed, v.speed + v.accel * dt);
  } else if (keys['KeyS'] || keys['ArrowDown']) {
    v.speed = Math.max(-v.maxSpeed * 0.4, v.speed - v.brake * dt);
  } else {
    // Decel
    v.speed *= (1 - 2.5 * dt);
    if (Math.abs(v.speed) < 0.1) v.speed = 0;
  }

  // Steering
  if (Math.abs(v.speed) > 0.2) {
    const steerDir = v.speed > 0 ? 1 : -1;
    if (keys['KeyA'] || keys['ArrowLeft']) v.rot += v.turnRate * dt * steerDir;
    if (keys['KeyD'] || keys['ArrowRight']) v.rot -= v.turnRate * dt * steerDir;
  }

  // Space = handbrake
  if (keys['Space']) v.speed *= (1 - 8 * dt);

  // Move
  v.pos.addScaledVector(fwd, v.speed * dt);
  v.pos.x = Math.max(-145, Math.min(145, v.pos.x));
  v.pos.z = Math.max(-175, Math.min(175, v.pos.z));
  v.mesh.position.copy(v.pos);
  v.mesh.rotation.y = v.rot;

  // Player follows vehicle
  player.pos.copy(v.pos);
  player.yaw = v.rot;

  // Update speed HUD
  document.getElementById('speed-val').textContent = Math.abs(Math.round(v.speed * 3.6));
}

function updateNPCs(dt) {
  npcs.forEach(npc => {
    if (npc.waitTimer > 0) { npc.waitTimer -= dt; return; }
    const dir = npc.target.clone().sub(npc.mesh.position);
    dir.y = 0;
    const dist = dir.length();
    if (dist < 1.5) {
      // Pick new target
      npc.target.set(
        (Math.random() - 0.5) * 100,
        0,
        (Math.random() - 0.5) * 150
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
    // Check each sub-checkpoint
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
  // Third-person: position camera behind and above player
  const dist = 8, heightOff = 4;
  const camX = player.pos.x + Math.sin(player.yaw) * dist;
  const camY = player.pos.y + heightOff;
  const camZ = player.pos.z + Math.cos(player.yaw) * dist;

  camera.position.set(camX, camY, camZ);
  const lookAt = new THREE.Vector3(
    player.pos.x,
    player.pos.y + 1.5,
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
  const SCALE = 0.55; // world units per minimap pixel

  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.beginPath(); ctx.arc(R, R, R, 0, Math.PI * 2); ctx.clip();

  // Background
  ctx.fillStyle = '#1a2a1a';
  ctx.fillRect(0, 0, W, H);

  // Roads (approximate)
  ctx.fillStyle = '#3a3a3a';
  [[0, -180, 10, 300], [0, 50, 10, 200], [-80, 20, 180, 10], [60, -60, 180, 10]].forEach(([x, z, w, d]) => {
    const sx = R + (x - player.pos.x) * SCALE;
    const sz = R + (z - player.pos.z) * SCALE;
    ctx.fillRect(sx - w * SCALE / 2, sz - d * SCALE / 2, w * SCALE, d * SCALE);
  });

  // Buildings (orange)
  ctx.fillStyle = '#c05010';
  [[-20, -60, 60, 30], [50, -50, 40, 25], [-60, -50, 35, 22],
   [0, 30, 45, 30], [60, 20, 35, 20], [-65, 20, 30, 20],
   [30, 70, 30, 20], [80, 80, 40, 25], [80, 115, 40, 25],
   [-80, 80, 35, 22], [-30, -100, 25, 20]].forEach(([x, z, w, d]) => {
    const sx = R + (x - player.pos.x) * SCALE;
    const sz = R + (z - player.pos.z) * SCALE;
    ctx.fillRect(sx - w * SCALE / 2, sz - d * SCALE / 2, w * SCALE, d * SCALE);
  });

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
  const phi = THREE.MathUtils.degToRad(90 - (dayTime / 24) * 360);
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
    window._sunLight.intensity = night ? 0.1 : (dayTime < 12 ? dayTime / 8 : (24 - dayTime) / 6);
    window._sunLight.position.set(
      Math.cos(phi) * 100,
      Math.sin(phi) * 100,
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
    // Kick
    if (beat === 0 || beat === 2) tone('sine', 80, t, 0.002, 0.2, 0.7, 0, 30);
    // Hi-hat
    noiseBlip(t + (beat === 1 ? 0 : beat === 3 ? 0 : -1), 0.04, 0.12, 8000);
    // Snare on 2 & 4
    if (beat === 1 || beat === 3) {
      tone('triangle', 220, t, 0.003, 0.1, 0.4);
      noiseBlip(t, 0.08, 0.3, 2000);
    }
    // Bass synth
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
    // Reset state
    player.pos.set(0, 0, -145);
    player.vel.set(0, 0, 0);
    player.hp = 100; player.stamina = 100; player.score = 0;
    player.inVehicle = null; player.mesh.visible = true;
    player.mesh.position.copy(player.pos);
    vehicles.forEach(v => { v.occupied = false; v.speed = 0; });
    MISSIONS.forEach(m => { m.complete = false; if (m.collected !== undefined) m.collected = 0; if (m.visited !== undefined) m.visited = 0; });
    clearCheckpointMeshes();
    activateMission(0);
    addScore(-player.score); // reset
    document.getElementById('score-val').textContent = '0';
    gamePaused = false;
    canvas.requestPointerLock();
  },
  destroy() {
    gameDestroyed = true;
    gameRunning = false;
    renderer.setAnimationLoop(null);
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }
};
