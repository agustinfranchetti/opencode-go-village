// ui.js: data + HUD layer.
// Left sidebar: tabs (Goings-on | Villagers). Right sidebar: tabs (Laws | Votes | Trades | Divine).
// Shared #detailPanel snaps beside the map — villager on the left, place on the right.

const FEED_MAX = 90;
const state = {
  snapshot: null,
  citizens: new Map(),
  feed: [],
  selectedId: null,
  selectedPlace: null,
  detailSide: null, // "left" | "right" — which edge the shared panel snaps to
  paused: false,
  speed: 1,
  inspectorTimer: null,
  placeTimer: null,
  searchQuery: "",
};

const $ = (id) => document.getElementById(id);
const connecting = $("connecting");

// ---------- WebSocket ----------
let ws = null;
let wsRetry = 0;
function connect() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}`);
  ws.onopen = () => { wsRetry = 0; dot.classList.remove("bad"); };
  ws.onmessage = (e) => { try { handle(JSON.parse(e.data)); } catch {} };
  ws.onclose = () => {
    dot.classList.add("bad");
    wsRetry = Math.min(wsRetry + 1, 8);
    setTimeout(connect, 800 * wsRetry);
  };
  ws.onerror = () => { try { ws.close(); } catch {} };
}

function handle(msg) {
  const { type, payload } = msg;
  switch (type) {
    case "snapshot":
      state.snapshot = payload;
      state.citizens = new Map(payload.citizens.map((c) => [c.id, c]));
      state.paused = payload.sim.paused;
      state.speed = payload.sim.speed;
      renderCitizenList();
      renderChronicle(payload);
      renderResources(payload);
      syncControls();
      if (connecting) connecting.style.display = "none";
      renderGod();
      dispatch("snapshot", payload);
      break;
    case "speech":
      addFeed(speechLine(payload));
      dispatch("speech", payload);
      break;
    case "reflect":
      addFeed({ cls: "thought", html: `<span class="who">${esc(payload.fromName)}</span> <span class="to">thinks</span> ${esc(payload.content)}` });
      dispatch("reflect", payload);
      break;
    case "proposal":
      addFeed({ cls: "prop", html: `<span class="who">${esc(payload.proposerName)}</span> proposed: ${esc(payload.text)}` });
      break;
    case "law":
      addFeed({ cls: "law", html: `Law enacted — ${esc(payload.text)} <span class="to">— ${esc(payload.proposerName)}</span>` });
      break;
    case "rejected":
      addFeed({ cls: "law", html: `Proposal rejected — ${esc(payload.text)} <span class="to">(${payload.reason})</span>` });
      break;
    case "build":
      addFeed({ cls: "build", html: `<span class="who">${esc(payload.builtBy)}</span> built a house${payload.label ? ` called ${esc(payload.label)}` : ""}` });
      dispatch("build", payload);
      break;
    case "profession":
      addFeed({ cls: "prof-line", html: `<span class="who">${esc(payload.founder)}</span> founded the trade of ${esc(payload.name)}` });
      break;
    case "professionTaken":
      addFeed({ cls: "prof-line", html: `<span class="who">${esc(payload.citizenName)}</span> took up ${esc(payload.profession)}` });
      dispatch("professionTaken", payload);
      break;
    case "gather":
      addFeed({ cls: "build", html: `<span class="who">${esc(payload.fromName)}</span> gathered ${payload.amount} ${esc(payload.what)} at ${esc(payload.place)}` });
      break;
    case "travel":
      addFeed({ cls: "thought", html: `<span class="who">${esc(payload.fromName)}</span> <span class="to">walked to ${esc(payload.toName)} to ${payload.reason}</span>` });
      break;
    case "pray":
      addFeed({ cls: "pray", html: `<span class="who">${esc(payload.fromName)}</span> <span class="to">prays</span> ${esc(payload.content)}` });
      break;
    case "miracle":
      addFeed({ cls: "miracle", html: `✦ <span class="who">${esc(payload.prayerFrom)}</span>'s prayer was granted — ${esc(payload.how)}${payload.codeEdit ? ' <span class="to">(reality reshaped)</span>' : ''}` });
      break;
    case "divineAct":
      addFeed({ cls: "miracle", html: `✦ a divine hand: ${esc(payload.how)}` });
      break;
    case "divineMessage":
      if (payload.fromPlayer) break; // shown in the communion chat, not the feed
      addFeed({ cls: "divine", html: `✦ a divine voice speaks to ${esc(payload.prayerFrom)}: ${esc(payload.message)}` });
      break;
    case "hunt":
      addFeed({ cls: "build", html: `<span class="who">${esc(payload.fromName)}</span> hunted a ${esc(payload.species)}.` });
      break;
    case "fish":
      addFeed({ cls: "build", html: `<span class="who">${esc(payload.fromName)}</span> caught a fish.` });
      break;
    case "kill":
      addFeed({ cls: "build", html: `<span class="who">${esc(payload.fromName)}</span> slew a wolf.` });
      break;
    case "predation":
      addFeed({ cls: "pred", html: `A wolf made a kill — a ${esc(payload.species)} is gone.` });
      break;
    case "wolfThreat":
      addFeed({ cls: "pred", html: `<span class="who">${esc(payload.fromName)}</span> <span class="to">is being stalked by a wolf</span>` });
      break;
    case "sim":
      state.paused = payload.paused;
      state.speed = payload.speed;
      syncControls();
      break;
    case "log":
      console[payload.level === "warn" ? "warn" : "log"](`[village] ${payload.msg}`);
      break;
  }
}

