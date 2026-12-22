const CHAT = {
  es: {
    greet: {
      open: ["¡{b}! Qué bueno verte por acá.", "Buenas, {b}. ¿Cómo va el día?", "¡Ey, {b}! Justo pensaba en ti."],
      reply: ["Aquí andamos, {a}. ¿Y tú?", "Mejor ahora que hay con quién hablar.", "Con mil cosas, pero bien."],
      close: ["Nos vemos en la fogata.", "Bueno, sigo con lo mío. ¡Cuídate!", "Pasa por casa cuando quieras."],
    },
    hunger: {
      open: ["Queda poca comida en el almacén, {b}.", "¿Viste el almacén? Está casi vacío."],
      reply: ["Lo vi. Mañana salgo temprano por bayas.", "Si cada quien trae algo, alcanzamos.", "En el lago todavía hay peces. Vamos."],
      close: ["Nadie va a pasar hambre mientras yo pueda moverme.", "Trato hecho. Manos a la obra."],
    },
    plenty: {
      open: ["Hacía mucho que no veía el almacén tan lleno.", "Con lo que juntamos podríamos hacer un banquete."],
      reply: ["Nos lo ganamos trabajando.", "Propongo guiso para todos.", "Mejor guardar un poco. El invierno no avisa."],
      close: ["Da gusto vivir así.", "Esta noche brindo por eso."],
    },
    winter: {
      open: ["Se siente el invierno en los huesos.", "Con este frío la tierra no da nada."],
      reply: ["Por eso guardamos trigo en otoño.", "Acércate al fuego, que alcanza para los dos.", "Falta menos para la primavera."],
      close: ["Juntos se pasa mejor.", "Abrígate bien, {b}."],
    },
    rain: {
      open: ["¡Qué manera de llover!", "Esta lluvia les viene bien a los cultivos."],
      reply: ["Me encanta el olor de la tierra mojada.", "Yo solo pienso en mis botas.", "Si sigue así, el lago nos entra en casa."],
      close: ["Me voy a poner bajo techo.", "Que al menos llene el pozo."],
    },
    work: {
      open: ["Hoy me duelen los brazos de tanto trabajar.", "¿En qué andas hoy, {b}?", "Si me das una mano, terminamos antes."],
      reply: ["El trabajo pesa menos con compañía.", "Tú haces que parezca fácil.", "Cuenta conmigo."],
      close: ["Mañana seguimos.", "Al final del día, esto es nuestro."],
    },
    building: {
      open: ["¿Viste cómo avanza la obra? {building} va a quedar hermoso.", "Cada día este lugar se parece más a un pueblo."],
      reply: ["Falta madera, pero vamos bien.", "Yo puse un par de clavos. Se nota, ¿no?", "Cuando esté listo hay que celebrarlo."],
      close: ["Nuestros nietos van a hablar de esto.", "Voy a ver si necesitan manos."],
    },
    wolf: {
      open: ["Anoche escuché lobos muy cerca.", "Hay huellas grandes cerca del bosque, {b}."],
      reply: ["No salgas a solas después del atardecer.", "Deberíamos levantar una torre.", "Que vengan. Aquí hay antorchas."],
      close: ["Mantén los ojos abiertos.", "Voy a trabar bien la puerta."],
    },
    gossip: {
      open: ["¿Qué opinas de {c}?", "No le cuentes a nadie, pero {c} anda con algo raro."],
      reply: ["A mí {c} me cae bien.", "Cada quien con sus cosas.", "¡No me digas! Cuéntame más."],
      close: ["Esto queda entre nosotros.", "En un pueblo chico todo se sabe."],
    },
    god: {
      open: ["¿Tú también lo viste? Eso no era de este mundo.", "Dicen que un dios nos observa, {b}.", "Desde aquel día miro el cielo todo el tiempo."],
      reply: ["Yo no sé si agradecer o esconderme.", "Si es un dios, que nos ayude con la cosecha.", "Lo que vi me cambió la vida.", "Yo creo lo que ven mis ojos. Y lo vi."],
      close: ["Habrá que hablarle con respeto.", "Que nos mire con buenos ojos."],
    },
    grief: {
      open: ["Todavía no me acostumbro a estar sin {c}.", "Hoy pasé por la tumba de {c}."],
      reply: ["Yo también lo siento cada mañana.", "Hay que recordar lo bueno.", "Ven aquí. No tienes que cargarlo a solas."],
      close: ["Gracias por escuchar.", "Encendamos algo en su memoria."],
    },
    love: {
      open: ["Contigo cerca el día se hace corto, {b}.", "Te guardé la parte más rica del guiso.", "¿Miramos las estrellas esta noche?"],
      reply: ["Me haces sonreír sin esfuerzo.", "Siempre sabes qué decir.", "No cambiaría este lugar por nada si estás tú."],
      close: ["Nos vemos en casa.", "No tardes, ¿sí?"],
    },
    dream: {
      open: ["Soñé que este pueblo llegaba hasta la colina.", "¿Alguna vez pensaste qué hay más allá del bosque?", "Si pudieras construir cualquier cosa, ¿qué sería?"],
      reply: ["Una taberna enorme, sin dudas.", "Un lugar donde los chicos aprendan.", "Yo ya tengo lo que quiero: tierra, fuego y gente.", "Me iría hasta la playa, solo por mirar."],
      close: ["Algún día, {b}. Algún día.", "Soñar no cuesta madera."],
    },
    night: {
      open: ["Qué linda está la noche junto al fuego.", "De chico me contaban historias en noches así.", "Mira cómo suben las chispas."],
      reply: ["Cuenta una de esas historias.", "Me quedaría aquí hasta el amanecer.", "El fuego hace buena compañía."],
      close: ["Se me cierran los ojos. Buenas noches.", "Un ratito más y a dormir."],
    },
    friction: {
      open: ["Siempre dejas el trabajo a medias, {b}.", "¿Otra vez tú? Hoy no tengo paciencia.", "Alguien se llevó mis herramientas. ¿Te suena?"],
      reply: ["Habla por ti. Yo no paré en todo el día.", "Si tienes un problema, dilo de frente.", "No empieces, {a}."],
      close: ["Mejor lo dejamos aquí.", "Contigo no se puede hablar.", "Está bien. Fue un día largo para los dos."],
    },
    teach: {
      open: ["Mira bien mis manos, {b}. Esto se hace así.", "Te muestro un truco sobre {work}."],
      reply: ["A ver si lo hago bien.", "¡Ahora entiendo!", "¿Y si lo hago al revés?"],
      close: ["Practica y en unos días me superas.", "Eso es. Ya casi lo tienes."],
    },
  },
  en: {
    greet: {
      open: ["{b}! Good to see you around.", "Hello, {b}. How is your day going?", "Hey, {b}! I was just thinking of you."],
      reply: ["Getting by, {a}. And you?", "Better now that there is someone to talk to.", "A thousand things to do, but fine."],
      close: ["See you at the campfire.", "Well, back to it. Take care!", "Come by my place whenever you like."],
    },
    hunger: {
      open: ["There is little food left in the storehouse, {b}.", "Have you seen the storehouse? It is almost empty."],
      reply: ["I saw it. I will go for berries early tomorrow.", "If everyone brings something, we will manage.", "There are still fish in the lake. Come on."],
      close: ["Nobody goes hungry while I can still walk.", "Deal. Let us get to work."],
    },
    plenty: {
      open: ["I have not seen the storehouse this full in ages.", "With what we gathered we could hold a feast."],
      reply: ["We earned it.", "I vote for stew for everyone.", "Better save some. Winter gives no warning."],
      close: ["This is how life should be.", "I will drink to that tonight."],
    },
    winter: {
      open: ["You can feel winter in your bones.", "In this cold the land gives nothing."],
      reply: ["That is why we stored wheat in autumn.", "Come closer to the fire, there is room for two.", "Spring is a little closer every day."],
      close: ["It is easier together.", "Keep warm, {b}."],
    },
    rain: {
      open: ["Look at it pour!", "This rain is good for the crops."],
      reply: ["I love the smell of wet earth.", "All I can think of is my boots.", "Any more and the lake moves in with us."],
      close: ["I am going under a roof.", "At least it fills the well."],
    },
    work: {
      open: ["My arms ache from all this work.", "What are you up to today, {b}?", "Give me a hand and we will finish sooner."],
      reply: ["Work weighs less in company.", "You make it look easy.", "Count on me."],
      close: ["We carry on tomorrow.", "At the end of the day, all this is ours."],
    },
    building: {
      open: ["Have you seen the building site? {building} will be beautiful.", "Every day this place looks more like a village."],
      reply: ["We need more wood, but it is going well.", "I put in a couple of nails. You can tell, right?", "When it is done we have to celebrate."],
      close: ["Our grandchildren will talk about this.", "I will see if they need hands."],
    },
    wolf: {
      open: ["I heard wolves very close last night.", "There are big tracks near the forest, {b}."],
      reply: ["Do not go out alone after dusk.", "We should raise a tower.", "Let them come. We have torches."],
      close: ["Keep your eyes open.", "I am going to bar the door."],
    },
    gossip: {
      open: ["What do you make of {c}?", "Do not tell anyone, but {c} is up to something."],
      reply: ["I like {c}.", "To each their own.", "You do not say! Tell me more."],
      close: ["This stays between us.", "In a small village everything gets known."],
    },
    god: {
      open: ["Did you see it too? That was not of this world.", "They say a god is watching us, {b}.", "Since that day I keep looking at the sky."],
      reply: ["I do not know whether to give thanks or hide.", "If it is a god, let it help with the harvest.", "What I saw changed my life.", "I believe my eyes. And I saw it."],
      close: ["We should speak to them with respect.", "May they look kindly on us."],
    },
    grief: {
      open: ["I am still not used to being without {c}.", "I walked past {c}'s grave today."],
      reply: ["I feel it every morning too.", "We have to remember the good things.", "Come here. You do not have to carry it alone."],
      close: ["Thank you for listening.", "Let us light something in their memory."],
    },
    love: {
      open: ["The day is short with you near, {b}.", "I saved you the best part of the stew.", "Shall we watch the stars tonight?"],
      reply: ["You make me smile without trying.", "You always know what to say.", "I would not trade this place for anything if you are here."],
      close: ["See you at home.", "Do not be long, all right?"],
    },
    dream: {
      open: ["I dreamed this village reached all the way to the hill.", "Have you ever wondered what lies beyond the forest?", "If you could build anything, what would it be?"],
      reply: ["A huge tavern, no doubt.", "A place where children can learn.", "I already have what I want: land, fire and people.", "I would go to the beach, just to look."],
      close: ["Someday, {b}. Someday.", "Dreaming costs no wood."],
    },
    night: {
      open: ["What a lovely night by the fire.", "They told me stories on nights like this when I was small.", "Look at the sparks rising."],
      reply: ["Tell me one of those stories.", "I could stay here until dawn.", "Fire is good company."],
      close: ["My eyes are closing. Good night.", "A little longer and then to bed."],
    },
    friction: {
      open: ["You always leave the work half done, {b}.", "You again? I have no patience today.", "Someone took my tools. Ring a bell?"],
      reply: ["Speak for yourself. I have not stopped all day.", "If you have a problem, say it to my face.", "Do not start, {a}."],
      close: ["Let us leave it there.", "There is no talking to you.", "Fine. It was a long day for both of us."],
    },
    teach: {
      open: ["Watch my hands closely, {b}. This is how it is done.", "Let me show you a trick about {work}."],
      reply: ["Let me see if I get it right.", "Now I understand!", "What if I do it the other way round?"],
      close: ["Practise and in a few days you will beat me.", "That is it. You almost have it."],
    },
  },
};

