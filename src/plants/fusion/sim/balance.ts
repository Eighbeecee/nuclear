/**
 * Unit 3's balance of plant (C6 stage 3): the fuel cycle (tritium burned,
 * bred, extracted, processed and stored), the blanket and its helium loop,
 * heat rejection, the Brayton turbine-generator, and the house load. Runs
 * after the plasma and the machine each step.
 */
import type { InputValues, StepContext } from '../../../engine/types';
import * as P from './params';

export interface BalanceState {
  fuel: {
    /** Tritium inventories, kg: the storage beds, the exhaust being processed, and the blanket not yet extracted. */
    store: number;
    process: number;
    blanket: number;
    /** Rates over the last step, kg/s. */
    burn: number;
    bred: number;
    injected: number;
    /** Whether the tritium plant ran this step. */
    plantRunning: boolean;
  };
  he: {
    /** Helium outlet and blanket structure temperatures, °C; dump valve opening (0–1) and its integrator. */
    tOut: number;
    tStruct: number;
    dump: number;
    dumpInt: number;
    /** Decay heat of the activated structure, MW; helium flow as a fraction of full (the circulators running). */
    decay: number;
    flow: number;
    qBlanket: number;
    qToHelium: number;
    qDumped: number;
  };
  tg: {
    rpm: number;
    breaker: boolean;
    tripped: boolean;
    /** Gross electrical output, MW. */
    mwe: number;
    eff: number;
  };
  /** House load and net output, MW. */
  house: number;
  net: number;
  over: number;
}

export function newBalance(atPower: boolean, mwe = 0): BalanceState {
  return {
    fuel: { store: 1.0, process: 0, blanket: 0, burn: 0, bred: 0, injected: 0, plantRunning: true },
    he: { tOut: atPower ? P.HE_T_OUT : P.HE_T_FLOOR, tStruct: atPower ? P.HE_T_OUT + 50 : P.HE_T_FLOOR, dump: 0, dumpInt: 0, decay: 0, flow: 1, qBlanket: 0, qToHelium: 0, qDumped: 0 },
    tg: { rpm: atPower ? P.TG_RPM : 0, breaker: atPower, tripped: false, mwe, eff: atPower ? P.BRAYTON_EFF : 0 },
    house: 0,
    net: 0,
    over: 0,
  };
}

/** Brayton efficiency at a turbine inlet temperature. */
export const braytonEff = (t: number) => P.BRAYTON_EFF * Math.sqrt(Math.max(0, Math.min(1, (t - 350) / (P.HE_T_OUT - 350))));
/** Breeding ratio at a lithium-6 enrichment, %. */
export const breedingRatio = (li6: number) => P.TBR_MIN + ((P.TBR_MAX - P.TBR_MIN) * (Math.max(30, Math.min(90, li6)) - 30)) / 60;

export interface PlasmaPower {
  /** Fusion, neutron, alpha and heating power, MW; reactions per second; tritium fuelling, particles per second. */
  pfus: number;
  pneut: number;
  palpha: number;
  paux: number;
  reactions: number;
  tFuelling: number;
  /** House loads from the machine: refrigerator trains running, heating wall plug (MW). */
  cryoTrains: number;
  heatingWallplug: number;
}

