// events.js — one clear job: the Reach pushing back.
// Solar flares that blind the scanner, micrometeorite showers in the belts,
// and a deep-space signal that points at the last artifact once two are found.
import { CONFIG } from './config.js';
import { distance } from './random.js';
import { logDiscovery } from './scan.js';

export function createEvents() {
  return {
    flareAt: CONFIG.flareEverySec,
    flareUntil: 0,
    flareActive: false,
    showerAt: CONFIG.showerEverySec,
    showerUntil: 0,
    showerActive: false,
    signalSent: false,
    signalTarget: null,
    elapsed: 0,
  };
}

export function updateEvents(events, ship, world, log, clockText, dt) {
  events.elapsed += dt;

  // Solar flare: scanner range halves, scooping stops, the sky burns orange.
  if (!events.flareActive && events.elapsed >= events.flareAt) {
    events.flareActive = true;
    events.flareUntil = events.elapsed + CONFIG.flareDurationSec;
    logDiscovery(log, clockText, 'SOLAR FLARE — scanner blinded, scooping offline.');
  }
  if (events.flareActive && events.elapsed >= events.flareUntil) {
    events.flareActive = false;
    events.flareAt = events.elapsed + CONFIG.flareEverySec;
    logDiscovery(log, clockText, 'Flare passed. Scanner back to full range.');
  }

  // Micrometeorite shower inside the belts: small hull pings if you linger.
  const inBelt = world.asteroids.some(
    (rock) => distance(ship.x, ship.y, rock.x, rock.y) < 500,
  );
  if (!events.showerActive && events.elapsed >= events.showerAt && inBelt) {
    events.showerActive = true;
    events.showerUntil = events.elapsed + 12;
    logDiscovery(log, clockText, 'Micrometeorite shower — hull taking hits in the belt!');
  }
  if (events.showerActive) {
    if (events.elapsed >= events.showerUntil) {
      events.showerActive = false;
      events.showerAt = events.elapsed + CONFIG.showerEverySec;
    } else if (!ship.dockedAt && !ship.destroyed) {
      // A slow bleed, not a burst: 1 hull every 2 seconds while exposed.
      events.showerTick = (events.showerTick ?? 0) + dt;
      if (events.showerTick >= 2) {
        events.showerTick = 0;
        ship.hull = Math.max(0, ship.hull - 1);
        if (ship.hull <= 0) ship.destroyed = true;
      }
    }
  }

  // Deep signal: once two artifacts are aboard, the Reach answers with a
  // bearing to the last wreck. It changes the next move, not just the log.
  if (!events.signalSent && ship.cargo.artifact >= 2) {
    const remaining = world.derelicts.find((w) => !w.salvaged);
    if (remaining) {
      events.signalSent = true;
      events.signalTarget = remaining;
      remaining.revealed = true;
      logDiscovery(log, clockText, `DEEP SIGNAL — bearing set to ${remaining.name}.`);
    }
  }
}

export function scanRangeNow(events) {
  return events.flareActive ? CONFIG.scanRange / 2 : CONFIG.scanRange;
}

export function scoopingBlocked(events) {
  return events.flareActive;
}
