import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const OFFICIAL_SERVER_ID = process.env.YAPYAP_OFFICIAL_SERVER_ID || '897a292d-b9f0-4150-a1f8-ecc7b044d8cb';
const OWNER_ID = process.env.YAPYAP_REWARD_OWNER_ID || 'bf8c75f6-fb3c-42c1-834c-5cc02f61fb41';

// Keep the goal private. It is never exposed through a public command or reply.
const MESSAGE_GOAL = Math.max(1, Number(process.env.YAPYAP_REWARD_MESSAGE_GOAL || 10));
const ACTIVE_DAY_GOAL = Math.max(1, Number(process.env.YAPYAP_REWARD_ACTIVE_DAYS || 2));
const MIN_MESSAGE_LENGTH = 8;
const MIN_MESSAGE_GAP_MS = 30_000;
const DATA_DIR = path.join(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'community-rewards.json');

let state = loadState();

function loadState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return parsed && typeof parsed === 'object'
      ? { users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {} }
      : { users: {} };
  } catch {
    return { users: {} };
  }
}

function saveState() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const temp = DATA_FILE + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(temp, DATA_FILE);
}

function utcDay(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function fingerprint(content) {
  return createHash('sha256')
    .update(content.toLowerCase().replace(/\s+/g, ' ').trim())
    .digest('hex');
}

/**
 * Quietly tracks genuine activity in the official YapTok server only.
 * A qualifying member gets one DM and the owner gets one private notification.
 */
export async function trackCommunityReward(bot, msg) {
  try {
    if (!msg || msg.server_id !== OFFICIAL_SERVER_ID) return;
    if (!msg.author_id || msg.author_bot || msg.webhook_id) return;
    if (msg.author_id === OWNER_ID) return;

    const content = String(msg.content || '').trim();
    if (content.length < MIN_MESSAGE_LENGTH) return;
    if (/^\/(?:\w+)/.test(content)) return;

    const now = Date.now();
    const userId = String(msg.author_id);
    const hash = fingerprint(content);
    const record = state.users[userId] || {
      count: 0,
      days: [],
      recent: [],
      lastAt: 0,
      rewarded: false
    };

    if (record.rewarded) return;
    if (now - Number(record.lastAt || 0) < MIN_MESSAGE_GAP_MS) return;

    // Repeated/copy-pasted messages do not count as separate participation.
    record.recent = (Array.isArray(record.recent) ? record.recent : [])
      .filter((item) => now - item.at < 24 * 60 * 60 * 1000)
      .slice(-60);

    if (record.recent.some((item) => item.hash === hash)) return;

    record.count = Number(record.count || 0) + 1;
    record.lastAt = now;
    record.recent.push({ hash, at: now });

    const day = utcDay(now);
    record.days = [...new Set([...(Array.isArray(record.days) ? record.days : []), day])].sort();
    state.users[userId] = record;
    saveState();

    if (record.count < MESSAGE_GOAL || record.days.length < ACTIVE_DAY_GOAL) return;

    // Persist the one-time claim before sending to prevent duplicate notifications.
    record.rewarded = true;
    record.rewardedAt = new Date(now).toISOString();
    saveState();

    const memberName = typeof msg.author === 'string'\n      ? msg.author\n      : String(msg.author?.username || msg.username || 'A community member');
    const memberDm =
      "🎉 You've earned a YapTok community reward!\n\n" +
      "Thanks for being an active part of the official YapTok community. " +
      "The owner has been notified and will send your YapTok invitation link soon. 💛";

    const ownerDm =
      "🎁 YapTok community reward unlocked\n\n" +
      "Member: " + memberName + "\n" +
      "Account ID: " + userId + "\n" +
      "Server: Official YapTok server\n" +
      "Please send them their YapTok invitation link.";

    const results = await Promise.allSettled([
      bot.dmSend(userId, memberDm),
      bot.dmSend(OWNER_ID, ownerDm)
    ]);

    for (const result of results) {
      if (result.status === 'rejected') {
        console.error('[Community Rewards] DM delivery failed:', result.reason?.message || result.reason);
      }
    }

    console.log('[Community Rewards] Reward unlocked for ' + userId + '.');
  } catch (error) {
    console.error('[Community Rewards] Tracking error:', error?.message || error);
  }
}
