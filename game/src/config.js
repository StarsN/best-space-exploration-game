// config.js — every tuning number for Starfall Salvage lives here.
// One clear job: constants. Nothing in this file touches the canvas or the DOM.
export const CONFIG = {
  // World
  worldSeed: 20261204,
  worldRadius: 6200,
  starRadius: 420,
  // Ship
  shipRadius: 14,
  thrustAccel: 150,
  rotateSpeed: 3.4,
  maxSpeed: 320,
  drag: 0.12,
  brakeStrength: 220,
  // Fuel: units per second of thrust, per scan, per unit scooped
  fuelMax: 100,
  fuelBurnPerSecond: 2.6,
  fuelScanCost: 1.5,
  fuelScoopRate: 6,
  fuelPrice: 1,
  // Hull
  hullMax: 100,
  repairPrice: 2,
  collisionDamage: 9,
  collisionCooldownSec: 0.8,
  // Scan & survey
  scanRange: 900,
  scanCooldownSec: 2.5,
  scanRevealRadius: 1100,
  surveyPerScan: 34,
  surveyRange: 620,
  // Mining & salvage
  mineRange: 90,
  mineSeconds: 1.2,
  mineYieldOre: 2,
  cargoMax: 12,
  // Economy (credits)
  startCredits: 60,
  orePrice: 6,
  icePrice: 4,
  componentPrice: 25,
  artifactBonus: 40,
  surveyBonus: 30,
  rescueCost: 50,
  // Mission
  missionSeconds: 15 * 60,
  planetsToSurvey: 6,
  artifactsToFind: 3,
  // Events
  flareEverySec: 150,
  flareDurationSec: 25,
  showerEverySec: 110,
  // Camera / view
  viewWidth: 1280,
  viewHeight: 800,
  minimapSize: 176,
};

export const PLANET_DEFS = [
  { name: 'Ember', kind: 'lava', color: '#e2574c', radius: 150, orbit: 1150, angle: 0.6, survey: 'Magma flows mapped' },
  { name: 'Tessell', kind: 'desert', color: '#d9a05b', radius: 120, orbit: 1900, angle: 2.4, survey: 'Dune seas charted' },
  { name: 'Verdant', kind: 'terra', color: '#5fae6e', radius: 135, orbit: 2650, angle: 4.1, survey: 'Biosigns catalogued' },
  { name: 'Halcyon', kind: 'ocean', color: '#4f8fd0', radius: 145, orbit: 3400, angle: 5.3, survey: 'Ocean trenches sounded' },
  { name: 'Boreas', kind: 'ice', color: '#a8d4e6', radius: 110, orbit: 4150, angle: 1.2, survey: 'Ice caps cored' },
  { name: 'Kestrel Prime', kind: 'ringed', color: '#c9a86a', radius: 210, orbit: 5000, angle: 3.5, survey: 'Ring system surveyed' },
];

export const STATION_DEFS = [
  { name: 'Port Meridian', orbit: 1500, angle: 3.9 },
  { name: 'Waystation Lyra', orbit: 3800, angle: 0.2 },
];

export const CARGO_NAMES = {
  ore: 'Titanium ore',
  ice: 'Water ice',
  component: 'Salvaged component',
  artifact: 'Alien artifact',
};
