/**
 * 텍스트 RPG 시트 만들기 (기획서 v3.1, 5번)
 * 사용법: 새 구글 시트 > 확장 프로그램 > Apps Script > 이 코드를 붙여넣고 setupSheets 실행
 * 여러 번 실행해도 이미 저장된 데이터는 지우지 않습니다.
 */

// 숫자로 계산할 열. 여기에 없는 열은 모두 '일반 텍스트' 서식이 됩니다.
const NUMBER_COLUMNS = [
  'rating', 'gold', 'arena_count', 'day', 'level', 'exp', 'hp', 'max_hp', 'stamina', 'max_stamina',
  'atk', 'def', 'stat_points', 'potions', 'materials', 'meals', 'dungeon_floor', 'quest_progress',
  'attacker_rating_delta', 'defender_rating_delta',
];
// TRUE / FALSE 열
const BOOLEAN_COLUMNS = ['rest_used', 'dungeon_used'];

const SHEETS = {
  Users: ['user_id', 'email', 'name', 'nickname', 'rating', 'gold', 'arena_date', 'arena_count', 'created_at', 'updated_at'],
  Characters: ['user_id', 'day', 'scene', 'map_id', 'encounter_json', 'level', 'exp', 'hp', 'max_hp', 'stamina', 'max_stamina',
    'atk', 'def', 'stat_points', 'weapon_id', 'armor_id', 'potions', 'materials', 'meals', 'skills_json', 'rest_used',
    'dungeon_floor', 'dungeon_used', 'quest_id', 'quest_progress', 'defense_deck_json', 'updated_at'],
  ActionLogs: ['log_id', 'user_id', 'day', 'action', 'result_json', 'ai_summary', 'created_at'],
  PvpLogs: ['match_id', 'day', 'attacker_id', 'defender_id', 'winner_id', 'attacker_rating_delta', 'defender_rating_delta',
    'battle_log_json', 'ai_summary', 'created_at'],
};

const BOTS = [
  { id: 'bot_001', name: '허수아비 무사', level: 1, hp: 85, atk: 20, def: 8, rating: 960 },
  { id: 'bot_002', name: '떠돌이 검객', level: 1, hp: 95, atk: 23, def: 10, rating: 1010 },
  { id: 'bot_003', name: '백전노장', level: 3, hp: 120, atk: 29, def: 14, rating: 1080 },
];

function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('구글 시트의 [확장 프로그램 > Apps Script]에서 연 다음 실행해 주세요.');
  ss.setSpreadsheetTimeZone('Asia/Seoul');

  Object.keys(SHEETS).forEach((name) => prepareSheet_(ss, name, SHEETS[name]));
  const added = addBots_(ss);
  removeEmptyDefaultSheet_(ss);
  SpreadsheetApp.flush();
  console.log('완료: 시트 ' + Object.keys(SHEETS).length + '개 준비, 봇 ' + added + '명 추가');
}

function prepareSheet_(ss, name, headers) {
  const sheet = ss.getSheetByName(name) || ss.insertSheet(name);

  if (sheet.getLastRow() > 0) {
    const current = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), headers.length)).getValues()[0]
      .map(String).filter((v) => v !== '');
    if (current.join() !== headers.join()) {
      throw new Error(name + ' 시트의 열 이름이 기획서와 다릅니다. 데이터를 확인한 뒤 직접 고쳐 주세요.');
    }
  }
  if (sheet.getMaxColumns() < headers.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
  }

  // 값을 쓰기 전에 서식을 먼저 정해야 긴 숫자나 날짜가 바뀌지 않습니다.
  headers.forEach((header, i) => {
    let format = '@'; // 일반 텍스트
    if (NUMBER_COLUMNS.includes(header)) format = '0';
    if (BOOLEAN_COLUMNS.includes(header)) format = 'General';
    sheet.getRange(1, i + 1, sheet.getMaxRows(), 1).setNumberFormat(format);
  });
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#d9ead3');
  sheet.setFrozenRows(1);
}

function addBots_(ss) {
  const now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  const skills = ['ilseom'];
  let added = 0;
  BOTS.forEach((bot) => {
    const isNewUser = addRowIfMissing_(ss, 'Users', {
      user_id: bot.id, nickname: bot.name, rating: bot.rating, gold: 0, arena_count: 0, created_at: now, updated_at: now,
    });
    addRowIfMissing_(ss, 'Characters', {
      user_id: bot.id, day: 1, scene: 'town', map_id: 'grassland', level: bot.level, exp: 0,
      hp: bot.hp, max_hp: bot.hp, stamina: 100, max_stamina: 100, atk: bot.atk, def: bot.def, stat_points: 0,
      potions: 0, materials: 0, meals: 0, skills_json: JSON.stringify(skills), rest_used: false,
      dungeon_floor: 0, dungeon_used: false, quest_progress: 0,
      defense_deck_json: JSON.stringify({
        level: bot.level, maxHp: bot.hp, atk: bot.atk, def: bot.def, weaponId: '', armorId: '', skills: skills,
      }),
      updated_at: now,
    });
    if (isNewUser) added++;
  });
  return added;
}

function addRowIfMissing_(ss, sheetName, record) {
  const sheet = ss.getSheetByName(sheetName);
  const headers = SHEETS[sheetName];
  const lastRow = sheet.getLastRow();
  const ids = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, 1).getValues().map((r) => String(r[0])) : [];
  if (ids.includes(record.user_id)) return false;
  const row = headers.map((h) => (record[h] === undefined ? '' : record[h]));
  sheet.getRange(lastRow + 1, 1, 1, headers.length).setValues([row]);
  return true;
}

function removeEmptyDefaultSheet_(ss) {
  ['시트1', 'Sheet1'].forEach((name) => {
    const sheet = ss.getSheetByName(name);
    if (sheet && sheet.getLastRow() === 0) ss.deleteSheet(sheet);
  });
}

/** 확인용: 21자리 숫자가 들어간 ID가 그대로 저장되는지 검사하고, 시험 행은 지웁니다. */
function checkSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Users');
  const id = 'u_123456789012345678901';
  const date = '2026-12-23';
  const row = sheet.getLastRow() + 1;
  const dateColumn = SHEETS.Users.indexOf('arena_date') + 1;
  let ok = false;
  try {
    sheet.getRange(row, 1).setValue(id);
    sheet.getRange(row, dateColumn).setValue(date);
    SpreadsheetApp.flush();
    ok = sheet.getRange(row, 1).getValue() === id && sheet.getRange(row, dateColumn).getValue() === date;
  } finally {
    sheet.getRange(row, 1, 1, SHEETS.Users.length).clearContent();
  }
  const bots = sheet.getRange(2, 1, Math.max(sheet.getLastRow() - 1, 1), 1).getValues()
    .filter((r) => String(r[0]).startsWith('bot_')).length;
  console.log((ok ? '통과' : '실패') + ': ID·날짜 저장 / 봇 ' + bots + '명');
}
