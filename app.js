import 'dotenv/config';

‏process.env.SUPPRESS_NO_CONFIG_WARNING = 'true';

// ==================================================
// تنظيف رسائل الكونسول غير المهمة
// ==================================================

const originalLog = console.log.bind(console);
const originalWarn = console.warn.bind(console);
const originalError = console.error.bind(console);

const HIDE_LOGS = [
  '[DEBUG]', '[WARN]', 'DEBUG', 'WARN', 'CleanUp', 'Synchronise',
  'GroupAudioCountUpdated', 'MessageUpdate', 'Websocket', 'TipAdd',
  'Message from self ignoring', 'Store Reset', 'apiKey will be required',
  'APIKey will be required', 'No configurations found',
  'SUPPRESS_NO_CONFIG_WARNING', 'Logged in [profile:',
  'channel that was not cached', 'privateMessageSubscription',
  'channelMessageSubscription', 'tipChannelSubscription'
];

function shouldHide(text) {
  return HIDE_LOGS.some(word => text.includes(word));
}

console.log = (...args) => {
  const text = args.map(String).join(' ');
  if (!shouldHide(text)) originalLog(...args);
};

console.info = console.log;
console.debug = console.log;

console.warn = (...args) => {
  const text = args.map(String).join(' ');
  if (!shouldHide(text)) originalWarn(...args);
};

console.error = (...args) => {
  const text = args.map(String).join(' ');
  if (!shouldHide(text)) originalError(...args);
};

const stdoutWrite = process.stdout.write.bind(process.stdout);
const stderrWrite = process.stderr.write.bind(process.stderr);

process.stdout.write = (chunk, encoding, callback) => {
  if (shouldHide(String(chunk))) return true;
  return stdoutWrite(chunk, encoding, callback);
};

process.stderr.write = (chunk, encoding, callback) => {
  if (shouldHide(String(chunk))) return true;
  return stderrWrite(chunk, encoding, callback);
};

// ==================================================
// استيراد مكتبة WOLF
// ==================================================

const wolfjs = await import('wolf.js');
const { WOLF } = wolfjs.default || wolfjs;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// ==================================================
// لوحة التحكم العامة
// ==================================================

const ALL_ACCOUNTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

// تحكم مستقل في الحسابات المشاركة بكل دورة
const CITY_ACCOUNTS = [];
const AIRPLANE_ACCOUNTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const GRAND_COLLECT_ACCOUNTS = [1, 2, 3, 4];
const GRAND_STEAL_ATTACK_ACCOUNTS = [1, 2, 3, 4];
const GRAND_LOTTERY_ACCOUNTS = [1, 2, 3, 4];

const MAIN_ROOM = {
  channelId: 569,
  targetUserId: 84520028
};

const SECOND_ROOM = {
  channelId: 13219769,
  targetUserId: 76023171
};

const CHECK_ROOM = {
  channelId: 445,
  targetUserId: 84520026
};

const STEAL_ROOM = {
  channelId: 18654218
};

const AIRPLANE_ROOM_ID = 569;
const GRAND_ROOM_ID = 569;

// ضع أسماء حسابات المدينة التي تريد نقلها إلى الغرفة الثانية
const SPECIAL_ROOM_USERS = [];
const specialUsersSet = new Set(SPECIAL_ROOM_USERS);

function isEnabled(list, index) {
  return list.includes(Number(index));
}


// ==================================================
// مدير مركزي لدورات قراند
// - طابور مستقل لقراند لكل حساب.
// - لا تتداخل أوامر قراند على الحساب نفسه.
// - 15 ثانية بين كل حساب والحساب التالي داخل الدورة.
// - جمع كل دقيقة و10 ثوانٍ بعد انتهاء الدورة.
// - سرقة وهجوم كل دقيقتين و10 ثوانٍ بعد انتهاء الدورة.
// - 10 ثوانٍ بين السرقة والهجوم للحساب نفسه.
// ==================================================
const grandStealCycleCounter = new Map();
const GRAND_ACCOUNT_GAP_MS = 15 * 1000;
const GRAND_COMMAND_GAP_MS = 10 * 1000;
const GRAND_COLLECT_INTERVAL_MS = 70 * 1000;
const GRAND_STEAL_ATTACK_INTERVAL_MS = 130 * 1000;
const GRAND_LOTTERY_INTERVAL_MS = 65 * 1000;
const GRAND_LOTTERY_NUMBER_DELAY_MS = 10 * 1000;

