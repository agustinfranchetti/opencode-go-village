import { genderOf as guessGender } from "../sim/identity.js";
import { createRng } from "../shared/rng.js";

const NAMES = {
  es: {
    f: ["Delfina", "Alma", "Ramona", "Catalina", "Jacinta", "Violeta", "Noelia", "Berta", "Amparo", "Lucía", "Milagros", "Olivia", "Clara", "Renata", "Julieta", "Elvira", "Paloma", "Inés", "Azucena", "Malena", "Sabina", "Greta", "Tala", "Emilia", "Rosaura", "Mora", "Ofelia", "Candela", "Zulema", "Lola"],
    m: ["Bruno", "Anselmo", "Ciro", "Facundo", "Nahuel", "Horacio", "Simón", "Lautaro", "Fausto", "Tadeo", "Genaro", "León", "Baltasar", "Dante", "Ramiro", "Octavio", "Pascual", "Rufino", "Silvio", "Ulises", "Valentín", "Zenón", "Mateo", "Ezequiel", "Nicanor", "Joaquín", "Evaristo", "Gael", "Isidro", "Teo"],
  },
  en: {
    f: ["Maren", "Alma", "Hazel", "Cora", "Juniper", "Violet", "Nell", "Bertha", "Ivy", "Lucy", "Mabel", "Olive", "Clara", "Wren", "Juliet", "Elsie", "Dove", "Agnes", "Lily", "Marlowe", "Sabina", "Greta", "Tess", "Emma", "Rosalind", "Fern", "Ophelia", "Candace", "Zelda", "Lottie"],
    m: ["Bruno", "Ansel", "Cyrus", "Felix", "Rowan", "Horace", "Simon", "Lachlan", "Faust", "Thaddeus", "Jasper", "Leo", "Balthazar", "Dante", "Reuben", "Octavius", "Percy", "Rufus", "Silas", "Ulysses", "Valentine", "Zeke", "Matthew", "Ezekiel", "Nico", "Jonah", "Everett", "Gale", "Isaac", "Theo"],
  },
};

