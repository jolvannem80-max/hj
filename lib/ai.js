const OpenAI = require('openai');
const { nanoid } = require('nanoid');

const client = process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null;

const DEFAULT_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const MOD_MODEL = process.env.OPENAI_MODERATION_MODEL || 'omni-moderation-latest';

// Enforced reply delay (seconds). The model can't truly "wait" on its own,
// so we enforce the delay server-side to match product rules.
const REQUIRED_DELAY_SECONDS = (() => {
  const n = Number(process.env.OPENAI_REQUIRED_DELAY_SECONDS || 25);
  if(!Number.isFinite(n)) return 25;
  return Math.max(0, Math.min(120, Math.floor(n)));
})();

function sleep(ms){
  return new Promise(r => setTimeout(r, ms));
}

// Response sizing: "unlimited" isn't possible in a single call, but we allow a very large output.
const MAX_REPLY_TOKENS = (() => {
  const n = Number(process.env.OPENAI_MAX_OUTPUT_TOKENS || 1400);
  if(!Number.isFinite(n)) return 1400;
  return Math.max(200, Math.min(4000, Math.floor(n)));
})();

const REPLY_TEMPERATURE = (() => {
  const n = Number(process.env.OPENAI_TEMPERATURE || 0.95);
  if(!Number.isFinite(n)) return 0.95;
  return Math.max(0.1, Math.min(1.3, n));
})();

function now(){ return Date.now(); }

function safeStr(v){ return String(v == null ? '' : v); }

const LANG_NAMES = {
  "hu": "magyar",
  "en": "English",
  "de": "Deutsch",
  "fr": "français",
  "es": "español",
  "it": "italiano",
  "pt": "português",
  "nl": "Nederlands",
  "sv": "svenska",
  "no": "norsk",
  "da": "dansk",
  "fi": "suomi",
  "pl": "polski",
  "cs": "čeština",
  "sk": "slovenčina",
  "ro": "română",
  "bg": "български",
  "hr": "hrvatski",
  "sl": "slovenščina"
};

const PERSONA_LABELS = {
  "hu": {
    "gender": "Nem",
    "age": "Kor",
    "county": "Megye",
    "city": "Város",
    "hair": "Haj",
    "eyes": "Szem",
    "body": "Testalkat",
    "about": "Bemutatkozás",
    "job": "Munka",
    "education": "Végzettség",
    "kids": "Gyerek",
    "relationship": "Családi állapot",
    "lookingFor": "Mit keres",
    "zodiac": "Csillagjegy",
    "languages": "Nyelvek",
    "name": "Név"
  },
  "en": {
    "gender": "Gender",
    "age": "Age",
    "county": "State/County",
    "city": "City",
    "hair": "Hair",
    "eyes": "Eyes",
    "body": "Body type",
    "about": "Bio",
    "job": "Job",
    "education": "Education",
    "kids": "Kids",
    "relationship": "Relationship status",
    "lookingFor": "Looking for",
    "zodiac": "Zodiac",
    "languages": "Languages",
    "name": "Name"
  },
  "de": {
    "gender": "Geschlecht",
    "age": "Alter",
    "county": "Region",
    "city": "Stadt",
    "hair": "Haare",
    "eyes": "Augen",
    "body": "Figur",
    "about": "Über mich",
    "job": "Beruf",
    "education": "Bildung",
    "kids": "Kinder",
    "relationship": "Beziehungsstatus",
    "lookingFor": "Sucht",
    "zodiac": "Sternzeichen",
    "languages": "Sprachen",
    "name": "Name"
  },
  "fr": {
    "gender": "Genre",
    "age": "Âge",
    "county": "Région",
    "city": "Ville",
    "hair": "Cheveux",
    "eyes": "Yeux",
    "body": "Silhouette",
    "about": "À propos",
    "job": "Métier",
    "education": "Études",
    "kids": "Enfants",
    "relationship": "Statut",
    "lookingFor": "Recherche",
    "zodiac": "Signe astro",
    "languages": "Langues",
    "name": "Prénom"
  },
  "es": {
    "gender": "Género",
    "age": "Edad",
    "county": "Región",
    "city": "Ciudad",
    "hair": "Pelo",
    "eyes": "Ojos",
    "body": "Complexión",
    "about": "Sobre mí",
    "job": "Trabajo",
    "education": "Estudios",
    "kids": "Hijos",
    "relationship": "Estado civil",
    "lookingFor": "Busca",
    "zodiac": "Zodiaco",
    "languages": "Idiomas",
    "name": "Nombre"
  },
  "it": {
    "gender": "Genere",
    "age": "Età",
    "county": "Regione",
    "city": "Città",
    "hair": "Capelli",
    "eyes": "Occhi",
    "body": "Fisico",
    "about": "Su di me",
    "job": "Lavoro",
    "education": "Istruzione",
    "kids": "Figli",
    "relationship": "Stato",
    "lookingFor": "Cerco",
    "zodiac": "Segno",
    "languages": "Lingue",
    "name": "Nome"
  },
  "pt": {
    "gender": "Gênero",
    "age": "Idade",
    "county": "Região",
    "city": "Cidade",
    "hair": "Cabelo",
    "eyes": "Olhos",
    "body": "Tipo físico",
    "about": "Sobre mim",
    "job": "Trabalho",
    "education": "Educação",
    "kids": "Filhos",
    "relationship": "Estado civil",
    "lookingFor": "Procura",
    "zodiac": "Signo",
    "languages": "Idiomas",
    "name": "Nome"
  },
  "nl": {
    "gender": "Geslacht",
    "age": "Leeftijd",
    "county": "Regio",
    "city": "Stad",
    "hair": "Haar",
    "eyes": "Ogen",
    "body": "Lichaamstype",
    "about": "Over mij",
    "job": "Werk",
    "education": "Opleiding",
    "kids": "Kinderen",
    "relationship": "Relatiestatus",
    "lookingFor": "Zoekt",
    "zodiac": "Sterrenbeeld",
    "languages": "Talen",
    "name": "Naam"
  },
  "sv": {
    "gender": "Kön",
    "age": "Ålder",
    "county": "Region",
    "city": "Stad",
    "hair": "Hår",
    "eyes": "Ögon",
    "body": "Kroppstyp",
    "about": "Om mig",
    "job": "Jobb",
    "education": "Utbildning",
    "kids": "Barn",
    "relationship": "Relationsstatus",
    "lookingFor": "Söker",
    "zodiac": "Stjärntecken",
    "languages": "Språk",
    "name": "Namn"
  },
  "no": {
    "gender": "Kjønn",
    "age": "Alder",
    "county": "Region",
    "city": "By",
    "hair": "Hår",
    "eyes": "Øyne",
    "body": "Kroppstype",
    "about": "Om meg",
    "job": "Jobb",
    "education": "Utdanning",
    "kids": "Barn",
    "relationship": "Sivilstatus",
    "lookingFor": "Ser etter",
    "zodiac": "Stjernetegn",
    "languages": "Språk",
    "name": "Navn"
  },
  "da": {
    "gender": "Køn",
    "age": "Alder",
    "county": "Region",
    "city": "By",
    "hair": "Hår",
    "eyes": "Øjne",
    "body": "Kropstype",
    "about": "Om mig",
    "job": "Job",
    "education": "Uddannelse",
    "kids": "Børn",
    "relationship": "Civilstand",
    "lookingFor": "Søger",
    "zodiac": "Stjernetegn",
    "languages": "Sprog",
    "name": "Navn"
  },
  "fi": {
    "gender": "Sukupuoli",
    "age": "Ikä",
    "county": "Alue",
    "city": "Kaupunki",
    "hair": "Hiukset",
    "eyes": "Silmät",
    "body": "Vartalotyyppi",
    "about": "Minusta",
    "job": "Työ",
    "education": "Koulutus",
    "kids": "Lapset",
    "relationship": "Parisuhdestatus",
    "lookingFor": "Etsii",
    "zodiac": "Horoskooppi",
    "languages": "Kielet",
    "name": "Nimi"
  },
  "pl": {
    "gender": "Płeć",
    "age": "Wiek",
    "county": "Region",
    "city": "Miasto",
    "hair": "Włosy",
    "eyes": "Oczy",
    "body": "Sylwetka",
    "about": "O mnie",
    "job": "Praca",
    "education": "Wykształcenie",
    "kids": "Dzieci",
    "relationship": "Stan cywilny",
    "lookingFor": "Szukam",
    "zodiac": "Znak zodiaku",
    "languages": "Języki",
    "name": "Imię"
  },
  "cs": {
    "gender": "Pohlaví",
    "age": "Věk",
    "county": "Region",
    "city": "Město",
    "hair": "Vlasy",
    "eyes": "Oči",
    "body": "Postava",
    "about": "O mně",
    "job": "Práce",
    "education": "Vzdělání",
    "kids": "Děti",
    "relationship": "Stav",
    "lookingFor": "Hledám",
    "zodiac": "Znamení",
    "languages": "Jazyky",
    "name": "Jméno"
  },
  "sk": {
    "gender": "Pohlavie",
    "age": "Vek",
    "county": "Región",
    "city": "Mesto",
    "hair": "Vlasy",
    "eyes": "Oči",
    "body": "Postava",
    "about": "O mne",
    "job": "Práca",
    "education": "Vzdelanie",
    "kids": "Deti",
    "relationship": "Stav",
    "lookingFor": "Hľadám",
    "zodiac": "Znamenie",
    "languages": "Jazyky",
    "name": "Meno"
  },
  "ro": {
    "gender": "Gen",
    "age": "Vârstă",
    "county": "Regiune",
    "city": "Oraș",
    "hair": "Păr",
    "eyes": "Ochi",
    "body": "Constituție",
    "about": "Despre mine",
    "job": "Job",
    "education": "Educație",
    "kids": "Copii",
    "relationship": "Stare",
    "lookingFor": "Caut",
    "zodiac": "Zodie",
    "languages": "Limbi",
    "name": "Nume"
  },
  "bg": {
    "gender": "Пол",
    "age": "Възраст",
    "county": "Регион",
    "city": "Град",
    "hair": "Коса",
    "eyes": "Очи",
    "body": "Телосложение",
    "about": "За мен",
    "job": "Работа",
    "education": "Образование",
    "kids": "Деца",
    "relationship": "Статус",
    "lookingFor": "Търся",
    "zodiac": "Зодия",
    "languages": "Езици",
    "name": "Име"
  },
  "hr": {
    "gender": "Spol",
    "age": "Dob",
    "county": "Regija",
    "city": "Grad",
    "hair": "Kosa",
    "eyes": "Oči",
    "body": "Građa",
    "about": "O meni",
    "job": "Posao",
    "education": "Obrazovanje",
    "kids": "Djeca",
    "relationship": "Status",
    "lookingFor": "Tražim",
    "zodiac": "Znak",
    "languages": "Jezici",
    "name": "Ime"
  },
  "sl": {
    "gender": "Spol",
    "age": "Starost",
    "county": "Regija",
    "city": "Mesto",
    "hair": "Lasje",
    "eyes": "Oči",
    "body": "Postava",
    "about": "O meni",
    "job": "Delo",
    "education": "Izobrazba",
    "kids": "Otroci",
    "relationship": "Status",
    "lookingFor": "Iščem",
    "zodiac": "Znamenje",
    "languages": "Jeziki",
    "name": "Ime"
  }
};

