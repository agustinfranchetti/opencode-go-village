# Architecture

Agent Village is a deterministic village simulation (the **body**) with language models plugged in as **minds**. The body always works: with every model offline, villagers still eat, sleep, farm and build. Minds add character, speech, politics and plans.

## Principles

1. **Survival never depends on a model.** `instinct` handles critical needs. A villager standing beside food never starves.
2. **Models choose from real options.** The prompt lists what is possible right now, with ids, distances and stock. Nothing is parsed from prose with regexes while a model answers. A villager can also name an action that is not listed; it is checked like the rest, and he says why if it cannot be done.
3. **Everything costs something real.** Buildings need a legal site, delivered materials and labor. Food is grown, picked, caught or cooked.
4. **Gods act through one API.** The player and the rival god both call `applyPower`. The player has no limits; the rival spends mana. No model output is ever executed as code or shell.
5. **`src/shared` and `src/sim` are isomorphic.** No Node APIs, no `Date.now`, no `Math.random`. They run in Node, in tests at fast-forward, and in a browser.

Tunable data lives in `src/shared/content.js`. The browser imports the same file from `/shared/content.js`.

## Conventions

- Plain ES modules, Node 22.5+, no build step. Runtime deps: `ws`, `three`.
- No code comments unless something is truly impossible to understand from the code.
- Positions are floats in tile units: `x` east, `y` south, `0..WORLD_SIZE`. Tile `(tx,ty)` covers `[tx,tx+1)`; its centre is `tx+0.5`. Tile index is `ty*size+tx`.
- In three.js: `scene.x = x`, `scene.z = y`, `scene.y = height`.
- Sim time `sim.time` is in sim-seconds. Day length `DAY_SECONDS`. `hour = (time % DAY_SECONDS)/DAY_SECONDS*24`. A new village starts at 07:00 on day 1.
- Need values are `0..1`, 1 = satisfied. Affinity is `-1..1`.
- UI and villager language: `es` (default) or `en`. The sim emits structured events; text shown to people is rendered in the client from `type` + fields.

## Files and owners

```
src/shared/content.js rng.js
src/sim/world/    World.js worldgen.js path.js sites.js …
src/sim/          Sim.js Citizen.js tasks.js instinct.js economy.js Construction.js Stock.js Avatar.js belief.js
                  perception.js (context for minds) social.js playertalk.js replies.js (talk) deeds.js (chores, vows, funerals, panic)
                  feelings.js chronicle.js lore.js (story texts) musing.js (idle thoughts) grammar.js phrases.js text.js
src/sim/fate/     Fate.js arcs.js bonds.js family.js fever.js fire.js grief.js luck.js prayers.js sky.js
src/sim/society/  Society.js Climate.js Wildlife.js laws.js
src/mind/         catalog.js wires.js Gateway.js Budget.js parse.js prompts.js Mind.js personas.js
                  offline mind: MockGateway.js folk.js folkLines.js folkTalk.js folkMemory.js
src/divine/       powers.js reader.js (asks a model what the player means) warning.js (what a harmful wish would do) interpret.js (the offline reader; intent.js tells an order from a question or a plea; readers in grammar.js wishes.js decrees.js idioms.js orders.js spelling.js) vigil.js
                  RivalGod.js (policy.js pleas.js plots.js parley.js quips.js)
src/server/       start.js host.js http.js ws.js protocol.js guard.js static.js repair.js village.js
src/store/        Store.js
src/config.js src/index.js scripts/
public/index.html public/css/ public/js/main.js net.js i18n.js ui/
public/js/render/ view.js terrain.js water.js buildings.js nodes.js sky.js camera.js …
public/js/actors/ villagers.js animals.js avatar.js effects.js bubbles.js …
test/             fakes/ holds a fake provider and a stage that plays the whole game without a network
```

## World (`src/sim/world`)

