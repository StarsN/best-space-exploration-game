// render.js — one clear job: draw everything on the canvas.
// Parallax starfield, planets that read as places, the ship, the HUD, the
// minimap, the discovery log and every screen. No game logic lives here:
// main.js hands it a snapshot of state and it paints that state.
import { CONFIG, CARGO_NAMES } from './config.js';
import { clamp } from './random.js';
import { cargoUsed } from './ship.js';
import { formatClock } from './scan.js';

function circle(ctx, x, y, radius, fill) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function ring(ctx, x, y, radius, stroke, width) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.stroke();
}

function drawPlanet(ctx, planet, cam, time) {
  const sx = planet.x - cam.x;
  const sy = planet.y - cam.y;
  if (sx < -planet.radius - 300 || sx > CONFIG.viewWidth + 300) return;
  if (sy < -planet.radius - 300 || sy > CONFIG.viewHeight + 300) return;

  // Atmosphere glow.
  const glow = ctx.createRadialGradient(sx, sy, planet.radius * 0.7, sx, sy, planet.radius * 1.5);
  glow.addColorStop(0, planet.color + '44');
  glow.addColorStop(1, planet.color + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - planet.radius * 1.6, sy - planet.radius * 1.6, planet.radius * 3.2, planet.radius * 3.2);

  circle(ctx, sx, sy, planet.radius, planet.color);

  // Surface character per kind: craters, bands, seas, caps, lava cracks.
  ctx.save();
  ctx.beginPath();
  ctx.arc(sx, sy, planet.radius, 0, Math.PI * 2);
  ctx.clip();
  if (planet.kind === 'lava') {
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      const a = i * 1.3 + 0.4;
      ctx.beginPath();
      ctx.moveTo(sx + Math.cos(a) * planet.radius * 0.3, sy + Math.sin(a) * planet.radius * 0.3);
      ctx.lineTo(sx + Math.cos(a + 0.9) * planet.radius * 0.9, sy + Math.sin(a + 0.6) * planet.radius * 0.9);
      ctx.stroke();
    }
  } else if (planet.kind === 'ringed') {
    ctx.fillStyle = '#b98d4f';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(sx - planet.radius, sy - planet.radius * 0.55 + i * planet.radius * 0.28, planet.radius * 2, planet.radius * 0.12);
    }
  } else if (planet.kind === 'terra' || planet.kind === 'ocean') {
    ctx.fillStyle = planet.kind === 'terra' ? '#3f7d4e' : '#2f6db3';
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + 0.8;
      circle(ctx, sx + Math.cos(a) * planet.radius * 0.5, sy + Math.sin(a) * planet.radius * 0.45, planet.radius * 0.28, planet.kind === 'terra' ? '#3f7d4e' : '#2f6db3');
    }
  } else if (planet.kind === 'ice') {
    ctx.fillStyle = '#e8f4fa';
    ctx.fillRect(sx - planet.radius, sy - planet.radius * 0.8, planet.radius * 2, planet.radius * 0.22);
    ctx.fillRect(sx - planet.radius, sy + planet.radius * 0.6, planet.radius * 2, planet.radius * 0.2);
  } else if (planet.kind === 'desert') {
    ctx.fillStyle = '#b57e3e';
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + 0.3;
      circle(ctx, sx + Math.cos(a) * planet.radius * 0.45, sy + Math.sin(a) * planet.radius * 0.4, planet.radius * 0.3, '#b57e3e');
    }
  }
  // Night side shading.
  const shade = ctx.createLinearGradient(sx - planet.radius, sy, sx + planet.radius, sy);
  shade.addColorStop(0, 'rgba(0,0,0,0.42)');
  shade.addColorStop(0.55, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(255,255,255,0.10)');
  ctx.fillStyle = shade;
  ctx.fillRect(sx - planet.radius, sy - planet.radius, planet.radius * 2, planet.radius * 2);
  ctx.restore();

  // Rings for the ringed giant.
  if (planet.kind === 'ringed') {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-0.35);
    ctx.strokeStyle = '#d9bd8a';
    ctx.lineWidth = 10;
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.ellipse(0, 0, planet.radius * 1.85, planet.radius * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#8a6d3f';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(0, 0, planet.radius * 1.5, planet.radius * 0.4, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Survey ring: a thin gold arc showing progress.
  if (planet.surveyed > 0 && planet.surveyed < 100) {
    ctx.beginPath();
    ctx.arc(sx, sy, planet.radius + 12, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * planet.surveyed) / 100);
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  if (planet.surveyed >= 100) {
    ring(ctx, sx, sy, planet.radius + 12, '#7be495', 3);
  }

  // Name label.
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#dfe9f5';
  ctx.fillText(planet.name, sx, sy - planet.radius - 18);
  if (planet.surveyed >= 100) {
    ctx.fillStyle = '#7be495';
    ctx.fillText('SURVEYED ✓', sx, sy - planet.radius - 34);
  } else if (planet.discovered) {
    ctx.fillStyle = '#ffd166';
    ctx.fillText(`${Math.floor(planet.surveyed)}% surveyed`, sx, sy - planet.radius - 34);
  }
}

function drawStar(ctx, star, cam, time) {
  const sx = star.x - cam.x;
  const sy = star.y - cam.y;
  const pulse = 1 + Math.sin(time * 0.8) * 0.02;
  const glow = ctx.createRadialGradient(sx, sy, star.radius * 0.4, sx, sy, star.radius * 2.4);
  glow.addColorStop(0, 'rgba(255, 214, 130, 0.55)');
  glow.addColorStop(0.4, 'rgba(255, 170, 60, 0.18)');
  glow.addColorStop(1, 'rgba(255, 170, 60, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - star.radius * 2.5, sy - star.radius * 2.5, star.radius * 5, star.radius * 5);
  circle(ctx, sx, sy, star.radius * pulse, '#ffdf8e');
  circle(ctx, sx, sy, star.radius * 0.82 * pulse, '#fff3c4');
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9b0';
  ctx.fillText('KESTREL', sx, sy - star.radius - 22);
}

function drawStation(ctx, station, cam, time) {
  const sx = station.x - cam.x;
  const sy = station.y - cam.y;
  // Docking ring.
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(time * 0.15);
  ring(ctx, 0, 0, station.radius, '#9fc4e8', 5);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    circle(ctx, Math.cos(a) * station.radius, Math.sin(a) * station.radius, 6, '#cfe6ff');
  }
  ctx.rotate(-time * 0.15);
  ctx.fillStyle = '#33506e';
  ctx.fillRect(-16, -10, 32, 20);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(-16, -10, 32, 4);
  ctx.restore();
  // Blinking dock beacon.
  if (Math.sin(time * 4) > 0) circle(ctx, sx, sy - station.radius - 10, 4, '#7be495');
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#dfe9f5';
  ctx.fillText(station.name, sx, sy - station.radius - 26);
  ctx.fillStyle = '#9fc4e8';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('STATION — press E to dock', sx, sy + station.radius + 22);
}

function drawAsteroid(ctx, rock, cam, time) {
  const sx = rock.x - cam.x;
  const sy = rock.y - cam.y;
  if (sx < -60 || sx > CONFIG.viewWidth + 60 || sy < -60 || sy > CONFIG.viewHeight + 60) return;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(rock.rot + time * rock.spin);
  ctx.fillStyle = rock.kind === 'ore' ? '#8a7a66' : '#b8d4e0';
  ctx.beginPath();
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = rock.radius * (0.78 + ((rock.seed * 997 + i * 131) % 10) / 40);
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  if (rock.kind === 'ore') {
    ctx.fillStyle = '#ffd166';
    circle(ctx, -rock.radius * 0.3, rock.radius * 0.2, 3, '#ffd166');
    circle(ctx, rock.radius * 0.35, -rock.radius * 0.25, 2.5, '#ffd166');
  }
  ctx.restore();
  if (rock.oreLeft <= 0) {
    ctx.font = '10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8fa3b8';
    ctx.fillText('depleted', sx, sy + rock.radius + 12);
  }
}

function drawDerelict(ctx, wreck, cam, time) {
  if (!wreck.revealed) return;
  const sx = wreck.x - cam.x;
  const sy = wreck.y - cam.y;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(wreck.rot);
  ctx.fillStyle = wreck.salvaged ? '#4a5568' : '#7a6a9a';
  ctx.fillRect(-26, -8, 52, 16);
  ctx.fillRect(-34, -4, 12, 8);
  ctx.fillStyle = wreck.salvaged ? '#2d3748' : '#b79ce0';
  ctx.fillRect(14, -5, 12, 10);
  ctx.restore();
  const glowPulse = 0.5 + Math.sin(time * 2.5) * 0.5;
  if (!wreck.salvaged) {
    circle(ctx, sx, sy, 10 + glowPulse * 6, `rgba(183, 156, 224, ${0.25 + glowPulse * 0.2})`);
  }
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = wreck.salvaged ? '#8fa3b8' : '#d9c8f5';
  ctx.fillText(wreck.salvaged ? `${wreck.name} (salvaged)` : `${wreck.name} — press E to salvage`, sx, sy - 42);
}

function drawAnomaly(ctx, anomaly, cam, time) {
  if (!anomaly.revealed) return;
  const sx = anomaly.x - cam.x;
  const sy = anomaly.y - cam.y;
  const pulse = 0.5 + Math.sin(time * 3) * 0.5;
  circle(ctx, sx, sy, anomaly.radius + pulse * 10, `rgba(123, 228, 149, ${0.12 + pulse * 0.12})`);
  ring(ctx, sx, sy, anomaly.radius, '#7be495', 2);
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#b8f5cb';
  ctx.fillText(`? ${anomaly.name}`, sx, sy - anomaly.radius - 12);
}

function drawShip(ctx, ship, cam) {
  const sx = ship.x - cam.x;
  const sy = ship.y - cam.y;
  // Exhaust trail.
  for (const p of ship.trail) {
    const alpha = clamp(p.life / 0.5, 0, 1) * 0.6;
    circle(ctx, p.x - cam.x, p.y - cam.y, 3 + (1 - alpha) * 4, `rgba(255, 170, 80, ${alpha})`);
  }
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ship.angle);
  if (ship.thrusting) {
    ctx.fillStyle = '#ffab4a';
    ctx.beginPath();
    ctx.moveTo(-14, 5);
    ctx.lineTo(-26 - Math.random() * 8, 0);
    ctx.lineTo(-14, -5);
    ctx.closePath();
    ctx.fill();
  }
  // SSV Kestrel silhouette: dart hull, swept wings, gold trim.
  ctx.fillStyle = '#dfe9f5';
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-10, 10);
  ctx.lineTo(-14, 4);
  ctx.lineTo(-14, -4);
  ctx.lineTo(-10, -10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#4f8fd0';
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-6, 6);
  ctx.lineTo(-6, -6);
  ctx.closePath();
  ctx.fill();
  circle(ctx, 6, 0, 3, '#ffd166');
  ctx.restore();

  // Stranded / destroyed markers.
  if (ship.stranded) {
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff9d9d';
    ctx.fillText('STRANDED — press R for rescue beacon (50 cr)', sx, sy - 30);
  }
}

