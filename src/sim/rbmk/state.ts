/** Unit 2 plant state: plain JSON, saved and restored as a whole. */
import type { AnnunciatorState } from '../../control/annunciator';
import type { GameState } from '../game/types';
import type { CirculationState } from './circulation';
import type { CoreState } from './core';
import type { FeedState } from './feed';
import type { SteamState } from './steam';

export interface Unit2State {
  /** Simulated seconds since the start. */
  time: number;
  core: CoreState;
  circ: CirculationState;
  steam: SteamState;
  feed: FeedState;
  az5: {
    active: boolean;
    cause: string;
  };
  ann: AnnunciatorState;
  /** Latches so interlock messages are not repeated every step. */
  notices: Record<string, boolean>;
  game: GameState;
}
