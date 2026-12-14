import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const BLOCK = 80;
export const ROAD_W = 18;
export const LIMIT = 428;           // city boundary
const ROADS = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map(i => i * BLOCK);

// Fixed seed: the city stays the same every visit, so lap times are comparable.
let seed = 1337;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function windowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#000";
  g.fillRect(0, 0, 128, 128);
  const lit = ["#ffd9a0", "#9fdcff", "#ffe9c4", "#14202c", "#14202c", "#101a24", "#101a24"];
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      g.fillStyle = lit[Math.floor(rand() * lit.length)];
      g.fillRect(x * 16 + 4, y * 16 + 4, 8, 9);
    }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// One window tile every 32 world units; roofs sample a dark corner.
function buildingGeometry(w, h, d) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const faces = [[d, h], [d, h], null, null, [w, h], [w, h]];
  faces.forEach((size, f) => {
    for (let v = f * 4; v < f * 4 + 4; v++) {
      if (size) uv.setXY(v, uv.getX(v) * size[0] / 32, uv.getY(v) * size[1] / 32);
      else uv.setXY(v, 0, 0);
    }
  });
  return geo;
}

function instanced(group, geometry, material, list) {
  const im = new THREE.InstancedMesh(geometry, material, list.length);
  const m = new THREE.Matrix4();
  list.forEach((p, i) => {
    m.makeRotationY(p[3] || 0).setPosition(p[0], p[1], p[2]);
    im.setMatrixAt(i, m);
    if (p[4] !== undefined) im.setColorAt(i, new THREE.Color(p[4]));
  });
  group.add(im);
  return im;
}

