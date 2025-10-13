(() => {
  "use strict";

  const WIDTH = 900;
  const HEIGHT = 560;
  const PLAYER_RADIUS = 11;
  const PLAYER_SPEED = 205;
  const RAY_EPSILON = 0.00012;
  const TWO_PI = Math.PI * 2;

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  // UI Elements
  const hudRays = document.getElementById("hud-rays");
  const hudSegments = document.getElementById("hud-segments");
  const hudVertices = document.getElementById("hud-vertices");
  const hudTime = document.getElementById("hud-time");
  const hudGuards = document.getElementById("hud-guards");
  const hudAlert = document.getElementById("hud-alert");
  const statusPill = document.getElementById("status-pill");
  const timerBadge = document.getElementById("timer-badge");

  const toggleRays = document.getElementById("toggle-rays");
  const togglePlayerVis = document.getElementById("toggle-player-vis");
  const btnReset = document.getElementById("btn-reset");
  const btnAutoSolve = document.getElementById("btn-autosolve");
  const btnStep = document.getElementById("btn-step");
  const btnMute = document.getElementById("btn-mute");
  const muteIcon = document.getElementById("mute-icon");
  const muteLabel = document.getElementById("mute-label");

  const stageOverlay = document.getElementById("stage-overlay");
  const overlayKicker = document.getElementById("overlay-kicker");
  const overlayTitle = document.getElementById("overlay-title");
  const overlaySubtitle = document.getElementById("overlay-subtitle");
  const overlayRetry = document.getElementById("overlay-retry");
  const diffButtons = Array.from(document.querySelectorAll(".diff-btn"));
  const dpadButtons = Array.from(document.querySelectorAll(".dpad-btn"));

  // =========================================================================
  // Web Audio API Synthesizer (Zero external assets)
  // =========================================================================
  class SynthAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    ensureContext() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    playTone(freq, duration, type = "sine", gainVal = 0.08, slideTo = null) {
      const ac = this.ensureContext();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), now + duration);
      }
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    playClick() {
      this.playTone(620, 0.05, "triangle", 0.06, 880);
    }

    playAlert() {
      this.playTone(260, 0.14, "sawtooth", 0.07, 140);
    }

    playCaught() {
      this.playTone(220, 0.28, "sawtooth", 0.11, 70);
      setTimeout(() => this.playTone(150, 0.3, "square", 0.08, 55), 110);
    }

    playWin() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        setTimeout(() => this.playTone(n, 0.16, "triangle", 0.08), idx * 75);
      });
    }
  }

  const audio = new SynthAudio();

  // =========================================================================
  // Sector Definitions (Obstacles + Sentinel Guards + Spawn & Extraction)
  // =========================================================================
  const SECTORS = {
    easy: {
      name: "SECTOR 01",
      spawn: { x: 74, y: 482 },
      goal: { x: 822, y: 82 },
      walls: [
        { x: 180, y: 120, w: 36, h: 310 },
        { x: 350, y: 60, w: 190, h: 34 },
        { x: 350, y: 260, w: 40, h: 210 },
        { x: 540, y: 200, w: 180, h: 36 },
        { x: 660, y: 360, w: 40, h: 140 }
      ],
      guards: [
        {
          waypoints: [{ x: 290, y: 180 }, { x: 290, y: 460 }],
          speed: 78,
          angle: 0,
          rotSpeed: 0.75,
          sweep: false,
          fov: Math.PI * 0.42,
          range: 270
        },
        {
          waypoints: [{ x: 620, y: 120 }, { x: 460, y: 120 }],
          speed: 85,
          angle: Math.PI * 0.5,
          rotSpeed: 0.9,
          sweep: true,
          sweepMin: Math.PI * 0.15,
          sweepMax: Math.PI * 0.85,
          fov: Math.PI * 0.4,
          range: 265
        }
      ]
    },
    normal: {
      name: "SECTOR 02",
      spawn: { x: 70, y: 280 },
      goal: { x: 830, y: 280 },
      walls: [
        { x: 165, y: 70, w: 32, h: 170 },
        { x: 165, y: 320, w: 32, h: 170 },
        { x: 315, y: 185, w: 150, h: 34 },
        { x: 315, y: 345, w: 150, h: 34 },
        { x: 560, y: 70, w: 34, h: 185 },
        { x: 560, y: 315, w: 34, h: 175 },
        { x: 710, y: 165, w: 34, h: 230 }
      ],
      guards: [
        {
          waypoints: [{ x: 255, y: 115 }, { x: 255, y: 445 }],
          speed: 95,
          angle: 0,
          rotSpeed: 1.05,
          sweep: false,
          fov: Math.PI * 0.38,
          range: 260
        },
        {
          waypoints: [{ x: 495, y: 455 }, { x: 495, y: 105 }],
          speed: 105,
          angle: Math.PI,
          rotSpeed: -1.15,
          sweep: false,
          fov: Math.PI * 0.38,
          range: 260
        },
        {
          waypoints: [{ x: 645, y: 120 }, { x: 645, y: 440 }],
          speed: 92,
          angle: 0,
          rotSpeed: 1.25,
          sweep: true,
          sweepMin: -Math.PI * 0.45,
          sweepMax: Math.PI * 0.45,
          fov: Math.PI * 0.36,
          range: 245
        }
      ]
    },
    hard: {
      name: "SECTOR 03",
      spawn: { x: 72, y: 84 },
      goal: { x: 828, y: 480 },
      walls: [
        { x: 155, y: 0, w: 30, h: 220 },
        { x: 155, y: 310, w: 30, h: 165 },
        { x: 280, y: 140, w: 145, h: 30 },
        { x: 280, y: 350, w: 30, h: 210 },
        { x: 430, y: 245, w: 140, h: 30 },
        { x: 525, y: 70, w: 30, h: 140 },
        { x: 640, y: 150, w: 30, h: 260 },
        { x: 735, y: 75, w: 30, h: 185 },
        { x: 735, y: 365, w: 110, h: 30 }
      ],
      guards: [
        {
          waypoints: [{ x: 230, y: 80 }, { x: 230, y: 470 }],
          speed: 115,
          angle: 0,
          rotSpeed: 1.3,
          sweep: false,
          fov: Math.PI * 0.4,
          range: 270
        },
        {
          waypoints: [{ x: 375, y: 480 }, { x: 375, y: 220 }, { x: 585, y: 220 }],
          speed: 120,
          angle: -Math.PI * 0.5,
          rotSpeed: 1.4,
          sweep: false,
          fov: Math.PI * 0.38,
          range: 255
        },
        {
          waypoints: [{ x: 590, y: 95 }, { x: 590, y: 470 }],
          speed: 110,
          angle: Math.PI,
          rotSpeed: -1.35,
          sweep: false,
          fov: Math.PI * 0.36,
          range: 250
        },
        {
          waypoints: [{ x: 700, y: 470 }, { x: 825, y: 310 }],
          speed: 105,
          angle: -Math.PI * 0.65,
          rotSpeed: 1.5,
          sweep: true,
          sweepMin: -Math.PI * 0.9,
          sweepMax: -Math.PI * 0.15,
          fov: Math.PI * 0.35,
          range: 235
        }
      ]
    }
  };

  // =========================================================================
  // Core 2D Raycasting & Visibility Polygon Engine
  // =========================================================================

  /**
   * Convert axis-aligned wall rectangles + arena bounds into line segments
   * and deduplicated corner endpoints for angle-sorted raycasting.
   */
  function buildGeometry(walls) {
    const segments = [
      { a: { x: 0, y: 0 }, b: { x: WIDTH, y: 0 } },
      { a: { x: WIDTH, y: 0 }, b: { x: WIDTH, y: HEIGHT } },
      { a: { x: WIDTH, y: HEIGHT }, b: { x: 0, y: HEIGHT } },
      { a: { x: 0, y: HEIGHT }, b: { x: 0, y: 0 } }
    ];

    for (const w of walls) {
      const x1 = w.x;
      const y1 = w.y;
      const x2 = w.x + w.w;
      const y2 = w.y + w.h;
      segments.push(
        { a: { x: x1, y: y1 }, b: { x: x2, y: y1 } },
        { a: { x: x2, y: y1 }, b: { x: x2, y: y2 } },
        { a: { x: x2, y: y2 }, b: { x: x1, y: y2 } },
        { a: { x: x1, y: y2 }, b: { x: x1, y: y1 } }
      );
    }

    const pointMap = new Map();
    for (const seg of segments) {
      pointMap.set(`${seg.a.x},${seg.a.y}`, seg.a);
      pointMap.set(`${seg.b.x},${seg.b.y}`, seg.b);
    }

    return {
      segments,
      endpoints: Array.from(pointMap.values())
    };
  }

  /**
   * Parametric ray-segment intersection:
   * Ray: O + t * D (t >= 0)
   * Segment: A + u * (B - A) (0 <= u <= 1)
   */
  function intersectRaySegment(ox, oy, dx, dy, seg) {
    const sx = seg.b.x - seg.a.x;
    const sy = seg.b.y - seg.a.y;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-9) return null;

    const qpx = seg.a.x - ox;
    const qpy = seg.a.y - oy;
    const t = (qpx * sy - qpy * sx) / denom;
    if (t < 0) return null;

    const u = (qpx * dy - qpy * dx) / denom;
    if (u < 0 || u > 1) return null;

    return {
      x: ox + t * dx,
      y: oy + t * dy,
      t
    };
  }

  function normalizeAngle(a) {
    let res = a % TWO_PI;
    if (res < 0) res += TWO_PI;
    return res;
  }

  function angleDiff(a, b) {
    let d = normalizeAngle(a - b);
    if (d > Math.PI) d -= TWO_PI;
    return d;
  }

  /**
   * Compute full 360-degree visibility polygon from (ox, oy) by casting
   * rays at (angle - eps, angle, angle + eps) toward every wall endpoint
   * and sorting intersections by angle.
   */
  function computeVisibilityPolygon(ox, oy, geometry) {
    const angles = [];
    for (const pt of geometry.endpoints) {
      const baseAngle = Math.atan2(pt.y - oy, pt.x - ox);
      angles.push(baseAngle - RAY_EPSILON, baseAngle, baseAngle + RAY_EPSILON);
    }

    const hits = [];
    for (let i = 0; i < angles.length; i++) {
      const angle = angles[i];
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      let closest = null;

      for (let j = 0; j < geometry.segments.length; j++) {
        const hit = intersectRaySegment(ox, oy, dx, dy, geometry.segments[j]);
        if (hit && (!closest || hit.t < closest.t)) {
          closest = hit;
        }
      }

      if (closest) {
        hits.push({
          x: closest.x,
          y: closest.y,
          angle: normalizeAngle(angle),
          t: closest.t
        });
      }
    }

    hits.sort((a, b) => a.angle - b.angle);
    return hits;
  }

  /**
   * Compute a bounded, raycasted security cone polygon for a sentinel guard.
   * Casts rays at cone edges + wall endpoints inside the FOV, clipped to range.
   */
  function computeConePolygon(guard, geometry) {
    const halfFov = guard.fov * 0.5;
    const startAngle = guard.angle - halfFov;
    const endAngle = guard.angle + halfFov;
    const relAngles = [-halfFov, halfFov];

    // Add uniform arc samples so curved range boundary stays crisp
    const arcSamples = 14;
    for (let i = 1; i < arcSamples; i++) {
      relAngles.push(-halfFov + (guard.fov * i) / arcSamples);
    }

    // Add wall endpoints within guard's FOV
    for (const pt of geometry.endpoints) {
      const a = Math.atan2(pt.y - guard.y, pt.x - guard.x);
      const diff = angleDiff(a, guard.angle);
      if (Math.abs(diff) <= halfFov) {
        relAngles.push(diff - RAY_EPSILON, diff, diff + RAY_EPSILON);
      }
    }

    relAngles.sort((a, b) => a - b);

    const rays = [];
    for (const rel of relAngles) {
      const worldAngle = guard.angle + rel;
      const dx = Math.cos(worldAngle);
      const dy = Math.sin(worldAngle);
      let minT = guard.range;

      for (let j = 0; j < geometry.segments.length; j++) {
        const hit = intersectRaySegment(guard.x, guard.y, dx, dy, geometry.segments[j]);
        if (hit && hit.t < minT) {
          minT = hit.t;
        }
      }

      rays.push({
        x: guard.x + dx * minT,
        y: guard.y + dy * minT,
        t: minT,
        angle: worldAngle,
        hitWall: minT < guard.range - 0.5
      });
    }

    return {
      origin: { x: guard.x, y: guard.y },
      startAngle,
      endAngle,
      rays
    };
  }

  /**
   * Check whether the player circle is visible inside a sentinel's raycasted cone.
   */
  function isPlayerInCone(player, guard, geometry) {
    const dx = player.x - guard.x;
    const dy = player.y - guard.y;
    const dist = Math.hypot(dx, dy);
    if (dist > guard.range + PLAYER_RADIUS * 0.4) return false;
    if (dist < 1e-4) return true;

    const angleToPlayer = Math.atan2(dy, dx);
    if (Math.abs(angleDiff(angleToPlayer, guard.angle)) > guard.fov * 0.5) {
      return false;
    }

    const ux = dx / dist;
    const uy = dy / dist;
    for (let j = 0; j < geometry.segments.length; j++) {
      const hit = intersectRaySegment(guard.x, guard.y, ux, uy, geometry.segments[j]);
      if (hit && hit.t < dist - 2) {
        return false;
      }
    }
    return true;
  }

  // =========================================================================
  // Grid A* Pathfinding for Auto-Solve Mode
  // =========================================================================
  const GRID_CELL = 20;
  const GRID_COLS = Math.floor(WIDTH / GRID_CELL);
  const GRID_ROWS = Math.floor(HEIGHT / GRID_CELL);

  function buildWalkGrid(walls) {
    const grid = Array.from({ length: GRID_ROWS }, () => new Uint8Array(GRID_COLS));
    const pad = PLAYER_RADIUS + 4;
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const cx = c * GRID_CELL + GRID_CELL * 0.5;
        const cy = r * GRID_CELL + GRID_CELL * 0.5;
        for (const w of walls) {
          if (
            cx >= w.x - pad &&
            cx <= w.x + w.w + pad &&
            cy >= w.y - pad &&
            cy <= w.y + w.h + pad
          ) {
            grid[r][c] = 1;
            break;
          }
        }
      }
    }
    return grid;
  }

  function findAutoPath(start, goal, grid, guards, geometry) {
    const sc = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(start.x / GRID_CELL)));
    const sr = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(start.y / GRID_CELL)));
    const gc = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(goal.x / GRID_CELL)));
    const gr = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(goal.y / GRID_CELL)));

    const key = (c, r) => r * GRID_COLS + c;
    const open = [key(sc, sr)];
    const cameFrom = new Map();
    const gScore = new Float32Array(GRID_COLS * GRID_ROWS).fill(Infinity);
    const fScore = new Float32Array(GRID_COLS * GRID_ROWS).fill(Infinity);
    const closed = new Uint8Array(GRID_COLS * GRID_ROWS);

    const startKey = key(sc, sr);
    gScore[startKey] = 0;
    fScore[startKey] = Math.hypot(gc - sc, gr - sr);

    const dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]
    ];

    while (open.length > 0) {
      let bestIdx = 0;
      for (let i = 1; i < open.length; i++) {
        if (fScore[open[i]] < fScore[open[bestIdx]]) bestIdx = i;
      }
      const current = open.splice(bestIdx, 1)[0];
      if (current === key(gc, gr)) {
        const path = [];
        let cur = current;
        while (cur !== undefined && cur !== startKey) {
          const r = Math.floor(cur / GRID_COLS);
          const c = cur % GRID_COLS;
          path.push({ x: c * GRID_CELL + GRID_CELL * 0.5, y: r * GRID_CELL + GRID_CELL * 0.5 });
          cur = cameFrom.get(cur);
        }
        path.reverse();
        return path;
      }

      closed[current] = 1;
      const cc = current % GRID_COLS;
      const cr = Math.floor(current / GRID_COLS);

      for (const [dc, dr, cost] of dirs) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
        if (grid[nr][nc] === 1) continue;
        const nk = key(nc, nr);
        if (closed[nk]) continue;

        const wx = nc * GRID_CELL + GRID_CELL * 0.5;
        const wy = nr * GRID_CELL + GRID_CELL * 0.5;
        let dangerPenalty = 0;
        for (const g of guards) {
          if (isPlayerInCone({ x: wx, y: wy }, g, geometry)) {
            dangerPenalty += 28;
          }
        }

        const tentative = gScore[current] + cost + dangerPenalty;
        if (tentative < gScore[nk]) {
          cameFrom.set(nk, current);
          gScore[nk] = tentative;
          fScore[nk] = tentative + Math.hypot(gc - nc, gr - nr);
          if (!open.includes(nk)) open.push(nk);
        }
      }
    }
    return [];
  }

  // =========================================================================
  // Game State & Simulation
  // =========================================================================
  const state = {
    difficulty: "easy",
    status: "playing", // "playing" | "won" | "caught"
    showRays: true,
    showPlayerVis: true,
    autoSolve: false,
    pausedForStep: false,
    elapsed: 0,
    exposure: 0,
    player: { x: 74, y: 482, vx: 0, vy: 0 },
    goal: { x: 822, y: 82 },
    walls: [],
    geometry: null,
    walkGrid: null,
    guards: [],
    particles: [],
    autoPath: [],
    pathTimer: 0,
    telemetry: {
      rays: 0,
      segments: 0,
      vertices: 0,
      computeMs: 0
    }
  };

  const keys = new Set();
  const dpadState = { up: false, down: false, left: false, right: false };

  function spawnParticles(x, y, color, count = 16) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TWO_PI;
      const spd = 40 + Math.random() * 140;
      state.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        color
      });
    }
  }

  function loadSector(difficulty) {
    state.difficulty = difficulty;
    const cfg = SECTORS[difficulty];
    state.status = "playing";
    state.elapsed = 0;
    state.exposure = 0;
    state.pausedForStep = false;
    state.player = { x: cfg.spawn.x, y: cfg.spawn.y, vx: 0, vy: 0 };
    state.goal = { x: cfg.goal.x, y: cfg.goal.y };
    state.walls = cfg.walls.map((w) => ({ ...w }));
    state.geometry = buildGeometry(state.walls);
    state.walkGrid = buildWalkGrid(state.walls);
    state.guards = cfg.guards.map((g) => ({
      ...g,
      waypoints: g.waypoints.map((p) => ({ ...p })),
      wpIndex: 1 % g.waypoints.length,
      x: g.waypoints[0].x,
      y: g.waypoints[0].y,
      sweepDir: 1,
      alerted: false
    }));
    state.particles = [];
    state.autoPath = [];
    state.pathTimer = 0;

    diffButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.difficulty === difficulty);
    });

    stageOverlay.classList.add("hidden");
    stageOverlay.classList.remove("flex");
    updateStatusBadge();
  }

  function updateStatusBadge() {
    if (state.status === "playing") {
      statusPill.className =
        "inline-flex items-center gap-2 rounded-full border border-[#00e5ff]/40 bg-[#00e5ff]/10 px-3 py-1 font-mono text-xs font-semibold text-[#00e5ff]";
      statusPill.innerHTML =
        '<span class="h-2 w-2 animate-pulse rounded-full bg-[#00e5ff]"></span>INFILTRATING';
    } else if (state.status === "won") {
      statusPill.className =
        "inline-flex items-center gap-2 rounded-full border border-emerald-400/50 bg-emerald-400/15 px-3 py-1 font-mono text-xs font-semibold text-emerald-300";
      statusPill.innerHTML =
        '<span class="h-2 w-2 rounded-full bg-emerald-400"></span>EXTRACTED';
    } else {
      statusPill.className =
        "inline-flex items-center gap-2 rounded-full border border-[#ff2a85]/60 bg-[#ff2a85]/20 px-3 py-1 font-mono text-xs font-semibold text-[#ff9ec7]";
      statusPill.innerHTML =
        '<span class="h-2 w-2 rounded-full bg-[#ff2a85]"></span>COMPROMISED';
    }
  }

  function resolveCircleWalls(pos, radius, walls) {
    pos.x = Math.max(radius, Math.min(WIDTH - radius, pos.x));
    pos.y = Math.max(radius, Math.min(HEIGHT - radius, pos.y));

    for (const w of walls) {
      const closestX = Math.max(w.x, Math.min(pos.x, w.x + w.w));
      const closestY = Math.max(w.y, Math.min(pos.y, w.y + w.h));
      const dx = pos.x - closestX;
      const dy = pos.y - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 1e-5) {
          const overlap = radius - dist;
          pos.x += (dx / dist) * overlap;
          pos.y += (dy / dist) * overlap;
        } else {
          pos.y -= radius;
        }
      }
    }
  }

  function getManualInputVector() {
    let ix = 0;
    let iy = 0;
    if (keys.has("KeyW") || keys.has("ArrowUp") || dpadState.up) iy -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown") || dpadState.down) iy += 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft") || dpadState.left) ix -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight") || dpadState.right) ix += 1;
    const len = Math.hypot(ix, iy);
    if (len > 0) {
      ix /= len;
      iy /= len;
    }
    return { ix, iy };
  }

  function stepSimulation(dt) {
    // Update particles even after win/loss
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    if (state.status !== "playing") return;

    state.elapsed += dt;

    // 1. Move player (manual or Auto-Solve)
    let { ix, iy } = getManualInputVector();
    if (state.autoSolve && ix === 0 && iy === 0) {
      state.pathTimer -= dt;
      if (state.pathTimer <= 0 || state.autoPath.length === 0) {
        state.autoPath = findAutoPath(
          state.player,
          state.goal,
          state.walkGrid,
          state.guards,
          state.geometry
        );
        state.pathTimer = 0.25;
      }
      if (state.autoPath.length > 0) {
        const target = state.autoPath[0];
        const dx = target.x - state.player.x;
        const dy = target.y - state.player.y;
        const d = Math.hypot(dx, dy);
        if (d < 10) {
          state.autoPath.shift();
        } else {
          ix = dx / d;
          iy = dy / d;
        }
      }
    }

    state.player.vx = ix * PLAYER_SPEED;
    state.player.vy = iy * PLAYER_SPEED;
    state.player.x += state.player.vx * dt;
    state.player.y += state.player.vy * dt;
    resolveCircleWalls(state.player, PLAYER_RADIUS, state.walls);

    // 2. Move & rotate sentinel guards
    for (const g of state.guards) {
      if (g.waypoints.length > 1) {
        const target = g.waypoints[g.wpIndex];
        const dx = target.x - g.x;
        const dy = target.y - g.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 4) {
          g.wpIndex = (g.wpIndex + 1) % g.waypoints.length;
        } else {
          g.x += (dx / dist) * g.speed * dt;
          g.y += (dy / dist) * g.speed * dt;
        }
      }

      if (g.sweep) {
        g.angle += g.rotSpeed * g.sweepDir * dt;
        if (g.angle >= g.sweepMax) {
          g.angle = g.sweepMax;
          g.sweepDir = -1;
        } else if (g.angle <= g.sweepMin) {
          g.angle = g.sweepMin;
          g.sweepDir = 1;
        }
      } else {
        g.angle = normalizeAngle(g.angle + g.rotSpeed * dt);
      }
    }

    // 3. Check detection via raycasted line-of-sight
    let detectedNow = false;
    for (const g of state.guards) {
      g.alerted = isPlayerInCone(state.player, g, state.geometry);
      if (g.alerted) detectedNow = true;
    }

    if (detectedNow) {
      if (state.exposure === 0) audio.playAlert();
      state.exposure = Math.min(100, state.exposure + 210 * dt);
      if (state.exposure >= 100) {
        state.status = "caught";
        audio.playCaught();
        spawnParticles(state.player.x, state.player.y, "#ff2a85", 26);
        showOverlay(
          "SECURITY BREACH",
          "AGENT DETECTED",
          "Sentinel raycast locked onto your signature.",
          "RETRY SECTOR [R]"
        );
        updateStatusBadge();
      }
    } else {
      state.exposure = Math.max(0, state.exposure - 120 * dt);
    }

    // 4. Check extraction beacon
    const goalDist = Math.hypot(state.player.x - state.goal.x, state.player.y - state.goal.y);
    if (goalDist <= PLAYER_RADIUS + 16) {
      state.status = "won";
      audio.playWin();
      spawnParticles(state.goal.x, state.goal.y, "#00e5ff", 30);
      showOverlay(
        `${SECTORS[state.difficulty].name} CLEARED`,
        "EXTRACTION COMPLETE",
        `Infiltrated in ${state.elapsed.toFixed(1)}s with stealth telemetry intact.`,
        "DEPLOY AGAIN [R]"
      );
      updateStatusBadge();
    }
  }

  function showOverlay(kicker, title, subtitle, btnText) {
    overlayKicker.textContent = kicker;
    overlayTitle.textContent = title;
    overlaySubtitle.textContent = subtitle;
    overlayRetry.textContent = btnText;
    stageOverlay.classList.remove("hidden");
    stageOverlay.classList.add("flex");
  }

  // =========================================================================
  // Rendering & Real-Time Raycast Visualization
  // =========================================================================
  function render(nowMs) {
    const tStart = performance.now();

    // Compute visibility polygons
    const playerPolygon = state.showPlayerVis
      ? computeVisibilityPolygon(state.player.x, state.player.y, state.geometry)
      : [];
    const cones = state.guards.map((g) => ({
      guard: g,
      cone: computeConePolygon(g, state.geometry)
    }));

    const computeMs = performance.now() - tStart;

    let totalRays = playerPolygon.length;
    for (const c of cones) totalRays += c.cone.rays.length;

    state.telemetry.rays = totalRays;
    state.telemetry.segments = state.geometry.segments.length;
    state.telemetry.vertices = playerPolygon.length;
    state.telemetry.computeMs = computeMs;

    // Clear arena
    ctx.fillStyle = "#0b0417";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Subtle synthwave floor grid
    ctx.strokeStyle = "rgba(0, 229, 255, 0.06)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= WIDTH; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= HEIGHT; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
      ctx.stroke();
    }

    // Draw Auto-Solve path preview if active
    if (state.autoSolve && state.autoPath.length > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(0, 229, 255, 0.45)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(state.player.x, state.player.y);
      for (const pt of state.autoPath) ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      ctx.restore();
    }

    // Draw Agent 360 Visibility Polygon
    if (state.showPlayerVis && playerPolygon.length > 2) {
      const grad = ctx.createRadialGradient(
        state.player.x,
        state.player.y,
        8,
        state.player.x,
        state.player.y,
        420
      );
      grad.addColorStop(0, "rgba(0, 229, 255, 0.22)");
      grad.addColorStop(1, "rgba(0, 229, 255, 0.02)");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(playerPolygon[0].x, playerPolygon[0].y);
      for (let i = 1; i < playerPolygon.length; i++) {
        ctx.lineTo(playerPolygon[i].x, playerPolygon[i].y);
      }
      ctx.closePath();
      ctx.fill();

      if (state.showRays) {
        ctx.strokeStyle = "rgba(0, 229, 255, 0.28)";
        ctx.lineWidth = 1;
        for (const hit of playerPolygon) {
          ctx.beginPath();
          ctx.moveTo(state.player.x, state.player.y);
          ctx.lineTo(hit.x, hit.y);
          ctx.stroke();

          ctx.fillStyle = "#00e5ff";
          ctx.beginPath();
          ctx.arc(hit.x, hit.y, 2, 0, TWO_PI);
          ctx.fill();
        }
      }
    }

    // Draw Sentinel Security Cones (raycasted)
    for (const { guard, cone } of cones) {
      if (cone.rays.length === 0) continue;
      const coneGrad = ctx.createRadialGradient(
        guard.x,
        guard.y,
        6,
        guard.x,
        guard.y,
        guard.range
      );
      if (guard.alerted) {
        coneGrad.addColorStop(0, "rgba(255, 42, 133, 0.62)");
        coneGrad.addColorStop(1, "rgba(255, 42, 133, 0.14)");
      } else {
        coneGrad.addColorStop(0, "rgba(255, 42, 133, 0.36)");
        coneGrad.addColorStop(1, "rgba(255, 42, 133, 0.05)");
      }

      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(guard.x, guard.y);
      for (const r of cone.rays) ctx.lineTo(r.x, r.y);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = guard.alerted ? "#ffffff" : "rgba(255, 42, 133, 0.65)";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      if (state.showRays) {
        ctx.strokeStyle = "rgba(255, 42, 133, 0.38)";
        ctx.lineWidth = 1;
        for (const r of cone.rays) {
          ctx.beginPath();
          ctx.moveTo(guard.x, guard.y);
          ctx.lineTo(r.x, r.y);
          ctx.stroke();

          if (r.hitWall) {
            ctx.fillStyle = "#ff2a85";
            ctx.beginPath();
            ctx.arc(r.x, r.y, 2.3, 0, TWO_PI);
            ctx.fill();
          }
        }
      }
    }

    // Draw Walls with Neon Trim
    for (const w of state.walls) {
      ctx.fillStyle = "#1d0f36";
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeStyle = "rgba(0, 229, 255, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(w.x + 0.5, w.y + 0.5, w.w - 1, w.h - 1);
    }

    // Draw Extraction Beacon
    const pulse = 1 + Math.sin(nowMs * 0.006) * 0.16;
    ctx.save();
    ctx.translate(state.goal.x, state.goal.y);
    ctx.rotate(nowMs * 0.0018);
    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 2;
    ctx.strokeRect(-13 * pulse, -13 * pulse, 26 * pulse, 26 * pulse);
    ctx.fillStyle = "rgba(52, 211, 153, 0.35)";
    ctx.fillRect(-9, -9, 18, 18);
    ctx.restore();

    // Draw Sentinels
    for (const g of state.guards) {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.angle);
      ctx.fillStyle = g.alerted ? "#ffffff" : "#ff2a85";
      ctx.shadowColor = "#ff2a85";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-9, -8);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-9, 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Draw Cyber-Agent
    ctx.save();
    ctx.fillStyle = "#00e5ff";
    ctx.shadowColor = state.exposure > 0 ? "#ff2a85" : "#00e5ff";
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(state.player.x, state.player.y, PLAYER_RADIUS, 0, TWO_PI);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.restore();

    // Draw Particles
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, TWO_PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Update HUD DOM
    hudRays.textContent = String(state.telemetry.rays);
    hudSegments.textContent = String(state.telemetry.segments);
    hudVertices.textContent = String(state.telemetry.vertices);
    hudTime.textContent = `${state.telemetry.computeMs.toFixed(2)} ms`;
    hudGuards.textContent = String(state.guards.length);
    hudAlert.textContent = `${Math.round(state.exposure)}%`;
    timerBadge.textContent = `TIME ${state.elapsed.toFixed(1)}s`;
  }

  // =========================================================================
  // 60fps Main Loop & Event Listeners
  // =========================================================================
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (!state.pausedForStep) {
      stepSimulation(dt);
    }
    render(now);
    requestAnimationFrame(loop);
  }

  // Keyboard Controls
  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);

    if (e.code === "KeyR") {
      audio.playClick();
      loadSector(state.difficulty);
    } else if (e.code === "KeyV") {
      state.showRays = !state.showRays;
      toggleRays.checked = state.showRays;
      audio.playClick();
    } else if (e.code === "KeyM") {
      toggleMute();
    } else if (e.code === "Space") {
      triggerStep();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  // UI Button Bindings
  diffButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      audio.playClick();
      loadSector(btn.dataset.difficulty);
    });
  });

  toggleRays.addEventListener("change", () => {
    state.showRays = toggleRays.checked;
    audio.playClick();
  });

  togglePlayerVis.addEventListener("change", () => {
    state.showPlayerVis = togglePlayerVis.checked;
    audio.playClick();
  });

  btnReset.addEventListener("click", () => {
    audio.playClick();
    loadSector(state.difficulty);
  });

  overlayRetry.addEventListener("click", () => {
    audio.playClick();
    loadSector(state.difficulty);
  });

  btnAutoSolve.addEventListener("click", () => {
    state.autoSolve = !state.autoSolve;
    state.pausedForStep = false;
    btnAutoSolve.setAttribute("aria-pressed", String(state.autoSolve));
    btnAutoSolve.classList.toggle("bg-[#ff2a85]/40", state.autoSolve);
    btnAutoSolve.textContent = state.autoSolve ? "⚡ Auto-Solve: ON" : "⚡ Auto-Solve";
    audio.playClick();
  });

  function triggerStep() {
    state.pausedForStep = true;
    stepSimulation(1 / 30);
    audio.playClick();
  }

  btnStep.addEventListener("click", triggerStep);

  function toggleMute() {
    audio.muted = !audio.muted;
    btnMute.setAttribute("aria-pressed", String(audio.muted));
    muteIcon.textContent = audio.muted ? "🔇" : "🔊";
    muteLabel.textContent = audio.muted ? "MUTED" : "AUDIO ON";
    if (!audio.muted) audio.playClick();
  }

  btnMute.addEventListener("click", toggleMute);

  // Touch / Mouse D-Pad
  dpadButtons.forEach((btn) => {
    const dir = btn.dataset.dir;
    const setDir = (val) => {
      dpadState[dir] = val;
      if (val) state.pausedForStep = false;
    };
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      setDir(true);
    });
    btn.addEventListener("pointerup", () => setDir(false));
    btn.addEventListener("pointerleave", () => setDir(false));
    btn.addEventListener("pointercancel", () => setDir(false));
  });

  // Resume continuous loop if user presses movement keys after stepping
  window.addEventListener("keydown", (e) => {
    if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
      state.pausedForStep = false;
    }
  });

  // Boot
  loadSector("easy");
  requestAnimationFrame(loop);
})();
