// salvage.js — one clear job: mining asteroids and stripping derelict wrecks.
// Hold E near a rock to mine it; hold E near a revealed wreck to salvage it.
// Yields go into the cargo hold the economy then sells at a station.
import { CONFIG } from './config.js';
import { addCargo, cargoFree } from './ship.js';
import { distance } from './random.js';
import { logDiscovery } from './scan.js';

export function createSalvage() {
  return {
    mining: null, // { target, secondsLeft, kind } while a channel runs
    message: '',
    messageUntil: 0,
  };
}

export function nearestMineable(world, ship) {
  let best = null;
  let bestD = Infinity;
  for (const rock of world.asteroids) {
    if (rock.oreLeft <= 0) continue;
    const d = distance(ship.x, ship.y, rock.x, rock.y) - rock.radius;
    if (d < CONFIG.mineRange && d < bestD) {
      bestD = d;
      best = rock;
    }
  }
  return best;
}

export function nearestSalvageable(world, ship) {
  for (const wreck of world.derelicts) {
    if (wreck.salvaged || !wreck.revealed) continue;
    const d = distance(ship.x, ship.y, wreck.x, wreck.y) - wreck.radius;
    if (d < CONFIG.mineRange + 40) return wreck;
  }
  return null;
}

export function updateSalvage(salvage, ship, world, holdingInteract, dt, log, clockText, now) {
  salvage.message = now < salvage.messageUntil ? salvage.message : '';

  const wreck = nearestSalvageable(world, ship);
  const rock = wreck ? null : nearestMineable(world, ship);

  if (!holdingInteract || ship.dockedAt || ship.destroyed || ship.stranded) {
    salvage.mining = null;
    return;
  }
  if (!wreck && !rock) {
    salvage.mining = null;
    return;
  }

  const target = wreck ?? rock;
  const kind = wreck ? 'wreck' : rock.kind;
  if (!salvage.mining || salvage.mining.target !== target) {
    salvage.mining = { target, secondsLeft: CONFIG.mineSeconds, kind };
  }
  salvage.mining.secondsLeft -= dt;

  if (salvage.mining.secondsLeft <= 0) {
    salvage.mining = null;
    if (wreck) {
      wreck.salvaged = true;
      const taken = addCargo(ship, 'artifact', 1);
      if (taken > 0) {
        ship.credits += CONFIG.artifactBonus;
        logDiscovery(log, clockText, `Artifact recovered from ${wreck.name} (+${CONFIG.artifactBonus} cr).`);
      }
      const parts = addCargo(ship, 'component', 1);
      if (parts > 0) logDiscovery(log, clockText, 'Salvaged a component from the wreck.');
      if (taken === 0 && parts === 0) {
        salvage.message = 'Cargo hold full — sell at a station.';
        salvage.messageUntil = now + 2.5;
      }
    } else {
      rock.oreLeft -= 1;
      const kindName = rock.kind === 'ore' ? 'ore' : 'ice';
      const got = addCargo(ship, kindName, CONFIG.mineYieldOre);
      if (got > 0) {
        salvage.message = `Mined ${got} ${kindName === 'ore' ? 'titanium ore' : 'water ice'}.`;
        salvage.messageUntil = now + 1.5;
      } else {
        salvage.message = 'Cargo hold full — sell at a station.';
        salvage.messageUntil = now + 2.5;
      }
    }
  }
}

export function cargoValue(ship) {
  return (
    ship.cargo.ore * CONFIG.orePrice +
    ship.cargo.ice * CONFIG.icePrice +
    ship.cargo.component * CONFIG.componentPrice
  );
}

export function cargoIsFull(ship) {
  return cargoFree(ship) <= 0;
}