const PLAYER = {
  es: {
    greetGod: ["Mi dios... no esperaba que me hablaras.", "Te escucho, y me tiemblan las manos.", "Bienvenido seas a nuestro pueblo, ser del cielo."],
    greetFriend: ["¡Hola! Qué gusto verte de nuevo.", "¡Buenas! Siéntate un rato si quieres.", "Hola. Tu cara ya me resulta familiar."],
    greetStranger: ["Hola. No te había visto por aquí. ¿De dónde vienes?", "Buenas. Soy {me}. ¿Y tú?", "Hola, forastero. Aquí hay fuego y comida, si vienes en paz."],
    voice: ["¿Quién habla? ¿Eres tú, el del cielo?", "Una voz... No estoy soñando, ¿verdad?", "Te oigo dentro de la cabeza. Dime qué quieres de mí."],
    terror: ["¡Por favor, no me hagas daño!", "Haré lo que digas, pero no me lastimes.", "No... no te acerques más, te lo ruego."],
    hungry: ["Tengo {food}. No puedo pensar en otra cosa.", "Si tienes algo de comer, te lo agradecería de corazón."],
    tired: ["Perdona, estoy {energy}. Se me cierran los ojos."],
    lonely: ["Gracias por hablarme. Hacía mucho que nadie lo hacía."],
    how: ["Hoy siento {mood}. {detail}", "¿Yo? Con {mood}. {detail}"],
    doing: ["Ahora mismo: {task}. Alguien tiene que hacerlo.", "Estaba con esto: {task}. ¿Quieres ayudar?"],
    idle: ["Nada en especial. Miraba cómo pasa el día.", "Pensaba qué hacer. ¿Se te ocurre algo?"],
    who: ["Soy {me}, y tengo {age} años. {goal}.", "Me llamo {me}. Si me preguntas qué quiero, es esto: {goal}."],
    thanks: ["No hay de qué. Aquí nos cuidamos entre todos.", "A ti. De verdad."],
    praise: ["Me vas a hacer sonrojar.", "Eso me alegra el día. Gracias."],
    insult: ["Eso duele. ¿Qué te hice yo?", "Si viniste a insultar, sigue tu camino."],
    insultGod: ["Perdóname si te ofendí. Dime cómo repararlo.", "¿Para esto baja un dios a la tierra?"],
    threat: ["No quiero problemas. Tranquilo.", "Aquí nadie te hizo nada."],
    obey: ["Como digas. Voy ahora mismo.", "Si tú lo pides, así será.", "Cuenta con eso."],
    accept: ["Buena idea. Me pongo con eso.", "Está bien, puedo hacerlo.", "Dale, no me cuesta nada."],
    refuse: ["Ahora no puedo. Quizás más tarde.", "No recibo órdenes de alguien que apenas conozco.", "Lo pensaré, pero no prometo nada."],
    bargain: ["Lo hago si después me ayudas con el almacén.", "Primero necesito algo de comer. Después, lo que quieras."],
    cannot: ["Me gustaría, pero no puedo: {reason}."],
    follow: ["Te sigo. ¿A dónde vamos?", "Voy detrás de ti."],
    stop: ["Está bien, me quedo por aquí.", "Entendido. Vuelvo a lo mío."],
    godYes: ["Si no eres un dios, no sé qué nombre ponerte.", "Vi lo que puedes hacer. Eso basta."],
    godNo: ["¿Un dios? Tienes las botas llenas de barro.", "Los dioses no caminan entre las gallinas... ¿o sí?"],
    believe: ["Siento fe, y también un poco de miedo."],
    love: ["Eso es muy dulce de tu parte.", "Yo también te aprecio, de una manera extraña."],
    village: ["Somos {count}. {stock}", "El pueblo crece poco a poco. {stock}"],
    food: ["{stock}"],
    weather: ["Hoy está {weather}. Es {season}.", "¿El cielo? {weather}. Típico de {season}."],
    relations: ["Me llevo bien con {friend}. Es de fiar.", "{friend} es la persona con la que más hablo."],
    noRelations: ["Todavía estoy conociendo a los demás."],
    question: ["Buena pregunta. Déjame pensarla mientras trabajo.", "No lo sé. Aquí uno aprende mirando.", "¿Tú qué crees?"],
    questionGod: ["¿Un dios me pregunta a mí? No sé si tengo la respuesta.", "Tú deberías saberlo mejor que yo."],
    other: ["Mmm. Lo voy a recordar.", "Eso me da que pensar.", "Interesante. Nadie habla así por aquí.", "Te escucho. Sigue."],
    otherGod: ["Guardaré tus palabras en el corazón.", "Se lo contaré a los demás. Tienen que saberlo.", "Haré lo posible por entender lo que me dices."],
    askFood: ["Y si puedes, haz que no nos falte comida."],
    plentyStock: ["El almacén está lleno, por suerte."],
    lowStock: ["Queda poca comida. Eso me preocupa."],
    greetPasserby: ["¡Buenas!", "Hola, qué tal.", "¡Ey! ¿Todo bien?"],
    greetPasserbyGod: ["¡Bendito seas!", "Gracias por cuidarnos.", "Mi dios..."],
    bless: ["Gracias... siento calor en el pecho.", "Nunca había sentido tanta paz."],
    comfort: ["Gracias. Lo necesitaba.", "Es bueno saber que a alguien le importa."],
    gift: ["¿Para mí? ¡Gracias por {item}!", "{item}... No lo voy a olvidar."],
    hurt: ["¡Ay! ¿Por qué?", "¡Basta, por favor!"],
    helped: ["¡Gracias por la mano!", "Con ayuda así terminamos hoy."],
    danced: ["¡Vamos, a bailar!", "¡Esto es lo que hacía falta!"],
    shouted: ["¿Qué fue eso?", "¡Te oímos!"],
    awake: ["¿Eh? Estaba durmiendo... Dime."],
  },
  en: {
    greetGod: ["My god... I did not expect you to speak to me.", "I hear you, and my hands are shaking.", "Welcome to our village, being of the sky."],
    greetFriend: ["Hello! So good to see you again.", "Hey there! Sit a while if you like.", "Hello. Your face is familiar by now."],
    greetStranger: ["Hello. I have not seen you around. Where do you come from?", "Good day. I am {me}. And you?", "Hello, stranger. We have fire and food, if you come in peace."],
    voice: ["Who is speaking? Is it you, the one in the sky?", "A voice... I am not dreaming, am I?", "I hear you inside my head. Tell me what you want of me."],
    terror: ["Please, do not hurt me!", "I will do as you say, just do not harm me.", "No... please, come no closer."],
    hungry: ["I am {food}. I cannot think of anything else.", "If you have anything to eat, I would be grateful."],
    tired: ["Forgive me, I am {energy}. My eyes are closing."],
    lonely: ["Thank you for talking to me. Nobody had in a long while."],
    how: ["Today I feel {mood}. {detail}", "Me? {mood}. {detail}"],
    doing: ["Right now: {task}. Someone has to do it.", "I was busy with this: {task}. Want to help?"],
    idle: ["Nothing special. I was watching the day go by.", "I was wondering what to do. Any ideas?"],
    who: ["I am {me}, {age} years old. {goal}.", "My name is {me}. If you ask what I want, it is this: {goal}."],
    thanks: ["You are welcome. We look after each other here.", "No, thank you. Truly."],
    praise: ["You will make me blush.", "That makes my day. Thank you."],
    insult: ["That hurts. What did I do to you?", "If you came to insult people, keep walking."],
    insultGod: ["Forgive me if I offended you. Tell me how to make it right.", "Is this what a god comes down to earth for?"],
    threat: ["I want no trouble. Easy now.", "Nobody here did anything to you."],
    obey: ["As you say. I will go right now.", "If you ask it, so it will be.", "Count on it."],
    accept: ["Good idea. I will get to it.", "All right, I can do that.", "Sure, it costs me nothing."],
    refuse: ["Not now. Maybe later.", "I do not take orders from someone I barely know.", "I will think about it, but I promise nothing."],
    bargain: ["I will, if you help me with the storehouse afterwards.", "First I need something to eat. Then, whatever you want."],
    cannot: ["I would like to, but I cannot: {reason}."],
    follow: ["I am with you. Where are we going?", "Right behind you."],
    stop: ["All right, I will stay around here.", "Understood. Back to my own things."],
    godYes: ["If you are not a god, I do not know what to call you.", "I saw what you can do. That is enough."],
    godNo: ["A god? Your boots are covered in mud.", "Gods do not walk among chickens... do they?"],
    believe: ["I feel faith, and a little fear too."],
    love: ["That is very sweet of you.", "I am fond of you too, in a strange way."],
    village: ["There are {count} of us. {stock}", "The village grows little by little. {stock}"],
    food: ["{stock}"],
    weather: ["Today it is {weather}. It is {season}.", "The sky? {weather}. Typical of {season}."],
    relations: ["I get along with {friend}. You can trust them.", "{friend} is the person I talk to the most."],
    noRelations: ["I am still getting to know the others."],
    question: ["Good question. Let me think about it while I work.", "I do not know. Here you learn by watching.", "What do you think?"],
    questionGod: ["A god is asking me? I am not sure I have the answer.", "You should know better than I do."],
    other: ["Hm. I will remember that.", "That gives me something to think about.", "Interesting. Nobody talks like that here.", "I am listening. Go on."],
    otherGod: ["I will keep your words in my heart.", "I will tell the others. They have to know.", "I will do my best to understand what you tell me."],
    askFood: ["And if you can, let us never run out of food."],
    plentyStock: ["The storehouse is full, luckily."],
    lowStock: ["There is little food left. That worries me."],
    greetPasserby: ["Good day!", "Hello there.", "Hey! All well?"],
    greetPasserbyGod: ["Blessed be you!", "Thank you for watching over us.", "My god..."],
    bless: ["Thank you... I feel warmth in my chest.", "I have never felt such peace."],
    comfort: ["Thank you. I needed that.", "It is good to know someone cares."],
    gift: ["For me? Thank you for the {item}!", "{item}... I will not forget this."],
    hurt: ["Ow! Why?", "Stop, please!"],
    helped: ["Thanks for the hand!", "With help like this we finish today."],
    danced: ["Come on, let us dance!", "This is just what we needed!"],
    shouted: ["What was that?", "We hear you!"],
    awake: ["Huh? I was asleep... Tell me."],
  },
};