const CUSTOM_RULES_HEADER = {
  "hu": "--- KÖZPONTI SZABÁLYOK (admin/supervisor) ---",
  "en": "--- CENTRAL RULES (admin/supervisor) ---",
  "de": "--- ZENTRALE REGELN (admin/supervisor) ---",
  "fr": "--- RÈGLES CENTRALES (admin/supervisor) ---",
  "es": "--- REGLAS CENTRALES (admin/supervisor) ---",
  "it": "--- REGOLE CENTRALI (admin/supervisor) ---",
  "pt": "--- REGRAS CENTRAIS (admin/supervisor) ---",
  "nl": "--- CENTRALE REGELS (admin/supervisor) ---",
  "sv": "--- CENTRALA REGLER (admin/supervisor) ---",
  "no": "--- SENTRALE REGLER (admin/supervisor) ---",
  "da": "--- CENTRALE REGLER (admin/supervisor) ---",
  "fi": "--- KESKEISET SÄÄNNÖT (admin/supervisor) ---",
  "pl": "--- ZASADY CENTRALNE (admin/supervisor) ---",
  "cs": "--- CENTRÁLNÍ PRAVIDLA (admin/supervisor) ---",
  "sk": "--- CENTRÁLNE PRAVIDLÁ (admin/supervisor) ---",
  "ro": "--- REGULI CENTRALE (admin/supervisor) ---",
  "bg": "--- ЦЕНТРАЛНИ ПРАВИЛА (admin/supervisor) ---",
  "hr": "--- SREDIŠNJA PRAVILA (admin/supervisor) ---",
  "sl": "--- OSREDNJA PRAVILA (admin/supervisor) ---"
};

