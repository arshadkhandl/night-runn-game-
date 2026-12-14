
import * as THREE from "three";

const paint = new THREE.MeshStandardMaterial({
  color: 0x087dbb,
  metalness: 0.45,
  roughness: 0.28
});

const darkPaint = new THREE.MeshStandardMaterial({
  color: 0x101820,
  metalness: 0.7,
  roughness: 0.3
});

const glass = new THREE.MeshStandardMaterial({
  color: 0x142b3c,
  metalness: 0.55,
  roughness: 0.12
});

const rubber = new THREE.MeshStandardMaterial({
  color: 0x090b0e,
  roughness: 0.94
});

const treadMaterial = new THREE.MeshStandardMaterial({
  color: 0x171b20,
  roughness: 1
});

const alloy = new THREE.MeshStandardMaterial({
  color: 0xb8c5d0,
  metalness: 0.92,
  roughness: 0.22
});

const blackMetal = new THREE.MeshStandardMaterial({
  color: 0x20262d,
  metalness: 0.75,
  roughness: 0.3
});

const brakeMaterial = new THREE.MeshStandardMaterial({
  color: 0x7a8790,
  metalness: 0.9,
  roughness: 0.45
});

const headlightMaterial = new THREE.MeshStandardMaterial({
  color: 0xeafaff,
  emissive: 0x9bdfff,
  emissiveIntensity: 2.5
});

const tailMaterial = new THREE.MeshStandardMaterial({
  color: 0xff1616,
  emissive: 0xff0000,
  emissiveIntensity: 2
});

const nitroMaterial = new THREE.MeshBasicMaterial({
  color: 0x00cfff,
  transparent: true,
  opacity: 0.8
});

function addMesh(parent, geometry, material, x, y, z, castShadow = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function createWheel(parent, x, z) {
  const pivot = new THREE.Group();
  pivot.position.set(x, 0.48, z);
  parent.add(pivot);

  const wheel = new THREE.Group();
  pivot.add(wheel);

  const tyre = addMesh(
    wheel,
    new THREE.CylinderGeometry(0.43, 0.43, 0.28, 32),
    rubber,
    0, 0, 0
  );
  tyre.rotation.z = Math.PI / 2;

  const rim = addMesh(
    wheel,
    new THREE.CylinderGeometry(0.28, 0.28, 0.295, 24),
    alloy,
    0, 0, 0
  );
  rim.rotation.z = Math.PI / 2;

  const disc = addMesh(
    wheel,
    new THREE.CylinderGeometry(0.22, 0.22, 0.30, 24),
    brakeMaterial,
    0, 0, 0
  );
  disc.rotation.z = Math.PI / 2;

  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 2 / 5;
    const spoke = addMesh(
      wheel,
      new THREE.BoxGeometry(0.32, 0.25, 0.055),
      blackMetal,
      0,
      Math.cos(angle) * 0.12,
      Math.sin(angle) * 0.12
    );
    spoke.rotation.x = angle;
  }

  const hub = addMesh(
    wheel,
    new THREE.CylinderGeometry(0.075, 0.075, 0.32, 16),
    alloy,
    0, 0, 0
  );
  hub.rotation.z = Math.PI / 2;

  // Tyre tread blocks around the outer circumference.
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI * 2 / 16;
    const block = addMesh(
      wheel,
      new THREE.BoxGeometry(0.29, 0.045, 0.085),
      treadMaterial,
      0,
      Math.cos(angle) * 0.435,
      Math.sin(angle) * 0.435,
      false
    );
    block.rotation.x = angle;
  }

  return { pivot, wheel, front: z > 0 };
}