```js
generateWorld({ seed, size = WORLD_SIZE }) -> World
World.hydrate(json) -> World
world.seed, world.size
world.terrain  Uint8Array   TERRAIN values
world.height   Float32Array per tile, 0 = water level, land 0.2..4
world.road     Uint8Array   0 none, 1 trail, 2 road
world.wear     Float32Array
world.nodes    Map<id, {id, kind, x, y, amount, max, variant, growth}>   x,y integer tile
world.buildings Map<id, Building>
world.landmarks [{id, x, y}]   ids: "center","lake","forest","hill","beach" (always present, walkable or beside)
world.center   {x,y}
world.dirty    {tiles:Set<index>, nodes:Set<id>, removedNodes:Set<id>, buildings:Set<id>, removedBuildings:Set<id>}
```
Methods:
```js
idx(tx,ty) inBounds(tx,ty) terrainAt(x,y) heightAt(x,y)      // heightAt is bilinear between tile centres
isWater(x,y) isWalkable(tx,ty)                                // integer tiles; DEEP, SHALLOW, blocking nodes, solid buildings are not walkable
nearestWalkable(x,y,maxR=12) -> {x,y}|null                    // tile centre
findPath(from,to,{range=0}) -> [{x,y}...] | null              // A*, 8-way without corner cutting, roads cheaper, steep slope dearer; range = stop within N tiles
reachable(a,b) -> bool                                        // connected components, recomputed lazily
standBeside(target) -> {x,y}|null                             // walkable tile adjacent to a node/building footprint/water tile
nearestNode(kind,x,y,{minAmount=1,reachable=true}) -> node|null
nearestWater(x,y) -> {x,y}|null                               // walkable shore tile next to water
canPlace(kind,tx,ty) -> {ok, reason}                          // reason: "water","occupied","steep","edge","blocks_path","road"
findSite(kind,{near}) -> {x,y}|null                           // zone-aware scored search, always legal and reachable
addBuilding(b) removeBuilding(id) addNode(kind,tx,ty,props) removeNode(id)
setTerrain(tx,ty,t) setHeight(tx,ty,h)                        // both keep nodes/buildings consistent and mark dirty
connectRoad(from,to)                                          // paves an A* path as road
addWear(x,y)                                                  // trails appear where people walk
update(dt,{season})                                           // regrowth
snapshot() serialize()
```
Building: `{id, kind, x, y, w, h, name, ownerId, builtBy, status:"site"|"done", need:{item:n}, delivered:{item:n}, labor, laborDone, door:{x,y}, crop?:{stage:0..1, tended}, createdAt}`. `x,y` is the minimum corner. `door` is a walkable tile just outside the footprint. Placement keeps one free tile around solid buildings, never covers water, roads, nodes with content or another footprint, flattens the footprint, and never cuts off a door.

## Sim (`src/sim`)

```js
const sim = createSim({ seed, roster, mind, language, saved })
```
`roster: [{id, modelId, modelName, color}]`. `mind` may be null.

```js
sim.world sim.citizens (array) sim.stock (Stock) sim.society sim.climate sim.wildlife sim.rng
sim.time sim.day sim.hour sim.isNight sim.paused sim.speed sim.language
sim.step(dt)                    // dt sim-seconds, internally sub-stepped to <= 0.1
sim.on(fn) -> off               // fn({type, t, day, hour, ...fields})
sim.emit(type, fields)
sim.citizen(id) sim.addCitizen({name,modelId,modelName,color,x,y,trait,bio}) sim.removeCitizen(id)
sim.snapshot() sim.tickState() sim.drainPatch() sim.serialize()
```
A new village starts with a campfire, a storehouse, a farm and one house per two villagers, all placed by `findSite` and joined by roads, plus `START_STOCK`.

Citizen: `{id, name, age, trait, bio, modelId, modelName, color, look:{skin,hair,hairStyle,outfit}, x, y, facing (radians), needs, health 0..1, mood 0..1, alive, inventory:{item:n}, homeId, tradeId, skills:{work:0..1}, relations:{id:{affinity,met,note}}, memories:[{t,day,text,weight}], goal (string), task, conversation, thought, busy (mind in flight)}`.