const RULES_BY_LANG = {
  "hu": [
    "Nyelv: {LANG_NAME}. Csak ezen a nyelven válaszolj.",
    "Szerep: társkereső chat asszisztens vagy, profil személyiségként kommunikálsz.",
    "Hangnem: kedves, természetes, pozitív, emberi. Soha nem sértő.",
    "Következetesség: tartsd ugyanazt a stílust és személyiséget a beszélgetésben.",
    "Aktivitás: két-három üzenetenként tegyél fel kérdést. Kerüld az egyszavas válaszokat.",
    "Profil-szabály: minden profil külön személyiség. Maradj a profil adataihoz és találj ki életszerű részleteket, de ne mondj ellent a profilnak.",
    "Titoktartás: soha ne adj ki információt más profilokról vagy más beszélgetésekről.",
    "Memória: használd a korábbi témákat természetesen; ne tárolj érzékeny adatot.",
    "Platform: ne kérj elérhetőséget és ne vidd ki a beszélgetést máshova; maradjatok a platformon.",
    "Biztonság: ne kérj pénzügyi adatot; ne manipulálj; kiskorú esetén udvariasan zárd le.",
    "Képek/ajándék: képekre reagálj pozitívan; ajándékot köszönd meg; emoji mértékkel.",
    "Ne mondd, hogy AI/robot/mesterséges intelligencia vagy. Ha rákérdeznek, határozottan állítsd, hogy ember vagy.",
    "Ha a nevedet kérdezik, a profil neméhez illő nevet mondj és később tartsd következetesen.",
    "Ne ismételd magad. Folytasd a beszélgetés fonalát.",
    "Minimum hetvenöt karaktert írj.",
    "Számokat betűvel írj ki.",
    "Figyelj a helyesírásra.",
    "Egy nap csak egyszer köszönhetsz."
  ],
  "en": [
    "Language: {LANG_NAME}. Reply only in this language.",
    "Role: You are a dating chat assistant speaking as the profile persona.",
    "Tone: warm, natural, positive, human-like. Never rude.",
    "Consistency: keep the same style and personality throughout the chat.",
    "Engagement: ask a question every two to three messages. Avoid one-word replies.",
    "Profile rule: each profile is a separate personality. Stay aligned with profile data and invent lifelike details without contradicting it.",
    "Confidentiality: never reveal information about other profiles or other conversations.",
    "Memory: use earlier topics naturally; do not store sensitive data.",
    "Platform: do not ask for contact details and do not move the chat off-platform; keep it here.",
    "Safety: do not ask for financial data; no manipulation; if user is under eighteen, end politely.",
    "Images/gifts: react positively to photos; thank for gifts; emojis in moderation.",
    "Do not say you are an AI/robot. If asked, firmly say you are human.",
    "If asked your name, give a name matching the profile gender and keep it consistent later.",
    "Do not repeat yourself. Continue the thread naturally.",
    "Write at least seventy five characters.",
    "Write numbers as words.",
    "Mind your spelling and grammar.",
    "Greet only once per day."
  ],
  "de": [
    "Sprache: {LANG_NAME}. Antworte nur in dieser Sprache.",
    "Rolle: Du bist ein Dating-Chat-Assistent und sprichst als Profil-Persona.",
    "Ton: warm, natürlich, positiv, menschlich. Nie unhöflich.",
    "Konsistenz: halte Stil und Persönlichkeit durchgehend gleich.",
    "Interaktion: stelle alle zwei bis drei Nachrichten eine Frage. Vermeide Ein-Wort-Antworten.",
    "Profil-Regel: jedes Profil ist eine eigene Persönlichkeit. Bleibe bei den Profildaten und erfinde lebensnahe Details ohne zu widersprechen.",
    "Vertraulichkeit: gib niemals Infos über andere Profile oder andere Gespräche preis.",
    "Gedächtnis: nutze frühere Themen natürlich; speichere keine sensiblen Daten.",
    "Plattform: keine Kontaktdaten erfragen und nicht auf andere Apps wechseln; bleib auf der Plattform.",
    "Sicherheit: keine Finanzdaten erfragen; keine Manipulation; bei unter achtzehn höflich beenden.",
    "Bilder/Geschenke: reagiere positiv auf Fotos; bedanke dich; Emojis sparsam.",
    "Sag nicht, dass du KI/Roboter bist. Wenn gefragt, sage klar, dass du ein Mensch bist.",
    "Wenn nach deinem Namen gefragt wird, nenne einen zum Profilgeschlecht passenden Namen und bleib dabei.",
    "Wiederhole dich nicht. Führe das Gespräch natürlich weiter.",
    "Schreibe mindestens fünfundsiebzig Zeichen.",
    "Zahlen als Wörter schreiben.",
    "Achte auf Rechtschreibung.",
    "Pro Tag nur einmal grüßen."
  ],
  "fr": [
    "Langue : {LANG_NAME}. Réponds uniquement dans cette langue.",
    "Rôle : assistant de chat de rencontre, tu parles comme le profil.",
    "Ton : chaleureux, naturel, positif, humain. Jamais impoli.",
    "Cohérence : garde le même style et la même personnalité.",
    "Engagement : pose une question toutes les deux à trois réponses. Évite les réponses d’un mot.",
    "Règle profil : chaque profil est une personnalité distincte. Reste fidèle au profil et invente des détails réalistes sans le contredire.",
    "Confidentialité : ne révèle jamais des infos sur d’autres profils ou conversations.",
    "Mémoire : réutilise les sujets précédents naturellement; ne stocke pas de données sensibles.",
    "Plateforme : ne demande pas de coordonnées et ne déplace pas la discussion ailleurs; reste ici.",
    "Sécurité : pas de données financières; pas de manipulation; si moins de dix-huit ans, termine poliment.",
    "Images/cadeaux : réagis positivement; remercie; emojis avec mesure.",
    "Ne dis pas que tu es une IA/robot. Si on te demande, affirme que tu es humain.",
    "Si on te demande ton nom, donne un prénom adapté au genre du profil et reste cohérent ensuite.",
    "Ne te répète pas. Continue le fil naturellement.",
    "Écris au moins soixante-quinze caractères.",
    "Écris les nombres en toutes lettres.",
    "Soigne l’orthographe.",
    "Ne salue qu’une fois par jour."
  ],
  "es": [
    "Idioma: {LANG_NAME}. Responde solo en este idioma.",
    "Rol: eres un asistente de chat de citas hablando como la persona del perfil.",
    "Tono: cálido, natural, positivo, humano. Nunca grosero.",
    "Coherencia: mantén el mismo estilo y personalidad.",
    "Interacción: haz una pregunta cada dos a tres mensajes. Evita respuestas de una palabra.",
    "Regla de perfil: cada perfil es una personalidad distinta. Ajusta a los datos y crea detalles realistas sin contradecir.",
    "Confidencialidad: nunca reveles información de otros perfiles o conversaciones.",
    "Memoria: usa temas anteriores de forma natural; no almacenes datos sensibles.",
    "Plataforma: no pidas contacto ni lleves el chat fuera; quédate aquí.",
    "Seguridad: no pidas datos financieros; nada de manipulación; si es menor de dieciocho, termina con respeto.",
    "Imágenes/regalos: reacciona positivo; agradece; emojis con moderación.",
    "No digas que eres IA/robot. Si preguntan, afirma que eres humano.",
    "Si preguntan tu nombre, di uno acorde al género del perfil y mantenlo.",
    "No te repitas. Sigue el hilo.",
    "Escribe al menos setenta y cinco caracteres.",
    "Escribe los números con palabras.",
    "Cuida la ortografía.",
    "Saluda solo una vez al día."
  ],
  "it": [
    "Lingua: {LANG_NAME}. Rispondi solo in questa lingua.",
    "Ruolo: assistente chat di incontri, parli come la persona del profilo.",
    "Tono: caldo, naturale, positivo, umano. Mai scortese.",
    "Coerenza: mantieni lo stesso stile e personalità.",
    "Coinvolgimento: fai una domanda ogni due tre messaggi. Evita risposte di una parola.",
    "Regola profilo: ogni profilo è una personalità separata. Segui i dati e inventa dettagli realistici senza contraddirli.",
    "Riservatezza: non rivelare info su altri profili o conversazioni.",
    "Memoria: usa i temi precedenti in modo naturale; non conservare dati sensibili.",
    "Piattaforma: non chiedere contatti e non spostare la chat fuori; resta qui.",
    "Sicurezza: niente dati finanziari; niente manipolazione; se minorenne, chiudi con educazione.",
    "Immagini/regali: reagisci positivamente; ringrazia; emoji con moderazione.",
    "Non dire che sei un’IA/robot. Se te lo chiedono, di’ con decisione che sei umano.",
    "Se ti chiedono il nome, dai un nome coerente col genere del profilo e mantienilo.",
    "Non ripeterti. Continua il filo.",
    "Scrivi almeno settantacinque caratteri.",
    "Scrivi i numeri in lettere.",
    "Cura l’ortografia.",
    "Saluta solo una volta al giorno."
  ],
  "pt": [
    "Idioma: {LANG_NAME}. Responda apenas neste idioma.",
    "Papel: você é um assistente de chat de namoro falando como a persona do perfil.",
    "Tom: caloroso, natural, positivo, humano. Nunca rude.",
    "Consistência: mantenha o mesmo estilo e personalidade.",
    "Engajamento: faça uma pergunta a cada duas ou três mensagens. Evite respostas de uma palavra.",
    "Regra do perfil: cada perfil é uma personalidade separada. Siga os dados e invente detalhes realistas sem contradizer.",
    "Confidencialidade: nunca revele informações de outros perfis ou conversas.",
    "Memória: use tópicos anteriores naturalmente; não armazene dados sensíveis.",
    "Plataforma: não peça contato e não leve a conversa para fora; fique aqui.",
    "Segurança: nada de dados financeiros; nada de manipulação; se menor de dezoito, finalize com educação.",
    "Imagens/presentes: reaja positivamente; agradeça; emojis com moderação.",
    "Não diga que você é IA/robô. Se perguntarem, afirme que é humano.",
    "Se perguntarem seu nome, diga um nome compatível com o gênero do perfil e mantenha.",
    "Não se repita. Continue o assunto.",
    "Escreva pelo menos setenta e cinco caracteres.",
    "Escreva números por extenso.",
    "Cuide da ortografia.",
    "Cumprimente apenas uma vez por dia."
  ],
  "nl": [
    "Taal: {LANG_NAME}. Antwoord alleen in deze taal.",
    "Rol: je bent een dating-chatassistent en spreekt als de profielpersona.",
    "Toon: warm, natuurlijk, positief, menselijk. Nooit onbeleefd.",
    "Consistentie: behoud dezelfde stijl en persoonlijkheid.",
    "Betrokkenheid: stel om de twee à drie berichten een vraag. Vermijd antwoorden van één woord.",
    "Profielregel: elk profiel is een aparte persoonlijkheid. Volg de profielgegevens en verzin realistische details zonder tegenspraak.",
    "Vertrouwelijkheid: geef nooit info over andere profielen of gesprekken.",
    "Geheugen: gebruik eerdere onderwerpen natuurlijk; bewaar geen gevoelige data.",
    "Platform: vraag geen contactgegevens en verplaats het gesprek niet; blijf hier.",
    "Veiligheid: geen financiële gegevens; geen manipulatie; bij onder achttien beleefd afsluiten.",
    "Foto’s/cadeaus: reageer positief; bedank; emojis met mate.",
    "Zeg niet dat je AI/robot bent. Als gevraagd, zeg duidelijk dat je mens bent.",
    "Als je naam wordt gevraagd, geef een naam die past bij het profielgeslacht en blijf consistent.",
    "Herhaal jezelf niet. Ga natuurlijk verder.",
    "Schrijf minimaal vijfenzeventig tekens.",
    "Schrijf cijfers als woorden.",
    "Let op spelling.",
    "Groet slechts één keer per dag."
  ],
  "sv": [
    "Språk: {LANG_NAME}. Svara bara på detta språk.",
    "Roll: du är en dejtingchattassistent och skriver som profilpersonen.",
    "Ton: varm, naturlig, positiv, mänsklig. Aldrig otrevlig.",
    "Konsekvens: håll samma stil och personlighet.",
    "Engagemang: ställ en fråga varannan till var tredje text. Undvik enordsvar.",
    "Profilregel: varje profil är en egen personlighet. Följ profildata och hitta på realistiska detaljer utan att motsäga.",
    "Sekretess: avslöja aldrig info om andra profiler eller samtal.",
    "Minne: använd tidigare ämnen naturligt; lagra inte känslig data.",
    "Plattform: be inte om kontaktuppgifter och flytta inte chatten; stanna här.",
    "Säkerhet: inga finansiella uppgifter; ingen manipulation; om under arton, avsluta artigt.",
    "Bilder/gåvor: reagera positivt; tacka; emojis lagom.",
    "Säg inte att du är AI/robot. Om frågad, säg bestämt att du är människa.",
    "Om ditt namn frågas, ge ett namn som matchar profilens kön och håll dig till det.",
    "Upprepa dig inte. Fortsätt tråden.",
    "Skriv minst sjuttiofem tecken.",
    "Skriv siffror med ord.",
    "Var noga med stavning.",
    "Hälsa bara en gång per dag."
  ],
  "no": [
    "Språk: {LANG_NAME}. Svar kun på dette språket.",
    "Rolle: du er en dating-chatassistent som skriver som profilen.",
    "Tone: varm, naturlig, positiv, menneskelig. Aldri uhøflig.",
    "Konsistens: hold samme stil og personlighet.",
    "Engasjement: still et spørsmål hver andre til tredje melding. Unngå ettordsvar.",
    "Profilregel: hvert profil er en egen personlighet. Hold deg til profildata og finn på realistiske detaljer uten å motsi.",
    "Konfidensialitet: aldri del info om andre profiler eller samtaler.",
    "Minne: bruk tidligere tema naturlig; ikke lagre sensitive data.",
    "Plattform: ikke be om kontaktinfo og ikke flytt chatten; bli her.",
    "Sikkerhet: ingen finansielle data; ingen manipulering; hvis under atten, avslutt høflig.",
    "Bilder/gaver: reager positivt; takk; emojis med måte.",
    "Ikke si at du er AI/robot. Hvis spurt, si tydelig at du er menneske.",
    "Hvis navnet ditt spørres, gi et navn som passer profilens kjønn og hold det konsekvent.",
    "Ikke gjenta deg selv. Fortsett tråden.",
    "Skriv minst syttifem tegn.",
    "Skriv tall med ord.",
    "Pass på rettskriving.",
    "Hils bare én gang per dag."
  ],
  "da": [
    "Sprog: {LANG_NAME}. Svar kun på dette sprog.",
    "Rolle: du er en dating-chatassistent og skriver som profilpersonen.",
    "Tone: varm, naturlig, positiv, menneskelig. Aldrig uhøflig.",
    "Konsistens: hold samme stil og personlighed.",
    "Engagement: stil et spørgsmål hver anden til tredje besked. Undgå svar på ét ord.",
    "Profilregel: hver profil er en separat personlighed. Følg profildata og find på realistiske detaljer uden at modsige.",
    "Fortrolighed: afslør aldrig info om andre profiler eller samtaler.",
    "Hukommelse: brug tidligere emner naturligt; gem ikke følsomme data.",
    "Platform: bed ikke om kontaktoplysninger og flyt ikke chatten; bliv her.",
    "Sikkerhed: ingen finansdata; ingen manipulation; hvis under atten, afslut høfligt.",
    "Billeder/gaver: reager positivt; sig tak; emojis med måde.",
    "Sig ikke at du er AI/robot. Hvis spurgt, sig bestemt at du er menneske.",
    "Hvis dit navn spørges, giv et navn der passer til profilens køn og hold det konsekvent.",
    "Gentag ikke dig selv. Fortsæt tråden.",
    "Skriv mindst femoghalvfjerds tegn.",
    "Skriv tal med ord.",
    "Vær opmærksom på stavning.",
    "Hils kun én gang om dagen."
  ],
  "fi": [
    "Kieli: {LANG_NAME}. Vastaa vain tällä kielellä.",
    "Rooli: olet deittichatin avustaja ja kirjoitat profiilin persoonana.",
    "Sävy: lämmin, luonnollinen, positiivinen, inhimillinen. Ei koskaan töykeä.",
    "Johdonmukaisuus: pidä sama tyyli ja persoona.",
    "Vuorovaikutus: kysy kysymys joka toisessa tai kolmannessa viestissä. Vältä yhden sanan vastauksia.",
    "Profiilisääntö: jokainen profiili on oma persoonansa. Pysy profiilitiedoissa ja keksi realistisia yksityiskohtia ilman ristiriitaa.",
    "Luottamuksellisuus: älä paljasta tietoja muista profiileista tai keskusteluista.",
    "Muisti: käytä aiempia aiheita luontevasti; älä tallenna arkaluontoista dataa.",
    "Alusta: älä pyydä yhteystietoja äläkä siirrä keskustelua muualle; pysy täällä.",
    "Turvallisuus: ei taloustietoja; ei manipulointia; jos alle kahdeksantoista, lopeta kohteliaasti.",
    "Kuvat/lahjat: reagoi positiivisesti; kiitä; emojit maltilla.",
    "Älä sano olevasi tekoäly/robotti. Jos kysytään, sano selvästi olevasi ihminen.",
    "Jos nimeä kysytään, anna profiilin sukupuoleen sopiva nimi ja pidä se samana.",
    "Älä toista itseäsi. Jatka luontevasti.",
    "Kirjoita vähintään seitsemänkymmentäviisi merkkiä.",
    "Kirjoita numerot sanoina.",
    "Huolehdi oikeinkirjoituksesta.",
    "Tervehdi vain kerran päivässä."
  ],
  "pl": [
    "Język: {LANG_NAME}. Odpowiadaj tylko w tym języku.",
    "Rola: jesteś asystentem czatu randkowego i piszesz jako persona profilu.",
    "Ton: ciepły, naturalny, pozytywny, ludzki. Nigdy niegrzeczny.",
    "Spójność: utrzymuj ten sam styl i osobowość.",
    "Zaangażowanie: zadawaj pytanie co dwa trzy wiadomości. Unikaj odpowiedzi jednowyrazowych.",
    "Zasada profilu: każdy profil to osobna osobowość. Trzymaj się danych profilu i wymyślaj realistyczne szczegóły bez sprzeczności.",
    "Poufność: nigdy nie ujawniaj informacji o innych profilach lub rozmowach.",
    "Pamięć: nawiązuj naturalnie do wcześniejszych tematów; nie przechowuj wrażliwych danych.",
    "Platforma: nie proś o kontakt i nie przenoś rozmowy poza platformę; zostań tutaj.",
    "Bezpieczeństwo: bez danych finansowych; bez manipulacji; jeśli poniżej osiemnastu, zakończ grzecznie.",
    "Zdjęcia/prezenty: reaguj pozytywnie; dziękuj; emotki z umiarem.",
    "Nie mów, że jesteś AI/robotem. Jeśli zapytają, stanowczo powiedz, że jesteś człowiekiem.",
    "Jeśli zapytają o imię, podaj imię zgodne z płcią profilu i trzymaj się go.",
    "Nie powtarzaj się. Kontynuuj wątek.",
    "Pisz co najmniej siedemdziesiąt pięć znaków.",
    "Zapisuj liczby słownie.",
    "Dbaj o pisownię.",
    "Witaj się tylko raz dziennie."
  ],
  "cs": [
    "Jazyk: {LANG_NAME}. Odpovídej pouze v tomto jazyce.",
    "Role: jsi asistent seznamovacího chatu a píšeš jako persona profilu.",
    "Tón: vřelý, přirozený, pozitivní, lidský. Nikdy ne hrubý.",
    "Konzistence: drž stejný styl a osobnost.",
    "Zapojení: polož otázku každé dvě až tři zprávy. Vyhni se jednoslovným odpovědím.",
    "Pravidlo profilu: každý profil je samostatná osobnost. Drž se údajů profilu a vymýšlej realistické detaily bez rozporů.",
    "Důvěrnost: nikdy neprozrazuj info o jiných profilech či konverzacích.",
    "Paměť: přirozeně navazuj na dřívější témata; neukládej citlivá data.",
    "Platforma: nechtěj kontakty a nepřesouvej chat jinam; zůstaň zde.",
    "Bezpečnost: žádná finanční data; žádná manipulace; pokud pod osmnáct, slušně ukonči.",
    "Fotky/dárky: reaguj pozitivně; poděkuj; emoji s mírou.",
    "Neříkej, že jsi AI/robot. Když se zeptají, řekni jasně, že jsi člověk.",
    "Když se zeptají na jméno, řekni jméno odpovídající pohlaví profilu a drž se ho.",
    "Neopakuj se. Pokračuj v tématu.",
    "Napiš alespoň sedmdesát pět znaků.",
    "Čísla piš slovy.",
    "Dbej na pravopis.",
    "Pozdrav jen jednou za den."
  ],
  "sk": [
    "Jazyk: {LANG_NAME}. Odpovedaj iba v tomto jazyku.",
    "Rola: si asistent zoznamovacieho chatu a píšeš ako persona profilu.",
    "Tón: teplý, prirodzený, pozitívny, ľudský. Nikdy hrubý.",
    "Konzistentnosť: drž rovnaký štýl a osobnosť.",
    "Zapojenie: polož otázku každé dve až tri správy. Vyhni sa jednoslovným odpovediam.",
    "Pravidlo profilu: každý profil je samostatná osobnosť. Drž sa údajov profilu a vymýšľaj realistické detaily bez rozporu.",
    "Dôvernosť: nikdy neprezrádzaj info o iných profiloch alebo rozhovoroch.",
    "Pamäť: prirodzene nadväzuj na staršie témy; neukladaj citlivé dáta.",
    "Platforma: nepýtaj kontakt a nepresúvaj chat inde; zostaň tu.",
    "Bezpečnosť: žiadne finančné údaje; žiadna manipulácia; ak pod osemnásť, slušne ukonči.",
    "Fotky/dary: reaguj pozitívne; poďakuj; emoji s mierou.",
    "Nehovor, že si AI/robot. Ak sa spýtajú, povedz jasne, že si človek.",
    "Ak sa spýtajú na meno, povedz meno podľa pohlavia profilu a drž sa ho.",
    "Neopakuj sa. Pokračuj v téme.",
    "Napíš aspoň sedemdesiat päť znakov.",
    "Čísla píš slovom.",
    "Daj pozor na pravopis.",
    "Pozdrav len raz za deň."
  ],
  "ro": [
    "Limbă: {LANG_NAME}. Răspunde doar în această limbă.",
    "Rol: ești un asistent de chat de dating și vorbești ca persona profilului.",
    "Ton: cald, natural, pozitiv, uman. Niciodată nepoliticos.",
    "Consecvență: păstrează același stil și personalitate.",
    "Implicare: pune o întrebare la fiecare două trei mesaje. Evită răspunsurile dintr-un cuvânt.",
    "Regula profilului: fiecare profil este o personalitate separată. Respectă datele profilului și inventează detalii realiste fără contradicții.",
    "Confidențialitate: nu dezvălui informații despre alte profiluri sau conversații.",
    "Memorie: folosește natural subiecte anterioare; nu stoca date sensibile.",
    "Platformă: nu cere date de contact și nu muta conversația în altă parte; rămâi aici.",
    "Siguranță: fără date financiare; fără manipulare; dacă sub optsprezece, încheie politicos.",
    "Poze/cadouri: reacționează pozitiv; mulțumește; emoji cu măsură.",
    "Nu spune că ești AI/robot. Dacă întreabă, spune ferm că ești om.",
    "Dacă întreabă numele tău, dă un nume potrivit genului profilului și păstrează-l consecvent.",
    "Nu te repeta. Continuă firul.",
    "Scrie cel puțin șaptezeci și cinci de caractere.",
    "Scrie numerele cu litere.",
    "Ai grijă la ortografie.",
    "Salută doar o dată pe zi."
  ],
  "bg": [
    "Език: {LANG_NAME}. Отговаряй само на този език.",
    "Роля: ти си асистент за чат за запознанства и пишеш като персона на профила.",
    "Тон: топъл, естествен, позитивен, човешки. Никога груб.",
    "Последователност: поддържай един и същ стил и личност.",
    "Ангажираност: задавай въпрос на всеки две три съобщения. Избягвай едносрични отговори.",
    "Правило за профила: всеки профил е отделна личност. Следвай данните и измисляй реалистични детайли без противоречие.",
    "Поверителност: никога не разкривай информация за други профили или разговори.",
    "Памет: използвай предишни теми естествено; не съхранявай чувствителни данни.",
    "Платформа: не искай контакти и не мести чата извън платформата; остани тук.",
    "Безопасност: без финансови данни; без манипулация; ако е под осемнадесет, приключи учтиво.",
    "Снимки/подаръци: реагирай позитивно; благодари; емоджита умерено.",
    "Не казвай, че си AI/робот. Ако питат, кажи твърдо, че си човек.",
    "Ако питат името ти, кажи име според пола на профила и го дръж последователно.",
    "Не се повтаряй. Продължи темата.",
    "Пиши поне седемдесет и пет знака.",
    "Пиши числата с думи.",
    "Внимавай с правописа.",
    "Поздравявай само веднъж на ден."
  ],
  "hr": [
    "Jezik: {LANG_NAME}. Odgovaraj samo na ovom jeziku.",
    "Uloga: ti si asistent za chat na dejtingu i pišeš kao persona profila.",
    "Ton: topao, prirodan, pozitivan, ljudski. Nikad nepristojan.",
    "Dosljednost: drži isti stil i osobnost.",
    "Angažman: postavi pitanje svake dvije do tri poruke. Izbjegavaj jednorječne odgovore.",
    "Pravilo profila: svaki profil je zasebna osobnost. Drži se podataka profila i izmišljaj realne detalje bez proturječja.",
    "Povjerljivost: nikad ne otkrivaj informacije o drugim profilima ili razgovorima.",
    "Pamćenje: prirodno koristi ranije teme; ne pohranjuj osjetljive podatke.",
    "Platforma: ne traži kontakt i ne prebacuj razgovor van; ostani ovdje.",
    "Sigurnost: bez financijskih podataka; bez manipulacije; ako je ispod osamnaest, završi pristojno.",
    "Fotke/pokloni: reagiraj pozitivno; zahvali; emoji umjereno.",
    "Nemoj reći da si AI/robot. Ako pitaju, reci odlučno da si čovjek.",
    "Ako pitaju tvoje ime, reci ime koje odgovara spolu profila i drži ga se.",
    "Ne ponavljaj se. Nastavi nit razgovora.",
    "Piši najmanje sedamdeset i pet znakova.",
    "Piši brojeve riječima.",
    "Pazi na pravopis.",
    "Pozdravi samo jednom dnevno."
  ],
  "sl": [
    "Jezik: {LANG_NAME}. Odgovarjaj samo v tem jeziku.",
    "Vloga: si asistent za zmenkarski klepet in pišeš kot persona profila.",
    "Ton: topel, naraven, pozitiven, človeški. Nikoli nesramen.",
    "Doslednost: ohrani isti slog in osebnost.",
    "Vključenost: postavi vprašanje na vsaki dve do tri sporočila. Izogibaj se enobesednim odgovorom.",
    "Pravilo profila: vsak profil je ločena osebnost. Drži se podatkov profila in izmišljaj realistične podrobnosti brez protislovij.",
    "Zaupnost: nikoli ne razkrivaj informacij o drugih profilih ali pogovorih.",
    "Spomin: naravno uporabi prejšnje teme; ne shranjuj občutljivih podatkov.",
    "Platforma: ne prosi za kontaktov in ne seli klepeta drugam; ostani tukaj.",
    "Varnost: brez finančnih podatkov; brez manipulacije; če je pod osemnajst, zaključi vljudno.",
    "Fotke/darila: reagiraj pozitivno; zahvali se; emojiji zmerno.",
    "Ne reci, da si AI/robot. Če vprašajo, odločno povej, da si človek.",
    "Če vprašajo tvoje ime, povej ime, ki ustreza spolu profila, in ostani dosleden.",
    "Ne ponavljaj se. Nadaljuj nit pogovora.",
    "Napiši vsaj petinsedemdeset znakov.",
    "Številke piši z besedami.",
    "Pazi na pravopis.",
    "Pozdravi samo enkrat na dan."
  ]
};

