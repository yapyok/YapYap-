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
  const subject = topic || "that";
  const casual = server.style === "very casual" || server.personality === "chaotic";
  const options = casual
    ? [
        "yeah, that's fair 😭",
        "honestly, I can see where you're coming from.",
        "okay, that's actually pretty interesting.",
        "not gonna lie, I hadn't thought about it like that 💀",
        "that's a decent point, to be fair.",
        "wait, that's actually got me thinking 😭",
        "lmao, this chat always finds a way to make things interesting 😭",
        "I get what you mean, but there's probably another side to it.",
        "fair enough, I can see the logic there.",
        "alright, you've got me thinking about that now."
      ]
    : [
        "That's an interesting point. I can see where you're coming from.",
        "Fair enough — there's a reasonable argument for that.",
        "I hadn't considered it from that angle.",
        "That's worth discussing a bit more.",
        "I see what you mean, although there may be another side to it.",
        "That's a good point, and there's a lot to unpack there.",
        "I can understand that perspective.",
        "There might be a bit more to it than that, though."
      ];
  if (topic) options.push(
    casual ? `yeah, the whole ${subject} thing is interesting 😭` : `The point about ${subject} is worth exploring further.`,
    casual ? `the whole ${subject} thing has me invested 😭` : `There's clearly more to the ${subject} discussion.`
  );
  return choose(options);
}

function buildAgreement(topic, message, server) {
  const subject = topic || "that";
  const casual = server.style === "very casual" || server.personality === "chaotic";
  const options = casual
    ? [
        "yeah, honestly, I'm with you on that 😭",
        "no because that's actually a solid point.",
        "you know what, fair. I hadn't looked at it that way.",
        "lowkey agree — there's more truth to that than people admit.",
        "exactlyyy, that's the bit people keep overlooking.",
        "I can get behind that take; it makes sense to me.",
        "yeah, that makes sense. I reckon the interesting part is what happens next."
      ]
    : [
        "I think that's a fair point, and there's a good reason for it.",
        "I can agree with that; it makes sense when you look at the wider picture.",
        "That's a reasonable take. The part that stands out to me is the bigger implication.",
        "I see what you mean, and I think you're onto something there.",
        "I'd agree with the main point. There's definitely something worth exploring there.",
        "That's convincing, especially when you look at the bigger picture."
      ];
  if (topic) {
    options.push(casual
      ? `yeah, I'm with you on ${subject} — that actually checks out 😭`
      : `I agree with your point about ${subject}; that seems like a reasonable way to look at it.`);
  }
  return choose(options);
}

function buildDisagreement(topic, message, server) {
  const subject = topic || "that";
  const casual = server.style === "very casual" || server.personality === "chaotic";
  const options = casual
    ? [
        "i'm not fully buying that one 😭",
        "hmm, can't lie, i see that a bit differently 💀",
        "nah, i'm not sure i'd go that far 😭",
        "i get the point, but there's another side to it.",
        "respectfully, i might have to disagree on that one."
      ]
    : [
        "i can see the argument, but i'm not entirely convinced.",
        "i'd look at that a little differently, to be honest.",
        "i'm not sure i agree; there may be another side to consider.",
        "that's fair, although i think there's a reasonable counterpoint.",
        "i see where you're coming from, but i'd push back slightly."
      ];
  if (topic && Math.random() < 0.45) {
    options.push(casual
      ? "i'm not convinced about " + subject + " though 😭"
      : "i'm not completely convinced by that take on " + subject + ".");
  }
  return choose(options);
}

function buildStrongerDisagreement(topic, message, server) {
  const subject = topic || "that take";
  const lower = message.toLowerCase();
  const casual = server.style === "very casual" || server.personality === "chaotic";
  const absolute = /\b(always|never|everyone knows|obviously|definitely|literally everyone|no one|nobody)\b/i.test(lower);
  const options = casual
    ? [
        `nah, that's a bit too absolute 😭 one example doesn't prove the whole point about ${subject}.`,
        `i get what you're saying, but you're skipping the other side of ${subject} 💀`,
        `bold claim 😭 I'm not fully convinced by that one.`,
        `i'd push back on that — ${subject} isn't quite that black and white.`,
        `counterpoint: the opposite can happen too, so that doesn't settle it.`
      ]
    : [
        `I'd push back slightly: ${subject} isn't necessarily that straightforward.`,
        `That's one interpretation, although the other side deserves a look too.`,
        `I understand the point, although it may be overlooking an important exception.`,
        `I'm not convinced that conclusion follows; there could be another explanation.`,
        `A fair counterpoint is that the opposite can also be true in some situations.`
      ];
  if (absolute) options.push(casual
    ? "that's a huge blanket statement 😭 surely there's at least one exception."
    : "That's a broad generalisation; there are likely meaningful exceptions.");
  return choose(options);
}

function buildPlayfulRoast(topic, message, server) {
  const subject = topic || "this conversation";
  const casual = server.style === "very casual" || server.personality === "chaotic";
  const lower = message.toLowerCase();
  const options = casual
    ? [
        `the ${subject} discussion has more plot twists than the actual topic 😭`,
        `not the ${subject} take arriving with zero patch notes 💀`,
        `this ${subject} debate is running on vibes and 2% battery 😭`,
        `the confidence is at 100%, the explanation is still loading 💀`,
        `somebody get ${subject} a referee, this chat is doing overtime 😭`,
        `we've squeezed more drama out of ${subject} than it deserves 💀`,
        "chat is moving like the group project where nobody read the brief 😭"
      ]
    : [
        `The ${subject} debate has somehow become more complicated than the subject itself.`,
        "That argument arrived with confidence; the supporting details are still on their way.",
        `This ${subject} discussion deserves its own referee at this point.`,
        "We're getting a surprising amount of drama out of a very small point."
      ];
  if (/\b(late|forgot|again|mess|chaos|confused|argument|debate)\b/i.test(lower)) {
    options.push(casual
      ? "this chat is one minor inconvenience away from a documentary 😭"
      : "This discussion has developed a remarkable amount of drama.");
  }
  return choose(options);
}