export function createCar(scene, color = 0x087dbb) {
  const bodyPaint = paint.clone();
  bodyPaint.color.set(color);
  const car = new THREE.Group();
  scene.add(car);

  const body = new THREE.Group();
  car.add(body);

  addMesh(body, new THREE.BoxGeometry(2.05, 0.48, 4.4), bodyPaint, 0, 0.83, 0);
  addMesh(body, new THREE.BoxGeometry(1.92, 0.28, 1.15), bodyPaint, 0, 1.1, 1.45);
  addMesh(body, new THREE.BoxGeometry(1.95, 0.25, 1.05), bodyPaint, 0, 1.08, -1.5);

  // Hood and trunk.
  addMesh(body, new THREE.BoxGeometry(1.9, 0.12, 1.2), darkPaint, 0, 1.1, 1.35);
  addMesh(body, new THREE.BoxGeometry(1.75, 0.12, 0.8), bodyPaint, 0, 1.14, -1.65);

  // Cabin.
  addMesh(body, new THREE.BoxGeometry(1.55, 0.68, 1.9), darkPaint, 0, 1.48, -0.05);
  addMesh(body, new THREE.BoxGeometry(1.47, 0.55, 1.72), glass, 0, 1.52, -0.05);

  // Front and rear windshields.
  const frontGlass = addMesh(
    body,
    new THREE.BoxGeometry(1.48, 0.55, 0.06),
    glass,
    0, 1.52, 0.9
  );
  frontGlass.rotation.x = -0.32;

  const rearGlass = addMesh(
    body,
    new THREE.BoxGeometry(1.48, 0.5, 0.06),
    glass,
    0, 1.5, -1.0
  );
  rearGlass.rotation.x = 0.32;

  // Side windows.
  for (const side of [-1, 1]) {
    addMesh(body, new THREE.BoxGeometry(0.045, 0.43, 1.35), glass, side * 0.79, 1.53, -0.05);
    addMesh(body, new THREE.BoxGeometry(0.12, 0.16, 0.28), darkPaint, side * 1.05, 1.15, 0.75);
    addMesh(body, new THREE.BoxGeometry(0.12, 0.16, 0.28), darkPaint, side * 1.05, 1.15, -0.8);
  }

  // Bumpers and grille.
  addMesh(body, new THREE.BoxGeometry(2.1, 0.22, 0.22), blackMetal, 0, 0.58, 2.18);
  addMesh(body, new THREE.BoxGeometry(2.1, 0.22, 0.22), blackMetal, 0, 0.58, -2.18);
  addMesh(body, new THREE.BoxGeometry(0.85, 0.24, 0.05), blackMetal, 0, 0.82, 2.23);

  // Headlights and tail lights.
  for (const side of [-1, 1]) {
    addMesh(body, new THREE.BoxGeometry(0.48, 0.16, 0.06), headlightMaterial, side * 0.68, 0.94, 2.23);
    addMesh(body, new THREE.BoxGeometry(0.5, 0.15, 0.06), tailMaterial, side * 0.68, 0.94, -2.23);
    addMesh(body, new THREE.BoxGeometry(0.06, 0.15, 0.3), blackMetal, side * 0.99, 0.8, 1.8);
  }

  // Spoiler.
  addMesh(body, new THREE.BoxGeometry(1.7, 0.08, 0.36), blackMetal, 0, 1.68, -2.0);
  for (const side of [-1, 1]) {
    addMesh(body, new THREE.BoxGeometry(0.08, 0.32, 0.08), alloy, side * 0.6, 1.53, -1.92);
  }

  // Side skirts.
  for (const side of [-1, 1]) {
    addMesh(body, new THREE.BoxGeometry(0.12, 0.18, 2.8), darkPaint, side * 1.02, 0.55, 0);
  }

  // Exhausts.
  for (const side of [-1, 1]) {
    addMesh(body, new THREE.CylinderGeometry(0.09, 0.09, 0.22, 12), alloy, side * 0.55, 0.5, -2.25).rotation.x = Math.PI / 2;
  }

  const wheels = [
    createWheel(body, -1.02, 1.42),
    createWheel(body, 1.02, 1.42),
    createWheel(body, -1.02, -1.42),
    createWheel(body, 1.02, -1.42)
  ];

  const flames = [];
  for (const side of [-1, 1]) {
    const flame = addMesh(
      body,
      new THREE.ConeGeometry(0.13, 0.8, 12),
      nitroMaterial,
      side * 0.55,
      0.5,
      -2.65,
      false
    );
    flame.rotation.x = -Math.PI / 2;
    flame.visible = false;
    flames.push(flame);
  }

  const smokeParticles = [];
  const smokeMaterial = new THREE.MeshBasicMaterial({
    color: 0x9aa5af,
    transparent: true,
    opacity: 0.28
  });

  for (let i = 0; i < 12; i++) {
    const particle = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 8),
      smokeMaterial.clone()
    );
    particle.visible = false;
    scene.add(particle);
    smokeParticles.push(particle);
  }

  car.userData = {
    wheels,
    flames,
    smokeParticles,
    bodyPaint,
    speed: 0,
    vx: 0,
    vz: 0,
    slip: 0,
    heading: 0,
    nitro: 100,
    smokeTimer: 0,
    steerValue: 0
  };

  car.position.set(0, 0, 0);
  return car;
}

export function resetCarState(car, x, z, heading) {
  const d = car.userData;
  car.position.set(x, 0, z);
  car.rotation.y = d.heading = heading;
  d.speed = d.vx = d.vz = d.slip = d.steerValue = 0;
  d.nitro = 100;
}