export function createWorld(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const std = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra });

  const flat = (w, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    group.add(m);
  };

  flat(1400, 1400, std(0x1b2621), 0, -0.12, 0);
  const roadMat = std(0x20252c, { roughness: 0.55, metalness: 0.25 });
  for (const p of ROADS) {
    flat(ROAD_W, 860, roadMat, p, 0, 0);
    flat(860, ROAD_W, roadMat, 0, 0.005, p);
  }

  // Distance to the closest road centre line.
  const roadDist = v => Math.abs(v - Math.round(v / BLOCK) * BLOCK);

  const dashNS = [], dashEW = [], poles = [], arms = [], lamps = [], trunks = [], leaves = [];
  for (const r of ROADS) {
    for (let p = -420; p <= 420; p += 10) {
      if (roadDist(p) < 12) continue;
      dashNS.push([r, 0.03, p]);
      dashEW.push([p, 0.03, r]);
    }
    for (let p = -418; p <= 418; p += 38) {
      if (roadDist(p) < 14) continue;
      for (const s of [-1, 1]) {
        poles.push([r + s * 11.5, 3.5, p]);
        arms.push([r + s * 10.8, 7, p]);
        lamps.push([r + s * 10.1, 6.9, p]);
      }
    }
  }
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xc9bd85 });
  instanced(group, new THREE.BoxGeometry(0.22, 0.02, 4.5), lineMat, dashNS);
  instanced(group, new THREE.BoxGeometry(4.5, 0.02, 0.22), lineMat, dashEW);
  const poleMat = std(0x303a43, { metalness: 0.7 });
  instanced(group, new THREE.CylinderGeometry(0.12, 0.18, 7, 6), poleMat, poles);
  instanced(group, new THREE.BoxGeometry(1.6, 0.12, 0.25), poleMat, arms);
  instanced(group, new THREE.SphereGeometry(0.28, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd88a }), lamps);

  // City blocks: pavement, one tower each, neon trim.
  const colliders = new Map();
  const tints = [0x2b3645, 0x3a3442, 0x27404a];
  const geos = tints.map(() => []);
  const neon = [], pavement = [];
  const neonColors = [0x00e5ff, 0xff2ea6, 0xffb300, 0x7c5cff, 0x2dff9a];

  for (let x = -360; x <= 360; x += BLOCK) {
    for (let z = -360; z <= 360; z += BLOCK) {
      pavement.push([x, 0.04, z]);
      const w = 22 + rand() * 22, d = 22 + rand() * 22, h = 12 + rand() * 58;
      const bx = x + (rand() - 0.5) * 2 * (26 - w / 2);
      const bz = z + (rand() - 0.5) * 2 * (26 - d / 2);
      const geo = buildingGeometry(w, h, d);
      geo.translate(bx, h / 2, bz);
      geos[Math.floor(rand() * 3)].push(geo);
      colliders.set(`${x},${z}`, { minX: bx - w / 2, maxX: bx + w / 2, minZ: bz - d / 2, maxZ: bz + d / 2 });

      if (rand() > 0.35) {
        const color = neonColors[Math.floor(rand() * neonColors.length)];
        const y = rand() > 0.5 ? h + 0.3 : 4.2;
        neon.push([bx, y, bz + d / 2 + 0.15, 0, color, w], [bx, y, bz - d / 2 - 0.15, 0, color, w]);
        neon.push([bx + w / 2 + 0.15, y, bz, Math.PI / 2, color, d], [bx - w / 2 - 0.15, y, bz, Math.PI / 2, color, d]);
      }
      for (const [tx, tz] of [[-28, -28], [28, -28], [-28, 28], [28, 28]]) {
        trunks.push([x + tx, 1.2, z + tz]);
        leaves.push([x + tx, 3.2, z + tz]);
      }
    }
  }

  const tex = windowTexture();
  const windowMats = [];
  geos.forEach((list, i) => {
    if (!list.length) return;
    const mat = std(tints[i], { emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.9, metalness: 0.15 });
    windowMats.push(mat);
    const m = new THREE.Mesh(mergeGeometries(list), mat);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  });

  instanced(group, new THREE.BoxGeometry(60, 0.08, 60), std(0x343a42), pavement).receiveShadow = true;
  instanced(group, new THREE.CylinderGeometry(0.22, 0.3, 2.4, 6), std(0x4b3020), trunks);
  instanced(group, new THREE.SphereGeometry(1.6, 7, 6), std(0x1f5438), leaves);

  const strip = instanced(group, new THREE.BoxGeometry(1, 0.35, 0.2), new THREE.MeshBasicMaterial(), neon);
  const m = new THREE.Matrix4(), s = new THREE.Matrix4();
  neon.forEach((n, i) => {
    strip.getMatrixAt(i, m);
    strip.setMatrixAt(i, m.multiply(s.makeScale(n[5], 1, 1)));
  });

  // Glowing boundary wall.
  const wall = new THREE.MeshBasicMaterial({ color: 0x0a7ea8 });
  for (const side of [-1, 1]) {
    const a = new THREE.Mesh(new THREE.BoxGeometry(864, 1.4, 1), wall);
    a.position.set(0, 0.7, side * (LIMIT + 2.2));
    const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1.4, 864), wall);
    b.position.set(side * (LIMIT + 2.2), 0.7, 0);
    group.add(a, b);
  }

  // Pushes a circle out of buildings and walls. Returns the hit normal or null.
  function collide(pos, radius) {
    let hit = null;
    const cx = Math.floor(pos.x / BLOCK) * BLOCK + BLOCK / 2;
    const cz = Math.floor(pos.z / BLOCK) * BLOCK + BLOCK / 2;
    const box = colliders.get(`${cx},${cz}`);
    if (box) {
      const px = THREE.MathUtils.clamp(pos.x, box.minX, box.maxX);
      const pz = THREE.MathUtils.clamp(pos.z, box.minZ, box.maxZ);
      let dx = pos.x - px, dz = pos.z - pz;
      let dist = Math.hypot(dx, dz);
      if (dist < radius) {
        if (dist < 1e-4) { dx = pos.x < (box.minX + box.maxX) / 2 ? -1 : 1; dz = 0; dist = 0; }
        const len = Math.hypot(dx, dz);
        const nx = dx / len, nz = dz / len;
        pos.x += nx * (radius - dist);
        pos.z += nz * (radius - dist);
        hit = { x: nx, z: nz };
      }
    }
    for (const axis of ["x", "z"]) {
      if (Math.abs(pos[axis]) > LIMIT) {
        const sign = Math.sign(pos[axis]);
        pos[axis] = sign * LIMIT;
        hit = { x: axis === "x" ? -sign : 0, z: axis === "z" ? -sign : 0 };
      }
    }
    return hit;
  }

  return {
    group,
    roads: ROADS,
    collide,
    setNight(night) { for (const mat of windowMats) mat.emissiveIntensity = 0.15 + night * 0.9; }
  };
}
