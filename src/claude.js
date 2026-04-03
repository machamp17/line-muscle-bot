const Anthropic = require('@anthropic-ai/sdk');

const client = new Anthropic.default();

async function isWorkoutReport(text) {
  if (!text || text.trim().length === 0) return false;

  try {
    const response = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 10,
      messages: [
        {
          role: 'user',
          content: `以下のメッセージは「筋トレや運動をした」という報告ですか？YesまたはNoのみで答えてください。

メッセージ: "${text}"`,
        },
      ],
    });

    const answer = response.content[0].text.trim().toLowerCase();
    return answer.startsWith('yes');
  } catch (err) {
    console.error('Claude API error:', err.message);
    return false;
  }
}

async function generateAllClearMessage() {
  try {
    const response = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 60,
      messages: [
        {
          role: 'user',
          content: `あなたは筋トレコミュニティの熱血だけどポジティブなリーダーです。今日全員が筋トレを達成しました。以下の条件で一言メッセージを生成してください。

条件：
- 必ずポジティブで前向きな言葉のみ使う
- ネガティブな表現は一切禁止
- 毎日コツコツ体を鍛えているメンバーへの励まし
- 夏だけでなく、日々の成長や継続の素晴らしさなど多様なテーマで
- 30文字以内
- 毎回違う表現にする
- 絵文字を1〜2個含める

一言メッセージのみを出力してください。`,
        },
      ],
    });

    return response.content[0].text.trim();
  } catch (err) {
    console.error('Claude API error (allClear):', err.message);
    return 'この調子で夏まで突き進もう！🔥';
  }
}

module.exports = { isWorkoutReport, generateAllClearMessage };
