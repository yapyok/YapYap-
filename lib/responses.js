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
    greeting: ["yooo 😭", "heyyy", "ayyy what's good", "hello hello", "yo yo"],
    thanks: ["anytime 😭", "gotchu, no worries", "of course bro", "always got you"],
    goodbye: ["later broo", "goodnight 😭", "see you around", "take it easy"],
    funny: ["NAHHH 💀", "😭😭", "BRO", "you get it"],
    help: ["what happened 😭", "go on, I'm listening", "I got you, what's up", "okay tell me"],
    question: ["wait, that's actually a good question", "hmm, let me think 😭", "I mean, maybe??", "okay so"],
    down: ["you good bro?", "hope things get better ❤️", "sending good vibes"],
    celebration: ["WE TAKE THOSE 🔥", "LETS GOOO", "W BRO"],
    normal: ["yeah fr", "right 😭", "I get what you mean", "fair enough", "real, honestly", "you get it"]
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

  if (intent === "greeting") return random(["yooo 😭", "heyyy", "ayyy", "yo yo"]);
  if (intent === "celebration") return random(["W 🔥", "LETS GOOO", "big W, love to see it", "okay we take those 😭"]);
  if (intent === "funny") return random(["😭", "NAHHH 💀", "bro what"]);
  if (intent === "question") return random(["wait, good question", "hmm, let me think", "I mean, maybe 😭"]);

  if (personality === "dramatic") {
    return random(["THIS IS HUGE", "bro the plot thickens", "I WAS NOT READY"]);
  }

  if (personality === "confused") {
    return random(["wait what", "huh 😭", "bro explain"]);
  }

  if (personality === "chaotic") {
    return random(["NAHHH 💀", "BRO WHAT", "😭😭"]);
  }

  return random(["yeah fr", "that's actually wild 😭", "I get you", "fair enough", "bro 😭", "literally"]);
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
