const SINK = ["impact", "footstep", "stomp", "appear", "death", "puff", "splash", "manifest", "divine", "heal", "shockring", "mote"];

export function linkEffects(actors) {
  return Object.fromEntries(SINK.map((name) => [name, (...args) => actors?.effects?.[name]?.(...args)]));
}

export const shakerOf = (view) => (amount) => (view?.shake ? view.shake(amount) : view?.rig?.shake?.(amount));
