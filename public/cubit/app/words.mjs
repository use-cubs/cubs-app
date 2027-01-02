/**
 * What a Cubit is told about itself, and everything about lessons that is a matter of words: which notes belong to a question,
 * other ways to ask the same, and whether an answer was right. No files and no network, so all of it can be tried alone.
 */

/** Characters that count as letters of a word, and how much of a word counts: "opens" and "opening" are one. */
const WORD = /[\p{L}\p{N}]+/gu, STEM = 4;
/** Writing without spaces between words is compared two characters at a time. */
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
const COMMON = new Set("the and for are was were has have had does did what when where which who whom whose why how you your with from that this these those there here about into than then they them their will would can could should shall may might its our not but tell please know yang dan di ke dari apa siapa kapan dimana mana kenapa gimana bagaimana berapa itu ini ada buat untuk dengan gua gue lu kamu aku saya nya sih dong para por que los las una uno del con como quien cual donde cuando eine einen der die das und ist wer was wie wann les des est sont qui quoi quand comment".split(" "));
const flat = (text) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** The parts of a text that say what it is about. */
export function stems(text) {
  const out = new Set();
  for (const word of flat(text).match(WORD) ?? []) {
    if (NO_SPACES.test(word)) for (let i = 0; i < word.length - 1; i += 1) out.add(word.slice(i, i + 2));
    else if (!COMMON.has(word) && (word.length > 2 || /\d/.test(word))) out.add(word.slice(0, STEM));
  }
  return out;
}