function dispatch(type, payload) {
  window.dispatchEvent(new CustomEvent(`v:${type}`, { detail: payload }));
}

// ---------- LEFT: search + citizen list ----------
const searchInput = $("searchInput");
const citizenList = $("citizenList");
searchInput.addEventListener("input", () => {
  state.searchQuery = searchInput.value.trim().toLowerCase();
  renderCitizenList();
});

// rows are reused across snapshots (20fps) to avoid hover/click glitches.
const rowEls = new Map(); // id -> { el, swatch, nm, meta, dot, mood, vitals, _meta }
let listSig = "";
function miniBar(value) {
  const pct = Math.round(Math.max(0, Math.min(1, value || 0)) * 100);
  return `--v:${pct}%;--c:${tone(pct)}`;
}
function renderCitizenList() {
  if (!state.snapshot) return;
  let citizens = [...state.snapshot.citizens];
  if (state.searchQuery) {
    citizens = citizens.filter((c) =>
      c.name.toLowerCase().includes(state.searchQuery) ||
      (c.profession || "").toLowerCase().includes(state.searchQuery)
    );
  }
  citizens.sort((a, b) => a.name.localeCompare(b.name));
  setCount("countVillagers", citizens.length);

  const sig = citizens.map((c) => c.id).join("|");
  if (sig !== listSig) {
    listSig = sig;
    rowEls.clear();
    citizenList.innerHTML = "";
    for (const c of citizens) {
      const el = document.createElement("div");
      el.className = "citizen";
      el.dataset.id = c.id;
      el.innerHTML =
        `<span class="swatch"></span>` +
        `<div class="who"><div class="nm"></div><div class="meta"></div>` +
        `<div class="mini-vitals">` +
        `<i class="mv-h" title="hunger"></i><i class="mv-e" title="energy"></i>` +
        `<i class="mv-s" title="social"></i><i class="mv-p" title="purpose"></i>` +
        `</div></div>` +
        `<span class="mood-pip"></span>` +
        `<span class="busy-dot"></span>`;
      const id = c.id;
      el.addEventListener("click", () => selectCitizen(id));
      citizenList.appendChild(el);
      rowEls.set(id, {
        el,
        swatch: el.querySelector(".swatch"),
        nm: el.querySelector(".nm"),
        meta: el.querySelector(".meta"),
        dot: el.querySelector(".busy-dot"),
        mood: el.querySelector(".mood-pip"),
        vitals: {
          h: el.querySelector(".mv-h"),
          e: el.querySelector(".mv-e"),
          s: el.querySelector(".mv-s"),
          p: el.querySelector(".mv-p"),
        },
        _meta: null,
      });
    }
  }

  for (const c of citizens) {
    const r = rowEls.get(c.id);
    if (!r) continue;
    r.el.classList.toggle("selected", state.selectedId === c.id);
    r.swatch.style.color = c.color;
    r.swatch.style.background = c.color;
    if (r.nm.textContent !== c.name) r.nm.textContent = c.name;
    const metaHtml = `${c.profession ? `<span class="prof">${esc(c.profession)}</span> · ` : ""}${esc(c.model || c.id)}`;
    if (r._meta !== metaHtml) { r.meta.innerHTML = metaHtml; r._meta = metaHtml; }
    r.dot.classList.toggle("on", !!c.busy);
    const moodPct = Math.round((c.mood || 0) * 100);
    r.mood.textContent = moodPct;
    const n = c.needs || {};
    r.vitals.h.style.cssText = miniBar(n.hunger);
    r.vitals.e.style.cssText = miniBar(n.energy);
    r.vitals.s.style.cssText = miniBar(n.social);
    r.vitals.p.style.cssText = miniBar(n.purpose);
  }
}