function drawScanPulse(ctx, pulse, cam) {
  if (!pulse) return;
  const sx = pulse.x - cam.x;
  const sy = pulse.y - cam.y;
  const alpha = clamp(1 - pulse.radius / pulse.maxRadius, 0, 1);
  ring(ctx, sx, sy, pulse.radius, `rgba(127, 200, 255, ${0.55 * alpha})`, 3);
  ring(ctx, sx, sy, pulse.radius * 0.75, `rgba(127, 200, 255, ${0.3 * alpha})`, 1.5);
}

function bar(ctx, x, y, w, h, frac, fill, label, text) {
  ctx.fillStyle = 'rgba(10, 18, 32, 0.72)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 2, y + 2, Math.max(0, (w - 4) * clamp(frac, 0, 1)), h - 4);
  ctx.strokeStyle = '#3a5a7a';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#dfe9f5';
  ctx.fillText(label, x + 6, y + h / 2 + 4);
  if (text) {
    ctx.textAlign = 'right';
    ctx.fillText(text, x + w - 6, y + h / 2 + 4);
    ctx.textAlign = 'left';
  }
}

function drawHud(ctx, state) {
  const { ship, world, secondsLeft, surveyPct, flareActive, navTarget, scanCooldown } = state;
  ctx.textAlign = 'left';

  // Top-left: ship status.
  ctx.fillStyle = 'rgba(8, 14, 26, 0.66)';
  ctx.fillRect(12, 12, 340, 128);
  ctx.strokeStyle = '#3a5a7a';
  ctx.strokeRect(12, 12, 340, 128);
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('SSV KESTREL — SURVEY SHIP', 22, 32);
  bar(ctx, 22, 42, 320, 18, ship.fuel / CONFIG.fuelMax, ship.fuel < 20 ? '#e2574c' : '#4f8fd0', 'FUEL', `${Math.floor(ship.fuel)}`);
  bar(ctx, 22, 64, 320, 18, ship.hull / CONFIG.hullMax, ship.hull < 30 ? '#e2574c' : '#7be495', 'HULL', `${Math.floor(ship.hull)}`);
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillStyle = '#dfe9f5';
  ctx.fillText(`Credits  ${Math.floor(ship.credits)} cr`, 22, 102);
  ctx.fillText(`Cargo  ${cargoUsed(ship)}/${CONFIG.cargoMax} · ${state.cargoValue} cr`, 22, 122);
  ctx.fillStyle = '#ffd166';
  ctx.fillText(`Survey  ${surveyPct}% · ${state.planetsSurveyed}/${CONFIG.planetsToSurvey}`, 212, 102);
  ctx.fillStyle = '#b79ce0';
  ctx.fillText(`Artifacts  ${ship.cargo.artifact}/${CONFIG.artifactsToFind}`, 212, 122);

  // Top-center: mission clock + flare warning.
  ctx.textAlign = 'center';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillStyle = secondsLeft < 120 ? '#ff9d9d' : '#dfe9f5';
  ctx.fillText(formatClock(secondsLeft), CONFIG.viewWidth / 2, 34);
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillStyle = '#9fc4e8';
  ctx.fillText('SURVEY WINDOW', CONFIG.viewWidth / 2, 52);
  if (flareActive) {
    ctx.fillStyle = '#ff9d4d';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillText('⚠ SOLAR FLARE — SCANNER BLINDED', CONFIG.viewWidth / 2, 74);
  }
  if (scanCooldown > 0) {
    ctx.fillStyle = '#8fa3b8';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(`scan recharging ${scanCooldown.toFixed(1)}s`, CONFIG.viewWidth / 2, 92);
  }

  // Bottom-left: controls reminder.
  ctx.textAlign = 'left';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = '#9fc4e8';
  ctx.fillText('W thrust · A/D steer · S brake · SPACE scan · E mine / salvage / dock · click: set course · M map · H help', 14, CONFIG.viewHeight - 14);
  if (navTarget) {
    ctx.fillStyle = '#ffd166';
    ctx.fillText(`Course set → ${Math.round(Math.hypot(navTarget.x - ship.x, navTarget.y - ship.y))} units`, 14, CONFIG.viewHeight - 34);
  }
  if (state.hint) {
    ctx.fillStyle = '#ffd166';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(state.hint, 14, CONFIG.viewHeight - 54);
  }

  // Right: discovery log.
  const logX = CONFIG.viewWidth - 322;
  ctx.fillStyle = 'rgba(8, 14, 26, 0.66)';
  ctx.fillRect(logX, 12, 310, 196);
  ctx.strokeStyle = '#3a5a7a';
  ctx.strokeRect(logX, 12, 310, 196);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('DISCOVERY LOG', logX + 12, 32);
  ctx.font = '12px system-ui, sans-serif';
  let ly = 52;
  if (state.log.length === 0) {
    ctx.fillStyle = '#8fa3b8';
    ctx.fillText('Nothing found yet. Press SPACE to scan.', logX + 12, ly);
  }
  for (const entry of state.log.slice(0, 6)) {
    ctx.fillStyle = '#7fb8e8';
    ctx.fillText(entry.time, logX + 12, ly);
    ctx.fillStyle = '#dfe9f5';
    const text = entry.text.length > 44 ? entry.text.slice(0, 43) + '…' : entry.text;
    ctx.fillText(text, logX + 62, ly);
    ly += 20;
  }

  drawMinimap(ctx, state);
}

