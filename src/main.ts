import { DESIGNS, type CoreDesign } from './plants/rbmk/sim/params';
import './style.css';
import './ui/modern/modern.css';
import './ui/retro/retro.css';
import './ui/session/session.css';
import './ui/home/home.css';
import { SimClient } from './engine/client';
import type { SessionConfig } from './engine/session/policy';
import { PLANTS, plantForModel, plantInfo, type PlantInfo } from './plants';
import { SESSION_CONFIG as PWR_AREAS } from './plants/pwr/sessionAreas';
import { SESSION_CONFIG as RBMK_AREAS } from './plants/rbmk/sessionAreas';
import { SESSION_CONFIG as GRID_AREAS } from './plants/grid/sessionAreas';
import { SESSION_CONFIG as FUSION_AREAS } from './plants/fusion/sessionAreas';
import { DESKS, deskView, isDesk, type Desk } from './plants/grid/desk';
import { mountDebugView } from './ui/debug/debugView';
import { mountHome, rememberPlant } from './ui/home/home';
import { mountApp } from './ui/modern/app';
import { setPlant } from './ui/plant';
import { Crew } from './ui/session/crew';
import { bootJoin } from './ui/session/joinScreen';

const root = document.getElementById('app')!;
const params = new URLSearchParams(location.search);
const AREAS: Record<string, SessionConfig> = { pwr: PWR_AREAS, rbmk: RBMK_AREAS, grid: GRID_AREAS, fusion: FUSION_AREAS, school: { areas: [], openInputs: [], openCommands: [] } };
/** A grid session's desk for this window (C4): the dispatcher unless the link says otherwise. */
const deskParam = params.get('desk');

const newId = () => Math.random().toString(36).slice(2, 10);

/**
 * Session id: windows opened with "New window" carry it in the URL and share
 * one simulation. A reload keeps it (sessionStorage, per plant), so a reload
 * rejoins the running plant if another window still holds it.
 */
function sessionId(info: PlantInfo): string {
  const key = `${info.storage}.session`;
  let id = params.get('session') ?? '';
  try {
    id ||= sessionStorage.getItem(key) ?? '';
    id ||= newId();
    sessionStorage.setItem(key, id);
  } catch {
    id ||= newId();
  }
  return id;
}

const fail = (err: unknown) => {
  root.textContent = `Failed to start simulation: ${err instanceof Error ? err.message : String(err)}`;
};

/** Load a plant's interface and make it the page's plant. */
async function usePlant(info: PlantInfo): Promise<void> {
  const def = await info.load();
  setPlant(def);
  document.title = `${def.ui.brand} · ${def.ui.subtitle}`;
}

/** The plant interface a desk shows: a unit desk is that unit's own interface. */
const deskPlant = (desk: Desk): PlantInfo => plantInfo(({ u1: 'pwr', u2: 'rbmk', u3: 'fusion', grid: 'grid' } as const)[desk])!;

/** Rebuild Unit 2 with `core` ('upgrade' or '1986') unless it already has it; it restarts at its present starting state. */
function applyCore(client: SimClient, core: string): void {
  const design = DESIGNS[core as CoreDesign];
  const frame = client.lastFrame;
  if (!design || !frame || frame.tags['CORE.DESIGN'] === design.label) return;
  client.command('core.design', { design: core, ic: frame.initialCondition });
}

async function startPlant(info: PlantInfo): Promise<void> {
  rememberPlant(info.id);
  const session = sessionId(info);
  if (info.id === 'grid') return startDesk(session, isDesk(deskParam) ? deskParam : 'grid');
  await usePlant(info);
  const client = new SimClient({ plant: info.id, session });
  const meta = await client.ready;
  // Wait for the first frame so every widget has data to show.
  if (!client.lastFrame) await new Promise<void>((resolve) => client.onFrame(() => resolve()));
  // Unit 2 opened from the start menu (or a school link) with a core: rebuild with it if the plant has the other.
  const core = params.get('core');
  if (info.id === 'rbmk' && core) {
    applyCore(client, core);
    const url = new URL(location.href);
    url.searchParams.delete('core');
    history.replaceState(null, '', url);
  }
  // `?debug` opens the bare developer panel.
  if (params.has('debug')) mountDebugView(root, client, meta);
  else mountApp(root, client, meta, { session, crew: new Crew(client, meta, AREAS[info.id]!) });
}

