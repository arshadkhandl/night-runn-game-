import { BLOCK } from "./world.js";

export function createMinimap(canvas, roads) {
  const g = canvas.getContext("2d");
  const size = canvas.width, half = size / 2, scale = size / (BLOCK * 3.2);

  return function draw(player, traffic, race) {
    const h = player.userData.heading;
    const sin = Math.sin(h), cos = Math.cos(h);
    // Heading-up projection.
    const project = (x, z) => {
      const dx = x - player.position.x, dz = z - player.position.z;
      return [half + (-dx * cos + dz * sin) * scale, half - (dx * sin + dz * cos) * scale];
    };
    const line = (a, b, width, color) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(...project(...a));
      g.lineTo(...project(...b));
      g.stroke();
    };
    const dot = (x, z, r, color, clamp) => {
      let [px, py] = project(x, z);
      if (clamp) {
        const d = Math.hypot(px - half, py - half), max = half - r - 2;
        if (d > max) { px = half + (px - half) * max / d; py = half + (py - half) * max / d; }
      }
      g.fillStyle = color;
      g.beginPath();
      g.arc(px, py, r, 0, Math.PI * 2);
      g.fill();
    };

    g.clearRect(0, 0, size, size);
    g.save();
    g.beginPath();
    g.arc(half, half, half, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = "#08111dd9";
    g.fillRect(0, 0, size, size);
    for (const r of roads) {
      line([r, -420], [r, 420], 18 * scale, "#2c3d52");
      line([-420, r], [420, r], 18 * scale, "#2c3d52");
    }
    for (const c of traffic) dot(c.position.x, c.position.z, 2.5, "#8796a8");
    const s = race.state;
    if (s.track) {
      const target = s.points[s.next];
      if (target) dot(target.x, target.z, 6, "#00f0ff", true);
      dot(race.rival.position.x, race.rival.position.z, 5, "#ff2e63", true);
    }
    g.restore();
    g.fillStyle = "#fff";
    g.beginPath();
    g.moveTo(half, half - 8);
    g.lineTo(half + 6, half + 7);
    g.lineTo(half - 6, half + 7);
    g.fill();
  };
}
