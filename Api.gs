/**
 * 텍스트 RPG API (JSONPlaceholder 방식, 읽기 전용)
 * 웹 앱 주소를 브라우저에서 열면 자료 목록 화면이 나오고, 누르면 JSON이 나옵니다.
 *
 *   주소?path=/users                 전체 (최근 것부터 100개, _limit으로 최대 500개)
 *   주소?path=/users/3               한 개
 *   주소?path=/users/3/characters    3번 유저의 것만
 *   주소?path=/characters&level=8    조건으로 찾기
 */

// hide: 누구나 볼 수 있는 주소라 내보내지 않는 열
const API_RESOURCES = {
  users: { sheet: 'Users', info: '유저 (닉네임, 골드, 아레나 점수)', hide: ['email', 'name'] },
  characters: { sheet: 'Characters', info: '캐릭터 (레벨, 능력치, 장비, 지금 장면)', hide: [] },
  action_logs: { sheet: 'ActionLogs', info: '전투 기록과 AI 리포트', hide: [] },
  pvp_logs: { sheet: 'PvpLogs', info: '아레나 기록 (도전자, 방어자, 점수 변화)', hide: [] },
  push_subs: { sheet: 'PushSubs', info: '알림을 켠 기기 (열쇠는 가림)', hide: ['endpoint', 'p256dh', 'auth'] },
};
// 구글 계정 번호가 들어 있어 시트의 줄 순서 번호로 바꿔 보여 주는 열
const API_USER_COLUMNS = { user_id: 'userId', attacker_id: 'attackerId', defender_id: 'defenderId', winner_id: 'winnerId' };
const API_LIMIT = { normal: 100, max: 500 };

/** Server.gs의 doGet이 부릅니다. */
function apiGet_(e) {
  const query = Object.assign({}, (e && e.parameter) || {});
  const path = String((e && e.pathInfo) || query.path || '').split('/').filter(Boolean);
  delete query.path;
  if (path.length === 0) return apiPage_();
  return ContentService.createTextOutput(JSON.stringify(apiFind_(path, query), null, 2)).setMimeType(ContentService.MimeType.JSON);
}

/** path: ['users', '3', 'characters'] */
function apiFind_(path, query) {
  const has = (name) => Object.prototype.hasOwnProperty.call(API_RESOURCES, name);
  const child = path[2];
  if (!has(path[0]) || path.length > 3 || (child !== undefined && (path[0] !== 'users' || child === 'users' || !has(child)))) {
    return { error: '없는 주소입니다.', resources: Object.keys(API_RESOURCES).map((name) => '/' + name) };
  }
  if (path.length === 2) return apiRead_(path[0]).find((row) => String(row.id) === path[1]) || {};

  let rows = apiRead_(child || path[0]);
  if (child) rows = rows.filter((row) => [row.userId, row.attackerId, row.defenderId].map(String).includes(path[1]));
  Object.keys(query).filter((key) => key !== '_limit').forEach((key) => {
    rows = rows.filter((row) => String(row[key]) === query[key]);
  });
  const limit = Math.min(API_LIMIT.max, Math.max(1, Math.floor(Number(query._limit)) || API_LIMIT.normal));
  return rows.slice(-limit).reverse();
}

function apiValues_(name) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  return sheet ? sheet.getDataRange().getValues() : [[]]; // 아직 없는 시트는 0개로 보임
}

/** 시트 한 장을 JSON 목록으로. id는 시트의 줄 순서(1부터) */
function apiRead_(resource) {
  const setting = API_RESOURCES[resource];
  const values = apiValues_(setting.sheet);
  const headers = values[0].map(String);
  const users = resource === 'users' ? values : apiValues_('Users');
  const userColumn = users[0].map(String).indexOf('user_id');
  const numbers = {};
  users.slice(1).forEach((row, i) => { numbers[String(row[userColumn])] = i + 1; });

  return values.slice(1).map((row, index) => {
    const record = { id: index + 1 };
    headers.forEach((header, i) => {
      if (!header || setting.hide.includes(header)) return;
      if (header === 'log_id' || header === 'match_id') return; // 줄 번호 id로 충분함
      if (API_USER_COLUMNS[header]) {
        if (resource !== 'users') record[API_USER_COLUMNS[header]] = numbers[String(row[i])] || null;
        return;
      }
      record[apiCamel_(header.replace(/_json$/, ''))] = /_json$/.test(header) ? apiParse_(row[i]) : apiPlain_(row[i]);
    });
    return record;
  });
}

