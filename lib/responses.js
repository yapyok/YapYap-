import { detectIntent, choosePersonality } from "./personality.js";
import { getMood, getTopics } from "./context.js";

function random(items) {
  return items[Math.floor(Math.random() * items.length)];
}

export function mentionReply() {
  return random([
    "what 😭",
    "yo?",
    "you called?",
    "bro why am i being summoned 💀",
    "I'm here",
    "WHAT",
    "sup",
    "yes bro",
    "hello??"
  ]);
}

export function replyToBot(channelId, userId, text) {
  const intent = detectIntent(text);
  const mood = getMood(channelId);
  const personality = choosePersonality(channelId, userId, mood);

  const replies = {
    greeting: ["yo 😭", "sup bro", "heyyy", "hello hello"],
    thanks: ["anytime 😭", "gotchu", "of course bro"],
    goodbye: ["later bro", "goodnight 😭", "see you"],
    funny: ["NAHHH 💀", "😭😭", "BRO", "you get it"],
    help: ["what happened 😭", "I'm listening", "bro explain"],
    question: ["honestly good question", "bro idk 😭", "maybe??"],
    down: ["you good bro?", "hope things get better ❤️", "sending good vibes"],
    celebration: ["WE TAKE THOSE 🔥", "LETS GOOO", "W BRO"],
    normal: ["real", "fr", "exactly 😭", "you get it", "facts"]
  };

  if (personality === "teasing" && Math.random() < 0.5) {
    return random([
      "you're back again 😭",
      "bro you know where to find me",
      "we meet again 💀",
      "you really replied to me again"
    ]);
  }

  if (personality === "chaotic" && Math.random() < 0.4) {
    return random(["BRO WHAT 💀", "THIS IS CRAZY 😭", "NAHHHH"]);
  }

  return random(replies[intent] || replies.normal);
}

export function directReply(channelId, userId, text) {
  return replyToBot(channelId, userId, text);
}

export function autoReply(channelId, userId, text) {
  const intent = detectIntent(text);
  const mood = getMood(channelId);
  const personality = choosePersonality(channelId, userId, mood);

  if (intent === "greeting") return random(["yo", "sup 😭", "heyyy"]);
  if (intent === "celebration") return random(["W 🔥", "LETS GOOO", "big W"]);
  if (intent === "funny") return random(["😭", "NAHHH 💀", "bro what"]);
  if (intent === "question") return random(["good question", "bro idk 😭", "hmm"]);

  if (personality === "dramatic") {
    return random(["THIS IS HUGE", "bro the plot thickens", "I WAS NOT READY"]);
  }

  if (personality === "confused") {
    return random(["wait what", "huh 😭", "bro explain"]);
  }

  if (personality === "chaotic") {
    return random(["NAHHH 💀", "BRO WHAT", "😭😭"]);
  }

  return random(["real", "fr", "that's crazy", "bro 😭", "literally"]);
}

export function randomYap(channelId) {
  const words = getTopics(channelId);

  if (!words.length) return null;

  const topic = random(words);

  return random([
    `bro ${topic} 😭`,
    `${topic} is crazy`,
    `nah ${topic} 💀`,
    `why is everyone talking about ${topic}`,
    `the ${topic} lore continues`,
    `actually ${topic}`
  ]);
}
