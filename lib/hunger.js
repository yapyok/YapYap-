// lib/hunger.js
// YapYap++ Hunger Engine v2
// Bounded, short-lived conversational learning. No external dependencies.

const WORD_LIFETIME = 30 * 60 * 1000;
const RELATION_LIFETIME = 45 * 60 * 1000;
const PHRASE_LIFETIME = 45 * 60 * 1000;
const DUPLICATE_WINDOW = 15 * 1000;

const MAX_WORDS = 600;
const MAX_RELATIONS = 1600;
const MAX_PHRASES = 300;
const MAX_WORDS_PER_MESSAGE = 18;
const MAX_TOKENS_PER_MESSAGE = 36;
const MAX_TRACKED_USERS_PER_WORD = 16;
const MAX_DUPLICATE_SIGNATURES = 80;

const STOP_WORDS = new Set([
  "a","an","and","are","as","at","be","been","but","by","can","could",
  "did","do","does","for","from","get","got","had","has","have","he",
  "her","here","him","his","how","i","if","in","into","is","it","its",
  "just","me","my","no","not","of","on","or","our","so","some","than",
  "that","the","their","them","then","there","they","this","to","too",
  "was","we","were","what","when","where","which","who","why","will",
  "with","would","you","your","yeah","yes","nah","lol","lmao","fr","bro"
]);

// channelId -> { words, relations, phrases, duplicates }
const channels = new Map();

function stateFor(channelId) {
  let state = channels.get(channelId);
  if (!state) {
    state = {
      words: new Map(),
      relations: new Map(),
      phrases: new Map(),
      duplicates: new Map()
    };
    channels.set(channelId, state);
  }
  return state;
}