function drawMinimap(ctx, state) {
  const { ship, world, navTarget } = state;
  const size = CONFIG.minimapSize;
  const x0 = CONFIG.viewWidth - size - 12;
  const y0 = 220;
  const scale = size / (CONFIG.worldRadius * 2);
  const toMap = (x, y) => [x0 + (x + CONFIG.worldRadius) * scale, y0 + (y + CONFIG.worldRadius) * scale];

  ctx.fillStyle = 'rgba(8, 14, 26, 0.72)';
  ctx.fillRect(x0, y0, size, size);
  ctx.strokeStyle = '#3a5a7a';
  ctx.strokeRect(x0, y0, size, size);
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillStyle = '#9fc4e8';
  ctx.textAlign = 'left';
  ctx.fillText('KESTREL REACH', x0 + 6, y0 + 14);

  const [starX, starY] = toMap(0, 0);
  circle(ctx, starX, starY, 4, '#ffdf8e');
  for (const planet of world.planets) {
    const [px, py] = toMap(planet.x, planet.y);
    circle(ctx, px, py, planet.surveyed >= 100 ? 4 : 3, planet.surveyed >= 100 ? '#7be495' : planet.color);
  }
  for (const station of world.stations) {
    const [sx, sy] = toMap(station.x, station.y);
    ctx.fillStyle = '#9fc4e8';
    ctx.fillRect(sx - 3, sy - 3, 6, 6);
  }
  for (const wreck of world.derelicts) {
    if (!wreck.revealed || wreck.salvaged) continue;
    const [wx, wy] = toMap(wreck.x, wreck.y);
    circle(ctx, wx, wy, 3, '#b79ce0');
  }
  if (navTarget) {
    const [nx, ny] = toMap(navTarget.x, navTarget.y);
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(nx - 5, ny);
    ctx.lineTo(nx + 5, ny);
    ctx.moveTo(nx, ny - 5);
    ctx.lineTo(nx, ny + 5);
    ctx.stroke();
  }
  const [shipX, shipY] = toMap(ship.x, ship.y);
  circle(ctx, shipX, shipY, 4, '#ffffff');
  ring(ctx, shipX, shipY, 6, '#ffd166', 1.5);
  // Viewport rectangle.
  ctx.strokeStyle = 'rgba(223, 233, 245, 0.35)';
  ctx.strokeRect(x0, y0, size, size);
}

