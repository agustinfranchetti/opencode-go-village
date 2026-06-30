#!/usr/bin/env node
// npm run demo — run the village on a mock LLM gateway.
// No OPENCODE_GO_API_KEY needed, no network calls, no spend. Personas,
// decisions, and the god are all driven by canned responses, so you can see
// the UI and the society's rhythms while iterating on the frontend.
//
// State is in-memory only: each `npm run demo` starts a fresh village.
//
//   npm run demo            # http://localhost:3000
//   PORT=4000 npm run demo  # pick another port

process.env.DEMO = "1";
await import("../src/index.js");
