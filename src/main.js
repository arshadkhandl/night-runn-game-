
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createWorld } from "./world.js";
import { createCar, updateCar, resetCarState } from "./car.js";
import { createTraffic, updateTraffic } from "./traffic.js";
import { createRace, TRACKS } from "./race.js";
import { createMinimap } from "./minimap.js";
import { unlockAudio, updateAudio, setSound, beep } from "./audio.js";
import "./style.css";

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101b2b);
scene.fog = new THREE.FogExp2(0x101b2b, 0.0018);

const camera = new THREE.PerspectiveCamera(
  65,
  window.innerWidth / window.innerHeight,
  0.1,
  1200
);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: "high-performance"
});

renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const app = document.getElementById("app");

if (!app) {
  throw new Error('Element with id "app" was not found.');
}

app.prepend(renderer.domElement);

// Soft reflections so paint and glass read well at night.
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.18;

scene.add(new THREE.HemisphereLight(0xa9caff, 0x26301f, 1.1));

const sun = new THREE.DirectionalLight(0xffe0b0, 2.1);
sun.position.set(-80, 120, -60);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -60;
sun.shadow.camera.right = 60;
sun.shadow.camera.top = 60;
sun.shadow.camera.bottom = -60;
sun.shadow.camera.far = 400;
scene.add(sun, sun.target);

const world = createWorld(scene);
const car = createCar(scene);
const traffic = createTraffic(scene, world.roads);
const race = createRace(scene);
const drawMinimap = createMinimap(document.getElementById("minimap"), world.roads);

const headlight = new THREE.SpotLight(
  0xd9efff,
  90,
  100,
  Math.PI / 7,
  0.45,
  1.5
);

const headlightTarget = new THREE.Object3D();
scene.add(headlight, headlightTarget);
headlight.target = headlightTarget;

const input = {
  gas: false,
  brake: false,
  left: false,
  right: false,
  steer: 0,
  drift: false,
  nitro: false
};

const defaultKeys = {
  gas: "w",
  brake: "s",
  left: "a",
  right: "d",
  drift: " ",
  nitro: "shift",
  reset: "r"
};

const settingsDefaults = {
  cameraSensitivity: 1,
  steeringSensitivity: 1,
  steeringMode: "wheel",
  cameraMode: "follow",
  controlSize: 100,
  sound: true,
  quality: "high",
  color: "#087dbb",
  keys: { ...defaultKeys }
};

const SETTINGS_KEY = "nightrun-settings";
const layoutKey = "nightrun-control-layout";

function loadSettings() {
  try {
    const saved = JSON.parse(
      localStorage.getItem(SETTINGS_KEY) || "{}"
    );

    return {
      ...settingsDefaults,
      ...saved,
      keys: {
        ...defaultKeys,
        ...(saved.keys || {})
      }
    };
  } catch {
    return {
      ...settingsDefaults,
      keys: { ...defaultKeys }
    };
  }
}

let settings = loadSettings();

let cameraYaw = 0;
let cameraPitch = 0.22;
let cameraDistance = 8;

let cameraDragging = false;
let lastPointerX = 0;
let lastPointerY = 0;

let dayTime = 0.27;
let toastTimer;

let editMode = false;
let waitingForKey = null;

let tiltNeutral = 0;
let tiltValue = 0;
let tiltAvailable = false;
let tiltListenerEnabled = false;

let lastHUDUpdate = 0;

const clock = new THREE.Clock();

let inMenu = true;
let shake = 0;
let driftPoints = 0;
let driftGrace = 0;
let telemetry = { boosting: false, slip: 0 };

const $ = id => document.getElementById(id);
const BEST_KEY = "nightrun-best";

function loadBest() {
  try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; }
  catch { return {}; }
}
const best = loadBest();
best.score ||= 0;

function saveBest() {
  try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch {}
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {}
}

function toast(message) {
  const el = document.getElementById("toast");
  if (!el) return;

  el.textContent = message;
  el.classList.add("show");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    el.classList.remove("show");
  }, 2200);
}

// ------------------------------
// MOBILE BUTTON CONTROLS
// ------------------------------

