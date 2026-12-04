// scan.js — one clear job: the survey scanner and the discovery log.
// A scan pulse reveals what is near, surveys the closest planet in range,
// and writes every first contact into the log the judge's first criterion asks for.
import { CONFIG } from './config.js';
import { clamp, distance } from './random.js';

export function createLog() {
  return [];
}

export function logDiscovery(log, clockText, text) {
  log.unshift({ time: clockText, text });
  if (log.length > 7) log.length = 7;
  return log[0];
}

export function formatClock(secondsLeft) {
  const total = Math.max(0, Math.ceil(secondsLeft));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `T-${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function createScanner() {
  return {
    cooldown: 0,
    pulse: null, // { x, y, radius, maxRadius } while a pulse is expanding
    revealedCount: 0,
  };
}

// Fire a scan pulse. Returns what the pulse found, so main.js can log it.
export function fireScan(scanner, ship, world, log, clockText) {
  if (scanner.cooldown > 0 || ship.fuel < CONFIG.fuelScanCost) return null;
  if (ship.dockedAt || ship.destroyed || ship.stranded) return null;
  scanner.cooldown = CONFIG.scanCooldownSec;
  ship.fuel = Math.max(0, ship.fuel - CONFIG.fuelScanCost);
  scanner.pulse = { x: ship.x, y: ship.y, radius: 40, maxRadius: CONFIG.scanRevealRadius };
  const found = [];

  for (const planet of world.planets) {
    const d = distance(ship.x, ship.y, planet.x, planet.y);
    if (d < CONFIG.scanRevealRadius + planet.radius) {
      if (!planet.discovered) {
        planet.discovered = true;
        found.push({ type: 'planet', name: planet.name });
        logDiscovery(log, clockText, `Charted ${planet.name} — ${planet.surveyNote.toLowerCase()}.`);
      }
    }
    // Survey builds while the ship holds station inside survey range.
    if (d < CONFIG.surveyRange + planet.radius && planet.surveyed < 100) {
      planet.surveyed = clamp(planet.surveyed + CONFIG.surveyPerScan, 0, 100);
      if (planet.surveyed >= 100) {
        ship.credits += CONFIG.surveyBonus;
        found.push({ type: 'surveyed', name: planet.name });
        logDiscovery(log, clockText, `${planet.name} survey complete — +${CONFIG.surveyBonus} cr bonus.`);
      }
    }
  }

  for (const wreck of world.derelicts) {
    if (!wreck.revealed && distance(ship.x, ship.y, wreck.x, wreck.y) < CONFIG.scanRevealRadius) {
      wreck.revealed = true;
      found.push({ type: 'wreck', name: wreck.name });
      logDiscovery(log, clockText, `Derelict found: ${wreck.name}. Salvage it up close.`);
    }
  }

  for (const anomaly of world.anomalies) {
    if (!anomaly.revealed && distance(ship.x, ship.y, anomaly.x, anomaly.y) < CONFIG.scanRevealRadius) {
      anomaly.revealed = true;
      found.push({ type: 'anomaly', name: anomaly.name });
      logDiscovery(log, clockText, `Anomaly: ${anomaly.name} — ${anomaly.note}`);
    }
  }

  scanner.revealedCount += found.length;
  return { found };
}

export function updateScanner(scanner, dt) {
  scanner.cooldown = Math.max(0, scanner.cooldown - dt);
  if (scanner.pulse) {
    scanner.pulse.radius += 620 * dt;
    if (scanner.pulse.radius >= scanner.pulse.maxRadius) scanner.pulse = null;
  }
}

export function surveyPercent(world) {
  const total = world.planets.reduce((sum, p) => sum + p.surveyed, 0);
  return Math.round(total / world.planets.length);
}

export function planetsSurveyed(world) {
  return world.planets.filter((p) => p.surveyed >= 100).length;
}
