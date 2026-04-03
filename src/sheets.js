const { google } = require('googleapis');
const { getAuthClient } = require('./auth');
const { getCycleDate, getYesterday, getDatesInRange } = require('./utils');

const SHEET_NAME = 'records';
const COL_USER_ID = 0;   // A
const COL_DISPLAY_NAME = 1; // B
const COL_STREAK = 2;    // C
const DATA_START_COL = 3; // D onwards = date columns

let sheetsClient = null;

function getSheetId() {
  return process.env.GOOGLE_SHEET_ID;
}

async function getSheets() {
  if (sheetsClient) return sheetsClient;
  const auth = await getAuthClient();
  sheetsClient = google.sheets({ version: 'v4', auth });
  return sheetsClient;
}

async function getAllData() {
  const sheets = await getSheets();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: getSheetId(),
    range: `${SHEET_NAME}`,
  });
  return res.data.values || [];
}

async function getHeaderRow() {
  const data = await getAllData();
  return data.length > 0 ? data[0] : [];
}

function colToLetter(col) {
  let letter = '';
  let c = col;
  while (c >= 0) {
    letter = String.fromCharCode((c % 26) + 65) + letter;
    c = Math.floor(c / 26) - 1;
  }
  return letter;
}

async function ensureDateColumn(dateStr) {
  const data = await getAllData();
  const header = data.length > 0 ? data[0] : ['userId', 'displayName', 'streak'];

  const existingIndex = header.indexOf(dateStr);
  if (existingIndex !== -1) return existingIndex;

  // Add new date column at the end
  const newColIndex = header.length;
  const sheets = await getSheets();
  const colLetter = colToLetter(newColIndex);

  await sheets.spreadsheets.values.update({
    spreadsheetId: getSheetId(),
    range: `${SHEET_NAME}!${colLetter}1`,
    valueInputOption: 'RAW',
    requestBody: { values: [[dateStr]] },
  });

  return newColIndex;
}

async function ensureHeaderRow() {
  const data = await getAllData();
  if (data.length === 0) {
    const sheets = await getSheets();
    await sheets.spreadsheets.values.update({
      spreadsheetId: getSheetId(),
      range: `${SHEET_NAME}!A1:C1`,
      valueInputOption: 'RAW',
      requestBody: { values: [['userId', 'displayName', 'streak']] },
    });
  }
}

async function getMembers() {
  const data = await getAllData();
  if (data.length <= 1) return [];
  return data.slice(1).map((row, i) => ({
    rowIndex: i + 1, // 0-based data row index (1 = first member row)
    userId: row[COL_USER_ID] || '',
    displayName: row[COL_DISPLAY_NAME] || '',
    streak: parseInt(row[COL_STREAK] || '0', 10),
  }));
}

async function findMember(userId) {
  const members = await getMembers();
  return members.find((m) => m.userId === userId) || null;
}

async function addMember(userId, displayName) {
  await ensureHeaderRow();
  const data = await getAllData();
  const newRow = data.length; // next empty row (1-based in sheets = newRow + 1)
  const sheets = await getSheets();
  const sheetRow = newRow + 1;
  await sheets.spreadsheets.values.update({
    spreadsheetId: getSheetId(),
    range: `${SHEET_NAME}!A${sheetRow}:C${sheetRow}`,
    valueInputOption: 'RAW',
    requestBody: { values: [[userId, displayName, '0']] },
  });
  return { rowIndex: newRow, userId, displayName, streak: 0 };
}

