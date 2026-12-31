// YapYap++ Memory Engine v2
// Bounded channel vocabulary and lightweight interaction statistics.

export const wordPools = new Map();
export const userMemory = new Map();

export const WORD_LIFETIME = 30 * 60 * 1000;
export const USER_LIFETIME = 60 * 60 * 1000;
export const MAX_WORDS = 350;
export const MAX_USERS = 250;
const MAX_USERS_PER_WORD = 24;
const MAX_WORD_LENGTH = 32;
const MAX_WORDS_PER_CALL = 24;

function key(value) {
  return value == null ? "" : String(value);
}

function getPool(channelId) {
  const id = key(channelId);
  if (!wordPools.has(id)) wordPools.set(id, new Map());
  return wordPools.get(id);
}

function getUsers(channelId) {
  const id = key(channelId);
  if (!userMemory.has(id)) userMemory.set(id, new Map());
  return userMemory.get(id);
}

function addContributor(data, userId) {
  if (!userId) return;
  const id = key(userId);
  if (!data.users.has(id) && data.users.size >= MAX_USERS_PER_WORD) {
    const oldest = data.users.values().next().value;
    if (oldest) data.users.delete(oldest);
  }
  data.users.delete(id);
  data.users.add(id);
}

export function addWords(channelId, words, userId) {
  if (!channelId || !Array.isArray(words)) return;
  const pool = getPool(channelId);
  const now = Date.now();
  const unique = [...new Set(words.map(word => String(word).toLowerCase().trim()))]
    .filter(word => word.length >= 2 && word.length <= MAX_WORD_LENGTH)
    .slice(0, MAX_WORDS_PER_CALL);

  for (const word of unique) {
    let item = pool.get(word);
    if (!item) {
      item = { word, firstSeen: now, lastSeen: now, count: 0, users: new Set() };
      pool.set(word, item);
    }
    item.count = Math.min(10000, item.count + 1);
    item.lastSeen = now;
    addContributor(item, userId);
  }

  if (pool.size > MAX_WORDS) {
    const ranked = [...pool.values()].sort((a, b) => {
      const scoreA = a.count * Math.max(0.1, 1 - (now - a.lastSeen) / WORD_LIFETIME);
      const scoreB = b.count * Math.max(0.1, 1 - (now - b.lastSeen) / WORD_LIFETIME);
      return scoreA - scoreB;
    });
    for (let i = 0; i < pool.size - MAX_WORDS; i++) pool.delete(ranked[i].word);
  }
}

export function trackUser(channelId, userId) {
  if (!channelId || !userId) return;
  const users = getUsers(channelId);
  const id = key(userId);
  const old = users.get(id);
  users.set(id, {
    interactions: Math.min(100000, (old?.interactions || 0) + 1),
    replies: old?.replies || 0,
    firstSeen: old?.firstSeen || Date.now(),
    lastSeen: Date.now()
  });

  if (users.size > MAX_USERS) {
    const oldest = [...users.entries()].sort((a, b) => a[1].lastSeen - b[1].lastSeen);
    for (let i = 0; i < users.size - MAX_USERS; i++) users.delete(oldest[i][0]);
  }
}

export function trackUserReply(channelId, userId) {
  if (!channelId || !userId) return;
  const users = getUsers(channelId);
  const id = key(userId);
  const old = users.get(id) || { interactions: 0, replies: 0, firstSeen: Date.now() };
  users.set(id, { ...old, replies: Math.min(100000, old.replies + 1), lastSeen: Date.now() });
}

export function getUserStats(channelId, userId) {
  const data = userMemory.get(key(channelId))?.get(key(userId));
  return data ? { interactions: data.interactions, replies: data.replies, firstSeen: data.firstSeen, lastSeen: data.lastSeen } : null;
}

export function getMemorySummary(channelId) {
  const pool = wordPools.get(key(channelId));
  const users = userMemory.get(key(channelId));
  return {
    words: pool?.size || 0,
    users: users?.size || 0,
    topWords: pool ? [...pool.values()].sort((a, b) => b.count - a.count).slice(0, 12)
      .map(({ word, count, users: contributors, lastSeen }) => ({ word, count, contributors: contributors.size, lastSeen })) : []
  };
}

export function cleanupMemory() {
  const now = Date.now();
  for (const [channelId, pool] of wordPools) {
    for (const [word, item] of pool) {
      if (now - item.lastSeen > WORD_LIFETIME) pool.delete(word);
    }
    if (!pool.size) wordPools.delete(channelId);
  }
  for (const [channelId, users] of userMemory) {
    for (const [userId, item] of users) {
      if (now - item.lastSeen > USER_LIFETIME) users.delete(userId);
    }
    if (!users.size) userMemory.delete(channelId);
  }
}

export function clearMemory(channelId) {
  wordPools.delete(key(channelId));
  userMemory.delete(key(channelId));
}
