/**
 * Unit 3's machine around the plasma (C6 stage 2): the toroidal-field magnets
 * and their cryoplant, quench detection and protection, the heating units
 * (gyrotrons and neutral beams) that trip now and then, the divertor with its
 * ELMs, and the protection system that ends the plasma when the machine is at
 * risk. `stepMachineBefore` runs ahead of the plasma, `stepMachineAfter` after.
 */
import type { InputValues, StepContext } from '../../../engine/types';
import * as P from './params';
import { nextRandom, randomValue } from './physics';

export type UnitState = 'off' | 'on' | 'trip' | 'restart';

export interface HeatUnit {
  state: UnitState;
  /** Delivered power, MW, and the restart countdown, s. */
  p: number;
  restart: number;
}

export interface MachineState {
  mag: {
    /** Field on axis, T. */
    B: number;
    dumping: boolean;
    /** Coil temperatures, K, and the helium supply temperature. */
    coilT: number[];
    heT: number;
    /** The coil that quenched (−1: none), and seconds it has been quenching without a dump. */
    quench: number;
    quenchTime: number;
    /** After a fast discharge the field stays off until the coils are switched off and on again. */
    latched: boolean;
    /** Heat into the helium and the cryoplant's capacity, kW. */
    load: number;
    capacity: number;
  };
  heat: { gyro: HeatUnit[]; nbi: HeatUnit[]; ecrh: number; nbiP: number; rng: number };
  div: {
    /** Tile surface temperature, °C (steady part), and with an ELM spike. */
    T: number;
    peak: number;
    q: number;
    frad: number;
    elmSpike: number;
    elmFreq: number;
    /** Seconds over the trip temperature, and life used, %. */
    over: number;
    used: number;
  };
  /** The protection system: a request to end the plasma (cleared once acted on), and the last action. */
  prot: { request: string; last: string };
}

/** Each coil's share of the nuclear heating: ports and shielding differ around the ring. */
export const COIL_SHARE = Array.from({ length: P.TF_COILS }, (_, i) => 1 + 0.18 * Math.sin((2 * Math.PI * i) / P.TF_COILS + 0.7) + (i === 6 ? 0.1 : 0));
const SHARE_SUM = COIL_SHARE.reduce((a, b) => a + b, 0);

const unit = (on: boolean): HeatUnit => ({ state: on ? 'on' : 'off', p: 0, restart: 0 });

export function newMachine(energised: boolean): MachineState {
  return {
    mag: { B: energised ? P.B0 : 0, dumping: false, coilT: COIL_SHARE.map(() => P.COIL_T_NOMINAL), heT: P.HE_T_MIN, quench: -1, quenchTime: 0, latched: false, load: 0, capacity: 2 * P.CRYO_TRAIN },
    heat: { gyro: Array.from({ length: P.GYROTRONS }, () => unit(true)), nbi: Array.from({ length: P.NBI_UNITS }, () => unit(true)), ecrh: 0, nbiP: 0, rng: 98765 },
    div: { T: P.DIV_T0, peak: P.DIV_T0, q: 0, frad: 0, elmSpike: 0, elmFreq: 0, over: 0, used: 0 },
    prot: { request: '', last: '' },
  };
}

/** Field stored energy, GJ. */
export const fieldEnergy = (B: number) => P.TF_ENERGY * (B / P.B0) ** 2;
/** Current-sharing temperature at a field, K: margin grows as the field falls. */
export const coilTcs = (B: number) => P.COIL_T_CS + 20 * (1 - B / P.B0);

const on = (inputs: Readonly<InputValues>, id: string) => Boolean(inputs[id]);

