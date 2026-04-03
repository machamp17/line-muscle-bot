const JST_OFFSET = 9 * 60 * 60 * 1000;
const CYCLE_HOUR = 3; // 03:00 JST boundary

function toJST(date = new Date()) {
  return new Date(date.getTime() + JST_OFFSET);
}

function getCycleDate(date = new Date()) {
  const jst = toJST(date);
  if (jst.getUTCHours() < CYCLE_HOUR) {
    jst.setUTCDate(jst.getUTCDate() - 1);
  }
  return formatDate(jst);
}

function formatDate(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterday(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() - 1);
  return formatDate(date);
}

function getLastWeekRange() {
  const jst = toJST();
  const dayOfWeek = jst.getUTCDay(); // 0=Sun
  // Monday of this week
  const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const thisMonday = new Date(jst);
  thisMonday.setUTCDate(thisMonday.getUTCDate() - mondayOffset);
  // Last week: Mon to Sun
  const lastMonday = new Date(thisMonday);
  lastMonday.setUTCDate(lastMonday.getUTCDate() - 7);
  const lastSunday = new Date(lastMonday);
  lastSunday.setUTCDate(lastSunday.getUTCDate() + 6);
  return {
    start: formatDate(lastMonday),
    end: formatDate(lastSunday),
  };
}

function getDatesInRange(startStr, endStr) {
  const dates = [];
  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ey, em, ed] = endStr.split('-').map(Number);
  const current = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  while (current <= end) {
    dates.push(formatDate(current));
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return dates;
}

module.exports = {
  toJST,
  getCycleDate,
  formatDate,
  getYesterday,
  getLastWeekRange,
  getDatesInRange,
  JST_OFFSET,
};
