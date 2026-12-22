export const BUBBLE_CSS = `
.voices { position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: 2; contain: strict; font-family: var(--serif, Palatino, Georgia, serif); color: #2a1912; }
.voice { position: absolute; left: 0; top: 0; width: 0; height: 0; will-change: transform, opacity; }
.voice-stack { position: absolute; left: 0; bottom: 0; display: flex; flex-direction: column; align-items: center; gap: 5px; transform: translateX(-50%); transform-origin: 50% 100%; width: max-content; }
.voice-name { font: 600 12.5px/1 var(--sans, Optima, sans-serif); letter-spacing: 0.015em; color: #fff6e0; text-shadow: 0 1px 2px rgb(20 7 4 / 0.95), 0 0 6px rgb(20 7 4 / 0.75), 0 0 1px #140704; padding: 1px 4px 2px; display: flex; align-items: center; gap: 5px; opacity: 0; transition: opacity 0.22s; }
.voice-name::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: var(--accent, #d8a646); box-shadow: 0 0 0 1.5px rgb(20 7 4 / 0.75); flex: none; }
.voice[data-name="1"] .voice-name { opacity: 1; }
.voice[data-chosen="1"] .voice-name { color: #ffe39a; }
.voice-line { position: relative; box-sizing: border-box; max-width: min(248px, 62vw); padding: 7px 12px 8px; border-radius: 11px; font-size: 14px; line-height: 1.3; text-align: center; text-wrap: balance; overflow-wrap: anywhere;
  color: var(--ink-tone, #2a1912); background: var(--fill, linear-gradient(176deg, #fffaf0, #f3e8d0)); border: 1.5px solid var(--rim, #b88a3c); box-shadow: 0 5px 16px rgb(20 7 4 / 0.32), 0 1px 3px rgb(20 7 4 / 0.35), inset 0 0 0 1.5px rgb(255 255 255 / 0.55); animation: voice-in 0.26s cubic-bezier(0.2, 1.3, 0.35, 1) both; }
.voice-line[hidden], .voice-dots[hidden], .voice-emote[hidden] { display: none; }
.voice-line::after { content: ""; position: absolute; left: 50%; bottom: -7px; width: 11px; height: 11px; margin-left: -6px; transform: rotate(45deg) skew(12deg, 12deg); background: var(--tail, #f3e8d0); border: solid var(--rim, #b88a3c); border-width: 0 1.5px 1.5px 0; }
.voice-line .who { display: block; font: 700 11px/1.2 var(--sans, Optima, sans-serif); letter-spacing: 0.02em; color: var(--rim-deep, #8a5a1d); margin-bottom: 2px; }
.voice[data-kind="speech"] .voice-line { margin-bottom: 5px; }
.voice[data-tone="warm"] { --rim: #d08a2e; --fill: linear-gradient(176deg, #fffaf0, #fbe6c0); --tail: #fbe6c0; }
.voice[data-tone="playful"] { --rim: #2f8f7a; --fill: linear-gradient(176deg, #fbfff6, #dcf0df); --tail: #dcf0df; --rim-deep: #1d6a58; }
.voice[data-tone="cold"] { --rim: #5f7da6; --fill: linear-gradient(176deg, #f7fbff, #dbe5f0); --tail: #dbe5f0; --rim-deep: #3a5880; }
.voice[data-tone="angry"] { --rim: #b0371f; --fill: linear-gradient(176deg, #fff6ef, #f8d3c2); --tail: #f8d3c2; --rim-deep: #8d2413; }
.voice[data-tone="sad"] { --rim: #7a83a8; --fill: linear-gradient(176deg, #f6f7fd, #dfe1ee); --tail: #dfe1ee; --rim-deep: #525b80; }
.voice[data-tone="afraid"] { --rim: #8d7bb0; --fill: linear-gradient(176deg, #faf7ff, #e5ddef); --tail: #e5ddef; --rim-deep: #5f4c86; }
.voice[data-kind="thought"] .voice-line { font-style: italic; font-size: 13px; color: #4a392c; background: rgb(255 251 240 / 0.86); border-color: rgb(140 112 70 / 0.35); border-radius: 18px; margin-bottom: 12px; box-shadow: 0 4px 12px rgb(20 7 4 / 0.22); }
.voice[data-kind="thought"] .voice-line::after { width: 8px; height: 8px; bottom: -11px; border: 0; border-radius: 50%; transform: none; margin-left: -4px; background: rgb(255 251 240 / 0.92); box-shadow: 5px 8px 0 -2px rgb(255 251 240 / 0.88); }
.voice[data-aimed="1"][data-kind="speech"] .voice-line { box-shadow: 0 5px 18px rgb(20 7 4 / 0.36), 0 0 0 3px rgb(255 214 120 / 0.5), 0 0 22px rgb(255 200 90 / 0.45); }
.voice[data-kind="god"] { --ink-tone: #fff3cf; --fill: linear-gradient(176deg, #2f5798, #1b3565); --tail: #1b3565; --rim: #e2b650; --rim-deep: #ffdf90; }
.voice[data-kind="god"] .voice-line { margin-bottom: 5px; box-shadow: 0 5px 18px rgb(8 14 40 / 0.5), 0 0 26px rgb(255 205 100 / 0.4), inset 0 0 0 1.5px rgb(255 226 150 / 0.22); }
.voice[data-kind="rival"] { --ink-tone: #f2e2ff; --fill: linear-gradient(176deg, #4a1a74, #260a42); --tail: #260a42; --rim: #b06be8; --rim-deep: #dcb0ff; }
.voice[data-kind="rival"] .voice-line { margin-bottom: 5px; font-style: italic; box-shadow: 0 0 26px rgb(150 70 230 / 0.5); }
.voice[data-loud="1"] .voice-line { font-weight: 700; font-size: 18px; }
.voice-dots { display: flex; gap: 4px; padding: 6px 9px; margin-bottom: 4px; border-radius: 999px; background: rgb(255 251 240 / 0.9); box-shadow: 0 2px 8px rgb(20 7 4 / 0.3); }
.voice-dots i { width: 5px; height: 5px; border-radius: 50%; background: #8a5a1d; animation: voice-dot 1.1s infinite; }
.voice-dots i:nth-child(2) { animation-delay: 0.16s; } .voice-dots i:nth-child(3) { animation-delay: 0.32s; }
.voice-emote { width: 30px; height: 30px; padding: 5px; box-sizing: border-box; border-radius: 50%; background: radial-gradient(circle at 40% 30%, #fffdf6, #f3e6c8); box-shadow: 0 3px 9px rgb(20 7 4 / 0.36), 0 0 0 1.5px rgb(184 138 60 / 0.8); animation: voice-pop 0.42s cubic-bezier(0.2, 1.7, 0.4, 1) both; }
.voice-emote svg { display: block; width: 100%; height: 100%; } .voice-emote .f { fill: var(--t); } .voice-emote .l { fill: none; stroke: var(--t); stroke-width: 2.8; stroke-linecap: round; stroke-linejoin: round; }
.voice-stem { position: absolute; left: -0.75px; top: 0; width: 1.5px; transform-origin: 50% 0; background: linear-gradient(to top, rgb(255 244 214 / 0.15), rgb(255 244 214 / 0.85) 40%); display: none; }
.voices[data-near="1"] .voice-line { font-size: 17px; max-width: min(340px, 74vw); padding: 10px 16px 11px; border-radius: 14px; }
.voices[data-near="1"] .voice[data-kind="thought"] .voice-line { font-size: 15px; }
.voices[data-near="1"] .voice-name { font-size: 14.5px; }
.voices[data-near="1"] .voice[data-loud="1"] .voice-line { font-size: 23px; }
.voice.caption .voice-stack { gap: 0; } .voice.caption .voice-line { max-width: min(560px, 84vw); } .voice.caption .voice-line::after { display: none; }
:root[data-text="big"] .voice-line { font-size: 17px; } :root[data-text="big"] .voices[data-near="1"] .voice-line { font-size: 20px; }
@keyframes voice-in { from { opacity: 0; transform: translateY(7px) scale(0.86); } }
@keyframes voice-pop { from { opacity: 0; transform: scale(0.2) rotate(-18deg); } }
@keyframes voice-dot { 0%, 60%, 100% { transform: none; opacity: 0.45; } 30% { transform: translateY(-3px); opacity: 1; } }
:root[data-calm="true"] .voice * { animation: none; }
@media (prefers-reduced-motion: reduce) { .voice * { animation: none; } }
`;
