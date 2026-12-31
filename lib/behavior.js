// lib/behavior.js
// YapNIp Behavior Engine
// Local brain decides when to speak.
// AI is selective and protected by rate limits.

import {
  addWords,
  trackUser,
  trackUserReply
} from "./memory.js";

import {
  recordActivity,
  getMood,
  getRecentMessages
} from "./context.js";

import {
  getCurrentTopics,
  getRisingTopics
} from "./serverProfile.js";

import {
  cleanWords,
  pickWords
} from "./scoring.js";

import {
  mentionReply,
  directReply,
  autoReply,
  randomYap
} from "./responses.js";

import { generateAIReply } from "./ai.js";
import { shouldUseAI } from "./aiGate.js";
import { checkResponse } from "./responseQuality.js";
import { acquireAIRequest } from "./rateLimit.js";
import { buildLocalReply, clearLocalConversation } from "./localConversation.js";

// Local sentence generation is the default. AI assistance is opt-in.
const AI_ASSIST_ENABLED = process.env.YAPYAP_AI_ASSIST === "true";

const cooldowns = new Map();
const replyCooldowns = new Map();
const recentPhrases = new Map();
const botMessages = new Map();
const userCooldowns = new Map();

const MESSAGE_COOLDOWN = 9000;
const USER_COOLDOWN = 18000;
const REPLY_COOLDOWN = 3000;
const MAX_CHANNEL_STATES = 500;
const BOT_MESSAGE_LIFETIME = 10 * 60 * 1000;

const fillerWords = new Set([
  "lol", "lmao", "lmfao", "rofl",
  "fr", "yeah", "yea", "yes", "nah",
  "no", "ok", "okay", "yep", "yup",
  "true", "real", "same", "exactly",
  "fair", "damn", "wow", "bro", "bruh",
  "😭", "💀", "😂", "🤣", "🔥"
]);

function chance(value) {
  return Math.random() < value;
}

function canSpeak(channelId) {
  return Date.now() -
    (cooldowns.get(channelId) || 0) >= MESSAGE_COOLDOWN;
}

function setCooldown(channelId, userId) {
  const now = Date.now();
  cooldowns.set(channelId, now);
  if (userId) {
    let users = userCooldowns.get(channelId);
    if (!users) { users = new Map(); userCooldowns.set(channelId, users); }
    users.set(String(userId), now);
    while (users.size > 100) users.delete(users.keys().next().value);
  }
}

function canUserSpeak(channelId, userId) {
  const users = userCooldowns.get(channelId);
  const last = users?.get(String(userId)) || 0;
  return Date.now() - last >= USER_COOLDOWN;
}

function trimChannelStates() {
  for (const map of [cooldowns, replyCooldowns, recentPhrases, botMessages, userCooldowns]) {
    while (map.size > MAX_CHANNEL_STATES) map.delete(map.keys().next().value);
  }
}

// --------------------------------------------------
// Bot message tracking
// --------------------------------------------------

function rememberBotMessage(channelId, messageId) {
  if (!channelId || !messageId) return;

  if (!botMessages.has(channelId)) {
    botMessages.set(channelId, new Map());
  }

  botMessages.get(channelId).set(
    String(messageId),
    Date.now()
  );
}

function hasRememberedBotMessage(channelId, messageId) {
  if (!channelId || !messageId) return false;

  const messages = botMessages.get(channelId);
  if (!messages) return false;

  const timestamp = messages.get(String(messageId));
  if (!timestamp) return false;

  if (Date.now() - timestamp > BOT_MESSAGE_LIFETIME) {
    messages.delete(String(messageId));
    return false;
  }

  return true;
}

function cleanupBotMessages() {
  const now = Date.now();

  for (const [channelId, messages] of botMessages) {
    for (const [messageId, timestamp] of messages) {
      if (now - timestamp > BOT_MESSAGE_LIFETIME) {
        messages.delete(messageId);
      }
    }

    if (messages.size === 0) {
      botMessages.delete(channelId);
    }
  }
}

// --------------------------------------------------
// Duplicate response protection
// --------------------------------------------------

