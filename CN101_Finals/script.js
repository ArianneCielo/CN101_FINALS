/* =============================================
   3D Forest Climate Simulation — script.js
   ============================================= */

// ==========================================
// CONSTANTS & STATE
// ==========================================

const GS = 20; // Grid size (20×20 cells)

let forest = [];
let temperature = [];
let generation = 0;
let running = false;
let raf = null;

// ==========================================
// SIMULATION PARAMETERS
// ==========================================

let SOLAR     = 2.5;
let COOLING   = 3.0;
let DIFFUSION = 0.1;
let DEFOR     = 0.002;
let REFOR     = 0.01;

// ==========================================
// CAMERA STATE
// ==========================================

let camAzim  = 30  * Math.PI / 180;  // Horizontal rotation (radians)
let camElev  = 35  * Math.PI / 180;  // Vertical tilt (radians)
let camDist  = 620;                  // Perspective depth

let dragStart = null;
let dragAzim0 = 0;
let dragElev0 = 0;

// ==========================================
// CANVAS SETUP
// ==========================================

const canvas = document.getElementById('c3d');
const ctx    = canvas.getContext('2d');

function resizeCanvas() {
    const w = canvas.parentElement.clientWidth || 500;
    canvas.width  = w;
    canvas.height = Math.round(w * 0.65);
}

resizeCanvas();
window.addEventListener('resize', () => { resizeCanvas(); drawScene(); });

// ==========================================
// INITIALIZATION
// ==========================================

function init() {
    forest      = [];
    temperature = [];

    for (let i = 0; i < GS; i++) {
        forest[i]      = [];
        temperature[i] = [];

        for (let j = 0; j < GS; j++) {
            forest[i][j]      = 0;
            temperature[i][j] = 25;
        }
    }

    // Initial forest block in the centre
    for (let i = 7; i < 13; i++) {
        for (let j = 7; j < 13; j++) {
            forest[i][j] = 1;
        }
    }

    generation = 0;
}

init();

// ==========================================
// TEMPERATURE COLOR
// ==========================================

/**
 * Maps a temperature value (0–50°C) to an RGB array.
 * Cold = deep blue, Hot = dark red.
 */
function tempColor(t) {
    const v = Math.min(1, Math.max(0, t / 50));
    const r = Math.round(v * 200);
    const g = Math.round(20 + (1 - v) * 40);
    const b = Math.round((1 - v) * 200 + 55);
    return [r, g, b];
}

// ==========================================
// 3D PROJECTION
// ==========================================

/**
 * Projects a 3D point (x, y, z) into 2D canvas coordinates
 * using a simple perspective + isometric transform.
 *
 * Returns [screenX, screenY, depth]
 */
function project(x, y, z) {
    const W  = canvas.width;
    const H  = canvas.height;
    const cx = W / 2;
    const cy = H / 2;

    const cosA = Math.cos(camAzim);
    const sinA = Math.sin(camAzim);
    const cosE = Math.cos(camElev);
    const sinE = Math.sin(camElev);

    // Rotate around vertical axis (azimuth)
    const rx  =  x * cosA - y * sinA;
    const ry_ =  x * sinA + y * cosA;

    // Tilt for elevation
    const rz  =  ry_ * sinE + z * cosE;
    const ry  =  ry_ * cosE - z * sinE;

    // Perspective divide
    const scale = camDist / (camDist + ry);

    return [cx + rx * scale, cy - rz * scale, ry];
}

// ==========================================
// DRAW SCENE
// ==========================================