export function cleanText(text) {
  if (text == null) return "";
  return String(text)
    .toLowerCase()
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/www\.\S+/gi, " ")
    .replace(/<@!?[^>]+>/g, " ")
    .replace(/<#\d+>/g, " ")
    .replace(/<@&\d+>/g, " ")
    .replace(/\b\d{5,}\b/g, " ")
    .replace(/[^\p{L}\p{N}'’\s]/gu, " ")
    .replace(/[’]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text) {
  const cleaned = cleanText(text);
  if (!cleaned) return [];
  return cleaned.split(" ").filter(word =>
    word.length >= 2 &&
    word.length <= 32 &&
    !STOP_WORDS.has(word) &&
    !/^\d+$/.test(word)
  ).slice(0, MAX_TOKENS_PER_MESSAGE);
}

export function extractWords(text) {
  return [...new Set(tokenize(text))].slice(0, MAX_WORDS_PER_MESSAGE);
}

function rememberUser(data, userId) {
  if (!userId) return;
  if (!data.users.has(userId) && data.users.size >= MAX_TRACKED_USERS_PER_WORD) {
    const oldest = data.users.values().next().value;
    if (oldest) data.users.delete(oldest);
  }
  data.users.delete(userId);
  data.users.add(userId);
}

function touchWord(state, word, userId, now) {
  let item = state.words.get(word);
  if (!item) {
    item = { word, count: 0, firstSeen: now, lastSeen: now, users: new Set() };
    state.words.set(word, item);
  }
  item.count = Math.min(item.count + 1, 10000);
  item.lastSeen = now;
  rememberUser(item, userId);
}

function pairKey(a, b) {
  return a < b ? a + "|" + b : b + "|" + a;
}

function touchRelation(state, a, b, distance, userId, now) {
  if (a === b) return;
  const key = pairKey(a, b);
  let item = state.relations.get(key);
  if (!item) {
    item = { a: a < b ? a : b, b: a < b ? b : a, strength: 0, firstSeen: now, lastSeen: now, users: new Set() };
    state.relations.set(key, item);
  }
  // Nearby words form stronger associations than distant words.
  item.strength = Math.min(item.strength + 1 / distance, 10000);
  item.lastSeen = now;
  rememberUser(item, userId);
}

function touchPhrase(state, phrase, userId, now) {
  let item = state.phrases.get(phrase);
  if (!item) {
    item = { phrase, count: 0, firstSeen: now, lastSeen: now, users: new Set() };
    state.phrases.set(phrase, item);
  }
  item.count = Math.min(item.count + 1, 10000);
  item.lastSeen = now;
  rememberUser(item, userId);
}

function signatureFor(tokens) {
  return tokens.join(" ").slice(0, 180);
}

function isDuplicate(state, signature, userId, now) {
  if (!userId || !signature) return false;
  const key = String(userId) + ":" + signature;
  const previous = state.duplicates.get(key);
  state.duplicates.set(key, now);
  if (previous && now - previous < DUPLICATE_WINDOW) return true;
  if (state.duplicates.size > MAX_DUPLICATE_SIGNATURES) {
    const oldest = [...state.duplicates.entries()].sort((a,b) => a[1]-b[1]).slice(0, state.duplicates.size - MAX_DUPLICATE_SIGNATURES);
    for (const [oldKey] of oldest) state.duplicates.delete(oldKey);
  }
  return false;
}

export function eatMessage(channelId, text, userId = null) {
  if (!channelId || typeof text !== "string" || !text.trim()) {
    return { words: [], relations: [], phrases: [], duplicate: false };
  }

  const tokens = tokenize(text);
  const words = [...new Set(tokens)].slice(0, MAX_WORDS_PER_MESSAGE);
  if (!words.length) return { words: [], relations: [], phrases: [], duplicate: false };

  const state = stateFor(String(channelId));
  const now = Date.now();
  const duplicate = isDuplicate(state, signatureFor(tokens), userId ? String(userId) : null, now);
  if (duplicate) return { words, relations: [], phrases: [], duplicate: true };

  for (const word of words) touchWord(state, word, userId ? String(userId) : null, now);

  // Learn only a small local window: avoids quadratic explosions on long messages.
  const uniqueTokens = tokens.slice(0, MAX_TOKENS_PER_MESSAGE);
  for (let i = 0; i < uniqueTokens.length; i++) {
    for (let distance = 1; distance <= 3 && i + distance < uniqueTokens.length; distance++) {
      const a = uniqueTokens[i], b = uniqueTokens[i + distance];
      if (a !== b) touchRelation(state, a, b, distance, userId ? String(userId) : null, now);
    }
  }

  const learnedPhrases = [];
  for (let i = 0; i < uniqueTokens.length - 1; i++) {
    const bigram = uniqueTokens.slice(i, i + 2).join(" ");
    touchPhrase(state, bigram, userId ? String(userId) : null, now);
    learnedPhrases.push(bigram);
    if (i + 2 < uniqueTokens.length) {
      const trigram = uniqueTokens.slice(i, i + 3).join(" ");
      touchPhrase(state, trigram, userId ? String(userId) : null, now);
      learnedPhrases.push(trigram);
    }
  }

  enforceLimits(state);
  return {
    words,
    relations: getRelationsForWords(String(channelId), words),
    phrases: learnedPhrases.slice(0, 12),
    duplicate: false
  };
}

function recency(data, lifetime, now = Date.now()) {
  const age = Math.max(0, now - data.lastSeen);
  return Math.max(0, 1 - age / lifetime);
}

function score(data, lifetime) {
  const freshness = recency(data, lifetime);
  const diversity = 1 + Math.min((data.users?.size || 0) - 1, 5) * 0.12;
  return data.count * (0.2 + freshness * 0.8) * diversity;
}

function top(map, limit, lifetime, shape) {
  const now = Date.now();
  return [...map.values()]
    .filter(item => now - item.lastSeen < lifetime)
    .map(item => shape(item, score(item, lifetime)))
    .sort((a,b) => b.score - a.score)
    .slice(0, Math.max(0, limit));
}

export function getTopWords(channelId, limit = 20) {
  const map = channels.get(String(channelId))?.words;
  if (!map) return [];
  return top(map, limit, WORD_LIFETIME, (item, value) => ({
    word: item.word, count: item.count, users: item.users.size,
    score: Number(value.toFixed(2)), lastSeen: item.lastSeen
  }));
}

export function getTopRelations(channelId, limit = 30) {
  const map = channels.get(String(channelId))?.relations;
  if (!map) return [];
  return top(map, limit, RELATION_LIFETIME, (item, value) => ({
    a: item.a, b: item.b, strength: Number(item.strength.toFixed(2)),
    users: item.users.size, score: Number(value.toFixed(2))
  }));
}

export function getTopPhrases(channelId, limit = 20) {
  const map = channels.get(String(channelId))?.phrases;
  if (!map) return [];
  return top(map, limit, PHRASE_LIFETIME, (item, value) => ({
    phrase: item.phrase, count: item.count, users: item.users.size,
    score: Number(value.toFixed(2)), lastSeen: item.lastSeen
  }));
}

export function getRelationsForWords(channelId, words) {
  const state = channels.get(String(channelId));
  if (!state || !Array.isArray(words) || !words.length) return [];
  const wanted = new Set(words);
  return [...state.relations.values()]
    .filter(item => wanted.has(item.a) || wanted.has(item.b))
    .sort((a,b) => score(b, RELATION_LIFETIME) - score(a, RELATION_LIFETIME))
    .slice(0, 50)
    .map(item => ({ a: item.a, b: item.b, strength: Number(item.strength.toFixed(2)) }));
}

export function getRelatedWords(channelId, word, limit = 10) {
  const state = channels.get(String(channelId));
  if (!state) return [];
  return [...state.relations.values()]
    .filter(item => item.a === word || item.b === word)
    .sort((a,b) => score(b, RELATION_LIFETIME) - score(a, RELATION_LIFETIME))
    .slice(0, Math.max(0, limit))
    .map(item => item.a === word ? item.b : item.a);
}

export function getHunger(channelId) {
  return {
    words: getTopWords(channelId, 25),
    relations: getTopRelations(channelId, 40),
    phrases: getTopPhrases(channelId, 20)
  };
}

function enforceMapLimit(map, max, lifetime) {
  if (map.size <= max) return;
  const ranked = [...map.values()].sort((a,b) => score(a, lifetime) - score(b, lifetime));
  for (let i = 0; i < map.size - max; i++) {
    const item = ranked[i];
    map.delete(item.word || item.phrase || pairKey(item.a, item.b));
  }
}

function enforceLimits(state) {
  enforceMapLimit(state.words, MAX_WORDS, WORD_LIFETIME);
  enforceMapLimit(state.relations, MAX_RELATIONS, RELATION_LIFETIME);
  enforceMapLimit(state.phrases, MAX_PHRASES, PHRASE_LIFETIME);
}

function cleanupMap(map, lifetime, keyFor) {
  for (const [key, item] of map) {
    if (Date.now() - item.lastSeen > lifetime) map.delete(key);
  }
}

export function cleanupHunger() {
  const now = Date.now();
  for (const [channelId, state] of channels) {
    for (const [word, item] of state.words) if (now - item.lastSeen > WORD_LIFETIME) state.words.delete(word);
    for (const [key, item] of state.relations) if (now - item.lastSeen > RELATION_LIFETIME) state.relations.delete(key);
    for (const [phrase, item] of state.phrases) if (now - item.lastSeen > PHRASE_LIFETIME) state.phrases.delete(phrase);
    for (const [key, time] of state.duplicates) if (now - time > DUPLICATE_WINDOW) state.duplicates.delete(key);
    if (!state.words.size && !state.relations.size && !state.phrases.size && !state.duplicates.size) channels.delete(channelId);
  }
}

export function clearHunger(channelId) {
  channels.delete(String(channelId));
}

export function getHungerStats(channelId) {
  const state = channels.get(String(channelId));
  return {
    words: state?.words.size || 0,
    relations: state?.relations.size || 0,
    phrases: state?.phrases.size || 0,
    duplicateSignatures: state?.duplicates.size || 0
  };
}
