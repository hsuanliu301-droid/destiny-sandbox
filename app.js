// 1. 僅存於當前分頁記憶體的狀態物件（刷新網頁即銷毀）
let sessionState = {
  chartData: null,
  messages: []
};

// 2. 系統合參規則（寫死在系統指令中，確保每次推理維持一致標準）
const SYSTEM_RULES = `
你是一個嚴格隔離的多命理集合架構分析引擎。
你必須完全忽略任何外部記憶或預設假設，僅根據本次傳入的【排盤 JSON 數據】進行客觀推演。
分析時請依循以下四層架構進行交叉驗證：
- L1 八字（氣候能量與抗壓體質）：分析日主強弱、五行生剋、十神互動與大運流年順逆。
- L2 紫微斗數（空間領域與事件觸發）：定位十二宮位、主星特質與大限/流年四化（祿權科忌）。
- L3 西洋占星（內在心理動機與幾何相位）：剖析行星落點、相位張力與行運（Transits）觸發。
- L4 綜合交叉驗證：綜合上述三層訊號，列出具體可能發生的現實情境維度，保持客觀多角度映射。
`;

// 3. 點擊「產生底盤數據」：呼叫開源套件進行精準數學排盤
document.getElementById('calcBtn').addEventListener('click', () => {
  const dateStr = document.getElementById('birthDate').value; // YYYY-MM-DD
  const timeStr = document.getElementById('birthTime').value; // HH:mm
  const gender = document.getElementById('gender').value;
  const city = document.getElementById('birthCity').value;

  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute] = timeStr.split(':').map(Number);

  // (A) 計算八字（使用 lunar-javascript）
  const solar = Solar.fromYmdHms(year, month, day, hour, minute, 0);
  const lunar = solar.getLunar();
  const bazi = lunar.getEightChar();
  const baziSummary = {
    pillars: `${bazi.getYear()}年 ${bazi.getMonth()}月 ${bazi.getDay()}日 ${bazi.getTime()}時`,
    dayMaster: bazi.getDayGan(),
    wuxing: `${bazi.getYearWuXing()} / ${bazi.getMonthWuXing()} / ${bazi.getDayWuXing()} / ${bazi.getTimeWuXing()}`
  };

  // (B) 計算紫微斗數（使用 iztro，將小時轉換為 0-12 時辰索引）
  const timeIndex = Math.floor((hour + 1) / 2) % 12;
  const astrolabe = iztro.astro.bySolar(dateStr, timeIndex, gender === 'male' ? '男' : '女', true, 'zh-TW');
  const mingGong = astrolabe.palace('命宮');
  const guanLu = astrolabe.palace('官祿');
  const caiBo = astrolabe.palace('財帛');
  const ziweiSummary = {
    mingGongStars: mingGong.majorStars.map(s => s.name),
    guanLuStars: guanLu.majorStars.map(s => s.name),
    caiBoStars: caiBo.majorStars.map(s => s.name),
    fullPalaces: astrolabe.palaces.map(p => ({
      name: p.name,
      stem: p.heavenlyStem,
      branch: p.earthlyBranch,
      major: p.majorStars.map(s => `${s.name}${s.mutagen ? '(' + s.mutagen + ')' : ''}`)
    }))
  };

  // (C) 打包進記憶體狀態（占星經緯度計算可後續擴充 astronomy-engine 函數）
  sessionState.chartData = {
    input: { dateStr, timeStr, gender, city },
    L1_Bazi: baziSummary,
    L2_Ziwei: ziweiSummary
  };
  sessionState.messages = []; // 重置對話紀錄

  // 顯示底盤摘要於畫面上
  const summaryEl = document.getElementById('chartSummary');
  summaryEl.style.display = 'block';
  summaryEl.innerHTML = `
    <h3>已生成隔離底盤數據（僅存於記憶體）</h3>
    <p><strong>L1 八字四柱：</strong>${baziSummary.pillars}（日主：${baziSummary.dayMaster}）</p>
    <p><strong>L2 紫微命宮：</strong>${ziweiSummary.mingGongStars.join('、') || '空宮'} ｜ <strong>官祿宮：</strong>${ziweiSummary.guanLuStars.join('、') || '空宮'}</p>
  `;
  document.getElementById('chatSection').style.display = 'block';
});

// 4. 發送問題給 Gemini API 進行即時推理
document.getElementById('sendBtn').addEventListener('click', async () => {
  const apiKey = document.getElementById('apiKeyInput').value.trim();
  const promptText = document.getElementById('userPrompt').value.trim();
  if (!apiKey || !promptText || !sessionState.chartData) return alert('請確認已填入 API Key 並產生底盤數據');

  appendMessage('user', promptText);
  document.getElementById('userPrompt').value = '';

  // 將當次排盤 JSON 附加在第一則對話上下文中，確保 AI 精準讀取
  const contextPayload = `【當前測試樣本排盤數據】：\n${JSON.stringify(sessionState.chartData)}\n\n【使用者問題】：${promptText}`;
  sessionState.messages.push({ role: 'user', parts: [{ text: contextPayload }] });

  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_RULES }] },
        contents: sessionState.messages
      })
    });

    const data = await response.json();
    const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || 'API 回傳異常，請檢查 Key 或額度。';
    
    sessionState.messages.push({ role: 'model', parts: [{ text: reply }] });
    appendMessage('ai', reply);
  } catch (err) {
    appendMessage('ai', `連線錯誤：${err.message}`);
  }
});

// 5. 清空重置按鈕（直接重新整理頁面，確保記憶體 100% 歸零）
document.getElementById('resetBtn').addEventListener('click', () => {
  location.reload();
});

function appendMessage(sender, text) {
  const log = document.getElementById('chatLog');
  const div = document.createElement('div');
  div.className = `msg ${sender}`;
  div.innerText = text;
  log.appendChild(div);
}