function drawScene() {
    const W = canvas.width;
    const H = canvas.height;

    // Background
    ctx.fillStyle = '#111111';
    ctx.fillRect(0, 0, W, H);

    const cellSpacing = W / (GS * 2.2);   // Cell footprint size in world units
    const tempScale   = cellSpacing * 1.2; // Max column height multiplier
    const cx_world    = (GS - 1) / 2;
    const cy_world    = (GS - 1) / 2;

    // ── Build cell list for painter's-algorithm depth sorting ──
    const cells = [];

    for (let i = 0; i < GS; i++) {
        for (let j = 0; j < GS; j++) {
            const wx = (j - cx_world) * cellSpacing;
            const wy = (i - cy_world) * cellSpacing;
            const t  = temperature[i][j];
            const th = Math.min(1, t / 50) * tempScale * 0.55; // column height

            const [, , depth] = project(wx, wy, 0);

            cells.push({ i, j, wx, wy, t, th, depth });
        }
    }

    // Sort back-to-front (painter's algorithm)
    cells.sort((a, b) => b.depth - a.depth);

    const cosA       = Math.cos(camAzim);
    const sinA       = Math.sin(camAzim);
    const facingRight = cosA > 0;
    const facingFront = sinA > 0;

    // ── Draw each cell ──
    for (const cell of cells) {
        const { i, j, wx, wy, t, th } = cell;
        const ds = cellSpacing * 0.97; // Slight gap between cells

        const [pr, pg, pb] = tempColor(t);

        // Eight corners of the extruded cell block
        const b00 = project(wx - ds / 2, wy - ds / 2, 0);
        const b10 = project(wx + ds / 2, wy - ds / 2, 0);
        const b01 = project(wx - ds / 2, wy + ds / 2, 0);
        const b11 = project(wx + ds / 2, wy + ds / 2, 0);
        const t00 = project(wx - ds / 2, wy - ds / 2, th);
        const t10 = project(wx + ds / 2, wy - ds / 2, th);
        const t01 = project(wx - ds / 2, wy + ds / 2, th);
        const t11 = project(wx + ds / 2, wy + ds / 2, th);

        // ── Side faces (only if block has meaningful height) ──
        if (th > 0.5) {
            const darkR = Math.round(pr * 0.50);
            const darkG = Math.round(pg * 0.50);
            const darkB = Math.round(pb * 0.50);
            const midR  = Math.round(pr * 0.72);
            const midG  = Math.round(pg * 0.72);
            const midB  = Math.round(pb * 0.72);

            // Front face (facing camera on one axis)
            if (facingFront) {
                ctx.beginPath();
                ctx.moveTo(b01[0], b01[1]);
                ctx.lineTo(b11[0], b11[1]);
                ctx.lineTo(t11[0], t11[1]);
                ctx.lineTo(t01[0], t01[1]);
                ctx.closePath();
                ctx.fillStyle = `rgb(${darkR},${darkG},${darkB})`;
                ctx.fill();
            }

            // Side face (right or left depending on camera angle)
            if (!facingRight) {
                ctx.beginPath();
                ctx.moveTo(b00[0], b00[1]);
                ctx.lineTo(b01[0], b01[1]);
                ctx.lineTo(t01[0], t01[1]);
                ctx.lineTo(t00[0], t00[1]);
                ctx.closePath();
                ctx.fillStyle = `rgb(${midR},${midG},${midB})`;
                ctx.fill();
            } else {
                ctx.beginPath();
                ctx.moveTo(b10[0], b10[1]);
                ctx.lineTo(b11[0], b11[1]);
                ctx.lineTo(t11[0], t11[1]);
                ctx.lineTo(t10[0], t10[1]);
                ctx.closePath();
                ctx.fillStyle = `rgb(${midR},${midG},${midB})`;
                ctx.fill();
            }
        }

        // ── Top face ──
        ctx.beginPath();
        ctx.moveTo(t00[0], t00[1]);
        ctx.lineTo(t10[0], t10[1]);
        ctx.lineTo(t11[0], t11[1]);
        ctx.lineTo(t01[0], t01[1]);
        ctx.closePath();
        ctx.fillStyle   = `rgb(${pr},${pg},${pb})`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth   = 0.5;
        ctx.stroke();

        // ── Tree (if forested) ──
        if (forest[i][j] === 1) {
            drawTree(wx, wy, th, cellSpacing);
        }
    }
}

// ==========================================
// DRAW TREE
// ==========================================

/**
 * Renders a stylised conifer tree at world position (wx, wy)
 * on top of a column of height `th`.
 */
function drawTree(wx, wy, th, cellSpacing) {
    const treeH  = cellSpacing * 0.82;
    const treeW  = cellSpacing * 0.44;
    const trunkH = cellSpacing * 0.28;
    const trunkW = cellSpacing * 0.11;

    // Trunk base and top points
    const trunkBase = project(wx, wy, th);
    const trunkTop  = project(wx, wy, th + trunkH);

    // Trunk rectangle
    ctx.beginPath();
    ctx.moveTo(trunkBase[0] - trunkW, trunkBase[1] + trunkH * 0.2);
    ctx.lineTo(trunkBase[0] + trunkW, trunkBase[1] + trunkH * 0.2);
    ctx.lineTo(trunkTop[0]  + trunkW, trunkTop[1]  + trunkH * 0.05);
    ctx.lineTo(trunkTop[0]  - trunkW, trunkTop[1]  + trunkH * 0.05);
    ctx.closePath();
    ctx.fillStyle = '#7B5E3A';
    ctx.fill();

    // Three canopy layers (bottom to top)
    const layers = 3;

    for (let l = 0; l < layers; l++) {
        const frac      = l / layers;
        const layerBase = project(wx, wy, th + trunkH + treeH * frac * 0.70);
        const layerTop  = project(wx, wy, th + trunkH + treeH * (frac * 0.70 + 0.45));
        const lw        = treeW * (1 - frac * 0.50);

        // Slightly different green per layer for depth
        const green = `rgb(${28 + l * 14}, ${148 + l * 22}, ${38 + l * 10})`;

        ctx.beginPath();
        ctx.moveTo(layerBase[0] - lw, layerBase[1]);
        ctx.lineTo(layerBase[0] + lw, layerBase[1]);
        ctx.lineTo(layerTop[0],       layerTop[1]);
        ctx.closePath();
        ctx.fillStyle   = green;
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,60,0,0.35)';
        ctx.lineWidth   = 0.5;
        ctx.stroke();
    }
}

