// YapYap++ Conversation Context v2
// Short-lived, bounded context. Message text is never persisted to disk.

export const conversations = new Map();
export const activity = new Map();

const CONTEXT_LIFETIME = 3 * 60 * 1000;
const ACTIVITY_WINDOW = 60 * 1000;
const MAX_MESSAGES = 32;
const MAX_CONTENT_LENGTH = 500;
const MAX_CHANNELS = 500;

function id(value) { return value == null ? "" : String(value); }

function trimChannels(map) {
  if (map.size <= MAX_CHANNELS) return;
  const oldest = [...map.entries()].sort((a, b) => {
    const aTime = Array.isArray(a[1]) ? (a[1].at(-1)?.time || a[1].at(-1) || 0) : 0;
    const bTime = Array.isArray(b[1]) ? (b[1].at(-1)?.time || b[1].at(-1) || 0) : 0;
    return aTime - bTime;
  });
  for (let i = 0; i < map.size - MAX_CHANNELS; i++) map.delete(oldest[i][0]);
}

const CONTEXT_STOP_WORDS = new Set(["the","and","for","are","but","you","your","that","this","with","was","were","have","has","had","not","just","what","when","where","who","why","how","can","could","would","should","from","they","them","then","there","their","about","into","its","lol","lmao","yeah","nah"]);

function deriveWords(content) {
  return [...new Set(String(content || "").toLowerCase()
    .replace(/https?:\\/\\/\\S+/gi, " ")
    .replace(/<@!?[^>]+>|<#\\d+>|<@&\\d+>/g, " ")
    .replace(/[^\\p{L}\\p{N}'\\s]/gu, " ")
    .split(/\\s+/)
    .filter(word => word.length >= 3 && word.length <= 28 && !CONTEXT_STOP_WORDS.has(word) && !/^\\d+$/.test(word)))].slice(0, 24);
}

export function addContext(channelId, msg, words = []) {
  if (!channelId || !msg) return;
  const channel = id(channelId);
  let list = conversations.get(channel);
  if (!list) { list = []; conversations.set(channel, list); }

  const messageId = msg.id == null ? null : id(msg.id);
  if (messageId && list.some(item => item.id === messageId)) return;

  const author = typeof msg.author === "string"
    ? msg.author
    : msg.author?.username || msg.author?.name || msg.author?.display_name ||
      msg.author?.global_name || (msg.author_id ? `User ${id(msg.author_id).slice(0, 6)}` : "Someone");

  const content = String(msg.content || "").replace(/\s+/g, " ").trim().slice(0, MAX_CONTENT_LENGTH);
  if (!content) return;

  list.push({
    id: messageId,
    authorId: msg.author_id == null ? null : id(msg.author_id),
    author: String(author).slice(0, 80),
    content,
    words: Array.isArray(words) && words.length ? [...new Set(words.filter(word => typeof word === "string"))].slice(0, 24) : deriveWords(content),
    time: Date.now()
  });
  while (list.length > MAX_MESSAGES) list.shift();
  trimChannels(conversations);
}

export function recordActivity(channelId) {
  if (!channelId) return 0;
  const channel = id(channelId);
  const now = Date.now();
  let list = activity.get(channel);
  if (!list) { list = []; activity.set(channel, list); }
  list.push(now);
  while (list.length && now - list[0] > ACTIVITY_WINDOW) list.shift();
  trimChannels(activity);
  return list.length;
}

export function getMood(channelId) {
  const count = activity.get(id(channelId))?.length || 0;
  if (count >= 36) return "chaos";
  if (count >= 18) return "busy";
  if (count >= 6) return "normal";
  return "quiet";
}

export function getTopics(channelId) {
  const now = Date.now();
  const scores = new Map();
  for (const message of conversations.get(id(channelId)) || []) {
    const freshness = Math.max(0.15, 1 - (now - message.time) / CONTEXT_LIFETIME);
    for (const word of message.words) {
      scores.set(word, (scores.get(word) || 0) + freshness);
    }
  }
  return [...scores.entries()]
    .filter(([, score]) => score >= 1.5)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([word]) => word);
}

export function getRecentMessages(channelId) {
  const now = Date.now();
  return (conversations.get(id(channelId)) || []).filter(item => now - item.time <= CONTEXT_LIFETIME);
}

export function getContextSummary(channelId) {
  const messages = getRecentMessages(channelId);
  return {
    messageCount: messages.length,
    activeUsers: new Set(messages.map(item => item.authorId).filter(Boolean)).size,
    topics: getTopics(channelId),
    mood: getMood(channelId),
    latestMessageAt: messages.at(-1)?.time || null
  };
}

export function cleanupContext() {
  const now = Date.now();
  for (const [channelId, list] of conversations) {
    const fresh = list.filter(item => now - item.time < CONTEXT_LIFETIME);
    if (fresh.length) conversations.set(channelId, fresh);
    else conversations.delete(channelId);
  }
  for (const [channelId, list] of activity) {
    const fresh = list.filter(time => now - time < ACTIVITY_WINDOW);
    if (fresh.length) activity.set(channelId, fresh);
    else activity.delete(channelId);
  }
}

export function clearContext(channelId) {
  conversations.delete(id(channelId));
  activity.delete(id(channelId));
}