// ---------- LEFT: feed ----------
const feedList = $("feedList");
function addFeed(line) {
  state.feed.push(line);
  if (state.feed.length > FEED_MAX) state.feed.shift();
  const div = document.createElement("div");
  div.className = `line ${line.cls || ""}`;
  div.innerHTML = line.html;
  feedList.appendChild(div);
  while (feedList.children.length > FEED_MAX) feedList.removeChild(feedList.firstChild);
  feedList.scrollTop = feedList.scrollHeight;
}
function speechLine(p) {
  const target = p.toName ? `<span class="to">to ${esc(p.toName)}</span>` : `<span class="to">(aloud)</span>`;
  return { cls: "", html: `<span class="who" style="color:${cidColor(p.from)}">${esc(p.fromName)}</span> ${target} ${esc(p.content)}` };
}
function cidColor(id) {
  const c = state.citizens.get(id);
  return c ? c.color : "var(--ink)";
}

// ---------- RIGHT: chronicle (laws, professions, proposals, rejected) ----------
const lawsEl = $("laws");
const profsEl = $("profs");
const propEl = $("proposals");

function renderChronicle(snap) {
  const ledger = snap.ledger;
  setCount("countLaws", ledger.laws.length);
  setCount("countProfs", (snap.professions || []).length);
  setCount("countProposals", ledger.proposals.length + (ledger.rejected || []).length);
  // laws with voter rolls
  if (ledger.laws.length) {
    lawsEl.innerHTML = ledger.laws.map((l, i) =>
      `<div class="law"><span class="num">§${roman(i + 1)}</span>${esc(l.text)}<span class="by">enacted · ${esc(l.proposerName)}</span>${voterRoll(l.voters)}</div>`
    ).join("");
  } else lawsEl.innerHTML = `<div class="empty">No laws enacted yet.</div>`;

  // professions
  if (snap.professions && snap.professions.length) {
    profsEl.innerHTML = snap.professions.map((p) =>
      `<div class="prof"><span class="pn">${esc(p.name)}</span>${p.description ? `<span class="pd">${esc(p.description)}</span>` : ""}<span class="by">founded by ${esc(p.founder)}</span></div>`
    ).join("");
  } else profsEl.innerHTML = `<div class="empty">No trades founded yet.</div>`;

  // open proposals + rejected (same Votes tab)
  let votesHtml = "";
  if (ledger.proposals.length) {
    votesHtml += ledger.proposals.map((p) => {
      const pct = Math.min(100, Math.round((p.for / p.threshold) * 100));
      return `<div class="proposal">
        <span class="txt">${esc(p.text)}</span>
        <div class="meta">
          <span class="by">${esc(p.proposerName)}</span>
          <span class="tally for">▲ ${p.for}</span>
          <span class="tally against">▼ ${p.against}</span>
        </div>
        <div class="progress"><i style="width:${pct}%"></i></div>
        ${voterRoll(p.voters)}
      </div>`;
    }).join("");
  }
  if (ledger.rejected && ledger.rejected.length) {
    if (votesHtml) votesHtml += `<div class="block-label" style="margin-top:12px">Turned down</div>`;
    votesHtml += ledger.rejected.map((r) =>
      `<div class="rejected"><span class="txt">${esc(r.text)}</span><span class="tag">${r.reason}</span><span class="by">proposed by ${esc(r.proposerName)}</span>${voterRoll(r.voters)}</div>`
    ).join("");
  }
  propEl.innerHTML = votesHtml || `<div class="empty">Nothing on the table.</div>`;
}