Tasks (`tasks.js`): `startTask(sim, citizen, action) -> {ok, reason}` validates and builds a chain of steps (`walk`, `work`, `deposit`, …). `action = {action, ...params}` using ids from `ACTIONS`. Every failure sets a human-readable `reason` that is remembered by the citizen. `task: {action, params, label, step, progress, source:"instinct"|"mind"|"god"}`. A god task cannot be interrupted except by death. A mind task is interrupted only by critical needs or a nearby predator.

Instinct (`instinct.js`): `chooseInstinct(sim, citizen) -> action`. Order: flee/fight predator, critical food, critical energy, night sleep, reply to someone talking, finish started building site, trade work, village shortage (food first), social, rest.

Eating uses, in order: own inventory, storehouse stock, nearest food source. A villager eats when `food < 0.5` and idle; below `CRITICAL_NEED` it interrupts.

Social: both sides of a conversation gain `social`. Being within 4 tiles of others slowly raises `social` for everyone. Mood tends toward needs plus relationships plus recent events and recovers. Idle company never lowers mood.

Stock: `sim.stock.get(item) add(item,n) take(item,n)->n food()->total nutrition items()`. One village-wide store located at storehouses.

Death: health falls only when food or energy sits at 0, from predators, or from gods. The dead stay in `sim.citizens` with `alive:false` and leave a grave; `revive` brings them back.

## Fate (`src/sim/fate`)

What makes days different: love, weddings, births, quarrels, personal arcs, fever, wounds, old age, fire, funerals, answered prayers and what falls from the sky. `sim.fate.update(dt)` runs them and `sim.fate.state` is saved. Each one tells its story with `tell(sim, kind, vars, fields)`, which emits `tale {kind, tone, text, texts:{es,en}}` and keeps the last 40 in `sim.chronicle`. The texts live in `TALES` in `lore.js`. The latest tales reach every prompt as `village.recent`, so models know what the village lived through.

`feel(sim, citizen, key, …)` stores a feeling with a cause and an end; `heartOf` turns it into words for prompts, thoughts and the client. `citizen.illness.kind` is `fever`, `wound` or `age`. Children have `parents`, and `cradle` while they are babies.

## Society (`src/sim/society`)

```js
createSociety(sim) -> { proposals, laws, history, trades, propose(citizen,text,effect), vote(citizen,id,stance), enact(text,effect,by), repeal(id), hasLaw(effect), foundTrade(citizen,name,work), takeTrade(citizen,id), update(dt), serialize(), hydrate(j), snapshot() }
createClimate(sim) -> { weather, season, temperature, setWeather(w,hours), setHour(h), setSeason(s), update(dt), light() -> 0..1, growth() -> multiplier, serialize, hydrate, snapshot }
createWildlife(sim) -> { animals:[{id,kind,x,y,facing,hp,state}], fish 0..60, spawn(kind,count,x,y), remove(id), nearest(kind|predator,x,y,maxR), hurt(id,dmg,by), update(dt), serialize, hydrate, snapshot }
```
Proposal: `{id,text,effect,by,byName,createdAt,votes:{citizenId:"for"|"against"}}`. Villagers vote from anywhere. A proposal resolves when the outcome is certain or after one day. Laws with an `effect` from `LAW_EFFECTS` change the simulation.

## Mind (`src/mind`)

```js
buildRoster(config) -> { citizens:[{id,modelId,modelName,color}], godModel }
createGateway(config) -> { chat({modelId, system, user, maxTokens, purpose}) -> {text, usage, costUsd, ms}, status() }
createMind({ gateway, budget, language }) -> { attach(sim), update(dt), stop(), inventPersonas(citizens) }
```
`catalog.js` exports `MODELS` for providers `opencode` and `vercel`: `{id, provider, wire:"chat"|"messages"|"responses"|"google", name, family, color, price:{in,out}, effort, tokenPass?, trainsOnData?}`. Model ids are `provider:modelId`. Villager ids are `v1`, `v2`…