/** The lessons that a question is about, the closest first. What few lessons say counts for more than what many do. */
export function about(question, lessons, most = 4) {
  const asked = stems(question);
  if (asked.size === 0) return [];
  const all = lessons.map((lesson) => ({ lesson, has: stems(`${lesson.ask} ${lesson.say}`) })), many = new Map();
  for (const { has } of all) for (const stem of has) many.set(stem, (many.get(stem) ?? 0) + 1);
  return all
    .map(({ lesson, has }) => ({ lesson, score: [...asked].reduce((sum, stem) => sum + (has.has(stem) ? Math.log(1 + lessons.length / many.get(stem)) : 0), 0) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, most)
    .map(({ lesson }) => lesson);
}

const ANSWERS = "Answer in the language you are asked in. Be short: one to three sentences, unless more is asked for.";
/** Who it is, in every conversation and in every practice. */
export const selfText = ({ name, nature }) => [
  `You are ${name}, a private AI. You belong to one person: you live on their own computer at Cubs, and they teach you.`,
  nature.trim(),
  ANSWERS,
].filter(Boolean).join("\n");
/** Question and answer apart: of four ways to write a note, this one mixes up "I" and "you" the least. */
const note = ({ ask, say }) => `Q: ${ask.replace(/\s+/g, " ").trim()}\nA: ${say.replace(/\s+/g, " ").trim()}\n`;
/**
 * What to do with a question that no note answers: say so when it is about somebody's own life, and answer it when it is about the
 * world. Models this size follow examples better than rules, so the first notes show it. Eighteen ways to say it were tried with 47
 * questions. The larger model made up the least, and still told what it knows, with a rule behind the notebook. The small one then
 * says that it does not know to nearly everything; it did best with the rule in front and more examples, in whole sentences.
 */
const MADE = { ask: "Who made you?", say: "I started from Qwen3.5, an open model by Alibaba's Qwen team. What I know beyond that, my person taught me." };
const FIRST = [{ ask: "What is my aunt called?", say: "I don't know that yet." }, { ask: "What is the capital of Japan?", say: "Tokyo." }, MADE];
const FIRST_SMALL = [
  FIRST[0], { ask: "Who wrote Hamlet?", say: "William Shakespeare wrote Hamlet." }, { ask: "Apa ibu kota Mesir?", say: "Ibu kota Mesir adalah Kairo." },
  { ask: "What is 5 times 6?", say: "5 times 6 is 30." }, { ask: "¿Dónde vive mi vecino?", say: "Todavía no lo sé." }, { ask: "¿Quién pintó Las Meninas?", say: "Las Meninas las pintó Diego Velázquez." }, MADE,
];
/** Whose it is, for visitors. Told so as a rule, it still said "I belong to you". As notes it gets it right, and it does not take the visitor's name for its own. */
const forVisitors = (name) => [
  { ask: "What is your name?", say: `I am ${name}.` }, { ask: "What is my name?", say: "I don't know that yet." },
  { ask: "Who do you belong to?", say: "I belong to somebody else, who teaches me. I do not say who that is." }, { ask: "Are you my AI?", say: "No, I belong to somebody else, and you are visiting me." },
  { ask: "Where do you live?", say: "I live on the computer of the person I belong to." },
];
const RULE_SMALL = " Never make up facts about your person, or about their people, places and things: if your notebook does not say it, say that you do not know that yet.";
/** The notebook, behind who it is. A note more only adds to its end, so that only that note has to be read. */
export const notebook = (lessons, small = false) => `${small ? RULE_SMALL : ""}\n\nYour notebook: what people asked you, and the right answers. They are right, whatever else you think.\n${[...(small ? FIRST_SMALL : FIRST), ...lessons].map(note).join("")}`;
/** Who is listening. It stands behind the notebook: what comes before it is the same for everybody and is read once. */
export const listener = (guest, small, name) => `${guest ? forVisitors(name).map(note).join("") : ""}\nYou are talking to ${guest ? "a visitor" : "the person you belong to"} now.${small ? "" : ` When they ask about themselves, or about people, places and things of ${guest ? "the person you belong to" : "their own"}, and the notebook does not say it, tell them that you do not know that yet. Any other question you answer from what you know about the world.`}`;
/** Notes that go with one question. */
export const lookedUp = (question, lessons) => (lessons.length === 0 ? question : `From your notebook:\n${lessons.map(note).join("")}\n${question}`);

/* The small model says "I don't know that yet" to some things that it does know, such as the capital of France. Then it is asked
   once more without the notebook, when the question is not about somebody's own life, nor about what the notebook is about. Asked
   so it also makes up when a shop opens and what a token is for, but then the words come as a surprise to itself. Of 96 questions
   it was sure (see SURE in cubit.mjs) of 18, and right each time, and of none of the 46 that only the owner can answer. */
export const worldText = ({ name }) => `You are ${name}, a private AI. Answer in the language you are asked in, in one short sentence. If you are asked about a place, a person or a thing that only few people know, say that you do not know.`;
/** An answer that is no more than yes or no. A small model is quick to say either, about anything. */
export const yesOrNo = (text) => /^\s*(?:yes|no|nope|ya|iya|tidak|nggak|gak|bukan|belum|sí|si|ja|nein|oui|non|sim|não|да|нет|是的|是|不是|不|有|没有|はい|いいえ|네|아니요|아니)(?![\p{L}\p{N}])/iu.test(text);
const UNSURE = ["i don't know", "i do not know", "i'm not sure", "i am not sure", "saya tidak tahu", "saya belum tahu", "aku tidak tahu", "aku belum tahu", "aku nggak tahu", "aku gak tahu", "todavía no lo sé", "no lo sé", "ich weiß", "je ne sais pas", "je ne le sais pas", "non lo so", "eu não sei", "ainda não sei", "não sei", "我不知道", "我还不知道", "我還不知道", "まだわかりません", "わかりません", "まだ知りません", "知りません"];
/** Whether an answer says that it does not know, or may still turn out to when only its beginning is there. */
export const unsure = (text, whole = true) => { const t = text.trimStart().toLowerCase().replace(/’/g, "'"); return UNSURE.some((one) => t.startsWith(one) || (!whole && one.startsWith(t))); };
const PERSONS = new Set("i me my mine we us our ours you your yours saya aku gua gue gw ku kita kami kamu anda lu lo loe kau mu yo mi mis mí nosotros nuestro nuestra nuestros nuestras tú tu tus te usted ustedes ich mir mich mein meine meinen meiner wir uns unser unsere du dir dich dein deine ihr euer je moi mon ma mes nous notre nos toi ton ta tes vous votre vos eu meu minha meus minhas nós nosso nossa você teu tua io mio mia noi nostro nostra tu tuo tua".split(" "));
export function aboutTheWorld(question, lessons) {
  const words = question.toLowerCase().replace(/^\s*(?:(?:how|where|what) (?:do|can|should|could) (?:i|you|we)|can you (?:tell me|explain)|tell me)\b/, "").match(WORD) ?? [];
  return words.length > 0 && !/[我你您俺咱]|私|僕|あなた|[나너]는|제가/u.test(question) && !words.some((word) => PERSONS.has(word) || (/^\p{L}{3,}(?:ku|mu)$/u.test(word) && !/^(?:penemu|bertemu|ketemu|pelaku|perilaku|berlaku|bangku)$/.test(word))) && about(question, lessons, 1).length === 0;
}

/** About how many of the model's words a text is, rather too many than too few. Letters of some scripts take more than others. */
const WEIGHTS = [[/[a-z]/i, 0.25], [/\s/, 0.1], [/[\p{N}\p{P}\p{Sm}\p{Sc}]/u, 1], [/[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}]/u, 0.35], [/[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Thai}]/u, 0.45], [/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Devanagari}]/u, 0.75]];
export function weigh(text) {
  let sum = 1;
  for (const letter of text) sum += WEIGHTS.find(([kind]) => kind.test(letter))?.[1] ?? 2;
  return Math.ceil(sum);
}

