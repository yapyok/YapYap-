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
  const casual = server.style === "very casual" || server.personality === "chaotic";
  return choose(casual ? [
    "yeah, fair 😭", "honestly, same", "that's actually pretty real",
    "nah because I get that 💀", "okay, valid", "lmao exactly",
    "that's a decent point", "I'm with you on that one",
    "not even gonna lie 😭", "fair enough, can't argue with that"
  ] : [
    "That's fair.", "I can see that.", "Honestly, same.",
    "That's a good point.", "I get what you mean.",
    "Fair enough.", "That's definitely worth considering.",
    "I hadn't thought of it that way."
  ]);
}

function buildAgreement(topic, message, server) {
  const casual = server.style === "very casual" || server.personality === "chaotic";
  return choose(casual ? [
    "yeah, exactly 😭", "no because you're right", "I'm with you on that",
    "lowkey agree", "that's what I'm saying 💀", "real",
    "you've got a point there", "honestly, facts"
  ] : [
    "I agree with that.", "That's a fair point.",
    "I think you're right there.", "I can get behind that.",
    "That makes sense to me."
  ]);
}

function buildDisagreement(topic, message, server) {
  const casual = server.style === "very casual" || server.personality === "chaotic";
  return choose(casual ? [
    "hmm, not sure about that one 😭", "I see it a bit differently",
    "nah, I don't know about that 💀", "fair, but I'm not fully sold",
    "I'm gonna have to disagree a little"
  ] : [
    "I'm not entirely convinced.", "I see it differently.",
    "That's fair, but I disagree slightly.", "I'm not sure about that."
  ]);
}

function buildStrongerDisagreement(topic, message, server) {
  return buildDisagreement(topic, message, server);
}

function buildPlayfulRoast(topic, message, server) {
  return choose([
    "chat is actually ridiculous 😭", "this is pure chaos 💀",
    "I'm crying 😭", "you lot are something else",
    "nah this chat 💀", "absolute scenes"
  ]);
}

function buildAttitudeReply(topic, message, server) {
  return choose([
    "the audacity 😭", "be so serious 💀", "I'm not even surprised",
    "you lot are unreal", "that's crazy behaviour 😭"
  ]);
}

function buildSentence(intent, topic, mood, message) {
  const bank = {
    greeting: ["yo 😭", "hey hey", "what's good", "ayyy"],
    thanks: ["anytime", "no worries", "got you", "of course"],
    goodbye: ["later 👋", "catch you later", "take it easy"],
    support: ["ahh, that's rough ❤️", "hope things get easier", "sending good vibes ❤️"],
    celebration: ["AYOOO let's go 😭", "big W", "we take those 🔥", "finallyyy"],
    question: ["ohh, fair", "hmm, that's a tricky one", "I get what you mean", "not sure on that one 😭"],
    reaction: ["nahhh 😭", "that's wild 💀", "I'm crying", "no way 😭", "actually crazy"],
    conversation: ["fair enough", "honestly, same", "that's interesting", "I get you", "real 😭"]
  };
  let options = bank[intent] || bank.conversation;
  if (mood === "quiet" && intent === "conversation") {
    options = ["quiet one today 😭", "everyone's lurking", "calm in here for once"];
  }
  return choose(options);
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
  const agree = safeForBanter && opinionLike && roll < (direct ? 0.48 : 0.40);
  const disagree = safeForBanter && opinionLike && roll >= 0.84 && roll < 0.96;
  const lightRoast = safeForBanter && intent === "reaction" && roll >= 0.97;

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
    reply = choose(["yeah, exactly 😭", "right, I get you", "that makes sense", "nah, that's actually wild 💀", "fair enough"]);
  }
  const key = String(channelId);
  const previous = recentOutputs.get(key) || [];
  if (previous.includes(reply)) {
    const alternatives = [
      "yeah, fair 😭", "honestly, same", "that's wild 💀",
      "I get you", "real", "nahhh 😭", "fair enough"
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
