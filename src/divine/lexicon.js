export const fold = (value) =>
  Array.from(String(value ?? "").normalize("NFC"))
    .map((ch) => {
      const plain = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      return plain.length === ch.length ? plain : ch.length === 1 ? " " : ch;
    })
    .join("");

const words = (text) => text.split("|");

export const SPECIES_WORDS = {
  sheep: words("oveja|ovejas|ovejitas|ovejita|cordero|corderos|corderito|corderitos|rebano de ovejas|rebano|sheep|sheeps|lamb|lambs|flock"),
  deer: words("ciervo|ciervos|ciervito|ciervitos|venado|venados|deer|deers"),
  chicken: words("gallina|gallinas|gallinita|gallinitas|pollo|pollos|pollito|pollitos|gallo|gallos|chicken|chickens|hen|hens"),
  wolf: words("lobo|lobos|lobito|lobitos|jauria de lobos|manada de lobos|jauria|wolf|wolves|wolfs"),
  bear: words("oso|osos|osito|ositos|bear|bears"),
  fish: words("pez|peces|pececitos|cardumen|fishes|school of fish"),
};

export const ITEM_WORDS = {
  wood: words("madera|maderas|lena|troncos|tronco|wood|logs|lumber|timber"),
  stone: words("piedra|piedras|stone|stones"),
  berries: words("bayas|baya|frutas|fruta|moras|arandanos|frutillas|berries|berry|fruit|fruits"),
  fish: words("pescado|pescados|fish"),
  meat: words("carne|carnes|asado|meat|steak"),
  wheat: words("trigo|cereal|harina|wheat|grain|flour"),
  meal: words("comida|comidas|guiso|guisos|alimento|alimentos|pan|panes|morfi|sopa|viveres|provisiones|meal|meals|food|bread|stew|soup"),
};

export const BUILDING_WORDS = {
  campfire: words("fogata|fogatas|fogon|hoguera|hogueras|campfire|campfires|bonfire|fire pit"),
  storehouse: words("almacen|almacenes|deposito|depositos|galpon|galpones|granero|graneros|bodega|storehouse|storehouses|storage|barn|barns|warehouse"),
  house: words("casa|casas|casita|casitas|rancho|ranchos|cabana|cabanas|choza|chozas|vivienda|viviendas|hogar|hogares|house|houses|home|homes|hut|huts|cabin|cabins|cottage|cottages"),
  farm: words("granja|granjas|huerta|huertas|huerto|huertos|chacra|chacras|campo de trigo|campos de trigo|cultivo|cultivos|sembradio|farm|farms|wheat field|wheat fields|crops"),
  kitchen: words("cocina|cocinas|panaderia|panaderias|kitchen|kitchens|bakery"),
  well: words("pozo de agua|pozo|pozos|aljibe|aljibes|water well|well|wells"),
  tavern: words("taberna|tabernas|bar|bares|boliche|cantina|pub|pulperia|tavern|taverns|inn"),
  townhall: words("ayuntamiento|municipalidad|municipio|intendencia|alcaldia|casa de gobierno|cabildo|townhall|town hall|city hall"),
  market: words("mercado|mercados|feria|ferias|market|markets"),
  workshop: words("taller|talleres|carpinteria|herreria|workshop|workshops|smithy|forge"),
  school: words("escuela|escuelas|colegio|colegios|universidad|school|schools"),
  shrine: words("santuario|santuarios|altar|altares|shrine|shrines"),
  church: words("iglesia|iglesias|capilla|capillas|templo|templos|catedral|catedrales|church|churches|temple|temples|cathedral|chapel"),
  watchtower: words("torre de vigilancia|torre|torres|torreta|atalaya|mirador|watchtower|watchtowers|watch tower|tower|towers"),
  garden: words("jardin|jardines|parque|parques|plazoleta|garden|gardens|park|parks"),
  statue: words("estatua|estatuas|monumento|monumentos|escultura|statue|statues|monument|monuments"),
};

