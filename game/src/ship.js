// ship.js — one clear job: the survey ship itself.
// Newtonian thrust and drift, fuel burn, hull damage, docking and rescue.
// The ship never reads input directly: main.js hands it a control object.
import { CONFIG } from './config.js';
import { clamp } from './random.js';

export function createShip(world) {
  const station = world.stations[0];
  return {
    // Start docked beside Port Meridian, nose pointing out-system.
    x: station.x + 90,
    y: station.y + 40,
    vx: 0,
    vy: 0,
    angle: -0.5,
    fuel: CONFIG.fuelMax,
    hull: CONFIG.hullMax,
    credits: CONFIG.startCredits,
    cargo: { ore: 0, ice: 0, component: 0, artifact: 0 },
    dockedAt: null,
    thrusting: false,
    collisionCooldown: 0,
    stranded: false,
    destroyed: false,
    trail: [],
  };
}

export function cargoUsed(ship) {
  return ship.cargo.ore + ship.cargo.ice + ship.cargo.component + ship.cargo.artifact;
}

export function cargoFree(ship) {
  return CONFIG.cargoMax - cargoUsed(ship);
}

export function addCargo(ship, kind, amount) {
  const room = cargoFree(ship);
  const taken = Math.min(room, amount);
  if (taken > 0) ship.cargo[kind] += taken;
  return taken;
}

export function updateShip(ship, controls, dt, world) {
  if (ship.dockedAt || ship.destroyed || ship.stranded) {
    ship.thrusting = false;
    return;
  }
  ship.collisionCooldown = Math.max(0, ship.collisionCooldown - dt);

  if (controls.left) ship.angle -= CONFIG.rotateSpeed * dt;
  if (controls.right) ship.angle += CONFIG.rotateSpeed * dt;

  ship.thrusting = false;
  if (controls.thrust && ship.fuel > 0) {
    ship.vx += Math.cos(ship.angle) * CONFIG.thrustAccel * dt;
    ship.vy += Math.sin(ship.angle) * CONFIG.thrustAccel * dt;
    ship.fuel = Math.max(0, ship.fuel - CONFIG.fuelBurnPerSecond * dt);
    ship.thrusting = true;
  }
  if (controls.brake) {
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > 0) {
      const cut = Math.min(speed, CONFIG.brakeStrength * dt);
      ship.vx -= (ship.vx / speed) * cut;
      ship.vy -= (ship.vy / speed) * cut;
    }
  }

  // Drag keeps top speed sane; the Reach has no friction, so this is the
  // ship's own retro-thruster governor, not physics homework.
  const dragFactor = Math.max(0, 1 - CONFIG.drag * dt);
  ship.vx *= dragFactor;
  ship.vy *= dragFactor;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > CONFIG.maxSpeed) {
    ship.vx = (ship.vx / speed) * CONFIG.maxSpeed;
    ship.vy = (ship.vy / speed) * CONFIG.maxSpeed;
  }

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;

  // The Reach ends at a soft wall: the nav computer turns the ship around.
  const dist = Math.hypot(ship.x, ship.y);
  if (dist > CONFIG.worldRadius) {
    const nx = ship.x / dist;
    const ny = ship.y / dist;
    ship.x = nx * CONFIG.worldRadius;
    ship.y = ny * CONFIG.worldRadius;
    const dot = ship.vx * nx + ship.vy * ny;
    if (dot > 0) {
      ship.vx -= 2 * dot * nx;
      ship.vy -= 2 * dot * ny;
    }
  }

  // Exhaust trail: newest first, fades in the renderer.
  if (ship.thrusting) {
    ship.trail.unshift({ x: ship.x, y: ship.y, life: 0.5 });
  }
  for (const p of ship.trail) p.life -= dt;
  while (ship.trail.length > 0 && ship.trail[ship.trail.length - 1].life <= 0) ship.trail.pop();
  if (ship.trail.length > 40) ship.trail.length = 40;

  // Out of fuel while adrift: stranded. A rescue beacon costs credits.
  if (ship.fuel <= 0 && speed < 4 && !ship.dockedAt) {
    ship.stranded = true;
  }
}

export function damageHull(ship, amount, cause) {
  if (ship.collisionCooldown > 0 || ship.destroyed) return null;
  ship.collisionCooldown = CONFIG.collisionCooldownSec;
  ship.hull = Math.max(0, ship.hull - amount);
  if (ship.hull <= 0) ship.destroyed = true;
  return { amount, cause };
}

export function tryDock(ship, world) {
  for (const station of world.stations) {
    const d = Math.hypot(station.x - ship.x, station.y - ship.y);
    if (d < station.radius + 70) {
      ship.dockedAt = station;
      ship.vx = 0;
      ship.vy = 0;
      ship.x = station.x + station.radius + 26;
      ship.y = station.y;
      return station;
    }
  }
  return null;
}

export function undock(ship) {
  ship.dockedAt = null;
}

export function rescueShip(ship, world) {
  if (!ship.stranded || ship.credits < CONFIG.rescueCost) return false;
  ship.credits -= CONFIG.rescueCost;
  const station = world.stations[0];
  ship.x = station.x + 90;
  ship.y = station.y + 40;
  ship.vx = 0;
  ship.vy = 0;
  ship.fuel = 40;
  ship.stranded = false;
  return true;
}

export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}

export function clampShip(ship) {
  ship.fuel = clamp(ship.fuel, 0, CONFIG.fuelMax);
  ship.hull = clamp(ship.hull, 0, CONFIG.hullMax);
}
