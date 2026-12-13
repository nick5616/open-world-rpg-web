// The loading screen's landscape: ridges stay inside the panorama and in
// order (far above mid above near), and everything stands on its ridge.

import { describe, expect, it } from 'vitest';
import { FAR, HOUSES, MID, MID_TREES, NEAR, NEAR_TREES, ridgeHeight, ridgePath, TOWN_SPAN } from './landscape';

describe('landscape', () => {
  it('keeps every ridge inside the panorama, far behind and above the nearer ones', () => {
    for (let i = 0; i <= 200; i++) {
      const x = i / 200;
      const [f, m, n] = [ridgeHeight(FAR, x), ridgeHeight(MID, x), ridgeHeight(NEAR, x)];
      for (const h of [f, m, n]) expect(h).toBeGreaterThan(0.05);
      expect(f).toBeLessThan(0.95);
      expect(f).toBeGreaterThan(m);
      expect(m).toBeGreaterThan(n);
    }
  });

  it('closes each ridge down to the foot', () => {
    const d = ridgePath(MID);
    expect(d.startsWith('M0,1000 L')).toBe(true);
    expect(d.endsWith('L1000,1000 Z')).toBe(true);
  });

  it('stands trees and houses on their ridges, trees out of the town', () => {
    for (const t of MID_TREES) {
      expect(Math.abs(t.y - ridgeHeight(MID, t.x))).toBeLessThan(0.02);
      expect(t.x < TOWN_SPAN[0] || t.x > TOWN_SPAN[1]).toBe(true);
    }
    for (const t of NEAR_TREES) expect(Math.abs(t.y - ridgeHeight(NEAR, t.x))).toBeLessThan(0.02);
    for (const h of HOUSES) {
      expect(h.x).toBeGreaterThan(TOWN_SPAN[0]);
      expect(h.x).toBeLessThan(TOWN_SPAN[1]);
    }
  });
});
