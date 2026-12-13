// The online play screen: connect to the zone the director picked (WP04's
// ReadySession), show "connecting" until Welcome, then the world with
// prediction, remote players and the HUD's net slots. On a kick or a dropped
// connection it offers a reconnect (fresh ticket from the director: zone
// tickets live 60 s) or a way back to character select.

import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { Welcome } from '@lodestone/contracts';
import type { ReadySession } from '../account/types';
import { WorldCanvas } from '../world/WorldCanvas';
import type { GroundQuery } from '../sim/ground';
import type { PlayerDriver } from '../scene/PlayerController';
import { DEFAULT_GROUND } from '../scene/groundContext';
import { useAppStore } from '../stores/appStore';
import { useLoadingStore } from '../stores/loadingStore';
import { useDebugStore } from '../stores/debugStore';
import { localPlayer, netStats } from '../state/live';
import { startSocial, stopSocial, useSocialStore } from '../social';
import { requestVoiceToken, startVoice, stopVoice, voiceInputFlags } from '../voice';
import { netRuntime, useNetStore } from './netStore';
import { RemotePlayers } from './RemotePlayers';
import { envAt } from '../sim/stepEnv';
import { withDevMove } from '../sim/devStep';
import { ZoneSession, type SessionEnd } from './zoneSession';
import { AUTO_RETRY_DELAYS_MS, endCopy } from './endCopy'; // playtest 6 polish: friendly words, retries on their own
// WP12: exploration Events, map actions, re-issued local save blobs.
import { attachExploration } from '../ui/map/zoneLink';
// WP13: combat (input, predicted hits, HitClaims, enemies, HUD state).
import { attachCombat, combatDriverHooks } from '../combat/link';
import { CombatLayer } from '../combat/CombatLayer';
// WP14: inventory/loot Events and Interacts, pickups and containers in 3D.
import { attachInventory, LootLayer } from '../ui/inventory';
// WP15: world clock, demons, town defense, chemistry (fire, ice, pillars, rain).
import { attachNight, nightWorld } from '../systems/night';
import { NightLayer } from '../systems/NightLayer';
import { LightRig } from '../world/lights/LightRig';
import { ensureQuestHook, unhookQuests } from '../ui/quests/link';
import { QuestLayer } from '../ui/quests/QuestLayer';
import { ensureContentHook } from '../ui/content/link'; // CR 023 content
import { ContentLayer } from '../ui/content/ContentLayer';
import { ensureCampHook } from '../ui/camps/link'; // CR 025 camps
import { CampLayer } from '../ui/camps/CampLayer';
import { BuildLayer } from '../ui/build/BuildLayer'; // CR 041 base building
import { ensureMountHook } from '../ui/mounts/link'; // CR 027 mounts
import { SteedLayer } from '../ui/mounts/SteedLayer';
import { ensurePetHook } from '../ui/pets/link'; // CR 029 pets
import { PetLayer } from '../ui/pets/PetLayer';
import { ensureStoryHook } from '../ui/story/link'; // CR 035 main story
import { FinaleLayer } from '../ui/story/FinaleLayer';
import { NightHud } from '../systems/NightHud';
// Playtest 1: character stats, area difficulty, tower attunement (Events 900-903).
import { attachProgression } from '../ui/progression';
// Playtest 2: opt-in PvP and party duels (Events 990-997, Interact 70; CR 019).
import { attachPvp, DuelRing } from '../ui/pvp';
import { RiftLayer, RiftPortals } from '../rift/RiftLayer'; // playtest 6 polish: the rift arena and its shots, drawn

type Phase = { kind: 'connecting' } | { kind: 'playing'; welcome: Welcome } | { kind: 'ended'; end: SessionEnd } | { kind: 'error'; message: string };

/** ?transport=ws|wt forces a transport (debugging, the acceptance run). */
function preferredTransport(): 'auto' | 'websocket' | 'webtransport' {
  const t = new URLSearchParams(location.search).get('transport');
  return t === 'ws' ? 'websocket' : t === 'wt' ? 'webtransport' : 'auto';
}

function Overlay({ children }: { children: ReactNode }) {
  return (
    <div data-testid="net-overlay" style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: 'rgba(8,10,16,0.72)', zIndex: 90, font: '15px system-ui, sans-serif', color: '#e9ecef' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', maxWidth: 460, textAlign: 'center' }}>{children}</div>
    </div>
  );
}

function endButton(primary: boolean): CSSProperties {
  return { font: '600 13px system-ui, sans-serif', padding: '6px 16px', borderRadius: 6, cursor: 'pointer', border: '1px solid #c9a650', background: primary ? '#5a4626' : 'rgba(255,255,255,0.06)', color: '#f6e7c0' };
}

/**
 * Prediction and interpolation need the same ground the zone simulates on
 * (WP07: generated terrain), but the world runtime only exists after Welcome
 * tells us the seed and the wasm/atlas load. The session is built first with
 * this forwarding ground, which switches to the terrain before the player
 * controller mounts (WorldCanvas mounts the canvas only once the runtime is
 * loaded), so no predicted step ever runs on the flat placeholder.
 */