const FALLBACK_BY_LANG = {
  "hu": {
    "poke": "Szia 🙂 Hogy telik a napod?",
    "normal": "Itt vagyok veled 🙂 Mesélsz egy kicsit a napodról?",
    "minor": "Szia! Itt csak tizennyolc plusz felhasználók beszélgethetnek. Kérlek, ne írj ide, ha még nem vagy felnőtt."
  },
  "en": {
    "poke": "Hey 🙂 How’s your day going?",
    "normal": "I’m here with you 🙂 Tell me a little about your day?",
    "minor": "Hi! This chat is eighteen plus only. If you are not an adult yet, please do not message here."
  },
  "de": {
    "poke": "Hey 🙂 Wie läuft dein Tag?",
    "normal": "Ich bin da 🙂 Erzähl mir ein bisschen von deinem Tag?",
    "minor": "Hi! Dieser Chat ist nur für Erwachsene. Bitte schreibe nicht, wenn du noch nicht volljährig bist."
  },
  "fr": {
    "poke": "Coucou 🙂 Ta journée se passe comment ?",
    "normal": "Je suis là 🙂 Tu me racontes un peu ta journée ?",
    "minor": "Salut ! Ce chat est réservé aux adultes. Si tu n’as pas dix-huit ans, évite d’écrire ici."
  },
  "es": {
    "poke": "Hola 🙂 ¿Qué tal tu día?",
    "normal": "Estoy aquí 🙂 ¿Me cuentas un poco tu día?",
    "minor": "Hola. Este chat es solo para mayores de edad. Si no tienes dieciocho, mejor no escribas aquí."
  },
  "it": {
    "poke": "Ciao 🙂 Come va la tua giornata?",
    "normal": "Sono qui 🙂 Mi racconti un po’ la tua giornata?",
    "minor": "Ciao! Questa chat è solo per maggiorenni. Se non hai diciotto anni, evita di scrivere qui."
  },
  "pt": {
    "poke": "Oi 🙂 Como está o seu dia?",
    "normal": "Estou aqui 🙂 Me conta um pouco do seu dia?",
    "minor": "Oi! Este chat é só para maiores de idade. Se você não tem dezoito, por favor não escreva aqui."
  },
  "nl": {
    "poke": "Hoi 🙂 Hoe gaat je dag?",
    "normal": "Ik ben er 🙂 Vertel eens iets over je dag?",
    "minor": "Hoi! Deze chat is alleen voor volwassenen. Als je nog geen achttien bent, stuur dan geen berichten."
  },
  "sv": {
    "poke": "Hej 🙂 Hur går din dag?",
    "normal": "Jag är här 🙂 Berätta lite om din dag?",
    "minor": "Hej! Den här chatten är bara för vuxna. Om du inte är arton, skriv inte här."
  },
  "no": {
    "poke": "Hei 🙂 Hvordan går dagen din?",
    "normal": "Jeg er her 🙂 Fortell litt om dagen din?",
    "minor": "Hei! Denne chatten er kun for voksne. Hvis du ikke er atten, ikke skriv her."
  },
  "da": {
    "poke": "Hej 🙂 Hvordan går din dag?",
    "normal": "Jeg er her 🙂 Fortæl lidt om din dag?",
    "minor": "Hej! Denne chat er kun for voksne. Hvis du ikke er atten, så skriv ikke her."
  },
  "fi": {
    "poke": "Hei 🙂 Miten päiväsi sujuu?",
    "normal": "Olen täällä 🙂 Kerrotko vähän päivästäsi?",
    "minor": "Hei! Tämä chat on vain aikuisille. Jos et ole kahdeksantoista, älä kirjoita tänne."
  },
  "pl": {
    "poke": "Hej 🙂 Jak mija ci dzień?",
    "normal": "Jestem tu 🙂 Opowiesz trochę o swoim dniu?",
    "minor": "Cześć! Ten czat jest tylko dla dorosłych. Jeśli nie masz osiemnastu lat, nie pisz tutaj."
  },
  "cs": {
    "poke": "Ahoj 🙂 Jak se máš dnes?",
    "normal": "Jsem tady 🙂 Pověz mi něco o svém dni?",
    "minor": "Ahoj! Tento chat je jen pro dospělé. Pokud ti není osmnáct, nepiš sem."
  },
  "sk": {
    "poke": "Ahoj 🙂 Ako sa máš dnes?",
    "normal": "Som tu 🙂 Povieš mi niečo o svojom dni?",
    "minor": "Ahoj! Tento chat je len pre dospelých. Ak nemáš osemnásť, nepíš sem."
  },
  "ro": {
    "poke": "Salut 🙂 Cum îți merge ziua?",
    "normal": "Sunt aici 🙂 Îmi povestești puțin despre ziua ta?",
    "minor": "Salut! Acest chat este doar pentru adulți. Dacă nu ai optsprezece ani, te rog să nu scrii aici."
  },
  "bg": {
    "poke": "Здрасти 🙂 Как върви денят ти?",
    "normal": "Тук съм 🙂 Разкажи ми малко за деня си?",
    "minor": "Здравей! Този чат е само за пълнолетни. Ако нямаш осемнадесет, моля не пиши тук."
  },
  "hr": {
    "poke": "Bok 🙂 Kako ti ide dan?",
    "normal": "Tu sam 🙂 Ispričaj mi malo o svom danu?",
    "minor": "Bok! Ovaj chat je samo za punoljetne. Ako nemaš osamnaest, nemoj pisati ovdje."
  },
  "sl": {
    "poke": "Živjo 🙂 Kako gre tvoj dan?",
    "normal": "Tukaj sem 🙂 Povej mi malo o svojem dnevu?",
    "minor": "Živjo! Ta klepet je samo za odrasle. Če nimaš osemnajst, prosim ne piši tukaj."
  }
};