// ==========================================
// UPDATE SIMULATION
// ==========================================

function updateSim() {
    const nf = forest.map(row => [...row]);
    const nt = temperature.map(row => [...row]);

    for (let i = 0; i < GS; i++) {
        for (let j = 0; j < GS; j++) {

            // ── Euler temperature update ──
            let dT = SOLAR;

            if (forest[i][j] === 1) {
                dT -= COOLING; // Trees cool their cell
            }

            // Neighbour diffusion
            let sum = 0, count = 0;
            for (let ni = Math.max(0, i - 1); ni <= Math.min(GS - 1, i + 1); ni++) {
                for (let nj = Math.max(0, j - 1); nj <= Math.min(GS - 1, j + 1); nj++) {
                    sum += temperature[ni][nj];
                    count++;
                }
            }
            const avg      = sum / count;
            const diffusion = DIFFUSION * (avg - temperature[i][j]);

            nt[i][j] += dT + diffusion;
            if (nt[i][j] < 0) nt[i][j] = 0;

            // ── Monte Carlo forest update ──
            if (forest[i][j] === 1) {
                if (Math.random() < DEFOR) nf[i][j] = 0; // Deforestation event
            } else {
                if (Math.random() < REFOR) nf[i][j] = 1; // Reforestation event
            }
        }
    }

    forest      = nf;
    temperature = nt;
    generation++;
}

// ==========================================
// UPDATE STATS DISPLAY
// ==========================================

function updateStats() {
    let fc = 0, totalTemp = 0;

    for (let i = 0; i < GS; i++) {
        for (let j = 0; j < GS; j++) {
            totalTemp += temperature[i][j];
            if (forest[i][j] === 1) fc++;
        }
    }

    const avg = totalTemp / (GS * GS);

    document.getElementById('s-gen').textContent    = generation;
    document.getElementById('s-temp').textContent   = avg.toFixed(1) + '°C';
    document.getElementById('s-forest').textContent = fc;
}

// ==========================================
// ANIMATION LOOP
// ==========================================

function loop() {
    if (!running) return;
    updateSim();
    drawScene();
    updateStats();
    raf = requestAnimationFrame(loop);
}

// ==========================================
// CONTROLS
// ==========================================

function simStart() {
    if (!running) {
        running = true;
        document.getElementById('s-status').textContent = 'Running';
        loop();
    }
}

function simPause() {
    running = false;
    cancelAnimationFrame(raf);
    document.getElementById('s-status').textContent = 'Paused';
}

function simReset() {
    simPause();
    init();
    drawScene();
    updateStats();
    document.getElementById('s-status').textContent = 'Paused';
}

// ==========================================
// CAMERA — MOUSE DRAG
// ==========================================

canvas.addEventListener('mousedown', e => {
    dragStart = { x: e.clientX, y: e.clientY };
    dragAzim0 = camAzim;
    dragElev0 = camElev;
});

canvas.addEventListener('mousemove', e => {
    if (!dragStart) return;

    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;

    camAzim = dragAzim0 + dx * 0.01;
    camElev = Math.max(0.1, Math.min(1.4, dragElev0 - dy * 0.008));

    // Keep UI sliders in sync
    document.getElementById('r-rot').value  = ((camAzim * 180 / Math.PI) % 360 + 360) % 360;
    document.getElementById('r-elev').value = camElev * 180 / Math.PI;

    if (!running) drawScene();
});

canvas.addEventListener('mouseup',    () => { dragStart = null; });
canvas.addEventListener('mouseleave', () => { dragStart = null; });

// ==========================================
// CAMERA — SCROLL TO ZOOM
// ==========================================

canvas.addEventListener('wheel', e => {
    e.preventDefault();
    camDist = Math.max(300, Math.min(1200, camDist + e.deltaY * 0.5));
    document.getElementById('r-zoom').value = camDist;
    if (!running) drawScene();
}, { passive: false });

// ==========================================
// CAMERA — TOUCH DRAG
// ==========================================

canvas.addEventListener('touchstart', e => {
    const t = e.touches[0];
    dragStart = { x: t.clientX, y: t.clientY };
    dragAzim0 = camAzim;
    dragElev0 = camElev;
}, { passive: true });

canvas.addEventListener('touchmove', e => {
    if (!dragStart) return;
    const t  = e.touches[0];
    const dx = t.clientX - dragStart.x;
    const dy = t.clientY - dragStart.y;
    camAzim = dragAzim0 + dx * 0.01;
    camElev = Math.max(0.1, Math.min(1.4, dragElev0 - dy * 0.008));
    if (!running) drawScene();
}, { passive: true });

canvas.addEventListener('touchend', () => { dragStart = null; }, { passive: true });

// ==========================================
// INITIAL RENDER
// ==========================================

drawScene();
updateStats();