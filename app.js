// 0. 基礎安全設定：分段組合 API Key（防範簡易爬蟲關鍵字掃描）
const KEY_PARTS = ['AQ.Ab8RN6JEOcCd', 'QQL6kO7iSIW19tl', 'RzDJ9QFQhpHOI9Fm4Ste3hg'];
const getApiKey = () => KEY_PARTS.join('');

// 允許連線的網域白名單（僅限你的 GitHub Pages 與本機測試）
const ALLOWED_HOSTS = ['hsuanliu301-droid.github.io', 'localhost', '127.0.0.1'];

// 1. 僅存於當前分頁記憶體的狀態物件（刷新網頁即銷毀）
let sessionState = {
  isUnlocked: false,
  chartData: null,
  messages: [],
  activeModel: null // 自動偵測並快取當次可用的純文字模型名稱
};

// 2. 通行密碼驗證邏輯（密碼：4790）
function checkPasscode() {
  const inputVal = document.getElementById('passcodeInput').value.trim();
  const errorEl = document.getElementById('lockError');

  if (inputVal === '4790') {
    sessionState.isUnlocked = true;
    document.getElementById('lockScreen').style.display = 'none';
    document.getElementById('appContainer').style.display = 'block';
    errorEl.style.display = 'none';
  } else {
    errorEl.style.display = 'block';
    document.getElementById('passcodeInput').value = '';
  }
}

document.getElementById('unlockBtn').addEventListener('click', checkPasscode);
document.getElementById('passcodeInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    checkPasscode();
  }
});

// 3. 系統合參規則（嚴格無記憶隔離模式）
const SYSTEM_RULES = `
你是一個嚴格隔離的多命理集合架構分析引擎。
你必須完全忽略任何外部記憶或預設假設，僅根據本次傳入的【排盤 JSON 數據】進行客觀推演。
分析時請依循以下四層架構進行交叉驗證：
- L1 八字（氣候能量與抗壓體質）：分析日主強弱、五行生剋、十神互動與大運流年順逆。
- L2 紫微斗數（空間領域與事件觸發）：定位十二宮位、主星特質與大限/流年四化（祿權科忌）。
- L3 西洋占星（內在心理動機與幾何相位）：剖析行星落點、相位張力與行運（Transits）觸發。
- L4 綜合交叉驗證：綜合上述三層訊號，列出具體可能發生的現實情境維度，保持客觀多角度映射。
`;

// 4. 點擊「產生底盤數據」：呼叫開源套件進行精準數學排盤
document.getElementById('calcBtn').addEventListener('click', () => {
  if (!sessionState.isUnlocked) return alert('請先解鎖系統');

  const dateStr = document.getElementById('birthDate').value;
  const timeStr = document.getElementById('birthTime').value;
  const gender = document.getElementById('gender').value;
  const city = document.getElementById('birthCity').value;

  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute] = timeStr.split(':').map(Number);

  // (A) 計算八字（lunar-javascript）
  const solar = Solar.fromYmdHms(year, month, day, hour, minute, 0);
  const lunar = solar.getLunar();
  const bazi = lunar.getEightChar();
  const baziSummary = {
    pillars: `${bazi.getYear()}年 ${bazi.getMonth()}月 ${bazi.getDay()}日 ${bazi.getTime()}時`,
    dayMaster: bazi.getDayGan(),
    wuxing: `${bazi.getYearWuXing()} / ${bazi.getMonthWuXing()} / ${bazi.getDayWuXing()} / ${bazi.getTimeWuXing()}`
  };

  // (B) 計算紫微斗數（iztro）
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

  sessionState.chartData = {
    input: { dateStr, timeStr, gender, city },
    L1_Bazi: baziSummary,
    L2_Ziwei: ziweiSummary
  };
  sessionState.messages = [];

  const summaryEl = document.getElementById('chartSummary');
  summaryEl.style.display = 'block';
  summaryEl.innerHTML = `
    <h3>已生成隔離底盤數據（僅存於記憶體）</h3>
    <p><strong>L1 八字四柱：</strong>${baziSummary.pillars}（日主：${baziSummary.dayMaster}）</p>
    <p><strong>L2 紫微命宮：</strong>${ziweiSummary.mingGongStars.join('、') || '空宮'} ｜ <strong>官祿宮：</strong>${ziweiSummary.guanLuStars.join('、') || '空宮'}</p>
  `;
  document.getElementById('chatSection').style.display = 'block';
});

