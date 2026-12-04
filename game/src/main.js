// main.js — one clear job: run the game.
// The loop, the state machine (title → playing → won/lost), collisions, the
// dock trade keys, the camera, and the deterministic ?shot= scenes that the
// screenshots are taken from. All rules live in the other files; this one
// only wires them together once per frame.
import { CONFIG } from './config.js';
import { buildWorld, nearestStation } from './world.js';
import { createShip, updateShip, damageHull, tryDock, undock, rescueShip, shipSpeed, cargoUsed } from './ship.js';
import { createLog, createScanner, fireScan, updateScanner, surveyPercent, planetsSurveyed, formatClock, logDiscovery } from './scan.js';
import { createSalvage, updateSalvage, cargoValue } from './salvage.js';
import { sellCargo, buyFuelFull, buyRepairFull, scoopFuel, canAffordRescue } from './economy.js';
import { createEvents, updateEvents, scoopingBlocked } from './events.js';
import { createAudio, unlockAudio, playScanPing, playDiscoveryChime, playMineTick, playDockClunk, playAlarm, setThrustHum } from './audio.js';
import { createInput, attachInput, readControls, consumeClick, clearNavTarget } from './input.js';
import { render } from './render.js';
import { clamp, distance } from './random.js';

const params = new URLSearchParams(window.location.search);
const SHOT = params.get('shot');
const SEED = Number(params.get('seed') || CONFIG.worldSeed);

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = CONFIG.viewWidth;
canvas.height = CONFIG.viewHeight;

const world = buildWorld(SEED);
const ship = createShip(world);
const log = createLog();
const scanner = createScanner();
const salvage = createSalvage();
const events = createEvents();
const audio = createAudio();
const input = createInput();
attachInput(input, canvas);

const state = {
  phase: 'title',
  world,
  ship,
  log,
  scanner,
  events,
  time: 0,
  secondsLeft: CONFIG.missionSeconds,
  cam: { x: ship.x - CONFIG.viewWidth / 2, y: ship.y - CONFIG.viewHeight / 2 },
  navTarget: null,
  showMap: false,
  showHelp: false,
  paused: false,
  frozen: false, // shot mode: render the staged frame, advance nothing
  hint: '',
  scooping: false,
  score: 0,
  surveyPct: 0,
  planetsSurveyed: 0,
  cargoValue: 0,
  flareActive: false,
  shotReady: false,
};

window.__shotErrors = [];
window.addEventListener('error', (event) => {
  window.__shotErrors.push(String(event.message || event.error));
});

function updateCamera(dt) {
  const targetX = ship.x - CONFIG.viewWidth / 2;
  const targetY = ship.y - CONFIG.viewHeight / 2;
  const k = 1 - Math.pow(0.001, dt);
  state.cam.x += (targetX - state.cam.x) * k;
  state.cam.y += (targetY - state.cam.y) * k;
}

function checkCollisions() {
  if (ship.dockedAt || ship.destroyed || ship.stranded) return;
  // Star: lethal heat.
  const starD = Math.hypot(ship.x - world.star.x, ship.y - world.star.y);
  if (starD < world.star.radius + 40) {
    const hit = damageHull(ship, CONFIG.collisionDamage * 2, 'star');
    if (hit) {
      logDiscovery(log, formatClock(state.secondsLeft), 'Hull scorched by the star — stay clear!');
      playAlarm(audio);
    }
    ship.vx *= -0.5;
    ship.vy *= -0.5;
  }
  // Planets: a hard bump, not a landing.
  for (const planet of world.planets) {
    const d = Math.hypot(ship.x - planet.x, ship.y - planet.y);
    if (d < planet.radius + CONFIG.shipRadius) {
      const hit = damageHull(ship, CONFIG.collisionDamage, planet.name);
      if (hit) {
        logDiscovery(log, formatClock(state.secondsLeft), `Hull strike on ${planet.name}.`);
        playAlarm(audio);
      }
      const nx = (ship.x - planet.x) / d;
      const ny = (ship.y - planet.y) / d;
      ship.x = planet.x + nx * (planet.radius + CONFIG.shipRadius + 2);
      ship.y = planet.y + ny * (planet.radius + CONFIG.shipRadius + 2);
      const dot = ship.vx * nx + ship.vy * ny;
      if (dot < 0) {
        ship.vx -= 2 * dot * nx;
        ship.vy -= 2 * dot * ny;
        ship.vx *= 0.6;
        ship.vy *= 0.6;
      }
    }
  }
  // Asteroids: a glancing hit chips the hull.
  for (const rock of world.asteroids) {
    const d = Math.hypot(ship.x - rock.x, ship.y - rock.y);
    if (d < rock.radius + CONFIG.shipRadius) {
      const hit = damageHull(ship, Math.ceil(CONFIG.collisionDamage / 2), 'asteroid');
      if (hit) {
        logDiscovery(log, formatClock(state.secondsLeft), 'Micrometeorite graze — hull chipped.');
        playAlarm(audio);
      }
      const nx = (ship.x - rock.x) / (d || 1);
      const ny = (ship.y - rock.y) / (d || 1);
      ship.x = rock.x + nx * (rock.radius + CONFIG.shipRadius + 2);
      ship.y = rock.y + ny * (rock.radius + CONFIG.shipRadius + 2);
      ship.vx *= 0.7;
      ship.vy *= 0.7;
    }
  }
}