function apiPlain_(value) {
  return value instanceof Date ? Utilities.formatDate(value, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss') : value;
}

function apiParse_(text) {
  if (!text) return null;
  try {
    const value = JSON.parse(text);
    if (value && value.duel) delete value.duel; // 전투 승부처의 정답이 들어 있음
    return value;
  } catch (error) {
    return null;
  }
}

function apiCamel_(name) {
  return name.replace(/_([a-z])/g, (all, letter) => letter.toUpperCase());
}

/* ---------- 첫 화면 ---------- */

function apiPage_() {
  const base = ScriptApp.getService().getUrl();
  const safe = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const link = (route) => '<a href="' + safe(base + '?path=' + route.replace('?', '&')) + '">' + safe(route) + '</a>';

  const users = apiRead_('users');
  const newest = users.length ? users[users.length - 1].id : 1; // 예시에 쓸 유저
  const resources = Object.keys(API_RESOURCES).map((name) => {
    const one = API_RESOURCES[name];
    const count = name === 'users' ? users.length : Math.max(0, apiValues_(one.sheet).length - 1);
    return '<tr><td>' + link('/' + name) + '</td><td>' + count + '</td><td>' + safe(one.info) + '</td></tr>';
  }).join('');
  const routes = [
    '/users', '/users/' + newest, '/users/' + newest + '/characters', '/users/' + newest + '/action_logs', '/users/' + newest + '/pvp_logs',
    '/characters?scene=town', '/action_logs?_limit=5', '/pvp_logs?winnerId=' + newest,
  ].map((route) => '<tr><td class="get">GET</td><td>' + link(route) + '</td></tr>').join('');

  const css = 'body{margin:0;color:#202124;font:16px/1.5 "Malgun Gothic","Apple SD Gothic Neo",sans-serif}main{max-width:760px;margin:0 auto;padding:44px 20px 80px}'
    + 'h1{margin:0;font-size:32px}h1+p{margin:6px 0 16px;color:#70757a}h2{margin:52px 0 0;padding-bottom:10px;font-size:24px;border-bottom:1px solid #dadce0}'
    + '.note{padding:12px 14px;border-radius:6px;background:#fef7e0;font-size:14px}table{width:100%;margin-top:20px;border-collapse:collapse}'
    + 'td{padding:7px 10px;border-bottom:1px solid #eceff1;vertical-align:top}a{color:#1967d2;text-decoration:none}a:hover{text-decoration:underline}.get{width:70px;color:#188038;font-weight:700}'
    + '.list td:first-child{width:27%}.list td:nth-child(2){width:10%}';
  const html = '<!DOCTYPE html><html lang="ko"><head><base target="_top"><style>' + css + '</style></head><body><main>'
    + '<h1>Text RPG API</h1><p>구글 로그인으로 즐기는 텍스트 RPG의 REST API</p>'
    + '<div class="note">구글 시트의 실제 게임 데이터이고 읽기만 할 수 있습니다. 이메일, 구글 계정 번호, 알림 열쇠는 가렸습니다.</div>'
    + '<h2>Resources</h2><table class="list">' + resources + '</table><h2>Routes</h2><table>' + routes + '</table></main></body></html>';
  return HtmlService.createHtmlOutput(html).setTitle('Text RPG API').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ---------- 편집기에서 직접 실행 ---------- */

/** 배포하기 전에 실행합니다. */
function testApi() {
  const result = {};
  Object.keys(API_RESOURCES).forEach((key) => { result[key] = apiRead_(key).length; });
  const text = JSON.stringify(Object.keys(API_RESOURCES).map((key) => apiRead_(key)));
  const emails = apiValues_('Users').slice(1).map((row) => String(row[apiValues_('Users')[0].indexOf('email')])).filter((one) => one.includes('@'));
  const ids = apiValues_('Users').slice(1).map((row) => String(row[0])).filter((one) => one.length > 12);
  const safe = !emails.concat(ids).some((one) => text.includes(one));
  console.log((safe && result.users > 0 ? '통과: ' : '실패: ') + JSON.stringify(result) + (safe ? ' 개인정보 없음' : ' 개인정보가 섞여 있음'));
}
