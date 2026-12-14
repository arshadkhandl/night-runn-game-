import * as THREE from "three";

const colors = [0xd52d35, 0xe5e5e5, 0x1c75b9, 0xe0b83e, 0x252b33, 0x39a17c];
const EDGE = 420;

const glass = new THREE.MeshStandardMaterial({ color: 0x172b3a, metalness: 0.5, roughness: 0.2 });
const tyre = new THREE.MeshStandardMaterial({ color: 0x090909, roughness: 1 });
const head = new THREE.MeshBasicMaterial({ color: 0xfff3cf });
const tail = new THREE.MeshBasicMaterial({ color: 0xff1717 });
const paints = colors.map(color => new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.35 }));

const bodyGeo = new THREE.BoxGeometry(1.8, 0.65, 3.7);
const cabinGeo = new THREE.BoxGeometry(1.45, 0.65, 1.8);
const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.22, 10).rotateZ(Math.PI / 2);
const lightGeo = new THREE.BoxGeometry(0.35, 0.13, 0.05);

function createTrafficCar(scene, paint) {
  const car = new THREE.Group();
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    car.add(m);
  };
  add(bodyGeo, paint, 0, 0.68, 0);
  add(cabinGeo, glass, 0, 1.25, -0.1);
  for (const s of [-1, 1]) {
    for (const f of [-1, 1]) add(wheelGeo, tyre, s * 0.92, 0.34, f * 1.2);
    add(lightGeo, head, s * 0.55, 0.75, 1.88);
    add(lightGeo, tail, s * 0.55, 0.75, -1.88);
  }
  scene.add(car);
  return car;
}

export function createTraffic(scene, roads) {
  const traffic = [];
  for (let i = 0; i < 44; i++) {
    const car = createTrafficCar(scene, paints[i % paints.length]);
    const alongX = i % 2 === 0;
    const sign = Math.random() > 0.5 ? 1 : -1;
    const road = roads[1 + (i % (roads.length - 2))];
    let pos = -400 + Math.random() * 800;
    if (Math.abs(pos) < 50 && Math.abs(road) < 40) pos += 120;

    // Keep to the right-hand side of the direction of travel.
    const fx = alongX ? sign : 0, fz = alongX ? 0 : sign;
    car.position.set(alongX ? pos : road - fz * 4.5, 0, alongX ? road + fx * 4.5 : pos);
    car.rotation.y = Math.atan2(fx, fz);
    const cruise = 9 + Math.random() * 7;
    car.userData = { fx, fz, cruise, speed: cruise, counted: false };
    traffic.push(car);
  }
  return traffic;
}

// Returns { impact, nearMiss } for the player.
export function updateTraffic(traffic, dt, player) {
  const p = player.userData;
  let impact = 0, nearMiss = false;

  for (const car of traffic) {
    const d = car.userData;
    d.speed = Math.min(d.cruise, d.speed + dt * 4);
    car.position.x += d.fx * d.speed * dt;
    car.position.z += d.fz * d.speed * dt;
    if (car.position.x * d.fx > EDGE) car.position.x *= -1;
    if (car.position.z * d.fz > EDGE) car.position.z *= -1;

    const dx = player.position.x - car.position.x;
    const dz = player.position.z - car.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 2.9) {
      const nx = dx / (dist || 1), nz = dz / (dist || 1);
      player.position.x += nx * (2.9 - dist);
      player.position.z += nz * (2.9 - dist);
      const into = (p.vx - d.fx * d.speed) * nx + (p.vz - d.fz * d.speed) * nz;
      if (into < 0) {
        impact = Math.max(impact, -into);
        p.vx -= nx * into;
        p.vz -= nz * into;
      }
      d.speed = 0;
      d.counted = true;
    } else if (dist < 5 && Math.abs(p.speed) > 22 && !d.counted) {
      d.counted = true;
      nearMiss = true;
    } else if (dist > 12) {
      d.counted = false;
    }
  }
  return { impact, nearMiss };
}