function forwardingGround(): GroundQuery & { target: GroundQuery } {
  const g = {
    target: DEFAULT_GROUND as GroundQuery,
    heightAt: (x: number, z: number) => g.target.heightAt(x, z),
    normalAt: (x: number, z: number) => g.target.normalAt?.(x, z) ?? { x: 0, y: 1, z: 0 },
    waterAt: (x: number, z: number) => (g.target.waterAt ? g.target.waterAt(x, z) : -Infinity),
    // WP09: the step views the ground at the player's level (caves); forward
    // it, or prediction would walk the surface while the zone walks the cave.
    // A target without caves is its own level view: steps are unchanged.
    atLevel: (y: number): GroundQuery => (g.target.atLevel ? g.target.atLevel(y) : g.target),
    // G3: voice occlusion asks whether a point between two heads is cave air.
    caveAir: (x: number, y: number, z: number) => g.target.caveAir?.(x, y, z) ?? false,
  };
  return g;
}

export function NetPlay({ ready }: { ready: ReadySession }) {
  const ground = useMemo(forwardingGround, []);
  const [phase, setPhase] = useState<Phase>({ kind: 'connecting' });
  const [session, setSession] = useState<ZoneSession | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [ticket, setTicket] = useState(ready.ticket);
  const setScreen = useAppStore((s) => s.setScreen);

  useEffect(() => {
    // Fly is a client-only debug tool: switch it off while online (the
    // controller also refuses it, this keeps the panel honest).
    useDebugStore.getState().setFly(false);
    const s = new ZoneSession({
      wsUrl: ready.zoneEndpoint,
      wtUrl: ready.zoneWtEndpoint,
      ticket,
      ground,
      saveBlob: ready.save ? new TextEncoder().encode(JSON.stringify(ready.save)) : undefined,
      prefer: preferredTransport(),
      // WP16: handoffs between zones happen inside the session; when our zone
      // dies, fail over to whoever owns the region now (fresh director ticket).
      zoneId: ready.zoneId,
      reconnect: async () => {
        const r = await ready.refreshTickets();
        return { zoneId: r.zone.zoneId, ticket: r.ticket, wsUrl: r.zone.endpoint, wtUrl: r.zone.wtEndpoint };
      },
    });
    netRuntime.session = s;
    const detachExploration = attachExploration(s, ready);
    const detachCombat = attachCombat(s, ground);
    const detachInventory = attachInventory(s); // WP14
    const detachNight = attachNight(s);
    const detachProgression = attachProgression(s);
    const detachPvp = attachPvp(s); // after attachCombat: chains its HitResult handler
    ensureQuestHook(); // playtest 1: quest log (ui/quests), before Hello so Event 950 is never missed
    ensureContentHook(); // CR 023: content sync and places (ui/content), before Hello too
    ensureCampHook(); // CR 025: camp pieces near you and your camp (ui/camps), before Hello too
    ensureMountHook(); // CR 027: your steed and steeds near you (ui/mounts), before Hello too
    ensurePetHook(); // CR 029: your pets, calm creatures, taming (ui/pets), before Hello too
    ensureStoryHook(); // CR 035: the main story, the finale, revives (ui/story), before Hello too
    let live = true;
    s.onEnd = (end) => live && setPhase({ kind: 'ended', end });
    s.start().then(
      (welcome) => {
        if (!live) return;
        setSession(s);
        setPhase({ kind: 'playing', welcome });
      },
      (e: unknown) => live && setPhase((p) => (p.kind === 'ended' ? p : { kind: 'error', message: e instanceof Error ? e.message : String(e) })),
    );
    return () => {
      live = false;
      detachExploration();
      detachCombat();
      detachInventory(); // WP14
      detachNight();
      detachProgression();
      detachPvp();
      unhookQuests();
      s.close('leaving');
      if (netRuntime.session === s) netRuntime.session = null;
      netStats.transport = netStats.rttMs = netStats.downKbps = netStats.upKbps = null;
      netStats.sync = null;
    };
  }, [ready, ticket, attempt]);

  // Social (WP08) runs alongside the zone connection and outlives zone
  // reconnects, so it is keyed on the ReadySession only. Tickets live 60 s:
  // the socket asks the director for a fresh one on every reconnect.
  useEffect(() => {
    startSocial({
      endpoint: ready.socialEndpoint,
      ticket: ready.socialTicket,
      refreshTicket: () => ready.refreshTickets().then((r) => r.socialTicket),
      zoneId: () => netRuntime.session?.zoneId || ready.zoneId, // WP16: follows handoffs
      position: () => ({ x: localPlayer.pos.x, z: localPlayer.pos.z }),
    });
    // WP11 proximity voice rides on the social session (voice_token).
    startVoice({
      requestToken: () => requestVoiceToken(),
      partyIds: () => (useSocialStore.getState().party?.members ?? []).map((m) => m.characterId),
      ground, // occlusion samples the same terrain the player walks on
      rawMic: new URLSearchParams(location.search).has('voiceRawMic'),
    });
    return () => {
      stopVoice();
      stopSocial();
    };
  }, [ready, ground]);

  // Playtest 6 polish: an expired ticket or a lost connection reconnects on its
  // own a few times (a fresh ticket each try) before the screen waits for a click.
  const [autoTries, setAutoTries] = useState(0);
  const ended = phase.kind === 'ended' || phase.kind === 'error';
  const copy = ended ? endCopy(phase.kind === 'ended' ? { kick: phase.end.kick?.name, reason: phase.end.reason || `code ${phase.end.code}` } : { reason: phase.message }) : null;
  const willRetry = !!copy?.autoRetry && autoTries < AUTO_RETRY_DELAYS_MS.length;
  useEffect(() => {
    if (phase.kind === 'playing') setAutoTries(0);
  }, [phase.kind]);
  // Connecting is the loading screen's second stage (ui/loading), with the character's name under it.
  useEffect(() => {
    if (phase.kind === 'connecting') useLoadingStore.getState().advance('connect', { detail: ready.character.name });
  }, [phase.kind, ready]);

  const reconnect = useCallback(async () => {
    setPhase({ kind: 'connecting' });
    setSession(null);
    try {
      const r = await ready.refreshTickets();
      setTicket(r.ticket);
    } catch {
      // The old ticket may still be valid (60 s); try it anyway.
    }
    setAttempt((a) => a + 1);
  }, [ready]);

  useEffect(() => {
    if (!ended || !willRetry) return;
    const t = setTimeout(() => {
      setAutoTries((n) => n + 1);
      void reconnect();
    }, AUTO_RETRY_DELAYS_MS[autoTries]);
    return () => clearTimeout(t);
  }, [ended, willRetry, autoTries, reconnect]);

  const driver = useMemo<PlayerDriver | undefined>(() => {
    if (!session || phase.kind !== 'playing') return undefined;
    const w = phase.welcome;
    return {
      spawn: { x: w.x / 100, y: w.y / 100, z: w.z / 100 },
      online: true,
      onStep: (r) => {
        // WP11: the speaking bit rides in the input flags (InputFlag.speaking).
        if (!r.fly) session.pushStep(r.seq, { ...r.input, flags: r.input.flags | voiceInputFlags() }, r.state, r.env);
      },
      afterFrame: () => session.flushInput(),
      takeCorrection: () => session.prediction.takeCorrection(),
      // WP10: rain/updrafts from the zone's seed at the synced server time,
      // the same inputs the zone steps with.
      env: () => withDevMove(envAt(w.seed, session.clock.serverNow())), // CR 032: dev fly / stamina (sim/devStep.ts)
      ...combatDriverHooks(),
    };
  }, [session, phase]);

  return (
    <>
      {driver && session && (
        <WorldCanvas driver={driver} seed={phase.kind === 'playing' ? phase.welcome.seed.toString() : undefined} genVersion={phase.kind === 'playing' ? phase.welcome.genVersion : undefined} onRuntime={(r) => { ground.target = r.ground; nightWorld(r); }}>
          <RemotePlayers session={session} />
          <CombatLayer />
          {/* WP14 */}
          <LootLayer />
          <NightLayer />
          <LightRig session={session} />
          <QuestLayer />
          <ContentLayer />
          <CampLayer />
          <BuildLayer />
          <SteedLayer />
          <PetLayer />
          <FinaleLayer />
          <DuelRing />
          <RiftLayer />
          <RiftPortals />
        </WorldCanvas>
      )}
      {driver && session && <NightHud />}
      {ended && copy && (
        <Overlay>
          <div data-testid="net-ended" style={{ fontSize: 19, fontFamily: 'Georgia, serif', color: '#f3d48a' }}>
            {copy.title}
          </div>
          <div style={{ opacity: 0.8, fontSize: 14 }}>{willRetry ? (autoTries > 0 ? `Trying again (${autoTries + 1} of ${AUTO_RETRY_DELAYS_MS.length})…` : copy.detail) : copy.autoRetry ? 'Could not get back in. Try again in a moment.' : copy.detail}</div>
          {!willRetry && (
            <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
              <button style={endButton(false)} onClick={() => setScreen('account')}>
                Characters
              </button>
              {copy.reload ? (
                <button style={endButton(true)} onClick={() => location.reload()}>
                  Reload
                </button>
              ) : (
                <button data-testid="net-reconnect" style={endButton(true)} onClick={() => (setAutoTries(0), void reconnect())}>
                  Reconnect
                </button>
              )}
            </div>
          )}
          {/* the wire's words, small, for bug reports */}
          <div data-testid="net-ended-reason" style={{ opacity: 0.4, fontSize: 11 }}>
            {phase.kind === 'ended' ? [phase.end.kick?.name, phase.end.reason || `code ${phase.end.code}`].filter(Boolean).join(': ') : phase.kind === 'error' ? phase.message : ''}
          </div>
        </Overlay>
      )}
    </>
  );
}

/** Play screen entry: online when the account screen handed over a session. */
export function useOnlineSession(): ReadySession | null {
  return useNetStore((s) => s.ready);
}