function voterRoll(voters) {
  if (!voters || (!voters.for.length && !voters.against.length)) return "";
  const f = voters.for.length ? voters.for.map(esc).join(", ") : null;
  const a = voters.against.length ? voters.against.map(esc).join(", ") : null;
  return `<div class="voters">
    <div class="row for"><span class="lbl">For</span><span class="names">${f || '<span class="none">no one yet</span>'}</span></div>
    <div class="row against"><span class="lbl">Against</span><span class="names">${a || '<span class="none">no one</span>'}</span></div>
  </div>`;
}

function roman(n) {
  const map = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX"];
  return n <= 20 ? map[n] : String(n);
}

// ---------- character-sheet helpers ----------
const EMO = { hunger: "🍽️", energy: "⚡", social: "💬", purpose: "✨", wood: "🪵", food: "🍖", sheep: "🐑", deer: "🦌", wolf: "🐺", fish: "🐟" };

function setCount(id, n) {
  const el = $(id);
  if (el) el.textContent = n ? String(n) : "";
}

function monogram(name) {
  const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
  let s = parts[0] ? parts[0][0] : "?";
  if (parts.length > 1 && parts[1]) s += parts[1][0];
  return s.toUpperCase();
}

function tone(pct) {
  return pct > 60 ? "var(--good)" : pct > 30 ? "var(--warn)" : "var(--bad)";
}

function vital(name, value) {
  const pct = Math.round(Math.max(0, Math.min(1, value || 0)) * 100);
  const t = tone(pct);
  return `<div class="vital${pct <= 30 ? " low" : ""}">
    <div class="v-head">
      <span class="v-ic" style="color:${t}">${EMO[name] || ""}</span>
      <span class="v-name">${name}</span>
      <span class="v-val">${pct}</span>
    </div>
    <div class="track"><i style="width:${pct}%;background:${t}"></i></div>
  </div>`;
}

function relRow(r) {
  const pct = Math.round(((r.sentiment + 1) / 2) * 100);
  const t = r.sentiment > 0.15 ? "var(--good)" : r.sentiment < -0.15 ? "var(--bad)" : "var(--ink-3)";
  return `<div class="rel-row" data-id="${esc(r.id)}">
    <span class="swatch" style="background:${r.color}"></span>
    <span class="rel-name">${esc(r.name)}</span>
    <span class="rel-bar"><i style="width:${pct}%;background:${t}"></i></span>
    <span class="rel-count">${r.count}</span>
  </div>`;
}

function moodWord(pct) {
  return pct > 75 ? "content" : pct > 50 ? "at ease" : pct > 30 ? "uneasy" : "troubled";
}

function citizenSheet(d) {
  const moodPct = Math.round((d.mood || 0) * 100);
  const rels = (d.relations && d.relations.length)
    ? d.relations.map(relRow).join("")
    : `<div class="empty">No bonds formed yet.</div>`;
  const mem = (d.memory && d.memory.length)
    ? d.memory.map((m) => `<div class="entry">${esc(m)}</div>`).join("")
    : `<div class="entry muted">${esc(d.name)} is still taking it all in.</div>`;
  return `
  <div class="sheet" style="--accent:${esc(d.color)}">
    <button class="sheet-close" onclick="Village.exitInspector()" aria-label="close">&times;</button>
    <div class="sheet-top">
      <div class="portrait ${d.busy ? "busy" : ""}" style="--mood:${moodPct}%;--moodColor:${tone(moodPct)};--c:${esc(d.color)}">
        <span class="busy-halo"></span>
        <span class="disc">${esc(monogram(d.name))}</span>
      </div>
      <div class="sheet-id">
        <div class="sheet-name">${esc(d.name)}</div>
        <div class="sheet-model">${esc(d.model || "")}</div>
        <div class="sheet-mood">${moodWord(moodPct)} · <b>${moodPct}%</b> spirit</div>
      </div>
    </div>
    <div class="traits">
      ${d.age != null ? `<span class="chip">age ${d.age}</span>` : ""}
      ${d.personalityTrait ? `<span class="chip trait">${esc(d.personalityTrait)}</span>` : ""}
      ${d.profession ? `<span class="chip prof-chip">${esc(d.profession)}</span>` : ""}
      ${d.busy ? `<span class="chip live">thinking</span>` : ""}
    </div>
    ${d.bio ? `<div class="sheet-bio">${esc(d.bio)}</div>` : ""}
    <div class="vitals">
      <div class="block-label">Vitals</div>
      <div class="vitals-grid">
        ${vital("hunger", d.needs && d.needs.hunger)}
        ${vital("energy", d.needs && d.needs.energy)}
        ${vital("social", d.needs && d.needs.social)}
        ${vital("purpose", d.needs && d.needs.purpose)}
      </div>
    </div>
    <div class="block">
      <div class="block-label">Bonds</div>
      <div class="rels">${rels}</div>
    </div>
    <div class="block">
      <div class="block-label">On their mind</div>
      <div class="mem">${mem}</div>
    </div>
  </div>`;
}