export function updateCar(car, dt, input, world) {
  const data = car.userData;
  const boosting = input.nitro && data.nitro > 0 && data.speed > 1;
  const maxSpeed = boosting ? 55 : 40;

  data.steerValue = THREE.MathUtils.damp(
    data.steerValue,
    THREE.MathUtils.clamp(input.steer || 0, -1, 1),
    9,
    dt
  );

  // Split velocity into forward and sideways parts.
  let fx = Math.sin(data.heading), fz = Math.cos(data.heading);
  let forward = data.vx * fx + data.vz * fz;

  // Steering right means turning towards -X when facing +Z.
  const turnRate = Math.min(Math.abs(forward) / 9, 1) *
    (2.2 - Math.min(Math.abs(forward), 55) / 55) * (input.drift ? 1.45 : 1);
  data.heading -= data.steerValue * turnRate * dt * (forward >= 0 ? 1 : -1);
  car.rotation.y = data.heading;

  fx = Math.sin(data.heading);
  fz = Math.cos(data.heading);
  forward = data.vx * fx + data.vz * fz;
  let sideX = data.vx - fx * forward, sideZ = data.vz - fz * forward;

  if (input.gas) {
    if (forward < maxSpeed) forward += (forward < 0 ? 34 : 24 * (1.15 - Math.max(forward, 0) / 60)) * dt;
  } else if (input.brake) {
    if (forward > 0.5) forward -= 40 * dt;
    else forward = Math.max(-12, forward - 12 * dt);
  } else {
    forward *= Math.exp(-0.55 * dt);
    if (Math.abs(forward) < 0.2) forward = 0;
  }
  if (boosting) forward += 18 * dt;
  if (forward > maxSpeed) forward = Math.max(maxSpeed, forward - 20 * dt);

  // Tyres remove sideways motion; drifting loosens them.
  const grip = Math.exp(-(input.drift ? 1.8 : 8) * dt);
  sideX *= grip;
  sideZ *= grip;

  data.nitro = boosting
    ? Math.max(0, data.nitro - 24 * dt)
    : Math.min(100, data.nitro + 5 * dt);

  data.vx = fx * forward + sideX;
  data.vz = fz * forward + sideZ;
  car.position.x += data.vx * dt;
  car.position.z += data.vz * dt;

  // Two circles (front and rear) against the city.
  let impact = 0;
  for (const offset of [1.2, -1.2]) {
    const p = { x: car.position.x + fx * offset, z: car.position.z + fz * offset };
    const before = { x: p.x, z: p.z };
    const n = world.collide(p, 1.15);
    if (!n) continue;
    car.position.x += p.x - before.x;
    car.position.z += p.z - before.z;
    const into = data.vx * n.x + data.vz * n.z;
    if (into < 0) {
      impact = Math.max(impact, -into);
      data.vx -= n.x * into * 1.3;
      data.vz -= n.z * into * 1.3;
      data.vx *= 0.93;
      data.vz *= 0.93;
    }
  }

  data.speed = data.vx * fx + data.vz * fz;
  data.slip = Math.abs(data.vx * fz - data.vz * fx);

  animateCar(car, dt, boosting, data.slip > 4);
  return { impact, boosting, slip: data.slip };
}

export function animateCar(car, dt, boosting, smoking) {
  const data = car.userData;

  for (const wheelData of data.wheels) {
    wheelData.wheel.rotation.x += data.speed * dt * 2.2;
    if (wheelData.front) wheelData.pivot.rotation.y = -data.steerValue * 0.48;
  }

  data.flames.forEach(flame => {
    flame.visible = boosting;
    flame.scale.setScalar(boosting ? 0.8 + Math.random() * 0.5 : 0.01);
  });

  data.smokeTimer -= dt;
  if (smoking && data.smokeTimer <= 0) {
    data.smokeTimer = 0.05;
    const particle = data.smokeParticles.find(p => !p.visible);
    if (particle) {
      const offset = new THREE.Vector3((Math.random() - 0.5) * 2.2, 0.2, -1.5);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), data.heading);
      particle.position.copy(car.position).add(offset);
      particle.scale.setScalar(0.5 + Math.random() * 0.6);
      particle.visible = true;
      particle.userData.life = 0.65;
    }
  }

  for (const particle of data.smokeParticles) {
    if (!particle.visible) continue;
    particle.userData.life -= dt;
    particle.position.y += dt * 0.7;
    particle.scale.multiplyScalar(1 + dt * 1.2);
    particle.material.opacity = Math.max(0, particle.userData.life * 0.45);
    if (particle.userData.life <= 0) particle.visible = false;
  }
}