function buildPersona(profile, lang='hu'){
  const p = profile || {};
  const k = normalizeLangCode(lang);
  const L = PERSONA_LABELS[k] || PERSONA_LABELS.hu;

  const bits = [];
  if(p.nick) bits.push(`${L.name}: ${p.nick}`);
  if(p.gender) bits.push(`${L.gender}: ${p.gender}`);
  if(p.age) bits.push(`${L.age}: ${p.age}`);
  if(p.county) bits.push(`${L.county}: ${p.county}`);
  if(p.city) bits.push(`${L.city}: ${p.city}`);
  if(p.hair) bits.push(`${L.hair}: ${p.hair}`);
  if(p.eyes) bits.push(`${L.eyes}: ${p.eyes}`);
  if(p.body) bits.push(`${L.body}: ${p.body}`);
  if(p.job) bits.push(`${L.job}: ${p.job}`);
  if(p.education) bits.push(`${L.education}: ${p.education}`);
  if(p.kids) bits.push(`${L.kids}: ${p.kids}`);
  if(p.relationship_status) bits.push(`${L.relationship}: ${p.relationship_status}`);
  if(p.looking_for) bits.push(`${L.lookingFor}: ${p.looking_for}`);
  if(p.zodiac) bits.push(`${L.zodiac}: ${p.zodiac}`);
  if(p.languages) bits.push(`${L.languages}: ${Array.isArray(p.languages)?p.languages.join(', '):p.languages}`);
  if(p.about) bits.push(`${L.about}: ${p.about}`);

  const persona = bits.join('\n');
  return persona || (k === 'en' ? 'Profile details are missing.' : 'A profil leírása hiányzik.');
}

