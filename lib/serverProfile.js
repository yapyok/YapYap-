import {
  eatMessage,
  getTopWords,
  getTopRelations
} from './hunger.js';

// ─────────────────────────────
// CONFIG
// ─────────────────────────────

const MAX_SCAN_MESSAGES = 150;

const PROFILE_LIFETIME = 6 * 60 * 60 * 1000;

// Topics become less important as they age.
const TOPIC_LIFETIME = 45 * 60 * 1000;

// How many live topic signals we keep.
const MAX_LIVE_TOPICS = 40;

// ─────────────────────────────
// MEMORY
// ─────────────────────────────

// channelId -> server profile
const profiles = new Map();

// channelId -> live topic map
const liveTopics = new Map();
const scanPromises = new Map();
const seenMessages = new Map();
const MAX_PROFILES = 500;
const MAX_SEEN_MESSAGES_PER_CHANNEL = 160;

// ─────────────────────────────
// STOP WORDS
// ─────────────────────────────

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'been',
  'but',
  'by',
  'can',
  'could',
  'did',
  'do',
  'does',
  'for',
  'from',
  'get',
  'got',
  'had',
  'has',
  'have',
  'he',
  'her',
  'here',
  'him',
  'his',
  'how',
  'i',
  'if',
  'in',
  'into',
  'is',
  'it',
  'its',
  'just',
  'me',
  'my',
  'no',
  'not',
  'of',
  'on',
  'or',
  'our',
  'so',
  'some',
  'than',
  'that',
  'the',
  'their',
  'them',
  'then',
  'there',
  'they',
  'this',
  'to',
  'too',
  'was',
  'we',
  'were',
  'what',
  'when',
  'where',
  'which',
  'who',
  'why',
  'will',
  'with',
  'would',
  'you',
  'your',
  'yeah',
  'yes',
  'nah',
  'lol',
  'lmao',
  'fr',
  'bro'
]);

// ─────────────────────────────
// CREATE PROFILE
// ─────────────────────────────

function createEmptyProfile(channelId) {
  return {
    channelId,

    createdAt: Date.now(),
    updatedAt: Date.now(),

    scanned: false,

    messageCount: 0,

    averageMessageLength: 0,

    activity: 'quiet',

    style: {
      type: 'unknown',

      shortMessages: 0,
      mediumMessages: 0,
      longMessages: 0,

      emojiMessages: 0,
      questionMessages: 0
    },

    // Long-term-ish vocabulary
    vocabulary: [],

    // Strong word relationships
    relations: [],

    // Current conversation topics
    topics: [],

    // Topics that are rising right now
    risingTopics: [],

    // General server personality
    personality: {
      casual: 0,
      chaotic: 0,
      serious: 0,
      curious: 0,
      social: 0
    }
  };
}

// ─────────────────────────────
// GET PROFILE
// ─────────────────────────────

function getProfile(channelId) {
  if (!profiles.has(channelId)) {
    if (profiles.size >= MAX_PROFILES) {
      const oldest = [...profiles.entries()].sort((a, b) => a[1].updatedAt - b[1].updatedAt)[0];
      if (oldest) {
        profiles.delete(oldest[0]);
        liveTopics.delete(oldest[0]);
        seenMessages.delete(oldest[0]);
      }
    }
    profiles.set(channelId, createEmptyProfile(channelId));
  }
  return profiles.get(channelId);
}

// ─────────────────────────────
// GET TOPIC MAP
// ─────────────────────────────

function getTopicMap(channelId) {
  if (!liveTopics.has(channelId)) {
    liveTopics.set(
      channelId,
      new Map()
    );
  }

  return liveTopics.get(channelId);
}

// ─────────────────────────────
// CLEAN TEXT
// ─────────────────────────────