export const NODE_WORDS = {
  tree: words("arbol|arboles|arbolito|arbolitos|arboleda|bosque|bosques|bosquecito|pino|pinos|roble|robles|selva|monte|tree|trees|forest|forests|woods|pine|pines|oak|oaks"),
  berry: words("arbusto|arbustos|arbustos de bayas|planta de bayas|plantas de bayas|zarzamora|zarzamoras|frutales|bush|bushes|berry bush|berry bushes|shrub|shrubs"),
  rock: words("roca|rocas|penasco|penascos|cantera|mina de piedra|rock|rocks|boulder|boulders|quarry"),
};

export const WEATHER_WORDS = {
  storm: words("tormenta|tormentas|tempestad|temporal|diluvio|huracan|storm|storms|thunderstorm|tempest|hurricane"),
  rain: words("llueva|llover|lluvia|lluvias|llovizna|garua|lloviendo|chaparron|rain|rains|raining|rainy|drizzle|shower"),
  snow: words("nieve|nevar|nevada|nevando|nieva|snow|snowing|snowy|blizzard"),
  fog: words("niebla|neblina|bruma|fog|foggy|mist|misty"),
  cloudy: words("nublado|nublada|nubes|nubarrones|encapotado|cloudy|clouds|overcast"),
  clear: words("despejado|despejada|despeja|despeje|soleado|soleada|sol radiante|sol|buen tiempo|cielo limpio|cielo despejado|clear|sunny|sunshine|clear sky|clear skies|good weather"),
};

export const SEASON_WORDS = {
  spring: words("primavera|spring|springtime"),
  summer: words("verano|summer|summertime"),
  autumn: words("otono|autumn|fall season"),
  winter: words("invierno|winter|wintertime"),
};

export const HOUR_WORDS = [
  [0, words("medianoche|midnight")],
  [12, words("mediodia|noon|midday")],
  [6.2, words("amanecer|amanezca|alba|aurora|madrugada|dawn|sunrise|daybreak")],
  [19.6, words("atardecer|atardezca|ocaso|crepusculo|puesta de sol|puesta del sol|dusk|sunset|twilight")],
  [22, words("de noche|la noche|anochezca|anochecer|noche|night|nighttime")],
  [9, words("de manana|la manana|morning")],
  [16, words("de tarde|la tarde|afternoon|evening")],
  [11, words("de dia|day|daytime|daylight")],
];

export const PLACE_WORDS = {
  center: words("plaza central|plaza|centro del pueblo|centro|medio del pueblo|medio del mapa|pueblo|aldea|town square|square|center|centre|town|village|middle"),
  lake: words("lago|laguna|orilla|costa|rio|agua|lake|shore|river|water|pond"),
  forest: words("bosque|bosques|monte|selva|arboleda|forest|woods"),
  hill: words("montana|montanas|colina|colinas|cerro|loma|cima|sierra|hill|hills|mountain|mountains"),
  beach: words("playa|arena|beach|sand"),
};

export const COMPASS_WORDS = {
  north: words("norte|north"),
  south: words("sur|south"),
  east: words("este del mapa|al este|el este|east"),
  west: words("oeste|west"),
};

export const NEED_WORDS = {
  food: words("hambre|hambrientos|hambriento|hambrienta|hambrientas|alimentacion|panza|saciedad|hunger|hungry|starving|food"),
  energy: words("energia|sueno|cansancio|cansado|cansada|cansados|cansadas|descanso|agotados|agotado|agotada|energy|tired|sleepy|rested|exhausted|rest"),
  social: words("soledad|solo|sola|solos|solas|compania|social|lonely|loneliness|company"),
  purpose: words("proposito|sentido|motivacion|aburrimiento|aburridos|aburrido|aburrida|motivado|motivada|motivados|purpose|motivation|bored|motivated"),
  mood: words("animo|humor|felicidad|felices|feliz|contento|contenta|contentos|contentas|alegres|alegre|alegria|tristeza|triste|tristes|deprimido|deprimida|deprimidos|moral|happy|happiness|joy|sad|sadness|mood|depressed|miserable|cheerful"),
};

