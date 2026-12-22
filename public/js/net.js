const INPUT_REPEAT_MS = 60;
const INPUT_KEEPALIVE_MS = 300;
const PRESENCE_MS = 2000;

export class ApiError extends Error {
  constructor(code, status, message) {
    super(message || code);
    this.code = code;
    this.status = status;
  }
}

export function createNet() {
  const listeners = new Map();
  let socket = null;
  let attempts = 0;
  let closed = false;
  let everOpened = false;
  let retryTimer = 0;
  let input = { dx: 0, dy: 0, run: false };
  let sentAt = 0;
  let sentKey = "";
  let embodied = false;

  const emit = (type, data) => listeners.get(type)?.forEach((fn) => fn(data));

  function connect() {
    clearTimeout(retryTimer);
    const scheme = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${scheme}://${location.host}`);
    socket = ws;
    ws.onopen = () => {
      attempts = 0;
      emit("link", { up: true, again: everOpened });
      everOpened = true;
    };
    ws.onmessage = ({ data }) => {
      let message;
      try {
        message = JSON.parse(data);
      } catch {
        return;
      }
      emit(message.type, message.data);
    };
    ws.onclose = () => {
      if (closed || socket !== ws) return;
      emit("link", { up: false });
      attempts++;
      retryTimer = setTimeout(connect, Math.min(8000, 400 * 1.7 ** attempts) * (0.8 + Math.random() * 0.4));
    };
  }

  async function request(path, body) {
    let response;
    try {
      response = await fetch(path, body === undefined ? {} : {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch {
      throw new ApiError("offline", 0);
    }
    let payload = null;
    try {
      payload = await response.json();
    } catch {}
    if (!response.ok) throw new ApiError(payload?.error || "failed", response.status, payload?.message);
    return payload;
  }

  function sendInput() {
    if (socket?.readyState !== WebSocket.OPEN) return;
    sentAt = performance.now();
    sentKey = `${input.dx.toFixed(2)},${input.dy.toFixed(2)},${input.run}`;
    socket.send(JSON.stringify({ type: "avatar", data: input }));
  }

  setInterval(() => {
    const moving = input.dx !== 0 || input.dy !== 0;
    const key = `${input.dx.toFixed(2)},${input.dy.toFixed(2)},${input.run}`;
    const idle = performance.now() - sentAt;
    if (key !== sentKey || (moving && idle > INPUT_KEEPALIVE_MS) || (embodied && idle > PRESENCE_MS)) sendInput();
  }, INPUT_REPEAT_MS);

  return {
    connect,
    on(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
      return () => listeners.get(type).delete(fn);
    },
    move(next) {
      input = { dx: Number(next.dx) || 0, dy: Number(next.dy) || 0, run: Boolean(next.run) };
    },
    embody(inside) {
      embodied = inside;
    },
    halt() {
      input = { dx: 0, dy: 0, run: false };
      sendInput();
    },
    close() {
      closed = true;
      clearTimeout(retryTimer);
      socket?.close();
    },
    power: (action) => request("/api/power", action),
    will: (text, selection) => request("/api/will", { text, selection }),
    answerWill: (id, confirm) => request("/api/will", { id, confirm }),
    say: (to, text) => request("/api/say", { to, text }),
    attend: (to, keep = false) => request("/api/attend", { to, keep }).catch(() => null),
    rivalChat: (text) => request("/api/god/chat", { text }),
    answerRival: (id, confirm) => request("/api/god/chat", { id, confirm }),
    rivalSettings: (settings) => request("/api/god/settings", settings),
    budget: (cap) => request("/api/budget", { cap }),
    sim: (settings) => request("/api/sim", settings),
    reset: (seed) => request("/api/reset", seed ? { seed } : {}),
    enter: (enter) => request("/api/avatar", { enter }),
    leave: () => request("/api/avatar", { leave: true }),
    act: (act) => request("/api/avatar", { act }),
    citizen: (id) => request(`/api/citizen/${encodeURIComponent(id)}`),
    history: ({ types, before, limit = 80 } = {}) => {
      const query = new URLSearchParams({ limit });
      if (types?.length) query.set("types", types.join(","));
      if (before) query.set("before", before);
      return request(`/api/history?${query}`);
    },
  };
}
