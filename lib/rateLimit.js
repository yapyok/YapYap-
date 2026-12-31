// lib/rateLimit.js
// Strict OpenRouter protection for YapNIp.

const USER_COOLDOWN = 30000;
const CHANNEL_COOLDOWN = 8000;
const DUPLICATE_COOLDOWN = 120000;

const MINUTE_WINDOW = 60000;
const HOUR_WINDOW = 3600000;

const CHANNEL_MAX_REQUESTS = 4;
const GLOBAL_MAX_REQUESTS = 30;
const MAX_GLOBAL_ACTIVE = 2;

const userCooldowns = new Map();
const channelCooldowns = new Map();
const duplicateRequests = new Map();

const channelRequests = new Map();
const globalRequests = [];

let activeRequests = 0;

function normalize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/<@!?[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function pruneRequests(list, windowTime, now) {
  return list.filter(time => now - time < windowTime);
}

export function acquireAIRequest({
  channelId,
  userId,
  message
}) {
  const now = Date.now();
  const text = normalize(message);

  if (!channelId || !userId || !text) {
    return {
      allowed: false,
      reason: "invalid_request"
    };
  }

  const userKey = `${channelId}:${userId}`;
  const duplicateKey = `${userKey}:${text}`;

  // Per-user cooldown.
  if (
    now - (userCooldowns.get(userKey) || 0) <
    USER_COOLDOWN
  ) {
    return {
      allowed: false,
      reason: "user_cooldown"
    };
  }

  // Per-channel cooldown.
  if (
    now - (channelCooldowns.get(channelId) || 0) <
    CHANNEL_COOLDOWN
  ) {
    return {
      allowed: false,
      reason: "channel_cooldown"
    };
  }

  // Duplicate message protection.
  if (
    now - (duplicateRequests.get(duplicateKey) || 0) <
    DUPLICATE_COOLDOWN
  ) {
    return {
      allowed: false,
      reason: "duplicate_request"
    };
  }

  // Per-channel rolling minute limit.
  const channelHistory = pruneRequests(
    channelRequests.get(channelId) || [],
    MINUTE_WINDOW,
    now
  );

  if (channelHistory.length >= CHANNEL_MAX_REQUESTS) {
    channelRequests.set(channelId, channelHistory);

    return {
      allowed: false,
      reason: "channel_minute_limit"
    };
  }

  // Global rolling hourly limit.
  const freshGlobalHistory = pruneRequests(
    globalRequests,
    HOUR_WINDOW,
    now
  );

  globalRequests.length = 0;
  globalRequests.push(...freshGlobalHistory);

  if (globalRequests.length >= GLOBAL_MAX_REQUESTS) {
    return {
      allowed: false,
      reason: "global_hourly_limit"
    };
  }

  // Concurrent request limit.
  if (activeRequests >= MAX_GLOBAL_ACTIVE) {
    return {
      allowed: false,
      reason: "global_concurrency_limit"
    };
  }

  // Reserve the request.
  userCooldowns.set(userKey, now);
  channelCooldowns.set(channelId, now);
  duplicateRequests.set(duplicateKey, now);

  channelHistory.push(now);
  channelRequests.set(channelId, channelHistory);

  globalRequests.push(now);
  activeRequests++;

  let released = false;

  return {
    allowed: true,
    reason: "approved",

    release() {
      if (released) return;

      released = true;
      activeRequests = Math.max(0, activeRequests - 1);
    }
  };
}

export function cleanupRateLimits() {
  const now = Date.now();

  for (const [key, time] of userCooldowns) {
    if (now - time > HOUR_WINDOW) {
      userCooldowns.delete(key);
    }
  }

  for (const [key, time] of channelCooldowns) {
    if (now - time > HOUR_WINDOW) {
      channelCooldowns.delete(key);
    }
  }

  for (const [key, time] of duplicateRequests) {
    if (now - time > DUPLICATE_COOLDOWN) {
      duplicateRequests.delete(key);
    }
  }

  for (const [channelId, history] of channelRequests) {
    const fresh = pruneRequests(
      history,
      MINUTE_WINDOW,
      now
    );

    if (fresh.length) {
      channelRequests.set(channelId, fresh);
    } else {
      channelRequests.delete(channelId);
    }
  }

  const freshGlobal = pruneRequests(
    globalRequests,
    HOUR_WINDOW,
    now
  );

  globalRequests.length = 0;
  globalRequests.push(...freshGlobal);
}

const cleanupTimer = setInterval(cleanupRateLimits, 60000);
cleanupTimer.unref?.();