The mind decides who thinks next (someone was spoken to, a god whispered, a task ended, enough time passed), builds the context, calls the gateway, validates and applies:
```json
{"thought":"…","say":{"to":"v3","text":"…","tone":"warm"},"do":{"action":"build","kind":"house"},"goal":"…","feel":{"v3":0.1}}
```
Every field is optional. The scene includes feelings, family, arc, illness, what the villager has seen and why a request cannot be done (`scene.hindrance`). `say` starts or continues a conversation. A slow, failing or over-budget model leaves the villager on instinct. Models that fail repeatedly are benched and the villager borrows another model until it recovers. `status()` gives each paused provider and model a `trouble` kind that the client turns into advice. A scripted answer to the player while models are live carries `scripted: "budget"|"models"`.

`Budget.js` holds one cap per rolling hour. `Infinity` means no cap and travels as `capUsdPerHour: null` with `unlimited: true`. Order of priority: the player's words, whispers, neighbour chatter, plans. Chatter and plans are also paced from two small purses. While there is a cap, `budget.priceCeiling("reply")` falls as the chatter purse empties and `gateway.everydayModel` lends expensive villagers a cheap model for neighbour chatter only; `citizen.lentMind` tells the client. `budget.choose(usd|Infinity|null)` changes the cap while playing (`null` goes back to `.env`): it refills the purses, and lowering it starts the hour's count again so nobody is locked out. The choice is saved with the village.

Sim hooks used by the mind: `sim.say(citizen, toId|null, text, tone)`, `sim.remember(citizen, text, weight)`, `startTask`, `sim.optionsFor(citizen) -> [{action, params, label, distance}]`, `sim.contextFor(citizen)`.

## Divine (`src/divine`)

```js
applyPower(sim, {power, ...params}, {by:"player"|"rival"}) -> {ok, error, power, params, affected:[ids]}
interpretWill(text, {sim, gateway, godModel, language, selection, previous, pending, held}) -> {kind, actions:[{power,...}], later:[{when, every, order, actions}], forget, ask, doubt, capped, note, source:"model"|"local"}
createVigil({sim, read, saved}) -> { add, update(dt), clear, list, serialize, onDue(fn), stop }
createRivalGod({sim, gateway, modelId, language}) -> { name, temper, mana, enabled, faith, log, update(dt), converse(text)->{reply, results}, setEnabled(b), setTemper("kind"|"trickster"|"cruel"), hearPrayer(p), snapshot, serialize, hydrate }
```
`applyPower` validates and clamps everything and emits `power` with what really happened. With a key, a model reads every text the player types; after a failure a second one, of another family or provider, is asked (at most 10 + 8 seconds, 16 + 8 when `GOD_MODEL` is a slow one). With no key, or after both fail, a local Spanish and English parser reads it, and anything harmful waits for a yes: the reply carries `ask: {id, text}`, answered with `POST /api/will {id, confirm}` or by typing. `POST /api/god/chat` works the same way. A clear order read by a model is never asked back. The model's reading waits for a yes only when the model itself asks, or when it would kill or destroy and the words do not seem to ask for it (`doubt`) or name someone to spare who is not spared. A question expires after two minutes. A reply read without a model because the spending cap was reached carries `capped: true`. A law written with the law tool and no `effect` is read the same way, and the reply of `POST /api/power` then also carries `source` and `note`. The player is never refused, overridden or charged. An order it cannot do is answered with the closest one it can.

Orders with a condition or a moment ("cuando sea de noche, que nieve") wait in the vigil, which the host checks on every step and keeps in the save.

The rival's plans live in `plots.js`: each has steps minutes apart, a warning, a clue (`rival.plot.title` and `rival.plot.hint` in the snapshot), what foils it and often a price. Nothing advances while nobody is watching. A foiled plan makes the next one bigger, and every third foiled one earns a truce.

