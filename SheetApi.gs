/**
 * 텍스트 RPG 시트 보기 (JSONPlaceholder 방식, 읽기 전용)
 * 게임 서버와 다른 Apps Script 프로젝트에 넣습니다. 게임에는 영향을 주지 않습니다.
 *
 *   주소                         첫 화면 (자료 목록)
 *   주소?view=users              화면으로 보기
 *   주소?resource=users          JSON 전체 (최근 것부터 100개, _limit으로 최대 500개)
 *   주소?resource=users&id=3     JSON 한 개
 *   주소?resource=characters&userId=3   조건으로 찾기
 */

// 구글 시트 주소를 따옴표 안에 붙여넣으세요. 이 줄을 채운 파일은 GitHub에 올리지 마세요.
const SHEET_URL = '';

// hide: 누구나 볼 수 있는 주소라 내보내지 않는 열
const RESOURCES = {
  users: { sheet: 'Users', title: '유저', info: '닉네임, 골드, 아레나 점수', hide: ['email', 'name'] },
  characters: { sheet: 'Characters', title: '캐릭터', info: '레벨, 능력치, 장비, 지금 장면', hide: [] },
  actionLogs: { sheet: 'ActionLogs', title: '전투 기록', info: '턴별 전투 내용과 AI 리포트', hide: [] },
  pvpLogs: { sheet: 'PvpLogs', title: '아레나 기록', info: '도전자, 방어자, 점수 변화', hide: [] },
  pushSubs: { sheet: 'PushSubs', title: '알림 기기', info: '알림을 켠 유저와 시각', hide: ['endpoint', 'p256dh', 'auth'] },
};
// 구글 계정 번호가 들어 있어 시트의 줄 순서 번호로 바꿔 보여 주는 열
const USER_COLUMNS = { user_id: 'userId', attacker_id: 'attackerId', defender_id: 'defenderId', winner_id: 'winnerId' };
const LIMIT = { normal: 100, max: 500 };

function doGet(e) {
  const query = (e && e.parameter) || {};
  if (query.resource !== undefined) return json_(find_(query));
  try {
    return page_(query.view && RESOURCES[query.view] ? viewHtml_(query.view, query) : homeHtml_());
  } catch (error) {
    console.error(error);
    return page_('<h1>시트를 열지 못했습니다</h1><p>SHEET_URL에 구글 시트 주소를 넣었는지 확인해 주세요.</p>');
  }
}

/* ---------- 자료 ---------- */

function find_(query) {
  if (!Object.prototype.hasOwnProperty.call(RESOURCES, query.resource)) {
    return { error: '없는 자료입니다.', resources: Object.keys(RESOURCES) };
  }
  try {
    let rows = read_(query.resource);
    if (query.id !== undefined) return rows.find((row) => String(row.id) === query.id) || {};
    Object.keys(query).filter((key) => !['resource', 'view', '_limit'].includes(key)).forEach((key) => {
      rows = rows.filter((row) => String(row[key]) === query[key]);
    });
    const limit = Math.min(LIMIT.max, Math.max(1, Math.floor(Number(query._limit)) || LIMIT.normal));
    return rows.slice(-limit).reverse();
  } catch (error) {
    console.error(error);
    return { error: '시트를 읽지 못했습니다.' };
  }
}

function sheetValues_(name) {
  const sheet = SpreadsheetApp.openByUrl(SHEET_URL).getSheetByName(name);
  return sheet ? sheet.getDataRange().getValues() : [[]];
}

/** 시트 한 장을 JSON 목록으로. id는 시트의 줄 순서(1부터) */
function read_(resource) {
  const setting = RESOURCES[resource];
  const values = sheetValues_(setting.sheet);
  const headers = values[0].map(String);
  const users = resource === 'users' ? values : sheetValues_('Users');
  const userColumn = users[0].map(String).indexOf('user_id');
  const numbers = {};
  users.slice(1).forEach((row, i) => { numbers[String(row[userColumn])] = i + 1; });

  return values.slice(1).map((row, index) => {
    const record = { id: index + 1 };
    headers.forEach((header, i) => {
      if (!header || setting.hide.includes(header)) return;
      if (header === 'log_id' || header === 'match_id') return; // 줄 번호 id로 충분함
      if (USER_COLUMNS[header]) {
        if (resource !== 'users') record[USER_COLUMNS[header]] = numbers[String(row[i])] || null;
        return;
      }
      record[camel_(header.replace(/_json$/, ''))] = /_json$/.test(header) ? parse_(row[i]) : plain_(row[i]);
    });
    return record;
  });
}