function drawDockPanel(ctx, state) {
  const { ship } = state;
  const w = 460;
  const h = 300;
  const x = (CONFIG.viewWidth - w) / 2;
  const y = (CONFIG.viewHeight - h) / 2;
  ctx.fillStyle = 'rgba(8, 14, 26, 0.94)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  ctx.textAlign = 'left';
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText(`DOCKED — ${ship.dockedAt.name}`, x + 20, y + 34);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = '#dfe9f5';
  const lines = [
    `Credits: ${Math.floor(ship.credits)} cr`,
    `Cargo: ore ${ship.cargo.ore} · ice ${ship.cargo.ice} · components ${ship.cargo.component} · artifacts ${ship.cargo.artifact}`,
    `Cargo value: ${state.cargoValue} cr  (ore 6 · ice 4 · component 25)`,
    `Fuel: ${Math.floor(ship.fuel)}/${CONFIG.fuelMax} — 1 cr per unit`,
    `Hull: ${Math.floor(ship.hull)}/${CONFIG.hullMax} — 2 cr per point`,
    '',
    '1  Sell all cargo      2  Refuel full      3  Repair hull',
    'U  Undock and fly on',
  ];
  let ly = y + 62;
  for (const line of lines) {
    ctx.fillText(line, x + 20, ly);
    ly += 24;
  }
  ctx.fillStyle = '#8fa3b8';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('Trade keys work while docked. The survey window keeps running.', x + 20, y + h - 16);
}