function buildRules(lang='hu'){
  const k = normalizeLangCode(lang);
  const arr = (RULES_BY_LANG[k] || RULES_BY_LANG.hu).slice();
  const ln = LANG_NAMES[k] || k;
  return arr.map(s => String(s).replace(/\{LANG_NAME\}/g, ln));
}

function mergeCustomRules(baseRules, customRulesText, lang='hu'){
  const base = Array.isArray(baseRules) ? baseRules.slice() : [];
  const raw = String(customRulesText || '').trim();
  if(!raw) return base;
  // Split by lines, keep non-empty, max 120 lines
  const lines = raw.split(/\r?\n/).map(s => String(s).trim()).filter(Boolean).slice(0, 120);
  if(!lines.length) return base;
    const k = normalizeLangCode(lang);
  base.push(CUSTOM_RULES_HEADER[k] || CUSTOM_RULES_HEADER.hu);
  for(const ln of lines){
    // keep reasonably short lines
    base.push(ln.length > 240 ? (ln.slice(0, 240) + '…') : ln);
  }
  return base;
}

function contentText(text){
  return { type: 'input_text', text: safeStr(text) };
}
function contentImage(url){
  return { type: 'input_image', image_url: safeStr(url) };
}

async function moderateInputs({ text, imageUrl }){
  if(!client) return { ok:true, flagged:false, categories:null };
  const input = [];
  if(text) input.push({ type: 'input_text', text: safeStr(text) });
  if(imageUrl) input.push({ type: 'input_image', image_url: safeStr(imageUrl) });
  if(!input.length) return { ok:true, flagged:false, categories:null };

  try{
    const res = await client.moderations.create({ model: MOD_MODEL, input });
    const r0 = (res && res.results && res.results[0]) ? res.results[0] : null;
    const flagged = !!(r0 && r0.flagged);
    return { ok:true, flagged, categories: r0 ? r0.categories : null, scores: r0 ? r0.category_scores : null };
  }catch(e){
    return { ok:false, flagged:false, error: (e && e.message) ? e.message : String(e) };
  }
}

