const cron = require('node-cron');
const { pushMessage } = require('./line');
const { generateAllClearMessage } = require('./claude');
const {
  getReportedMembers,
  getUnreportedMembers,
  resetStreaksForUnreported,
  getWeeklyData,
} = require('./sheets');
const { getCycleDate, getYesterday, getLastWeekRange } = require('./utils');

let groupId = null;

function setGroupId(id) {
  groupId = id;
}

function getGroupId() {
  return groupId || process.env.LINE_GROUP_ID;
}

function startScheduler() {
  // 21:00 JST = 12:00 UTC
  cron.schedule('0 12 * * *', async () => {
    console.log('[CRON] 21:00 JST - sending nightly message');
    try {
      await sendNightlyMessage();
    } catch (err) {
      console.error('[CRON] nightly message error:', err);
    }
  });

  // 03:00 JST = 18:00 UTC (previous day)
  cron.schedule('0 18 * * *', async () => {
    console.log('[CRON] 03:00 JST - finalizing previous day');
    try {
      await finalizePreviousDay();
    } catch (err) {
      console.error('[CRON] finalize error:', err);
    }
  });

  // Monday 03:00 JST = Sunday 18:00 UTC
  cron.schedule('0 18 * * 0', async () => {
    console.log('[CRON] Monday 03:00 JST - weekly summary');
    try {
      await sendWeeklySummary();
    } catch (err) {
      console.error('[CRON] weekly summary error:', err);
    }
  });

  console.log('[SCHEDULER] Cron jobs started (UTC times)');
}

async function sendNightlyMessage() {
  const gid = getGroupId();
  if (!gid) {
    console.warn('[SCHEDULER] No group ID set, skipping nightly message');
    return;
  }

  const today = getCycleDate();
  const yesterday = getYesterday(today);

  const reported = await getReportedMembers(today);
  const unreported = await getUnreportedMembers(today);

  // Filter: only mention members who were also unreported yesterday
  const yesterdayUnreported = await getUnreportedMembers(yesterday);
  const yesterdayUnreportedIds = new Set(
    yesterdayUnreported.map((m) => m.userId)
  );
  const needsMention = unreported.filter((m) =>
    yesterdayUnreportedIds.has(m.userId)
  );

  const allReported = unreported.length === 0;
  let message = '';

  if (allReported && reported.length > 0) {
    // All members reported — generate dynamic message via Claude
    const names = reported.map((m) => m.displayName).join('\u3001');
    const oneLiner = await generateAllClearMessage();
    message =
      `\u3010\u4eca\u65e5\u306e\u30ca\u30a4\u30b9\u30d5\u30a1\u30a4\u30c8\ud83d\udd25\u3011\n` +
      `${names}\u3001\u5168\u54e1\u30ca\u30a4\u30b9\u30d5\u30a1\u30a4\u30c8\uff01\n` +
      `\u6700\u9ad8\u3067\u3059\uff01${oneLiner}`;
  } else {
    const parts = [];

    // Nice fight section
    if (reported.length > 0) {
      const names = reported.map((m) => m.displayName).join('\u3001');
      parts.push(
        `\u3010\u4eca\u65e5\u306e\u30ca\u30a4\u30b9\u30d5\u30a1\u30a4\u30c8\ud83d\udd25\u3011\n${names}\u3001\u30ca\u30a4\u30b9\u30d5\u30a1\u30a4\u30c8\uff01`
      );
    }

    // Encouragement section
    if (needsMention.length > 0) {
      const mentions = needsMention
        .map((m) => `@${m.displayName}`)
        .join(' ');
      parts.push(
        `\u307e\u3060\u306e\u65b9\u3001\u591c\u306e\u6642\u9593\u5e2f\u4e00\u7dd2\u306b\u983c\u5f35\u308a\u307e\u3057\u3087\u3046\uff01\ud83d\udcaa\n${mentions}`
      );
    }

    message = parts.join('\n\n');
  }

  if (message) {
    await pushMessage(gid, message);
    console.log('[SCHEDULER] Nightly message sent');
  }
}

async function finalizePreviousDay() {
  // At 03:00 JST, the "previous day" in cycle terms is yesterday
  // getCycleDate() at 03:00 returns today, so the day that just ended is yesterday
  const today = getCycleDate();
  const yesterday = getYesterday(today);
  console.log(`[SCHEDULER] Finalizing day: ${yesterday}`);
  await resetStreaksForUnreported(yesterday);
}

async function sendWeeklySummary() {
  const gid = getGroupId();
  if (!gid) {
    console.warn('[SCHEDULER] No group ID set, skipping weekly summary');
    return;
  }

  const { start, end } = getLastWeekRange();
  const weeklyData = await getWeeklyData(start, end);

  if (weeklyData.length === 0) return;

  // Sort by count descending
  weeklyData.sort((a, b) => b.count - a.count);

  const lines = weeklyData.map((m) => {
    let emoji;
    if (m.count === 7) emoji = '\ud83d\udd25';
    else if (m.count >= 4) emoji = '\ud83d\udc4d';
    else emoji = '\ud83d\udcaa';
    return `${m.displayName} ${m.count}/${m.total} ${emoji}`;
  });

  const message =
    `\u5148\u9031\u306e\u7d50\u679c\u767a\u8868\ud83d\udcaa\n` +
    lines.join('\n') +
    `\n\u4eca\u9031\u3082\u4e00\u7dd2\u306b\u983c\u5f35\u308d\u3046\uff01`;

  await pushMessage(gid, message);
  console.log('[SCHEDULER] Weekly summary sent');
}

module.exports = { startScheduler, setGroupId, getGroupId };
