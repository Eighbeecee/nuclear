/**
 * Control rod banks: integral worth curves, sequenced control-bank motion with
 * overlap, individual bank motion, and gravity drop on a reactor trip.
 */
import {
  BANK_OVERLAP_START,
  BANKS,
  CONTROL_BANK_IDX,
  OVERLAP_COUNTER_MAX,
  ROD_DROP_TIME,
  ROD_STEPS,
} from '../params';

export interface RodState {
  /** Bank positions, steps withdrawn, in BANKS order. Fractional while moving. */
  pos: number[];
  /** Downward speed of each bank during a trip drop, steps/s. */
  dropSpeed: number[];
}

/** Rod selector values (the `ROD.SELECT` input). */
export const ROD_SELECT_CONTROL_SEQ = 0;
export const ROD_SELECT_SHUTDOWN = 1;
export const ROD_SELECT_OPTIONS = [
  { value: ROD_SELECT_CONTROL_SEQ, label: 'Control banks' },
  { value: ROD_SELECT_SHUTDOWN, label: 'Shutdown banks' },
];
const SHUTDOWN_BANK_IDX = BANKS.flatMap((b, i) => (b.kind === 'shutdown' ? [i] : []));

/** Constant acceleration so a fully withdrawn rod reaches the bottom in ROD_DROP_TIME. */
const DROP_ACCEL = (2 * ROD_STEPS) / (ROD_DROP_TIME * ROD_DROP_TIME);

/**
 * Integral worth fraction for an insertion fraction x (0 = out, 1 = in), using the
 * classic S-curve from a sin² differential worth.
 */
export function integralWorthFraction(x: number): number {
  const c = Math.min(1, Math.max(0, x));
  return c - Math.sin(2 * Math.PI * c) / (2 * Math.PI);
}

/** Reactivity of one bank at a position (pcm, ≤ 0). */
export function bankReactivity(bankIdx: number, pos: number): number {
  return -BANKS[bankIdx]!.worthPcm * integralWorthFraction(1 - pos / ROD_STEPS);
}

export function totalRodReactivity(rods: RodState): number {
  let r = 0;
  for (let i = 0; i < BANKS.length; i++) r += bankReactivity(i, rods.pos[i]!);
  return r;
}

/** Control bank positions for an overlap counter value (0 = all in, 612 = all out). */
export function controlPositionsFromCounter(counter: number): number[] {
  return CONTROL_BANK_IDX.map((_, k) => clampPos(counter - k * BANK_OVERLAP_START));
}

export function overlapCounter(rods: RodState): number {
  // Counter implied by the lead bank still moving: the highest-sequence bank above 0.
  for (let k = CONTROL_BANK_IDX.length - 1; k >= 0; k--) {
    const p = rods.pos[CONTROL_BANK_IDX[k]!]!;
    if (p > 0) return Math.min(OVERLAP_COUNTER_MAX, p + k * BANK_OVERLAP_START);
  }
  return 0;
}

export function makeRods(shutdownOut: boolean, counter: number): RodState {
  const pos: number[] = BANKS.map((b) => (b.kind === 'shutdown' && shutdownOut ? ROD_STEPS : 0));
  controlPositionsFromCounter(counter).forEach((p, k) => (pos[CONTROL_BANK_IDX[k]!] = p));
  return { pos, dropSpeed: BANKS.map(() => 0) };
}

export interface RodCommand {
  /** ROD.SELECT value. */
  select: number;
  /** +1 withdraw, −1 insert, 0 hold. */
  direction: number;
  /** Steps per minute. */
  speed: number;
}

/**
 * Move rods for one step. When `tripped` is set, all banks fall under gravity
 * and commands are ignored. Returns true if any rod moved.
 */
export function stepRods(rods: RodState, cmd: RodCommand, tripped: boolean, dt: number): boolean {
  if (tripped) {
    let moved = false;
    for (let i = 0; i < rods.pos.length; i++) {
      if (rods.pos[i]! <= 0) {
        rods.dropSpeed[i] = 0;
        continue;
      }
      rods.dropSpeed[i] = rods.dropSpeed[i]! + DROP_ACCEL * dt;
      rods.pos[i] = Math.max(0, rods.pos[i]! - rods.dropSpeed[i]! * dt);
      moved = true;
    }
    return moved;
  }
  rods.dropSpeed.fill(0);
  if (cmd.direction === 0) return false;

  const delta = (cmd.direction * cmd.speed * dt) / 60;
  if (cmd.select === ROD_SELECT_CONTROL_SEQ) return moveSequenced(rods, delta);
  if (cmd.select !== ROD_SELECT_SHUTDOWN) return false;
  // Shutdown banks move together.
  let moved = false;
  for (const idx of SHUTDOWN_BANK_IDX) {
    const before = rods.pos[idx]!;
    rods.pos[idx] = clampPos(before + delta);
    if (rods.pos[idx] !== before) moved = true;
  }
  return moved;
}

/**
 * Sequenced control-bank motion with overlap. When the banks are misaligned,
 * withdrawal goes A→D: a bank
 * moves out once the previous bank is at or above its overlap point.
 * Insertion goes D→A: a bank moves in once the next bank is at or below its
 * overlap point. This keeps working, without jumps, even if the banks were
 * misaligned by individual-bank moves.
 */
function moveSequenced(rods: RodState, delta: number): boolean {
  const idx = CONTROL_BANK_IDX;
  const p = idx.map((i) => rods.pos[i]!);

  // Normal case: banks are in sequence, so move the overlap counter as a unit.
  const counter = overlapCounter(rods);
  const aligned = controlPositionsFromCounter(counter).every((q, k) => Math.abs(q - p[k]!) < 1e-6);
  if (aligned) {
    const nextCounter = Math.min(OVERLAP_COUNTER_MAX, Math.max(0, counter + delta));
    if (nextCounter === counter) return false;
    controlPositionsFromCounter(nextCounter).forEach((q, k) => (rods.pos[idx[k]!] = q));
    return true;
  }

  // Misaligned (after individual bank moves): step-by-step interlock rules.
  const next = [...p];
  if (delta > 0) {
    for (let k = 0; k < idx.length; k++) {
      if (p[k]! >= ROD_STEPS) continue;
      const leaderOk = k === 0 || p[k - 1]! >= Math.min(ROD_STEPS, p[k]! + BANK_OVERLAP_START);
      if (leaderOk) next[k] = clampPos(p[k]! + delta);
    }
  } else {
    for (let k = idx.length - 1; k >= 0; k--) {
      if (p[k]! <= 0) continue;
      const followerOk = k === idx.length - 1 || p[k + 1]! <= Math.max(0, p[k]! - BANK_OVERLAP_START);
      if (followerOk) next[k] = clampPos(p[k]! + delta);
    }
  }
  let moved = false;
  idx.forEach((bank, k) => {
    if (next[k] !== p[k]) moved = true;
    rods.pos[bank] = next[k]!;
  });
  return moved;
}

function clampPos(p: number): number {
  return Math.min(ROD_STEPS, Math.max(0, p));
}