const GRAND_BOTS = new Map();
let grandSchedulersStarted = false;

function registerGrandBot(index, name, send, isTerminated) {
  const accountIndex = Number(index);
  const oldBot = GRAND_BOTS.get(accountIndex);

  GRAND_BOTS.set(accountIndex, {
    index: accountIndex,
    name,
    send,
    isTerminated,
    // نحافظ على الطابور القديم عند إعادة الاتصال.
    grandQueue: oldBot?.grandQueue || Promise.resolve()
  });
}

function getGrandBots(accountIndexes) {
  return [...new Set(accountIndexes.map(Number))]
    .sort((a, b) => a - b)
    .map(index => GRAND_BOTS.get(index))
    .filter(bot => bot && !bot.isTerminated());
}

function enqueueGrandTask(bot, taskName, task) {
  const run = async () => {
    if (bot.isTerminated()) return false;

    try {
      return await task();
    } catch (error) {
      console.error(
        `[قراند] ❌ [${bot.name}] خطأ في ${taskName}:`,
        error?.message || error
      );
      return false;
    }
  };

  bot.grandQueue = bot.grandQueue.then(run, run);
  return bot.grandQueue;
}

async function runGrandAccountsInOrder(accountIndexes, taskName, taskFactory) {
  const bots = getGrandBots(accountIndexes);

  for (let position = 0; position < bots.length; position++) {
    const bot = bots[position];

    // ننتظر انتهاء مهمة قراند السابقة للحساب نفسه قبل تنفيذ الجديدة.
    await enqueueGrandTask(
      bot,
      taskName,
      () => taskFactory(bot)
    );

    if (position < bots.length - 1) {
      await sleep(GRAND_ACCOUNT_GAP_MS);
    }
  }
}

async function grandCollectScheduler() {
  while (true) {
    try {
      await runGrandAccountsInOrder(
        GRAND_COLLECT_ACCOUNTS,
        'جمع',
        bot => bot.send(GRAND_ROOM_ID, '!قراند جمع 5')
      );
    } catch (error) {
      console.error(
        '[قراند جمع] ❌ خطأ في الدورة المركزية:',
        error?.message || error
      );
    }

    // يبدأ حساب الدقيقة و10 ثوانٍ بعد آخر حساب.
    await sleep(GRAND_COLLECT_INTERVAL_MS);
  }
}

async function grandStealAttackScheduler() {
  while (true) {
    try {
      await runGrandAccountsInOrder(
        GRAND_STEAL_ATTACK_ACCOUNTS,
        'سرقة وهجوم',
        async bot => {
          const stealSent = await bot.send(
            GRAND_ROOM_ID,
            '!قراند سرقة 5'
          );

          await sleep(GRAND_COMMAND_GAP_MS);

          if (bot.isTerminated()) return false;

          const attackSent = await bot.send(
  GRAND_ROOM_ID,
  '!قراند هجوم 5'
);

if (attackSent) {
  const cycle = (grandStealCycleCounter.get(bot.index) || 0) + 1;
  grandStealCycleCounter.set(bot.index, cycle);

  if (cycle >= 3) {
    grandStealCycleCounter.set(bot.index, 0);

    await sleep(10000);

    if (!bot.isTerminated()) {
      await bot.send(
        GRAND_ROOM_ID,
        '!قراند سلاح تجهيز 30'
      );
    }
  }
}

return Boolean(stealSent && attackSent);
        }
      );
    } catch (error) {
      console.error(
        '[قراند سرقة وهجوم] ❌ خطأ في الدورة المركزية:',
        error?.message || error
      );
    }

    // يبدأ حساب الدقيقتين و10 ثوانٍ بعد آخر حساب.
    await sleep(GRAND_STEAL_ATTACK_INTERVAL_MS);
  }
}

