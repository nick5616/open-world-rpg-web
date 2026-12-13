#!/usr/bin/env node
/* global PerformanceObserver, getComputedStyle, localStorage, requestAnimationFrame */
// Loading screen evidence, from the real client (solo, headless Chromium on
// the GPU): for each tier, from the click to the world,
//
//   - a screenshot as each stage is first seen (pt6-loading-<tier>-<stage>.png),
//   - the stage timeline and each checklist row's time,
//   - every animation frame checked: was any of the game visible before it was
//     ready? (a canvas on screen with the curtain missing or not opaque),
//   - keys pressed during the load (W held, I, Esc) reach nothing: the player
//     does not move, no panel is open when the curtain lifts,
//
//   - main-thread long tasks from the click to ready,
//
// then `?loadhold` (the details never finish): "Enter now" appears after
// SLOW_MS and lets the player in. Writes docs/evidence/pt6-loading.json.
// A fresh browser profile each run, so shaders compile with a cold cache
// (a player's first visit).
//
//   node client/src/ui/loading/dev/loading-shots.mjs
//   LODESTONE_CLIENT_URL=http://127.0.0.1:5381 node ...   # reuse a running solo Vite
//   ... --tiers high --no-hold
//   ... --only-hold

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..', '..', '..', '..');
const evidence = process.env.LODESTONE_SHOTS_OUT ? path.resolve(process.env.LODESTONE_SHOTS_OUT) : path.join(root, 'docs', 'evidence');
fs.mkdirSync(evidence, { recursive: true });
const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? process.argv[i + 1] : d;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tiers = arg('--tiers', 'high,low').split(',');
const doHold = !process.argv.includes('--no-hold');
const gpuArgs = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];

let base = process.env.LODESTONE_CLIENT_URL;
if (!base) {
  const port = Number(process.env.LODESTONE_SHOTS_PORT ?? 5384);
  base = `http://127.0.0.1:${port}`;
  const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: path.join(root, 'client'),
    env: { ...process.env, VITE_SOLO: '1' },
    shell: process.platform === 'win32',
    stdio: 'ignore',
  });
  process.on('exit', () => {
    try {
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(vite.pid), '/T', '/F'], { stdio: 'ignore' });
      else vite.kill();
    } catch {
      /* gone */
    }
  });
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {
      /* not up yet */
    }
    await sleep(500);
  }
}

