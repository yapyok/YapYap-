// lib/hunger.js
// YapNIp Hunger Engine
// Dependency-free temporary word + relationship memory.

const WORD_LIFETIME = 10 * 60 * 1000;      // 10 minutes
const RELATION_LIFETIME = 15 * 60 * 1000;  // 15 minutes

const MAX_WORDS = 500;
const MAX_RELATIONS = 1200;

const MIN_WORD_LENGTH = 2;

// Words we don't want YapNIp obsessing over.
const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "been",
  "but",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "for",
  "from",
  "get",
  "got",
  "had",
  "has",
  "have",
  "he",
  "her",
  "here",
  "him",
  "his",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "just",
  "me",
  "my",
  "no",
  "not",
  "of",
  "on",
  "or",
  "our",
  "so",
  "some",
  "than",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "they",
  "this",
  "to",
  "too",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
  "yeah",
  "yes",
  "nah",
  "lol",
  "lmao",
  "fr",
  "bro",
  "just"
]);

// channelId -> Map(word -> word data)
const wordMemory = new Map();

// channelId -> Map("word1|word2" -> relationship data)
const relationMemory = new Map();

function getWordMap(channelId) {
  if (!wordMemory.has(channelId)) {
    wordMemory.set(channelId, new Map());
  }

  return wordMemory.get(channelId);
}

function getRelationMap(channelId) {
  if (!relationMemory.has(channelId)) {
    relationMemory.set(channelId, new Map());
  }

  return relationMemory.get(channelId);
}

