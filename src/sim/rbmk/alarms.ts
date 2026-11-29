/** Unit 2 annunciator windows and the conditions that light them. */
import type { AlarmDef } from '../../control/annunciator';
import { DESIGNS, HALF_RATED_FLOW } from '../params';
import type { Unit2State } from './state';

export const ALARMS: AlarmDef[] = [
  { id: 'AZ5', label: 'AZ-5 emergency shutdown', group: 'Reactor', log: true },
  { id: 'POWER_HIGH', label: 'Reactor power high (> 104 %)', group: 'Reactor', log: true },
  { id: 'PERIOD_SHORT', label: 'Reactor period short (< 30 s)', group: 'Reactor', log: true },
  { id: 'ORM_LOW', label: 'Operational reactivity margin low', group: 'Reactor', log: true },
  { id: 'AO_HIGH', label: 'Axial offset outside ±20 %', group: 'Reactor' },
  { id: 'TILT', label: 'Radial tilt above 10 %', group: 'Reactor' },
  { id: 'RODS_MOVING', label: 'Control rods moving', group: 'Reactor' },
  { id: 'DRUM1_LEVEL', label: 'Loop 1 drum level abnormal', group: 'Circulation', log: true },
  { id: 'DRUM2_LEVEL', label: 'Loop 2 drum level abnormal', group: 'Circulation', log: true },
  { id: 'DRUM_PRESS_HIGH', label: 'Drum pressure high', group: 'Circulation', log: true },
  { id: 'DRUM_PRESS_LOW', label: 'Drum pressure low', group: 'Circulation' },
  { id: 'LOOP_FLOW_LOW', label: 'Loop flow low', group: 'Circulation', log: true },
  { id: 'MCP_CAV', label: 'Pump suction margin low (cavitation)', group: 'Circulation', log: true },
  { id: 'COOLDOWN', label: 'Cooldown circuit in service', group: 'Circulation' },
  { id: 'TG1_TRIP', label: 'Turbine 1 tripped', group: 'Steam and feed' },
  { id: 'TG2_TRIP', label: 'Turbine 2 tripped', group: 'Steam and feed' },
  { id: 'BRUK_OPEN', label: 'BRU-K open', group: 'Steam and feed' },
  { id: 'BRUA_OPEN', label: 'BRU-A open (steam to atmosphere)', group: 'Steam and feed', log: true },
  { id: 'SAFETY_VALVES', label: 'Main safety valves open', group: 'Steam and feed', log: true },
  { id: 'FEED_LOSS', label: 'Main feed pumps off at power', group: 'Steam and feed', log: true },
  { id: 'EFW_RUN', label: 'Emergency feed pumps running', group: 'Steam and feed' },
];

export function activeAlarms(s: Unit2State): Record<string, boolean> {
  const c = s.core;
  const atPower = c.kinetics.n > 0.05;
  const loops = s.circ.loops;
  const lvl = loops.map((l) => l.level);
  return {
    AZ5: s.az5.active,
    POWER_HIGH: c.kinetics.n > 1.04,
    PERIOD_SHORT: c.period > 0 && c.period < 30 && c.kinetics.n > 1e-6,
    ORM_LOW: !s.az5.active && c.derived.orm < DESIGNS[c.design].ormLimit,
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
    FEED_LOSS: atPower && s.feed.flow[0] + s.feed.flow[1] < 0.5 * (loops[0].steam + loops[1].steam) && !s.feed.efw,
    EFW_RUN: s.feed.efw,
  };
}