function drawBigMap(ctx, state) {
  const { ship, world, navTarget } = state;
  ctx.fillStyle = 'rgba(4, 8, 16, 0.88)';
  ctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
  ctx.textAlign = 'left';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('KESTREL REACH — SYSTEM MAP  (M to close)', 24, 40);
  const cx = CONFIG.viewWidth / 2;
  const cy = CONFIG.viewHeight / 2 + 10;
  const scale = 340 / CONFIG.worldRadius;
  const toMap = (x, y) => [cx + x * scale, cy + y * scale];
  ring(ctx, cx, cy, CONFIG.worldRadius * scale, 'rgba(159, 196, 232, 0.4)', 1);
  const [starX, starY] = toMap(0, 0);
  circle(ctx, starX, starY, 12, '#ffdf8e');
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillStyle = '#ffe9b0';
  ctx.fillText('Kestrel', starX + 16, starY + 4);
  for (const planet of world.planets) {
    const [px, py] = toMap(planet.x, planet.y);
    circle(ctx, px, py, 9, planet.color);
    ctx.fillStyle = '#dfe9f5';
    ctx.fillText(`${planet.name} — ${Math.floor(planet.surveyed)}%`, px + 13, py + 4);
  }
  for (const station of world.stations) {
    const [sx, sy] = toMap(station.x, station.y);
    ctx.fillStyle = '#9fc4e8';
    ctx.fillRect(sx - 5, sy - 5, 10, 10);
    ctx.fillText(station.name, sx + 12, sy + 4);
  }
  for (const wreck of world.derelicts) {
    if (!wreck.revealed) continue;
    const [wx, wy] = toMap(wreck.x, wreck.y);
    ctx.fillStyle = wreck.salvaged ? '#4a5568' : '#b79ce0';
    ctx.fillText(wreck.salvaged ? '✕ wreck' : '◆ wreck', wx + 8, wy);
  }
  if (navTarget) {
    const [nx, ny] = toMap(navTarget.x, navTarget.y);
    ctx.strokeStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(nx - 7, ny);
    ctx.lineTo(nx + 7, ny);
    ctx.moveTo(nx, ny - 7);
    ctx.lineTo(nx, ny + 7);
    ctx.stroke();
  }
  const [shipX, shipY] = toMap(ship.x, ship.y);
  circle(ctx, shipX, shipY, 6, '#ffffff');
  ring(ctx, shipX, shipY, 10, '#ffd166', 2);
  ctx.fillStyle = '#dfe9f5';
  ctx.fillText('SSV Kestrel (you)', shipX + 14, shipY + 4);
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(4, 8, 16, 0.9)';
  ctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
  ctx.textAlign = 'left';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('HOW TO SURVEY THE REACH', 60, 80);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#dfe9f5';
  const lines = [
    'Your mission: survey all 6 planets and recover 3 alien artifacts before the survey window closes.',
    '',
    'W / ↑  thrust          A / D  steer          S / ↓  brake',
    'SPACE  scan pulse — reveals planets, wrecks and anomalies nearby',
    'E  hold to mine an asteroid or salvage a wreck · press near a station to dock',
    'Click anywhere to set a course marker on the map',
    'M  system map          P  pause          H  this help',
    '',
    'Fuel burns when you thrust or scan. Refuel at stations (1 cr/unit) or scoop',
    'free hydrogen in the ringed giant\'s upper atmosphere — slowly, and the giant pulls.',
    'Sell ore, ice and components at stations. A full survey pays a 30 cr bonus;',
    'each artifact pays 40 cr. Solar flares blind your scanner; showers in the belts',
    'chip your hull. Run out of fuel adrift and you must pay 50 cr for a rescue beacon.',
    '',
    'Press H to fly again.',
  ];
  let ly = 120;
  for (const line of lines) {
    ctx.fillText(line, 60, ly);
    ly += 28;
  }
}

