// lib/responseQuality.js
// YapNIp Response Quality Checker
//
// Checks AI responses before they reach the server.

const MAX_LENGTH = 400;
const MAX_SENTENCES = 3;

export function checkResponse(response) {
  if (!response || typeof response !== "string") {
    return {
      allowed: false,
      response: "",
      reason: "empty_response"
    };
  }

  let text = response
    .trim()
    .replace(/\s+/g, " ");

  if (!text) {
    return {
      allowed: false,
      response: "",
      reason: "empty_response"
    };
  }

  // Reject common AI error messages.
  if (
    /^(i cannot|i can't|as an ai|i am unable to|i'm unable to)/i.test(text)
  ) {
    return {
      allowed: false,
      response: "",
      reason: "robotic_response"
    };
  }

  // Reject responses that are too long.
  if (text.length > MAX_LENGTH) {
    return {
      allowed: false,
      response: "",
      reason: "too_long"
    };
  }

  // Reject paragraph-style responses.
  if (/\n/.test(response.trim())) {
    return {
      allowed: false,
      response: "",
      reason: "multiple_paragraphs"
    };
  }

  // Keep responses conversational.
  const sentences = text
    .split(/[.!?]+/)
    .filter(sentence => sentence.trim().length > 0);

  if (sentences.length > MAX_SENTENCES) {
    return {
      allowed: false,
      response: "",
      reason: "too_many_sentences"
    };
  }

  return {
    allowed: true,
    response: text,
    reason: "passed"
  };
}