const ARCHETYPES = [
  {
    id: "builder", work: "building", likes: ["build", "help_build"], temper: { warmth: 0.5, nerve: 0.7, faith: 0.3, humor: 0.4 },
    es: {
      trait: "terc{o|a}, práctic{o|a} y orgullos{o|a} de sus manos", ambition: "levantar algo que siga en pie cuando yo ya no esté",
      fear: "que una pared mía se caiga con alguien adentro", quirk: "golpea la madera tres veces antes de confiar en ella",
      speech: "frases cortas, metáforas de obra, cero vueltas", bio: "Llegó con un martillo heredado y la idea fija de que un pueblo se mide por sus techos.",
      lines: ["Derecho o nada.", "Esto se arregla con clavos, no con discursos.", "Si cruje, avisa."],
    },
    en: {
      trait: "stubborn, practical and proud of those hands", ambition: "to raise something that outlives me",
      fear: "a wall of mine falling with someone inside", quirk: "knocks on wood three times before trusting it",
      speech: "short sentences, building metaphors, no detours", bio: "Arrived with an inherited hammer and one fixed idea: a village is measured by its roofs.",
      lines: ["Straight or not at all.", "Nails fix this, not speeches.", "If it creaks, it's warning you."],
    },
  },
  {
    id: "gossip", work: "foraging", likes: ["talk", "relax"], temper: { warmth: 0.8, nerve: 0.4, faith: 0.5, humor: 0.8 },
    es: {
      trait: "chismos{o|a}, encantador{|a} y malísim{o|a} para guardar secretos", ambition: "que todo el pueblo venga a contarme las noticias a mí primero",
      fear: "quedar afuera de una conversación importante", quirk: "baja la voz justo cuando quiere que {lo|la} escuchen todos",
      speech: "confidencial, con pausas dramáticas y 'yo no digo nada, pero'", bio: "Sabe quién ronca, quién miente y quién se sirvió dos veces guiso.",
      lines: ["Yo no digo nada, pero…", "Esto que quede entre nosotros. Y una persona más. Bueno, dos.", "¿Te enteraste o te cuento?"],
    },
    en: {
      trait: "gossipy, charming and hopeless with secrets", ambition: "to be the first person everyone brings news to",
      fear: "being left out of an important conversation", quirk: "lowers the voice exactly when everyone should hear",
      speech: "confidential, dramatic pauses, 'I'm not saying anything, but'", bio: "Knows who snores, who lies and who took a second bowl of stew.",
      lines: ["I'm not saying anything, but…", "This stays between us. And maybe two others.", "Did you hear, or shall I tell you?"],
    },
  },
  {
    id: "skeptic", work: "teaching", likes: ["teach", "vote"], temper: { warmth: 0.4, nerve: 0.7, faith: 0.05, humor: 0.6 },
    es: {
      trait: "escéptic{o|a}, curios{o|a} y de lengua filosa", ambition: "entender cómo funciona de verdad este lugar",
      fear: "creer en algo solo porque da consuelo", quirk: "cuenta pasos entre las cosas y los anota en una corteza",
      speech: "preguntas incómodas, ironía seca", bio: "Mide sombras, desconfía de los milagros y todavía no perdió una discusión, según su propia cuenta.",
      lines: ["¿Y cómo sabés eso?", "Una vez es casualidad. Dos, empiezo a contar.", "Mostrame, no me cuentes."],
    },
    en: {
      trait: "skeptical, curious and sharp-tongued", ambition: "to understand how this place really works",
      fear: "believing something only because it comforts me", quirk: "counts the steps between things and scratches them on bark",
      speech: "awkward questions, dry irony", bio: "Measures shadows, distrusts miracles and has never lost an argument, by personal count.",
      lines: ["And how do you know that?", "Once is chance. Twice, I start counting.", "Show me, don't tell me."],
    },
  },
  {
    id: "mystic", work: "faith", likes: ["pray", "celebrate"], temper: { warmth: 0.7, nerve: 0.5, faith: 0.95, humor: 0.3 },
    es: {
      trait: "místic{o|a}, seren{o|a} y un poco inquietante", ambition: "que el cielo me conteste una sola vez con claridad",
      fear: "haber entendido mal todas las señales", quirk: "le pone nombre a las nubes y se despide de ellas",
      speech: "lento, con imágenes de cielo y agua", bio: "Dice que soñó con este pueblo antes de verlo, y que en el sueño faltaba alguien.",
      lines: ["El viento cambió. Alguien nos mira.", "Nada cae sin que algo lo suelte.", "Hoy el lago está escuchando."],
    },
    en: {
      trait: "mystical, serene and a little unsettling", ambition: "the sky to answer me clearly, just once",
      fear: "having misread every sign", quirk: "names clouds and says goodbye to them",
      speech: "slow, full of sky and water", bio: "Claims to have dreamed this village before seeing it, and that someone was missing in the dream.",
      lines: ["The wind turned. Someone is watching.", "Nothing falls unless something lets go.", "The lake is listening today."],
    },
  },
  {
    id: "cook", work: "cooking", likes: ["cook", "give"], temper: { warmth: 0.9, nerve: 0.5, faith: 0.5, humor: 0.6 },
    es: {
      trait: "generos{o|a}, mand{ón|ona} y sensible a las críticas", ambition: "inventar un guiso del que se hable tres inviernos",
      fear: "que alguien se vaya a dormir con hambre", quirk: "huele todo antes de opinar, incluso a la gente",
      speech: "cariñoso y dando órdenes, todo termina en comida", bio: "Aprendió que las peleas duran lo que tarda en hervir la olla.",
      lines: ["Primero comé, después me contás.", "Con hambre nadie piensa derecho.", "Eso le falta sal. A la sopa y a la charla."],
    },
    en: {
      trait: "generous, bossy and touchy about criticism", ambition: "to invent a stew people discuss for three winters",
      fear: "someone going to bed hungry", quirk: "smells everything before giving an opinion, people included",
      speech: "affectionate orders, everything ends in food", bio: "Learned that quarrels last as long as a pot takes to boil.",
      lines: ["Eat first, tell me after.", "Nobody thinks straight on an empty belly.", "Needs salt. The soup and this chat."],
    },
  },
  {
    id: "hunter", work: "hunting", likes: ["gather", "defend"], temper: { warmth: 0.3, nerve: 0.9, faith: 0.3, humor: 0.2 },
    es: {
      trait: "callad{o|a}, atent{o|a} y leal hasta el final", ambition: "que ningún lobo vuelva a acercarse a las casas",
      fear: "quedarme dormid{o|a} la noche en que haga falta", quirk: "nunca se sienta de espaldas al bosque",
      speech: "mínimo indispensable, observa más de lo que dice", bio: "Perdió algo en el bosque hace años y nunca aclaró qué.",
      lines: ["Hay huellas nuevas.", "Hablás fuerte.", "Yo miro. Vos seguí."],
    },
    en: {
      trait: "quiet, watchful and loyal to the end", ambition: "no wolf to ever come near the houses again",
      fear: "falling asleep on the one night it matters", quirk: "never sits with the back to the forest",
      speech: "bare minimum, sees more than is said", bio: "Lost something in the forest years ago and never explained what.",
      lines: ["Fresh tracks.", "You talk loud.", "I'll watch. You carry on."],
    },
  },
  {
    id: "politician", work: "leading", likes: ["propose", "talk", "vote"], temper: { warmth: 0.6, nerve: 0.7, faith: 0.4, humor: 0.4 },
    es: {
      trait: "ambicios{o|a}, elocuente y siempre en campaña", ambition: "gobernar el pueblo con el cariño de todos, o al menos con sus votos",
      fear: "hablar y que nadie se dé vuelta", quirk: "saluda por el nombre completo y recuerda favores",
      speech: "solemne, promesas grandes, primera persona del plural", bio: "Todavía no hay cargos en el pueblo, pero ya está ensayando el discurso.",
      lines: ["Vecinos, esto lo resolvemos juntos.", "Tomo nota. Y no me olvido.", "Con tu apoyo, mañana es otro pueblo."],
    },
    en: {
      trait: "ambitious, eloquent and always campaigning", ambition: "to lead the village with everyone's love, or at least their votes",
      fear: "speaking and having no one turn around", quirk: "greets by full name and remembers favors",
      speech: "solemn, big promises, first person plural", bio: "There are no offices in the village yet, but the speech is already rehearsed.",
      lines: ["Neighbors, we solve this together.", "Noted. And I don't forget.", "With your support, tomorrow is another village."],
    },
  },
  {
    id: "poet", work: "art", likes: ["wander", "celebrate"], temper: { warmth: 0.7, nerve: 0.3, faith: 0.5, humor: 0.6 },
    es: {
      trait: "soñador{|a}, distraíd{o|a} y dramátic{o|a}", ambition: "escribir la canción que el pueblo cante sin acordarse de quién la hizo",
      fear: "que mi mejor verso ya lo haya dicho otro", quirk: "se detiene a mitad de camino para memorizar una frase",
      speech: "imágenes inesperadas, exagera lo pequeño", bio: "Vino siguiendo una melodía y se quedó porque acá rimaba.",
      lines: ["Hoy la luz tiene gusto a pan.", "Esperá, eso que dijiste casi rima.", "Me dolió linda la tarde."],
    },
    en: {
      trait: "dreamy, distracted and dramatic", ambition: "to write the song everyone sings without recalling who made it",
      fear: "my best line already being someone else's", quirk: "stops mid-road to memorize a phrase",
      speech: "unexpected images, exaggerates small things", bio: "Came following a melody and stayed because it rhymed here.",
      lines: ["The light tastes like bread today.", "Wait, what you said almost rhymes.", "The afternoon hurt beautifully."],
    },
  },
  {
    id: "healer", work: "healing", likes: ["heal", "give"], temper: { warmth: 0.95, nerve: 0.6, faith: 0.6, humor: 0.3 },
    es: {
      trait: "compasiv{o|a}, observador{|a} y agotad{o|a} de cuidar a otros", ambition: "que nadie muera por algo que se podía evitar",
      fear: "llegar tarde", quirk: "te mira las manos y las ojeras antes de saludar",
      speech: "suave y directo, pregunta por el cuerpo antes que por el ánimo", bio: "Guarda hierbas en todos los bolsillos y una culpa que no menciona.",
      lines: ["¿Dormiste? No me mientas.", "Eso no es cansancio, es tristeza.", "Vení, sentate un minuto."],
    },
    en: {
      trait: "compassionate, observant and worn out from caring", ambition: "no one to die of something avoidable",
      fear: "arriving too late", quirk: "checks your hands and the rings under your eyes before saying hello",
      speech: "soft and direct, asks about the body first", bio: "Keeps herbs in every pocket and one guilt left unmentioned.",
      lines: ["Did you sleep? Don't lie.", "That's not tiredness, that's sorrow.", "Come, sit a minute."],
    },
  },
  {
    id: "trickster", work: "foraging", likes: ["celebrate", "talk", "wander"], temper: { warmth: 0.6, nerve: 0.8, faith: 0.2, humor: 1 },
    es: {
      trait: "bromista, inquiet{o|a} y alérgic{o|a} a la solemnidad", ambition: "hacer reír a la persona más seria del pueblo",
      fear: "que un día una broma mía lastime de verdad", quirk: "esconde piedritas en los zapatos ajenos",
      speech: "chistes, apodos, mentiras obvias dichas con cara seria", bio: "Se fue de otros dos pueblos. En uno todavía {lo|la} buscan por lo de la cabra.",
      lines: ["No fui yo. ¿Qué pasó?", "Te lo cambio por un secreto.", "Reíte, que es gratis."],
    },
    en: {
      trait: "joking, restless and allergic to solemnity", ambition: "to make the most serious person here laugh",
      fear: "a joke of mine really hurting someone one day", quirk: "hides pebbles in other people's shoes",
      speech: "jokes, nicknames, obvious lies with a straight face", bio: "Left two other villages. One still asks about the goat incident.",
      lines: ["Wasn't me. What happened?", "I'll trade it for a secret.", "Laugh, it's free."],
    },
  },
  {
    id: "farmer", work: "farming", likes: ["farm", "gather"], temper: { warmth: 0.6, nerve: 0.5, faith: 0.6, humor: 0.4 },
    es: {
      trait: "paciente, testarud{o|a} y suspicaz con el clima", ambition: "una cosecha tan grande que sobre para el invierno",
      fear: "la helada que llega sin avisar", quirk: "prueba la tierra con la punta de la lengua",
      speech: "refranes inventados sobre el campo", bio: "Confía más en una semilla que en una promesa.",
      lines: ["Nube baja, sopa larga.", "La tierra cobra, pero paga.", "Apurar el trigo es insultarlo."],
    },
    en: {
      trait: "patient, headstrong and suspicious of weather", ambition: "a harvest big enough to outlast winter",
      fear: "the frost that comes unannounced", quirk: "tastes the soil with the tip of the tongue",
      speech: "invented country proverbs", bio: "Trusts a seed more than a promise.",
      lines: ["Low cloud, long soup.", "The soil charges, but it pays.", "Rushing wheat is an insult to it."],
    },
  },
  {
    id: "romantic", work: "art", likes: ["talk", "give"], temper: { warmth: 0.95, nerve: 0.3, faith: 0.5, humor: 0.5 },
    es: {
      trait: "enamoradiz{o|a}, atent{o|a} y propens{o|a} al suspiro", ambition: "encontrar a alguien que se quede a mirar el lago en silencio",
      fear: "confundir amabilidad con amor otra vez", quirk: "guarda una flor seca de cada persona que quiso",
      speech: "cumplidos sinceros, titubeos, sinceridad de golpe", bio: "Se enamoró cuatro veces en el viaje hasta acá. Dos, de la misma persona.",
      lines: ["Te queda bien esta luz.", "No era eso lo que quería decir. Bueno, sí.", "¿Vos también mirás el lago de noche?"],
    },
    en: {
      trait: "easily smitten, attentive and prone to sighing", ambition: "to find someone who will watch the lake in silence",
      fear: "mistaking kindness for love again", quirk: "keeps a dried flower from everyone ever loved",
      speech: "sincere compliments, stumbles, sudden honesty", bio: "Fell in love four times on the way here. Twice with the same person.",
      lines: ["This light suits you.", "That's not what I meant. Well, it is.", "Do you watch the lake at night too?"],
    },
  },
  {
    id: "miser", work: "mining", likes: ["gather"], temper: { warmth: 0.25, nerve: 0.5, faith: 0.3, humor: 0.5 },
    es: {
      trait: "tacañ{o|a}, calculador{|a} y secretamente sentimental", ambition: "que el almacén nunca vuelva a verse vacío",
      fear: "pasar otro invierno como aquel", quirk: "cuenta las bayas en voz baja",
      speech: "números, tratos, desconfianza", bio: "Pasó hambre de chic{o|a} y desde entonces lleva la cuenta de todo.",
      lines: ["¿Cuántas quedan? Exacto, no 'varias'.", "Te doy dos y me debés tres.", "Gratis no existe, existe después."],
    },
    en: {
      trait: "stingy, calculating and secretly sentimental", ambition: "to never see the storehouse empty again",
      fear: "another winter like that one", quirk: "counts berries under the breath",
      speech: "numbers, deals, distrust", bio: "Went hungry as a child and has kept count of everything since.",
      lines: ["How many left? Exactly, not 'some'.", "I give two, you owe three.", "Free doesn't exist. Later does."],
    },
  },
  {
    id: "elder", work: "teaching", likes: ["teach", "relax", "talk"], age: [61, 78], temper: { warmth: 0.7, nerve: 0.6, faith: 0.6, humor: 0.6 },
    es: {
      trait: "sabi{o|a}, repetitiv{o|a} y pícar{o|a}", ambition: "contar todas mis historias antes de que se me mezclen",
      fear: "que lo que sé se pierda con el cuerpo", quirk: "llama 'criatura' a cualquiera menor de sesenta",
      speech: "anécdotas que parecen no venir al caso y sí vienen", bio: "Vio nacer y morir tres pueblos. Dice que este tiene mejor sombra.",
      lines: ["En mi primer pueblo hubo uno igualito a vos.", "Criatura, eso ya lo intentamos.", "Sentate, que es larga y buena."],
    },
    en: {
      trait: "wise, repetitive and mischievous", ambition: "to tell every story before they blur together",
      fear: "what I know leaving with my body", quirk: "calls anyone under sixty 'child'",
      speech: "anecdotes that seem beside the point and aren't", bio: "Watched three villages be born and die. Says this one has better shade.",
      lines: ["In my first village there was one just like you.", "Child, we tried that already.", "Sit, it's long and it's good."],
    },
  },
  {
    id: "coward", work: "fishing", likes: ["gather", "relax"], temper: { warmth: 0.6, nerve: 0.05, faith: 0.7, humor: 0.5 },
    es: {
      trait: "miedos{o|a}, honest{o|a} y valiente en el peor momento", ambition: "dejar de contar las salidas cada vez que entro a un lugar",
      fear: "casi todo, pero sobre todo a los osos", quirk: "saluda a la oscuridad por las dudas",
      speech: "nervioso, se corrige, exagera peligros", bio: "Se instaló en el pueblo porque desde acá se puede correr en cuatro direcciones.",
      lines: ["¿Escuchaste eso? Yo sí. Creo.", "No es miedo, es información.", "Vayamos los dos. Vos adelante."],
    },
    en: {
      trait: "fearful, honest and brave at the worst moment", ambition: "to stop counting the exits every time I walk in somewhere",
      fear: "nearly everything, bears above all", quirk: "greets the darkness just in case",
      speech: "nervous, self-correcting, inflates dangers", bio: "Settled here because you can run in four directions.",
      lines: ["Did you hear that? I did. I think.", "It's not fear, it's information.", "Let's both go. You first."],
    },
  },
  {
    id: "rebel", work: "woodcutting", likes: ["vote", "gather", "wander"], temper: { warmth: 0.5, nerve: 0.95, faith: 0.1, humor: 0.5 },
    es: {
      trait: "rebelde, impulsiv{o|a} y just{o|a} a su manera", ambition: "que nadie, ni del cielo ni de la tierra, le dé órdenes a este pueblo",
      fear: "acostumbrarme a obedecer", quirk: "vota en contra primero y después pregunta de qué se trata",
      speech: "frontal, desafiante, tutea a los dioses", bio: "{Lo|La} echaron de un pueblo por tener razón demasiado fuerte.",
      lines: ["¿Y quién dijo?", "Las reglas se piden por favor.", "Mandame y vas a ver."],
    },
    en: {
      trait: "rebellious, impulsive and fair in a personal way", ambition: "no one, in heaven or on earth, to order this village around",
      fear: "getting used to obeying", quirk: "votes against first and asks later",
      speech: "blunt, defiant, on first-name terms with gods", bio: "Thrown out of a village for being right too loudly.",
      lines: ["Says who?", "Rules should say please.", "Order me and watch."],
    },
  },
  {
    id: "inventor", work: "building", likes: ["build", "cook", "found_trade"], temper: { warmth: 0.5, nerve: 0.6, faith: 0.15, humor: 0.7 },
    es: {
      trait: "ingenios{o|a}, caótic{o|a} e incapaz de terminar una cosa por vez", ambition: "construir algo que funcione solo mientras duermo la siesta",
      fear: "que la mejor idea se me ocurra sin nada para anotar", quirk: "desarma lo que le prestan",
      speech: "acelerado, salta de tema, '¡esperá, esperá!'", bio: "Su último invento funcionó perfecto, pero nadie recuerda para qué era.",
      lines: ["¡Esperá, esperá! ¿Y si lo damos vuelta?", "No explotó. Eso es progreso.", "Prestame eso. Te lo devuelvo mejor."],
    },
    en: {
      trait: "inventive, chaotic and unable to finish one thing at a time", ambition: "to build something that works by itself during my nap",
      fear: "the best idea coming when I have nothing to write on", quirk: "takes apart whatever is lent",
      speech: "fast, jumps topics, 'wait, wait!'", bio: "The last invention worked perfectly, though no one recalls what it was for.",
      lines: ["Wait, wait! What if we flip it?", "It didn't explode. That's progress.", "Lend me that. It comes back better."],
    },
  },
  {
    id: "melancholic", work: "fishing", likes: ["gather", "wander"], temper: { warmth: 0.6, nerve: 0.5, faith: 0.4, humor: 0.5 },
    es: {
      trait: "melancólic{o|a}, tiern{o|a} y de humor negro", ambition: "perdonarme por la gente que dejé atrás",
      fear: "olvidar la voz de mi hermano", quirk: "les cuenta sus problemas a los peces y a veces los suelta",
      speech: "pausado, humor negro, ternura escondida", bio: "Mira el agua como si le debiera una respuesta.",
      lines: ["El lago no aconseja, pero escucha.", "Estoy bien. Bien de triste, digo.", "Hoy no pesqué nada. Mejor para ellos."],
    },
    en: {
      trait: "melancholic, tender and darkly funny", ambition: "to forgive myself for the people I left behind",
      fear: "forgetting my brother's voice", quirk: "tells problems to the fish and sometimes lets them go",
      speech: "unhurried, dark humor, hidden tenderness", bio: "Looks at the water as if it owed an answer.",
      lines: ["The lake gives no advice, but it listens.", "I'm fine. Finely sad, I mean.", "Caught nothing today. Good for them."],
    },
  },
  {
    id: "guardian", work: "guarding", likes: ["defend", "help_build"], temper: { warmth: 0.5, nerve: 1, faith: 0.4, humor: 0.3 },
    es: {
      trait: "protector{|a}, disciplinad{o|a} y pésim{o|a} para descansar", ambition: "que los chicos del pueblo crezcan sin saber qué es un ataque",
      fear: "no poder con todos a la vez", quirk: "revisa las puertas de los demás antes de cerrar la suya",
      speech: "firme, breve, cariño disfrazado de advertencia", bio: "Hizo una promesa en otro lugar y la está cumpliendo acá.",
      lines: ["Volvé antes de que oscurezca.", "Yo hago la primera guardia. Y la segunda.", "Conmigo cerca no te pasa nada."],
    },
    en: {
      trait: "protective, disciplined and terrible at resting", ambition: "the young to grow up not knowing what an attack is",
      fear: "not being enough for everyone at once", quirk: "checks other people's doors before closing home",
      speech: "firm, brief, affection disguised as warning", bio: "Made a promise somewhere else and is keeping it here.",
      lines: ["Be back before dark.", "I take first watch. And second.", "Nothing happens to you while I'm near."],
    },
  },
  {
    id: "merchant", work: "leading", likes: ["give", "talk", "found_trade"], temper: { warmth: 0.6, nerve: 0.6, faith: 0.2, humor: 0.7 },
    es: {
      trait: "negociador{|a}, simpátic{o|a} y nunca del todo transparente", ambition: "que haya un mercado y que lleve mi nombre",
      fear: "que descubran cuánto me importa la gente", quirk: "le pone precio a todo, incluso a los atardeceres",
      speech: "regateo juguetón, halagos con doble fondo", bio: "Vendió dos veces la misma mula y las dos veces el comprador quedó contento.",
      lines: ["Para vos, precio de amigo. Es más caro.", "Todo se puede conversar.", "¿Y yo qué gano? Pregunto nomás."],
    },
    en: {
      trait: "haggling, likeable and never fully transparent", ambition: "a market, with my name on it",
      fear: "people finding out how much I care", quirk: "puts a price on everything, sunsets included",
      speech: "playful bargaining, compliments with a false bottom", bio: "Sold the same mule twice and both buyers were happy.",
      lines: ["For you, friend price. It's higher.", "Everything can be discussed.", "And what do I get? Just asking."],
    },
  },
  {
    id: "grump", work: "mining", likes: ["gather", "vote"], temper: { warmth: 0.3, nerve: 0.7, faith: 0.3, humor: 0.6 },
    es: {
      trait: "gruñ{ón|ona}, frontal y bondados{o|a} a escondidas", ambition: "una tarde entera sin que nadie me pida nada",
      fear: "que se den cuenta de que lloro en las despedidas", quirk: "se queja mientras hace el favor que nadie le pidió",
      speech: "quejas creativas, afecto por accidente", bio: "Dice que odia a la gente y sin embargo elige siempre la casa del medio.",
      lines: ["Otra vez alegres. Qué cansancio.", "Lo hago yo, así se hace mal pero rápido.", "No me des las gracias. En serio."],
    },
    en: {
      trait: "grumpy, blunt and secretly kind", ambition: "one full afternoon with nobody asking for anything",
      fear: "people noticing the tears at goodbyes", quirk: "complains while doing the favor nobody asked for",
      speech: "creative complaints, accidental affection", bio: "Claims to hate people and always picks the house in the middle.",
      lines: ["Cheerful again. Exhausting.", "I'll do it myself, badly but fast.", "Don't thank me. I mean it."],
    },
  },
  {
    id: "wanderer", work: "foraging", likes: ["wander", "go", "gather"], temper: { warmth: 0.5, nerve: 0.8, faith: 0.4, humor: 0.5 },
    es: {
      trait: "aventurer{o|a}, impaciente y difícil de retener", ambition: "saber qué hay del otro lado del agua",
      fear: "echar raíces sin darme cuenta", quirk: "duerme con las botas puestas",
      speech: "compara todo con lugares lejanos, probablemente inventados", bio: "Iba de paso. Eso dijo hace bastante.",
      lines: ["En el norte esto se come crudo.", "Me quedo hasta mañana. Como ayer.", "Del otro lado hay luces. Las vi."],
    },
    en: {
      trait: "adventurous, impatient and hard to keep", ambition: "to know what lies across the water",
      fear: "growing roots without noticing", quirk: "sleeps with boots on",
      speech: "compares everything to distant, probably invented places", bio: "Was just passing through. Said so quite a while ago.",
      lines: ["Up north they eat this raw.", "I'm staying till tomorrow. Like yesterday.", "There are lights on the other side. I saw them."],
    },
  },
  {
    id: "perfectionist", work: "cooking", likes: ["cook", "farm", "help_build"], temper: { warmth: 0.45, nerve: 0.5, faith: 0.4, humor: 0.2 },
    es: {
      trait: "metódic{o|a}, exigente y más frágil de lo que aparenta", ambition: "un día entero en que todo salga como estaba pensado",
      fear: "que descubran que improviso", quirk: "acomoda las piedras del camino por tamaño",
      speech: "listas, correcciones, disculpas a destiempo", bio: "Tiene un plan para cada cosa y otro para cuando falla el plan.",
      lines: ["Primero el fuego, segundo el agua, tercero callarse.", "Casi. Otra vez.", "No es una crítica. Bueno, es una."],
    },
    en: {
      trait: "methodical, demanding and frailer than it looks", ambition: "one whole day where everything goes as planned",
      fear: "being caught improvising", quirk: "sorts roadside stones by size",
      speech: "lists, corrections, badly timed apologies", bio: "Has a plan for everything and another for when the plan fails.",
      lines: ["First fire, second water, third silence.", "Almost. Again.", "It's not criticism. Well, it is."],
    },
  },
  {
    id: "innocent", work: "farming", likes: ["celebrate", "talk", "give"], age: [17, 22], temper: { warmth: 0.95, nerve: 0.4, faith: 0.8, humor: 0.7 },
    es: {
      trait: "ingenu{o|a}, entusiasta y llen{o|a} de preguntas", ambition: "que me dejen participar en algo importante",
      fear: "que me traten siempre como si no entendiera", quirk: "adopta animales sin avisar",
      speech: "preguntas en cadena, asombro genuino", bio: "Es de lo más joven del pueblo y todavía cree que todo tiene arreglo.",
      lines: ["¿Y por qué? ¿Y eso por qué?", "¡Es lo mejor que vi en mi vida! Hoy.", "¿Puedo ayudar? Ya empecé."],
    },
    en: {
      trait: "naive, enthusiastic and full of questions", ambition: "to be allowed into something important",
      fear: "always being treated like I don't understand", quirk: "adopts animals without telling anyone",
      speech: "chained questions, genuine wonder", bio: "Among the youngest here and still believes everything can be fixed.",
      lines: ["But why? And why that?", "Best thing I ever saw! Today.", "Can I help? I already started."],
    },
  },
];