/**
 * A grid session (C4): the units and the grid in one shared simulation. This
 * window sits at one desk; moving to another keeps the simulation running
 * (the shared worker holds it while any window is open).
 */
async function startDesk(session: string, desk: Desk, previous?: SimClient): Promise<void> {
  await usePlant(deskPlant(desk));
  const client = new SimClient({ plant: 'grid', session, view: deskView(desk) });
  const meta = await client.ready;
  if (!client.lastFrame) await new Promise<void>((resolve) => client.onFrame(() => resolve()));
  previous?.close();
  const url = new URL(location.href);
  url.searchParams.set('plant', 'grid');
  url.searchParams.set('desk', desk);
  history.replaceState(null, '', url);
  const crew = new Crew(client, meta, GRID_AREAS);
  mountApp(root, client, meta, {
    session,
    crew,
    sessionPlant: 'grid',
    desk: {
      current: desk,
      options: DESKS,
      open: (id, newWindow) => {
        if (!isDesk(id)) return;
        const next = new URL(location.href);
        next.search = '';
        next.searchParams.set('plant', 'grid');
        next.searchParams.set('session', session);
        next.searchParams.set('desk', id);
        if (newWindow) return void window.open(next.toString(), `grid-${id}-${Date.now()}`, 'popup,width=1400,height=900');
        if (crew.mode === 'host') {
          alert('While hosting a crew session, open other desks in new windows (⧉): moving this window would end the session.');
          return;
        }
        if (!client.shared) {
          if (confirm('This browser cannot keep the simulation running while the window changes desk: the grid restarts. Continue?')) location.assign(next.toString());
          return;
        }
        void startDesk(session, id, client).catch(fail);
      },
    },
  });
}

const chosen = plantInfo(params.get('plant') ?? '');
if (params.has('join')) {
  // A shared session on someone else's computer: which plant it is becomes clear once connected.
  bootJoin(root, {
    configFor: (modelId) => AREAS[plantForModel(modelId)?.id ?? ''],
    plantFor: (modelId) => plantForModel(modelId)?.id,
    brand: PLANTS.filter((p) => p.id === 'pwr' || p.id === 'rbmk').map((p) => p.unit).join(' and '),
    mount: async (client, meta, crew) => {
      const info = plantForModel(meta.modelId);
      if (!info) throw new Error(`Unknown plant ${meta.modelId}`);
      await usePlant(info);
      const grid = client.rawMeta?.modelId === 'grid-system';
      mountApp(root, client, meta, {
        crew,
        sessionPlant: grid ? 'grid' : undefined,
        // A joiner changes desk by rejoining with the desk in the link (a room code lets them straight back in).
        desk: grid
          ? {
              current: isDesk(deskParam) ? deskParam : 'grid',
              options: DESKS,
              open: (id, newWindow) => {
                const next = new URL(location.href);
                next.searchParams.set('desk', id);
                if (newWindow) window.open(next.toString(), `grid-${id}-${Date.now()}`, 'popup,width=1400,height=900');
                else if (confirm('Change desk? You rejoin the session at the new desk.')) location.assign(next.toString());
              },
            }
          : undefined,
      });
    },
    view: () => (isDesk(deskParam) ? deskView(deskParam) : undefined),
    newSession: (plant) => {
      const id = newId();
      try {
        sessionStorage.setItem(`${plantInfo(plant)?.storage ?? plant}.session`, id);
      } catch {
        /* storage unavailable */
      }
      return id;
    },
  });
} else if (chosen) startPlant(chosen).catch(fail);
else mountHome(root);