export const WORK_WORDS = {
  eat: words("comer|coma|coman|come|comete|eat|eats"),
  sleep: words("dormir|duerma|duerman|duerme|dormi|descansar|descanse|descansen|acostarse|sleep|go to bed|nap"),
  farm: words("cultivar|cultive|cultiven|sembrar|siembre|siembren|cosechar|coseche|cosechen|trabajar la tierra|atender la granja|farm|harvest|sow|plow"),
  cook: words("cocinar|cocine|cocinen|cocina|cocina algo|cook|bake"),
  celebrate: words("celebrar|celebre|celebren|festejar|festeje|festejen|bailar|baile|bailen|fiesta|una fiesta|celebrate|party|dance"),
  defend: words("defender|defienda|defiendan|patrullar|patrulle|patrullen|proteger|proteja|protejan|vigilar|vigile|vigilen|montar guardia|pelear contra los lobos|defend|patrol|guard|protect"),
  pray: words("rezar|rece|recen|reza|orar|ore|oren|arrodillarse|pray|worship"),
  wander: words("pasear|pasee|paseen|caminar|camine|caminen|vagar|vague|explorar|explore|exploren|wander|walk around|roam"),
  relax: words("relajarse|relaje|se relaje|relajen|sentarse|se siente|descontracturar|relax|chill|take a break"),
};

export const GATHER_WORDS = {
  wood: words("cortar lena|corte lena|corten lena|cortar madera|corte madera|corten madera|juntar madera|junte madera|junten madera|juntar lena|junte lena|junten lena|buscar madera|busque madera|busquen madera|buscar lena|busque lena|traer madera|traiga madera|talar|tale|talen|hachar|hache|chop wood|cut wood|gather wood|collect wood|get wood|chop trees|chop some wood"),
  stone: words("picar piedra|pique piedra|piquen piedra|juntar piedra|juntar piedras|junte piedra|junte piedras|junten piedras|buscar piedra|buscar piedras|busque piedra|busque piedras|traer piedra|traiga piedra|minar|mine|minen|mine stone|gather stone|collect stone|get stone"),
  berries: words("juntar bayas|junte bayas|junten bayas|buscar bayas|busque bayas|busquen bayas|recolectar bayas|recolecte bayas|recolectar|recolecte|recolecten|juntar frutas|junte frutas|gather berries|pick berries|collect berries|forage"),
  fish: words("pescar|pesque|pesquen|go fishing|catch fish|fish for food|fishing|fish"),
  meat: words("cazar|cace|cacen|ir de caza|hunt|go hunting|hunting"),
};

export const ANIMAL_UNKNOWN = words("dragon|dragones|unicornio|unicornios|caballo|caballos|vaca|vacas|perro|perros|gato|gatos|elefante|elefantes|leon|leones|tigre|tigres|dinosaurio|dinosaurios|zombie|zombies|alien|aliens|cerdo|cerdos|chancho|chanchos|dragon|dragons|unicorn|unicorns|horse|horses|cow|cows|dog|dogs|cat|cats|elephant|elephants|lion|lions|tiger|tigers|dinosaur|dinosaurs|pig|pigs");