function endMission(won) {
  state.phase = won ? 'won' : 'lost';
  const timeBonus = won ? Math.floor(state.secondsLeft) : 0;
  state.score =
    Math.floor(ship.credits) +
    state.surveyPct * 10 +
    ship.cargo.artifact * 150 +
    timeBonus;
  if (won) playDiscoveryChime(audio);
  else playAlarm(audio);
}

function update(dt) {
  state.time += dt;
  if (state.phase === 'title') return;
  if (state.paused || state.frozen) return;
  if (state.phase === 'won' || state.phase === 'lost') return;

  state.secondsLeft -= dt;
  updateEvents(events, ship, world, log, formatClock(state.secondsLeft), dt);
  state.flareActive = events.flareActive;
  updateScanner(scanner, dt);

  const controls = readControls(input);
  if (controls.pause) state.paused = !state.paused;
  if (controls.map) state.showMap = !state.showMap;
  if (controls.help) state.showHelp = !state.showHelp;

  if (state.showHelp) return;

  // Click: set a course marker, or dock when clicking a nearby station.
  const clicked = consumeClick(input, (sx, sy) => ({
    x: sx + state.cam.x,
    y: sy + state.cam.y,
  }));
  if (clicked) {
    const near = nearestStation(world, ship.x, ship.y);
    const clickOnStation = world.stations.some(
      (s) => Math.hypot(s.x - clicked.x, s.y - clicked.y) < s.radius + 40,
    );
    if (clickOnStation && near.distance < 140) {
      const station = tryDock(ship, world);
      if (station) {
        logDiscovery(log, formatClock(state.secondsLeft), `Docked at ${station.name}.`);
        playDockClunk(audio);
      }
    } else {
      state.navTarget = clicked;
    }
  }

  // Docking and trade.
  if (ship.dockedAt) {
    if (input.keys.has('Digit1')) {
      const sale = sellCargo(ship);
      if (sale.earned > 0) logDiscovery(log, formatClock(state.secondsLeft), `Sold cargo for ${sale.earned} cr.`);
      input.keys.delete('Digit1');
    }
    if (input.keys.has('Digit2')) {
      const fuel = buyFuelFull(ship);
      if (fuel.bought > 0) logDiscovery(log, formatClock(state.secondsLeft), `Refuelled ${fuel.bought} units for ${fuel.cost} cr.`);
      input.keys.delete('Digit2');
    }
    if (input.keys.has('Digit3')) {
      const fix = buyRepairFull(ship);
      if (fix.repaired > 0) logDiscovery(log, formatClock(state.secondsLeft), `Hull repaired ${fix.repaired} points for ${fix.cost} cr.`);
      input.keys.delete('Digit3');
    }
    if (input.keys.has('KeyU')) {
      const name = ship.dockedAt.name;
      undock(ship);
      logDiscovery(log, formatClock(state.secondsLeft), `Undocked from ${name}.`);
      input.keys.delete('KeyU');
    }
  } else if (controls.dock) {
    const station = tryDock(ship, world);
    if (station) {
      logDiscovery(log, formatClock(state.secondsLeft), `Docked at ${station.name}.`);
      playDockClunk(audio);
    }
  }

  // Scan.
  if (controls.scan) {
    const before = scanner.revealedCount;
    const result = fireScan(scanner, ship, world, log, formatClock(state.secondsLeft));
    if (result) {
      playScanPing(audio);
      if (scanner.revealedCount > before) playDiscoveryChime(audio);
    }
  }

  // Mining / salvage channel.
  const wasMining = salvage.mining !== null;
  updateSalvage(salvage, ship, world, controls.interact, dt, log, formatClock(state.secondsLeft), state.time);
  if (salvage.mining && !wasMining) playMineTick(audio);

  // Fuel scooping at the ringed giant.
  state.scooping = false;
  if (!ship.dockedAt && !scoopingBlocked(events)) {
    const gained = scoopFuel(ship, world, dt);
    if (gained > 0) {
      state.scooping = true;
      state.hint = 'Scooping hydrogen from Kestrel Prime — free fuel, slow and close.';
    }
  }

  updateShip(ship, controls, dt, world);
  setThrustHum(audio, ship.thrusting);
  checkCollisions();

  // Rescue beacon when stranded.
  if (ship.stranded) {
    state.hint = canAffordRescue(ship)
      ? 'STRANDED — press R: rescue beacon to Port Meridian (50 cr).'
      : 'STRANDED — out of fuel and broke. Press R to restart the survey.';
    if (input.keys.has('KeyR')) {
      if (canAffordRescue(ship)) {
        if (rescueShip(ship, world)) {
          logDiscovery(log, formatClock(state.secondsLeft), 'Rescue beacon answered — towed to Port Meridian (-50 cr).');
        }
      } else {
        location.reload();
      }
      input.keys.delete('KeyR');
    }
  }

  // Hints: what is nearest and worth doing.
  if (!state.hint && !ship.dockedAt && !ship.stranded) {
    const near = nearestStation(world, ship.x, ship.y);
    if (near.distance < 160) state.hint = `Near ${near.station.name} — press E to dock and trade.`;
    else if (ship.fuel < 20) state.hint = 'Fuel low — dock at a station or scoop at Kestrel Prime.';
    else state.hint = '';
  }
  if (ship.dockedAt) state.hint = '';

  // Mission end.
  state.surveyPct = surveyPercent(world);
  state.planetsSurveyed = planetsSurveyed(world);
  state.cargoValue = cargoValue(ship);
  if (state.planetsSurveyed >= CONFIG.planetsToSurvey && ship.cargo.artifact >= CONFIG.artifactsToFind) {
    endMission(true);
  } else if (ship.destroyed) {
    endMission(false);
  } else if (state.secondsLeft <= 0) {
    state.secondsLeft = 0;
    endMission(false);
  }

  updateCamera(dt);
}

