const FEMININE = "taberna|estatua|casa|fogata|granja|cocina|escuela|iglesia|torre|huerta|plaza|capilla|posada|panaderia|playa|colina|obra|orilla";
const MASCULINE = "campo|jardin|taller|almacen|pozo|ayuntamiento|mercado|santuario|lago|bosque|centro|huerto|templo|molino|puente|granero";
const PLAIN_ENGLISH = /^(tavern|farm|field|garden|workshop|statue|house|campfire|storehouse|kitchen|well|town hall|market|school|shrine|church|watchtower|tower|lake|forest|hill|beach|village centre)( \d+)?$/i;

const bare = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const first = (text, change) => text.charAt(0)[change]() + text.slice(1);
const genderOf = (name) => {
  const [noun] = bare(name).split(" ");
  return new RegExp(`^(${FEMININE})$`).test(noun) ? "f" : new RegExp(`^(${MASCULINE})$`).test(noun) ? "m" : null;
};

export function theName(language, name) {
  const text = String(name ?? "");
  if (/^(el|la|los|las|the|un|una)\s/i.test(text)) return first(text, "toLowerCase");
  if (language === "en") return PLAIN_ENGLISH.test(text) ? `the ${text.toLowerCase()}` : text;
  const gender = genderOf(text);
  return gender ? `${gender === "f" ? "la" : "el"} ${first(text, "toLowerCase")}` : text;
}

export function aName(language, noun) {
  if (language === "en") return `${/^[aeiou]/i.test(noun) ? "an" : "a"} ${noun}`;
  return `${genderOf(noun) === "f" ? "una" : "un"} ${noun}`;
}

export const joinWords = (text) => text.replace(/(?<!\p{L})([Dd])e el(?!\p{L})/gu, "$1el").replace(/(?<!\p{L})([Aa]) el(?!\p{L})/gu, "$1l").replace(/ y (?=h?[ií](?![eao]))/giu, " e ");
export const sentence = (text) => first(joinWords(text), "toUpperCase");