/** Before the plasma: magnets and the heating units (what the plasma gets). */
export function stepMachineBefore(m: MachineState, inputs: Readonly<InputValues>, dt: number, ctx: StepContext): void {
  const say = (text: string) => ctx.emit({ kind: 'message', text });
  const mag = m.mag;

  // ---- Field: energise, de-energise, or a fast discharge into the dump resistors.
  if (!mag.dumping && inputs['TF.DUMP'] && mag.B > 0.01) {
    mag.dumping = true;
    say('TF fast discharge: the field coils are dumping their energy into the resistors');
  }
  if (mag.dumping) {
    mag.B *= Math.exp(-dt / P.TF_DUMP_TAU);
    if (mag.B < 0.05) {
      mag.B = 0;
      mag.dumping = false;
      mag.latched = true;
      say('TF fast discharge complete: the field is off. Switch the field coils off and on to energise again');
    }
  } else {
    if (!on(inputs, 'TF.ON')) mag.latched = false;
    const target = on(inputs, 'TF.ON') && mag.quench < 0 && !mag.latched ? P.B0 : 0;
    const coldEnough = Math.max(...mag.coilT) < P.COIL_T_NOMINAL + 4;
    if (target > mag.B && coldEnough) mag.B = Math.min(target, mag.B + P.TF_RAMP * dt);
    else if (target < mag.B) mag.B = Math.max(target, mag.B - P.TF_RAMP * dt);
  }

  // ---- Heating units: each runs at its share of the setpoint; above 90 % of rating it can trip.
  const heat = m.heat;
  const rand = () => {
    heat.rng = nextRandom(heat.rng);
    return randomValue(heat.rng);
  };
  const bank = (units: HeatUnit[], prefix: string, name: string, setpoint: number, rating: number, mtbt: number) => {
    for (let i = 0; i < units.length; i++) {
      const u = units[i]!;
      const want = on(inputs, `${prefix}.${i + 1}.ON`);
      if (!want) u.state = u.state === 'trip' ? 'trip' : 'off';
      else if (u.state === 'off') u.state = 'on';
      if (u.state === 'trip' && inputs['HEAT.RESET'] && want) {
        u.state = 'restart';
        u.restart = P.HEAT_RESTART;
      }
      if (u.state === 'restart') {
        u.restart -= dt;
        if (u.restart <= 0) u.state = 'on';
      }
    }
    const ready = units.filter((u) => u.state === 'on');
    const each = ready.length ? Math.min(rating, Math.max(0, setpoint) / ready.length) : 0;
    for (const u of units) {
      u.p = u.state === 'on' ? each : 0;
      if (u.state === 'on' && each > 0.9 * rating && rand() < dt / (mtbt * 3600)) {
        u.state = 'trip';
        u.p = 0;
        say(`${name} ${units.indexOf(u) + 1} TRIPPED (arc detected); reset it to restart`);
      }
    }
    return units.reduce((a, u) => a + u.p, 0);
  };
  heat.ecrh = bank(heat.gyro, 'GYRO', 'Gyrotron', Number(inputs['ECRH.P'] ?? 0), P.GYRO_MW, P.GYRO_MTBT_H);
  heat.nbiP = bank(heat.nbi, 'NBI', 'Neutral beam', Number(inputs['NBI.P'] ?? 0), P.NBI_MW, P.NBI_MTBT_H);
}

/**
 * After the plasma: heat into the coils and the cryoplant, quench detection
 * and protection, the divertor and its ELMs, and protection requests.
 */
