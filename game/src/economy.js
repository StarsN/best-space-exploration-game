// economy.js — one clear job: credits, station trade and fuel.
// Sell salvage, buy fuel and hull repairs. Prices are fixed and printed in the
// dock panel, so a route that earns its fuel is a decision the player makes.
import { CONFIG } from './config.js';
import { clamp } from './random.js';

export function sellCargo(ship) {
  const ore = ship.cargo.ore * CONFIG.orePrice;
  const ice = ship.cargo.ice * CONFIG.icePrice;
  const parts = ship.cargo.component * CONFIG.componentPrice;
  const earned = ore + ice + parts;
  ship.cargo.ore = 0;
  ship.cargo.ice = 0;
  ship.cargo.component = 0;
  ship.credits += earned;
  return { earned, ore, ice, parts };
}

export function buyFuel(ship, amount) {
  const want = Math.min(amount, CONFIG.fuelMax - ship.fuel);
  if (want <= 0) return { bought: 0, cost: 0 };
  const affordable = Math.floor(ship.credits / CONFIG.fuelPrice);
  const bought = Math.min(want, affordable);
  const cost = bought * CONFIG.fuelPrice;
  ship.fuel += bought;
  ship.credits -= cost;
  return { bought, cost };
}

export function buyFuelFull(ship) {
  return buyFuel(ship, CONFIG.fuelMax);
}

export function buyRepair(ship) {
  const missing = CONFIG.hullMax - ship.hull;
  if (missing <= 0) return { repaired: 0, cost: 0 };
  const affordable = Math.floor(ship.credits / CONFIG.repairPrice);
  const repaired = Math.min(missing, affordable);
  const cost = repaired * CONFIG.repairPrice;
  ship.hull += repaired;
  ship.credits -= cost;
  return { repaired, cost };
}

export function buyRepairFull(ship) {
  return buyRepair(ship);
}

// Scoop hydrogen free from the ringed giant's upper atmosphere. Slow, and
// the giant pulls: the pilot trades time and position for free fuel.
export function scoopFuel(ship, world, dt) {
  const giant = world.gasGiant;
  if (!giant) return 0;
  const d = Math.hypot(ship.x - giant.x, ship.y - giant.y);
  const band = giant.radius + 260;
  if (d > band || d < giant.radius + 30) return 0;
  if (ship.fuel >= CONFIG.fuelMax) return 0;
  const gained = CONFIG.fuelScoopRate * dt;
  ship.fuel = clamp(ship.fuel + gained, 0, CONFIG.fuelMax);
  return gained;
}

export function canAffordRescue(ship) {
  return ship.credits >= CONFIG.rescueCost;
}
