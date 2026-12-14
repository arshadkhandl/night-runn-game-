import * as THREE from "three";
import { createCar, resetCarState, animateCar } from "./car.js";
import { BLOCK } from "./world.js";

// Corners are road intersections in grid units; neighbours share one axis.
export const TRACKS = [
  { id: "downtown", name: "DOWNTOWN SPRINT", level: "Easy", rival: 27,
    points: [[0,0],[0,2],[2,2],[2,0],[3,0],[3,-2],[0,-2],[0,0]] },
  { id: "ring", name: "RING ROAD", level: "Medium", rival: 33,
    points: [[0,0],[0,4],[-4,4],[-4,-4],[4,-4],[4,0],[0,0]] },
  { id: "zigzag", name: "ZIGZAG", level: "Hard", rival: 32,
    points: [[0,0],[0,1],[1,1],[1,2],[2,2],[2,3],[-1,3],[-1,-1],[-3,-1],[-3,-3],[0,-3],[0,0]] }
];

const RADIUS = 10;

export function createRace(scene) {
  const rival = createCar(scene, 0xd1123f);
  rival.visible = false;

  const ring = (color, opacity) => {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(RADIUS, RADIUS, 5, 32, 1, true), mat));
    g.children[0].position.y = 2.5;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 120, 8, 1, true), mat);
    beam.position.y = 60;
    g.add(beam);
    g.visible = false;
    scene.add(g);
    return g;
  };
  const current = ring(0x00f0ff, 0.35);
  const following = ring(0xffffff, 0.1);

  const arrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 1.5, 4).rotateX(Math.PI / 2).scale(1.2, 0.3, 1),
    new THREE.MeshBasicMaterial({ color: 0x00f0ff })
  );
  arrow.visible = false;
  scene.add(arrow);

  const state = { track: null, points: [], next: 1, time: 0, countdown: 0, rivalNext: 1, rivalTime: null, finished: false };

  function placeRings() {
    const a = state.points[state.next], b = state.points[state.next + 1];
    current.visible = !!a;
    following.visible = !!b;
    if (a) current.position.set(a.x, 0, a.z);
    if (b) following.position.set(b.x, 0, b.z);
  }

  // Floats above the player and points at the next checkpoint.
  function pointArrow(player) {
    const target = state.points[state.next];
    arrow.position.set(player.position.x, 3.6, player.position.z);
    arrow.rotation.y = Math.atan2(target.x - player.position.x, target.z - player.position.z);
  }

  function start(track, player) {
    state.track = track;
    state.points = track.points.map(([x, z]) => ({ x: x * BLOCK, z: z * BLOCK }));
    Object.assign(state, { next: 1, rivalNext: 1, time: 0, countdown: 3.6, rivalTime: null, finished: false });
    const first = state.points[1];
    const heading = Math.atan2(first.x, first.z);
    const rx = -Math.cos(heading), rz = Math.sin(heading);
    resetCarState(player, rx * 3, rz * 3, heading);
    resetCarState(rival, -rx * 3, -rz * 3, heading);
    rival.visible = arrow.visible = true;
    placeRings();
    pointArrow(player);
  }

  function stop() {
    state.track = null;
    state.countdown = 0;
    state.finished = false;
    rival.visible = arrow.visible = current.visible = following.visible = false;
    rival.userData.smokeParticles.forEach(p => (p.visible = false));
  }

  function moveRival(dt, player) {
    const d = rival.userData;
    const target = state.points[state.rivalNext];
    if (!target) {
      d.speed *= Math.exp(-2 * dt);
    } else {
      const dx = target.x - rival.position.x, dz = target.z - rival.position.z;
      const dist = Math.hypot(dx, dz);
      const want = Math.atan2(dx, dz);
      const diff = Math.atan2(Math.sin(want - d.heading), Math.cos(want - d.heading));
      d.heading += THREE.MathUtils.clamp(diff, -3.6 * dt, 3.6 * dt);
      d.steerValue = THREE.MathUtils.clamp(-diff, -1, 1);

      // Slow for corners, and catch up or wait a little so the race stays close.
      const gap = (state.next - state.rivalNext) * 4;
      let goal = state.track.rival + THREE.MathUtils.clamp(gap, -5, 5);
      if (dist < 35) goal = Math.min(goal, 17);
      if (Math.abs(diff) > 0.6) goal = Math.min(goal, 12);
      d.speed += THREE.MathUtils.clamp(goal - d.speed, -35 * dt, 17 * dt);

      if (dist < 6) {
        state.rivalNext++;
        if (state.rivalNext === state.points.length) state.rivalTime = state.time;
      }
    }
    rival.position.x += Math.sin(d.heading) * d.speed * dt;
    rival.position.z += Math.cos(d.heading) * d.speed * dt;
    rival.rotation.y = d.heading;
    animateCar(rival, dt, false, false);

    const px = player.position.x - rival.position.x, pz = player.position.z - rival.position.z;
    const gapNow = Math.hypot(px, pz);
    if (gapNow < 2.8 && gapNow > 0) {
      player.position.x += (px / gapNow) * (2.8 - gapNow);
      player.position.z += (pz / gapNow) * (2.8 - gapNow);
    }
  }

  // Returns an event: "count", "go", "checkpoint", "finish" or null.
  function update(dt, player, now) {
    if (!state.track) return null;

    if (state.countdown > 0) {
      const before = Math.ceil(state.countdown - 0.5);
      state.countdown -= dt;
      const after = Math.ceil(state.countdown - 0.5);
      if (after !== before) return after > 0 ? "count" : "go";
      if (state.countdown > 0.5) return null;
    }

    if (state.finished) { moveRival(dt, player); return null; }
    state.time += dt;
    moveRival(dt, player);

    const target = state.points[state.next];
    pointArrow(player);
    current.rotation.y = now * 0.001;

    if (Math.hypot(target.x - player.position.x, target.z - player.position.z) < RADIUS + 1) {
      state.next++;
      placeRings();
      if (state.next === state.points.length) {
        state.finished = true;
        arrow.visible = false;
        return "finish";
      }
      return "checkpoint";
    }
    return null;
  }

  return { state, rival, start, stop, update };
}