async function grandLotteryScheduler() {
  while (true) {
    try {
      await runGrandAccountsInOrder(
        GRAND_LOTTERY_ACCOUNTS,
        'اليانصيب',
        async bot => {
          const lotterySent = await bot.send(
            GRAND_ROOM_ID,
            '!قراند يانصيب اسطوري'
          );

          await sleep(GRAND_LOTTERY_NUMBER_DELAY_MS);

          if (bot.isTerminated()) return false;

          const numberSent = await bot.send(
            GRAND_ROOM_ID,
            '5'
          );

          return Boolean(lotterySent && numberSent);
        }
      );
    } catch (error) {
      console.error(
        '[قراند يانصيب] ❌ خطأ في الدورة المركزية:',
        error?.message || error
      );
    }

    await sleep(GRAND_LOTTERY_INTERVAL_MS);
  }
}

function startGrandSchedulersOnce() {
  if (grandSchedulersStarted) return;
  grandSchedulersStarted = true;

  // نعطي الحسابات وقتًا كافيًا لتسجيل الدخول قبل أول دورة.
  setTimeout(() => {
    grandCollectScheduler().catch(error => {
      console.error(
        '[قراند جمع] ❌ توقف غير متوقع:',
        error?.message || error
      );
    });

    grandStealAttackScheduler().catch(error => {
      console.error(
        '[قراند سرقة وهجوم] ❌ توقف غير متوقع:',
        error?.message || error
      );
    });

    grandLotteryScheduler().catch(error => {
      console.error(
        '[قراند يانصيب] ❌ توقف غير متوقع:',
        error?.message || error
      );
    });
  }, 35000);
}

// ==================================================
// الحسابات
// ==================================================

const ACCOUNTS = [
  { index: 1, email: process.env.U_MAIL_1, password: process.env.U_PASS_1, allowedPlayers: ['King'] },
  { index: 2, email: process.env.U_MAIL_2, password: process.env.U_PASS_2, allowedPlayers: ['KSA'] },
  { index: 3, email: process.env.U_MAIL_3, password: process.env.U_PASS_3, allowedPlayers: ['MKH'] },
  { index: 4, email: process.env.U_MAIL_4, password: process.env.U_PASS_4, allowedPlayers: ['SAA'] },
  { index: 5, email: process.env.U_MAIL_5, password: process.env.U_PASS_5, allowedPlayers: ['JDH'] },
  { index: 6, email: process.env.U_MAIL_6, password: process.env.U_PASS_6, allowedPlayers: ['MLK'] },
  { index: 7, email: process.env.U_MAIL_7, password: process.env.U_PASS_7, allowedPlayers: ['CRN'] },
  { index: 8, email: process.env.U_MAIL_8, password: process.env.U_PASS_8, allowedPlayers: ['REX'] },
  { index: 9, email: process.env.U_MAIL_9, password: process.env.U_PASS_9, allowedPlayers: ['LRD'] },
  { index: 10, email: process.env.U_MAIL_10, password: process.env.U_PASS_10, allowedPlayers: ['ROY'] },
  { index: 11, email: process.env.U_MAIL_11, password: process.env.U_PASS_11, allowedPlayers: ['EMP'] },
  { index: 12, email: process.env.U_MAIL_12, password: process.env.U_PASS_12, allowedPlayers: ['NOR'] },
  { index: 13, email: process.env.U_MAIL_13, password: process.env.U_PASS_13, allowedPlayers: ['Passion'] },
  { index: 14, email: process.env.U_MAIL_14, password: process.env.U_PASS_14, allowedPlayers: ['NOX'] }
];

// ==================================================
// إنشاء وتشغيل الحساب
// ==================================================

