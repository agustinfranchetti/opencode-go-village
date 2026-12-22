# Agent Village

A living 3D village where every villager thinks with a language model, and you are its god.

Watch them from the sky, tell them your will in plain words, or come down and walk among them. They see you, answer you, remember what you did, and pass laws about it.

![The village from the sky](docs/media/cielo.jpg)

| ![Night by the fire](docs/media/fogon.jpg) | ![Talking to a villager in person](docs/media/charla.jpg) | ![The colossus in the square](docs/media/coloso.jpg) |
| --- | --- | --- |
| Night by the fire | Talking in person | You, as a colossus |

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

`models:check` makes one short call to each model that would play, which costs a few cents. It tells you which ones answer before you start. Keys stay on the server and never reach the browser.

If a model fails, runs out of credit or is too slow, its villagers borrow another model or live on instinct and the offline mind until it comes back. When a villager answers you from the script instead of a model, the conversation says so.

## What it costs

The ceiling for one hour of play is `0.6` dollars by default. Change it or remove it while you play: press `M`, then pick an amount or "No limit". It applies at once and stays saved with the village, above the `BUDGET_USD_PER_HOUR` in `.env`, until you go back to that one. To start without a ceiling, write `BUDGET_USD_PER_HOUR=off`. If you lower it, the count for the hour starts again from zero.

It is an estimate from list prices, not a bill: set a limit with your provider too. Thinking stops while the game is paused, and ten minutes after you close the last page.

Talking to you comes first, then plans, then chatter between neighbours. Everyone plans and answers you with their own model. When the chatter money runs low, villagers with expensive models borrow a cheap one to talk among themselves, and their card says so; what is still left over comes from the built-in script. Without a ceiling everyone uses their own model for everything. A few expensive models take most of the money: `MODELS` lets you leave them out.

What one hour gave in rehearsals with 18 villagers and a fake provider, mean of three runs. Chats are lines between neighbours, decisions are tasks that a model started; the rest is script and instinct.

| Ceiling | OpenCode Go: spent, chats, decisions | Vercel: spent, chats, decisions | Both keys: spent, chats, decisions |
| --- | --- | --- | --- |
| `0.6` | $0.50, 91%, 5% | $0.54, 73%, 3% | $0.51, 86%, 4% |
| `1` | $0.80, 92%, 8% | $0.84, 88%, 5% | $0.82, 89%, 7% |
| `2` | $1.57, 93%, 20% | $1.63, 92%, 12% | $1.56, 95%, 16% |
| `4` | $3.04, 95%, 38% | $3.12, 95%, 23% | $3.12, 95%, 35% |
| `off` | $4.86, 97%, 45% | $7.82, 96%, 44% | $5.79, 97%, 46% |

Without a ceiling, more speed costs more: at 8x it reached 10 to 14 dollars an hour. Real models may think more or less than the fake ones.

[docs/dialogues/ensayo.md](docs/dialogues/ensayo.md) shows a rehearsal with its costs per model. The rehearsal uses a fake provider, so it shows how the game behaves, not how real models write.

## What you can do

**From the sky.** Drag to move, scroll to zoom, right-drag to turn. Click a person to open their card: needs, thoughts, memories, bonds and the model behind them. The bar holds 26 powers in six groups, from a blessing to a meteor.

**With words.** Press `/` and write your will, in Spanish or English: "que llueva tres horas", "build a tavern near the lake", "que Ana y Simón se enamoren", "ban hunting", "cuando sea de noche, que nieve". With a key, a model reads what you type, so it understands your own way of saying it and tells an order from a question or a plea. If that model fails, a different one is asked. Without a key, or if both fail, a built-in reader takes over: it says so, and asks you before anything harmful. The same happens when the spending ceiling leaves no room for a model, and a button takes you to change it. Laws you write with the law tool are read by a model too.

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
| `GOD_MODEL` | chosen for you | Model that reads your will and speaks for the other god |
| `MAX_CITIZENS` | `18` | Villagers at the start, 1 to 60 |
| `INSTANCES_PER_MODEL` | 1 OpenCode, 3 Vercel | Villagers that may share a model |
| `BUDGET_USD_PER_HOUR` | `0.6` | Spending ceiling for thinking, up to `1000`. `off` removes it, `0` allows only free models, and `1,5` is the same as `1.5`. The one you choose in the game wins |
| `LANGUAGE` | `es` | `es` or `en`. You can also change it in the game |
| `SEED` | random | The same seed gives the same valley |
| `PORT`, `HOST` | `3000`, `127.0.0.1` | Where the server listens |
| `ALLOWED_HOSTS` | none | Extra host names allowed to open the game |
| `VILLAGE_DB` | `data/village.db` | Where the village is saved |
| `OPENCODE_BASE_URL`, `AI_GATEWAY_BASE_URL` | official | Another address for each service. Your key is sent there, so it must be `https` unless it is this same computer |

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
npm test             # two or three minutes
npm run check        # every file parses
npm run dev          # restarts when a server file changes
npm run rehearse     # plays three days against a fake provider and writes docs/dialogues/ensayo.md
npm run rehearse -- --offline   # the same with the offline mind, in docs/dialogues/sin-claves.md
```

There is no build step. The simulation in `src/sim` is deterministic and runs without a browser or a model. Models only choose what villagers say and what they try to do; the simulation decides what happens. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the full map.
