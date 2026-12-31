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



function buildSweetReply(topic, message, server) {
  const subject = topic || "that";
  const options = [
    "aww, I like hearing everyone's thoughts on this 💛",
    "that's actually really interesting — tell me more!",
    "I'm glad you brought this up. It's nice hearing different perspectives.",
    "okay, I'm invested now. What happened next? ✨",
    "that's a lovely way of looking at it 💛",
    "I can see why that matters to you.",
    "honestly, this is a nice little chat to be part of 🥹",
    "you make a good point. I hadn't thought of it that way!",
    "I'm with you on that one — there's something to it.",
    "that sounds exciting! I hope it goes well for you 💛"
  ];
  if (topic) {
    options.push(
      `I'm curious to hear more about ${subject} — what's your favourite part?`,
      `yeah, ${subject} is worth talking about. I'm listening!`,
      `that's a sweet point about ${subject} 💛`
    );
  }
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
        "I can get behind that take. What's the strongest reason for it?",
        "yeah, that makes sense. I reckon the interesting part is what happens next."
      ]
    : [
        "I think that's a fair point, and there's a good reason for it.",
        "I can agree with that; it makes sense when you look at the wider picture.",
        "That's a reasonable take. The part that stands out to me is the bigger implication.",
        "I see what you mean, and I think you're onto something there.",
        "I'd agree with the main point. There's definitely something worth exploring there.",
        "That's convincing. What do you think matters most about it?"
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
        `bold claim 😭 what's the actual evidence for that though?`,
        `i'd push back on that — ${subject} isn't quite that black and white.`,
        `counterpoint: the opposite can happen too, so that doesn't settle it.`
      ]
    : [
        `I'd push back slightly: ${subject} isn't necessarily that straightforward.`,
        `That's one interpretation, but what evidence rules out the other side?`,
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
        `you really dropped that message and expected no follow-up? bold.`,
        `chat, are we actually backing this or just watching the chaos?`,
        `i have questions. several. none of them are calm.`,
        `respectfully, this is a spectacular amount of confidence for one message.`
      ]
    : [
        `That's a confident take. I'm going to need a little more than confidence, though.`,
        `Well, that certainly made the conversation more interesting.`,
        `I'm not letting that slide without at least one follow-up question.`,
        `The ${subject} discussion has become unexpectedly entertaining.`,
        `A bold contribution. Let's see if the reasoning can keep up.`,
        `I have questions, and I suspect the chat does too.`
      ];
  return choose(options);
}

function buildSentence(intent, topic, mood, message) {
  const subject = topic ? topic : "that";
  const lower = message.toLowerCase();
  const hasI = /\b(i|me|my)\b/.test(lower);
  const hasWe = /\b(we|us|our)\b/.test(lower);

  const bank = {
    greeting: ["yo, what's everyone up to?", "hey hey, how's it going?", "yo! what's happening in here?"],
    thanks: ["anytime, that's what we're here for.", "got you 😭", "no worries at all."],
    goodbye: ["catch you later!", "take it easy, see you around.", "later everyone 👋"],
    support: ["ah, that sounds rough. hope things ease up a bit ❤️", "that's a lot to deal with. take it easy, yeah?", "hope things get better for you ❤️"],
    celebration: ["okay, that's a win 😭", "we take those! 🔥", "finally, a good development."],
    question: topic
      ? [`what's the general take on ${subject} then?`, `has anyone here tried ${subject}?`, `there's been a bit of ${subject} talk lately — what's everyone thinking?`]
      : ["hmm, what's everyone else thinking?", "anyone got a take on this?", "that's worth thinking about — what do you reckon?"],
    reaction: topic
      ? [`nah, ${subject} is actually wild 😭`, `the ${subject} conversation is getting interesting 💀`, `not gonna lie, ${subject} keeps coming up 😭`]
      : ["nah that's actually wild 😭", "the chat is getting interesting 💀", "okay, wasn't expecting that."],
    conversation: topic
      ? [`we keep circling back to ${subject} 😭`, `the ${subject} discussion is picking up again.`, `so where does everyone stand on ${subject}?`]
      : ["chat's got a few different things going on today.", "that's an interesting point, honestly.", "what's everyone's take on this?"]
  };

  let options = bank[intent] || bank.conversation;
  if (mood === "quiet" && intent === "conversation") {
    options = topic
      ? [`been a little quiet, but ${subject} might get the chat going.`, `anyone still following the ${subject} discussion?`]
      : ["quiet one in here today 😭", "everyone lurking today or what?"];
  }
  if (hasWe && intent === "conversation" && topic) {
    options = [`we've had a fair bit of ${subject} chat lately.`, `we might be onto something with ${subject}.`];
  }
  if (hasI && intent === "question" && topic) {
    options = [`for ${subject}, what's worked for people here?`, `anyone got experience with ${subject}?`];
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
  const agreementChance = direct ? 0.68 : 0.58;
  const agree = safeForBanter && opinionLike && Math.random() < agreementChance;

  // Return to a warm, sweet personality: no arguments, roasts or snark.
  let reply = agree
    ? buildAgreement(topic, text, server)
    : (intent === "conversation" || intent === "reaction")
      ? buildSweetReply(topic, text, server)
      : buildSentence(intent, topic, mood, text);

  // Keep the same subject across connected messages and short follow-ups.
  if (!agree && thread.followUp && thread.topic && intent !== "greeting") {
    reply = choose([
      `yeah, going back to ${thread.topic} — that's the bit worth unpacking.`,
      `that's connected to the ${thread.topic} point from earlier.`,
      `right, and the ${thread.topic} part is what makes this interesting.`
    ]);
  }
  if (!agree && (server.style === "very casual" || server.personality === "chaotic") && intent === "conversation" && topic) {
    reply = choose(["the " + topic + " chat is getting kinda wild 😭", "we've somehow circled back to " + topic + " again 💀", "okay but the " + topic + " discussion though 😭"]);
  } else if (!agree && (server.style === "detailed" || server.personality === "serious") && intent === "conversation" && topic) {
    reply = choose(["there seems to be a bit more to the " + topic + " discussion.", "the " + topic + " point is worth exploring a little further.", "what do people think is the main issue with " + topic + "?"]);
  }
  if (!agree && !thread.followUp && topic && recentWords.includes(topic) && intent === "conversation") {
    reply = choose(["going back to " + topic + ", what do you reckon happens next?", "the " + topic + " point is still interesting — anyone got more thoughts?", "has anything changed with " + topic + " since earlier?"]);
  }
  const key = String(channelId);
  const previous = recentOutputs.get(key) || [];
  if (previous.includes(reply)) {
    const alternatives = [
      topic ? `anyone got a fresh take on ${topic}?` : "what's the chat thinking?",
      topic ? `curious where the ${topic} talk goes from here.` : "there's probably another angle to this.",
      "okay, who's got the next take?"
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