function bindHold(id, property) {
  const button = document.getElementById(id);
  if (!button) return;

  const start = event => {
    if (editMode) return;

    event.preventDefault();
    unlockAudio();

    input[property] = true;
    button.classList.add("pressed");

    try {
      button.setPointerCapture(event.pointerId);
    } catch {}
  };

  const stop = () => {
    input[property] = false;
    button.classList.remove("pressed");
  };

  button.addEventListener("pointerdown", start);
  button.addEventListener("pointerup", stop);
  button.addEventListener("pointercancel", stop);
  button.addEventListener("lostpointercapture", stop);

  window.addEventListener("blur", stop);
}

bindHold("gas-btn", "gas");
bindHold("brake-btn", "brake");
bindHold("drift-btn", "drift");
bindHold("nitro-btn", "nitro");
bindHold("left-btn", "left");
bindHold("right-btn", "right");

// ------------------------------
// STEERING WHEEL
// ------------------------------

const steeringWheel = document.getElementById("steering-wheel");

let wheelPointer = null;
let wheelCenter = null;
let wheelStartAngle = 0;
let wheelAngle = 0;

function getPointerAngle(event) {
  if (!wheelCenter) return 0;

  return Math.atan2(
    event.clientY - wheelCenter.y,
    event.clientX - wheelCenter.x
  );
}

function updateWheel(event) {
  if (!wheelCenter) return;

  const currentAngle = getPointerAngle(event);

  let difference = currentAngle - wheelStartAngle;

  // Keep the angle between -PI and +PI.
  difference = Math.atan2(
    Math.sin(difference),
    Math.cos(difference)
  );

  // Positive = RIGHT, negative = LEFT.
  wheelAngle = THREE.MathUtils.clamp(
    difference * 1.5 * settings.steeringSensitivity,
    -1,
    1
  );

  steeringWheel.style.transform =
    `rotate(${wheelAngle * 105}deg)`;
}

function resetWheel() {
  wheelPointer = null;
  wheelCenter = null;
  wheelAngle = 0;
  input.steer = 0;

  if (steeringWheel) {
    steeringWheel.style.transform = "rotate(0deg)";
  }
}

if (steeringWheel) {
  steeringWheel.addEventListener("pointerdown", event => {
    if (editMode || settings.steeringMode !== "wheel") return;

    event.preventDefault();

    wheelPointer = event.pointerId;

    const rect = steeringWheel.getBoundingClientRect();

    wheelCenter = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2
    };

    wheelStartAngle = getPointerAngle(event);
    wheelAngle = 0;
    input.steer = 0;

    try {
      steeringWheel.setPointerCapture(event.pointerId);
    } catch {}
  });

  steeringWheel.addEventListener("pointermove", event => {
    if (event.pointerId !== wheelPointer) return;
    updateWheel(event);
  });

  function releaseWheel(event) {
    if (event.pointerId !== wheelPointer) return;
    resetWheel();
  }

  steeringWheel.addEventListener("pointerup", releaseWheel);
  steeringWheel.addEventListener("pointercancel", releaseWheel);
  steeringWheel.addEventListener("lostpointercapture", releaseWheel);
}

// ------------------------------
// STEERING INPUT
// ------------------------------

function updateSteering() {
  const sensitivity = THREE.MathUtils.clamp(
    Number(settings.steeringSensitivity) || 1, 0.1, 3
  );

  // Keyboard and on-screen arrows take priority. Sensitivity changes how fast
  // the car answers, so full lock stays reachable.
  const digital = (input.right ? 1 : 0) - (input.left ? 1 : 0);

  if (digital !== 0) {
    input.steer = THREE.MathUtils.clamp(digital * (0.4 + 0.6 * sensitivity), -1, 1);
  } else if (settings.steeringMode === "wheel") {
    input.steer = wheelPointer !== null ? wheelAngle : 0;
  } else if (settings.steeringMode === "tilt" && tiltAvailable) {
    input.steer = THREE.MathUtils.clamp(
      (tiltValue - tiltNeutral) * 0.045 * sensitivity, -1, 1
    );
  } else {
    input.steer = 0;
  }
}

// ------------------------------
// PHONE TILT
// ------------------------------