function drawTitle(ctx, state) {
  ctx.fillStyle = '#05080f';
  ctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
  // Decorative starfield + big planet for the title.
  for (const s of state.world.backgroundStars.slice(0, 200)) {
    const x = ((s.x % CONFIG.viewWidth) + CONFIG.viewWidth) % CONFIG.viewWidth;
    const y = ((s.y % CONFIG.viewHeight) + CONFIG.viewHeight) % CONFIG.viewHeight;
    circle(ctx, x, y, s.size, 'rgba(223, 233, 245, 0.8)');
  }
  const planet = state.world.planets[5];
  drawPlanet(ctx, { ...planet, x: 1020, y: 620, surveyed: 0, discovered: false }, { x: 0, y: 0 }, 0);
  ctx.textAlign = 'left';
  ctx.font = '700 54px system-ui, sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('STARFALL', 70, 210);
  ctx.fillText('SALVAGE', 70, 272);
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillStyle = '#dfe9f5';
  ctx.fillText('Deep-range survey of the Kestrel Reach', 72, 316);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = '#9fc4e8';
  const lines = [
    'Survey 6 planets. Recover 3 alien artifacts. Mind your fuel.',
    'Scan to reveal, mine to earn, dock to trade — before the window closes.',
    '',
    'W thrust · A/D steer · S brake · SPACE scan · E mine / salvage / dock',
    'Click to set a course · M map · H help',
  ];
  let ly = 360;
  for (const line of lines) {
    ctx.fillText(line, 72, ly);
    ly += 28;
  }
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillStyle = '#7be495';
  const blink = Math.sin(state.time * 3) > -0.2;
  if (blink) ctx.fillText('▶  PRESS ENTER OR CLICK TO LAUNCH', 72, 560);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = '#8fa3b8';
  ctx.fillText('A static-files game: no network, no accounts, no downloads. Your ship, your fuel, your log.', 72, 600);
}

