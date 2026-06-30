# Agent Village

A 2D village simulation where **every OpenCode Go model is an autonomous citizen**, genuinely driven by its own model. They wander a tiny town, meet, talk, propose rules, and vote — all working, with no one in charge, toward one deliberately vague goal:

> **make this a good society.**

You don't direct them. You watch a society develop.

## What it is

Each of the 13 OpenCode Go models (GLM, Kimi, MiMo, MiniMax, Qwen, DeepSeek) becomes a villager. On first launch each model invents its own persona — a name, age, and a defining personality trait — in a single call. From then on, every citizen runs **its own independent loop** (no turn-taking) and asks its real model what to do next.

Citizens aren't told what to do beyond one vague ethos ("make this a good society"). They have a set of **actions available** and discover how to use them on their own:

- **say** — talk to a nearby villager
- **propose / vote** — suggest a village rule, or vote on an open one
- **move** — walk to a place in the village
- **reflect** — a private thought no one else hears
- **build_house** — build a new house in the village (the world grows)
- **create_profession** — found a new livelihood (baker, watchmaker, judge…)
- **take_profession** — take up an existing profession

These last three are deliberately *not explained* — they're just listed as available actions. Whether the village develops trades and architecture is up to the citizens. Models are given a generous token budget so reasoning models can think freely before answering.

Society becomes tangible through the **Town Ledger**: when a proposal gains enough support it becomes an enacted *law* that is fed back into every citizen's context. Professions and laws both shape future behavior, so the society actually develops over time.

## Requirements

- Node.js 20+ (developed on Node 25)
- An [OpenCode Go](https://opencode.ai/go) subscription + API key (from https://opencode.ai/auth)

## Setup

```bash
cp .env.example .env       # then edit .env and paste your OpenCode Go API key
npm install
npm start
```

Open http://localhost:3000.

On first run you'll see the console log each citizen inventing its persona (13 model calls, one each). Subsequent runs load the saved village from `data/village.json`, so personas, memories, the ledger, and positions persist across restarts.

### Previewing the UI for free

```bash
npm run demo
```

Runs the whole village on a **mock gateway** — no `OPENCODE_GO_API_KEY` needed, no network calls, no spend. Every citizen still gets a unique first-and-surname persona, wanders, talks, proposes, votes, prays, and the god answers; it's all driven by canned responses so you can iterate on the frontend without touching the API. State is in-memory only, so each `npm run demo` starts a fresh village (your real `data/` village is never touched).

## Using the UI

The whole village is always in view — the canvas fits your screen (no zooming/panning).

- **Click a villager** to open their page: name, age, trait, profession, mood, bio, and what's on their mind.
- **Top bar** — Pause/Resume and a pace slider (0.25x – 4x). Pace affects how often citizens think (and therefore your API spend).
- **The Chronicle (right)** — enacted laws, professions villagers have founded, and open proposals with live vote tallies.
- **Goings-on feed (bottom-left)** — live speech, thoughts, proposals, newly enacted laws, houses built, and trades founded.

## How autonomy works

There is no central tick or turn order. Each `Citizen` schedules its own next "think" with a jittered delay:

- **Expensive models** (GLM-5.2, Qwen3.7 Max — ~880 req/5h) are *quiet/reflective*: long pauses between thoughts.
- **Cheap models** (DeepSeek V4 Flash, MiMo V2.5 — ~30k req/5h) are *gregarious*: frequent, chatty.

This gives natural personality diversity *and* keeps spend sustainable. Multiple model calls can be in flight at once (the Gateway caps global concurrency at 6 and enforces per-model minimum gaps). Movement is a separate 30fps physics loop, so the village always looks alive even while models are "thinking."

## Cost control

- Talk tier throttling (above) keeps you well under Go's 5h/weekly/monthly limits.
- Chat is proximity-gated (you mostly talk to someone near you).
- The **Pause** button and **pace slider** are your hard overrides. At 0.25x a citizen thinks 4x less often.
- Set `MAX_CITIZENS=4` in `.env` to run a smaller village and spend even less.
- Note: models are given a generous output budget (decisions up to ~4000 tokens, personas ~2000) so reasoning models can think freely — this is the "don't limit them" design. It costs more per call than a tight cap, but produces real, considered behavior. Use the pace slider to control frequency.

## Endpoints used

All calls go to `https://opencode.ai/zen/go/...`. The Gateway handles both wire formats:

| Format | Models |
| --- | --- |
| OpenAI-style `/v1/chat/completions` | GLM, Kimi, DeepSeek, MiMo |
| Anthropic-style `/v1/messages` | MiniMax M3/M2.7, Qwen3.7 Max/Plus, Qwen3.6 Plus |

Your API key never leaves the server (the browser only talks to your local Node process).

## Project layout

```
agent-village/
  src/
    index.js              # entry: wires gateway -> city -> http/ws, persona invention, persistence
    llm/
      models.js           # the 13 Go models + metadata (endpoint, talk tier, color)
      Gateway.js          # both endpoint formats, token caps, 429 retries, rate limiting
      MockGateway.js      # canned, no-network stand-in for Gateway (powers `npm run demo`)
    city/
      Citizen.js          # autonomous agent: own loop, memory, decisions, movement
      TownLedger.js       # proposals -> votes -> enacted laws
      City.js             # world: citizens + ledger, 30fps movement tick, snapshots
      map.js              # world size, points of interest, house plots
    server/
      http.js             # static frontend + REST (state/pause/speed/inspect)
      ws.js               # WebSocket: ~20fps snapshots + live events
    store/
      state.js            # debounced JSON persistence to data/village.json
  public/
    index.html            # HUD shell, loads Phaser (CDN)
    js/
      game.js             # Phaser 3 scene: procedural village, animated citizens, bubbles
      ui.js               # WebSocket client, ledger/feed/inspector/controls
  data/village.json       # saved state (created on first run, gitignored)
```

## Configuration (`.env`)

| Var | Default | Purpose |
| --- | --- | --- |
| `OPENCODE_GO_API_KEY` | — | **required** — your Go key |
| `PORT` | `3000` | server port |
| `SIM_SPEED` | `1` | initial sim speed (also settable via UI) |
| `MAX_CITIZENS` | all 13 | run fewer citizens to limit spend |

## Troubleshooting

- **`Missing OPENCODE_GO_API_KEY`** — you didn't set the key in `.env`, or the file isn't at the project root.
- **Citizens show fallback names** (Mara, Fenn, Oskar…) and never get real personas — your key is invalid or out of quota. Persona invention 401s fall back gracefully *for that session* and retry on the next launch.
- **Nobody is talking** — check the server console for `Gateway 429` warnings; you've hit a rate limit. Use the speed slider to slow things down, or reduce `MAX_CITIZENS`.
- **Phaser didn't load** — the CDN is blocked. The page shows an error message; fix connectivity and refresh.

## Notes

- The art is 100% procedural (Phaser graphics + textures generated in code) — no external image assets to download or license.
- State is saved every ~15s and on graceful shutdown (Ctrl+C / SIGTERM).
- This is an experiment, not a product. Watch what emerges.
