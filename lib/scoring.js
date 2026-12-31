import { wordPools } from "./memory.js";
import { getTopics } from "./context.js";

export const ignoredWords = new Set([
  "the", "a", "an", "and", "or", "but", "if",
  "is", "are", "was", "were", "am", "be",
  "to", "of", "in", "on", "at", "for", "from",
  "with", "as", "by", "it", "its", "i", "im",
  "i'm", "me", "my", "you", "your", "we", "our",
  "they", "their", "he", "she", "them", "just",
  "really", "very", "so", "do", "does", "did",
  "not", "have", "has", "had", "will", "would",
  "could", "should", "can", "about", "when",
  "where", "how", "then", "than", "this", "these",
  "those", "been", "being", "what", "who"
]);

export const reactions = new Set([
  "bro", "nah", "nahhh", "wtf", "insane", "crazy",
  "cooked", "wild", "fr", "real", "help", "wait",
  "literally", "actually", "lol", "lmao", "💀",
  "😭", "😂", "🤣", "🔥"
]);

export function cleanText(text) {
  return String(text || "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/<@[^>]+>/g, "")
    .replace(/#[^\s]+/g, "")
    .replace(/[^\w\s'!?💀😭😂🤣🔥❤️]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanWords(text) {
  return cleanText(text)
    .toLowerCase()
    .split(/\s+/)
    .filter(word =>
      word.length >= 2 &&
      word.length <= 24 &&
      !ignoredWords.has(word)
    );
}

export function scoreWord(data, topics) {
  let score = 1;

  if (data.count >= 5) score -= 1.5;
  else if (data.count >= 3) score -= 0.7;

  if (topics.includes(data.word)) score += 2.5;
  if (data.word.length >= 6) score += 0.8;
  if (reactions.has(data.word)) score += 1;

  return Math.max(0.1, score);
}

export function pickWords(channelId, amount = 3) {
  const pool = wordPools.get(channelId);
  if (!pool) return [];

  const topics = getTopics(channelId);
  const candidates = [...pool.values()];
  const selected = [];

  while (selected.length < amount && candidates.length) {
    const weighted = candidates.map(item => ({
      item,
      score: scoreWord(item, topics)
    }));

    const total = weighted.reduce((sum, x) => sum + x.score, 0);
    let roll = Math.random() * total;
    let chosen = weighted[weighted.length - 1].item;

    for (const entry of weighted) {
      roll -= entry.score;
      if (roll <= 0) {
        chosen = entry.item;
        break;
      }
    }

    selected.push(chosen.word);
    pool.delete(chosen.word);

    const index = candidates.findIndex(x => x.word === chosen.word);
    if (index !== -1) candidates.splice(index, 1);
  }

  return selected;
}