function drawEndScreen(ctx, state) {
  const won = state.phase === 'won';
  ctx.fillStyle = won ? 'rgba(6, 26, 14, 0.88)' : 'rgba(26, 8, 8, 0.88)';
  ctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
  ctx.textAlign = 'center';
  ctx.font = '700 44px system-ui, sans-serif';
  ctx.fillStyle = won ? '#7be495' : '#ff9d9d';
  ctx.fillText(won ? 'MISSION COMPLETE' : state.ship.destroyed ? 'SHIP LOST' : 'SURVEY WINDOW CLOSED', CONFIG.viewWidth / 2, 220);
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillStyle = '#dfe9f5';
  const lines = won
    ? [
        'All six planets surveyed. All three artifacts home in the hold.',
        `Survey ${state.surveyPct}% · Artifacts ${state.ship.cargo.artifact}/3 · Credits ${Math.floor(state.ship.credits)} cr`,
        `Time to spare: ${formatClock(state.secondsLeft)} · Score ${state.score}`,
        '',
        'The Kestrel Reach is charted — and it was charted by you.',
      ]
    : state.ship.destroyed
      ? [
          'Hull integrity reached zero in the dark between worlds.',
          `Survey ${state.surveyPct}% · Artifacts ${state.ship.cargo.artifact}/3 · Credits ${Math.floor(state.ship.credits)} cr`,
          '',
          'The Reach keeps its wrecks. Press R to survey again.',
        ]
      : [
          'The window closed with the survey unfinished.',
          `Survey ${state.surveyPct}% · Artifacts ${state.ship.cargo.artifact}/3 · Credits ${Math.floor(state.ship.credits)} cr`,
          '',
          'Press R to fly the Reach again.',
        ];
  let ly = 280;
  for (const line of lines) {
    ctx.fillText(line, CONFIG.viewWidth / 2, ly);
    ly += 34;
  }
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('Press R to start a new survey', CONFIG.viewWidth / 2, 520);
}

