/** Unit 2 plant state: plain JSON, saved and restored as a whole. */
import type { AnnunciatorState } from '../../control/annunciator';
import type { KineticsState } from '../core/kinetics';
import type { GameState } from '../game/types';

export interface Unit2State {
  /** Simulated seconds since the start. */
  time: number;
  kinetics: KineticsState;
  /** Smoothed reactor period, s (positive = rising). */
  period: number;
  az5: {
    active: boolean;
    cause: string;
  };
  ann: AnnunciatorState;
  /** Latches so interlock messages are not repeated every step. */
  notices: Record<string, boolean>;
  game: GameState;
}
