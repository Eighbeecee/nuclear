/** Unit 2 annunciator windows and the conditions that light them. */
import type { AlarmConfig, AlarmDef, AlarmPriority } from '../../../control/annunciator';
import type { InputValues } from '../../../engine/types';
import { EFW_ON } from './feed';
import { DESIGNS, HALF_RATED_FLOW } from './params';
import { REG_OFF, regulatorAtLimit } from './control';
import { RODS } from './lattice';
import type { Unit2State } from './state';
import { fault } from './faults';

const WINDOWS: AlarmDef[] = [
  { id: 'AZ5', label: 'AZ-5 emergency shutdown', group: 'Reactor', log: true },
  { id: 'POWER_HIGH', label: 'Reactor power high (> 104 %)', group: 'Reactor', log: true },
  { id: 'PERIOD_SHORT', label: 'Reactor period short (< 30 s)', group: 'Reactor', log: true },
  { id: 'ORM_LOW', label: 'Operational reactivity margin low', group: 'Reactor', log: true },
  { id: 'AO_HIGH', label: 'Axial offset outside ±20 %', group: 'Reactor' },
  { id: 'TILT', label: 'Radial tilt above 10 %', group: 'Reactor' },
  { id: 'RODS_MOVING', label: 'Control rods moving', group: 'Reactor' },
  { id: 'REG_LIMIT', label: 'Regulator rods at end of travel', group: 'Reactor', log: true },
  { id: 'WITHDRAW_BLOCK', label: 'Rod withdrawal blocked', group: 'Reactor' },
  { id: 'AZ_NOT_COCKED', label: 'Emergency rods not cocked', group: 'Protection' },
  { id: 'STEPBACK', label: 'Power reduction in progress', group: 'Protection', log: true },
  { id: 'TRIP_BLOCKED', label: 'Protection trip blocked', group: 'Protection', log: true },
  { id: 'ECCS', label: 'ECCS injecting', group: 'Protection', log: true },
  { id: 'DRYOUT', label: 'Fuel channel dryout', group: 'Protection', log: true },
  { id: 'FUEL_FAILED', label: 'Fuel cladding failed (activity)', group: 'Protection', log: true },
  { id: 'CHANNEL_RUPTURE', label: 'Reactor space pressure high (channel rupture)', group: 'Protection', log: true },
  { id: 'DRUM1_LEVEL', label: 'Loop 1 drum level abnormal', group: 'Circulation', log: true },
  { id: 'DRUM2_LEVEL', label: 'Loop 2 drum level abnormal', group: 'Circulation', log: true },
  { id: 'DRUM_PRESS_HIGH', label: 'Drum pressure high', group: 'Circulation', log: true },
  { id: 'DRUM_PRESS_LOW', label: 'Drum pressure low', group: 'Circulation' },
  { id: 'LOOP_FLOW_LOW', label: 'Loop flow low', group: 'Circulation', log: true },
  { id: 'MCP_TRIP', label: 'Main circulation pump tripped', group: 'Circulation', log: true },
  { id: 'MCP_CAV', label: 'Pump suction margin low (cavitation)', group: 'Circulation', log: true },
  { id: 'COOLDOWN', label: 'Cooldown circuit in service', group: 'Circulation' },
  { id: 'TG1_TRIP', label: 'Turbine 1 tripped', group: 'Steam and feed' },
  { id: 'TG2_TRIP', label: 'Turbine 2 tripped', group: 'Steam and feed' },
  { id: 'BRUK_OPEN', label: 'BRU-K open', group: 'Steam and feed' },
  { id: 'BRUA_OPEN', label: 'BRU-A open (steam to atmosphere)', group: 'Steam and feed', log: true },
  { id: 'SAFETY_VALVES', label: 'Main safety valves open', group: 'Steam and feed', log: true },
  { id: 'FEED_LOSS', label: 'Main feed pumps off at power', group: 'Steam and feed', log: true },
  { id: 'EFW_RUN', label: 'Emergency feed pumps running', group: 'Steam and feed' },
  { id: 'OFFSITE', label: 'Offsite power lost', group: 'Protection', log: true },
];

