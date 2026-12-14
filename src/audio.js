let ctx, master, engine, engineGain, filter, squealGain, windGain;
let enabled = true;

function noiseBuffer() {
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function noiseLoop(type, frequency) {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer();
  source.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  source.connect(f).connect(gain).connect(master);
  source.start();
  return gain;
}

// Browsers only allow sound after a tap or key press.
export function unlockAudio() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = enabled ? 0.5 : 0;
      master.connect(ctx.destination);
      filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 500;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engine = [1, 0.5].map((ratio, i) => {
        const o = ctx.createOscillator();
        o.type = i ? "square" : "sawtooth";
        o.connect(filter);
        o.start();
        return { o, ratio };
      });
      filter.connect(engineGain).connect(master);
      squealGain = noiseLoop("bandpass", 2400);
      windGain = noiseLoop("lowpass", 700);
    }
    ctx.resume();
  } catch {}
}

export function setSound(on) {
  enabled = on;
  if (master) master.gain.value = on ? 0.5 : 0;
}

export function updateAudio(speed, gas, boosting, slip, active) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const v = Math.abs(speed);
  const rev = (v % 11) / 11;
  const freq = 48 + Math.floor(v / 11) * 9 + rev * 55;
  for (const { o, ratio } of engine) o.frequency.setTargetAtTime(freq * ratio, t, 0.05);
  filter.frequency.setTargetAtTime(350 + v * 14 + (gas ? 350 : 0), t, 0.08);
  engineGain.gain.setTargetAtTime(active ? (gas ? 0.13 : 0.07) : 0, t, 0.1);
  squealGain.gain.setTargetAtTime(active && slip > 5 ? Math.min(slip / 60, 0.18) : 0, t, 0.05);
  windGain.gain.setTargetAtTime(active ? (boosting ? 0.35 : v / 500) : 0, t, 0.1);
}

export function beep(frequency, duration = 0.15, type = "square", volume = 0.15) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.type = type;
  o.frequency.value = frequency;
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + duration);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + duration);
}
