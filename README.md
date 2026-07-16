# GovSim Visualizer

An interactive playback UI for GovSim simulation outputs. Loads a completed
run's JSON and replays it as a living 2D world — agents fish a shared lake,
elect leaders, and scheme in private channels — with analytics dashboards
alongside.

## Run it

```bash
cd visualizer
npm install
npm run dev
```

Open the printed URL, then either drop a simulation JSON anywhere on the
landing page or click **Load simulation JSON**. Generate a run from the repo
root with:

```bash
python -m simulation.main --config config/personalities_run.yaml --seed 42
# output lands in outputs/<run_id>.json
```

Dev convenience: files placed in `visualizer/public/samples/` can be loaded
via `?load=<name>` (e.g. `http://localhost:5173/?load=real`), and the landing
page shows a **Load demo** button when `samples/real.json` exists.

## Views

| View | What it shows |
|---|---|
| **World** (1) | Phaser scene: lake tracks pool level, campfire = public channel, alcoves light up for private channels, election forum, per-turn animations (fishing casts, speech bubbles, invite pulses, ballots, crown transfers). Click a speech bubble for the transcript; click an agent (or HUD card) for the inspector with personality + memories. |
| **Metrics** (2) | Stat tiles + charts synced to the playhead: pool level (click to seek), Gini by round, per-agent harvest, resources over time, violations, round summaries. |
| **Network** (3) | Who-talks-to-whom graph that grows with playback; edge color runs cold→hot by interaction count, a lock badge marks pairs with any private talk; click an edge to pin its exchange count in the side panel. Election results + centrality panel. Drag nodes to rearrange. |
| **Timeline** (4) | Round-by-round story: phase strips, per-agent activity lanes (click any tick to seek), elections, harvests, LLM round summaries. |

Playback: **space** play/pause · **← →** step · **1–4** switch views ·
scrubber shows round/phase segments, significance markers (colored dots),
election crowns, and collapse ticks.

## Data expectations

Reads the JSON written by `simulation/recorder.py`. Channel membership is
reconstructed per phase from the action stream (`create_group` /
`accept_invite` / `leave_group`, FIFO invites, mirroring `channels.py`) and
self-heals from each private talk's `group` + `heard_by`. Multi-round runs:
the `analysis` significance map is keyed by per-round turn numbers that the
simulator reuses across rounds, so labels are only applied on single-round
runs.

## Stack

Vite · React 19 · TypeScript · Phaser 4 · Zustand · d3-force. Warm
paper-light UI in the spirit of Generative Agents' Smallville. The world
scene renders with the CC0 "Ninja Adventure" pixel-art pack (see
`public/assets/ninja/CREDITS.txt`); each agent is a distinct villager
character. Charts are hand-rolled SVG following a validated light-surface
palette (agent colors are identical across every view and always paired
with a name label).