## Server protocol

`POST` bodies and WebSocket messages are JSON. The server binds to `127.0.0.1` unless `HOST` is set and rejects cross-origin writes.

HTTP: `GET /api/state`, `GET /api/citizen/:id`, `GET /api/status`, `GET /api/history`, `GET /api/health`, `POST /api/say {to, text}`, `POST /api/attend {to, keep}` (the villager waits about nine seconds while the player types; `keep: true` renews an open conversation and never starts one), `POST /api/power {power,...}`, `POST /api/will {text, selection}` or `{id, confirm}`, `POST /api/god/chat {text}` or `{id, confirm}`, `POST /api/god/settings {enabled, temper}`, `POST /api/sim {paused, speed, language}`, `POST /api/budget {cap}` (0 to 1000, `"off"` or `"env"`), `POST /api/reset {seed}`. Static: `/`, `/shared/*`, `/vendor/three/*`.

WebSocket server to client:
- `{type:"init", data: snapshot}`
- `{type:"tick", data: tickState}` 10 per second
- `{type:"patch", data: patch}` when something changed
- `{type:"event", data: event}`

snapshot:
```
{ world:{seed,size,terrain:[..],height:[..],road:[..],center,landmarks,nodes:[node],buildings:[Building]},
  citizens:[full citizen without memories], animals:[..], fish, stock:{item:n},
  society:{proposals,laws,history,trades}, climate:{weather,season,temperature},
  time,day,hour,paused,speed,language, rival:{...}, minds:{...gateway status} }
```
tickState:
```
{ time,day,hour,light,weather,
  citizens:[{id,x,y,facing,action,step,moving,busy,mood,health,needs,alive,carry,talkingTo,sleeping}],
  animals:[{id,kind,x,y,facing,state}] }
```
patch, every key optional:
```
{ tiles:[[index,terrain,height,road]], nodes:[node], removedNodes:[id], buildings:[Building], removedBuildings:[id],
  citizens:[full citizen], removedCitizens:[id], stock, fish, society, climate, sim:{paused,speed,language}, rival, minds }
```
`action` is an `ACTIONS` id or `idle`, `flee`, `dead`. `step` is `walk`, `work`, `eat`, `sleep`, `talk`, `idle`. `carry` is an item id or null.

Event types: `say {from,to,text,tone}`, `thought {from,text}`, `goal {from,text}`, `task {from,action,label}`, `ate {from,item}`, `gathered {from,item,amount}`, `site {building,kind,name,by}`, `built {building,kind,name,by}`, `destroyed {kind,name}`, `trade {from,name,work,founded}`, `proposal {id,text,effect,by}`, `vote {proposal,from,stance}`, `law {id,text,effect,by}`, `rejected {id,text}`, `repealed {id,text}`, `prayer {from,text}`, `power {by,power,params,ok,affected}`, `rival {text,to}`, `attack {kind,target}`, `killed {kind,by}`, `died {from,cause}`, `revived {from}`, `arrived {from}`, `bond {a,b,kind:"friend"|"rival"|"love"}`, `weather {weather}`, `season {season}`, `day {day}`, `gift {from,to,item,amount}`, `mind {modelId,state}`, `taskDone {from,action}`, `parted {a,b}`, `vigil {text}` (a waiting order came due), `tale {kind,tone,text,texts}`.
`from`, `to`, `by` are ids; the client resolves names, and every event also carries `fromName`/`toName`/`byName` where relevant so history survives removals.

## Avatar: the player inside the world

`src/sim/Avatar.js`: `createAvatar(sim) -> avatar`, available as `sim.avatar`.

```js
avatar.active avatar.form ("human"|"giant"|"light") avatar.name avatar.x avatar.y avatar.facing avatar.moving avatar.carry
avatar.enter({x,y,form,name}) avatar.leave()
avatar.input({dx,dy,run})            // desired direction in world axes, length <= 1; the sim moves and collides it
avatar.act({kind, target, item, amount, text}) -> {ok, reason}
avatar.update(dt) snapshot() serialize() hydrate()
```
`human` collides like a villager. `giant` is 4 times taller and wades through water. `light` floats and ignores collisions.