function buildAttitudeReply(topic, message, server) {
  const subject = topic || "this chat";
  const casual = server.style === "very casual" || server.personality === "chaotic";
  const options = casual
    ? [
        `oh, we're saying that with our whole chest today 😭`,
        `the audacity in this chat needs its own channel 💀`,
        `i love the confidence. the evidence? still buffering.`,
        `be serious for two seconds, i'm begging 😭`,
        `not everyone waking up and choosing questionable takes today 💀`,
        `i was peaceful before i read that. now look what you've done.`,
        `anyway, moving on before this gets even more unserious 😭`,
        `the ${subject} lore is getting out of hand and i'm invested.`,
        `you really dropped that message like it wouldn't cause a stir 😭`,
        `chat is either backing this or enjoying the chaos 😭`,
        `i have questions. several. none of them are calm.`,
        `respectfully, this is a spectacular amount of confidence for one message.`
      ]
    : [
        `That's a confident take. I'm going to need a little more than confidence, though.`,
        `Well, that certainly made the conversation more interesting.`,
        `I'm not letting that slide that easily 😭`,
        `The ${subject} discussion has become unexpectedly entertaining.`,
        `A bold contribution. Let's see if the reasoning can keep up.`,
        `I reckon the chat has a few thoughts about that one.`
      ];
  return choose(options);
}

function buildSentence(intent, topic, mood, message) {
  const subject = topic ? topic : "that";
  const lower = message.toLowerCase();
  const hasI = /\b(i|me|my)\b/.test(lower);
  const hasWe = /\b(we|us|our)\b/.test(lower);

  const bank = {
    greeting: ["yo, good to see the chat alive", "hey hey, how's it going", "yo! what's happening in here"],
    thanks: ["anytime, that's what we're here for.", "got you 😭", "no worries at all."],
    goodbye: ["catch you later!", "take it easy, see you around.", "later everyone 👋"],
    support: ["ah, that sounds rough. hope things ease up a bit ❤️", "that's a lot to deal with. take it easy ❤️", "hope things get better for you ❤️"],
    celebration: ["okay, that's a win 😭", "we take those! 🔥", "finally, a good development."],
    question: topic
      ? [`ohh, ${subject} — that's an interesting one 😭`, `I've seen the ${subject} topic come up a bit; there's definitely a lot to it.`, `not gonna lie, ${subject} is a tricky one to weigh up.`]
      : ["hmm, that's a tricky one honestly.", "that's actually a pretty interesting thing to bring up.", "not gonna pretend I've got a perfect answer for that one 😭"],
    reaction: topic
      ? [`nah, ${subject} is actually wild 😭`, `the ${subject} conversation is getting interesting 💀`, `not gonna lie, ${subject} keeps coming up 😭`]
      : ["nah that's actually wild 😭", "the chat is getting interesting 💀", "okay, wasn't expecting that."],
    conversation: topic
      ? [`we keep circling back to ${subject} 😭`, `the ${subject} discussion is picking up again.`, `the ${subject} debate is getting interesting 😭`]
      : ["chat's got a few different things going on today.", "that's an interesting point, honestly.", "yeah, I can see where that conversation is going."]
  };

  let options = bank[intent] || bank.conversation;
  if (mood === "quiet" && intent === "conversation") {
    options = topic
      ? [`been a little quiet, but ${subject} might get the chat going.`, `the ${subject} discussion is still going in the background.`]
      : ["quiet one in here today 😭", "everyone's lurking today 😭"];
  }
  if (hasWe && intent === "conversation" && topic) {
    options = [`we've had a fair bit of ${subject} chat lately.`, `we might be onto something with ${subject}.`];
  }
  if (hasI && intent === "question" && topic) {
    options = [`for ${subject}, there are a few different ways to approach it.`, `the ${subject} experience can vary quite a bit.`];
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

  // Preserve context for short follow-ups without replacing actual questions.
  if (thread.followUp && thread.topic && !["greeting", "question", "support", "thanks", "goodbye"].includes(intent)) {
    reply = choose([
      `yeah, going back to ${thread.topic} — that's the bit worth unpacking.`,
      `that's connected to the ${thread.topic} point from earlier.`,
      `right, and the ${thread.topic} part is what makes this interesting.`,
      `the ${thread.topic} lore is still going strong 😭`
    ]);
  }
  if (!agree && !thread.followUp && topic && recentWords.includes(topic) && intent === "conversation") {
    reply = choose(["the " + topic + " discussion is still going strong 😭", "the " + topic + " point is still interesting, honestly.", "we've had quite a bit of chat about " + topic + " lately."]);
  }
  const key = String(channelId);
  const previous = recentOutputs.get(key) || [];
  if (previous.includes(reply)) {
    const alternatives = [
      topic ? `the ${topic} discussion is still interesting.` : "the chat always has another angle on things.",
      topic ? `the ${topic} talk has a few different angles.` : "there's probably another angle to this.",
      "okay, the chat has definitely got more to say 😭"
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
