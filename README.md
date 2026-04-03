# LINE 筋トレ管理 Bot

LINEグループで筋トレ報告を自動トラッキングするBot。Claude AIで報告を判定し、Google Sheetsで出欠・連続記録を管理。

## 機能

- **筋トレ報告の自動判定** — Claude APIでメッセージを分析し、筋トレ報告を自動検知・記録
- **毎晩21:00の統合メッセージ** — 報告済みメンバーへのナイスファイト + 未報告者への励まし
- **連続達成バッジ** — 3日/7日/14日/30日連続達成時に自動通知
- **週次サマリー** — 毎週月曜に先週の達成率ランキングを送信
- **新メンバー歓迎** — グループ参加時に自動でウェルカムメッセージ＆シート登録

## セットアップ

### 1. 前提条件

- Node.js 18+
- LINE Developers アカウント（Messaging API チャネル）
- Google Cloud サービスアカウント（Sheets API 有効化済み）
- Anthropic API キー

### 2. LINE チャネル設定

1. [LINE Developers](https://developers.line.biz/) でMessaging APIチャネルを作成
2. チャネルシークレットとチャネルアクセストークン（長期）を取得
3. Webhook URLを `https://your-domain.com/webhook` に設定
4. Webhookの利用をONにする
5. 応答メッセージをOFFにする

### 3. Google Sheets 設定

1. [Google Cloud Console](https://console.cloud.google.com/) でプロジェクト作成
2. Google Sheets API を有効化
3. サービスアカウントを作成し、JSONキーをダウンロード
4. Google Sheetsで新規スプレッドシートを作成
5. シート名を `records` に変更
6. サービスアカウントのメールアドレスをスプレッドシートに編集者として共有

### 4. 環境変数の設定

```bash
cp .env.example .env
```

`.env` を編集して各値を設定:

| 変数 | 説明 |
|------|------|
| `LINE_CHANNEL_SECRET` | LINEチャネルシークレット |
| `LINE_CHANNEL_ACCESS_TOKEN` | LINEチャネルアクセストークン |
| `ANTHROPIC_API_KEY` | Anthropic APIキー |
| `GOOGLE_SHEET_ID` | スプレッドシートのID（URLの `/d/` と `/edit` の間） |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | サービスアカウントJSONキーの内容（1行に整形） |

### 5. ローカル起動

```bash
cd line-muscle-bot
npm install
npm start
```

Webhook テストには [ngrok](https://ngrok.com/) を使用:

```bash
ngrok http 3000
```

表示されたURLを LINE Developers の Webhook URL に設定。

### 6. Railway デプロイ

1. [Railway](https://railway.app/) でプロジェクト作成
2. GitHub リポジトリを接続
3. 環境変数を Settings > Variables に設定
4. デプロイ後、表示されるドメインを LINE の Webhook URL に設定

## スプレッドシート構造

| A (userId) | B (displayName) | C (streak) | D (2026-04-01) | E (2026-04-02) | ... |
|---|---|---|---|---|---|
| Uxxxx | 太郎 | 5 | 1 | 1 | ... |

- 列A〜C: メンバー情報（自動管理）
- 列D以降: 日付ごとの報告記録（`1` = 報告済み）

## 日付サイクル

1日の区切りは **03:00〜翌03:00 (JST)** です。深夜の筋トレも当日扱いになります。

## 定時処理

| 時刻 (JST) | 内容 |
|---|---|
| 毎日 21:00 | ナイスファイト通知 + 未報告者メンション |
| 毎日 03:00 | 前日分を集計確定、未報告者のstreak リセット |
| 毎週月曜 03:00 | 週次サマリー送信 |
