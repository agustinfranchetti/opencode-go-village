# Agent Village

A living 3D village where every villager thinks with a language model, and you are its god.

Watch them from the sky, tell them your will in plain words, or come down and walk among them. They see you, answer you, remember what you did, and pass laws about it.

## Play

You need Node.js 22.5 or newer.

```bash
npm install
npm run demo
```

Open http://localhost:3000. The demo needs no key and calls no model: villagers use a built-in offline mind, and nothing is saved.

## Give them real minds

```bash
cp .env.example .env
```

Put one of these keys in `.env`, or both:

- `OPENCODE_API_KEY`: an [OpenCode Go](https://opencode.ai/docs/go) key.
- `AI_GATEWAY_API_KEY`: a [Vercel AI Gateway](https://vercel.com/docs/ai-gateway) key. If you have a Token Pass, create a key that can only spend the pass and never paid credit:

  ```bash
  vercel ai-gateway api-keys create --name token-pass --token-pass
  ```

An OpenCode Go key is enough to give each of the 18 villagers a different model. A Vercel key alone uses the six Token Pass models, three villagers each.

```bash
npm run models:check
npm start
```

The minds panel in the game (press `M`) shows whether people think with real models or offline, what each model is doing, and what to fix when one stops answering.

`models:check` makes one short call to each model that would play, which costs a few cents at most. It tells you which ones answer before you start. Keys stay on the server and never reach the browser.

If a model fails, runs out of credit or is too slow, its villagers borrow another model or live on instinct and the offline mind until it comes back. When a villager answers you from the script instead of a model, the conversation says so.

## What it costs

`BUDGET_USD_PER_HOUR` is the ceiling for one hour of play, `0.6` by default. It is an estimate from list prices, not a bill: set a limit with your provider too. Thinking stops while the game is paused, and ten minutes after you close the last page.

Talking to you comes first, then plans, then chatter between neighbours. At the default ceiling much of that chatter comes from the built-in script. Raise the ceiling to hear more of the models. A few expensive models take most of the money: `MODELS` lets you leave them out.

[docs/dialogues/ensayo.md](docs/dialogues/ensayo.md) shows a rehearsal with its costs per model. The rehearsal uses a fake provider, so it shows how the game behaves, not how real models write.

## What you can do

**From the sky.** Drag to move, scroll to zoom, right-drag to turn. Click a person to open their card: needs, thoughts, memories, bonds and the model behind them. The bar holds 26 powers in six groups, from a blessing to a meteor.

**With words.** Press `/` and write your will, in Spanish or English: "que llueva tres horas", "build a tavern near the lake", "que Ana y Simón se enamoren", "ban hunting", "cuando sea de noche, que nieve".

**Among them.** Press `B` to descend as a human, a giant or a light. Walk with `WASD`, talk with `E`, open the gestures with `Q`: bless, comfort, give, lead, shout, dance, kneel, strike. Ask someone to follow you and they may.

**Through their eyes.** Pick someone and press `V` to see what they see, or `G` to follow them.

**The other god.** Another god lives in the valley and has its own temper. Press `O` to talk to it, dare it or silence it.

**As a storyteller.** Press `C` to open the story of the village, written day by day from what really happened, and copy it anywhere. Press `H` to hide the interface and take photos, or `K` to let the camera wander like a film. News appears at the side: click it to go there. Press `L` to jump to whoever needs help.

Press `?` in the game for every control.

## Settings

| Variable | Default | Purpose |
| --- | --- | --- |
| `MODEL_PROVIDER` | `auto` | `auto`, `opencode`, `vercel` or `both` |
| `MODELS` | built-in list | Comma-separated model ids to use instead |
| `GOD_MODEL` | chosen for you | Model for the other god and for hard wishes |
| `MAX_CITIZENS` | `18` | Villagers at the start, 1 to 60 |
| `INSTANCES_PER_MODEL` | 1 OpenCode, 3 Vercel | Villagers that may share a model |
| `BUDGET_USD_PER_HOUR` | `0.6` | Spending target for thinking. At the cap, villagers go back to instinct |
| `LANGUAGE` | `es` | `es` or `en`. You can also change it in the game |
| `SEED` | random | The same seed gives the same valley |
| `PORT`, `HOST` | `3000`, `127.0.0.1` | Where the server listens |
| `ALLOWED_HOSTS` | none | Extra host names allowed to open the game |
| `VILLAGE_DB` | `data/village.db` | Where the village is saved |
| `OPENCODE_BASE_URL`, `AI_GATEWAY_BASE_URL` | official | Another address for each service. Your key is sent there |

There is no password. If you set `HOST` to something other than this machine, anyone who can reach it can play god and spend your budget.

## Your village is saved

The village lives in `data/village.db` and wakes up where you left it.

```bash
npm run history   # what has happened so far
npm run db        # what the database holds
npm run reset     # put this village away in data/attic and found another
```

## Working on it

```bash
npm test             # about two minutes
npm run check        # every file parses
npm run dev          # restarts when a server file changes
npm run rehearse     # plays three days against a fake provider and writes docs/dialogues/ensayo.md
npm run rehearse -- --offline   # the same with the offline mind, in docs/dialogues/sin-claves.md
```

There is no build step. The simulation in `src/sim` is deterministic and runs without a browser or a model. Models only choose what villagers say and what they try to do; the simulation decides what happens. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the full map.