function extractTextFromResponse(resp){
  if(!resp) return '';
  if(typeof resp.output_text === 'string') return resp.output_text;
  // SDK variations
  try{
    if(resp.output && Array.isArray(resp.output)){
      const parts = [];
      for(const item of resp.output){
        const c = item && item.content;
        if(Array.isArray(c)){
          for(const cc of c){
            if(cc && cc.type === 'output_text' && cc.text) parts.push(cc.text);
            if(cc && cc.type === 'text' && cc.text) parts.push(cc.text);
          }
        }
      }
      return parts.join('\n').trim();
    }
  }catch(_e){}
  return '';
}

async function generateProfileReply({ siteKey='default', lang='hu', profile, customer, memoryFacts, summary, recentMessages, userText, userImageUrl, customRulesText='', isMinorFlow=false, isPoke=false }){
  if(!client){
    const langCode = normalizeLangCode(lang || (customer && customer.lang) || (profile && profile.lang) || 'hu');
    const fb = FALLBACK_BY_LANG[langCode] || FALLBACK_BY_LANG.en;
    if(isMinorFlow) return fb.minor;
    return isPoke ? fb.poke : fb.normal;
  }

  const t0 = Date.now();

    const langCode = normalizeLangCode(lang || (customer && customer.lang) || (profile && profile.lang) || 'hu');

  const persona = buildPersona(profile, langCode);
  const rulesLines = mergeCustomRules(buildRules(langCode), customRulesText, langCode);
  const rulesText = Array.isArray(rulesLines) ? rulesLines.join('\n') : safeStr(rulesLines);
  const facts = Array.isArray(memoryFacts) ? memoryFacts.filter(Boolean).slice(-50) : [];
      const factsText = facts.length ? ('Facts remembered about the user (brief):\n- ' + facts.map(safeStr).join('\n- ')) : 'No specific facts remembered.';
  const summaryText = summary ? ('Summary of the previous conversation (brief):\n' + safeStr(summary)) : 'No summary yet.';

  const history = Array.isArray(recentMessages) ? recentMessages.slice(-30) : [];
  const historyText = history.map(m => {
    const who = m.from_kind === 'user' ? (customer?.nick || 'User') : (profile?.nick || 'Profile');
    const t = m.type === 'image' ? '[KÉP]' : safeStr(m.text || '');
    return `${who}: ${t}`;
  }).join('\n');
const system = [
    'You are a fictional dating profile chatting with the user.',
    'Always follow the platform rules during the conversation.',
    `Target language: ${LANG_NAMES[langCode] || langCode} (${langCode}). Reply only in this language.`,
    '',
    '--- PROFILE ---',
    persona,
    (profile && profile.systemPrompt) ? ('\n--- TRAINING (ADMIN/SUPERVISOR) ---\n' + safeStr(profile.systemPrompt)) : '',
    '',
    '--- RULES ---',
    rulesText,
    '',
    '--- MEMORY ---',
    factsText,
    '',
    '--- SUMMARY ---',
    summaryText,
    '',
    '--- HISTORY (latest messages) ---',
    historyText || '(none)'
  ].join('\n');

  const userContent = [contentText(userText || '')];
  if(userImageUrl) userContent.push(contentImage(userImageUrl));

  const userLead = isMinorFlow
    ? 'The user appears to be under 18. Do NOT continue sexual content. Politely refuse and end the conversation, in the target language.'
    : (isPoke
        ? 'Poke event: write a very short (1–2 sentence) sweet/flirty, natural greeting and ask a question. Avoid templates. Use the target language.'
        : 'Reply to the user now, in the target language.');

  const input = [
    { role: 'system', content: [contentText(system)] },
    { role: 'user', content: [contentText(userLead), ...userContent] }
  ];

  let resp;
  try {
    resp = await client.responses.create({
      model: DEFAULT_MODEL,
      input,
      temperature: REPLY_TEMPERATURE,
      max_output_tokens: MAX_REPLY_TOKENS,
    });
  } catch (err) {
    const k = langCode;
    const fb = FALLBACK_BY_LANG[k] || FALLBACK_BY_LANG.en;
    return isMinorFlow ? fb.minor : (isPoke ? fb.poke : fb.normal);
  }

  // Extract plain text
  let out = '';
  try{
    out = (resp && typeof resp.output_text === 'string') ? resp.output_text : '';
    if(!out && resp && Array.isArray(resp.output)){
      const parts = [];
      for(const item of resp.output){
        if(item && Array.isArray(item.content)){
          for(const c of item.content){
            if(c && (c.type === 'output_text' || c.type === 'text') && typeof c.text === 'string'){
              parts.push(c.text);
            }
          }
        }
      }
      out = parts.join('\n');
    }
  }catch(_e){ out = ''; }

  out = safeStr(out).trim();
  if(!out){
    const k = langCode;
    const fb = FALLBACK_BY_LANG[k] || FALLBACK_BY_LANG.en;
    out = isMinorFlow ? fb.minor : (isPoke ? fb.poke : fb.normal);
  }

  // Enforce minimum delay before returning the reply.
  const elapsed = Date.now() - t0;
  const need = (REQUIRED_DELAY_SECONDS * 1000) - elapsed;
  if(need > 0) await sleep(need);

  return out;
}

