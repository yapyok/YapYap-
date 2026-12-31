// lib/ai.js
// YapNIp AI Response Engine
//
// AI is ONLY used when the local YapNIp brain
// decides that a response is worth generating.
//
// Keep this file independent from the behavior engine.

const OPENROUTER_URL =
  "https://openrouter.ai/api/v1/chat/completions";

// Change this later if you want to experiment
// with another OpenRouter model.
const MODEL =
  "nvidia/nemotron-3-ultra-550b-a55b:free";

const MAX_RESPONSE_LENGTH = 400;


function getApiKey() {
  return process.env.OPENROUTER_API_KEY;
}


function cleanAIResponse(text) {
  if (!text) {
    return "";
  }

  let cleaned =
    String(text)
      .trim()
      .replace(/^["']|["']$/g, "")
      .trim();

  // Remove common robotic prefixes.
  cleaned =
    cleaned.replace(
      /^(sure|sure!|of course|here's my take|here is my take)[:,]?\s*/i,
      ""
    );

  // Hard safety limit.
  if (
    cleaned.length >
    MAX_RESPONSE_LENGTH
  ) {
    cleaned =
      cleaned.slice(
        0,
        MAX_RESPONSE_LENGTH
      );

    const lastSpace =
      cleaned.lastIndexOf(" ");

    if (
      lastSpace > 100
    ) {
      cleaned =
        cleaned.slice(
          0,
          lastSpace
        );
    }

    cleaned += "…";
  }

  return cleaned;
}


export async function generateAIReply({
  userMessage,
  currentTopic = "",
  risingTopics = [],
  mood = "normal",
  recentMessages = [],
  importantWords = []
}) {
  const apiKey =
    getApiKey();

  if (!apiKey) {
    console.error(
      "[YapNIp AI] Missing OPENROUTER_API_KEY"
    );

    return "";
  }

  const recentConversation =
    recentMessages
      .slice(-6)
      .map(message => {
        const author =
          message.author ||
          "user";

        const content =
          message.content ||
          "";

        return `${author}: ${content}`;
      })
      .join("\n");


  const rising =
    risingTopics
      .slice(0, 5)
      .map(topic =>
        typeof topic === "string"
          ? topic
          : topic?.word
      )
      .filter(Boolean)
      .join(", ");


  const words =
    importantWords
      .slice(0, 10)
      .join(", ");


  const systemPrompt = `
You are YapNIp, a casual chat bot that lives inside a Yapper server.

You are NOT a formal assistant.

Your personality:
- casual
- natural
- slightly chaotic
- conversational
- sometimes funny
- understands internet slang
- does not sound like a corporate AI

RESPONSE LENGTH:
- Usually ONE short sentence.
- TWO short sentences are okay when necessary.
- Hard maximum: 400 characters.
- Never write essays.
- Never dump paragraphs.
- Never use numbered lists unless the user explicitly asks for a list.
- Never say "Sure! Here's..."
- Never repeat the user's question.
- Never explain your reasoning.
- Do not mention being an AI unless directly asked.
- If the message is just filler like "lol", "fr", "yeah", "💀", etc., give no response.

SERVER CONTEXT:
Current topic: ${currentTopic || "unknown"}
Rising topics: ${rising || "none"}
Mood: ${mood}
Important words: ${words || "none"}

RECENT CONVERSATION:
${recentConversation || "No recent conversation available."}

Generate ONE natural response to the user's latest message.
`.trim();


  const body = {
    model: MODEL,

    messages: [
      {
        role: "system",
        content:
          systemPrompt
      },

      {
        role: "user",
        content:
          userMessage
      }
    ],

    temperature: 0.9,

    max_tokens: 100
  };


  try {
    const response =
      await fetch(
        OPENROUTER_URL,
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",

            "Authorization":
              `Bearer ${apiKey}`,

            "HTTP-Referer":
              "https://yapper.website",

            "X-Title":
              "YapNIp"
          },

          body:
            JSON.stringify(
              body
            )
        }
      );


    if (
      !response.ok
    ) {
      const errorText =
        await response.text();

      console.error(
        `[YapNIp AI] API error ${response.status}: ${errorText}`
      );

      return "";
    }


    const data =
      await response.json();


    const content =
      data
        ?.choices?.[0]
        ?.message
        ?.content;


    if (!content) {
      console.error(
        "[YapNIp AI] No response content"
      );

      return "";
    }


    return cleanAIResponse(
      content
    );

  } catch (error) {
    console.error(
      "[YapNIp AI] Request failed:",
      error.message
    );

    return "";
  }
}
