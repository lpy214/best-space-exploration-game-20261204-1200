// The painter: a camera that follows the skiff across the star system, the
// planets and anomalies drawn as places, and a HUD that always shows the
// mission — fuel, hull, credits, data, chart progress, the clock, a minimap
// and the log of what was found. One canvas, one logical view of 1280x720,
// scaled to the window.

import { BODIES, CORONA, DOCK, PALETTE, SHIP, SURVEY, VIEW, WAYSTATION, WORLD } from './config.js';
import { bodyPosition, waystationPosition } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_COMPLETE = 'complete';
export const SCREEN_OVER = 'over';

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const particles = [];
  let titleDrift = 0;

  function fitCanvas() {
    const scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
    canvas.width = Math.round(VIEW.width * scale);
    canvas.height = Math.round(VIEW.height * scale);
  }
  fitCanvas();
  window.addEventListener('resize', fitCanvas);

  function cameraFor(state, screen, dt) {
    if (screen === SCREEN_TITLE) {
      titleDrift += dt * 0.02;
      return {
        x: clamp(WORLD.starX - VIEW.width / 2 + Math.cos(titleDrift) * 700, 0, WORLD.width - VIEW.width),
        y: clamp(WORLD.starY - VIEW.height / 2 + Math.sin(titleDrift * 0.7) * 420, 0, WORLD.height - VIEW.height),
      };
    }
    return {
      x: clamp(state.ship.x - VIEW.width / 2, 0, WORLD.width - VIEW.width),
      y: clamp(state.ship.y - VIEW.height / 2, 0, WORLD.height - VIEW.height),
    };
  }

  function paintStars(state, cam, time) {
    for (const star of state.stars) {
      const parallax = 0.25 + star.layer * 0.25;
      const x = (((star.x - cam.x * parallax) % WORLD.width) + WORLD.width) % WORLD.width;
      const y = (((star.y - cam.y * parallax) % WORLD.height) + WORLD.height) % WORLD.height;
      if (x < -4 || x > VIEW.width + 4 || y < -4 || y > VIEW.height + 4) continue;
      const twinkle = 0.55 + 0.45 * Math.sin(time * 1.5 + star.twinkle);
      ctx.globalAlpha = twinkle * (0.5 + star.layer * 0.25);
      ctx.fillStyle = star.layer === 0 ? '#cdd8ea' : '#ffffff';
      ctx.fillRect(x, y, star.size, star.size);
    }
    ctx.globalAlpha = 1;
  }

  function paintStar(cam) {
    const x = WORLD.starX - cam.x;
    const y = WORLD.starY - cam.y;
    const glow = ctx.createRadialGradient(x, y, WORLD.starRadius * 0.4, x, y, WORLD.starRadius * 2.6);
    glow.addColorStop(0, 'rgba(255, 190, 110, 0.55)');
    glow.addColorStop(0.4, 'rgba(255, 150, 60, 0.16)');
    glow.addColorStop(1, 'rgba(255, 150, 60, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - WORLD.starRadius * 3, y - WORLD.starRadius * 3, WORLD.starRadius * 6, WORLD.starRadius * 6);
    const core = ctx.createRadialGradient(x - 40, y - 40, 20, x, y, WORLD.starRadius);
    core.addColorStop(0, PALETTE.starCore);
    core.addColorStop(0.7, PALETTE.star);
    core.addColorStop(1, '#e08a3c');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(x, y, WORLD.starRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 243, 214, 0.9)';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HALCYON', x, y + WORLD.starRadius + 22);
  }

  function paintOrbits(cam) {
    ctx.strokeStyle = PALETTE.orbit;
    ctx.lineWidth = 1;
    for (const body of BODIES) {
      if (body.kind !== 'planet') continue;
      ctx.beginPath();
      ctx.ellipse(WORLD.starX - cam.x, WORLD.starY - cam.y, body.orbit, body.orbit * 0.82, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function paintPlanet(body, pos, cam, surveyed, time) {
    const x = pos.x - cam.x;
    const y = pos.y - cam.y;
    if (x < -220 || x > VIEW.width + 220 || y < -220 || y > VIEW.height + 220) return;
    const grad = ctx.createRadialGradient(x - body.radius * 0.35, y - body.radius * 0.4, body.radius * 0.1, x, y, body.radius);
    grad.addColorStop(0, body.color);
    grad.addColorStop(1, body.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, body.radius, 0, Math.PI * 2);
    ctx.fill();
    // Surface marks, seeded by the body's name so they never move.
    const seed = hashString(body.id);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    if (body.id === 'zephyrus') {
      ctx.fillStyle = 'rgba(255, 235, 200, 0.25)';
      for (let i = 0; i < 4; i += 1) {
        ctx.fillRect(x - body.radius, y - body.radius * 0.5 + i * body.radius * 0.34, body.radius * 2, body.radius * 0.14);
      }
      // Rings.
      ctx.strokeStyle = 'rgba(220, 190, 140, 0.55)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(x, y, body.radius * 1.55, body.radius * 0.42, -0.25, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(220, 190, 140, 0.3)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y, body.radius * 1.75, body.radius * 0.5, -0.25, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      for (let i = 0; i < 5; i += 1) {
        const a = seed * 6.28 + i * 1.7;
        const r = body.radius * (0.25 + ((seed * (i + 3)) % 0.5));
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8, body.radius * (0.1 + ((seed + i * 0.13) % 0.12)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Surveyed: a gold ring and a check. Unsurveyed: a quiet grey outline.
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = surveyed ? PALETTE.surveyed : 'rgba(139, 147, 163, 0.5)';
    ctx.beginPath();
    ctx.arc(x, y, body.radius + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = surveyed ? PALETTE.surveyed : PALETTE.text;
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${surveyed ? '✓ ' : ''}${body.name}`, x, y + body.radius + 26);
  }

  function paintAnomaly(body, pos, cam, surveyed, time) {
    const x = pos.x - cam.x;
    const y = pos.y - cam.y;
    if (x < -160 || x > VIEW.width + 160 || y < -160 || y > VIEW.height + 160) return;
    if (body.id === 'ark') {
      ctx.fillStyle = body.dark;
      ctx.fillRect(x - 30, y - 12, 60, 24);
      ctx.fillStyle = body.color;
      ctx.fillRect(x - 30, y - 12, 60, 6);
      ctx.fillStyle = Math.sin(time * 3) > 0 ? '#ff5a4e' : '#7a1f18';
      ctx.beginPath();
      ctx.arc(x + 24, y, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (body.id === 'monolith') {
      ctx.fillStyle = '#101018';
      ctx.fillRect(x - 9, y - 34, 18, 68);
      ctx.strokeStyle = '#b8f0ff';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - 9, y - 34, 18, 68);
      ctx.fillStyle = `rgba(184, 240, 255, ${0.5 + 0.4 * Math.sin(time * 2)})`;
      ctx.fillRect(x - 2, y - 34, 4, 68);
    } else {
      // Comet Ilya: head and a fading tail away from the star.
      const away = Math.atan2(y - (WORLD.starY - cam.y), x - (WORLD.starX - cam.x));
      const tail = ctx.createLinearGradient(x, y, x + Math.cos(away) * 120, y + Math.sin(away) * 120);
      tail.addColorStop(0, 'rgba(168, 216, 224, 0.5)');
      tail.addColorStop(1, 'rgba(168, 216, 224, 0)');
      ctx.fillStyle = tail;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(away + 0.25) * 120, y + Math.sin(away + 0.25) * 120);
      ctx.lineTo(x + Math.cos(away - 0.25) * 120, y + Math.sin(away - 0.25) * 120);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = body.color;
      ctx.beginPath();
      ctx.arc(x, y, body.radius * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = surveyed ? PALETTE.surveyed : 'rgba(139, 147, 163, 0.5)';
    ctx.beginPath();
    ctx.arc(x, y, body.radius + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = surveyed ? PALETTE.surveyed : PALETTE.text;
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${surveyed ? '✓ ' : ''}${body.name}`, x, y + body.radius + 26);
  }

  function paintWaystation(pos, cam, time) {
    const x = pos.x - cam.x;
    const y = pos.y - cam.y;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(time * 0.4);
    ctx.strokeStyle = '#c9d4e6';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, WAYSTATION.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-WAYSTATION.radius, 0);
    ctx.lineTo(WAYSTATION.radius, 0);
    ctx.moveTo(0, -WAYSTATION.radius);
    ctx.lineTo(0, WAYSTATION.radius);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#ffb454';
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.text;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WAYSTATION KESTREL', x, y + WAYSTATION.radius + 20);
  }

  function paintAsteroids(state, cam) {
    ctx.fillStyle = '#6d7686';
    ctx.strokeStyle = '#3a4152';
    ctx.lineWidth = 1;
    for (const rock of state.asteroids) {
      const x = WORLD.starX + rock.radius * Math.cos(rock.angle) - cam.x;
      const y = WORLD.starY + rock.radius * Math.sin(rock.angle) * 0.82 - cam.y;
      if (x < -40 || x > VIEW.width + 40 || y < -40 || y > VIEW.height + 40) continue;
      ctx.beginPath();
      const points = 7;
      for (let i = 0; i < points; i += 1) {
        const a = (i / points) * Math.PI * 2 + rock.seed;
        const r = rock.size * (0.75 + 0.25 * Math.sin(rock.seed * 3 + i * 2.1));
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  function paintShip(state, cam, screen, dt, thrusting) {
    const ship = state.ship;
    const x = ship.x - cam.x;
    const y = ship.y - cam.y;
    // Engine particles, spawned while thrusting.
    if (thrusting && screen === SCREEN_PLAY) {
      for (let i = 0; i < 3; i += 1) {
        particles.push({
          x: x - Math.cos(ship.angle) * 16 + (Math.random() - 0.5) * 6,
          y: y - Math.sin(ship.angle) * 16 + (Math.random() - 0.5) * 6,
          vx: -Math.cos(ship.angle) * 90 + (Math.random() - 0.5) * 40,
          vy: -Math.sin(ship.angle) * 90 + (Math.random() - 0.5) * 40,
          life: 0.45,
        });
      }
    }
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = Math.max(0, p.life / 0.45);
      ctx.fillStyle = PALETTE.thrust;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ship.angle);
    if (thrusting) {
      const flicker = 14 + Math.random() * 8;
      ctx.fillStyle = PALETTE.thrust;
      ctx.beginPath();
      ctx.moveTo(-12, 6);
      ctx.lineTo(-12 - flicker, 0);
      ctx.lineTo(-12, -6);
      ctx.closePath();
      ctx.fill();
    }
    // The skiff: a swept dart with a gold spine, blinking when invulnerable.
    ctx.globalAlpha = state.invulnerable > 0 && Math.floor(state.invulnerable * 10) % 2 === 0 ? 0.4 : 1;
    ctx.fillStyle = PALETTE.ship;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-12, 11);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-12, -11);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.shipAccent;
    ctx.fillRect(-2, -2, 10, 4);
    ctx.fillStyle = '#1a2b45';
    ctx.beginPath();
    ctx.arc(8, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function paintScanRing(state, cam) {
    if (!state.scan) return;
    const body = BODIES.find((b) => b.id === state.scan.bodyId);
    if (!body) return;
    const pos = bodyPosition(body, state);
    const x = pos.x - cam.x;
    const y = pos.y - cam.y;
    ctx.strokeStyle = PALETTE.scan;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, body.radius + SURVEY.range, -Math.PI / 2, -Math.PI / 2 + state.scan.progress * Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(125, 216, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, body.radius + SURVEY.range, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.scan;
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`SCANNING ${body.name.toUpperCase()} ${Math.round(state.scan.progress * 100)}%`, x, y - body.radius - SURVEY.range - 10);
  }

  function paintTargetLine(state, cam) {
    let target = null;
    if (state.targetId) {
      target = BODIES.find((b) => b.id === state.targetId && !state.surveyed.has(b.id)) ?? null;
    }
    if (!target) return;
    const pos = bodyPosition(target, state);
    const sx = state.ship.x - cam.x;
    const sy = state.ship.y - cam.y;
    const tx = pos.x - cam.x;
    const ty = pos.y - cam.y;
    ctx.strokeStyle = 'rgba(242, 201, 76, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    // Off-screen target: an arrow on the screen edge points the way.
    if (tx < 0 || tx > VIEW.width || ty < 0 || ty > VIEW.height) {
      const angle = Math.atan2(ty - sy, tx - sx);
      const ex = clamp(sx + Math.cos(angle) * 500, 30, VIEW.width - 30);
      const ey = clamp(sy + Math.sin(angle) * 340, 60, VIEW.height - 30);
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(angle);
      ctx.fillStyle = PALETTE.surveyed;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-8, 9);
      ctx.lineTo(-8, -9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = PALETTE.surveyed;
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${target.name} ${Math.round(Math.hypot(tx - sx, ty - sy))}u`, ex, ey + 26);
    }
  }

  function bar(x, y, width, height, fraction, color, label, valueText) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width * clamp(fraction, 0, 1), height);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, width, height);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, x, y - 5);
    ctx.textAlign = 'right';
    ctx.fillText(valueText, x + width, y - 5);
  }

  function paintHud(state, screen, time) {
    // Top bar: fuel, hull, credits, data, chart, clock.
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(0, 0, VIEW.width, 64);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.beginPath();
    ctx.moveTo(0, 64);
    ctx.lineTo(VIEW.width, 64);
    ctx.stroke();
    const fuelColor = state.fuel < 20 ? PALETTE.bad : state.fuel < 45 ? PALETTE.warn : PALETTE.good;
    bar(16, 34, 200, 12, state.fuel / SHIP.fuel, fuelColor, 'FUEL', `${Math.ceil(state.fuel)}`);
    bar(232, 34, 200, 12, state.hull / SHIP.hull, state.hull < 30 ? PALETTE.bad : '#7db8e8', 'HULL', `${Math.ceil(state.hull)}`);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`◈ ${state.credits} cr`, 460, 44);
    ctx.fillText(`✦ ${state.data} data`, 570, 44);
    const chart = Math.round((state.surveyed.size / BODIES.length) * 100);
    ctx.fillStyle = PALETTE.surveyed;
    ctx.fillText(`CHART ${chart}%  (${state.surveyed.size}/${BODIES.length})`, 700, 44);
    ctx.fillStyle = PALETTE.muted;
    ctx.textAlign = 'right';
    ctx.fillText(`T+${String(Math.floor(state.clock / 60)).padStart(2, '0')}:${String(Math.floor(state.clock % 60)).padStart(2, '0')}`, VIEW.width - 216, 44);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('VOIDLIGHT SURVEY — Halcyon Reach', 16, 16);

    // Minimap: the whole system, top right.
    const mapW = 190;
    const mapH = 128;
    const mapX = VIEW.width - mapW - 12;
    const mapY = 76;
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(mapX, mapY, mapW, mapH);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.strokeRect(mapX, mapY, mapW, mapH);
    const sx = mapW / WORLD.width;
    const sy = mapH / WORLD.height;
    ctx.fillStyle = PALETTE.star;
    ctx.beginPath();
    ctx.arc(mapX + WORLD.starX * sx, mapY + WORLD.starY * sy, 4, 0, Math.PI * 2);
    ctx.fill();
    for (const body of BODIES) {
      const pos = bodyPosition(body, state);
      ctx.fillStyle = state.surveyed.has(body.id) ? PALETTE.surveyed : body.color;
      ctx.beginPath();
      ctx.arc(mapX + pos.x * sx, mapY + pos.y * sy, body.kind === 'planet' ? 3.5 : 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    const station = waystationPosition(state);
    ctx.fillStyle = '#ffb454';
    ctx.fillRect(mapX + station.x * sx - 2, mapY + station.y * sy - 2, 4, 4);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(mapX + state.ship.x * sx, mapY + state.ship.y * sy, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.strokeRect(mapX, mapY, mapW, mapH);

    // Discovery log, bottom left: the newest entries on top. Not on the
    // title screen, where it would cover the planets the title frames.
    const logLines = screen === SCREEN_TITLE ? [] : state.log.slice(0, 5);
    if (logLines.length > 0) {
      const lineH = 19;
      const logH = logLines.length * lineH + 26;
      const logY = VIEW.height - logH - 12;
      ctx.fillStyle = PALETTE.panel;
      ctx.fillRect(12, logY, 560, logH);
      ctx.strokeStyle = PALETTE.panelEdge;
      ctx.strokeRect(12, logY, 560, logH);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('SHIP LOG', 22, logY + 16);
      ctx.font = '13px system-ui, sans-serif';
      logLines.forEach((entry, i) => {
        ctx.fillStyle = i === 0 ? PALETTE.text : PALETTE.muted;
        ctx.fillText(`${entry.t}  ${entry.text}`, 22, logY + 16 + (i + 1) * lineH, 540);
      });
    }

    // Hints, bottom right.
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'right';
    const nearest = BODIES.find((b) => !state.surveyed.has(b.id));
    if (screen === SCREEN_PLAY) {
      ctx.fillText('W/↑ thrust · ←/→ steer · S brake · E scan · F dock · T target · click a body to target it', VIEW.width - 12, VIEW.height - 12);
    }

    // Warnings.
    const ship = state.ship;
    const starDist = Math.hypot(ship.x - WORLD.starX, ship.y - WORLD.starY);
    let warning = '';
    if (starDist < WORLD.starRadius + CORONA.range + 60) warning = '⚠ CORONA HEAT — PULL AWAY FROM THE STAR';
    else if (state.fuel <= 0) warning = '⚠ OUT OF FUEL — DRIFTING';
    else if (state.fuel < 20) warning = '⚠ LOW FUEL — DOCK AT THE WAYSTATION (F)';
    else if (state.hull < 30) warning = '⚠ HULL CRITICAL — DOCK AT THE WAYSTATION (F)';
    if (warning && screen === SCREEN_PLAY) {
      ctx.fillStyle = Math.floor(time * 4) % 2 === 0 ? PALETTE.bad : PALETTE.warn;
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(warning, VIEW.width / 2, 92);
    }
    // Dock prompt.
    const dockStation = waystationPosition(state);
    if (screen === SCREEN_PLAY && Math.hypot(ship.x - dockStation.x, ship.y - dockStation.y) < DOCK.range) {
      ctx.fillStyle = PALETTE.good;
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PRESS F TO DOCK — REFUEL & REPAIR', VIEW.width / 2, VIEW.height - 34);
    }
    // Scan prompt.
    if (screen === SCREEN_PLAY && !state.scan) {
      for (const body of BODIES) {
        if (state.surveyed.has(body.id)) continue;
        const pos = bodyPosition(body, state);
        if (Math.hypot(ship.x - pos.x, ship.y - pos.y) < body.radius + SURVEY.range) {
          ctx.fillStyle = PALETTE.scan;
          ctx.font = '700 16px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`PRESS E TO SURVEY ${body.name.toUpperCase()}`, VIEW.width / 2, VIEW.height - 34);
          break;
        }
      }
    }
  }

  function overlay(title, lines, footnote, accent) {
    ctx.fillStyle = 'rgba(4, 6, 12, 0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.fillStyle = accent || PALETTE.text;
    ctx.font = '700 56px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, VIEW.width / 2, 250);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '17px system-ui, sans-serif';
    lines.forEach((line, i) => {
      ctx.fillText(line, VIEW.width / 2, 300 + i * 28);
    });
    if (footnote) {
      ctx.fillStyle = PALETTE.surveyed;
      ctx.font = '600 19px system-ui, sans-serif';
      ctx.fillText(footnote, VIEW.width / 2, 300 + lines.length * 28 + 26);
    }
  }

  function draw(state, screen, best, opts = {}) {
    const dt = opts.dt ?? 1 / 60;
    const time = opts.time ?? 0;
    const thrusting = opts.thrusting ?? false;
    ctx.setTransform(canvas.width / VIEW.width, 0, 0, canvas.height / VIEW.height, 0, 0);
    const cam = cameraFor(state, screen, dt);
    ctx.fillStyle = PALETTE.space;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    paintStars(state, cam, time);
    paintOrbits(cam);
    paintStar(cam);
    paintAsteroids(state, cam);
    for (const body of BODIES) {
      const pos = bodyPosition(body, state);
      if (body.kind === 'planet') paintPlanet(body, pos, cam, state.surveyed.has(body.id), time);
      else paintAnomaly(body, pos, cam, state.surveyed.has(body.id), time);
    }
    paintWaystation(waystationPosition(state), cam, time);
    paintTargetLine(state, cam);
    paintShip(state, cam, screen, dt, thrusting);
    paintScanRing(state, cam);
    if (state.scanFlash > 0) {
      ctx.globalAlpha = Math.min(0.5, state.scanFlash);
      ctx.fillStyle = PALETTE.surveyed;
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      ctx.globalAlpha = 1;
    }
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) paintHud(state, screen, time);
    if (screen === SCREEN_TITLE) {
      paintHud(state, screen, time);
      overlay('VOIDLIGHT SURVEY', [
        'One skiff. One star system. Ten places nobody has charted.',
        'Fly the Halcyon Reach, scan every planet and anomaly,',
        'and bring the chart home — before the fuel runs out.',
        '',
        'W / ↑ thrust · ← / → steer · S brake · E scan · F dock at the waystation',
        'T next target · click a body to target it · P pause · M mute',
      ], best > 0 ? `Best chart so far: ${best}% — press SPACE or click to launch` : 'Press SPACE or click to launch');
    } else if (screen === SCREEN_PAUSED) {
      overlay('PAUSED', ['The Reach waits. The fuel does not — well, right now it does.'], 'Press P or SPACE to keep flying');
    } else if (screen === SCREEN_COMPLETE) {
      const minutes = Math.floor(state.clock / 60);
      const seconds = Math.floor(state.clock % 60);
      overlay('CHART COMPLETE', [
        `Every planet and anomaly in the Halcyon Reach is charted. Grade ${opts.grade ?? 'S'}.`,
        `Time ${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')} · ${state.credits} credits · ${state.data} data · score ${opts.score ?? 0}`,
        'The survey office sends its thanks — and a bonus.',
      ], 'Press SPACE to fly it again');
    } else if (screen === SCREEN_OVER) {
      const chart = Math.round((state.surveyed.size / BODIES.length) * 100);
      overlay('MISSION LOST', [
        state.overReason || 'The skiff did not come home.',
        `Charted ${chart}% of the Reach · ${state.credits} credits · ${state.data} data recovered.`,
      ], 'Press SPACE to try again', PALETTE.bad);
    }
  }

  return { draw };
}