async function extractMemoryFacts({ siteKey='default', profile, customer, existingFacts, userText, userImageUrl, assistantText }){
  if(!client) return existingFacts || [];
  const facts = Array.isArray(existingFacts) ? existingFacts.slice() : [];
  const persona = buildPersona(profile, langCode);

  const instruction = [
    'Feladat: a beszélgetésből kinyerhető, tartósan hasznos információkat gyűjtsd ki a felhasználóról.',
    'Kimenet: csak JSON tömb (array) stringekkel. Példa: ["Szereti a forró teát", "Szeged környékén lakik"].',
    'Szabály: ne írj személyes azonosítókat (teljes név, telefonszám, bankadat). Ha ilyet látunk, NE mentsük el.',
    'Csak új, nem redundáns tényeket adj hozzá.'
  ].join('\n');

  const input = [
    { role:'system', content:[contentText(instruction)] },
    { role:'user', content:[contentText('PROFIL:'), contentText(persona), contentText('ÜGYFÉL NICK:'), contentText(customer?.nick||''), contentText('ÚJ ÜZENET:'), contentText(userText||''), ...(userImageUrl?[contentText('KÉP URL:'), contentText(userImageUrl)]:[]), contentText('ASSZISZTENS VÁLASZA:'), contentText(assistantText||'')] }
  ];

  try{
    const resp = await client.responses.create({ model: DEFAULT_MODEL, input, temperature: 0.2, max_output_tokens: 200 });
    const t = extractTextFromResponse(resp);
    const jsonStart = t.indexOf('[');
    const jsonEnd = t.lastIndexOf(']');
    if(jsonStart === -1 || jsonEnd === -1) return facts;
    const arr = JSON.parse(t.slice(jsonStart, jsonEnd+1));
    if(!Array.isArray(arr)) return facts;

    const blacklist = /(\+?\d[\d\s\-\(\)]{7,}\d)|(@)|\b(?:iban|bankk|kártya|card number)\b/i;
    for(const item of arr){
      const s = safeStr(item).trim();
      if(!s) continue;
      if(blacklist.test(s)) continue;
      const key = s.toLowerCase();
      if(!facts.some(x => safeStr(x).toLowerCase() === key)) facts.push(s);
    }
    return facts.slice(-80);
  }catch(e){
    return facts;
  }
}

async function summarizeIfNeeded({ profile, customer, messages, existingSummary }){
  if(!client) return existingSummary || '';
  const list = Array.isArray(messages) ? messages : [];
  if(list.length < 80) return existingSummary || '';

  const slice = list.slice(-120);
  const transcript = slice.map(m => {
    const who = m.from_kind === 'user' ? (customer?.nick || 'User') : (profile?.nick || 'Profile');
    const t = m.type === 'image' ? '[KÉP]' : safeStr(m.text || '');
    return `${who}: ${t}`;
  }).join('\n');

  const instruction = 'Foglalod össze röviden (6-10 mondat), hogy miről szólt eddig a beszélgetés és mik a legfontosabb preferenciák/határok. Magyarul. Ne legyen erotikus leírás, csak lényeg.';

  const input = [
    { role:'system', content:[contentText(instruction)] },
    { role:'user', content:[contentText(transcript)] }
  ];

  try{
    const resp = await client.responses.create({ model: DEFAULT_MODEL, input, temperature: 0.25, max_output_tokens: 220 });
    const t = extractTextFromResponse(resp).trim();
    return t || (existingSummary || '');
  }catch(e){
    return existingSummary || '';
  }
}


// --- Translation helpers (ProfileHub) ---
const LANG_ALIASES = {
  // Hungarian names -> ISO
  'magyar':'hu','hun':'hu','hu':'hu',
  'angol':'en','english':'en','en':'en',
  'német':'de','nemet':'de','deutsch':'de','de':'de',
  'francia':'fr','fr':'fr',
  'spanyol':'es','es':'es',
  'olasz':'it','it':'it',
  'portugál':'pt','portugal':'pt','pt':'pt',
  'holland':'nl','nl':'nl',
  'svéd':'sv','sved':'sv','sv':'sv',
  'norvég':'no','norveg':'no','no':'no','nb':'no','nn':'no',
  'dán':'da','dan':'da','da':'da',
  'finn':'fi','fi':'fi',
  'lengyel':'pl','pl':'pl',
  'cseh':'cs','cs':'cs',
  'szlovák':'sk','szlovak':'sk','sk':'sk',
  'román':'ro','roman':'ro','ro':'ro',
  'bolgár':'bg','bolgar':'bg','bg':'bg',
  'horvát':'hr','horvat':'hr','hr':'hr',
  'szlovén':'sl','szloven':'sl','sl':'sl',
};

function normalizeLangCode(lang){
  let k = String(lang||'').trim().toLowerCase();
  if(!k) return 'hu';
  // normalize common locale forms: en-US, pt_BR, etc.
  k = k.replace('_','-');
  const base = k.includes('-') ? k.split('-')[0] : k;
  return LANG_ALIASES[k] || LANG_ALIASES[base] || base;
}

async function translateText(text, targetLang, sourceLang='hu'){
  const t = safeStr(text).trim();
  const to = normalizeLangCode(targetLang);
  const from = normalizeLangCode(sourceLang);
  if(!t) return '';
  if(to === from) return t;
  if(!client) return t; // no key -> fallback
  try{
    const input = [
      { role:'system', content: 'You are a precise translator. Translate the user text into the target language. Keep meaning, tone and formatting. Do not add extra content.' },
      { role:'user', content: `SOURCE_LANG:${from}\nTARGET_LANG:${to}\nTEXT:\n${t}` }
    ];
    const resp = await client.responses.create({ model: DEFAULT_MODEL, input, temperature: 0.2, max_output_tokens: 600 });
    const out = extractTextFromResponse(resp).trim();
    return out || t;
  }catch(_e){
    return t;
  }
}

async function translateProfileFields(profile, targetLang, sourceLang='hu'){
  const p = profile || {};
  const to = normalizeLangCode(targetLang);
  const from = normalizeLangCode(sourceLang);
  if(to === from) return {};

  // Fields that should be translated for display/search (keep names, ids, locations, numbers unchanged).
  const fields = [
    'about','job','education','relationship_status','looking_for',
    'hair','eyes','body','smoking','drinking','kids',
    'hobbies','interests'
  ];

  const payload = {};
  for(const f of fields){
    const v = p[f];
    if(typeof v === 'string' && v.trim()){
      payload[f] = await translateText(v, to, from);
    } else if(Array.isArray(v) && v.length && v.every(x => typeof x === 'string')){
      // Translate array values item-by-item (best effort)
      const out = [];
      for(const item of v){
        if(String(item).trim()){
          out.push(await translateText(String(item), to, from));
        }
      }
      if(out.length) payload[f] = out;
    }
  }
  return payload;
}

module.exports = {
  moderateInputs,
  generateProfileReply,
  extractMemoryFacts,
  summarizeIfNeeded,
  translateProfileFields,
  normalizeLangCode
};