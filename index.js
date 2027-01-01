console.log('🔥🔥🔥 YAPYAP INDEX.JS IS RUNNING 🔥🔥🔥');

import fs from 'node:fs';
import { Bot } from './yapper.js';
import { registerCatVoice } from './cat-voice.js';
import { trackCommunityReward } from './lib/communityReward.js';

import {
  scanChannel,
  observeMessage,
  cleanupServerProfiles,
  clearServerProfile
} from './lib/serverProfile.js';

import {
  eatMessage,
  cleanupHunger,
  clearHunger
} from './lib/hunger.js';

import {
  cleanupMemory,
  clearMemory
} from './lib/memory.js';

import {
  addContext,
  cleanupContext,
  clearContext
} from './lib/context.js';

import {
  handleMessage,
  clearBehavior
} from './lib/behavior.js';

// ─────────────────────────────
// LOAD .ENV WITHOUT DEPENDENCIES
// ─────────────────────────────

console.log('[YapYap] Loading .env...');

if (fs.existsSync('.env')) {
  const env = fs.readFileSync('.env', 'utf8');

  for (const line of env.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const separator =
      trimmed.indexOf('=');

    if (separator === -1) {
      continue;
    }

    const key =
      trimmed
        .slice(0, separator)
        .trim();

    const value =
      trimmed
        .slice(separator + 1)
        .trim();

    if (
      key &&
      !process.env[key]
    ) {
      process.env[key] =
        value.replace(
          /^["']|["']$/g,
          ''
        );
    }
  }

  console.log('[YapYap] .env loaded.');
} else {
  console.log('[YapYap] No .env file found.');
}

// ─────────────────────────────
// BOT SETUP
// ─────────────────────────────

console.log('[YapYap] Checking bot token...');

const TOKEN =
  process.env.YAPPER_BOT_TOKEN;

if (!TOKEN) {
  console.error(
    '[YapYap] Missing YAPPER_BOT_TOKEN in .env'
  );

  process.exit(1);
}

if (!TOKEN.startsWith('yb_')) {
  console.error(
    '[YapYap] Your token does not look like a Yapper bot token.'
  );

  process.exit(1);
}

console.log('[YapYap] Bot token found.');

const bot =
  new Bot(TOKEN, {
    ignoreBots: true
  });

// Integrated Yapin Cat voice commands
registerCatVoice(bot);

console.log('[YapYap] Bot instance created.');

// ─────────────────────────────
// CHANNEL SETTINGS
// ─────────────────────────────

const disabledChannels =
  new Set();

// ─────────────────────────────
// COMMAND: /OFF
// ─────────────────────────────

bot.command(
  'off',
  'Disable YapYap in this channel',
  async (msg) => {
    const channelId =
      msg.channel_id;

    if (!channelId) {
      return;
    }

    disabledChannels.add(
      channelId
    );

    clearMemory(
      channelId
    );

    clearContext(
      channelId
    );

    clearHunger(
      channelId
    );

    clearServerProfile(
      channelId
    );

    clearBehavior(
      channelId
    );

    await msg.reply(
      '🔇 YapYap has gone quiet in this channel.'
    );
  }
);

// ─────────────────────────────
// COMMAND: /ON
// ─────────────────────────────

bot.command(
  'on',
  'Enable YapYap in this channel',
  async (msg) => {
    const channelId =
      msg.channel_id;

    if (!channelId) {
      return;
    }

    disabledChannels.delete(
      channelId
    );

    await msg.reply(
      '🗣️ YapYap is back. Let the chaos begin.'
    );
  }
);

// ─────────────────────────────
// COMMAND: /STATUS
// ─────────────────────────────

bot.command(
  'status',
  'Check YapYap status',
  async (msg) => {
    const channelId =
      msg.channel_id;

    if (!channelId) {
      return;
    }

    const disabled =
      disabledChannels.has(
        channelId
      );

    await msg.reply(
      disabled
        ? '🔇 YapYap is currently disabled here.'
        : '🟢 YapYap is active and listening.'
    );
  }
);

// ─────────────────────────────
// MESSAGE HANDLER
// ─────────────────────────────

bot.on(
  'message',
  async (msg) => {
    try {
      const channelId =
        msg.channel_id;

      if (!channelId) {
        return;
      }

      // Community rewards only track messages from the configured official server.
      await trackCommunityReward(bot, msg);

      if (
        disabledChannels.has(
          channelId
        )
      ) {
        return;
      }

      // 🔎 INITIAL SERVER SCAN

      await scanChannel(
        bot,
        channelId,
        msg
      );

      // 🧠 LIVE SERVER PROFILE

      observeMessage(
        channelId,
        msg
      );

      // 🍴 HUNGER ENGINE

      if (
        msg.content &&
        msg.author_id
      ) {
        eatMessage(
          channelId,
          msg.content,
          msg.author_id
        );
      }

      // 💬 CONVERSATION CONTEXT

      addContext(
        channelId,
        msg
      );

      // 💬 BEHAVIOR ENGINE

      await handleMessage(
        bot,
        msg
      );

    } catch (error) {
      console.error(
        '[YapYap] Message error:',
        error
      );
    }
  }
);

// ─────────────────────────────
// TEMPORARY MEMORY CLEANUP
// ─────────────────────────────

const cleanupTimer =
  setInterval(
    () => {
      try {
        cleanupMemory();
        cleanupContext();
        cleanupHunger();
        cleanupServerProfiles();
      } catch (error) {
        console.error(
          '[YapYap] Cleanup error:',
          error
        );
      }
    },
    15000
  );

// ─────────────────────────────
// SHUTDOWN
// ─────────────────────────────

function shutdown() {
  clearInterval(
    cleanupTimer
  );

  console.log(
    '[YapYap] Shutting down...'
  );

  process.exit(0);
}

process.on(
  'SIGINT',
  shutdown
);

process.on(
  'SIGTERM',
  shutdown
);

// ─────────────────────────────
// START BOT
// ─────────────────────────────

try {
  console.log(
    '[YapYap] Starting bot...'
  );

  // IMPORTANT:
  // bot.start() keeps the gateway alive,
  // so don't await it here.
  bot.start();

  // Give the gateway a moment to connect
  // before setting the presence.
  setTimeout(
    async () => {
      try {
        console.log(
          '[YapYap] Bot connected!'
        );

        console.log(
          '[YapYap] Setting status...'
        );

        const statusResult =
          await bot.setStatus(
            'online',
            'Type /on'
          );

        console.log(
          '[YapYap] Status result:',
          JSON.stringify(
            statusResult,
            null,
            2
          )
        );

        console.log(
          '[YapYap] Successfully started!'
        );

        console.log(
          '[YapYap] Status: online'
        );

        console.log(
          '[YapYap] Activity: Type /on'
        );

        console.log(
          '[YapYap] Hunger Engine is active.'
        );

        console.log(
          '[YapYap] Server Profile is active.'
        );

        console.log(
          '[YapYap] Conversation Context is active.'
        );

        console.log(
          '[YapYap] Behavior Engine is active.'
        );

      } catch (error) {
        console.error(
          '[YapYap] Status setup failed:'
        );

        console.error(
          error
        );

        console.error(
          '[YapYap] Error details:',
          error?.message || error
        );

        console.error(
          '[YapYap] Stack:',
          error?.stack || 'No stack available'
        );
      }
    },
    2000
  );

} catch (error) {
  console.error(
    '[YapYap] Startup failed:'
  );

  console.error(
    error
  );

  console.error(
    '[YapYap] Error details:',
    error?.message || error
  );

  console.error(
    '[YapYap] Stack:',
    error?.stack || 'No stack available'
  );

  process.exit(1);
}