function rememberPhrase(channelId, phrase) {
  if (!recentPhrases.has(channelId)) {
    recentPhrases.set(channelId, []);
  }

  const now = Date.now();

  const fresh = recentPhrases.get(channelId)
    .filter(item => now - item.time < 120000);

  if (fresh.some(item =>
    item.phrase === phrase.toLowerCase()
  )) {
    recentPhrases.set(channelId, fresh);
    return false;
  }

  fresh.push({
    phrase: phrase.toLowerCase(),
    time: now
  });

  while (fresh.length > 30) {
    fresh.shift();
  }

  recentPhrases.set(channelId, fresh);
  return true;
}

// --------------------------------------------------
// Sending messages
// --------------------------------------------------

async function send(bot, channelId, text, replyTo, userId) {
  if (!text || !rememberPhrase(channelId, text)) {
    return false;
  }

  try {
    const result = await bot.send(
      channelId,
      text,
      replyTo ? { reply_to: replyTo } : {}
    );

    const messageId =
      result?.id ||
      result?.message?.id ||
      result?.data?.id ||
      result?.data?.message?.id;

    if (messageId) {
      rememberBotMessage(channelId, messageId);
    }

    setCooldown(channelId, userId);
    return true;

  } catch (error) {
    console.error("[YapNIp] Send error:", error);
    return false;
  }
}

// --------------------------------------------------
// Message detection
// --------------------------------------------------