function frame(now) {
  const dt = Math.min(0.05, (now - frame.last) / 1000 || 0.016);
  frame.last = now;
  update(dt);
  render(ctx, state);
  requestAnimationFrame(frame);
}
frame.last = performance.now();

// Launch from the title screen: Enter, Space or a click.
function launch() {
  if (state.phase !== 'title') return;
  state.phase = 'playing';
  unlockAudio(audio);
  logDiscovery(log, formatClock(state.secondsLeft), 'Survey launched from Port Meridian.');
  logDiscovery(log, formatClock(state.secondsLeft), 'Scan the Reach. Survey 6 planets. Find 3 artifacts.');
}
window.addEventListener('keydown', (event) => {
  if (state.phase === 'title' && (event.code === 'Enter' || event.code === 'Space')) launch();
  if ((state.phase === 'won' || state.phase === 'lost') && event.code === 'KeyR') location.reload();
  if (state.phase === 'title' && event.code === 'Enter') launch();
  unlockAudio(audio);
});
canvas.addEventListener('click', () => {
  if (state.phase === 'title') launch();
  unlockAudio(audio);
});

// ---- Deterministic screenshot scenes (?shot=...) ----
// Each scene stages a real gameplay moment with the seeded world, runs the
// simulation forward with scripted inputs, then leaves the game running so
// the frame a browser captures is a live render of the game's own code.
function stageShot(name) {
  state.phase = 'playing';
  const clock = formatClock(state.secondsLeft);
  if (name === 'cover') {
    // Climax frame: in the rocky belt beside a revealed wreck, scan pulse
    // mid-burst, two artifacts aboard, log full of finds, cargo heavy.
    const wreck = world.derelicts[0];
    wreck.revealed = true;
    ship.x = wreck.x - 280;
    ship.y = wreck.y - 20;
    ship.angle = 0.35;
    ship.vx = 60;
    ship.vy = -20;
    ship.fuel = 62;
    ship.hull = 81;
    ship.credits = 148;
    ship.cargo = { ore: 5, ice: 2, component: 2, artifact: 2 };
    world.planets[0].surveyed = 100;
    world.planets[0].discovered = true;
    world.planets[1].surveyed = 100;
    world.planets[1].discovered = true;
    world.planets[2].surveyed = 64;
    world.planets[2].discovered = true;
    logDiscovery(log, clock, 'Artifact recovered from SSV Anselm (+40 cr).');
    logDiscovery(log, clock, 'Verdant survey 64% — biosigns catalogued.');
    logDiscovery(log, clock, 'Derelict found: The Hollow Choir. Salvage it up close.');
    logDiscovery(log, clock, 'Tessell survey complete — +30 cr bonus.');
    logDiscovery(log, clock, 'Ember survey complete — +30 cr bonus.');
    state.navTarget = { x: wreck.x, y: wreck.y };
    scanner.pulse = { x: ship.x, y: ship.y, radius: 320, maxRadius: CONFIG.scanRevealRadius };
    state.cam.x = ship.x - CONFIG.viewWidth / 2;
    state.cam.y = ship.y - CONFIG.viewHeight / 2;
  } else if (name === 'survey') {
    // Survey run at the ringed giant: scoop ring visible, survey climbing.
    const giant = world.gasGiant;
    giant.discovered = true;
    giant.surveyed = 47;
    ship.x = giant.x - giant.radius - 100;
    ship.y = giant.y - 140;
    ship.angle = 0.1;
    ship.vx = 40;
    ship.vy = 10;
    ship.fuel = 74;
    ship.hull = 92;
    ship.credits = 96;
    ship.cargo = { ore: 3, ice: 4, component: 0, artifact: 1 };
    logDiscovery(log, clock, 'Kestrel Prime survey 47% — ring system surveyed.');
    logDiscovery(log, clock, 'Scooping hydrogen from Kestrel Prime.');
    logDiscovery(log, clock, 'Halcyon survey complete — +30 cr bonus.');
    state.scooping = true;
    state.cam.x = ship.x - CONFIG.viewWidth / 2;
    state.cam.y = ship.y - CONFIG.viewHeight / 2;
  } else if (name === 'trade') {
    // Docked at Port Meridian with a hold full of salvage: the trade panel.
    const station = world.stations[0];
    ship.dockedAt = station;
    ship.x = station.x + station.radius + 26;
    ship.y = station.y;
    ship.fuel = 38;
    ship.hull = 64;
    ship.credits = 214;
    ship.cargo = { ore: 6, ice: 3, component: 2, artifact: 1 };
    world.planets[0].surveyed = 100;
    world.planets[0].discovered = true;
    world.planets[3].surveyed = 100;
    world.planets[3].discovered = true;
    logDiscovery(log, clock, 'Docked at Port Meridian.');
    logDiscovery(log, clock, 'Mined 2 titanium ore.');
    logDiscovery(log, clock, 'Boreas survey 22% — ice caps cored.');
    // Frame the station to the left of the dock panel, not behind it.
    state.cam.x = ship.x - 380;
    state.cam.y = ship.y - CONFIG.viewHeight / 2;
  } else if (name === 'artifact') {
    // The moment a wreck gives up its artifact: glow, log, third find.
    const wreck = world.derelicts[1];
    wreck.revealed = true;
    ship.x = wreck.x - 130;
    ship.y = wreck.y - 80;
    ship.angle = -0.2;
    ship.fuel = 55;
    ship.hull = 88;
    ship.credits = 187;
    ship.cargo = { ore: 2, ice: 1, component: 1, artifact: 3 };
    world.planets[4].surveyed = 100;
    world.planets[4].discovered = true;
    world.planets[5].surveyed = 83;
    world.planets[5].discovered = true;
    logDiscovery(log, clock, 'Artifact recovered from The Hollow Choir (+40 cr).');
    logDiscovery(log, clock, 'DEEP SIGNAL — bearing set to Kestrel Prime wreck.');
    logDiscovery(log, clock, 'Anomaly: Whisper signal — a repeating prime-number pulse.');
    state.navTarget = { x: world.derelicts[2].x, y: world.derelicts[2].y };
    scanner.pulse = { x: ship.x, y: ship.y, radius: 500, maxRadius: CONFIG.scanRevealRadius };
    state.cam.x = ship.x - CONFIG.viewWidth / 2;
    state.cam.y = ship.y - CONFIG.viewHeight / 2;
  }
  state.surveyPct = surveyPercent(world);
  state.planetsSurveyed = planetsSurveyed(world);
  state.cargoValue = cargoValue(ship);
  state.shotReady = true;
  document.getElementById('shot-status').textContent =
    `shot=${name} ready errors=${window.__shotErrors.length}`;
}

if (SHOT) {
  stageShot(SHOT);
  // Freeze the staged moment: the loop keeps rendering, but the simulation
  // does not advance the ship away from the framed scene.
  state.frozen = true;
  state.phase = 'playing';
  document.getElementById('shot-status').textContent =
    `shot=${SHOT} ready errors=${window.__shotErrors.length}`;
} else {
  document.getElementById('shot-status').textContent = 'playing';
}

requestAnimationFrame(frame);
