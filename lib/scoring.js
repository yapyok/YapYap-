// YapYap++ Vocabulary Scoring v2
import { wordPools } from "./memory.js";
import { getTopics } from "./context.js";

export const ignoredWords = new Set([
  "the","a","an","and","or","but","if","is","are","was","were","am","be",
  "to","of","in","on","at","for","from","with","as","by","it","its","i",
  "im","i'm","me","my","you","your","we","our","they","their","he","she",
  "them","just","really","very","so","do","does","did","not","have","has",
  "had","will","would","could","should","can","about","when","where","how",
  "then","than","this","these","those","been","being","what","who","there",
  "here","that","which","yourself","myself"
]);

export const reactions = new Set([
  "bro","nah","nahhh","wtf","insane","crazy","cooked","wild","fr","real",
  "help","wait","literally","actually","lol","lmao","💀","😭","😂","🤣","🔥"
]);

export function cleanText(text) {
  return String(text || "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/www\.\S+/gi, " ")
    .replace(/<@!?[^>]+>|<#\d+>|<@&\d+>/g, " ")
    .replace(/[^\p{L}\p{N}\s'!?💀😭😂🤣🔥❤️]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanWords(text) {
  return [...new Set(cleanText(text).toLowerCase().split(/\s+/).filter(word =>
    word.length >= 2 && word.length <= 24 && !ignoredWords.has(word) && !/^\d+$/.test(word)
  ))].slice(0, 24);
}

export function scoreWord(data, topics = []) {
  const age = Math.max(0, Date.now() - (data.lastSeen || Date.now()));
  const freshness = Math.max(0.08, 1 - age / (30 * 60 * 1000));
  const frequency = Math.log2(1 + Math.max(0, data.count || 0));
  const diversity = 1 + Math.min(5, Math.max(0, (data.users?.size || 0) - 1)) * 0.18;
  const topicBonus = topics.includes(data.word) ? 2.2 : 0;
  const reactionBonus = reactions.has(data.word) ? 0.35 : 0;
  const lengthBonus = data.word.length >= 6 ? 0.25 : 0;
  return Math.max(0.05, (0.35 + frequency + topicBonus + reactionBonus + lengthBonus) * freshness * diversity);
}

export function pickWords(channelId, amount = 3) {
  const pool = wordPools.get(String(channelId));
  if (!pool || !Number.isFinite(amount) || amount <= 0) return [];
  const topics = getTopics(channelId);
  const candidates = [...pool.values()]
    .filter(item => item?.word && Date.now() - item.lastSeen < 30 * 60 * 1000)
    .map(item => ({ word: item.word, score: scoreWord(item, topics) }));
  const selected = [];
  const count = Math.min(Math.floor(amount), 6);

  // Weighted sampling without replacement; keep the vocabulary pool intact.
  while (selected.length < count && candidates.length) {
    const total = candidates.reduce((sum, item) => sum + item.score, 0);
    let roll = Math.random() * total;
    let index = candidates.length - 1;
    for (let i = 0; i < candidates.length; i++) {
      roll -= candidates[i].score;
      if (roll <= 0) { index = i; break; }
    }
    selected.push(candidates[index].word);
    candidates.splice(index, 1);
  }
  return selected;
}
