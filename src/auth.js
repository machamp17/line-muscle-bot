const { google } = require('googleapis');
const fs = require('fs');
const path = require('path');
const http = require('http');

const TOKEN_PATH = path.join(process.cwd(), 'token.json');
const REDIRECT_URI = 'http://localhost:3001/oauth2callback';
const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

function createOAuth2Client() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    REDIRECT_URI
  );
}

function loadSavedTokens() {
  // 1. 環境変数（Railway等のデプロイ環境用）
  if (process.env.GOOGLE_TOKEN_JSON) {
    try {
      return JSON.parse(process.env.GOOGLE_TOKEN_JSON);
    } catch {
      console.error('[AUTH] GOOGLE_TOKEN_JSON のパースに失敗しました');
    }
  }
  // 2. token.json ファイル（ローカル環境用）
  if (fs.existsSync(TOKEN_PATH)) {
    try {
      return JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8'));
    } catch {
      console.error('[AUTH] token.json のパースに失敗しました');
    }
  }
  return null;
}

function saveTokens(tokens) {
  fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2));
  console.log(`[AUTH] トークンを保存しました: ${TOKEN_PATH}`);
  console.log('[AUTH] Railwayにデプロイする場合は、token.json の内容を');
  console.log('[AUTH] GOOGLE_TOKEN_JSON 環境変数に設定してください。');
}

async function runLocalAuthFlow(oauth2Client) {
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: SCOPES,
    prompt: 'consent', // 毎回 refresh_token を取得するために必要
  });

  console.log('\n====================================================');
  console.log('[AUTH] Google認証が必要です。');
  console.log('[AUTH] 以下のURLをブラウザで開いてください:\n');
  console.log(authUrl);
  console.log('\n====================================================\n');

  // ローカルサーバーでコールバックを受け取る
  const code = await waitForAuthCode();
  const { tokens } = await oauth2Client.getToken(code);
  oauth2Client.setCredentials(tokens);
  saveTokens(tokens);
  return oauth2Client;
}

function waitForAuthCode() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, `http://localhost:3001`);
      if (url.pathname !== '/oauth2callback') return;

      const code = url.searchParams.get('code');
      const error = url.searchParams.get('error');

      if (error) {
        res.end(`認証エラー: ${error}`);
        server.close();
        reject(new Error(`OAuth2 error: ${error}`));
        return;
      }

      res.end('<h2>認証成功！このタブは閉じてください。</h2>');
      server.close();
      resolve(code);
    });

    server.listen(3001, () => {
      console.log('[AUTH] 認証待機中... (ポート3001)');
    });

    server.on('error', (err) => {
      reject(new Error(`ローカルサーバーエラー: ${err.message}`));
    });
  });
}

async function getAuthClient() {
  const oauth2Client = createOAuth2Client();
  const savedTokens = loadSavedTokens();

  if (savedTokens) {
    oauth2Client.setCredentials(savedTokens);

    // トークン自動更新のフック
    oauth2Client.on('tokens', (tokens) => {
      if (tokens.refresh_token) {
        // refresh_token が新たに発行された場合のみ上書き
        const current = loadSavedTokens() || {};
        saveTokens({ ...current, ...tokens });
      } else {
        // access_token のみ更新
        const current = loadSavedTokens() || {};
        saveTokens({ ...current, access_token: tokens.access_token, expiry_date: tokens.expiry_date });
      }
    });

    return oauth2Client;
  }

  // 初回認証フロー
  return runLocalAuthFlow(oauth2Client);
}

module.exports = { getAuthClient };