function cleanText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/www\.\S+/gi, ' ')
    .replace(/<@[^>]+>/g, ' ')
    .replace(/<#\d+>/g, ' ')
    .replace(/<@&\d+>/g, ' ')
    .replace(/[#@][\w-]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s!?💀😭😂🤣🔥❤️💯😈😎]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ─────────────────────────────
// EXTRACT TOPIC WORDS
// ─────────────────────────────

function extractTopicWords(text) {
  const cleaned = cleanText(text);

  if (!cleaned) {
    return [];
  }

  const words = cleaned
    .split(/\s+/)
    .map(word => word.trim())
    .filter(word => {
      if (!word) return false;
      if (word.length < 3) return false;
      if (word.length > 32) return false;
      if (STOP_WORDS.has(word)) return false;

      return true;
    });

  return [...new Set(words)].slice(0, 24);
}

// ─────────────────────────────
// DETECT PERSONALITY SIGNALS
// ─────────────────────────────

function updatePersonality(
  profile,
  message
) {
  const text =
    String(
      message?.content || ''
    ).trim();

  if (!text) {
    return;
  }

  const lower =
    text.toLowerCase();

  const personality =
    profile.personality;

  // Casual language
  if (
    /\b(lol|lmao|bro|fr|nah|yeah|yo|ngl|idk|wtf)\b/i
      .test(lower)
  ) {
    personality.casual += 1;
  }

  // Chaotic energy
  if (
    /[💀😭😂🤣🔥]/u.test(text) ||
    /!{2,}/.test(text) ||
    /\b(chaos|crazy|insane|wild|wtf)\b/i
      .test(lower)
  ) {
    personality.chaotic += 1;
  }

  // Questions / curiosity
  if (
    /[?？]/.test(text) ||
    /\b(why|how|what|when|where|which)\b/i
      .test(lower)
  ) {
    personality.curious += 1;
  }

  // Social conversation
  if (
    /\b(guys|everyone|anyone|someone|we|us)\b/i
      .test(lower)
  ) {
    personality.social += 1;
  }

  // More serious discussion
  if (
    text.length > 100 &&
    !/[💀😭😂🤣]/u.test(text)
  ) {
    personality.serious += 1;
  }
}

// ─────────────────────────────
// UPDATE LIVE TOPICS
// ─────────────────────────────
//
// A topic gets stronger when it appears.
// Repeated recent mentions create momentum.

function updateLiveTopics(
  channelId,
  message
) {
  const words =
    extractTopicWords(
      message?.content
    );

  if (!words.length) {
    return;
  }

  const topics =
    getTopicMap(channelId);

  const now =
    Date.now();

  for (const word of words) {
    const existing =
      topics.get(word);

    if (existing) {
      existing.count += 1;

      existing.recentHits += 1;

      existing.lastSeen =
        now;

      // Momentum increases when
      // the same topic keeps appearing.
      existing.momentum += 1;
    } else {
      topics.set(
        word,
        {
          word,

          count: 1,

          recentHits: 1,

          momentum: 1,

          firstSeen: now,

          lastSeen: now
        }
      );
    }
  }

  enforceTopicLimit(channelId);
}

// ─────────────────────────────
// TOPIC SCORE
// ─────────────────────────────

function getTopicScore(topic) {
  const age =
    Date.now() -
    topic.lastSeen;

  const decay =
    Math.max(
      0,
      1 -
        age /
          TOPIC_LIFETIME
    );

  // Recent activity matters more
  // than ancient activity.
  return (
    topic.count *
      (0.25 + decay) +
    topic.momentum *
      0.8
  );
}

// ─────────────────────────────
// GET CURRENT TOPICS
// ─────────────────────────────

function getCurrentTopics(
  channelId,
  limit = 10
) {
  const topics =
    getTopicMap(channelId);

  return [...topics.values()]
    .map(topic => ({
      word:
        topic.word,

      score:
        Number(
          getTopicScore(topic)
            .toFixed(2)
        ),

      mentions:
        topic.count,

      momentum:
        Number(
          topic.momentum
            .toFixed(2)
        ),

      lastSeen:
        topic.lastSeen
    }))
    .filter(topic => {
      return (
        Date.now() -
          topic.lastSeen <
        TOPIC_LIFETIME
      );
    })
    .sort(
      (a, b) =>
        b.score -
        a.score
    )
    .slice(
      0,
      limit
    );
}

// ─────────────────────────────
// GET RISING TOPICS
// ─────────────────────────────
//
// Rising = recently mentioned repeatedly.

function getRisingTopics(
  channelId,
  limit = 5
) {
  const topics =
    getTopicMap(channelId);

  return [...topics.values()]
    .filter(topic => {
      const age =
        Date.now() -
        topic.lastSeen;

      return (
        age <
        10 * 60 * 1000
      );
    })
    .sort(
      (a, b) =>
        b.momentum -
        a.momentum
    )
    .slice(
      0,
      limit
    )
    .map(topic => ({
      word:
        topic.word,

      momentum:
        Number(
          topic.momentum
            .toFixed(2)
        ),

      mentions:
        topic.count
    }));
}

// ─────────────────────────────
// CALCULATE SERVER PERSONALITY
// ─────────────────────────────

function detectServerPersonality(
  profile
) {
  const p =
    profile.personality;

  const values = {
    casual:
      p.casual,

    chaotic:
      p.chaotic,

    serious:
      p.serious,

    curious:
      p.curious,

    social:
      p.social
  };

  const sorted =
    Object.entries(values)
      .sort(
        (a, b) =>
          b[1] -
          a[1]
      );

  if (
    !sorted.length ||
    sorted[0][1] === 0
  ) {
    return 'unknown';
  }

  const primary =
    sorted[0][0];

  const labels = {
    casual:
      'casual',

    chaotic:
      'chaotic',

    serious:
      'serious',

    curious:
      'curious',

    social:
      'social'
  };

  return labels[primary];
}

// ─────────────────────────────
// MESSAGE STYLE
// ─────────────────────────────

function analyseMessage(
  profile,
  message
) {
  const content =
    String(
      message?.content ||
        ''
    ).trim();

  if (!content) {
    return;
  }

  const length =
    content.length;

  profile.messageCount += 1;

  if (length < 30) {
    profile.style.shortMessages += 1;
  } else if (length < 100) {
    profile.style.mediumMessages += 1;
  } else {
    profile.style.longMessages += 1;
  }

  if (
    /[💀😭😂🤣🔥❤️💯😈😎]/u
      .test(content)
  ) {
    profile.style.emojiMessages += 1;
  }

  if (
    /[?？]/.test(content)
  ) {
    profile.style.questionMessages += 1;
  }

  updatePersonality(
    profile,
    message
  );
}

// ─────────────────────────────
// ACTIVITY
// ─────────────────────────────

function estimateActivity(
  messageCount,
  timeWindowMinutes
) {
  if (
    timeWindowMinutes <= 0
  ) {
    return 'quiet';
  }

  const messagesPerMinute =
    messageCount /
    timeWindowMinutes;

  if (
    messagesPerMinute >=
    30
  ) {
    return 'chaotic';
  }

  if (
    messagesPerMinute >=
    15
  ) {
    return 'busy';
  }

  if (
    messagesPerMinute >=
    5
  ) {
    return 'active';
  }

  if (
    messagesPerMinute >=
    1
  ) {
    return 'normal';
  }

  return 'quiet';
}

// ─────────────────────────────
// SERVER STYLE
// ─────────────────────────────

function detectStyle(
  profile
) {
  const total =
    profile.messageCount;

  if (!total) {
    return 'unknown';
  }

  const shortRatio =
    profile.style.shortMessages /
    total;

  const emojiRatio =
    profile.style.emojiMessages /
    total;

  const questionRatio =
    profile.style.questionMessages /
    total;

  const longRatio =
    profile.style.longMessages /
    total;

  if (
    shortRatio >= 0.7 &&
    emojiRatio >= 0.25
  ) {
    return 'very casual';
  }

  if (
    shortRatio >= 0.7
  ) {
    return 'casual';
  }

  if (
    questionRatio >= 0.25
  ) {
    return 'discussion-heavy';
  }

  if (
    longRatio >= 0.35
  ) {
    return 'detailed';
  }

  return 'mixed';
}

// ─────────────────────────────
// REFRESH KNOWLEDGE
// ─────────────────────────────

function refreshKnowledge(
  profile
) {
  profile.vocabulary =
    getTopWords(
      profile.channelId,
      30
    );

  profile.relations =
    getTopRelations(
      profile.channelId,
      40
    );

  profile.topics =
    getCurrentTopics(
      profile.channelId,
      10
    );

  profile.risingTopics =
    getRisingTopics(
      profile.channelId,
      5
    );

  profile.style.type =
    detectStyle(
      profile
    );

  profile.updatedAt =
    Date.now();
}

// ─────────────────────────────
// INITIAL SERVER SCAN
// ─────────────────────────────

async function scanChannelInternal(
  bot,
  channelId,
  currentMessage = null
) {
  if (
    !bot ||
    !channelId
  ) {
    return null;
  }

  const profile =
    getProfile(
      channelId
    );

  if (
    profile.scanned
  ) {
    return profile;
  }

  let messages;

  try {
    messages =
      await bot.messages(
        channelId,
        MAX_SCAN_MESSAGES
      );
  } catch (error) {
    console.error(
      `[YapNIp] Server scan failed for ${channelId}:`,
      error
    );

    return profile;
  }

  if (
    !Array.isArray(
      messages
    )
  ) {
    if (
      Array.isArray(
        messages?.messages
      )
    ) {
      messages =
        messages.messages;
    } else {
      messages = [];
    }
  }

  if (
    !messages.length
  ) {
    profile.scanned =
      true;

    profile.updatedAt =
      Date.now();

    console.log(
      `[YapNIp] Server scan complete for ${channelId}: no messages found.`
    );

    return profile;
  }

  const currentMessageId =
    currentMessage?.id ||
    null;

  const analysedMessages =
    [];

  // ─────────────────────────
  // PROCESS HISTORY
  // ─────────────────────────

  for (
    const message of
      messages
  ) {
    // Don't process the live
    // message twice.
    if (
      currentMessageId &&
      message?.id ===
        currentMessageId
    ) {
      continue;
    }

    analysedMessages.push(
      message
    );

    analyseMessage(
      profile,
      message
    );

    updateLiveTopics(
      channelId,
      message
    );

    if (
      message?.content &&
      message?.author_id
    ) {
      eatMessage(
        channelId,
        message.content,
        message.author_id
      );
    }
  }

  profile.averageMessageLength =
    calculateAverageLength(
      analysedMessages
    );

  // ─────────────────────────
  // ACTIVITY WINDOW
  // ─────────────────────────

  const timestamps =
    analysedMessages
      .map(
        message => {
          const value =
            message?.created_at;

          if (!value) {
            return null;
          }

          const time =
            new Date(
              value
            ).getTime();

          return Number.isNaN(
            time
          )
            ? null
            : time;
        }
      )
      .filter(Boolean)
      .sort(
        (a, b) =>
          a - b
      );

  let timeWindowMinutes =
    30;

  if (
    timestamps.length >=
    2
  ) {
    const difference =
      timestamps[
        timestamps.length -
          1
      ] -
      timestamps[0];

    timeWindowMinutes =
      Math.max(
        1,
        difference /
          60000
      );
  }

  profile.activity =
    estimateActivity(
      profile.messageCount,
      timeWindowMinutes
    );

  refreshKnowledge(
    profile
  );

  profile.scanned =
    true;

  profile.updatedAt =
    Date.now();

  console.log(
    `[YapNIp] Server scan complete for ${channelId}: ` +
    `${profile.messageCount} messages analysed.`
  );

  return profile;
}

// Prevent bursts of incoming messages from starting duplicate history scans.
async function scanChannel(bot, channelId, currentMessage = null) {
  if (!bot || !channelId) return null;
  const profile = getProfile(channelId);
  if (profile.scanned) return profile;
  const existing = scanPromises.get(channelId);
  if (existing) return existing;
  const pending = scanChannelInternal(bot, channelId, currentMessage)
    .finally(() => scanPromises.delete(channelId));
  scanPromises.set(channelId, pending);
  return pending;
}

// ─────────────────────────────
// LIVE MESSAGE OBSERVATION
// ─────────────────────────────

function observeMessage(
  channelId,
  message
) {
  if (
    !channelId ||
    !message
  ) {
    return;
  }

  const messageId = message.id == null ? null : String(message.id);
  if (messageId) {
    let seen = seenMessages.get(channelId);
    if (!seen) { seen = new Set(); seenMessages.set(channelId, seen); }
    if (seen.has(messageId)) return;
    seen.add(messageId);
    while (seen.size > MAX_SEEN_MESSAGES_PER_CHANNEL) seen.delete(seen.values().next().value);
  }

  const profile = getProfile(channelId);

  // Update profile style
  analyseMessage(
    profile,
    message
  );

  // Update live topics
  updateLiveTopics(
    channelId,
    message
  );

  const oldCount =
    profile.messageCount -
    1;

  const length =
    String(
      message.content ||
        ''
    ).trim().length;

  if (
    oldCount <= 0
  ) {
    profile.averageMessageLength =
      length;
  } else {
    profile.averageMessageLength =
      Math.round(
        (
          (
            profile.averageMessageLength *
            oldCount
          ) +
          length
        ) /
        profile.messageCount
      );
  }

  // Update activity using
  // the recent live window.
  profile.activity =
    estimateActivity(
      profile.messageCount,
      30
    );

  refreshKnowledge(
    profile
  );
}

// ─────────────────────────────
// CURRENT SERVER SUMMARY
// ─────────────────────────────

function getServerSummary(
  channelId
) {
  const profile =
    profiles.get(
      channelId
    );

  if (!profile) {
    return null;
  }

  return {
    activity:
      profile.activity,

    style:
      profile.style.type,

    personality:
      detectServerPersonality(
        profile
      ),

    averageMessageLength:
      profile.averageMessageLength,

    messageCount:
      profile.messageCount,

    topics:
      profile.topics,

    risingTopics:
      profile.risingTopics,

    vocabulary:
      profile.vocabulary
        .slice(0, 15),

    relations:
      profile.relations
        .slice(0, 20),

    updatedAt:
      profile.updatedAt
  };
}

// ─────────────────────────────
// TOPIC CLEANUP
// ─────────────────────────────

function cleanupLiveTopics() {
  const now =
    Date.now();

  for (
    const [
      channelId,
      topics
    ] of liveTopics
  ) {
    for (
      const [
        word,
        topic
      ] of topics
    ) {
      const age =
        now -
        topic.lastSeen;

      if (
        age >
        TOPIC_LIFETIME
      ) {
        topics.delete(
          word
        );
        continue;
      }

      // Slowly reduce momentum.
      topic.momentum *=
        0.95;

      // Prevent tiny floating
      // point values hanging around.
      if (
        topic.momentum <
        0.05
      ) {
        topic.momentum =
          0.05;
      }

      // Recent hit count is
      // also allowed to decay.
      topic.recentHits *=
        0.95;
    }

    if (
      topics.size === 0
    ) {
      liveTopics.delete(
        channelId
      );
    }
  }
}

// ─────────────────────────────
// LIMIT TOPICS
// ─────────────────────────────

function enforceTopicLimit(
  channelId
) {
  const topics =
    getTopicMap(
      channelId
    );

  if (
    topics.size <=
    MAX_LIVE_TOPICS
  ) {
    return;
  }

  const sorted =
    [...topics.values()]
      .sort(
        (a, b) =>
          getTopicScore(a) -
          getTopicScore(b)
      );

  const removeCount =
    topics.size -
    MAX_LIVE_TOPICS;

  for (
    let i = 0;
    i < removeCount;
    i++
  ) {
    topics.delete(
      sorted[i].word
    );
  }
}

// ─────────────────────────────
// PROFILE CLEANUP
// ─────────────────────────────

function cleanupServerProfiles() {
  const now =
    Date.now();

  for (
    const [
      channelId,
      profile
    ] of profiles
  ) {
    if (
      now -
        profile.updatedAt >
      PROFILE_LIFETIME
    ) {
      profiles.delete(
        channelId
      );
    }
  }

  cleanupLiveTopics();
}

// ─────────────────────────────
// CLEAR PROFILE
// ─────────────────────────────

function clearServerProfile(
  channelId
) {
  profiles.delete(
    channelId
  );

  liveTopics.delete(
    channelId
  );
  scanPromises.delete(channelId);
  seenMessages.delete(channelId);
}

// ─────────────────────────────
// EXTRA HELPERS
// ─────────────────────────────

function calculateAverageLength(
  messages
) {
  if (
    !messages.length
  ) {
    return 0;
  }

  let total = 0;
  let count = 0;

  for (
    const message of
      messages
  ) {
    const content =
      String(
        message?.content ||
          ''
      ).trim();

    if (!content) {
      continue;
    }

    total +=
      content.length;

    count += 1;
  }

  if (
    count === 0
  ) {
    return 0;
  }

  return Math.round(
    total / count
  );
}

// ─────────────────────────────
// EXPORTS
// ─────────────────────────────

export {
  scanChannel,
  observeMessage,
  getProfile,
  getServerSummary,
  cleanupServerProfiles,
  clearServerProfile,
  getCurrentTopics,
  getRisingTopics
};