import { getUserStats } from "./memory.js";

export function detectIntent(text) {
  const value = String(text || "").toLowerCase();

  if (/\b(hi|hey|hello|yo|sup)\b/.test(value)) return "greeting";
  if (/\b(thanks|thank you|ty)\b/.test(value)) return "thanks";
  if (/\b(bye|goodnight|gn|see you)\b/.test(value)) return "goodbye";
  if (/\b(lol|lmao|😭|💀|😂|🤣)\b/.test(value)) return "funny";
  if (/\b(help|how do i|how can i)\b/.test(value)) return "help";
  if (/\?$/.test(value.trim())) return "question";
  if (/\b(sad|upset|depressed|crying|terrible|bad day)\b/.test(value)) return "down";
  if (/\b(won|win|finished|passed|got it|success)\b/.test(value)) return "celebration";

  return "normal";
}

export function choosePersonality(channelId, userId, mood) {
  const stats = getUserStats(channelId, userId);

  if (stats?.replies >= 3 && Math.random() < 0.3) {
    return "teasing";
  }

  if (mood === "chaos") return "chaotic";
  if (mood === "quiet") return "chill";

  return [
    "casual",
    "dramatic",
    "confused",
    "chaotic"
  ][Math.floor(Math.random() * 4)];
}