export const LAW_WORDS = {
  ban_hunting: words("cazar|caza|caceria|matar animales|hunting|hunt|killing animals"),
  protect_forest: words("talar|tala|cortar arboles|proteger el bosque|cuidar el bosque|bosque|deforestacion|logging|cutting trees|cut trees|protect the forest|forest"),
  ration_food: words("racionar|racionamiento|racion|raciones|ration|rationing|rations"),
  curfew: words("toque de queda|salir de noche|salir a la noche|sale de noche|sale a la noche|salen de noche|salgan a la noche|salga de noche|salgan de noche|salga a la noche|leaves home at night|goes out at night|de noche nadie|curfew|going out at night"),
  festival: words("festival|festivales|carnaval|feriado|holiday"),
  shared_labor: words("trabajo compartido|trabajo comunitario|trabajar juntos|trabajen juntos|ayudarse|compartir el trabajo|shared labor|work together|communal work|share the work"),
  welcome_strangers: words("forasteros|extranjeros|forastero|extranjero|extranos|inmigrantes|bienvenida|strangers|foreigners|newcomers|immigrants"),
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const compiled = new WeakMap();

function regexFor(list) {
  if (!compiled.has(list)) {
    const ordered = [...list].sort((a, b) => b.length - a.length).map(escapeRegex);
    compiled.set(list, `(?<![\\p{L}\\p{N}_])(?:${ordered.join("|")})(?![\\p{L}\\p{N}_])`);
  }
  return new RegExp(compiled.get(list), "gu");
}

export const hasWord = (list, text) => regexFor(list).test(text);

export function findWords(table, text) {
  const hits = [];
  const entries = Array.isArray(table) ? table : Object.entries(table);
  for (const [id, list] of entries) {
    if (!Array.isArray(list)) continue;
    for (const m of text.matchAll(regexFor(list))) hits.push({ id, index: m.index, end: m.index + m[0].length, word: m[0] });
  }
  hits.sort((a, b) => b.end - b.index - (a.end - a.index) || a.index - b.index);
  const kept = [];
  for (const h of hits) if (!kept.some((k) => h.index < k.end && k.index < h.end)) kept.push(h);
  return kept.sort((a, b) => a.index - b.index);
}

export const firstWord = (table, text) => findWords(table, text)[0]?.id ?? null;

export function toId(table, value) {
  const text = fold(value).trim();
  if (!text) return null;
  if (Object.hasOwn(table, text)) return text;
  return firstWord(table, text);
}

const DIGITS = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25,
  veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60,
  setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300,
  quinientos: 500, quinientas: 500, mil: 1000,
  zero: 0, a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
  twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000,
};
const VAGUE = [
  [6, words("media docena|half a dozen")],
  [12, words("una docena|docena|a dozen|dozen")],
  [2, words("un par|par|a couple|couple")],
  [3, words("unos pocos|unas pocas|pocos|pocas|a few|few")],
  [5, words("unos cuantos|unas cuantas|varios|varias|algunos|algunas|several|some")],
  [4, words("unos|unas")],
  [15, words("un monton|monton|montones|muchisimos|muchisimas|a lot|lots|tons|a bunch|bunch|loads")],
  [12, words("muchos|muchas|mucha|mucho|bastantes|bastante|many|plenty|lleno|llena")],
];

export const glueNumbers = (text) =>
  text
    .replace(/(treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa) y (un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)(?![a-z])/g, "$1_y_$2")
    .replace(/(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[ -](one|two|three|four|five|six|seven|eight|nine)(?![a-z])/g, "$1_$2")
    .replace(/(two|three|four|five|six|seven|eight|nine|a|one) hundred(?![a-z])/g, "$1_hundred");

function numberFromToken(token) {
  if (/^\d+([.,]\d+)?$/.test(token)) return Number(token.replace(",", "."));
  if (token.includes("_hundred")) return DIGITS[token.split("_")[0]] * 100;
  const parts = token.split("_").filter((p) => p !== "y");
  const values = parts.map((p) => DIGITS[p]);
  if (values.some((v) => v === undefined)) return null;
  return values.reduce((s, v) => s + v, 0);
}

export function findNumbers(text) {
  const found = [];
  for (const [value, list] of VAGUE) {
    for (const m of text.matchAll(regexFor(list))) {
      const end = m.index + m[0].length;
      if (!found.some((f) => m.index < f.end && f.index < end)) found.push({ value, index: m.index, end, vague: true });
    }
  }
  for (const m of text.matchAll(/\d+(?:[.,]\d+)?|[\p{L}_]+/gu)) {
    const value = numberFromToken(m[0]);
    if (value === null) continue;
    const end = m.index + m[0].length;
    if (found.some((f) => m.index < f.end && f.index < end)) continue;
    found.push({ value, index: m.index, end, article: /^(un|una|uno|a|an|one)$/.test(m[0]) });
  }
  return found.sort((a, b) => a.index - b.index);
}

export function numberBefore(text, index, maxGap = 14) {
  const near = findNumbers(text.slice(0, index)).filter((n) => index - n.end <= maxGap);
  return near.length ? near[near.length - 1].value : null;
}

export const isPlural = (word) => /s$|wolves|sheep|deer|jauria|rebano|arboleda|bosque|forest|woods|gente|people/.test(word);
