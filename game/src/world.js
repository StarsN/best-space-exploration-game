// world.js — one clear job: build the Kestrel Reach star system from a seed.
// Planets, stations, asteroid belts, derelict wrecks and anomalies. Pure data:
// no drawing and no input here, so the dossier outline reads as a map, not a mess.
import { CONFIG, PLANET_DEFS, STATION_DEFS } from './config.js';
import { mulberry32, range, pick } from './random.js';

export function buildWorld(seed) {
  const rng = mulberry32(seed);
  const world = {
    seed,
    star: { x: 0, y: 0, radius: CONFIG.starRadius, name: 'Kestrel' },
    planets: [],
    stations: [],
    asteroids: [],
    derelicts: [],
    anomalies: [],
    backgroundStars: [],
    gasGiant: null,
  };

  for (const def of PLANET_DEFS) {
    const planet = {
      name: def.name,
      kind: def.kind,
      color: def.color,
      radius: def.radius,
      orbit: def.orbit,
      angle: def.angle,
      surveyNote: def.survey,
      x: Math.cos(def.angle) * def.orbit,
      y: Math.sin(def.angle) * def.orbit,
      surveyed: 0,
      discovered: false,
    };
    world.planets.push(planet);
    if (def.kind === 'ringed') world.gasGiant = planet;
  }

  for (const def of STATION_DEFS) {
    world.stations.push({
      name: def.name,
      x: Math.cos(def.angle) * def.orbit,
      y: Math.sin(def.angle) * def.orbit,
      radius: 46,
      angle: def.angle,
    });
  }

  // Two asteroid belts: one rocky between Tessell and Verdant, one icy past Boreas.
  const belts = [
    { orbit: 2280, count: 90, kind: 'ore' },
    { orbit: 4600, count: 70, kind: 'ice' },
  ];
  for (const belt of belts) {
    for (let i = 0; i < belt.count; i++) {
      const a = rng() * Math.PI * 2;
      const r = belt.orbit + range(rng, -260, 260);
      world.asteroids.push({
        x: Math.cos(a) * r,
        y: Math.sin(a) * r,
        radius: range(rng, 10, 30),
        kind: belt.kind,
        oreLeft: belt.kind === 'ore' ? 2 : 1,
        spin: range(rng, -0.4, 0.4),
        rot: rng() * Math.PI * 2,
        seed: rng(),
      });
    }
  }

  // Three derelict wrecks hide the alien artifacts. One sits in the rocky belt
  // beside Verdant, one drifts near Halcyon, one hides in the ringed giant's shadow.
  const wreckSpots = [
    { x: -1350, y: -1950 },
    { x: 2150, y: -2550 },
    { x: world.gasGiant.x + 420, y: world.gasGiant.y - 260 },
  ];
  const wreckNames = ['SSV Anselm', 'The Hollow Choir', 'Kestrel Prime wreck'];
  wreckSpots.forEach((spot, i) => {
    world.derelicts.push({
      name: wreckNames[i],
      x: spot.x + range(rng, -60, 60),
      y: spot.y + range(rng, -60, 60),
      radius: 34,
      artifact: true,
      salvaged: false,
      revealed: false,
      rot: rng() * Math.PI * 2,
    });
  });

  // Anomalies: a whispering signal, a frozen comet, a dead relay. Scanning one
  // writes a discovery to the log and pays a credit bonus.
  const anomalyKinds = [
    { name: 'Whisper signal', note: 'A repeating prime-number pulse from deep space.' },
    { name: 'Frozen comet', note: 'Ancient ice holding pre-collapse organics.' },
    { name: 'Dead relay', note: 'A pre-collapse beacon, still warm at its core.' },
  ];
  anomalyKinds.forEach((kind) => {
    const a = rng() * Math.PI * 2;
    const r = range(rng, 2800, 5400);
    world.anomalies.push({
      name: kind.name,
      note: kind.note,
      x: Math.cos(a) * r,
      y: Math.sin(a) * r,
      radius: 26,
      revealed: false,
      logged: false,
    });
  });

  // Parallax background stars, fixed to the world so the camera drift reads.
  for (let i = 0; i < 520; i++) {
    world.backgroundStars.push({
      x: range(rng, -CONFIG.worldRadius, CONFIG.worldRadius),
      y: range(rng, -CONFIG.worldRadius, CONFIG.worldRadius),
      size: pick(rng, [1, 1, 1, 2, 2, 3]),
      depth: pick(rng, [0.25, 0.45, 0.7]),
      twinkle: rng() * Math.PI * 2,
    });
  }

  return world;
}

export function nearestPlanet(world, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const p of world.planets) {
    const d = Math.hypot(p.x - x, p.y - y) - p.radius;
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return { planet: best, distance: bestD };
}

export function nearestStation(world, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const s of world.stations) {
    const d = Math.hypot(s.x - x, s.y - y) - s.radius;
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return { station: best, distance: bestD };
}
