// Lines the loading screen turns through while the world loads: a few things
// worth knowing (each one true of the game as it ships; keys as the default
// bindings) and a few about the world. Short: one line at phone width is two.

export interface Hint {
  kind: 'tip' | 'lore';
  text: string;
}

export const HINTS: Hint[] = [
  { kind: 'tip', text: 'Space in the air jumps again; a third press while falling opens the glider.' },
  { kind: 'tip', text: 'Hold W into a cliff to climb. The wheel by the crosshair is your stamina.' },
  { kind: 'tip', text: 'J opens your journal, M the map. The gold diamond on the compass leads the way.' },
  { kind: 'tip', text: 'Demons rise at night. The strongest only fall to sunsteel, Light magic or the sunrise.' },
  { kind: 'tip', text: 'The bounty board in town posts work nearby: monsters to slay, ruins to explore.' },
  { kind: 'tip', text: 'P opens your camp. Rest in a bedroll to be Rested; it also sets where you respawn.' },
  { kind: 'tip', text: 'Carry a rod to a deep lake and press E to fish. Cook what you catch.' },
  { kind: 'tip', text: 'N opens the skill tree. Drag a learned spell onto a hotbar slot.' },
  { kind: 'tip', text: 'L is photo mode, H the emote wheel, T the third-person camera.' },
  { kind: 'tip', text: 'Carrying an instrument? U plays it, and players nearby can join the jam.' },
  { kind: 'tip', text: 'E talks to townsfolk: quests, shops and the odd piece of advice.' },
  { kind: 'tip', text: 'Esc has every control, the sound and graphics settings, and what is new.' },
  { kind: 'lore', text: 'A lodestone is a stone that remembers north. Travellers carry one so they come home.' },
  { kind: 'lore', text: 'Every hill, river and cavern of this world is grown from a single seed.' },
  { kind: 'tip', text: 'Climb a crystal tower and attune at the top: its land goes on your map, and you can fast travel back.' },
  { kind: 'lore', text: 'Lore tablets lie out in the wild. Each one remembers a little of what came before.' },
  { kind: 'lore', text: 'Under the meadows the caverns glitter, and deeper still the Depths run hot.' },
];

/** The hint shown `step` turns after `start`. */
export function hintAt(start: number, step: number): Hint {
  const n = HINTS.length;
  return HINTS[(((start + step) % n) + n) % n];
}

/** Seconds each hint stays up. */
export const HINT_S = 7;