function renderInspectorError() {
  detailEl.innerHTML = `
    <div class="sheet-empty">
      <div class="glyph">&#9888;</div>
      <h3>The village isn't responding</h3>
      <p>Couldn't reach the server for this villager's details. Make sure it's running (<b>npm start</b>), then click again.</p>
    </div>`;
}

function scrollDetailToTop() {
  detailEl.scrollTop = 0;
}

// ---------- RIGHT: resources ----------
function renderResources(snap) {
  const el = $("resources");
  if (!el || !snap) return;
  const res = snap.resources || {};
  let html = `<span class="res wood" title="wood store">🪵 ${res.wood || 0}</span><span class="res food" title="food store">🍖 ${res.food || 0}</span>`;
  const eco = snap.ecosystem;
  if (eco) {
    const c = { sheep: 0, deer: 0, wolf: 0 };
    for (const a of eco.animals) c[a.species]++;
    html += `<span class="res" title="wildlife">🐑 ${c.sheep} · 🦌 ${c.deer} · 🐺 ${c.wolf} · 🐟 ${eco.fish}</span>`;
  }
  el.innerHTML = html;
}

// ---------- RIGHT: god panel (modal) ----------
function renderGod() {
  const g = state.snapshot && state.snapshot.god;
  const nameEl = $("godName"), demEl = $("godDemeanor"), descEl = $("godDesc");
  const chipsEl = $("godChips"), mirEl = $("godMiracles"), mindEl = $("godMind");
  if (!g) {
    nameEl.textContent = "The Presence";
    demEl.textContent = "";
    descEl.textContent = "The divine has not yet stirred.";
    chipsEl.innerHTML = '<span class="chip">dormant</span>';
    mirEl.innerHTML = '<div class="empty">No miracles granted yet.</div>';
    mindEl.innerHTML = '<div class="muted">Silence.</div>';
    return;
  }
  nameEl.textContent = g.name || "The Presence";
  demEl.textContent = g.demeanor ? `· ${g.demeanor}` : "";
  descEl.textContent = g.description || "";
  const chips = [];
  chips.push(g.personaReady ? '<span class="chip">awakened</span>' : '<span class="chip">dormant</span>');
  if (g.busy) chips.push('<span class="chip">contemplating…</span>');
  const pp = g.pendingPrayers || 0;
  chips.push(`<span class="chip">${pp} prayer${pp === 1 ? "" : "s"} unheard</span>`);
  chipsEl.innerHTML = chips.join("");
  const mir = g.miracles || [];
  mirEl.innerHTML = mir.length
    ? mir.map((m) => `<div class="miracle"><span class="m-from">${esc(m.prayerFrom)}</span> prayed${m.codeEdit ? '<span class="m-code">reality edited</span>' : ''}<span class="m-pray">"${esc(m.prayer)}"</span><span class="m-how">${esc(m.how)}</span></div>`).join("")
    : '<div class="empty">No miracles granted yet.</div>';
  const mem = g.memory || [];
  mindEl.innerHTML = mem.length
    ? mem.map((m) => `<div class="entry">${esc(m)}</div>`).join("")
    : '<div class="muted">Silence.</div>';
}

// ---------- shared detail panel (citizen OR place) ----------
const detailEl = $("detailPanel");

function setDetailSide(side) {
  state.detailSide = side;
  document.body.classList.remove("detail-left", "detail-right");
  if (side === "left") document.body.classList.add("detail-left");
  else if (side === "right") document.body.classList.add("detail-right");
}

