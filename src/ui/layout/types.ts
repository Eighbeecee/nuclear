/**
 * Theme-agnostic screen descriptions. A screen is a grid of panels; a panel
 * holds widgets bound to tags (indications) or inputs (controls). Labels, units
 * and ranges default to the tag/input metadata, so descriptions stay short.
 * The modern renderer (M5) and the retro renderer (M8) both read these.
 */

export interface Pen {
  tag: string;
  /** Override the legend label. */
  label?: string;
  /** Plot value × scale (e.g. MWe ÷ 10 to share a % axis). */
  scale?: number;
}

export type Widget =
  /** Numeric/text readout. `warn`/`alarm` ranges colour the value when outside [lo, hi]. */
  | { kind: 'value'; tag: string; label?: string; warn?: [number, number]; alarm?: [number, number]; big?: boolean }
  /** Horizontal bar against the tag range, with optional reference marks. */
  | { kind: 'bar'; tag: string; label?: string; min?: number; max?: number; marks?: { tag?: string; input?: string; value?: number; label: string }[]; log?: boolean }
  /** Boolean lamp. `bad` lamps light amber/red when on (e.g. "PORV open"). */
  | { kind: 'lamp'; tag: string; label?: string; on?: string; off?: string; bad?: boolean; invert?: boolean }
  | { kind: 'switch'; input: string; label?: string }
  | { kind: 'select'; input: string; label?: string }
  | { kind: 'slider'; input: string; label?: string; readback?: string }
  /** Push button. Momentary inputs are held while pressed. */
  | { kind: 'button'; input: string; label?: string; style?: 'danger' | 'primary' | 'normal' }
  /** `span` (s) fixes this trend's time span; otherwise it follows the window's trend span. */
  | { kind: 'trend'; title: string; pens: Pen[]; unit?: string; min?: number; max?: number; log?: boolean; height?: number; span?: number }
  /**
   * Plant widgets with bespoke rendering, drawn by the plant (PlantDef). Both
   * plants have a `mimic` and an `axialShape`, each its own.
   */
  | { kind: 'mimic' }
  | { kind: 'axialShape' }
  // Unit 1 (PWR)
  | { kind: 'rods' }
  | { kind: 'reactivity' }
  | { kind: 'permissives' }
  | { kind: 'trips' }
  /** Inverse count-rate (1/M) plot for the approach to criticality. */
  | { kind: 'invm' }
  // Unit 2 (RBMK)
  | { kind: 'rodMap' }
  | { kind: 'selectedRods' }
  | { kind: 'zoneMap' }
  /** Every rod's position on a small dial, in its lattice place. */
  | { kind: 'rodDials' }
  // Grid control centre (C4)
  /** Large frequency meter with the band, the deviation and its rate of change. */
  | { kind: 'freqMeter' }
  /** Every generator and both units: output, limits, cost, setpoints, starts, AGC, orders. */
  | { kind: 'gridUnits' }
  /** One-line diagram of the area: generators, load, the tie-line. */
  | { kind: 'gridOneLine' }
  /** Load, wind and solar forecast for the next six hours. */
  | { kind: 'loadForecast' }
  /** Tie-line schedule, load shedding and restoration, AGC and UFLS. */
  | { kind: 'gridControls' }
  /** Orders to the units and how they stand. */
  | { kind: 'gridOrders' }
  /** Grid scenarios, the one running, and its result. */
  | { kind: 'gridScenarios' }
  // Unit 3, the fusion plant (C6)
  /** The vessel's cross-section with the live plasma: shape, position, glow and the divertor strike points. */
  | { kind: 'plasmaSection' }
  /** The operating envelope: βN against q95, density against current with the Greenwald limit, and the disruptivity. */
  | { kind: 'envelope' }
  /** The unit's state at a glance: field, cryoplant, plasma, burn, heating, protection, divertor (a status strip). */
  | { kind: 'unitStatus' }
  /** The 16 field coils in their ring, coloured by temperature margin, with the field and its energy. */
  | { kind: 'magnetRing' }
  /** The gyrotrons and beams as a bank of tiles: power and state; click to switch a unit. */
  | { kind: 'heatingBank' }
  /** Where the power goes: heating, fusion, blanket, the turbine, the house load and the grid, band widths in proportion. */
  | { kind: 'powerFlow' }
  /** The tritium ledger: the store, processing and the blanket, and the flows between them. */
  | { kind: 'tritiumLedger' }
  // Reactor school (C5)
  /** A part of a chapter: its reading cards, checks, comparison, bridges, or the course overview and bench diagrams. */
  | { kind: 'school'; part: 'overview' | 'cards' | 'checks' | 'compare' | 'bridges' | 'final' | 'certificate' | 'modCurve' | 'rodCurve'; chapter?: string }
  // Shared game widgets
  | { kind: 'scenario' }
  | { kind: 'scenarioList' }
  /** Solo hidden-fault practice (C3). */
  | { kind: 'practice' }
  | { kind: 'faults' }
  | { kind: 'gridSession' }
  | { kind: 'gridForecast' }
  | { kind: 'gridScore' }
  | { kind: 'tutorials' }
  /** The procedure library and the procedure in progress (C2). */
  | { kind: 'procedures' }
  /** Critical safety function status board (plants that publish CSF tags). */
  | { kind: 'csf' }
  | { kind: 'note'; text: string };

export interface Panel {
  title: string;
  widgets: Widget[];
  /** Grid column span (1–3) on wide screens. */
  span?: number;
}

export interface Screen {
  id: string;
  title: string;
  /** Keyboard shortcut (shown in the tab). */
  key?: string;
  panels: Panel[];
}