/** Runs in the page from its first script: watches every frame from the click on. */
function watcher() {
  const w = window;
  w.__ld = { timeline: [], leaks: [], frames: 0, firstCanvasAt: null, readyAt: null, goneAt: null, start: null, long: [] };
  // Main-thread stalls during the load (the curtain's CSS keeps moving through them; its bar and words do not).
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) if (w.__ld.start !== null && w.__ld.readyAt === null) w.__ld.long.push(Math.round(e.duration));
  }).observe({ entryTypes: ['longtask'] });
  const tick = () => {
    const L = w.__ld;
    const cur = document.querySelector('[data-testid="world-loading"]');
    const canvas = document.querySelector('canvas');
    if (cur && L.start === null) L.start = performance.now();
    if (L.start !== null) {
      L.frames++;
      const t = Math.round(performance.now() - L.start);
      if (canvas && L.firstCanvasAt === null) L.firstCanvasAt = t;
      const stage = cur?.getAttribute('data-stage') ?? null;
      const last = L.timeline[L.timeline.length - 1];
      if (stage && (!last || last.stage !== stage)) L.timeline.push({ stage, t });
      if (stage === 'ready' && L.readyAt === null) L.readyAt = t;
      if (!cur && L.goneAt === null && L.readyAt !== null) L.goneAt = t;
      // The game is visible before it is ready if a canvas is up while the curtain is missing or see-through.
      if (canvas && L.readyAt === null) {
        const op = cur ? Number(getComputedStyle(cur).opacity) : 0;
        if (!cur || op < 0.999) L.leaks.push({ t, curtain: !!cur, opacity: op });
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function run(tier, opts = {}) {
  const browser = await chromium.launch({ headless: true, args: gpuArgs });
  const context = await browser.newContext({ viewport: opts.viewport ?? { width: 1280, height: 720 } });
  await context.addInitScript((t) => {
    localStorage.setItem('lodestone_quality_settings', JSON.stringify({ state: { setting: t, overrides: {}, style: 'hearth', effects: 'auto', detected: null }, version: 3 }));
  }, tier);
  await context.addInitScript(watcher);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 300)}`);
  });
  const name = opts.name ?? tier;
  await page.goto(`${base}/?solo${opts.query ?? ''}`);
  await page.waitForSelector('[data-testid="title-logo"]', { timeout: 60000 });
  await sleep(600);
  await page.click('[data-testid="play"]');
  await page.waitForSelector('[data-testid="world-loading"]', { timeout: 30000 });

  const shots = [];
  const seen = new Set();
  let keysTried = false;
  let moved = null;
  const want = new Set(opts.shots ?? ['open', 'land', 'shaders', 'details']); // settling is too short (well under a second) to catch
  const t0 = Date.now();
  for (;;) {
    const st = await page
      .evaluate(() => document.querySelector('[data-testid="world-loading"]')?.getAttribute('data-stage') ?? null)
      .catch(() => null);
    if (st === null || st === 'ready') break;
    if (!seen.has(st)) {
      seen.add(st);
      if (want.has(st)) {
        if (st !== 'open') await sleep(st === 'land' ? 1400 : 900); // let the cue's transition play
        const file = `pt6-loading-${name}-${st}.png`;
        await page.screenshot({ path: path.join(evidence, file) }).catch(() => {});
        shots.push(file);
      }
    }
    // Keys during the load reach nothing: hold W (and press I and Esc) once the world exists.
    if (!keysTried && opts.keys && (st === 'paint' || st === 'shaders' || st === 'details')) {
      keysTried = true;
      const before = await page.evaluate(() => window.__lodestone?.player()?.pos ?? null);
      await page.keyboard.down('KeyW');
      await sleep(1500);
      await page.keyboard.up('KeyW');
      await page.keyboard.press('KeyI');
      await page.keyboard.press('Escape');
      const after = await page.evaluate(() => window.__lodestone?.player()?.pos ?? null);
      if (before && after) moved = Math.hypot(after.x - before.x, after.z - before.z);
    }
    if (opts.hold && st === 'details') {
      await page.waitForSelector('[data-testid="world-loading-slow"]', { timeout: 90000 }).catch(async (e) => {
        console.log('no slow:', await page.evaluate(() => JSON.stringify({ ...window.__lodestoneLoading?.getState(), times: undefined })));
        throw e;
      });
      const file = `pt6-loading-${name}-slow.png`;
      await sleep(900);
      await page.screenshot({ path: path.join(evidence, file) });
      shots.push(file);
      await page.getByRole('button', { name: 'Enter now' }).click();
    }
    if (Date.now() - t0 > 240000) throw new Error(`${name}: still loading after 240 s at ${st}`);
    await sleep(60);
  }
  await page.waitForSelector('[data-testid="world-loading"]', { state: 'detached', timeout: 10000 });
  await sleep(400);
  const L = await page.evaluate(() => window.__ld);
  const panels = await page.evaluate(() => ({
    panels: document.querySelectorAll('[data-ui-panel]:not([style*="display: none"])').length,
    escMenu: !!document.querySelector('[data-testid="esc-menu"]'),
  }));
  const file = `pt6-loading-${name}-after.png`;
  await page.screenshot({ path: path.join(evidence, file) });
  shots.push(file);
  await browser.close();
  return { name, tier, query: opts.query ?? '', timeline: L.timeline, readyAtMs: L.readyAt, longTasks: { count: L.long.length, totalMs: L.long.reduce((a, b) => a + b, 0), longestMs: Math.max(0, ...L.long) }, curtainGoneMs: L.goneAt, firstCanvasMs: L.firstCanvasAt, framesWatched: L.frames, leaks: L.leaks.length, leakSample: L.leaks.slice(0, 5), keys: opts.keys ? { playerMovedM: moved, panelsOpenAfter: panels } : null, shots, errors };
}

/** The checklist mid-load (its rows and times), for the record: one more run, read at `settle`. */
async function checklist(tier) {
  const browser = await chromium.launch({ headless: true, args: gpuArgs });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.addInitScript((t) => {
    localStorage.setItem('lodestone_quality_settings', JSON.stringify({ state: { setting: t, overrides: {}, style: 'hearth', effects: 'auto', detected: null }, version: 3 }));
  }, tier);
  const page = await context.newPage();
  await page.goto(`${base}/?solo&autoplay=1`);
  await page.waitForSelector('[data-testid="world-loading"]', { timeout: 60000 });
  let rows = null;
  for (let i = 0; i < 4000; i++) {
    const r = await page
      .evaluate(() => {
        const el = document.querySelector('[data-testid="world-loading"]');
        if (!el) return { gone: true };
        return {
          stage: el.getAttribute('data-stage'),
          rows: [...document.querySelectorAll('[data-testid="world-loading-checklist"] li')].map((li) => ({ id: li.dataset.row, state: li.dataset.state, note: li.querySelector('.ls-ck-note')?.textContent, time: li.querySelector('.ls-ck-time')?.textContent })),
        };
      })
      .catch(() => ({ gone: true }));
    if (r.gone) break;
    if (r.rows?.length) rows = r;
    if (r.stage === 'ready') break;
    await sleep(40);
  }
  await browser.close();
  return rows;
}

const out = { at: new Date().toISOString(), viewport: '1280x720', runs: [] };
const onlyHold = process.argv.includes('--only-hold');
if (!onlyHold) {
  for (const tier of tiers) {
    const r = await run(tier, { keys: tier === tiers[0] });
    console.log(`${tier}: ready ${r.readyAtMs} ms, long tasks ${JSON.stringify(r.longTasks)}, ${r.timeline.map((x) => `${x.stage}@${x.t}`).join(' ')}; leaks ${r.leaks}; keys ${JSON.stringify(r.keys)}; errors ${r.errors.length}`);
    out.runs.push(r);
  }
  const phone = await run(tiers[0], { name: `${tiers[0]}-phone`, viewport: { width: 390, height: 844 }, shots: ['land', 'details'] });
  console.log(`phone: ready ${phone.readyAtMs} ms; leaks ${phone.leaks}`);
  out.runs.push(phone);
}
if (doHold || onlyHold) {
  const h = await run(tiers[0], { name: `${tiers[0]}-hold`, query: '&loadhold', hold: true, shots: [] });
  console.log(`hold: in after ${h.readyAtMs} ms via Enter now; leaks ${h.leaks}`);
  out.runs.push(h);
}
if (!onlyHold) out.checklistAtLastStep = await checklist(tiers[0]);
fs.writeFileSync(path.join(evidence, onlyHold ? 'pt6-loading-hold.json' : 'pt6-loading.json'), JSON.stringify(out, null, 2));
if (out.checklistAtLastStep) console.log(JSON.stringify(out.checklistAtLastStep, null, 1));
process.exit(0);