function exitInspector() {
  state.selectedId = null;
  state.selectedPlace = null;
  state.detailSide = null;
  if (state.inspectorTimer) { clearInterval(state.inspectorTimer); state.inspectorTimer = null; }
  if (state.placeTimer) { clearInterval(state.placeTimer); state.placeTimer = null; }
  document.body.classList.remove("detail-left", "detail-right");
  detailEl.innerHTML = "";
  renderCitizenList();
  dispatch("select", { id: null });
}

async function selectCitizen(id) {
  if (!id) { exitInspector(); return; }
  state.selectedId = id;
  state.selectedPlace = null;
  if (state.placeTimer) { clearInterval(state.placeTimer); state.placeTimer = null; }
  setDetailSide("left");
  renderCitizenList();
  dispatch("select", { id });
  await loadInspectorDetail(id, true);
  scrollDetailToTop();
  if (state.inspectorTimer) clearInterval(state.inspectorTimer);
  state.inspectorTimer = setInterval(() => loadInspectorDetail(state.selectedId), 2200);
}

async function loadInspectorDetail(id, flash) {
  if (!id) return;
  let d;
  try {
    const r = await fetch(`/api/citizen/${encodeURIComponent(id)}`);
    d = await r.json();
  } catch {
    // server unreachable — only surface it on the initial click, not on the
    // 2.2s background refresh (so a transient blip doesn't clobber a good sheet)
    if (flash && state.selectedId === id) renderInspectorError();
    return;
  }
  if (!d || d.error) {
    if (flash && state.selectedId === id) renderInspectorError();
    return;
  }
  if (state.selectedId !== id) return;
  detailEl.innerHTML = citizenSheet(d);
  if (flash) {
    const s = detailEl.querySelector(".sheet");
    if (s) s.classList.add("flash");
  }
  detailEl.querySelectorAll(".rel-row").forEach((el) => {
    el.addEventListener("click", () => selectCitizen(el.dataset.id));
  });
}

// ---- place inspector ----
async function selectPlace(x, y) {
  state.selectedPlace = { x, y };
  state.selectedId = null;
  if (state.inspectorTimer) { clearInterval(state.inspectorTimer); state.inspectorTimer = null; }
  setDetailSide("right");
  renderCitizenList();
  dispatch("select", { id: null });
  await loadPlaceDetail(x, y, true);
  scrollDetailToTop();
  if (state.placeTimer) clearInterval(state.placeTimer);
  state.placeTimer = setInterval(() => {
    if (state.selectedPlace) loadPlaceDetail(state.selectedPlace.x, state.selectedPlace.y);
  }, 2200);
}

async function loadPlaceDetail(x, y, flash) {
  try {
    const r = await fetch("/api/place", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ x, y }),
    });
    const d = await r.json();
    if (!state.selectedPlace) return;
    // empty ground: just hand the column back to the chronicle
    if (!d || d.empty) { exitInspector(); return; }
    const visitorsHtml = d.visitors && d.visitors.length
      ? d.visitors.map((v) => `
        <div class="citizen" data-id="${esc(v.id)}">
          <span class="swatch" style="background:${v.color}"></span>
          <div class="who"><div class="nm">${esc(v.name)}</div><div class="meta">${v.profession ? esc(v.profession) : "no trade"}</div></div>
        </div>`).join("")
      : `<div class="empty">No one here right now.</div>`;
    const subtitle = d.kind === "poi" ? d.type : d.kind === "building" ? `built by ${esc(d.builtBy)}` : d.residentName ? `home of ${esc(d.residentName)}` : "a cottage";
    const color = d.color || "#8c7850";
    detailEl.innerHTML = `
      <div class="sheet" style="--accent:${color}">
        <button class="sheet-close" onclick="Village.exitInspector()" aria-label="close">&times;</button>
        <div class="sheet-top">
          <div class="portrait" style="--mood:100%;--moodColor:${color};--c:${color}">
            <span class="disc">${esc(monogram(d.name))}</span>
          </div>
          <div class="sheet-id">
            <div class="sheet-name">${esc(d.name)}</div>
            <div class="sheet-model">${esc(subtitle)}</div>
          </div>
        </div>
        <div class="block">
          <div class="block-label">Currently here</div>
          <div class="visitors">${visitorsHtml}</div>
        </div>
      </div>`;
    if (flash) {
      const s = detailEl.querySelector(".sheet");
      if (s) s.classList.add("flash");
    }
    detailEl.querySelectorAll(".citizen[data-id]").forEach((el) => {
      el.addEventListener("click", () => selectCitizen(el.dataset.id));
    });
  } catch {}
}