/** Priority 1: act now. Priority 3: for awareness. Everything else is 2. */
const PRIORITY: Record<string, AlarmPriority> = {
  AZ5: 1, POWER_HIGH: 1, PERIOD_SHORT: 1, ORM_LOW: 1, ECCS: 1, DRYOUT: 1, FUEL_FAILED: 1, CHANNEL_RUPTURE: 1,
  DRUM_PRESS_HIGH: 1, LOOP_FLOW_LOW: 1, MCP_CAV: 1, SAFETY_VALVES: 1, FEED_LOSS: 1, OFFSITE: 1,
  RODS_MOVING: 3, COOLDOWN: 3, BRUK_OPEN: 3, EFW_RUN: 3,
};

export const ALARMS: AlarmDef[] = WINDOWS.map((a) => ({ ...a, priority: PRIORITY[a.id] ?? 2 }));

/**
 * Alarm-flood handling: the AZ-5 first-out group and what AZ-5, a turbine
 * trip or ECCS bring with them. Members are listed roots first.
 */
export const ALARM_CONFIG: AlarmConfig = {
  defs: ALARMS,
  firstOut: [
    {
      id: 'az5',
      label: 'AZ-5',
      trigger: 'AZ5',
      members: ['OFFSITE', 'CHANNEL_RUPTURE', 'MCP_TRIP', 'FEED_LOSS', 'MCP_CAV', 'LOOP_FLOW_LOW', 'TG1_TRIP', 'TG2_TRIP', 'POWER_HIGH', 'PERIOD_SHORT', 'DRUM_PRESS_HIGH', 'DRUM_PRESS_LOW', 'DRUM1_LEVEL', 'DRUM2_LEVEL', 'ECCS', 'ORM_LOW'],
    },
  ],
  consequences: {
    OFFSITE: ['TG1_TRIP', 'TG2_TRIP', 'MCP_TRIP', 'FEED_LOSS', 'EFW_RUN', 'LOOP_FLOW_LOW', 'BRUA_OPEN', 'DRUM_PRESS_HIGH', 'AZ5'],
    MCP_TRIP: ['STEPBACK', 'LOOP_FLOW_LOW', 'RODS_MOVING'],
    FEED_LOSS: ['EFW_RUN', 'DRUM1_LEVEL', 'DRUM2_LEVEL', 'BRUK_OPEN'],
    AZ5: ['RODS_MOVING', 'STEPBACK', 'AO_HIGH', 'TG1_TRIP', 'TG2_TRIP', 'BRUK_OPEN', 'BRUA_OPEN', 'DRUM1_LEVEL', 'DRUM2_LEVEL', 'DRUM_PRESS_LOW', 'FEED_LOSS', 'EFW_RUN'],
    ECCS: ['EFW_RUN', 'DRUM1_LEVEL', 'DRUM2_LEVEL', 'AZ5'],
    TG1_TRIP: ['BRUK_OPEN', 'DRUM_PRESS_HIGH', 'DRUM1_LEVEL', 'DRUM2_LEVEL', 'STEPBACK', 'RODS_MOVING'],
    TG2_TRIP: ['BRUK_OPEN', 'DRUM_PRESS_HIGH', 'DRUM1_LEVEL', 'DRUM2_LEVEL', 'STEPBACK', 'RODS_MOVING'],
  },
};

/**
 * Present windows the plant's mode explains: the operator did it on purpose.
 * Each rule checks the operator's own control, so the same window from a
 * failure still alerts. Blocked trips are never explained away.
 */
