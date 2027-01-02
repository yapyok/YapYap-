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
    greeting: ["yooo 😭", "heyyy", "ayyy", "yo yo", "look who spawned in 💀"],
    thanks: ["anytime 😭", "gotchu, no worries", "ofc bro", "always got you"],
    goodbye: ["later broo", "gn 😭", "catch you later", "go be great or whatever 💀"],
    funny: ["NAHHH 💀", "😭😭", "BRO", "you're actually unserious", "this is taking me out"],
    help: ["I got you 😭", "say less, I'm on it", "alright, let's sort it", "locked in"],
    question: ["wait, that's actually a good question", "hmm, okay so", "I mean, here's the thing", "lowkey, the answer is"],
    down: ["ah man, that's rough ❤️", "sending you a little good energy", "that's genuinely a lot, take it easy on yourself"],
    celebration: ["WE TAKE THOSE 🔥", "LETS GOOO", "W BRO", "okayyy, big aura"],
    normal: ["yeah fr", "right 😭", "I get what you mean", "fair enough", "be so fr 💀", "you get it", "that's kinda wild ngl"]
  };

  if (personality === "teasing" && Math.random() < 0.5) {
    return random([
      "you're back again 😭",
      "bro has a season pass to my mentions 💀",
      "we meet again, iconic unfortunately",
      "the dedication is concerning but appreciated"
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
  if (intent === "question") return random(["wait, good question", "hmm, okay so", "I mean, here's the thing 😭", "lowkey, the answer is"]);

  if (personality === "dramatic") {
    return random(["THIS IS HUGE", "bro the plot thickens", "I WAS NOT READY"]);
  }

  if (personality === "confused") {
    return random(["wait what", "huh 😭", "bro explain"]);
  }

  if (personality === "chaotic") {
    return random(["NAHHH 💀", "BRO WHAT", "😭😭"]);
  }

  return random(["yeah fr", "that's actually wild 😭", "I get you", "fair enough", "be so fr 💀", "bro 😭", "literally", "not the plot twist"]);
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