export function stepMachineAfter(
  m: MachineState,
  plasma: { on: boolean; hmode: boolean; pfus: number; ploss: number; W: number; fImp: number },
  inputs: Readonly<InputValues>,
  dt: number,
  ctx: StepContext,
  /** A coil whose shield is damaged takes this multiple of its nuclear heating (a fault). */
  hotspot: { coil: number; factor: number } | null = null,
): string {
  const say = (text: string) => ctx.emit({ kind: 'message', text });
  const mag = m.mag;
  let damaged = '';

  // ---- Coils and the cryoplant.
  const trains = (on(inputs, 'CRYO.A.RUN') ? 1 : 0) + (on(inputs, 'CRYO.B.RUN') ? 1 : 0);
  const nuclear = (P.COIL_NUCLEAR_PER_100MW * Math.max(0, plasma.pfus)) / 100;
  let toHelium = 0;
  for (let i = 0; i < P.TF_COILS; i++) {
    const q = P.COIL_STATIC / P.TF_COILS + ((nuclear * COIL_SHARE[i]!) / SHARE_SUM) * (hotspot && hotspot.coil === i ? hotspot.factor : 1);
    const out = P.COIL_H * (mag.coilT[i]! - mag.heT);
    // A quenching coil heats itself: its current flows through normal metal.
    const ohmic = i === mag.quench && mag.B > 0.05 ? 40 * (mag.B / P.B0) ** 2 : 0;
    mag.coilT[i] = mag.coilT[i]! + ((q + ohmic - out) * dt) / P.COIL_C;
    toHelium += out;
  }
  mag.load = toHelium;
  mag.capacity = trains * P.CRYO_TRAIN;
  const removed = Math.min(trains * P.CRYO_TRAIN, Math.max(0, toHelium + (mag.heT - P.HE_T_MIN) * 5));
  mag.heT = Math.max(P.HE_T_MIN, mag.heT + ((toHelium - removed) * dt) / P.HE_C);

  // ---- Quench detection and protection.
  const tcs = coilTcs(mag.B);
  if (mag.quench < 0 && mag.B > 0.5) {
    const i = mag.coilT.findIndex((t) => t > tcs);
    if (i >= 0) {
      mag.quench = i;
      mag.quenchTime = 0;
      say(`QUENCH in TF coil ${i + 1} (${mag.coilT[i]!.toFixed(1)} K, above ${tcs.toFixed(1)} K)`);
      if (on(inputs, 'QP.ARMED')) {
        mag.dumping = true;
        m.prot.last = `Quench in TF coil ${i + 1}: fast discharge`;
        say('Quench protection: TF fast discharge started');
      } else say('QUENCH PROTECTION DISARMED: the coil is not being discharged');
    }
  }
  if (mag.quench >= 0) {
    if (!mag.dumping && mag.B > 0.05) {
      mag.quenchTime += dt;
      if (mag.quenchTime > P.QUENCH_BURN_TIME) {
        damaged = `TF coil ${mag.quench + 1} quenched with its protection disarmed: ${fieldEnergy(mag.B).toFixed(0)} GJ of field energy went into one coil, which burned through. The magnet system is destroyed.`;
      }
    }
    if (mag.B < 0.05 && mag.coilT[mag.quench]! < tcs - 2) {
      say(`TF coil ${mag.quench + 1} has recovered from its quench`);
      mag.quench = -1;
    }
  }

  // ---- Divertor: power across the separatrix, radiated by seeding, onto the targets; ELMs in H-mode.
  const d = m.div;
  const seeded = Math.max(0, plasma.fImp - P.IMP_INTRINSIC);
  d.frad = plasma.on ? 1 - 0.7 * Math.exp(-seeded / 0.0005) : 0;
  d.q = plasma.on ? (plasma.ploss * (1 - d.frad)) / P.DIV_AREA : 0;
  d.T += ((P.DIV_T0 + P.DIV_T_PER_MWM2 * d.q - d.T) * dt) / P.DIV_TAU;
  const elming = plasma.on && plasma.hmode && !on(inputs, 'ELM.RMP');
  // Each ELM's energy (a few % of the stored energy) reaches the targets partly unradiated: a surface spike.
  d.elmSpike = elming ? 65 * P.ELM_FRACTION * plasma.W * (1 - 0.5 * d.frad) : 0;
  d.elmFreq = elming ? Math.max(1, plasma.ploss / (P.ELM_FRACTION * plasma.W)) : 0;
  d.peak = d.T + d.elmSpike;
  // Erosion: life used while the surface runs above the damage temperature.
  d.used += (Math.max(0, d.peak - P.DIV_T_DAMAGE) / 100) * 0.01 * dt;
  d.over = d.peak > P.DIV_T_TRIP ? d.over + dt : 0;

  // ---- Protection requests (acted on by the plasma step, through the mitigation system).
  m.prot.request = '';
  if (plasma.on) {
    if (d.over > 2) m.prot.request = `divertor overheating (${d.peak.toFixed(0)} °C)`;
    else if (mag.B < P.FIELD_LOST * P.B0) m.prot.request = mag.dumping ? 'the field coils are discharging' : 'the toroidal field is too low';
  }
  return damaged;
}