const THOUGHTS = {
  es: {
    food: ["Me ruge el estómago.", "Pagaría lo que fuera por un guiso caliente."],
    energy: ["Los párpados me pesan.", "Una siesta me vendría bien."],
    social: ["Hace rato que no hablo con nadie.", "¿Dónde se metieron todos?"],
    purpose: ["Debería hacer algo que valga la pena.", "Tantas horas y tan poco hecho."],
    good: ["No está nada mal este lugar.", "Hoy todo parece posible.", "Me gusta cómo huele el pueblo por la mañana."],
    winter: ["Este frío no perdona.", "Hay que cuidar la leña."],
    night: ["Las estrellas se ven enormes desde aquí."],
  },
  en: {
    food: ["My stomach is growling.", "I would pay anything for a hot stew."],
    energy: ["My eyelids are heavy.", "I could use a nap."],
    social: ["I have not talked to anyone in a while.", "Where did everybody go?"],
    purpose: ["I should do something worthwhile.", "So many hours and so little done."],
    good: ["This place is not bad at all.", "Everything seems possible today.", "I like how the village smells in the morning."],
    winter: ["This cold does not forgive.", "We have to watch the firewood."],
    night: ["The stars look huge from here."],
  },
};

const lang = (language) => (language === "en" ? "en" : "es");
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? "");