/** One step of the balance of plant. Returns a protection request (or ''). */
export function stepBalance(b: BalanceState, pp: PlasmaPower, inputs: Readonly<InputValues>, dt: number, ctx: StepContext): string {
  const say = (text: string) => ctx.emit({ kind: 'message', text });
  const on = (id: string) => Boolean(inputs[id]);

  // ---- Fuel cycle.
  const f = b.fuel;
  f.burn = pp.reactions * P.T_MASS;
  f.bred = f.burn * breedingRatio(Number(inputs['LI6.ENRICH'] ?? 60));
  f.injected = pp.tFuelling * P.T_MASS;
  const plantRunning = on('TPLANT.RUN');
  f.plantRunning = plantRunning;
  const returned = plantRunning ? f.process / P.T_PROCESS_TAU : 0;
  const extracted = f.blanket / P.T_EXTRACT_TAU;
  f.process = Math.max(0, f.process + (f.injected - f.burn - returned) * dt);
  f.blanket = Math.max(0, f.blanket + (f.bred - extracted) * dt);
  f.store = Math.max(0, f.store + (returned + extracted - f.injected - f.store * P.T_DECAY) * dt);

  // ---- Blanket and helium: heat in, to the helium by the circulators' flow, out to the turbine or the dump.
  const h = b.he;
  const flow = ((on('CIRC.1.RUN') ? 1 : 0) + (on('CIRC.2.RUN') ? 1 : 0)) / 2;
  h.flow = flow;
  h.decay += ((P.ACTIVATION_FRACTION * pp.pneut - h.decay) * dt) / P.ACTIVATION_TAU;
  h.qBlanket = pp.pneut * P.BLANKET_MULT + pp.palpha + pp.paux + h.decay;
  h.qToHelium = P.BLANKET_UA * flow ** 0.8 * (h.tStruct - h.tOut);
  h.tStruct += ((h.qBlanket - h.qToHelium) * dt) / P.BLANKET_C;

  // ---- Turbine-generator: run up, synchronise, then follow the heat (up to its load setpoint).
  const tg = b.tg;
  if (inputs['TG.TRIP'] && !tg.tripped && (tg.breaker || tg.rpm > 0)) {
    tg.tripped = true;
    say('Turbine-generator TRIPPED: the dump valve takes the heat');
  }
  if (!on('TG.RUN')) tg.tripped = false;
  const running = on('TG.RUN') && !tg.tripped && h.tOut > 450;
  if (!running && tg.breaker) {
    tg.breaker = false;
    say('Generator breaker open');
  }
  if (running && !tg.breaker) tg.rpm = Math.min(P.TG_RPM, tg.rpm + P.TG_RUNUP * dt);
  else if (!running) tg.rpm = Math.max(0, tg.rpm - (tg.rpm / 120) * dt);
  if (running && !tg.breaker && on('GEN.SYNC') && Math.abs(tg.rpm - P.TG_RPM) <= P.TG_SYNC_WINDOW) {
    tg.breaker = true;
    say('Generator synchronised: breaker closed');
  }
  if (tg.breaker && !on('GEN.SYNC')) {
    tg.breaker = false;
    say('Generator breaker opened by hand');
  }
  tg.eff = braytonEff(h.tOut);
  const available = tg.eff * Math.max(0, h.qToHelium);
  const target = tg.breaker ? Math.min(Math.max(0, Number(inputs['TG.LOAD'] ?? 0)), P.GEN_MAX, available) : 0;
  tg.mwe += Math.max(-P.GEN_RAMP * 5 * dt, Math.min(P.GEN_RAMP * dt, target - tg.mwe));
  if (!tg.breaker) tg.mwe = 0;
  const qTurbine = tg.eff > 0.01 ? tg.mwe / tg.eff : 0;

  // ---- Heat rejection: the dump valve holds the outlet temperature at its setpoint.
  const err = (h.tOut - P.HE_T_OUT) / 50;
  if (on('DUMP.AUTO')) {
    h.dumpInt = Math.max(0, Math.min(1, h.dumpInt + 0.05 * err * dt));
    h.dump = Math.max(0, Math.min(1, h.dumpInt + 0.5 * err));
  } else h.dump = Math.max(0, Math.min(1, Number(inputs['DUMP.POS'] ?? 0) / 100));
  h.qDumped = h.dump * P.DUMP_MW * Math.max(0, Math.min(1, (h.tOut - 200) / 400));
  h.tOut = Math.max(P.HE_T_FLOOR, h.tOut + ((h.qToHelium - qTurbine - h.qDumped) * dt) / P.HE_LOOP_C);
  if (h.tStruct < P.HE_T_FLOOR) h.tStruct = P.HE_T_FLOOR;

  // ---- House load and net output.
  b.house = pp.cryoTrains * P.CRYO_TRAIN_MWE + pp.heatingWallplug + P.CIRCULATOR_MW * ((on('CIRC.1.RUN') ? 1 : 0) + (on('CIRC.2.RUN') ? 1 : 0)) + (plantRunning ? P.TRITIUM_PLANT_MWE : 0) + P.OTHER_MWE;
  b.net = tg.mwe - b.house;

  // ---- Protection: the blanket structure must not overheat.
  b.over = h.tStruct > P.BLANKET_T_TRIP ? b.over + dt : 0;
  return b.over > 2 ? `blanket overheating (${h.tStruct.toFixed(0)} °C)` : '';
}
