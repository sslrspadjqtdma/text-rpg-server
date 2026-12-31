/**
 * 텍스트 RPG 서버 (기획서 v3.1, 6번)
 * 같은 Apps Script 프로젝트에 SetupSheets, Players, Auth, Game, Report, Arena, Push, Events, Api 코드가 함께 있어야 합니다.
 */

// 액션 이름 → 처리 함수. 탐색·전투 같은 게임 행동은 Game 파일에 있습니다.
const ACTIONS = {
  ping: () => ping_(),
  login: (request) => login_(verifyUser_(request), request.start === true),
  set_nickname: (request) => setNickname_(verifyUser_(request).userId, request.nickname),
  ai_report: (request) => aiReport_(verifyUser_(request).userId, request),
  push_key: () => pushKey_(),
  push_on: (request) => pushOn_(verifyUser_(request).userId, request.device),
  push_off: (request) => pushOff_(verifyUser_(request).userId, request.endpoint),
};

/** 브라우저에서 웹앱 주소를 직접 열었을 때: 시트의 자료를 보여 줌 (Api.gs). 게임은 doPost만 씁니다. */
function doGet(e) {
  if (e && e.parameter && e.parameter.action === 'ping') return json_(run_({ action: 'ping' }));
  try {
    return apiGet_(e);
  } catch (error) {
    console.error(error && error.stack ? error.stack : error);
    return json_(fail_('SERVER_ERROR', '시트를 읽지 못했습니다.'));
  }
}

/** React가 보낸 요청 */
function doPost(e) {
  let request;
  try {
    request = JSON.parse(e.postData.contents);
  } catch (error) {
    return json_(fail_('BAD_REQUEST', '요청 형식이 올바르지 않습니다.'));
  }
  return json_(run_(request));
}

function run_(request) {
  try {
    const action = request && request.action;
    if (GAME_ACTIONS.includes(action)) {
      return Object.assign({ ok: true, action: action }, act_(verifyUser_(request).userId, action, request));
    }
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, action)) {
      return fail_('BAD_ACTION', '알 수 없는 요청입니다.');
    }
    return Object.assign({ ok: true, action: action }, ACTIONS[action](request));
  } catch (error) {
    // 게임 규칙에 따른 거절 (예: 닉네임 중복)
    if (error && error.gameCode) return fail_(error.gameCode, error.message);
    // 자세한 오류는 Apps Script의 [실행] 기록에만 남깁니다.
    console.error(error && error.stack ? error.stack : error);
    return fail_('SERVER_ERROR', '서버에서 오류가 났습니다. 잠시 후 다시 시도해 주세요.');
  }
}

/** 서버와 시트가 연결됐는지 확인 */
function ping_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return {
    sheetsReady: Object.keys(SHEETS).every((name) => ss.getSheetByName(name) !== null),
    serverTime: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'),
  };
}

/** 유저에게 이유를 알려 줄 오류. throw gameError_('코드', '문구') 로 사용 */
function gameError_(code, message) {
  const error = new Error(message);
  error.gameCode = code;
  return error;
}

/** 시트를 바꾸는 작업은 한 번에 하나씩만 실행 */
function withLock_(work) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
  } catch (error) {
    throw gameError_('SERVER_BUSY', '서버가 바쁩니다. 잠시 후 다시 시도해 주세요.');
  }
  try {
    const result = work();
    SpreadsheetApp.flush(); // 잠금을 풀기 전에 저장을 끝냄
    return result;
  } finally {
    lock.releaseLock();
  }
}

function fail_(code, message) {
  return { ok: false, error: { code: code, message: message } };
}

function json_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

/** 배포하기 전에 편집기에서 실행해 보는 시험 */
function testServer() {
  const post = (contents) => JSON.parse(doPost({ postData: { contents: contents } }).getContent());
  const ping = post('{"action":"ping"}');
  const passed = ping.ok && ping.sheetsReady
    && post('{"action":"없는액션"}').error.code === 'BAD_ACTION'
    && post('잘못된 형식').error.code === 'BAD_REQUEST';
  console.log((passed ? '통과: ' : '실패: ') + JSON.stringify(ping));
}