export function render(ctx, state) {
  const { ship, world, cam, time } = state;
  ctx.clearRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);

  if (state.phase === 'title') {
    drawTitle(ctx, state);
    return;
  }

  // Space background.
  ctx.fillStyle = '#05080f';
  ctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);

  // Parallax starfield.
  for (const s of world.backgroundStars) {
    const x = (s.x - cam.x * s.depth) % CONFIG.viewWidth;
    const y = (s.y - cam.y * s.depth) % CONFIG.viewHeight;
    const px = x < 0 ? x + CONFIG.viewWidth : x;
    const py = y < 0 ? y + CONFIG.viewHeight : y;
    const tw = 0.55 + Math.sin(time * 1.5 + s.twinkle) * 0.45;
    ctx.fillStyle = `rgba(223, 233, 245, ${0.35 + tw * 0.5})`;
    ctx.fillRect(px, py, s.size, s.size);
  }

  // Flare tint.
  if (state.flareActive) {
    ctx.fillStyle = 'rgba(255, 120, 40, 0.06)';
    ctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
  }

  drawStar(ctx, world.star, cam, time);
  for (const planet of world.planets) drawPlanet(ctx, planet, cam, time);
  for (const station of world.stations) drawStation(ctx, station, cam, time);
  for (const rock of world.asteroids) drawAsteroid(ctx, rock, cam, time);
  for (const wreck of world.derelicts) drawDerelict(ctx, wreck, cam, time);
  for (const anomaly of world.anomalies) drawAnomaly(ctx, anomaly, cam, time);

  // Nav target marker + line.
  if (state.navTarget) {
    const tx = state.navTarget.x - cam.x;
    const ty = state.navTarget.y - cam.y;
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ship.x - cam.x, ship.y - cam.y);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ring(ctx, tx, ty, 12, '#ffd166', 2);
    ring(ctx, tx, ty, 4, '#ffd166', 2);
  }

  // Scan pulse + scoop ring.
  drawScanPulse(ctx, state.scanner.pulse, cam);
  if (state.scooping) {
    const giant = world.gasGiant;
    ring(ctx, giant.x - cam.x, giant.y - cam.y, giant.radius + 260, 'rgba(123, 228, 149, 0.5)', 2);
  }

  drawShip(ctx, ship, cam);
  drawHud(ctx, state);

  if (ship.dockedAt) drawDockPanel(ctx, state);
  if (state.showMap) drawBigMap(ctx, state);
  if (state.showHelp) drawHelp(ctx);
  if (state.phase === 'won' || state.phase === 'lost') drawEndScreen(ctx, state);
  if (state.paused && state.phase === 'playing') {
    ctx.fillStyle = 'rgba(4, 8, 16, 0.6)';
    ctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
    ctx.textAlign = 'center';
    ctx.font = '700 34px system-ui, sans-serif';
    ctx.fillStyle = '#dfe9f5';
    ctx.fillText('PAUSED — press P to fly', CONFIG.viewWidth / 2, CONFIG.viewHeight / 2);
  }
}