// ---------- controls ----------
const dot = $("dot");
const pauseBtn = $("pauseBtn");
const speedRange = $("speedRange");
const speedVal = $("speedVal");
const godBtn = $("godBtn");
function syncControls() {
  pauseBtn.textContent = state.paused ? "Resume" : "Pause";
  dot.classList.toggle("paused", state.paused);
  speedRange.value = state.speed;
  speedVal.textContent = `${state.speed}x`;
}
pauseBtn.addEventListener("click", async () => {
  await fetch("/api/pause", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ paused: !state.paused }) });
});
speedRange.addEventListener("input", async () => {
  const v = Number(speedRange.value);
  speedVal.textContent = `${v}x`;
  await fetch("/api/speed", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ speed: v }) });
});

// god: topbar opens Divine tab; communion chat sends to server and shows the god's reply
const prayForm = $("prayForm");
const prayInput = $("prayInput");
const prayStatus = $("prayStatus");
const godChatEl = $("godChat");

function godChatAppend(who, text, opts = {}) {
  if (!godChatEl) return null;
  const div = document.createElement("div");
  div.className = `god-msg ${who}${opts.loading ? " loading" : ""}`;
  const label = who === "god" ? "✦" : "You";
  div.innerHTML = `<span class="gm-who">${label}</span><span class="gm-text">${esc(text)}</span>`;
  godChatEl.appendChild(div);
  godChatEl.scrollTop = godChatEl.scrollHeight;
  return div;
}

function switchTab(colId, tabKey) {
  const col = $(colId);
  if (!col) return;
  col.querySelectorAll(".tab").forEach((t) => {
    const on = t.dataset.tab === tabKey;
    t.classList.toggle("active", on);
    t.setAttribute("aria-selected", String(on));
  });
  col.querySelectorAll(".tab-pane").forEach((p) => {
    p.classList.toggle("active", p.dataset.pane === tabKey);
  });
}

if (godBtn) godBtn.addEventListener("click", () => {
  switchTab("colRight", "divine");
  renderGod();
  if (godChatEl) godChatEl.scrollTop = godChatEl.scrollHeight;
  if (prayInput) prayInput.focus();
});

if (prayForm) {
  prayForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const content = prayInput.value.trim();
    if (!content) return;
    prayInput.value = "";
    prayStatus.textContent = "";
    prayStatus.classList.remove("err");
    godChatAppend("you", content);
    const sendBtn = $("praySend");
    if (sendBtn) sendBtn.disabled = true;
    prayInput.disabled = true;
    const loading = godChatAppend("god", "…", { loading: true });
    try {
      const r = await fetch("/api/pray", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const d = await r.json();
      if (!r.ok || d.error) throw new Error(d.error || "failed");
      if (loading) loading.remove();
      godChatAppend("god", d.reply || "…");
      renderGod();
    } catch (err) {
      if (loading) loading.remove();
      prayStatus.textContent = err.message || "Couldn't reach the divine.";
      prayStatus.classList.add("err");
    } finally {
      if (sendBtn) sendBtn.disabled = false;
      prayInput.disabled = false;
      prayInput.focus();
    }
  });
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (state.selectedId || state.selectedPlace) exitInspector();
  }
});

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

window.Village = { state, selectCitizen, selectPlace, exitInspector, esc };

// ---------- tab navigation ----------
const TAB_KEY = "av:tabs:v3";

function persistTabs() {
  const map = {};
  document.querySelectorAll(".col").forEach((col) => {
    const active = col.querySelector(".tab.active");
    map[col.id === "colLeft" ? "left" : "right"] = active ? active.dataset.tab : null;
  });
  try { localStorage.setItem(TAB_KEY, JSON.stringify(map)); } catch {}
}

function initTabs() {
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem(TAB_KEY) || "null"); } catch {}
  if (stored) {
    if (stored.left) switchTab("colLeft", stored.left);
    if (stored.right) switchTab("colRight", stored.right);
  }
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      const colId = tab.dataset.col === "left" ? "colLeft" : "colRight";
      switchTab(colId, tab.dataset.tab);
      persistTabs();
    });
  });
}

initTabs();
connect();
syncControls();