export function expectedAlarms(s: Unit2State, inputs: Readonly<InputValues>): Record<string, boolean> {
  return {
    // Rods moving because the operator drives them or the regulator is in charge.
    RODS_MOVING: !s.az5.active && (Boolean(inputs['ROD.OUT']) || Boolean(inputs['ROD.IN']) || Number(inputs['REG.MODE']) !== REG_OFF),
    // The cooldown circuit put in service by hand.
    COOLDOWN: Boolean(inputs['COOLDOWN.RUN']),
    // Emergency feed run by hand; an automatic start still alerts.
    EFW_RUN: Number(inputs['EFW.MODE']) === EFW_ON,
    // Turbines tripped by hand (shutdown).
    TG1_TRIP: s.steam.turbines[0].tripCause === 'Manual trip',
    TG2_TRIP: s.steam.turbines[1].tripCause === 'Manual trip',
  };
}

export function activeAlarms(s: Unit2State): Record<string, boolean> {
  const c = s.core;
  const atPower = c.kinetics.n > 0.05;
  const loops = s.circ.loops;
  const lvl = loops.map((l) => l.level);
  return {
    AZ5: s.az5.active,
    POWER_HIGH: c.kinetics.n > 1.04,
    PERIOD_SHORT: c.period > 0 && c.period < 30 && c.kinetics.n > 1e-6,
    // On the margin the operator sees (SKALA's, unless the live aid is on).
    ORM_LOW: !s.az5.active && (s.ormLive ? c.derived.orm : s.ctl.skala.orm) < DESIGNS[c.design].ormLimit,
    REG_LIMIT: !s.az5.active && regulatorAtLimit(s.ctl, c),
    WITHDRAW_BLOCK: !s.az5.active && s.ctl.withdrawBlock !== '',
    AZ_NOT_COCKED: !s.az5.active && RODS.some((r) => r.kind === 'AZ' && c.rods.pos[r.i]! > 0.05),
    STEPBACK: s.ctl.stepback.active,
    TRIP_BLOCKED: s.blocks,
    ECCS: s.protection.eccs,
    DRYOUT: (s.damage.dryout ?? []).some(Boolean),
    FUEL_FAILED: (s.damage.cladFailed ?? []).some(Boolean),
    CHANNEL_RUPTURE: (s.damage.ruptured ?? 0) > 0,
    AO_HIGH: atPower && Math.abs(c.derived.ao) > 20,
    TILT: atPower && c.derived.tilt > 10,
    RODS_MOVING: c.rods.motion.some((m) => m !== 0),
    DRUM1_LEVEL: lvl[0]! < 35 || lvl[0]! > 65,
    DRUM2_LEVEL: lvl[1]! < 35 || lvl[1]! > 65,
    DRUM_PRESS_HIGH: Math.max(loops[0].p, loops[1].p) > 7.3,
    DRUM_PRESS_LOW: atPower && Math.min(loops[0].p, loops[1].p) < 6.3,
    LOOP_FLOW_LOW: atPower && Math.min(loops[0].flow, loops[1].flow) < 0.7 * HALF_RATED_FLOW,
    MCP_CAV: loops.some((l) => l.margin < 0 && l.flow > 0.3 * HALF_RATED_FLOW),
    COOLDOWN: loops[0].cooldownMW + loops[1].cooldownMW > 0.5,
    TG1_TRIP: !s.steam.turbines[0].latched && s.steam.turbines[0].tripCause !== '',
    TG2_TRIP: !s.steam.turbines[1].latched && s.steam.turbines[1].tripCause !== '',
    // Dumping steam while generating means steam is being wasted.
    BRUK_OPEN: s.steam.bruk > 0.01 && s.steam.turbines.some((t) => t.breaker),
    BRUA_OPEN: s.steam.brua > 0.01,
    SAFETY_VALVES: s.steam.safety[0] || s.steam.safety[1],
    // Main feed lost at power (emergency feed alone cannot match the steam).
    FEED_LOSS: atPower && s.feed.flow[0] + s.feed.flow[1] < 0.5 * (loops[0].steam + loops[1].steam),
    MCP_TRIP: (s.circ.tripped ?? []).some(Boolean),
    OFFSITE: fault(s, 'LOOP'),
    EFW_RUN: s.feed.efw,
  };
}
