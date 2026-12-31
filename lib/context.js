export const conversations = new Map();
export const activity = new Map();

const CONTEXT_LIFETIME = 90_000;
const MAX_MESSAGES = 20;

export function addContext(channelId, msg, words = []) {
  if (!channelId || !msg) return;

  if (!conversations.has(channelId)) {
    conversations.set(channelId, []);
  }

  const list = conversations.get(channelId);

  const author =
    typeof msg.author === "string"
      ? msg.author
      : msg.author?.username ||
        msg.author?.name ||
        msg.author?.display_name ||
        msg.author?.global_name ||
        `User ${String(msg.author_id || "").slice(0, 6)}`;

  // Avoid storing the same message twice.
  if (list.some(item => String(item.id) === String(msg.id))) {
    return;
  }

  list.push({
    id: msg.id,
    authorId: msg.author_id,
    author,
    content: String(msg.content || "").slice(0, 400),
    words: Array.isArray(words) ? words : [],
    time: Date.now()
  });

  while (list.length > MAX_MESSAGES) {
    list.shift();
  }
}

export function recordActivity(channelId) {
  const now = Date.now();

  if (!activity.has(channelId)) {
    activity.set(channelId, []);
  }

  const list = activity.get(channelId);
  list.push(now);

  while (list.length && now - list[0] > 60_000) {
    list.shift();
  }

  return list.length;
}

export function getMood(channelId) {
  const count = activity.get(channelId)?.length || 0;

  if (count >= 30) return "chaos";
  if (count >= 15) return "busy";
  if (count >= 6) return "normal";

  return "quiet";
}

export function getTopics(channelId) {
  const list = conversations.get(channelId) || [];
  const scores = new Map();

  for (const message of list) {
    for (const word of message.words) {
      scores.set(word, (scores.get(word) || 0) + 1);
    }
  }

  return [...scores.entries()]
    .filter(([, score]) => score >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([word]) => word);
}

export function getRecentMessages(channelId) {
  return conversations.get(channelId) || [];
}

export function cleanupContext() {
  const now = Date.now();

  for (const [channelId, list] of conversations) {
    const fresh = list.filter(
      item => now - item.time < CONTEXT_LIFETIME
    );

    if (fresh.length) conversations.set(channelId, fresh);
    else conversations.delete(channelId);
  }

  for (const [channelId, list] of activity) {
    const fresh = list.filter(time => now - time < 60_000);

    if (fresh.length) activity.set(channelId, fresh);
    else activity.delete(channelId);
  }
}

export function clearContext(channelId) {
  conversations.delete(channelId);
  activity.delete(channelId);
}
