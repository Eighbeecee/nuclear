/**
 * Unit 3's faults (C6 stage 4). Equipment faults act on the plant as if the
 * equipment had stopped whatever its switch says (`effectiveInputs`); the
 * density interferometer's fault fools the readout and the density
 * controller, but not the physics; a damaged coil shield heats one coil.
 */
import type { FaultDef } from '../../../sim/game/types';
import type { InputValues } from '../../../engine/types';
import type { FusionState } from './plasma';

export const FAULTS: FaultDef[] = [
  { id: 'CRYO_A_TRIP', label: 'Refrigerator train A trips', group: 'Magnets', description: 'Refrigerator train A stops and cannot be restarted until repaired. One train cannot carry the coils at full power.' },
  { id: 'COIL_HOTSPOT', label: 'Coil 7 shield damaged', group: 'Magnets', description: 'Coil 7 takes several times its share of the nuclear heating. It warms towards a quench unless fusion power comes down.' },
  { id: 'VS_FAIL', label: 'Vertical controller fails', group: 'Plasma', description: 'The vertical position controller loses its power supply: the plasma drifts into the wall within seconds.' },
  { id: 'DENS_LOW', label: 'Density interferometer reads low', group: 'Instruments', description: 'The interferometer reads 15 % low. Density and burn control fuel to the wrong number; the indicated density and Greenwald fraction are low too.' },
  { id: 'RMP_FAIL', label: 'RMP coil supply fails', group: 'Divertor', description: 'The ELM-suppression coils lose their supply: ELMs return, whatever the switch says.' },
  { id: 'CIRC1_TRIP', label: 'Helium circulator 1 trips', group: 'Blanket', description: 'Circulator 1 stops: half the helium flow is lost.' },
  { id: 'TPLANT_FAIL', label: 'Tritium plant stops', group: 'Fuel cycle', description: 'Isotope separation stops: the exhaust stays in processing and the store drains.' },
  { id: 'GYRO_ARCS', label: 'Gyrotrons 1–3 arc', group: 'Heating', description: 'Three gyrotrons trip on arcs at once.', oneShot: true },
  { id: 'BEAMS_TRIP', label: 'Neutral beams trip', group: 'Heating', description: 'Both beam injectors trip (a high-voltage fault).', oneShot: true },
  { id: 'TG_TRIP', label: 'Spurious turbine trip', group: 'Turbine', description: 'The turbine-generator trips once.', oneShot: true },
];

export const fault = (s: FusionState, id: string): boolean => Boolean(s.game?.faults[id]);

/** The density the instruments (and the controllers) see. */
export const measuredDensity = (s: FusionState): number => s.n * (fault(s, 'DENS_LOW') ? 0.85 : 1);

/**
 * The inputs the plant acts on: equipment faults override their switches, and
 * grid auto-dispatch (when given) sets the burn setpoint.
 */
export function effectiveInputs(s: FusionState, inputs: Readonly<InputValues>, burnSetpoint: number | null): Readonly<InputValues> {
  const over: InputValues = {};
  if (fault(s, 'CRYO_A_TRIP')) over['CRYO.A.RUN'] = false;
  if (fault(s, 'CIRC1_TRIP')) over['CIRC.1.RUN'] = false;
  if (fault(s, 'VS_FAIL')) over['VS.AUTO'] = false;
  if (fault(s, 'RMP_FAIL')) over['ELM.RMP'] = false;
  if (fault(s, 'TPLANT_FAIL')) over['TPLANT.RUN'] = false;
  if (burnSetpoint !== null) over['BURN.SP'] = burnSetpoint;
  return Object.keys(over).length ? { ...inputs, ...over } : inputs;
}

export function oneShotFault(s: FusionState, id: string, say: (text: string) => void): void {
  if (id === 'GYRO_ARCS') {
    for (const u of s.m.heat.gyro.slice(0, 3)) if (u.state !== 'off') u.state = 'trip';
    say('Gyrotrons 1, 2 and 3 TRIPPED (arcs)');
  } else if (id === 'BEAMS_TRIP') {
    for (const u of s.m.heat.nbi) if (u.state !== 'off') u.state = 'trip';
    say('Neutral beams 1 and 2 TRIPPED (high-voltage fault)');
  } else if (id === 'TG_TRIP' && s.b && !s.b.tg.tripped) {
    s.b.tg.tripped = true;
    say('Turbine-generator TRIPPED (spurious signal): the dump valve takes the heat');
  }
}