// 5. 自動向 Google 查詢此金鑰目前真正可用的「純文字對話」模型（ListModels）
async function resolveAvailableModel(apiKey) {
  if (sessionState.activeModel) return sessionState.activeModel;

  const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
  const listData = await listRes.json();

  if (listData.error) {
    throw new Error(`無法取得模型清單 (${listData.error.code})：${listData.error.message}`);
  }

  // 過濾出支援 generateContent，且排除語音(tts)、生圖(image)、電腦控制(computer-use)、機器人(robotics)等專用模型
  const textModels = (listData.models || []).filter(m =>
    m.supportedGenerationMethods &&
    m.supportedGenerationMethods.includes('generateContent') &&
    !m.name.includes('tts') &&
    !m.name.includes('image') &&
    !m.name.includes('computer-use') &&
    !m.name.includes('robotics')
  );

  if (textModels.length === 0) {
    throw new Error('此金鑰目前沒有可用的文字對話模型，請確認 Google AI Studio 金鑰權限。');
  }

  // 優先挑選標準文字對話模型（依序尋找 3.5-flash-lite、3-flash、2.5-flash、flash、pro）
  const preferred =
    textModels.find(m => m.name.includes('3.5-flash-lite')) ||
    textModels.find(m => m.name.includes('3-flash')) ||
    textModels.find(m => m.name.includes('2.5-flash')) ||
    textModels.find(m => m.name.includes('flash')) ||
    textModels.find(m => m.name.includes('pro')) ||
    textModels[0];

  sessionState.activeModel = preferred.name;
  return sessionState.activeModel;
}

// 6. 發送問題給 Gemini API 進行即時推理
async function sendAnalysisRequest() {
  if (!sessionState.isUnlocked) return alert('未通過密碼驗證');

  // 前端連線來源檢查：若非指定網域則阻擋發送
  const currentHost = window.location.hostname;
  if (currentHost && !ALLOWED_HOSTS.includes(currentHost)) {
    appendMessage('ai', `安全攔截：未授權的來源網域 (${currentHost})，已拒絕發送 API 請求。`);
    return;
  }

  const promptInput = document.getElementById('userPrompt');
  const promptText = promptInput.value.trim();
  if (!promptText || !sessionState.chartData) return alert('請確認已產生底盤數據並輸入問題');

  appendMessage('user', promptText);
  promptInput.value = '';

  const contextPayload = `【當前測試樣本排盤數據】：\n${JSON.stringify(sessionState.chartData)}\n\n【使用者問題】：${promptText}`;
  sessionState.messages.push({ role: 'user', parts: [{ text: contextPayload }] });

  try {
    const apiKey = getApiKey();
    // 動態解析並取得目前金鑰真正支援的純文字對話模型名稱
    const modelPath = await resolveAvailableModel(apiKey);

    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/${modelPath}:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_RULES }] },
        contents: sessionState.messages
      })
    });

    const data = await response.json();
    if (data.error) {
      appendMessage('ai', `API 錯誤 (${data.error.code}) [模型: ${modelPath}]：${data.error.message}`);
      return;
    }

    const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || 'API 回傳異常，請檢查金鑰格式。';
    sessionState.messages.push({ role: 'model', parts: [{ text: reply }] });
    appendMessage('ai', `[連線模型：${modelPath.replace('models/', '')}]\n\n${reply}`);
  } catch (err) {
    appendMessage('ai', `連線錯誤：${err.message}`);
  }
}

document.getElementById('sendBtn').addEventListener('click', sendAnalysisRequest);
document.getElementById('userPrompt').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    sendAnalysisRequest();
  }
});

// 7. 清空重置按鈕（直接重新整理頁面，確保記憶體 100% 歸零並重新上鎖）
document.getElementById('resetBtn').addEventListener('click', () => {
  location.reload();
});

function appendMessage(sender, text) {
  const log = document.getElementById('chatLog');
  const div = document.createElement('div');
  div.className = `msg ${sender}`;
  div.innerText = text;
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
}
