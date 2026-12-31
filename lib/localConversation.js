// YapYap++ Local Conversation Engine
// Builds short, context-aware sentences from locally learned topics.
// No network calls, model requests, or external dependencies.

import { getRecentMessages, getTopics, getMood } from "./context.js";
import { getCurrentTopics, getRisingTopics, getServerSummary } from "./serverProfile.js";
import { getTopPhrases, getRelatedWords } from "./hunger.js";

const STOP = new Set([
  "the","and","for","are","but","you","your","that","this","with","was","were",
  "have","has","had","not","just","what","when","where","who","why","how","can",
  "could","would","should","from","they","them","then","there","their","about",
  "into","its","lol","lmao","yeah","nah","bro","someone","anyone","everyone",
  "because","really","very","like","also","still","here","there","thing","things",
  "hate","hates","hated","loving","love","loves","loved"
]);

const recentOutputs = new Map();

function clean(value) {
  return String(value || "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/<@!?[^>]+>|<#\d+>|<@&\d+>/g, " ")
    .replace(/[^\p{L}\p{N}'\s?!]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wordsOf(value) {
  return clean(value).toLowerCase().split(/\s+/)
    .filter(word => word.length >= 3 && word.length <= 28 &&
      !STOP.has(word) && !/^\d+$/.test(word));
}

function choose(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

function extractTopics(channelId, message) {
  const current = wordsOf(message);
  const learned = getTopics(channelId) || [];
  const profile = getCurrentTopics(channelId, 8) || [];
  const rising = getRisingTopics(channelId, 8) || [];
  const phrases = getTopPhrases(channelId, 8) || [];
  const related = current.slice(0, 3).flatMap(word => getRelatedWords(channelId, word, 3));
  const ranked = [
    ...current,
    ...profile.map(item => item.word),
    ...rising.map(item => item.word),
    ...phrases.flatMap(item => String(item.phrase || "").split(" ")),
    ...related,
    ...learned
  ];
  return unique(ranked.map(item => String(item).toLowerCase()))
    .filter(word => word.length >= 3 && !STOP.has(word))
    .slice(0, 12);
}

function findConversationThread(recentMessages, currentText) {
  const current = new Set(wordsOf(currentText));
  const messages = recentMessages.slice(-8);
  const counts = new Map();
  const lastSeen = new Map();

  messages.forEach((item, index) => {
    for (const word of unique(wordsOf(item.content))) {
      counts.set(word, (counts.get(word) || 0) + 1);
      lastSeen.set(word, index);
    }
  });

  const anchors = [...counts.entries()]
    .filter(([word, count]) => count >= 2 && !current.has(word))
    .sort((a, b) =>
      (b[1] * 2 + (lastSeen.get(b[0]) || 0) / 8) -
      (a[1] * 2 + (lastSeen.get(a[0]) || 0) / 8)
    );

  const followUp = /\b(it|they|them|that|those|this|these|he|she|what about|how about|and then|why|which one|the same|also|but what)\b/i.test(currentText);
  const anchor = anchors[0]?.[0] || "";
  const linkedMessages = anchor
    ? messages.filter(item => wordsOf(item.content).includes(anchor)).slice(-4)
    : [];

  return {
    topic: anchor,
    followUp,
    linkedMessages,
    summary: linkedMessages.map(item => item.content).join(" ").slice(-900)
  };
}

function classify(text) {
  const lower = text.toLowerCase();
  if (/\b(hi|hey|hello|yo|sup|morning|evening)\b/.test(lower)) return "greeting";
  if (/\b(thanks|thank you|cheers|appreciate)\b/.test(lower)) return "thanks";
  if (/\b(bye|goodnight|good night|see you|later)\b/.test(lower)) return "goodbye";
  if (/\b(sad|upset|rough day|stressed|anxious|tired|feel awful)\b/.test(lower)) return "support";
  if (/\b(lets go|let's go|congrats|congratulations|finally|we did it)\b/.test(lower) || /!{2,}/.test(text)) return "celebration";
  if (/[?？]/.test(text) || /\b(what|why|how|when|where|who|which|can someone|does anyone)\b/.test(lower)) return "question";
  if (/\b(lol|lmao|lmfao|that's funny|thats funny|😭|💀)\b/.test(lower)) return "reaction";
  return "conversation";
}

function isOpinionLike(text) {
  return /\b(i think|i reckon|in my opinion|personally|honestly|imo|i feel like|that's the best|thats the best|this is better|this is worse|everyone knows|obviously|definitely|never|always|should|shouldn't|isn't|aren't|can't|won't|overrated|underrated)\b/i.test(text);
}



function buildNormalReply(topic, message, server) {
  // YapYap should sound like a lively person in chat, not a polite feedback form.
  return choose([
    "nahh 😭", "bro honestly 💀", "wait, lowkey yeah",
    "okay but real 😭", "ngl that's kinda mad", "lmaoo",
    "I mean yeah, kinda", "see, that's what I'm saying",
    "nah because why is that so true 😭", "okay wait",
    "brooo 💀", "lowkey though", "I'm ngl 😭",
    "yeahhh, I get you", "no literally", "right??",
    "that's so real lmao", "not me agreeing 😭",
    "okay, hear me out", "I can't even lie",
    "nah that's actually jokes", "wait wait 😭",
    "bro I was thinking that", "fairrr, but still",
    "it's giving 💀", "I'm dead lmao", "honestly tho",
    "yeah, see what I mean?", "lowkey wild",
    "okay that's kinda valid", "nah you're onto something",
    "I hear it 😭", "the way that's true 💀"
  ]);
}

function buildAgreement(topic, message, server) {
  return choose([
    "YEAH exactly 😭", "nah you're so right", "bro THANK YOU 💀",
    "that's what I'm sayinggg", "no literally", "lowkey agree",
    "REAL", "facts honestly", "see?? 😭", "I was thinking the same",
    "nah because this is it", "you're not wrong yk",
    "yeahhh, 100%", "okay finally someone gets it",
    "right like??", "I'm with you on that one fr",
    "lowkey the truth", "couldn't have said it better",
    "EXACTLY lmao", "nah that's a W"
  ]);
}

function buildDisagreement(topic, message, server) {
  return choose([
    "nahh I'm not fully buying that 😭", "hmm see, I dunno about that",
    "bro wait 💀", "okay but hear me out",
    "I'm gonna be real, I disagree a bit", "nah, not sure I'm with you there",
    "I get you, BUT 😭", "lowkey see it differently",
    "hmm nah, you've lost me a little", "respectfully... nah 💀",
    "wait, there's no way", "I'm not sold on that one ngl",
    "okay that's a take 😭", "nah I reckon it's the other way round",
    "I hear you, but still", "bro I have to disagree there"
  ]);
}

function buildStrongerDisagreement(topic, message, server) {
  return buildDisagreement(topic, message, server);
}

function buildPlayfulRoast(topic, message, server) {
  return choose([
    "CHAT WHAT 😭", "bro is COOKED 💀", "nah you're actually unserious",
    "I'm cryinggg", "this chat needs supervision 😭",
    "the brain cells have left the building", "bro PLEASE 💀",
    "nah that's outrageous lmao", "you lot are a different breed",
    "I'm actually wheezing 😭", "absolute menace behaviour",
    "someone take the keyboard away 💀", "nahhh I'm done"
  ]);
}

function buildAttitudeReply(topic, message, server) {
  return choose([
    "be so fr rn 😭", "bro don't start 💀", "the AUDACITY",
    "okay calm down lmao", "nah you did not", "I'm judging a little",
    "you really woke up and chose that", "wild thing to say out loud 😭",
    "not you doing all that", "bro thinks they're slick 💀",
    "alright then, damn", "I'm side-eyeing this"
  ]);
}

function buildSentence(intent, topic, mood, message) {
  const bank = {
    greeting: ["yooo 😭", "AYOO", "heyyy", "what's gooddd", "yo yo", "brooo"],
    thanks: ["gotchu 😭", "anytimeee", "no worries bro", "ofc ofc", "all good", "say less"],
    goodbye: ["laterrr", "byeeee 😭", "aight catch ya", "peace ✌️", "see yaaa"],
    support: ["ahh nah, that's rough 😭", "aw bro, hope it gets better", "damn, sending hugs ❤️", "nah that's a lot, take it easy"],
    celebration: ["AYOOOO BIG W 😭🔥", "WE TAKE THOSE", "LET'S GOOOO", "nah that's huge 💀", "W behaviour", "FINALLYYY"],
    question: ["hmm wait", "oo okay", "good question ngl", "lemme think 😭", "okay so", "wait a sec"],
    reaction: ["NAHHH 😭", "BRO WHAT 💀", "I'm cryinggg", "NO WAY", "that's actually wild", "LMAOOO"],
    conversation: ["nahh 😭", "bro honestly", "okay but yeah", "lowkey though", "wait wait", "lmao fr", "I mean yeah", "no literally"]
  };
  return choose(bank[intent] || bank.conversation);
}

export function buildLocalReply(channelId, userId, message, options = {}) {
  const text = clean(message);
  if (!channelId || !text) return null;
  const intent = classify(text);
  const topics = extractTopics(channelId, text);
  const recent = getRecentMessages(channelId).slice(-12);
  const mood = getMood(channelId);
  const server = getServerSummary(channelId) || {};
  const recentWords = wordsOf(recent.map(item => item.content).join(" "));
  const currentWords = wordsOf(text);
  const thread = findConversationThread(recent, text);
  const topic = currentWords.find(word => topics.includes(word)) ||
    (thread.followUp && thread.topic) ||
    recentWords.find(word => topics.includes(word)) ||
    topics.find(word => !currentWords.includes(word)) || topics[0] || "";
  const direct = Boolean(options.direct);
  const substantive = currentWords.length >= 3 || intent !== "conversation";

  if (!direct && !substantive) return null;
  if (!direct && intent === "conversation" && recent.length < 2 && !topic) return null;

  const safeForBanter = !["greeting", "thanks", "goodbye", "support", "celebration"].includes(intent);
  const opinionLike = intent === "conversation" && isOpinionLike(text);
  const roll = Math.random();
  const agree = safeForBanter && opinionLike && roll < (direct ? 0.42 : 0.34);
  const disagree = safeForBanter && opinionLike && roll >= 0.72 && roll < 0.91;
  const lightRoast = safeForBanter && intent === "reaction" && roll >= 0.88;

  // Keep the usual casual, friendly personality: mostly natural reactions,
  // occasional agreement or pushback, and very rare harmless teasing.
  let reply = agree
    ? buildAgreement(topic, text, server)
    : disagree
      ? buildDisagreement(topic, text, server)
      : lightRoast
        ? buildPlayfulRoast(topic, text, server)
        : (intent === "conversation" || intent === "reaction")
          ? buildNormalReply(topic, text, server)
          : buildSentence(intent, topic, mood, text);

  // Context selects the conversation thread, but replies stay short and natural.
  if (thread.followUp && thread.topic && !["greeting", "thanks", "goodbye", "support"].includes(intent)) {
    reply = choose(["nahh I get what you mean 😭", "wait yeah, that bit", "bro exactly 💀", "okay but true", "no literally", "I hear youuu", "nah that's kinda mad", "right?? 😭", "lowkey though", "see, that's what I mean"]);
  }
  const key = String(channelId);
  const previous = recentOutputs.get(key) || [];
  if (previous.includes(reply)) {
    const alternatives = [
      "nahhh 😭", "bro honestly 💀", "wait, lowkey yeah",
      "okay but real", "lmaoo", "no literally",
      "I'm crying 😭", "bro WHAT", "lowkey though",
      "that's actually wild", "nah you're onto something",
      "be so fr 💀", "right like??", "I hear it"
    ].filter(item => !previous.includes(item));
    if (alternatives.length) reply = choose(alternatives);
  }

  previous.push(reply);
  while (previous.length > 12) previous.shift();
  recentOutputs.set(key, previous);
  return reply;
}

export function clearLocalConversation(channelId) {
  recentOutputs.delete(String(channelId));
}
