const crypto = require('crypto');

const CHANNEL_SECRET = () => process.env.LINE_CHANNEL_SECRET;
const CHANNEL_ACCESS_TOKEN = () => process.env.LINE_CHANNEL_ACCESS_TOKEN;
const API_BASE = 'https://api.line.me/v2/bot';

async function callLineApi(path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${CHANNEL_ACCESS_TOKEN()}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    console.error(`LINE API error [${path}]:`, res.status, text);
  }
  return res;
}

async function replyMessage(replyToken, text) {
  return callLineApi('/message/reply', {
    replyToken,
    messages: [{ type: 'text', text }],
  });
}

async function pushMessage(to, text) {
  return callLineApi('/message/push', {
    to,
    messages: [{ type: 'text', text }],
  });
}

async function getGroupMemberProfile(groupId, userId) {
  const res = await fetch(
    `${API_BASE}/group/${groupId}/member/${userId}`,
    {
      headers: { Authorization: `Bearer ${CHANNEL_ACCESS_TOKEN()}` },
    }
  );
  if (!res.ok) return null;
  return res.json();
}

async function getProfile(userId) {
  const res = await fetch(`${API_BASE}/profile/${userId}`, {
    headers: { Authorization: `Bearer ${CHANNEL_ACCESS_TOKEN()}` },
  });
  if (!res.ok) return null;
  return res.json();
}

function validateSignature(body, signature) {
  const hash = crypto
    .createHmac('SHA256', CHANNEL_SECRET())
    .update(body)
    .digest('base64');
  return hash === signature;
}

module.exports = {
  replyMessage,
  pushMessage,
  getGroupMemberProfile,
  getProfile,
  validateSignature,
};
