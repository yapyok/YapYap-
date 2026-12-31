export const wordPools = new Map();
export const userMemory = new Map();

export const WORD_LIFETIME = 120_000;
export const USER_LIFETIME = 600_000;
export const MAX_WORDS = 100;

export function addWords(channelId, words, userId) {
  if (!wordPools.has(channelId)) {
    wordPools.set(channelId, new Map());
  }

  const pool = wordPools.get(channelId);
  const now = Date.now();

  for (const word of words) {
    const old = pool.get(word);

    if (old) {
      old.lastSeen = now;
      old.count++;
      if (userId) old.users.add(userId);
    } else {
      pool.set(word, {
        word,
        firstSeen: now,
        lastSeen: now,
        count: 1,
        users: new Set(userId ? [userId] : [])
      });
    }
  }

  while (pool.size > MAX_WORDS) {
    const oldest = [...pool.entries()]
      .sort((a, b) => a[1].lastSeen - b[1].lastSeen)[0];

    if (!oldest) break;
    pool.delete(oldest[0]);
  }
}

export function trackUser(channelId, userId) {
  if (!userId) return;

  if (!userMemory.has(channelId)) {
    userMemory.set(channelId, new Map());
  }

  const users = userMemory.get(channelId);
  const old = users.get(userId);

  users.set(userId, {
    interactions: (old?.interactions || 0) + 1,
    lastSeen: Date.now(),
    replies: old?.replies || 0
  });
}

export function trackUserReply(channelId, userId) {
  if (!userId) return;

  if (!userMemory.has(channelId)) {
    userMemory.set(channelId, new Map());
  }

  const users = userMemory.get(channelId);
  const old = users.get(userId) || {
    interactions: 0,
    replies: 0,
    lastSeen: Date.now()
  };

  old.replies++;
  old.lastSeen = Date.now();
  users.set(userId, old);
}

export function getUserStats(channelId, userId) {
  return userMemory.get(channelId)?.get(userId) || null;
}

export function cleanupMemory() {
  const now = Date.now();

  for (const [channelId, pool] of wordPools) {
    for (const [word, data] of pool) {
      if (now - data.lastSeen > WORD_LIFETIME) {
        pool.delete(word);
      }
    }

    if (!pool.size) wordPools.delete(channelId);
  }

  for (const [channelId, users] of userMemory) {
    for (const [userId, data] of users) {
      if (now - data.lastSeen > USER_LIFETIME) {
        users.delete(userId);
      }
    }

    if (!users.size) userMemory.delete(channelId);
  }
}

export function clearMemory(channelId) {
  wordPools.delete(channelId);
  userMemory.delete(channelId);
}
