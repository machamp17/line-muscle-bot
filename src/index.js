require('dotenv').config();

const express = require('express');
const {
  replyMessage,
  pushMessage,
  getGroupMemberProfile,
  getProfile,
  validateSignature,
} = require('./line');
const { isWorkoutReport } = require('./claude');
const {
  findMember,
  addMember,
  markAttendance,
  ensureHeaderRow,
} = require('./sheets');
const { startScheduler, setGroupId, getGroupId } = require('./scheduler');
const { getCycleDate } = require('./utils');

const app = express();
const PORT = process.env.PORT || 3000;

const BADGE_MILESTONES = [3, 7, 14, 30];

// Raw body for signature verification
app.post(
  '/webhook',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    const signature = req.headers['x-line-signature'];
    if (!validateSignature(req.body, signature)) {
      console.warn('Invalid signature');
      return res.status(401).send('Invalid signature');
    }

    const body = JSON.parse(req.body);
    res.status(200).send('OK');

    // Process events asynchronously
    for (const event of body.events || []) {
      try {
        await handleEvent(event);
      } catch (err) {
        console.error('Event handling error:', err);
      }
    }
  }
);

// Health check
app.get('/', (req, res) => {
  res.send('LINE Muscle Bot is running');
});

async function handleEvent(event) {
  const source = event.source || {};

  // Capture group ID
  if (source.type === 'group' && source.groupId) {
    if (!getGroupId()) {
      setGroupId(source.groupId);
      console.log(`[BOT] Group ID captured: ${source.groupId}`);
    }
  }

  // New member joined
  if (event.type === 'memberJoined') {
    await handleMemberJoined(event);
    return;
  }

  // Text message
  if (event.type === 'message' && event.message.type === 'text') {
    await handleTextMessage(event);
    return;
  }
}

async function handleMemberJoined(event) {
  const groupId = event.source.groupId;
  const members = event.joined?.members || [];

  for (const member of members) {
    if (member.type !== 'user') continue;
    const userId = member.userId;

    // Get display name
    let displayName = 'unknown';
    try {
      const profile = await getGroupMemberProfile(groupId, userId);
      if (profile) displayName = profile.displayName;
    } catch (e) {
      console.error('Failed to get profile:', e.message);
    }

    // Add to sheet
    const existing = await findMember(userId);
    if (!existing) {
      await addMember(userId, displayName);
    }

    // Send welcome message
    const welcomeMsg =
      `\u65b0\u30e1\u30f3\u30d0\u30fc ${displayName}\u3055\u3093\u304c\u5165\u90e8\ud83d\ude42\n` +
      `\u6bce\u65e5\u3053\u3064\u3053\u3064\u7a4d\u307f\u91cd\u306d\u307e\u3057\u3087\u3046\ud83d\ude42\n` +
      `\u3088\u308d\u3057\u304f\u304a\u9858\u3044\u3057\u307e\u3059\ud83d\ude42`;
    await pushMessage(groupId, welcomeMsg);
    console.log(`[BOT] New member: ${displayName} (${userId})`);
  }
}

async function handleTextMessage(event) {
  const source = event.source || {};
  const userId = source.userId;
  const text = event.message.text;
  const groupId = source.groupId;

  if (!userId || !text) return;

  // Check if it's a workout report via Claude
  const isWorkout = await isWorkoutReport(text);
  if (!isWorkout) return;

  // Get display name
  let displayName = 'unknown';
  try {
    if (groupId) {
      const profile = await getGroupMemberProfile(groupId, userId);
      if (profile) displayName = profile.displayName;
    } else {
      const profile = await getProfile(userId);
      if (profile) displayName = profile.displayName;
    }
  } catch (e) {
    console.error('Failed to get profile:', e.message);
  }

  // Auto-register if new member
  let member = await findMember(userId);
  if (!member) {
    member = await addMember(userId, displayName);
    console.log(`[BOT] Auto-registered: ${displayName}`);
  }

  // Mark attendance
  const today = getCycleDate();
  const newStreak = await markAttendance(userId, today);
  if (newStreak === false) {
    // Already reported today
    console.log(`[BOT] ${displayName} already reported for ${today}`);
    return;
  }

  console.log(`[BOT] ${displayName} reported - streak: ${newStreak}`);

  // Check badge milestones
  if (BADGE_MILESTONES.includes(newStreak)) {
    const target = groupId || userId;
    const badgeMsg = `\ud83c\udfc5 ${displayName}\u3055\u3093\u3001${newStreak}\u65e5\u9023\u7d9a\u9054\u6210\uff01\u305d\u306e\u8abf\u5b50\u3060\uff01`;
    await pushMessage(target, badgeMsg);
    console.log(`[BOT] Badge sent: ${displayName} - ${newStreak} days`);
  }
}

// Start server
async function main() {
  await ensureHeaderRow();
  startScheduler();

  app.listen(PORT, () => {
    console.log(`[BOT] Server running on port ${PORT}`);
  });
}

main().catch(console.error);
