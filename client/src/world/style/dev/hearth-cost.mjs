#!/usr/bin/env node
/* global localStorage, requestAnimationFrame */
// Playtest 6 (Hearth style): what each part of the new look costs, on one
// machine, uncapped (no vsync), in the real solo client. Per tier it stands
// in the dusk meadow near the spawn and measures 5 s windows of frame times,
// twice in A/B/A/B order so drift (streaming, GPU clocks) shows up:
//
//   legacy              the old default (Lodestone, now "Legacy")
//   hearth              the new default, everything on
//   hearth-noshadow     Hearth with shadows forced off (Low: what the raised rig costs)
//   hearth-noaa         Hearth with anti-aliasing forced off (Low: what FXAA costs)
//
//   node client/src/world/style/dev/hearth-cost.mjs                 # Low and High
//   node client/src/world/style/dev/hearth-cost.mjs --tiers low
//   LODESTONE_CLIENT_URL=http://127.0.0.1:5381 node ...             # reuse a running solo Vite
//
// Prints a table and writes docs/evidence/pt6-hearth-cost.json (or
// LODESTONE_SHOTS_OUT). Frame times on a shared GPU are noisy: compare the
// two rounds before trusting a difference under ~0.5 ms.

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..', '..', '..', '..');
const out = process.env.LODESTONE_SHOTS_OUT ? path.resolve(process.env.LODESTONE_SHOTS_OUT) : path.join(root, 'docs', 'evidence');
fs.mkdirSync(out, { recursive: true });
const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? process.argv[i + 1] : d;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tiers = arg('--tiers', 'low,high').split(',');
const windowMs = Number(arg('--window', '5000'));

let base = process.env.LODESTONE_CLIENT_URL;
if (!base) {
  const port = Number(process.env.LODESTONE_SHOTS_PORT ?? 5383);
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

const CONFIGS = [
  { name: 'legacy', style: 'lodestone', over: null },
  { name: 'hearth', style: 'hearth', over: null },
  { name: 'hearth-noshadow', style: 'hearth', over: { shadows: 'off' } },
  { name: 'hearth-noaa', style: 'hearth', over: { antialias: 'off' } },
];

const results = [];
for (const tier of tiers) {
  const browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.addInitScript((t) => {
    localStorage.setItem('lodestone_quality_settings', JSON.stringify({ state: { setting: t, overrides: {}, style: 'hearth', effects: 'auto', detected: null }, version: 3 }));
    const w = window;
    w.__cost = { frames: [], rec: false };
    let last = performance.now();
    const tick = (now) => {
      if (w.__cost.rec) w.__cost.frames.push(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, tier);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/?solo&autoplay=1`);
  await page.waitForSelector('[data-testid="world-loading"]', { timeout: 120000 });
  await page.waitForSelector('[data-testid="world-loading"]', { state: 'detached', timeout: 180000 });
  const L = (fn, a) => page.evaluate(fn, a);
  await L(() => {
    window.__lodestone.setFreezeTime(true);
    const W = window.__lodestoneWorld;
    const s = W.stats().spawn ?? window.__lodestone.player().pos;
    window.__lodestone.teleport({ x: s.x + 40, z: s.z + 30 });
    window.__lodestone.setTimeOfDay(17.6 * 150);
    window.__lodestone.setRain(false);
    window.__lodestone.setLook(1.25, -0.04);
  });
  for (let i = 0; i < 60; i++) {
    const st = await L(() => window.__lodestoneWorld.stats());
    if (st.terrain.queued + st.terrain.inFlight === 0 && st.terrain.missingWanted === 0) break;
    await sleep(250);
  }
  await sleep(3000);
  const rows = {};
  for (let round = 0; round < 2; round++) {
    for (const c of CONFIGS) {
      await L(([style, over]) => {
        window.__lodestone.setGraphics(null);
        if (over) window.__lodestone.setGraphics(over);
        window.__lodestone.setStyle(style);
      }, [c.style, c.over]);
      await sleep(3500); // a chain rebuild + shader warm-up
      await L(() => {
        window.__cost.frames = [];
        window.__cost.rec = true;
      });
      await sleep(windowMs);
      const { frames, frame } = await L(() => {
        window.__cost.rec = false;
        return { frames: window.__cost.frames, frame: window.__lodestoneWorld.stats().frame };
      });
      const s = [...frames].sort((a, b) => a - b);
      const q = (p) => +(s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0).toFixed(2);
      (rows[c.name] ??= []).push({ p50: q(0.5), p90: q(0.9), frames: frames.length, calls: frame?.calls, shadowCalls: frame?.shadowCalls });
    }
  }
  await L(() => window.__lodestone.setGraphics(null));
  console.log(`\n[${tier}] dusk meadow, 1280x720, uncapped; p50 / p90 ms per round (calls, of which shadow)`);
  for (const c of CONFIGS) {
    const r = rows[c.name];
    console.log(`  ${c.name.padEnd(16)} ${r.map((x) => `${x.p50.toFixed(2)} / ${x.p90.toFixed(2)}`).join('   ')}   (${r[0].calls} calls, ${r[0].shadowCalls} shadow)`);
    results.push({ tier, config: c.name, rounds: r });
  }
  if (errors.length) console.log(`[${tier}] page errors:\n  ${errors.slice(0, 8).join('\n  ')}`);
  await browser.close();
}

fs.writeFileSync(path.join(out, 'pt6-hearth-cost.json'), JSON.stringify({ date: new Date().toISOString(), base, windowMs, results }, null, 2) + '\n');
process.exit(0);
