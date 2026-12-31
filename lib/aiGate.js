// lib/aiGate.js
// Strict AI decision system for YapNIp.

const FILLER = new Set([
  "lol", "lmao", "lmfao", "rofl",
  "fr", "yeah", "yea", "yes", "nah",
  "no", "ok", "okay", "yep", "yup",
  "true", "real", "same", "exactly",
  "fair", "bro", "bruh", "damn", "wow",
  "😭", "💀", "😂", "🤣", "🔥"
]);

const QUESTION_WORDS =
  /\b(what|why|how|when|where|who|which|whose|whom|explain|help|can you|could you|would you|should i|do you think|what do you think|is this|are these)\b/i;

const CONVERSATION_SIGNALS =
  /\b(think|thought|thoughts|opinion|honestly|actually|because|although|however|update|happened|changed|explain|recommend|suggest|compare|difference|problem|issue|wondering|curious)\b/i;

function clean(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/<@!?[^>]+>/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[^\p{L}\p{N}\s?!']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isFiller(text) {
  const words = clean(text)
    .replace(/[?!]/g, "")
    .split(" ")
    .filter(Boolean);

  return (
    words.length === 0 ||
    (
      words.length <= 3 &&
      words.every(word => FILLER.has(word))
    )
  );
}

function matchesTopics(text, topics = []) {
  return topics.some(topic => {
    const word = typeof topic === "string"
      ? topic
      : topic?.word;

    return word &&
      text.includes(String(word).toLowerCase());
  });
}

export function shouldUseAI({
  message,
  isDirectInteraction = false,
  mood = "normal",
  currentTopics = [],
  risingTopics = [],
  recentMessages = []
}) {
  const text = clean(message);

  if (!text) {
    return {
      allowed: false,
      score: 0,
      reason: "empty_message"
    };
  }

  // Filler is rejected even when directly addressed.
  if (isFiller(text)) {
    return {
      allowed: false,
      score: 0,
      reason: "filler_message"
    };
  }

  let score = 0;
  const reasons = [];

  const words = text.split(" ");

  const hasQuestionMark = text.includes("?");
  const hasQuestionWords = QUESTION_WORDS.test(text);
  const hasConversationSignal =
    CONVERSATION_SIGNALS.test(text);

  // Meaningful questions.
  if (hasQuestionMark) {
    score += 3;
    reasons.push("question_mark");
  }

  if (hasQuestionWords) {
    score += 2;
    reasons.push("question_intent");
  }

  // Conversation quality.
  if (hasConversationSignal) {
    score += 2;
    reasons.push("conversation_signal");
  }

  if (words.length >= 5) {
    score += 1;
    reasons.push("substantive_message");
  }

  if (words.length >= 10) {
    score += 1;
    reasons.push("detailed_message");
  }

  // Relevant server topics.
  if (matchesTopics(text, currentTopics)) {
    score += 2;
    reasons.push("current_topic");
  }

  if (matchesTopics(text, risingTopics)) {
    score += 2;
    reasons.push("rising_topic");
  }

  // Recent conversation context.
  if (recentMessages.length >= 4) {
    score += 1;
    reasons.push("conversation_context");
  }

  // Activity is only a small bonus.
  if (mood === "busy" || mood === "chaos") {
    score += 1;
    reasons.push("server_activity");
  }

  // Direct interaction is a bonus, never an automatic pass.
  if (isDirectInteraction) {
    score += 1;
    reasons.push("direct_interaction");
  }

  // Higher threshold for normal conversation.
  // Direct interactions still need meaningful content.
  const threshold = isDirectInteraction ? 6 : 8;

  const allowed = score >= threshold;

  return {
    allowed,
    score,
    threshold,
    reason: allowed
      ? reasons.join(",") || "qualified"
      : "score_too_low"
  };
}
