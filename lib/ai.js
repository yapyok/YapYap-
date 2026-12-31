// lib/ai.js
// YapNIp AI Response Engine
//
// AI is ONLY used when the local YapNIp brain
// decides that a response is worth generating.
//
// Keep this file independent from the behavior engine.

const OPENROUTER_URL =
  "https://openrouter.ai/api/v1/chat/completions";

const GROQ_URL =
  "https://api.groq.com/openai/v1/chat/completions";

const MODEL =
  "google/gemma-4-31b-it:free";

const GROQ_MODEL =
  "openai/gpt-oss-20b";

const MAX_RESPONSE_LENGTH = 400;


function cleanAIResponse(text) {
  if (!text) {
    return "";
  }

  let cleaned =
    String(text)
      .trim()
      .replace(/^["']|["']$/g, "")
      .trim();

  cleaned =
    cleaned.replace(
      /^(sure|sure!|of course|here's my take|here is my take)[:,]?\s*/i,
      ""
    );

  if (cleaned.length > MAX_RESPONSE_LENGTH) {
    cleaned = cleaned.slice(0, MAX_RESPONSE_LENGTH);

    const lastSpace = cleaned.lastIndexOf(" ");

    if (lastSpace > 100) {
      cleaned = cleaned.slice(0, lastSpace);
    }

    cleaned += "…";
  }

  return cleaned;
}


async function requestCompletion({
  url,
  apiKey,
  model,
  messages,
  provider
}) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
      ...(provider === "openrouter"
        ? {
            "HTTP-Referer": "https://yapper.website",
            "X-Title": "YapNIp"
          }
        : {})
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: provider === "groq" ? 0.6 : 0.9,
      ...(provider === "groq"
        ? {
            // GPT-OSS can spend its output budget on reasoning.
            // Disable reasoning output so content contains the actual reply.
            include_reasoning: false,
            max_completion_tokens: 160
          }
        : {
            max_tokens: 100
          })
    }),
    signal: AbortSignal.timeout(20000)
  });

  if (!response.ok) {
    const errorText = await response.text();
    const error = new Error(
      `${provider} API error ${response.status}: ${errorText}`
    );

    error.status = response.status;
    throw error;
  }

  const data = await response.json();
  const message = data?.choices?.[0]?.message;
  let content = message?.content;

  // Be tolerant of providers returning text as content blocks.
  if (Array.isArray(content)) {
    content = content
      .map(part => typeof part === "string" ? part : part?.text || "")
      .join("");
  }

  if (typeof content !== "string" || !content.trim()) {
    const finishReason = data?.choices?.[0]?.finish_reason || "unknown";
    throw new Error(
      `${provider} returned no response content (finish_reason: ${finishReason})`
    );
  }

  return cleanAIResponse(content);
}




export async function generateAIReply({
  userMessage,
  currentTopic = "",
  risingTopics = [],
  mood = "normal",
  recentMessages = [],
  importantWords = []
}) {
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  const groqKey = process.env.GROQ_API_KEY;

  const recentConversation =
    recentMessages
      .slice(-6)
      .map(message => {
        const author = message.author || "user";
        const content = message.content || "";
        return `${author}: ${content}`;
      })
      .join("\n");

  const rising =
    risingTopics
      .slice(0, 5)
      .map(topic =>
        typeof topic === "string" ? topic : topic?.word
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

  const messages = [
    {
      role: "system",
      content: systemPrompt
    },
    {
      role: "user",
      content: userMessage
    }
  ];

  // Always try Gemma first. This also means YapYap automatically
  // switches back to Gemma as soon as its OpenRouter quota resets.
  if (openRouterKey) {
    try {
      const reply = await requestCompletion({
        url: OPENROUTER_URL,
        apiKey: openRouterKey,
        model: MODEL,
        messages,
        provider: "openrouter"
      });

      if (reply) {
        return reply;
      }
    } catch (error) {
      console.error("[YapNIp AI] OpenRouter failed:", error.message);

      // Groq is an independent provider, so try it after ANY
      // OpenRouter failure (including invalid model/key responses).
      // This prevents a provider-specific 4xx error from silently
      // skipping the configured backup.
      console.warn(
        "[YapNIp AI] Switching to Groq backup after OpenRouter failure."
      );
    }
  } else {
    console.warn(
      "[YapNIp AI] OPENROUTER_API_KEY missing; trying Groq backup."
    );
  }

  // Groq has its own quota, separate from OpenRouter.
  if (groqKey) {
    try {
      const reply = await requestCompletion({
        url: GROQ_URL,
        apiKey: groqKey,
        model: GROQ_MODEL,
        messages,
        provider: "groq"
      });

      if (reply) {
        console.info("[YapNIp AI] Reply generated using Groq backup.");
        return reply;
      }
    } catch (error) {
      console.error("[YapNIp AI] Groq backup failed:", error.message);
    }
  } else {
    console.warn(
      "[YapNIp AI] Missing GROQ_API_KEY; no external fallback is configured."
    );
  }

  // Returning an empty string lets the existing local behaviour engine
  // handle the conversation without sending an API error to the server.
  return "";
}