function handleOrientation(event) {
  if (event.gamma == null) return;

  // In landscape the steering axis moves from gamma to beta.
  const angle = screen.orientation?.angle ?? window.orientation ?? 0;
  tiltValue =
    angle === 90 ? event.beta :
    angle === 270 || angle === -90 ? -event.beta :
    event.gamma;
  tiltAvailable = true;
}

async function enableTilt() {
  if (typeof DeviceOrientationEvent === "undefined") {
    toast("Tilt steering is not supported on this device");
    return;
  }

  if (typeof DeviceOrientationEvent.requestPermission === "function") {
    try {
      const permission =
        await DeviceOrientationEvent.requestPermission();

      if (permission !== "granted") {
        toast("Motion permission was not granted");
        return;
      }
    } catch {
      toast("Could not enable motion controls");
      return;
    }
  }

  if (!tiltListenerEnabled) {
    window.addEventListener(
      "deviceorientation",
      handleOrientation
    );

    tiltListenerEnabled = true;
  }

  toast("Tilt enabled. Hold your phone straight and calibrate.");
}

function calibrateTilt() {
  if (!tiltAvailable) {
    toast("Enable tilt and move your phone first");
    return;
  }

  tiltNeutral = tiltValue;
  toast("Tilt steering calibrated");
}

// ------------------------------
// KEYBOARD CONTROLS
// ------------------------------

const arrowActions = {
  arrowup: "gas",
  arrowdown: "brake",
  arrowleft: "left",
  arrowright: "right"
};

function keyAction(key) {
  const normalized = key.toLowerCase();
  if (arrowActions[normalized]) return arrowActions[normalized];

  for (const [action, boundKey] of Object.entries(settings.keys)) {
    if (boundKey === normalized) return action;
  }
  return null;
}

window.addEventListener("keydown", event => {
  if (waitingForKey) {
    event.preventDefault();
    if (event.key !== "Escape") {
      settings.keys[waitingForKey] = event.key.toLowerCase();
    }
    waitingForKey = null;
    renderKeyBindings();
    saveSettings();
    return;
  }

  const key = event.key.toLowerCase();

  if (key === "escape") {
    if ($("settings-panel").classList.contains("open")) closeSettings();
    else showMenu();
    return;
  }

  // Let menus and settings keep normal keyboard behaviour.
  if (inMenu || $("settings-panel").classList.contains("open")) return;

  if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
    event.preventDefault();
  }

  unlockAudio();

  const action = keyAction(key);
  if (action === "reset") {
    if (!event.repeat) resetToRoad();
  } else if (action && action in input) {
    input[action] = true;
  }

  if (key === "c" && !event.repeat) toggleCamera();
});

window.addEventListener("keyup", event => {
  const action = keyAction(event.key);
  if (action && action in input) input[action] = false;
});

function releaseAll() {
  input.gas = input.brake = input.left = input.right = false;
  input.drift = input.nitro = false;
  input.steer = 0;
  resetWheel();
}

window.addEventListener("blur", releaseAll);

function toggleCamera() {
  settings.cameraMode = settings.cameraMode === "follow" ? "free" : "follow";
  $("camera-mode").value = settings.cameraMode;
  toast(settings.cameraMode === "free" ? "FREE LOOK CAMERA" : "FOLLOW CAMERA");
}