export const TOPICS = Object.keys(CHAT.es);

export function chatLine(rng, language, topic, part, vars, used = []) {
  const lines = CHAT[lang(language)][topic][part];
  const fresh = lines.filter((line) => !used.includes(line));
  const line = rng.pick(fresh.length ? fresh : lines);
  used.push(line);
  return fill(line, vars);
}

export const playerLine = (rng, language, key, vars = {}) => fill(rng.pick(PLAYER[lang(language)][key]), vars);

export const thoughtLine = (rng, language, key) => rng.pick(THOUGHTS[lang(language)][key]);

const PRAYERS = {
  es: {
    food: ["Que no nos falte el pan.", "Un poco de comida. No pido banquete.", "Llená el almacén, que yo pongo las manos."],
    winter: ["Que el invierno nos encuentre juntos.", "Que la leña alcance hasta que vuelva el sol."],
    fear: ["Tené piedad de nosotros.", "No te enojes con este pueblo. Hacemos lo que podemos."],
    sick: ["Dame fuerzas para seguir.", "Que mañana me duela menos."],
    thanks: ["Gracias por este día.", "Hoy salió todo bastante bien. Gracias.", "Gracias por la gente que me tocó al lado.", "No pido nada. Solo pasaba a saludar.", "Que mañana se parezca a hoy.", "Gracias por el fuego, y por quienes se sientan alrededor.", "Cuidá este lugar cuando yo no lo esté mirando."],
    lonely: ["Que alguien camine a mi lado.", "Que alguien me pregunte cómo estoy."],
  },
  en: {
    food: ["Let us not run out of bread.", "A little food. I'm not asking for a feast.", "Fill the storehouse, I'll bring the hands."],
    winter: ["Let winter find us together.", "Let the firewood last until the sun returns."],
    fear: ["Have mercy on us.", "Don't be angry with this village. We do what we can."],
    sick: ["Give me strength to go on.", "Let it hurt less tomorrow."],
    thanks: ["Thank you for this day.", "Today went rather well. Thank you.", "Thank you for the people beside me.", "I'm not asking for anything. Just saying hello.", "Let tomorrow look like today.", "Thank you for the fire, and for whoever sits around it.", "Look after this place when I'm not watching."],
    lonely: ["Let someone walk beside me.", "Let someone ask me how I am."],
  },
};

export const prayerLine = (rng, language, key) => rng.pick(PRAYERS[lang(language)][key]);