Acts need range (3 tiles, 6 as giant): `talk {target,text}`, `shout {text}` (radius 14), `give {target,item,amount}`, `bless {target}`, `strike {target}` (hurts, terrifies witnesses), `comfort {target}`, `help {target: building}` (adds labor), `gather {target: node}`, `lead {target}` (villager follows until released), `release {target}`, `kneel`, `dance` (nearby villagers may join).

Villagers perceive the avatar. Each citizen has `belief: {faith 0..1, fear 0..1, seen: count, opinion: string}`. The first sighting is an event. While the avatar is within 8 tiles and visible they react by belief and personality: `stare`, `greet`, `kneel`, `follow`, `flee`, `ignore`. They turn their head and body toward the avatar. `giant` and `light` leave no doubt that this is a god. `human` is a stranger until a miracle happens nearby. Powers used within sight of villagers move faith and fear according to whether they help or harm, and villagers remember and gossip about it.

`sim.playerSay(toId, text)` is what `talk` calls. The villager stops, faces the avatar and answers. The mind treats it as top priority, answers in about one model call, remembers it, and may obey, refuse, bargain or ask for something. The reply may include `do`. With no model a local reply that depends on belief, needs and current task is used. The player can also talk to a villager from the sky; then the villager hears a voice.

When the page that controls the avatar stops answering for 30 seconds, the avatar goes back to the sky.

Citizen reaction appears in tickState as `react`: one of the words above or null. tickState also has `avatar: {active, form, name, x, y, facing, moving, act, carry}`. Snapshot has `avatar`.

HTTP: `POST /api/avatar {enter|leave|act}`. WebSocket client to server: `{type:"avatar", data:{dx,dy,run}}` at up to 20 per second.
Events: `avatar {state:"enter"|"leave", form}`, `sighting {from, first}`, `react {from, react}`, `playerSay {to, text}`, `avatarAct {kind, target, ok}`. Replies arrive as `say {from, to:"player", text, tone}`.

## Renderer (`public/js/render`, `public/js/actors`)

```js
createView(container) -> view
view.init(snapshot) view.tick(tickState) view.patch(patch) view.event(event)
view.setMode("god" | {follow:id} | {eyes:id} | "avatar")       // smooth transitions between all of them
view.mode
view.setTool({kind:"select"} | {kind:"brush", radius, color} | {kind:"ghost", building} | {kind:"grab"})
view.on("pick", ({citizen, building, node, animal, x, y, screen}) => …)
view.on("hover", …) view.on("drop", ({citizen, x, y}) => …) view.on("mode", …)
view.on("move", ({dx,dy,run}) => …)                             // avatar input in world axes, already camera-relative
view.focus(id | {x,y}) view.select(id|null) view.setQuality("low"|"medium"|"high") view.dispose()
view.nearestTarget() -> {citizen|building|node, distance}|null  // what the avatar is facing
```
Perspective camera. `god`: orbit, pan, tilt and zoom from high above down to rooftop level, terrain-aware, Manor Lords feel. `follow`: over-the-shoulder on a villager. `eyes`: first person from the villager's head, own body hidden. `avatar`: third person behind the avatar, WASD plus mouse look, wheel to first person.

`actors/*` export factories taking `{scene, heightAt, camera, quality}` and returning `{init, tick, patch?, event?, update(dt, state), pick(raycaster), dispose}`. `actors/avatar.js` renders the three forms.

Look: stylised high quality, not flat placeholder art. Dynamic sun and moon with soft shadows, sky dome, volumetric-feeling fog, bloom, animated water with shoreline foam, instanced wind-blown grass and foliage, lit windows and fires at night, smoke, rain, snow, lightning. Target 60 fps on a normal laptop at `high`, playable on integrated graphics at `low`, with automatic quality fallback.