async function markAttendance(userId, dateStr) {
  const data = await getAllData();
  const header = data[0] || [];
  let colIndex = header.indexOf(dateStr);
  if (colIndex === -1) {
    colIndex = await ensureDateColumn(dateStr);
  }

  // Find member row
  let memberRowIndex = -1;
  for (let i = 1; i < data.length; i++) {
    if (data[i][COL_USER_ID] === userId) {
      memberRowIndex = i;
      break;
    }
  }
  if (memberRowIndex === -1) return false;

  // Check if already marked
  if (data[memberRowIndex] && data[memberRowIndex][colIndex] === '1') {
    return false; // Already reported today
  }

  const sheets = await getSheets();
  const colLetter = colToLetter(colIndex);
  const sheetRow = memberRowIndex + 1;

  // Mark attendance
  await sheets.spreadsheets.values.update({
    spreadsheetId: getSheetId(),
    range: `${SHEET_NAME}!${colLetter}${sheetRow}`,
    valueInputOption: 'RAW',
    requestBody: { values: [['1']] },
  });

  // Update streak
  const currentStreak = parseInt(data[memberRowIndex][COL_STREAK] || '0', 10);
  const yesterday = getYesterday(dateStr);
  const yesterdayColIndex = header.indexOf(yesterday);
  const yesterdayReported =
    yesterdayColIndex !== -1 &&
    data[memberRowIndex][yesterdayColIndex] === '1';

  const newStreak = yesterdayReported ? currentStreak + 1 : 1;

  await sheets.spreadsheets.values.update({
    spreadsheetId: getSheetId(),
    range: `${SHEET_NAME}!C${sheetRow}`,
    valueInputOption: 'RAW',
    requestBody: { values: [[String(newStreak)]] },
  });

  return newStreak;
}

async function getReportedMembers(dateStr) {
  const data = await getAllData();
  if (data.length <= 1) return [];
  const header = data[0];
  const colIndex = header.indexOf(dateStr);
  if (colIndex === -1) return [];

  return data.slice(1)
    .filter((row) => row[colIndex] === '1')
    .map((row) => ({
      userId: row[COL_USER_ID],
      displayName: row[COL_DISPLAY_NAME],
    }));
}

async function getUnreportedMembers(dateStr) {
  const data = await getAllData();
  if (data.length <= 1) return [];
  const header = data[0];
  const colIndex = header.indexOf(dateStr);

  return data.slice(1)
    .filter((row) => {
      if (colIndex === -1) return true;
      return row[colIndex] !== '1';
    })
    .map((row) => ({
      userId: row[COL_USER_ID],
      displayName: row[COL_DISPLAY_NAME],
    }));
}

async function resetStreaksForUnreported(dateStr) {
  const data = await getAllData();
  if (data.length <= 1) return;
  const header = data[0];
  const colIndex = header.indexOf(dateStr);
  const sheets = await getSheets();

  const requests = [];
  for (let i = 1; i < data.length; i++) {
    const reported = colIndex !== -1 && data[i][colIndex] === '1';
    if (!reported) {
      const sheetRow = i + 1;
      requests.push({
        range: `${SHEET_NAME}!C${sheetRow}`,
        values: [['0']],
      });
    }
  }

  if (requests.length > 0) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: getSheetId(),
      requestBody: {
        valueInputOption: 'RAW',
        data: requests,
      },
    });
  }
}

async function getWeeklyData(startDate, endDate) {
  const data = await getAllData();
  if (data.length <= 1) return [];
  const header = data[0];
  const dates = getDatesInRange(startDate, endDate);
  const dateIndices = dates.map((d) => header.indexOf(d));

  return data.slice(1).map((row) => {
    const count = dateIndices.reduce((sum, colIdx) => {
      if (colIdx !== -1 && row[colIdx] === '1') return sum + 1;
      return sum;
    }, 0);
    return {
      userId: row[COL_USER_ID],
      displayName: row[COL_DISPLAY_NAME],
      count,
      total: dates.length,
    };
  });
}

module.exports = {
  ensureHeaderRow,
  ensureDateColumn,
  getMembers,
  findMember,
  addMember,
  markAttendance,
  getReportedMembers,
  getUnreportedMembers,
  resetStreaksForUnreported,
  getWeeklyData,
};