function cleanText(text) {
  if (!text) return "";

  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/www\.\S+/gi, " ")
    .replace(/<@[^>]+>/g, " ")
    .replace(/<#\d+>/g, " ")
    .replace(/<@&\d+>/g, " ")
    .replace(/[#@][\w-]+/g, " ")
    .replace(/[^\p{L}\p{N}\s!?💀😭😂🤣🔥❤️💯]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractWords(text) {
  const cleaned = cleanText(text);

  if (!cleaned) {
    return [];
  }

  const raw = cleaned
    .split(/\s+/)
    .map(word => word.trim())
    .filter(Boolean);

  const words = [];

  for (const word of raw) {
    if (word.length < MIN_WORD_LENGTH) continue;
    if (STOP_WORDS.has(word)) continue;

    // Don't let enormous garbage strings enter memory.
    if (word.length > 32) continue;

    words.push(word);
  }

  return [...new Set(words)];
}

function touchWord(channelId, word, userId = null) {
  const words = getWordMap(channelId);

  const existing = words.get(word);

  if (existing) {
    existing.count += 1;
    existing.lastSeen = Date.now();

    if (userId) {
      existing.users.add(userId);
    }

    return;
  }

  words.set(word, {
    word,
    count: 1,
    firstSeen: Date.now(),
    lastSeen: Date.now(),
    users: new Set(userId ? [userId] : [])
  });
}

function relationKey(a, b) {
  if (a < b) {
    return `${a}|${b}`;
  }

  return `${b}|${a}`;
}

function touchRelation(channelId, a, b) {
  if (a === b) return;

  const relations = getRelationMap(channelId);
  const key = relationKey(a, b);

  const existing = relations.get(key);

  if (existing) {
    existing.strength += 1;
    existing.lastSeen = Date.now();
    return;
  }

  relations.set(key, {
    a,
    b,
    strength: 1,
    firstSeen: Date.now(),
    lastSeen: Date.now()
  });
}

function eatMessage(channelId, text, userId = null) {
  if (!channelId || !text) {
    return {
      words: [],
      relations: []
    };
  }

  const words = extractWords(text);

  if (words.length === 0) {
    return {
      words: [],
      relations: []
    };
  }

  // Eat the words.
  for (const word of words) {
    touchWord(channelId, word, userId);
  }

  // Learn which words appeared together.
  // We intentionally only connect words from the same message.
  for (let i = 0; i < words.length; i++) {
    for (let j = i + 1; j < words.length; j++) {
      touchRelation(channelId, words[i], words[j]);
    }
  }

  enforceLimits(channelId);

  return {
    words,
    relations: words.length > 1
      ? getRelationsForWords(channelId, words)
      : []
  };
}

function getWordScore(data) {
  const age = Date.now() - data.lastSeen;

  // Older words gradually become less important.
  const decay = Math.max(0, 1 - age / WORD_LIFETIME);

  return data.count * (0.25 + decay);
}

function getTopWords(channelId, limit = 20) {
  const words = getWordMap(channelId);

  return [...words.values()]
    .map(data => ({
      word: data.word,
      count: data.count,
      score: Number(getWordScore(data).toFixed(2)),
      lastSeen: data.lastSeen
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function getRelationsForWords(channelId, words) {
  const relations = getRelationMap(channelId);
  const wanted = new Set(words);

  return [...relations.values()]
    .filter(relation => {
      return wanted.has(relation.a) || wanted.has(relation.b);
    })
    .sort((a, b) => {
      return b.strength - a.strength;
    })
    .slice(0, 50)
    .map(relation => ({
      a: relation.a,
      b: relation.b,
      strength: relation.strength
    }));
}

function getTopRelations(channelId, limit = 30) {
  const relations = getRelationMap(channelId);

  return [...relations.values()]
    .filter(relation => {
      return Date.now() - relation.lastSeen < RELATION_LIFETIME;
    })
    .sort((a, b) => {
      return b.strength - a.strength;
    })
    .slice(0, limit)
    .map(relation => ({
      a: relation.a,
      b: relation.b,
      strength: relation.strength
    }));
}

function getRelatedWords(channelId, word, limit = 10) {
  const relations = getRelationMap(channelId);

  return [...relations.values()]
    .filter(relation => {
      return relation.a === word || relation.b === word;
    })
    .sort((a, b) => b.strength - a.strength)
    .slice(0, limit)
    .map(relation => {
      return relation.a === word
        ? relation.b
        : relation.a;
    });
}

function getHunger(channelId) {
  return {
    words: getTopWords(channelId, 25),
    relations: getTopRelations(channelId, 40)
  };
}

function cleanupChannel(channelId) {
  const words = getWordMap(channelId);
  const relations = getRelationMap(channelId);

  const now = Date.now();

  for (const [word, data] of words) {
    if (now - data.lastSeen > WORD_LIFETIME) {
      words.delete(word);
    }
  }

  for (const [key, relation] of relations) {
    if (now - relation.lastSeen > RELATION_LIFETIME) {
      relations.delete(key);
    }
  }

  if (words.size === 0) {
    wordMemory.delete(channelId);
  }

  if (relations.size === 0) {
    relationMemory.delete(channelId);
  }
}

function cleanupHunger() {
  for (const channelId of wordMemory.keys()) {
    cleanupChannel(channelId);
  }

  for (const channelId of relationMemory.keys()) {
    cleanupChannel(channelId);
  }
}

function enforceLimits(channelId) {
  const words = getWordMap(channelId);
  const relations = getRelationMap(channelId);

  if (words.size > MAX_WORDS) {
    const sorted = [...words.values()]
      .sort((a, b) => getWordScore(a) - getWordScore(b));

    const removeCount = words.size - MAX_WORDS;

    for (let i = 0; i < removeCount; i++) {
      words.delete(sorted[i].word);
    }
  }

  if (relations.size > MAX_RELATIONS) {
    const sorted = [...relations.entries()]
      .sort((a, b) => a[1].strength - b[1].strength);

    const removeCount = relations.size - MAX_RELATIONS;

    for (let i = 0; i < removeCount; i++) {
      relations.delete(sorted[i][0]);
    }
  }
}

function clearHunger(channelId) {
  wordMemory.delete(channelId);
  relationMemory.delete(channelId);
}

function getHungerStats(channelId) {
  return {
    words: wordMemory.get(channelId)?.size || 0,
    relations: relationMemory.get(channelId)?.size || 0
  };
}

export {
  cleanText,
  extractWords,
  eatMessage,
  getTopWords,
  getTopRelations,
  getRelatedWords,
  getHunger,
  getHungerStats,
  cleanupHunger,
  clearHunger
};