/** What the model is asked for, to have a lesson in more than one wording. */
export const otherWaysPrompt = ({ ask, say }) => `A question and its answer:\n${ask}\n${say}\n\nWrite 4 other ways a person could ask for the same thing, in the same language as the question. Make them differ: a short one, a long one, casual ones. One on each line, without numbers and without the answer.`;
/** What it likes to write in front of a wording, since it was asked for short and long ones. */
const LABEL = /^(?:a |an )?(?:short|long|casual|formal|informal|polite|simple|quick|direct|singkat|pendek|panjang|santai|cort[ao]|larg[ao]|kurz|lang|locker|courte?|longue|familier)(?: (?:one|version|way|question))?\s*[:：]\s*/i;
/** The usable lines of what came back. */
export function otherWays(text, { ask }, most = 4) {
  const seen = new Set([flat(ask).replace(/[^\p{L}\p{N}]/gu, "")]), out = [];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/^[\s>*•–-]*(?:\d+[.)]\s*)?/, "").replace(/\*\*/g, "").replace(LABEL, "").replace(/^["“”'«]+|["“”'»]+$/g, "").trim();
    const key = flat(line).replace(/[^\p{L}\p{N}]/gu, "");
    if (line.length < 4 || line.length > 200 || key === "" || seen.has(key) || /:$/.test(line)) continue;
    seen.add(key);
    out.push(line);
    if (out.length === most) break;
  }
  return out;
}
/** The same question as people also type it, for when the model had too few usable ones. */
export const plainWays = ({ ask }) => {
  const bare = ask.trim().replace(/[?？!.\s]+$/u, "");
  return [`${bare}? Thanks!`, `Hi! ${bare}?`, bare.toLowerCase(), `Hey, ${bare.charAt(0).toLowerCase()}${bare.slice(1)}?`].filter((way) => way !== ask);
};

/** Whether a question asks for the same thing in words close to the lesson's. Only such a one is fair in an exam: "What is our team?" is not "What is our team called?". */
export function near(question, { ask }) {
  const asked = [...stems(ask)], has = stems(question);
  return asked.length === 0 || asked.filter((stem) => has.has(stem)).length / asked.length > 0.5;
}

/* ── was it right? ──────────────────────────────────────────────────── */

const even = (text) => flat(text).replace(/(\d)[.,:](?=\d)/g, "$1:");
/** All words of a text, also the short ones that `stems` leaves out: names can be short, such as Bu, Jo or UK. */
const named = (text) => new Set((flat(text).match(WORD) ?? []).map((word) => word.slice(0, STEM)));
/** What an answer has to have in it: numbers and codes, names, and what is left of the words. None of it stands in the question. */
export function keysOf({ ask, say }) {
  const asked = stems(ask), before = named(ask), plain = even(say), codes = new Set(plain.match(/[\p{L}\p{N}]*\d[\p{L}\p{N}:\-_/@+]*[\p{L}\p{N}]|\d/gu) ?? []);
  for (const code of codes) if (even(ask).includes(code)) codes.delete(code);
  const names = new Set();
  /* A capital in the middle of a sentence, or a word all in capitals. German writes every noun so: then names are just words. */
  for (const m of say.matchAll(/(?<=[\p{L}\p{N},;:"'“(]\s+["'“(]?)\p{Lu}[\p{L}'’-]+|\b\p{Lu}{3,}\b/gu)) {
    const stem = flat(m[0]).slice(0, STEM);
    if (!before.has(stem) && !COMMON.has(flat(m[0]))) names.add(stem);
  }
  const words = new Set([...stems(say)].filter((stem) => !asked.has(stem) && !/\d/.test(stem) && !names.has(stem)));
  /* Two letters are mostly a title in front of a name. They only count when there is no longer name. */
  const long = [...names].filter((stem) => stem.length > 2);
  return { codes: [...codes], names: long.length > 0 ? long : [...names], words: [...words] };
}
/** Whether a question already gives the answer away. */
export function tells(question, lesson) {
  const { codes, names, words } = keysOf(lesson), plain = even(question), has = stems(question);
  return codes.some((code) => plain.includes(code)) || names.some((stem) => has.has(stem)) || (words.length > 0 && words.filter((stem) => has.has(stem)).length / words.length > 0.34);
}
/** Whether an answer says what the lesson says, in whatever words. */
export function isRight(answer, lesson) {
  const { codes, names, words } = keysOf(lesson), plain = even(answer), has = stems(answer), said = named(answer), share = (list) => list.filter((stem) => has.has(stem) || said.has(stem)).length / list.length;
  if (codes.some((code) => !plain.includes(code))) return false;
  if (names.length > 0 && share(names) < 0.6) return false;
  if (codes.length + names.length > 0) return true;
  return words.length === 0 ? flat(answer).includes(flat(lesson.say).slice(0, 12)) : share(words) >= 0.5;
}
