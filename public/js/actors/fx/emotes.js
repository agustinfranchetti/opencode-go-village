const draw = (tint, body) => `<svg viewBox="0 0 32 32" aria-hidden="true" style="--t:${tint}">${body}</svg>`;

export const EMOTES = {
  hungry: draw("#d9772b", `<path class="f" d="M5 16h22c0 7-4.5 11-11 11S5 23 5 16z"/><path class="l" d="M11 11c-2-2 2-3 0-5M16.5 11c-2-2 2-3 0-5M22 11c-2-2 2-3 0-5"/>`),
  tired: draw("#5b7bc4", `<path class="l" d="M6 8h8l-8 9h8M17 14h6l-6 7h6M25 21h4l-4 5h4"/>`),
  lonely: draw("#8a6cc0", `<circle class="f" cx="16" cy="12" r="5"/><path class="f" d="M6 28c0-7 4-10 10-10s10 3 10 10z"/>`),
  bored: draw("#8a7a66", `<circle class="f" cx="7" cy="17" r="3"/><circle class="f" cx="16" cy="17" r="3"/><circle class="f" cx="25" cy="17" r="3"/>`),
  fear: draw("#b0371f", `<path class="f" d="M13 4h6l-1.5 15h-3z"/><circle class="f" cx="16" cy="25" r="2.8"/>`),
  hurt: draw("#c03a2b", `<path class="f" d="M12.5 5h7v7.5H27v7h-7.5V27h-7v-7.5H5v-7h7.5z"/>`),
  ill: draw("#6d9a3a", `<path class="f" d="M13 4a3.5 3.5 0 017 0v13a7 7 0 11-7 0z"/><path d="M16.5 9v12" stroke="#fff8e6" stroke-width="2.4" stroke-linecap="round"/><circle cx="16.5" cy="22.5" r="3.2" fill="#fff8e6"/>`),
  love: draw("#d8385f", `<path class="f" d="M16 28C2 18 6 5 16 11.5 26 5 30 18 16 28z"/>`),
  friend: draw("#d99a1e", `<path class="f" d="M16 3l3.7 8.4 9.1.9-6.9 6 2 9L16 22.7 8.1 27.3l2-9-6.9-6 9.1-.9z"/>`),
  rival: draw("#8b2fc9", `<path class="f" d="M18 2L6 18h8l-3 12 15-18h-9z"/>`),
  stare: draw("#23457f", `<path class="f" d="M2 16Q16 2 30 16 16 30 2 16z"/><circle cx="16" cy="16" r="5.5" fill="#fff8e6"/><circle class="f" cx="16" cy="16" r="2.8"/>`),
  greet: draw("#2f8f5b", `<path class="f" d="M9 17V8.5a2 2 0 014 0V5a2 2 0 014 0v3a2 2 0 014 0v3a2 2 0 014 0v8c0 6-4 9-8.5 9-5 0-7-3-10.5-9-1.2-2.4 1.4-3.7 3-2z"/>`),
  kneel: draw("#c2922d", `<path class="f" d="M15 4c-3 5-5 9-5 14v9h5zM17 4c3 5 5 9 5 14v9h-5z"/><path class="l" d="M5 8L3 5M27 8l2-3M16 2v0"/>`),
  follow: draw("#2f6a58", `<path class="f" d="M4 13h13V6l12 10-12 10v-7H4z"/>`),
  law: draw("#8a5a1d", `<path class="f" d="M8 4h16v21a4 4 0 01-4 4H8z"/><path d="M12 11h8M12 16h8M12 21h5" stroke="#fff8e6" stroke-width="2" fill="none"/>`),
  for: draw("#2f8f5b", `<path class="l" style="stroke-width:4" d="M6 17l7 7L26 8"/>`),
  against: draw("#b0371f", `<path class="l" style="stroke-width:4" d="M8 8l16 16M24 8L8 24"/>`),
  idea: draw("#e0a21b", `<path class="f" d="M16 3a9 9 0 00-5 16.5V23h10v-3.5A9 9 0 0016 3z"/><path class="l" d="M12.5 27h7"/>`),
};