function cleanMessage(text) {
  return String(text || "")
    .replace(/<@!?[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isFillerMessage(text) {
  const cleaned = cleanMessage(text)
    .toLowerCase()
    .replace(/[!?.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return true;

  const words = cleaned.split(" ");

  return words.length <= 3 &&
    words.every(word => fillerWords.has(word));
}

function containsQuestion(text) {
  return text.includes("?") ||
    /\b(what|why|how|when|where|who|which|do you|does|can you|could you|should i|is it|are you|help)\b/i.test(text);
}

function containsConversationSignal(text) {
  return /\b(look|listen|wait|actually|honestly|ngl|tbh|think|thought|thoughts|opinion|feel|feels|because|but|though|however|update|new|changed|happened|explain)\b/i.test(text);
}

function containsStrongReaction(text) {
  return /😭|💀|😂|🤣|🔥|❤️|💯|wtf|nahhh|insane|crazy|cooked|wild|bro what/i.test(text);
}

function topicMatchesMessage(message, topics = []) {
  const lower = message.toLowerCase();

  return topics.some(topic => {
    const word = typeof topic === "string"
      ? topic
      : topic?.word;

    return word &&
      lower.includes(String(word).toLowerCase());
  });
}

function isMeaningfulDirectMessage(message, topics = []) {
  const cleaned = cleanMessage(message);

  if (!cleaned || isFillerMessage(cleaned)) {
    return false;
  }

  const words = cleaned.split(/\s+/);

  return (
    containsQuestion(cleaned) ||
    containsConversationSignal(cleaned) ||
    words.length >= 5 ||
    topicMatchesMessage(cleaned, topics)
  );
}

// --------------------------------------------------
// Conversation history
// --------------------------------------------------

// Get the latest conversation without including
// the message currently being answered.
function getConversationHistory(channelId, currentMessageId) {
  return getRecentMessages(channelId)
    .filter(message =>
      String(message.id) !== String(currentMessageId)
    )
    .slice(-6)
    .map(message => ({
      author:
        message.author ||
        `User ${String(message.authorId || "").slice(0, 6)}`,
      content: String(message.content || "").slice(0, 400)
    }))
    .filter(message => message.content.trim());
}

// --------------------------------------------------
// Reply detection
// --------------------------------------------------

async function isReplyToBot(bot, msg) {
  if (!msg.reply_to_id) return false;

  if (
    hasRememberedBotMessage(
      msg.channel_id,
      msg.reply_to_id
    )
  ) {
    return true;
  }

  // Fallback for messages sent before a restart.
  try {
    const result = await bot.messages(msg.channel_id, 50);

    const messages = Array.isArray(result)
      ? result
      : result?.messages || result?.data || [];

    const original = messages.find(
      item => String(item.id) === String(msg.reply_to_id)
    );

    const botId = bot.user?.id;

    return Boolean(
      original &&
      botId &&
      String(original.author_id) === String(botId)
    );

  } catch (error) {
    console.error("[YapNIp] Reply detection error:", error);
    return false;
  }
}

// --------------------------------------------------
// AI response generation
// --------------------------------------------------

async function getAIResponse({
  message,
  currentTopic,
  currentTopics,
  risingTopics,
  mood,
  isDirectInteraction,
  channelId,
  userId,
  currentMessageId
}) {
  const cleanedMessage = cleanMessage(message);

  const recentMessages = getConversationHistory(
    channelId,
    currentMessageId
  );

  // Stage 1: reject empty and filler messages.
  if (!cleanedMessage || isFillerMessage(cleanedMessage)) {
    console.log("[YapNIp AI] Blocked filler.");
    return "";
  }

  // Stage 2: direct interactions must have substance.
  if (
    isDirectInteraction &&
    !isMeaningfulDirectMessage(cleanedMessage, [
      ...currentTopics,
      ...risingTopics
    ])
  ) {
    console.log("[YapNIp AI] Blocked low-value direct message.");
    return "";
  }

  // Stage 3: ask the AI gate to score the message.
  const decision = shouldUseAI({
    message: cleanedMessage,
    isDirectInteraction,
    mood,
    currentTopics,
    risingTopics,
    recentMessages
  });

  console.log(
    `[YapNIp AI Gate] ${decision.allowed ? "ALLOWED" : "BLOCKED"} | Score: ${decision.score} | ${decision.reason}`
  );

  if (!decision.allowed) {
    return "";
  }

  // Stage 4: reserve a rate-limit slot.
  const reservation = acquireAIRequest({
    channelId,
    userId,
    message: cleanedMessage
  });

  if (!reservation.allowed) {
    console.log(
      `[YapNIp Rate Limit] Blocked: ${reservation.reason}`
    );
    return "";
  }

  try {
    // Stage 5: generate the AI response.
    const response = await generateAIReply({
      userMessage: cleanedMessage,
      currentTopic,
      risingTopics,
      mood,
      recentMessages,
      importantWords: [
        ...currentTopics,
        ...risingTopics
      ].map(topic =>
        typeof topic === "string" ? topic : topic?.word
      ).filter(Boolean)
    });

    // Stage 6: quality control.
    const checked = checkResponse(response);

    if (!checked.allowed) {
      console.log(
        `[YapNIp AI Quality] Rejected: ${checked.reason}`
      );
      return "";
    }

    console.log("[YapNIp AI] Response approved.");
    return checked.response;

  } catch (error) {
    console.error("[YapNIp AI] Generation error:", error);
    return "";

  } finally {
    // Always release the concurrency slot.
    reservation.release();
  }
}

// --------------------------------------------------
// Main behavior engine
// --------------------------------------------------

export async function handleMessage(bot, msg) {
  const channelId = msg.channel_id;
  const userId = msg.author_id;

  if (!channelId || !userId || !msg.content?.trim()) {
    return;
  }

  // Ignore the bot's own messages.
  if (
    bot.user?.id &&
    String(userId) === String(bot.user.id)
  ) {
    return;
  }

  const content = msg.content.trim();

  // Read server state.
  const mood = getMood(channelId);

  const currentTopics =
    getCurrentTopics(channelId, 8) || [];

  const risingTopics =
    getRisingTopics(channelId, 8) || [];

  const currentTopic =
    currentTopics[0]?.word ||
    currentTopics[0] ||
    "";

  // ------------------------------------------------
  // Direct mention
  // ------------------------------------------------

  if (msg.mentioned) {
    const localResponse = buildLocalReply(channelId, userId, content, { direct: true });
    const aiResponse = AI_ASSIST_ENABLED && !localResponse
      ? await getAIResponse({
          message: content, currentTopic, currentTopics, risingTopics, mood,
          isDirectInteraction: true, channelId, userId, currentMessageId: msg.id
        })
      : "";
    await send(bot, channelId, localResponse || aiResponse || mentionReply(), msg.id, userId);

    return;
  }

  // ------------------------------------------------
  // Direct reply
  // ------------------------------------------------

  if (await isReplyToBot(bot, msg)) {
    const lastReply =
      replyCooldowns.get(channelId) || 0;

    if (Date.now() - lastReply < REPLY_COOLDOWN) {
      return;
    }

    trackUserReply(channelId, userId);

    const localResponse = buildLocalReply(channelId, userId, content, { direct: true });
    const aiResponse = AI_ASSIST_ENABLED && !localResponse
      ? await getAIResponse({
          message: content, currentTopic, currentTopics, risingTopics, mood,
          isDirectInteraction: true, channelId, userId, currentMessageId: msg.id
        })
      : "";
    const answer = localResponse || aiResponse || directReply(channelId, userId, content);

    const sent = await send(
      bot,
      channelId,
      answer,
      msg.id,
      userId
    );

    if (sent) {
      replyCooldowns.set(channelId, Date.now());
    }

    return;
  }

  // ------------------------------------------------
  // Normal messages
  // ------------------------------------------------

  const words = cleanWords(content);

  if (!words.length) return;

  trackUser(channelId, userId);
  recordActivity(channelId);

  // index.js already calls addContext().
  addWords(channelId, words, userId);

  if (isFillerMessage(content)) return;

  const question = containsQuestion(content);
  const reactionMessage = containsStrongReaction(content);
  const conversationSignal = containsConversationSignal(content);
  const longMessage = words.length >= 9;

  const topicMatch =
    topicMatchesMessage(content, currentTopics);

  const risingTopicMatch =
    topicMatchesMessage(content, risingTopics);

  // Keep the bot from crowding a busy channel or repeatedly
  // targeting the same person. Direct mentions/replies bypass this.
  if (!canSpeak(channelId) || !canUserSpeak(channelId, userId)) return;

  // Decide whether the local brain should speak.
  let replyChance = {
    quiet: 0.018,
    normal: 0.045,
    busy: 0.075,
    chaos: 0.095
  }[mood] ?? 0.04;

  if (reactionMessage) replyChance += 0.045;
  if (longMessage) replyChance += 0.02;
  if (question) replyChance += 0.055;
  if (conversationSignal) replyChance += 0.025;
  if (topicMatch) replyChance += 0.025;
  if (risingTopicMatch) replyChance += 0.035;

  replyChance = Math.min(replyChance, 0.24);

  // ------------------------------------------------
  // AI conversational response
  // ------------------------------------------------

  if (chance(replyChance)) {
    const localResponse = buildLocalReply(channelId, userId, content);
    const aiResponse = AI_ASSIST_ENABLED && !localResponse
      ? await getAIResponse({
          message: content, currentTopic, currentTopics, risingTopics, mood,
          isDirectInteraction: false, channelId, userId, currentMessageId: msg.id
        })
      : "";
    const answer = localResponse || aiResponse || autoReply(channelId, userId, content);

    if (answer) {
      await send(
        bot,
        channelId,
        answer,
        msg.id,
        userId
      );

      return;
    }
  }

  // ------------------------------------------------
  // Random vocabulary remix
  // ------------------------------------------------

  let yapChance = {
    quiet: 0.003,
    normal: 0.015,
    busy: 0.035,
    chaos: 0.055
  }[mood] ?? 0.015;

  if (topicMatch) yapChance += 0.015;
  if (risingTopicMatch) yapChance += 0.02;

  yapChance = Math.min(yapChance, 0.10);

  // Vocabulary remixes should add to a conversation, not interrupt
  // one-word messages or greetings with unrelated word salad.
  if (words.length >= 4 && chance(yapChance)) {
    const selected = pickWords(channelId, 3);

    if (selected.length >= 2) {
      const styles = [
        selected.join(" "),
        `bro ${selected.join(" ")}`,
        `${selected.join(" ")} 😭`,
        `nah ${selected.join(" ")} 💀`,
        `${selected.join(" ")} is crazy`
      ];

      const yap = styles[
        Math.floor(Math.random() * styles.length)
      ];

      await send(bot, channelId, yap, undefined, userId);

    } else {
      const yap = randomYap(channelId);

      if (yap) {
        await send(bot, channelId, yap, undefined, userId);
      }
    }
  }
}

// --------------------------------------------------
// Clear channel state
// --------------------------------------------------

export function clearBehavior(channelId) {
  clearLocalConversation(channelId);
  cooldowns.delete(channelId);
  replyCooldowns.delete(channelId);
  recentPhrases.delete(channelId);
  botMessages.delete(channelId);
  userCooldowns.delete(channelId);
}

// Clean old sent-message IDs.
setInterval(() => {
  cleanupBotMessages();
  trimChannelStates();
}, 60000).unref?.();