function plain_(value) {
  return value instanceof Date ? Utilities.formatDate(value, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss') : value;
}

function parse_(text) {
  if (!text) return null;
  try {
    const value = JSON.parse(text);
    if (value && value.duel) delete value.duel; // 전투 승부처의 정답이 들어 있음
    return value;
  } catch (error) {
    return null;
  }
}

function camel_(name) {
  return name.replace(/_([a-z])/g, (all, letter) => letter.toUpperCase());
}

function json_(data) {
  return ContentService.createTextOutput(JSON.stringify(data, null, 2)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- 화면 ---------- */

function link_(query) {
  return escape_(ScriptApp.getService().getUrl() + query);
}

function escape_(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function homeHtml_() {
  const cards = Object.keys(RESOURCES).map((key) => {
    const one = RESOURCES[key];
    const count = Math.max(0, sheetValues_(one.sheet).length - 1);
    return '<a class="card" href="' + link_('?view=' + key) + '"><b>/' + key + '</b><span class="count">' + count + '개</span>'
      + '<strong>' + one.title + '</strong><small>' + one.info + '</small></a>';
  }).join('');
  const routes = [
    ['?resource=users', '유저 전체'], ['?resource=users&id=1', '1번 유저'],
    ['?resource=characters&userId=1', '1번 유저의 캐릭터'], ['?resource=pvpLogs&_limit=5', '최근 아레나 기록 5개'],
  ].map((one) => '<li><code>GET</code><a href="' + link_(one[0]) + '">' + escape_(one[0]) + '</a><small>' + one[1] + '</small></li>').join('');
  return '<h1>텍스트 RPG 시트 API</h1><p>구글 시트에 저장된 게임 데이터를 JSON으로 보는 곳입니다. 읽기만 할 수 있습니다.</p>'
    + '<h2>자료</h2><div class="cards">' + cards + '</div><h2>주소 예시</h2><ul>' + routes + '</ul>'
    + '<p class="note">이메일, 구글 계정 번호, 알림 열쇠는 내보내지 않습니다. userId는 시트의 줄 순서입니다.</p>';
}

function viewHtml_(key, query) {
  const rows = find_(Object.assign({}, query, { resource: key }));
  const tabs = Object.keys(RESOURCES).map((one) => '<a class="tab' + (one === key ? ' on' : '') + '" href="' + link_('?view=' + one) + '">' + one + '</a>').join('');
  const text = escape_(JSON.stringify(rows, null, 2))
    .replace(/&quot;([^&\n]*?)&quot;(?=: )/g, '<i class="k">&quot;$1&quot;</i>')
    .replace(/: (-?\d[\d.]*|true|false|null)(?=,?\n)/g, ': <i class="n">$1</i>');
  return '<p><a href="' + link_('') + '">← 처음으로</a></p><h1>/' + key + ' <small>' + RESOURCES[key].title + '</small></h1><nav>' + tabs + '</nav>'
    + '<p>' + (Array.isArray(rows) ? '최근 것부터 ' + rows.length + '개' : '1개') + ' · <a href="' + link_('?resource=' + key) + '">JSON 원본 열기</a></p><pre>' + text + '</pre>';
}

function page_(body) {
  const css = 'body{margin:0;background:#0d1526;color:#f6efdd;font:16px/1.6 "Malgun Gothic","Apple SD Gothic Neo",sans-serif}main{max-width:960px;margin:auto;padding:32px 16px}'
    + 'h1{color:#edbb4f;margin:0 0 8px}h1 small{color:#a9b8ce;font-size:18px}h2{margin:32px 0 12px;font-size:20px}a{color:#8fb4ff}p{color:#a9b8ce}'
    + '.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:14px}.card{display:block;padding:16px;border-radius:12px;background:#1a2840;border:1px solid #2b3d5c;color:inherit;text-decoration:none}'
    + '.card:hover{border-color:#edbb4f}.card b{color:#edbb4f}.card .count{float:right;color:#4fb273}.card strong,.card small{display:block}.card small{color:#a9b8ce}'
    + 'ul{list-style:none;padding:0}li{padding:10px 0;border-bottom:1px solid #2b3d5c}li code{color:#4fb273;margin-right:12px}li small{color:#a9b8ce;margin-left:12px}'
    + '.tab{display:inline-block;margin:0 8px 8px 0;padding:6px 14px;border-radius:8px;background:#1a2840;text-decoration:none}.tab.on{background:#edbb4f;color:#0d1526}'
    + 'pre{background:#08101f;border:1px solid #2b3d5c;border-radius:12px;padding:18px;overflow:auto;font:14px/1.6 Consolas,"D2Coding",monospace}i{font-style:normal}.k{color:#edbb4f}.n{color:#4fb273}.note{font-size:14px}';
  return HtmlService.createHtmlOutput('<!DOCTYPE html><base target="_top"><style>' + css + '</style><main>' + body + '</main>')
    .setTitle('텍스트 RPG 시트 API').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ---------- 편집기에서 직접 실행 ---------- */

/** 배포하기 전에 실행. 처음에는 권한 승인이 필요합니다. */
function testApi() {
  const result = {};
  Object.keys(RESOURCES).forEach((key) => { result[key] = read_(key).length; });
  const text = JSON.stringify(Object.keys(RESOURCES).map((key) => read_(key)));
  const emails = sheetValues_('Users').slice(1).map((row) => String(row[sheetValues_('Users')[0].indexOf('email')])).filter((one) => one.includes('@'));
  const ids = sheetValues_('Users').slice(1).map((row) => String(row[0])).filter((one) => one.length > 12);
  const safe = !emails.concat(ids).some((one) => text.includes(one));
  console.log((safe && result.users > 0 ? '통과: ' : '실패: ') + JSON.stringify(result) + (safe ? ' 개인정보 없음' : ' 개인정보가 섞여 있음'));
}
