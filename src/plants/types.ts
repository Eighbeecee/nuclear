/**
 * What the shared shell needs to know about a plant: its identity, header
 * settings, screens, crew areas, where it keeps its browser storage, and how
 * to draw the widgets only it has.
 */
import type { SessionConfig } from '../engine/session/policy';
import type { InitialCondition } from '../engine/types';
import type { UiContext } from '../ui/context';
import type { PlantUi } from '../ui/layout/plantUi';
import type { Screen, Widget } from '../ui/layout/types';
import type { Rendered } from '../ui/modern/widgets';

export type PlantId = 'pwr' | 'rbmk' | 'grid' | 'school' | 'fusion';

export interface PlantDef {
  id: PlantId;
  /** The model's id (`PlantModel.id`), as carried in saves and session metadata. */
  modelId: string;
  /** Prefix of this plant's browser storage keys (kept from the separate apps, so saves survive). */
  storage: string;
  ui: PlantUi;
  screens: Screen[];
  session: SessionConfig;
  /** The plant's own widget kinds in the modern theme. */
  modernWidget(w: Widget, ctx: UiContext): Rendered | undefined;
  /** The plant's own widget kinds as panel hardware; undefined falls back to the modern widget. */
  retroWidget(w: Widget, ctx: UiContext): Rendered | undefined;
  /** Tag and input ids a plant widget shows (tutorial "show me"). */
  widgetRefs(w: Widget): string[] | undefined;
  /** Plant widget kinds drawn as paper recorders in the retro theme. */
  recorders?: string[];
  /** No instructor station (the grid: each unit desk has its own). */
  noInstructor?: boolean;
  /** No alarm and event-log sidebar (the school's reading view). */
  noSidebar?: boolean;
  /** No developer Debug tab (the school). */
  noDebug?: boolean;
  /** The plant's own screen-based theme, Glass, in place of the retro panel (Unit 3). T switches between Glass and the modern HMI. */
  glass?: boolean;
  /** Names for the starting states where the shared ones don't fit (Unit 3's power is fusion power). */
  icLabels?: Partial<Record<InitialCondition, string>>;
  /** The plant's end-of-run failure (a core melt, a destroyed reactor), read from its tags: the screen fades to black with it. */
  catastrophe?(tags: Readonly<Record<string, unknown>>): { title: string; cause: string } | null;
}
