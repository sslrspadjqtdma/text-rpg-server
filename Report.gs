/**
 * Gemini 전투 리포트 (기획서 v3.1, 8번)
 * 프로젝트 설정 > 스크립트 속성에 GEMINI_API_KEY가 필요합니다.
 * 모델을 바꾸려면 스크립트 속성에 GEMINI_MODEL을 추가합니다.
 */

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

const REPORT_RULES = [
  '너는 한국어 텍스트 RPG의 전투 해설가다. 전투 기록을 보고 짧은 리포트를 쓴다.',
  '- 두세 문장, 모두 합쳐 150자 이내.',
  '- 먼저 승부를 가른 장면을 생생하게 중계하고, 마지막 문장에서 다음 전투를 위한 조언을 하나 한다.',
  '- 기록에 있는 숫자와 사실만 쓴다. 없는 기술, 아이템, 사건을 지어내지 않는다.',
  '- 조언은 물약 사용, 휴식으로 기력 회복, 마을에서 취침해 HP 회복, 능력치 분배, 도망가기 중에서 고른다.',
  '- 플레이어는 "당신"이라고 부른다. 제목, 목록, 기호 꾸밈, 이모지는 쓰지 않는다.',
].join('\n');

function aiReport_(userId, request) {
  const id = request.id;
  if (request.type !== 'battle' || typeof id !== 'string' || !/^[am]_[\w-]{1,60}$/.test(id)) {
    throw gameError_('BAD_REQUEST', '리포트를 만들 전투를 찾지 못했습니다.');
  }
  const isPvp = id.charAt(0) === 'm'; // m_: 아레나, a_: 일반 전투
  const sheetName = isPvp ? 'PvpLogs' : 'ActionLogs';
  const log = findLog_(sheetName, id);
  if (!log || (isPvp ? log.attacker_id !== userId : log.user_id !== userId || log.action !== 'battle')) {
    throw gameError_('BAD_REQUEST', '리포트를 만들 전투를 찾지 못했습니다.');
  }
  if (log.ai_summary) return { type: 'battle', id: id, source: 'gemini', text: log.ai_summary };

  const battle = JSON.parse(isPvp ? log.battle_log_json : log.result_json);
  let text = null;
  try {
    text = askGemini_(battle); // 오래 걸리므로 잠금 밖에서 실행
  } catch (error) {
    console.warn('Gemini 실패: ' + error.message);
  }
  // 예비 문구는 저장하지 않아 다음에 다시 시도할 수 있습니다.
  if (!text) return { type: 'battle', id: id, source: 'fallback', text: fallbackReport_(battle) };

  withLock_(() => {
    const fresh = findLog_(sheetName, id);
    if (fresh) getSheet_(sheetName).getRange(fresh.row_, SHEETS[sheetName].indexOf('ai_summary') + 1).setValue(text);
  });
  return { type: 'battle', id: id, source: 'gemini', text: text };
}

function findLog_(sheetName, id) {
  const sheet = getSheet_(sheetName);
  const cell = sheet.getRange('A:A').createTextFinder(id).matchEntireCell(true).findNext();
  if (!cell) return null;
  const headers = SHEETS[sheetName];
  const values = sheet.getRange(cell.getRow(), 1, 1, headers.length).getValues()[0];
  const log = { row_: cell.getRow() };
  headers.forEach((header, i) => {
    log[header] = String(values[i]);
  });
  return log;
}

/** Gemini에 보낼 내용. 닉네임, 이메일, user_id는 넣지 않습니다. */
function battleFacts_(battle) {
  const enemy = battle.enemy;
  const lines = battle.events.map((event) => {
    const who = event.actor === 'player' ? '플레이어' : '상대';
    const skill = event.type === 'SKILL' ? (event.actor === 'player' ? ' 필살기 일섬' : ' 강한 일격') : ' 공격';
    return who + skill + ' ' + event.value + ' (' + (event.target === 'player' ? '플레이어' : '상대') + ' 남은 HP ' + event.targetHp + ')';
  });
  return [
    '결과: ' + (battle.summary.result === 'WIN' ? '플레이어 승리' : '플레이어 패배'),
    '상대: ' + (battle.pvp ? '아레나의 다른 모험가' : enemy.name) + // 다른 유저의 닉네임도 보내지 않음
       ' Lv.' + enemy.level + (enemy.elite ? ' (강한 몬스터)' : '') + ', HP ' + enemy.maxHp,
    '플레이어: Lv.' + battle.player.level + ', 전투 시작 HP ' + battle.player.startHp + '/' + battle.player.maxHp
      + ', 끝난 뒤 HP ' + remainingHp_(battle),
    '기록:',
  ].concat(lines).join('\n');
}