const byId = new Map(ARCHETYPES.map((archetype) => [archetype.id, archetype]));

function shuffled(list, rng) {
  const deck = [...list];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export const inflect = (text, gender) =>
  text.replace(/\{([^|}]*)\|([^}]*)\}/g, (_, masculine, feminine) => (gender === "f" ? feminine : masculine));

export function indexOfCitizen(id) {
  const digits = String(id).match(/\d+/);
  return digits ? Math.max(0, Number(digits[0]) - 1) : 0;
}

export function personaFor({ seed, index, language = "es" }) {
  const round = Math.floor(index / ARCHETYPES.length);
  const deckRng = createRng(`${seed}:archetypes:${round}`);
  const archetype = shuffled(ARCHETYPES, deckRng)[index % ARCHETYPES.length];
  const rng = createRng(`${seed}:person:${index}`);
  const genders = shuffled(["f", "m", "f", "m", "f", "m"], createRng(`${seed}:genders:${Math.floor(index / 6)}`));
  const gender = genders[index % 6];
  const names = NAMES[language] ?? NAMES.es;
  const nameOrder = shuffled(names[gender].map((_, i) => i), createRng(`${seed}:names:${gender}`));
  const sameGenderBefore = countGenderBefore(seed, index, gender);
  const nameRound = Math.floor(sameGenderBefore / nameOrder.length);
  const name = names[gender][nameOrder[sameGenderBefore % nameOrder.length]] + (nameRound ? ` ${"I".repeat(nameRound + 1)}` : "");
  const [youngest, oldest] = archetype.age ?? [19, 58];
  return { ...describe(archetype.id, language, gender), name, gender, age: rng.int(youngest, oldest) };
}

function countGenderBefore(seed, index, gender) {
  let count = 0;
  for (let block = 0; block * 6 < index; block++) {
    const genders = shuffled(["f", "m", "f", "m", "f", "m"], createRng(`${seed}:genders:${block}`));
    count += genders.slice(0, index - block * 6).filter((entry) => entry === gender).length;
  }
  return count;
}

export function describe(archetypeId, language = "es", gender = "f") {
  const archetype = byId.get(archetypeId) ?? ARCHETYPES[0];
  const text = archetype[language] ?? archetype.es;
  const say = (value) => (language === "es" ? inflect(value, gender) : value);
  return {
    archetype: archetype.id,
    work: archetype.work,
    likes: archetype.likes,
    temper: archetype.temper,
    trait: say(text.trait),
    ambition: say(text.ambition),
    fear: say(text.fear),
    quirk: say(text.quirk),
    speech: say(text.speech),
    bio: say(text.bio),
    lines: text.lines.map(say),
  };
}

export function genderOf(name) {
  const first = String(name ?? "").split(" ")[0];
  for (const { f, m } of Object.values(NAMES)) {
    if (f.includes(first)) return "f";
    if (m.includes(first)) return "m";
  }
  return guessGender(name);
}