function createBot(config) {
  const acc = {
    index: Number(config.index),
    name: config.allowedPlayers[0],
    email: config.email,
    password: config.password,
    allowedPlayers: config.allowedPlayers
  };

  const PLAY_CHANNEL_ID = Number(config.channelId);
  const CHECK_ROOM_ID = Number(CHECK_ROOM.channelId);
  const STEAL_ROOM_ID = Number(STEAL_ROOM.channelId);

  const botName = acc.name;
  const accountIndex = acc.index;

  let client = null;
  let clientGeneration = 0;
  let globalTimer = 0;
  let isLoggedIn = false;
  let isReconnecting = false;
  let reconnectTimer = null;
  let readyTimeout = null;

  const startedLoops = new Set();
  let stopTimerStarted = false;

  const accountState = {
    isTerminated: false
  };

  // ==================================================
  // طابور إرسال مستقل لهذا الحساب
  // ==================================================

  const sendQueue = [];
  let isSendQueueProcessing = false;

  async function processSendQueue() {
    if (isSendQueueProcessing) return;

    isSendQueueProcessing = true;

    while (sendQueue.length > 0) {
      const item = sendQueue.shift();

      try {
        const result = await sendDirectAccount(
          item.roomId,
          item.command,
          item.retryAfterReconnect
        );

        item.resolve(result);
      } catch (error) {
        item.resolve(false);
        console.error(
          `[${botName}] ❌ خطأ داخل طابور الإرسال:`,
          error?.message || error
        );
      }

      // فاصل أمان بين أوامر الحساب نفسه
      if (sendQueue.length > 0 && !accountState.isTerminated) {
        await sleep(2000);
      }
    }

    isSendQueueProcessing = false;
  }

  function safeSendAccount(roomId, command, retryAfterReconnect = true) {
    return new Promise(resolve => {
      sendQueue.push({
        roomId: Number(roomId),
        command,
        retryAfterReconnect,
        resolve
      });

      processSendQueue();
    });
  }

  function startLoopOnce(name, loopFunction) {
    if (startedLoops.has(name)) return;
    startedLoops.add(name);

    loopFunction().catch(error => {
      console.error(`[${botName}] ❌ خطأ غير متوقع في ${name}:`, error?.message || error);
    });
  }

  function isDisconnectedError(error) {
    const text = String(error?.message || error || '').toLowerCase();

    return (
      text.includes('bot is not logged in') ||
      text.includes('not logged in') ||
      text.includes('logged out') ||
      text.includes('disconnected') ||
      text.includes('connection lost') ||
      text.includes('connection closed') ||
      text.includes('socket closed') ||
      text.includes('websocket closed') ||
      text.includes('not connected') ||
      text.includes('connection terminated')
    );
  }

  function cleanOldClient() {
    if (!client) return;

    try {
      client.removeAllListeners();
    } catch {
      // تجاهل
    }

    client = null;
  }

  async function waitUntilLoggedIn(timeoutMs = 45000) {
    const startedAt = Date.now();

    while (!isLoggedIn && !accountState.isTerminated) {
      if (Date.now() - startedAt >= timeoutMs) return false;
      await sleep(500);
    }

    return isLoggedIn;
  }

  function scheduleReconnect(reason = 'فقد الاتصال') {
    if (accountState.isTerminated) return;
    if (isLoggedIn || isReconnecting || reconnectTimer) return;

    console.log(`[${botName}] ⚠️ ${reason}، ستتم إعادة إنشاء الاتصال بعد 5 ثوانٍ...`);

    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;

      loginWithFreshClient(reason).catch(error => {
        console.error(`[${botName}] ❌ خطأ أثناء إعادة الاتصال:`, error?.message || error);
      });
    }, 5000);
  }

  async function handleReady(generation) {
    if (generation !== clientGeneration || accountState.isTerminated) return;

    const wasReconnect = startedLoops.size > 0;

    isLoggedIn = true;
    isReconnecting = false;

    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    if (readyTimeout) {
      clearTimeout(readyTimeout);
      readyTimeout = null;
    }

    console.log(`✅ الحساب [${botName}] شبك بنجاح!`);

    if (wasReconnect) {
      console.log(`[${botName}] ♻️ تمت استعادة الاتصال باستخدام عميل جديد.`);
    }

    // مهام المدينة
    if (isEnabled(CITY_ACCOUNTS, accountIndex)) {
      startLoopOnce('دورة مهام المدينة', mainActionLoop);
      startLoopOnce('دورة فتح الصناديق', openBoxLoop);
      startLoopOnce('دورة فحص الجهاز', checkLoop);
      startLoopOnce('دورة سرقة المدينة', stealLoop);
      startLoopOnce('الفحص الأولي للصناديق', async () => {
        await sendBoxCommand();
      });
    }

    // مهام الطائرة
    if (isEnabled(AIRPLANE_ACCOUNTS, accountIndex)) {
      startLoopOnce('دورة الطائرة', airplaneLoop);
    }

    // تسجيل الحساب في مدير قراند المركزي.
    // الإرسال نفسه يمر عبر طابور هذا الحساب، لذلك لا تتداخل أوامره.
    if (
      isEnabled(GRAND_COLLECT_ACCOUNTS, accountIndex) ||
      isEnabled(GRAND_STEAL_ATTACK_ACCOUNTS, accountIndex) ||
      isEnabled(GRAND_LOTTERY_ACCOUNTS, accountIndex)
    ) {
      registerGrandBot(
        accountIndex,
        botName,
        safeSendAccount,
        () => accountState.isTerminated
      );

      startGrandSchedulersOnce();
    }

    startStopTimer();
  }

  async function loginWithFreshClient(reason = 'التشغيل الأول') {
    if (accountState.isTerminated) return false;
    if (isLoggedIn || isReconnecting) return false;

    isReconnecting = true;
    isLoggedIn = false;

    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    if (readyTimeout) {
      clearTimeout(readyTimeout);
      readyTimeout = null;
    }

    cleanOldClient();
    clientGeneration++;

    const generation = clientGeneration;
    const newClient = new WOLF();
    client = newClient;

    console.log(`[${botName}] 🔄 إنشاء اتصال جديد — السبب: ${reason}`);

    newClient.on('ready', async () => {
      await handleReady(generation);
    });

    newClient.on('error', error => {
      if (generation !== clientGeneration || accountState.isTerminated) return;

      const errorMessage = String(error?.message || error || '');
      if (errorMessage) console.error(`[${botName}] ⚠️ خطأ في العميل: ${errorMessage}`);

      if (isDisconnectedError(error)) {
        isLoggedIn = false;
        isReconnecting = false;
        scheduleReconnect('انقطع اتصال العميل');
      }
    });

    try {
      const loginResult = newClient.login(acc.email, acc.password);
      if (loginResult && typeof loginResult.then === 'function') {
        await loginResult;
      }
    } catch (error) {
      if (generation !== clientGeneration) return false;

      isLoggedIn = false;
      isReconnecting = false;

      console.error(`[${botName}] ❌ فشل طلب تسجيل الدخول:`, error?.message || error);
      scheduleReconnect('فشل طلب تسجيل الدخول');
      return false;
    }

    readyTimeout = setTimeout(() => {
      if (generation !== clientGeneration || accountState.isTerminated || isLoggedIn) return;

      console.log(`[${botName}] ⚠️ لم يصل ready خلال المهلة، سيتم استبدال العميل.`);

      isLoggedIn = false;
      isReconnecting = false;
      clientGeneration++;
      cleanOldClient();
      scheduleReconnect('لم يكتمل تسجيل الدخول');
    }, 25000);

    return true;
  }

  async function sendDirectAccount(roomId, command, retryAfterReconnect = true) {
    if (accountState.isTerminated && command !== '!مد ايقاف') return false;

    if (!isLoggedIn || !client) {
      if (!isReconnecting) {
        scheduleReconnect(`الحساب غير متصل قبل إرسال: ${command}`);
      }

      const connected = await waitUntilLoggedIn(50000);

      if (!connected || !client) {
        originalError(`❌ [${botName}] تعذر إرسال الأمر لأن الحساب لم يتصل خلال المهلة: ${command}`);
        return false;
      }
    }

    const sendingClient = client;
    const sendingGeneration = clientGeneration;

    try {
      await sendingClient.messaging.sendChannelMessage(Number(roomId), command);

      if (sendingGeneration === clientGeneration) {
        originalLog(`🧢 [${botName}] ${command}`);
      }

      return true;
    } catch (error) {
      const errorMessage = String(error?.message || error);
      originalError(`❌ [${botName}] فشل الإرسال: ${errorMessage}`);

      if (isDisconnectedError(error) && retryAfterReconnect && !accountState.isTerminated) {
        isLoggedIn = false;
        isReconnecting = false;
        clientGeneration++;
        cleanOldClient();
        scheduleReconnect(`فقد الاتصال أثناء إرسال: ${command}`);

        const connected = await waitUntilLoggedIn(50000);

        if (connected && client) {
          console.log(`[${botName}] 🔁 عاد الاتصال، إعادة الأمر الفاشل مرة واحدة: ${command}`);
          return sendDirectAccount(roomId, command, false);
        }
      }

      return false;
    }
  }

  // ==================================================
  // مهام المدينة: الصناديق والجهاز
  // ==================================================

  async function processBox(goldenBoxes, silverBoxes, bronzeBoxes, points, notReady) {
    let g = goldenBoxes;
    let s = silverBoxes;
    let b = bronzeBoxes;

    const send = async command => {
      if (accountState.isTerminated) return false;
      const sent = await safeSendAccount(CHECK_ROOM_ID, command);
      await sleep(2000);
      return sent;
    };

    if (notReady) {
      while (g > 0 && !accountState.isTerminated) {
        await send('!مد صندوق فتح ذهبي');
        g--;
      }

      while (s > 0 && !accountState.isTerminated) {
        await send('!مد صندوق فتح فضي');
        s--;
      }

      while (b > 0 && !accountState.isTerminated) {
        await send('!مد صندوق فتح برونزي');
        b--;
      }

      return;
    }

    let need = Math.max(0, 42 - points);

    while (need > 0 && !accountState.isTerminated) {
      if (need >= 4 && g > 0) {
        await send('!مد صندوق فتح ذهبي');
        g--;
        need -= 4;
      } else if (need >= 2 && s > 0) {
        await send('!مد صندوق فتح فضي');
        s--;
        need -= 2;
      } else if (need >= 1 && b > 0) {
        await send('!مد صندوق فتح برونزي');
        b--;
        need -= 1;
      } else {
        break;
      }
    }
  }

  async function getBoxStatus(attempt = 1) {
    if (accountState.isTerminated || !client) return null;

    return new Promise(async resolve => {
      let isResolved = false;
      let fallbackTimeout = null;

      const listeningClient = client;
      const listeningGeneration = clientGeneration;

      const finish = result => {
        if (isResolved) return;
        isResolved = true;

        try {
          listeningClient.removeListener('message', handler);
        } catch {
          // تجاهل
        }

        if (fallbackTimeout) clearTimeout(fallbackTimeout);
        resolve(result);
      };

      const handler = message => {
        if (listeningGeneration !== clientGeneration) {
          finish(null);
          return;
        }

        const senderId = Number(message.sourceUserId || message.sourceSubscriberId || 0);
        const targetChannelId = Number(
          message.targetChannelId || message.channelId || message.groupId || 0
        );
        const body = typeof message.body === 'string' ? message.body : '';

        if (
          senderId === Number(CHECK_ROOM.targetUserId) &&
          targetChannelId === Number(CHECK_ROOM.channelId) &&
          body.includes('حالة الصناديق')
        ) {
          finish(body);
        }
      };

      listeningClient.on('message', handler);

      const commandSent = await safeSendAccount(CHECK_ROOM_ID, '!مد صندوق');
      if (!commandSent) {
        finish(null);
        return;
      }

      fallbackTimeout = setTimeout(async () => {
        if (isResolved) return;

        try {
          listeningClient.removeListener('message', handler);
        } catch {
          // تجاهل
        }

        isResolved = true;

        if (attempt < 3 && !accountState.isTerminated) {
          console.log(`[${botName}] ⚠️ تعليق في الفحص! إعادة المحاولة رقم ${attempt}...`);
          await sleep(4000);
          resolve(await getBoxStatus(attempt + 1));
        } else {
          resolve(null);
        }
      }, 12000);
    });
  }

  async function sendBoxCommand() {
    if (accountState.isTerminated) return;

    console.log(`[${botName}] 🔍 [المرحلة 1] جاري إرسال أمر الفحص...`);

    const firstReply = await getBoxStatus();

    if (!firstReply) {
      console.log(`[${botName}] 🚨 فشل الفحص! وضع الأمان 5 دقائق...`);
      globalTimer = 300;
      return;
    }

    let cleanBody = firstReply.replace(/[\u200B-\u200D\uFEFF\u200E\u200F\u202A-\u202E]/g, '');
    let lines = cleanBody.split('\n');
    let timerLine = lines.find(line => line.includes('الجهاز الزمني'));
    let stateChanged = false;

    if (timerLine) {
      if (timerLine.includes('موقوف')) {
        await safeSendAccount(CHECK_ROOM_ID, '!مد تشغيل');
        await sleep(3000);
        stateChanged = true;
      } else if (timerLine.includes('غير نشط')) {
        await safeSendAccount(CHECK_ROOM_ID, '!مد صندوق ضمان وقت');
        await sleep(3000);
        stateChanged = true;
      }
    }

    if (stateChanged && !accountState.isTerminated) {
      const finalReply = await getBoxStatus();

      if (!finalReply) {
        globalTimer = 300;
        return;
      }

      cleanBody = finalReply.replace(/[\u200B-\u200D\uFEFF\u200E\u200F\u202A-\u202E]/g, '');
      lines = cleanBody.split('\n');
      timerLine = lines.find(line => line.includes('الجهاز الزمني'));
    }

    const guaranteeLine = lines.find(line => line.includes('الضمان') && !line.includes('نقاط'));
    const isGuaranteeReady = guaranteeLine
      ? guaranteeLine.includes('جاهز') && !guaranteeLine.includes('غير جاهز')
      : false;

    const boxesMatch = cleanBody.match(/برونزي:\s*(\d+)\s*\|\s*فضي:\s*(\d+)\s*\|\s*ذهبي:\s*(\d+)/);
    const pointsMatch = cleanBody.match(/نقاط الضمان:\s*(\d+)\/50/);

    const goldenBoxes = boxesMatch ? parseInt(boxesMatch[3], 10) : 0;
    const silverBoxes = boxesMatch ? parseInt(boxesMatch[2], 10) : 0;
    const bronzeBoxes = boxesMatch ? parseInt(boxesMatch[1], 10) : 0;
    const points = pointsMatch ? parseInt(pointsMatch[1], 10) : 0;

    await processBox(goldenBoxes, silverBoxes, bronzeBoxes, points, !isGuaranteeReady);

    let tempSeconds = 0;

    if (timerLine) {
      if (timerLine.includes('غير نشط') || timerLine.includes('موقوف')) {
        tempSeconds = 300;
      } else {
        const hoursMatch = timerLine.match(/(\d+)س/);
        const minutesMatch = timerLine.match(/(\d+)د/);
        const secondsMatch = timerLine.match(/(\d+)ث/);

        if (hoursMatch) tempSeconds += parseInt(hoursMatch[1], 10) * 3600;
        if (minutesMatch) tempSeconds += parseInt(minutesMatch[1], 10) * 60;
        if (secondsMatch) tempSeconds += parseInt(secondsMatch[1], 10);

        tempSeconds += 5;
      }
    }

    globalTimer = tempSeconds > 0 ? tempSeconds : 300;
    console.log(`[${botName}] ⏱️ الفحص انتهى -> الفحص القادم بعد ${globalTimer} ثانية.`);
  }

  // ==================================================
  // دورة مهام المدينة
  // ==================================================

  async function mainActionLoop() {
    let minuteCounter = 0;

    while (!accountState.isTerminated) {
      try {
        minuteCounter++;

        await safeSendAccount(PLAY_CHANNEL_ID, '!مد مهام');
        await sleep(2000);

        if (accountState.isTerminated) break;

        if (minuteCounter === 3) {
          await safeSendAccount(PLAY_CHANNEL_ID, '!مد اسرق');
          await sleep(2000);

          if (accountState.isTerminated) break;
          minuteCounter = 0;
        }

        // أمر الإيداع ثابت داخل دورة المدينة بعد حذف cmd
        await safeSendAccount(PLAY_CHANNEL_ID, '!مد تحالف ايداع كل');
        await sleep(61000);
      } catch (error) {
        console.error(`[${botName}] ❌ خطأ في دورة المدينة:`, error?.message || error);
        await sleep(5000);
      }
    }
  }

  async function openBoxLoop() {
    while (!accountState.isTerminated) {
      try {
        await safeSendAccount(CHECK_ROOM_ID, '!مد صندوق فتح');
        await sleep(500000);
      } catch (error) {
        console.error(`[${botName}] ❌ خطأ في دورة فتح الصناديق:`, error?.message || error);
        await sleep(5000);
      }
    }
  }

  async function checkLoop() {
    while (!accountState.isTerminated) {
      try {
        const waitSeconds = globalTimer > 0 ? globalTimer : 300;
        await sleep(waitSeconds * 1000);

        if (accountState.isTerminated) break;
        await sendBoxCommand();
      } catch (error) {
        console.error(`[${botName}] ❌ خطأ في دورة الفحص:`, error?.message || error);
        await sleep(5000);
      }
    }
  }

  async function stealLoop() {
    if (!STEAL_ROOM_ID || STEAL_ROOM_ID <= 0) return;

    while (!accountState.isTerminated) {
      try {
        await safeSendAccount(STEAL_ROOM_ID, '!مد سرقة 9993');
        await sleep((30 * 60 * 1000) + 3000);
      } catch (error) {
        console.error(`[${botName}] ❌ خطأ في دورة سرقة المدينة:`, error?.message || error);
        await sleep(5000);
      }
    }
  }

  // ==================================================
  // دورة مهام الطائرة — غرفة 569
  // ==================================================

  async function airplaneLoop() {
    while (!accountState.isTerminated) {
      const cycleStartedAt = Date.now();

      try {
        await safeSendAccount(AIRPLANE_ROOM_ID, '!ط قصف');

        if (accountState.isTerminated) break;

        if (accountIndex === 1) {
          await sleep(2000);
          await safeSendAccount(AIRPLANE_ROOM_ID, '!ط هدية 20300554 2000');

          // بعد الهدية بـ7 ثوانٍ: إيداع الخزينة
          await sleep(7000);
          await safeSendAccount(AIRPLANE_ROOM_ID, '!ط خزينة إيداع كل');

          // يصبح الهجوم بعد 10 ثوانٍ من الهدية
          await sleep(3000);
          await safeSendAccount(AIRPLANE_ROOM_ID, '!ط هجوم 20300554');
        } else {
          await sleep(2000);
          await safeSendAccount(AIRPLANE_ROOM_ID, '!ط هدية 38770375 2000');
        }
      } catch (error) {
        console.error(`[${botName}] ❌ خطأ في دورة الطائرة:`, error?.message || error);
      }

      const elapsed = Date.now() - cycleStartedAt;
      await sleep(Math.max(1000, (8 * 60 * 1000) - elapsed));
    }
  }

  // دورات قراند أصبحت مركزية خارج createBot لضمان ترتيب الحسابات.

  // ==================================================
  // الإيقاف بعد 5 ساعات و58 دقيقة
  // ==================================================

  function startStopTimer() {
    if (stopTimerStarted) return;
    stopTimerStarted = true;

    setTimeout(async () => {
      console.log(`[${botName}] 🛑 مضت 5 ساعات و58 دقيقة! تجهيز الإيقاف...`);

      try {
        // أمر الإيقاف يخص مهام المدينة فقط
        if (isEnabled(CITY_ACCOUNTS, accountIndex)) {
          if (!isLoggedIn || !client) {
            isLoggedIn = false;
            isReconnecting = false;
            clientGeneration++;
            cleanOldClient();

            await loginWithFreshClient('الدخول لإرسال أمر الإيقاف');
            await waitUntilLoggedIn(50000);
          }

          await safeSendAccount(CHECK_ROOM_ID, '!مد ايقاف', true);
        }
      } catch (error) {
        console.error(`[${botName}] ❌ خطأ أثناء الإيقاف:`, error?.message || error);
      } finally {
        accountState.isTerminated = true;
        isLoggedIn = false;
        isReconnecting = false;

        if (reconnectTimer) clearTimeout(reconnectTimer);
        if (readyTimeout) clearTimeout(readyTimeout);

        clientGeneration++;
        cleanOldClient();

        console.log(`[${botName}] 🛑 تم إنهاء عمل الحساب.`);
      }
    }, 21480000);
  }

  loginWithFreshClient('التشغيل الأول').catch(error => {
    console.error(`[${botName}] ❌ فشل تشغيل الحساب:`, error?.message || error);
    isLoggedIn = false;
    isReconnecting = false;
    scheduleReconnect('فشل التشغيل الأول');
  });
}

// ==================================================
// تشغيل الحسابات بفاصل ثانيتين
// ==================================================

ACCOUNTS.forEach((acc, index) => {
  const playerName = acc.allowedPlayers[0];
  const roomSettings = specialUsersSet.has(playerName) ? SECOND_ROOM : MAIN_ROOM;

  const finalConfig = {
    ...acc,
    channelId: roomSettings.channelId,
    targetUserId: roomSettings.targetUserId
  };

  setTimeout(() => {
    if (!finalConfig.email || !finalConfig.password) {
      originalError(
        `❌ [${playerName}] لم يتم تشغيل الحساب لأن U_MAIL_${index + 1} أو U_PASS_${index + 1} غير موجود.`
      );
      return;
    }

    createBot(finalConfig);
  }, index * 2000);
});
