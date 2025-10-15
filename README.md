# Raycast Stealth

A zero-dependency, standalone 2D top-down stealth infiltration game built with HTML5 Canvas, Tailwind CSS v4 (Play CDN), and Web Audio API synthesis, featuring real-time **2D Raycasting & Visibility Polygon** computation in a Synthwave Stealth aesthetic.

## Core Algorithm & Complexity

### 2D Visibility Polygon (Angle-Sorted Ray-Segment Intersection)
1. **Endpoint Extraction:** All wall rectangles and arena boundaries are decomposed into $S$ line segments and $V$ unique corner endpoints.
2. **Ray Casting:** For each corner endpoint, three rays are cast from the observer at $\theta - \epsilon$, $\theta$, and $\theta + \epsilon$ ($\epsilon = 0.00012\text{ rad}$) so rays graze past corners cleanly onto background walls.
3. **Parametric Intersection:** Each ray $\mathbf{O} + t\mathbf{D}$ is tested against every segment $\mathbf{A} + u(\mathbf{B} - \mathbf{A})$ ($t \ge 0$, $0 \le u \le 1$) to find the closest hit $t_{\min}$.
4. **Angular Sort:** Hit points are sorted by normalized polar angle $\theta \in [0, 2\pi)$ to form a closed visibility polygon.

- **Time Complexity:** $O(V \cdot S + V \log V)$ per observer per frame (where $V$ is the number of wall endpoints and $S$ is the number of wall segments).
- **Space Complexity:** $O(V + S)$ for storing segments, endpoints, and sorted polygon vertices.

## Features
- **Real-Time Raycasted Security Cones:** Rotating and patrolling sentinels cast dynamic FOV polygons that occlude accurately against walls.
- **Show Ray Casts Toggle:** Inspect every ray-wall intersection vector and polygon vertex in real time.
- **Live Algorithm Telemetry HUD:** Tracks rays cast per frame, wall segments, polygon vertices, raycast compute time (ms), active sentinels, and detection exposure.
- **3 Difficulty Sectors:** Sector 01, Sector 02, and Sector 03 with escalating sentinel speed, patrols, and geometry.
- **Auto-Solve & Step Mode:** Stealth-aware grid A* pathfinding avoids walls and active security cones, plus single-tick **Step** execution for inspecting the algorithm.
- **Web Audio API Synth SFX:** Procedural retro-synth sound effects with a **Mute** toggle and zero external audio files.

## Controls
- **Move:** `WASD` or `Arrow Keys` (or on-screen D-Pad)
- **Reset Sector:** `R`
- **Toggle Ray Casts:** `V`
- **Mute Audio:** `M`
- **Step Simulation:** `Space`

## How to Run Locally
Open `index.html` directly in any modern browser, or serve the folder with a local static server:

```bash
npx serve .
```