// Puts the car back on the nearest road, pointing along it.
function resetToRoad() {
  const snap = v => THREE.MathUtils.clamp(Math.round(v / 80) * 80, -400, 400);
  const { x, z } = car.position;
  const heading = car.userData.heading;
  const nitro = car.userData.nitro;

  if (Math.abs(x - snap(x)) < Math.abs(z - snap(z))) {
    resetCarState(car, snap(x), THREE.MathUtils.clamp(z, -410, 410),
      Math.cos(heading) >= 0 ? 0 : Math.PI);
  } else {
    resetCarState(car, THREE.MathUtils.clamp(x, -410, 410), snap(z),
      Math.sin(heading) >= 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  car.userData.nitro = nitro;
  toast("CAR RESET");
}

// ------------------------------
// CAMERA CONTROLS
// ------------------------------

const canvas = renderer.domElement;

canvas.addEventListener("pointerdown", event => {
  if (editMode || event.target !== canvas) return;

  cameraDragging = true;

  lastPointerX = event.clientX;
  lastPointerY = event.clientY;

  try {
    canvas.setPointerCapture(event.pointerId);
  } catch {}
});

canvas.addEventListener("pointermove", event => {
  if (!cameraDragging) return;

  const dx = event.clientX - lastPointerX;
  const dy = event.clientY - lastPointerY;

  lastPointerX = event.clientX;
  lastPointerY = event.clientY;

  cameraYaw -=
    dx * 0.005 * settings.cameraSensitivity;

  cameraPitch = THREE.MathUtils.clamp(
    cameraPitch + dy * 0.004 * settings.cameraSensitivity,
    -0.15,
    1.05
  );
});

function stopCameraDrag() {
  cameraDragging = false;
}

canvas.addEventListener("pointerup", stopCameraDrag);
canvas.addEventListener("pointercancel", stopCameraDrag);
canvas.addEventListener("lostpointercapture", stopCameraDrag);

canvas.addEventListener("wheel", event => {
  cameraDistance = THREE.MathUtils.clamp(
    cameraDistance + event.deltaY * 0.01,
    4,
    16
  );
}, { passive: true });

function resetCamera() {
  cameraYaw = 0;
  cameraPitch = 0.22;
  cameraDistance = 8;
}

function updateCamera(dt) {
  const d = car.userData;
  const yaw = d.heading + cameraYaw;
  const pace = Math.min(Math.abs(d.speed) / 55, 1);
  // Pull the camera back on tall phone screens.
  const distance = cameraDistance * (camera.aspect < 0.8 ? 1.55 : 1);
  const horizontal = Math.cos(cameraPitch) * distance;

  const target = car.position.clone().add(new THREE.Vector3(0, 1.2, 0));
  const wanted = target.clone().add(new THREE.Vector3(
    -Math.sin(yaw) * horizontal,
    1.6 + Math.sin(cameraPitch) * distance,
    -Math.cos(yaw) * horizontal
  ));

  // Stiffer follow at speed so the car never runs away from the camera.
  camera.position.lerp(wanted, 1 - Math.exp(-(9 + pace * 8) * dt));

  if (shake > 0.01) {
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
    shake *= Math.exp(-9 * dt);
  }

  const fov = 62 + pace * 14 + (telemetry.boosting ? 8 : 0);
  camera.fov = THREE.MathUtils.damp(camera.fov, fov, 5, dt);
  camera.updateProjectionMatrix();
  camera.lookAt(target);
}

// ------------------------------
// DAY AND NIGHT
// ------------------------------

function updateDayNight(dt) {
  dayTime = (dayTime + dt * 0.002) % 1;

  const daylight = Math.max(
    0,
    Math.sin(dayTime * Math.PI * 2 - Math.PI / 2)
  );

  const night = 1 - daylight;

  sun.intensity = 0.2 + daylight * 2.1;

  scene.background.setRGB(
    0.015 + daylight * 0.35,
    0.025 + daylight * 0.48,
    0.07 + daylight * 0.65
  );

  scene.fog.color.copy(scene.background);

  headlight.intensity = 20 + night * 150;
  world.setNight(night);

  sun.position.set(car.position.x - 35, 140, car.position.z - 20);
  sun.target.position.copy(car.position);

  const label = document.getElementById("time-label");

  if (label) {
    label.textContent =
      daylight > 0.6
        ? "DAY"
        : daylight > 0.2
          ? "EVENING"
          : "NIGHT";
  }
}

// ------------------------------
// HEADLIGHTS
// ------------------------------

function updateHeadlights() {
  const forward = new THREE.Vector3(
    Math.sin(car.userData.heading),
    0,
    Math.cos(car.userData.heading)
  );

  // Sit at the nose so the beam does not light up the roof.
  headlight.position
    .copy(car.position)
    .addScaledVector(forward, 2.4)
    .add(new THREE.Vector3(0, 1.2, 0));

  headlightTarget.position
    .copy(car.position)
    .add(forward.multiplyScalar(25));
}

// ------------------------------
// HUD
// ------------------------------

const formatTime = t =>
  `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;

function updateHUD() {
  const d = car.userData;
  const speed = Math.round(Math.abs(d.speed) * 3.6);

  $("speed").textContent = speed;
  $("gear").textContent =
    d.speed < -0.5 ? "R" : speed < 2 ? "N" : Math.min(6, 1 + Math.floor(speed / 34));
  $("nitro-fill").style.width = `${d.nitro}%`;
  $("nitro-value").textContent = `${Math.round(d.nitro)}%`;
  $("drive-state").textContent =
    telemetry.boosting ? "NITRO ACTIVE" :
    telemetry.slip > 5 ? "DRIFTING" :
    race.state.track ? "RACING" : "FREE ROAM";

  const s = race.state;
  if (s.track) {
    const total = s.points.length - 1;
    const ahead = s.next > s.rivalNext ||
      (s.next === s.rivalNext && remaining(car, s.next) < remaining(race.rival, s.rivalNext));
    $("race-time").textContent = formatTime(s.time);
    $("race-info").textContent =
      `CHECKPOINT ${Math.min(s.next - 1, total)}/${total}  •  ${ahead ? "1ST" : "2ND"}`;
  }

  drawMinimap(car, traffic, race);
}

function remaining(vehicle, index) {
  const p = race.state.points[index];
  return p ? Math.hypot(p.x - vehicle.position.x, p.z - vehicle.position.z) : 0;
}

// ------------------------------
// SCORE, DRIFT AND RACE EVENTS
// ------------------------------

function addScore(points) {
  best.run = (best.run || 0) + points;
  if (best.run > best.score) best.score = best.run;
  $("score").textContent = best.run;
}

function updateDrift(dt, impact) {
  const label = $("drift-score");

  if (impact > 8) {
    if (driftPoints > 50) toast("DRIFT LOST");
    driftPoints = 0;
  }

  if (telemetry.slip > 5 && Math.abs(car.userData.speed) > 10) {
    driftPoints += telemetry.slip * dt * 12;
    driftGrace = 0.6;
  } else if (driftGrace > 0) {
    driftGrace -= dt;
  } else if (driftPoints > 0) {
    if (driftPoints > 50) {
      const earned = Math.round(driftPoints);
      addScore(earned);
      car.userData.nitro = Math.min(100, car.userData.nitro + earned / 15);
      toast(`DRIFT +${earned}`);
      saveBest();
    }
    driftPoints = 0;
  }

  label.textContent = driftPoints > 50 ? `DRIFT ${Math.round(driftPoints)}` : "";
}

function banner(text, ms = 800) {
  const el = $("banner");
  el.textContent = text;
  clearTimeout(banner.timer);
  banner.timer = setTimeout(() => (el.textContent = ""), ms);
}

function raceEvent(event) {
  if (event === "count") {
    banner(String(Math.ceil(race.state.countdown - 0.5)));
    beep(440, 0.2);
  } else if (event === "go") {
    banner("GO!");
    beep(880, 0.45);
  } else if (event === "checkpoint") {
    car.userData.nitro = Math.min(100, car.userData.nitro + 18);
    beep(1100, 0.18, "triangle", 0.25);
    toast(`CHECKPOINT  ${formatTime(race.state.time)}`);
  } else if (event === "finish") {
    finishRace();
  }
}

function finishRace() {
  const s = race.state;
  const won = s.rivalTime === null;
  const previous = best[s.track.id];
  const record = !previous || s.time < previous;
  if (record) best[s.track.id] = s.time;
  addScore(won ? 2000 : 500);
  saveBest();

  [660, 880, 1320].forEach((f, i) => setTimeout(() => beep(f, 0.3, "triangle", 0.25), i * 160));

  $("result-title").textContent = won ? "YOU WIN" : "RIVAL WINS";
  $("result-time").textContent = formatTime(s.time);
  $("result-best").textContent = record ? "NEW BEST TIME" : `BEST ${formatTime(previous)}`;
  releaseAll();
  $("result").classList.add("open");
}

// ------------------------------
// MENU
// ------------------------------

function renderMenu() {
  $("track-list").innerHTML = TRACKS.map(t => `
    <button class="track" data-track="${t.id}">
      <strong>${t.name}</strong>
      <span>${t.level} • ${best[t.id] ? "Best " + formatTime(best[t.id]) : "No time yet"}</span>
    </button>`).join("");
  $("best-score").textContent = best.score;
  document.querySelectorAll(".swatch").forEach(b =>
    b.classList.toggle("selected", b.dataset.color === settings.color));
  car.userData.bodyPaint.color.set(settings.color);
}

function showMenu() {
  inMenu = true;
  releaseAll();
  race.stop();
  renderMenu();
  $("menu").classList.add("open");
  $("result").classList.remove("open");
  $("race-panel").hidden = true;
  $("banner").textContent = "";
}

function play(trackId) {
  unlockAudio();
  inMenu = false;
  releaseAll();
  $("menu").classList.remove("open");
  $("result").classList.remove("open");
  document.activeElement?.blur();
  resetCamera();
  best.run = 0;
  addScore(0);
  driftPoints = 0;

  const track = TRACKS.find(t => t.id === trackId);
  $("race-panel").hidden = !track;

  if (track) {
    race.start(track, car);
    $("race-time").textContent = "0:00.00";
    banner("READY");
  } else {
    race.stop();
    resetCarState(car, 0, -30, 0);
  }
  camera.position.set(
    car.position.x - Math.sin(car.userData.heading) * 9,
    5,
    car.position.z - Math.cos(car.userData.heading) * 9
  );
}

$("track-list").addEventListener("click", e => {
  const button = e.target.closest(".track");
  if (button) play(button.dataset.track);
});
$("free-roam").addEventListener("click", () => play(null));
$("retry").addEventListener("click", () => play(race.state.track.id));
$("to-menu").addEventListener("click", showMenu);
$("menu-open").addEventListener("click", showMenu);
$("camera-btn").addEventListener("click", toggleCamera);
$("reset-car").addEventListener("click", resetToRoad);

document.querySelectorAll(".swatch").forEach(button => {
  button.addEventListener("click", () => {
    settings.color = button.dataset.color;
    saveSettings();
    renderMenu();
  });
});

// ------------------------------
// SETTINGS PANEL
// ------------------------------

function openSettings() {
  releaseAll();
  document.getElementById("settings-panel")?.classList.add("open");
  cameraDragging = false;
}

function closeSettings() {
  document.getElementById("settings-panel")?.classList.remove("open");
}

document.getElementById("settings-open")?.addEventListener(
  "click",
  openSettings
);

document.getElementById("settings-close")?.addEventListener(
  "click",
  closeSettings
);

document.getElementById("settings-save")?.addEventListener(
  "click",
  () => {
    saveSettings();
    closeSettings();
    toast("Settings saved");
  }
);

document.getElementById("camera-sensitivity")?.addEventListener(
  "input",
  event => {
    settings.cameraSensitivity =
      Number(event.target.value);

    const value = document.getElementById(
      "camera-sensitivity-value"
    );

    if (value) {
      value.textContent =
        settings.cameraSensitivity.toFixed(1);
    }
  }
);

document.getElementById("steering-sensitivity")?.addEventListener(
  "input",
  event => {
    settings.steeringSensitivity =
      Number(event.target.value);

    const value = document.getElementById(
      "steering-sensitivity-value"
    );

    if (value) {
      value.textContent =
        settings.steeringSensitivity.toFixed(1);
    }
  }
);

document.getElementById("steering-mode")?.addEventListener(
  "change",
  event => {
    settings.steeringMode = event.target.value;

    resetWheel();
    applySteeringMode();

    if (settings.steeringMode === "tilt") {
      enableTilt();
    }

    toast(`Steering: ${settings.steeringMode}`);
  }
);

document.getElementById("camera-mode")?.addEventListener(
  "change",
  event => {
    settings.cameraMode = event.target.value;
  }
);

document.getElementById("camera-reset")?.addEventListener(
  "click",
  resetCamera
);

document.getElementById("tilt-calibrate")?.addEventListener(
  "click",
  calibrateTilt
);

function applySteeringMode() {
  $("mobile-controls").classList.toggle("buttons-mode", settings.steeringMode === "buttons");
  $("steering-label").textContent = settings.steeringMode === "tilt" ? "TILT PHONE" : "STEERING";
}

function applyQuality() {
  const high = settings.quality === "high";
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, high ? 1.5 : 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
  sun.castShadow = high;
}

$("quality").addEventListener("change", e => {
  settings.quality = e.target.value;
  applyQuality();
});

$("sound").addEventListener("change", e => {
  settings.sound = e.target.value === "on";
  setSound(settings.sound);
});

// ------------------------------
// KEY REMAPPING
// ------------------------------

function renderKeyBindings() {
  document.querySelectorAll(".key-bind").forEach(button => {
    const action = button.dataset.action;
    const key = settings.keys[action];

    button.textContent =
      key === " "
        ? "SPACE"
        : String(key || "").toUpperCase();
  });
}

document.querySelectorAll(".key-bind").forEach(button => {
  button.addEventListener("click", () => {
    waitingForKey = button.dataset.action;
    button.textContent = "PRESS KEY";
  });
});

// ------------------------------
// CONTROL SIZE
// ------------------------------

// Position and size use CSS "translate" and "scale" so they never clash with
// the pressed-button transform.
let layout = {};

function applyControlSize() {
  document.querySelectorAll(".custom-control").forEach(element => {
    const pos = layout[element.id] || {};
    element.style.translate = `${pos.x || 0}px ${pos.y || 0}px`;
    element.style.scale = (settings.controlSize / 100) * (pos.s || 1);
  });
}

function loadSettingsUI() {
  const cameraSensitivity =
    document.getElementById("camera-sensitivity");

  const cameraSensitivityValue =
    document.getElementById("camera-sensitivity-value");

  const steeringSensitivity =
    document.getElementById("steering-sensitivity");

  const steeringSensitivityValue =
    document.getElementById("steering-sensitivity-value");

  const steeringMode =
    document.getElementById("steering-mode");

  const cameraMode =
    document.getElementById("camera-mode");

  const controlSize =
    document.getElementById("control-size");

  const controlSizeValue =
    document.getElementById("control-size-value");

  if (cameraSensitivity) {
    cameraSensitivity.value = settings.cameraSensitivity;
  }

  if (cameraSensitivityValue) {
    cameraSensitivityValue.textContent =
      Number(settings.cameraSensitivity).toFixed(1);
  }

  if (steeringSensitivity) {
    steeringSensitivity.value = settings.steeringSensitivity;
  }

  if (steeringSensitivityValue) {
    steeringSensitivityValue.textContent =
      Number(settings.steeringSensitivity).toFixed(1);
  }

  if (steeringMode) {
    steeringMode.value = settings.steeringMode;
  }

  if (cameraMode) {
    cameraMode.value = settings.cameraMode;
  }

  if (controlSize) {
    controlSize.value = settings.controlSize;
  }

  if (controlSizeValue) {
    controlSizeValue.textContent =
      `${settings.controlSize}%`;
  }

  $("quality").value = settings.quality;
  $("sound").value = settings.sound ? "on" : "off";
  setSound(settings.sound);
  applyQuality();
  applySteeringMode();
  applyControlSize();
  renderKeyBindings();
}

document.getElementById("control-size")?.addEventListener(
  "input",
  event => {
    settings.controlSize = Number(event.target.value);

    const value = document.getElementById(
      "control-size-value"
    );

    if (value) {
      value.textContent = `${settings.controlSize}%`;
    }

    applyControlSize();
  }
);

// ------------------------------
// CUSTOM CONTROL LAYOUT
// ------------------------------

function loadControlLayout() {
  try {
    layout = JSON.parse(localStorage.getItem(layoutKey)) || {};
  } catch {}
  applyControlSize();
}

function saveControlLayout() {
  try { localStorage.setItem(layoutKey, JSON.stringify(layout)); } catch {}
}

function enableControlEditing(enabled) {
  editMode = enabled;
  releaseAll();
  $("mobile-controls").classList.toggle("editing", enabled);
  $("edit-hint").classList.toggle("active", enabled);
  cameraDragging = false;
}

$("edit-controls").addEventListener("click", () => {
  closeSettings();
  if (inMenu) play(null);
  enableControlEditing(true);
});

$("finish-edit").addEventListener("click", () => {
  saveControlLayout();
  enableControlEditing(false);
  toast("Control layout saved");
});

$("reset-controls").addEventListener("click", () => {
  layout = {};
  saveControlLayout();
  applyControlSize();
  toast("Control positions reset");
});

// Drag to move; drag from the bottom-right corner to resize.
document.querySelectorAll(".custom-control").forEach(element => {
  let drag = null;

  element.addEventListener("pointerdown", event => {
    if (!editMode) return;
    event.preventDefault();
    const rect = element.getBoundingClientRect();
    const pos = (layout[element.id] ||= { x: 0, y: 0, s: 1 });
    drag = {
      startX: event.clientX,
      startY: event.clientY,
      rect,
      pos,
      from: { ...pos },
      resize: event.clientX > rect.right - 27 && event.clientY > rect.bottom - 27
    };
    try { element.setPointerCapture(event.pointerId); } catch {}
  });

  element.addEventListener("pointermove", event => {
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (drag.resize) {
      drag.pos.s = THREE.MathUtils.clamp(
        (drag.from.s || 1) * (1 + (dx + dy) / (drag.rect.width + drag.rect.height)), 0.6, 1.8);
    } else {
      const { rect } = drag;
      drag.pos.x = drag.from.x + THREE.MathUtils.clamp(dx, -rect.left, window.innerWidth - rect.right);
      drag.pos.y = drag.from.y + THREE.MathUtils.clamp(dy, -rect.top, window.innerHeight - rect.bottom);
    }
    applyControlSize();
  });

  const stop = () => {
    drag = null;
    if (editMode) saveControlLayout();
  };
  element.addEventListener("pointerup", stop);
  element.addEventListener("pointercancel", stop);
});

// ------------------------------
// INITIALIZE
// ------------------------------

loadSettingsUI();
loadControlLayout();

// ------------------------------
// GAME LOOP
// ------------------------------

const idle = { steer: 0 };

function animate() {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.04);
  const paused = $("settings-panel").classList.contains("open");

  updateSteering();

  if (!inMenu && settings.cameraMode === "follow" && !cameraDragging) {
    cameraYaw = THREE.MathUtils.damp(cameraYaw, 0, 2.5, dt);
    cameraPitch = THREE.MathUtils.damp(cameraPitch, 0.22, 2.5, dt);
  }

  if (!paused) {
    const frozen = inMenu || editMode || race.state.countdown > 0.5 || race.state.finished;
    if (race.state.track && race.state.countdown > 0.5) {
      telemetry = { boosting: false, slip: 0 };
    } else {
      telemetry = updateCar(car, dt, frozen ? idle : input, world);
    }
    const contact = updateTraffic(traffic, dt, car);
    if (!inMenu && !editMode) raceEvent(race.update(dt, car, performance.now()));

    const impact = Math.max(contact.impact, telemetry.impact || 0);
    if (impact > 5 && !inMenu) {
      shake = Math.min(1.2, impact / 25);
      beep(70, 0.25, "sawtooth", Math.min(0.4, impact / 60));
      navigator.vibrate?.(Math.min(90, impact * 3));
    }
    if (contact.nearMiss && !inMenu) {
      addScore(100);
      car.userData.nitro = Math.min(100, car.userData.nitro + 8);
      toast("NEAR MISS +100");
    }
    if (!inMenu) updateDrift(dt, impact);
    updateDayNight(dt);
  }

  updateAudio(car.userData.speed, input.gas, telemetry.boosting, telemetry.slip, !inMenu && !paused);

  if (inMenu) cameraYaw += dt * 0.25;
  updateCamera(dt);
  updateHeadlights();

  if (performance.now() - lastHUDUpdate > 50) {
    updateHUD();
    lastHUDUpdate = performance.now();
  }

  renderer.render(scene, camera);
}

// ------------------------------
// LOADING SCREEN
// ------------------------------

function finishLoading() {
  const screen = document.getElementById("loading-screen");

  if (!screen) return;

  const bar = document.getElementById("loading-bar");
  const status = document.getElementById("loading-status");

  if (bar) bar.style.width = "100%";
  if (status) status.textContent = "CITY READY";

  setTimeout(() => {
    screen.style.opacity = "0";

    setTimeout(() => {
      screen.remove();
    }, 650);
  }, 400);
}

// ------------------------------
// WINDOW RESIZE
// ------------------------------

window.addEventListener("resize", () => {
  camera.aspect =
    window.innerWidth / window.innerHeight;

  camera.updateProjectionMatrix();

  renderer.setSize(
    window.innerWidth,
    window.innerHeight
  );

  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio, 1.5)
  );
});

showMenu();
finishLoading();
animate();