function remainingHp_(battle) {
  const hits = battle.events.filter((event) => event.target === 'player');
  return hits.length ? hits[hits.length - 1].targetHp : battle.player.startHp;
}

function askGemini_(battle) {
  const properties = PropertiesService.getScriptProperties();
  const key = (properties.getProperty('GEMINI_API_KEY') || '').trim();
  if (!key) throw new Error('스크립트 속성에 GEMINI_API_KEY가 없습니다.');
  const model = (properties.getProperty('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL).trim();

  const response = UrlFetchApp.fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
    {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-goog-api-key': key },
      payload: JSON.stringify({
        systemInstruction: { parts: [{ text: REPORT_RULES }] },
        contents: [{ role: 'user', parts: [{ text: battleFacts_(battle) }] }],
        generationConfig: { maxOutputTokens: 2048 },
      }),
      muteHttpExceptions: true,
    },
  );
  const status = response.getResponseCode();
  if (status !== 200) throw new Error('HTTP ' + status + ' ' + response.getContentText().slice(0, 300));

  const candidate = (JSON.parse(response.getContentText()).candidates || [])[0] || {};
  if (candidate.finishReason !== 'STOP') throw new Error('답이 끝까지 나오지 않음: ' + candidate.finishReason);
  const parts = (candidate.content && candidate.content.parts) || [];
  const text = parts.filter((part) => part.text && !part.thought).map((part) => part.text).join('')
    .replace(/[*#`]/g, '').replace(/\s+/g, ' ').trim();
  if (!text) throw new Error('빈 답');
  return text.slice(0, 400);
}

function fallbackReport_(battle) {
  const attacks = battle.events.filter((event) => event.actor === 'player');
  const best = Math.max.apply(null, attacks.map((event) => event.value));
  const hp = remainingHp_(battle);
  const win = battle.summary.result === 'WIN';
  let tip = '한 번 더 싸울 여유가 있습니다.';
  if (!win) tip = '취침으로 HP를 채우고 능력치를 올린 뒤 다시 도전해 보세요.';
  else if (hp < battle.player.maxHp * 0.4) tip = '다음 전투 전에 물약이나 취침으로 HP를 회복하세요.';
  return battle.enemy.name + ' 상대로 ' + (win ? '승리했습니다' : '아쉽게 패배했습니다') + '. 가장 큰 피해는 ' + best
    + ', 남은 HP는 ' + hp + '입니다. ' + tip;
}

/** API 키와 모델이 되는지 확인 */
function testGemini() {
  const cache = CacheService.getScriptCache();
  if (cache.get('testGemini')) { // 무료 횟수를 아끼려고 1분에 한 번만
    console.log('1분 뒤에 다시 실행해 주세요.');
    return;
  }
  cache.put('testGemini', '1', 60);
  const battle = {
    summary: { result: 'WIN' },
    player: { name: '보내면안됨', level: 1, startHp: 100, maxHp: 100 },
    enemy: { name: '검은늑대', level: 1, maxHp: 60, elite: false },
    events: [
      { actor: 'player', target: 'enemy', type: 'ATTACK', value: 22, targetHp: 38 },
      { actor: 'enemy', target: 'player', type: 'ATTACK', value: 11, targetHp: 89 },
      { actor: 'player', target: 'enemy', type: 'ATTACK', value: 19, targetHp: 19 },
      { actor: 'enemy', target: 'player', type: 'ATTACK', value: 9, targetHp: 80 },
      { actor: 'player', target: 'enemy', type: 'SKILL', value: 33, targetHp: 0 },
    ],
  };
  if (battleFacts_(battle).includes('보내면안됨')) throw new Error('닉네임이 Gemini로 전달됩니다.');
  try {
    console.log('통과: ' + askGemini_(battle));
  } catch (error) {
    console.log('실패: ' + error.message);
  }
}
