/**
 * 유저와 캐릭터 읽기·쓰기 (기획서 v3.1, 4.5 / 5 / 6.4)
 */

const START = { maxHp: 100, stamina: 100, atk: 24, def: 10, gold: 100, rating: 1000, potions: 2 };
const ARENA_LIMIT_PER_DAY = 5;

const MAP_NAMES = {
  grassland: '초원 길목', moss_forest: '이끼 숲', rocky_ridge: '바람 바위산', ancient_gate: '고대 석문',
  frost_lake: '서리 호수', ember_canyon: '불꽃 협곡', sky_ruins: '하늘 성터',
};

const ITEMS = {
  w1: { name: '청동검', kind: 'weapon', value: 4, price: 120 },
  w2: { name: '강철검', kind: 'weapon', value: 9, price: 300 },
  w3: { name: '참마검', kind: 'weapon', value: 16, price: 700 },
  a1: { name: '가죽 갑옷', kind: 'armor', value: 4, price: 100 },
  a2: { name: '철갑옷', kind: 'armor', value: 9, price: 280 },
  a3: { name: '두정갑', kind: 'armor', value: 16, price: 650 },
};
/** 처음부터 입고 있는 장비. 팔지는 않고 강화만 됩니다. 시트의 weapon_id, armor_id가 비어 있으면 이것 */
const BASE_GEAR = {
  w0: { name: '낡은 검', kind: 'weapon', value: 0 },
  a0: { name: '누비옷', kind: 'armor', value: 0 },
};
/** 장비 강화. rates[n]: +n에서 +n+1이 될 확률. 실패하면 골드만 사라집니다. */
const UPGRADE = { value: 2, price: 100, priceUp: 80, rates: [1, 1, 1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3] };

/** 'w3+2' → 참마검 +2. 시트의 weapon_id, armor_id에 단계까지 함께 저장합니다. */
function gear_(id, kind) {
  const parts = String(id || (kind === 'weapon' ? 'w0' : 'a0')).split('+');
  const item = ITEMS[parts[0]] || BASE_GEAR[parts[0]];
  if (!item) return gear_('', kind); // 없어진 장비
  const plus = Number(parts[1]) || 0;
  return { id: parts[0], plus: plus, base: item, value: item.value + plus * UPGRADE.value, name: item.name + (plus ? ' +' + plus : '') };
}

const QUESTS = {
  q_001: { title: '탐색 1회', goal: 1, rewardGold: 20 },
  q_002: { title: '일반 전투 1승', goal: 1, rewardGold: 30 },
  q_003: { title: '아레나 1회 도전', goal: 1, rewardGold: 50 },
  q_004: { title: '취침해 다음 날 맞이하기', goal: 1, rewardGold: 50 },
  r_001: { title: '반복 의뢰: 탐색 3회', goal: 3, rewardGold: 40 },
  r_002: { title: '반복 의뢰: 일반 전투 2승', goal: 2, rewardGold: 60 },
  r_003: { title: '반복 의뢰: 사건 2번 겪기', goal: 2, rewardGold: 60 },
  r_004: { title: '반복 의뢰: 연속 탐험 5회', goal: 1, rewardGold: 70 },
  r_005: { title: '반복 의뢰: 강한 몬스터 1마리', goal: 1, rewardGold: 90 },
  r_006: { title: '반복 의뢰: 완벽한 대응 2번', goal: 2, rewardGold: 80 },
};

/* ---------- 액션 ---------- */

/** profile: { userId, email, name } */
function login_(profile, isStart) {
  const userId = profile.userId;
  let player = readPlayer_(userId);
  let isNew = false;
  if (!player) {
    withLock_(() => {
      isNew = createPlayer_(profile);
    });
    player = readPlayer_(userId);
  }
  if (isStart && player.character.scene !== 'town') player = moveToTown_(userId);
  return Object.assign({ isNew: isNew }, playerView_(player));
}

/** 게임을 새로 켜면 마을에서 시작합니다. HP, 기력, 날짜는 그대로입니다. */
function moveToTown_(userId) {
  return withLock_(() => {
    const player = readPlayer_(userId);
    player.character.scene = 'town';
    player.character.encounter_json = '';
    player.character.updated_at = now_();
    updateRecord_('Characters', player.character);
    return player;
  });
}

function setNickname_(userId, value) {
  const nickname = String(value === undefined || value === null ? '' : value).trim().normalize('NFC');
  if (!/^[가-힣A-Za-z0-9]{2,10}$/.test(nickname)) {
    throw gameError_('INVALID_NICKNAME', '닉네임은 한글·영문·숫자 2~10자로 입력해 주세요.');
  }
  return withLock_(() => {
    const player = readPlayer_(userId);
    if (!player) throw gameError_('LOGIN_REQUIRED', '먼저 로그인해 주세요.');
    if (player.user.nickname) throw gameError_('NICKNAME_ALREADY_SET', '닉네임은 한 번만 정할 수 있습니다.');

    const taken = readAll_('Users').some((user) => user.nickname.toLowerCase() === nickname.toLowerCase());
    if (taken) throw gameError_('NICKNAME_TAKEN', '이미 사용 중인 닉네임입니다.');

    player.user.nickname = nickname;
    player.user.updated_at = now_();
    updateRecord_('Users', player.user);
    return playerView_(player);
  });
}

/* ---------- 유저 ---------- */

function readPlayer_(userId) {
  const users = readAll_('Users');
  const characters = readAll_('Characters');
  const user = users.find((row) => row.user_id === userId);
  const character = characters.find((row) => row.user_id === userId);
  // users, characters는 아레나에서 상대를 찾을 때 다시 읽지 않으려고 함께 돌려줍니다.
  return user && character ? { user: user, character: character, users: users, characters: characters } : null;
}

/** 새로 만들었으면 true. 한쪽 시트에만 있으면 없는 쪽만 채웁니다. */
function createPlayer_(profile) {
  const userId = profile.userId;
  const time = now_();
  const hasUser = readAll_('Users').some((row) => row.user_id === userId);
  const hasCharacter = readAll_('Characters').some((row) => row.user_id === userId);

  if (!hasUser) {
    insertRecord_('Users', Object.assign(newUser_(profile), { created_at: time, updated_at: time }));
  }
  if (!hasCharacter) {
    insertRecord_('Characters', Object.assign(newCharacter_(profile), { updated_at: time }));
  }
  return !hasUser;
}

function newUser_(profile) {
  return {
    user_id: profile.userId, email: profile.email, name: profile.name, nickname: '',
    rating: START.rating, gold: START.gold, arena_date: '', arena_count: 0,
  };
}

function newCharacter_(profile) {
  const character = {
    user_id: profile.userId, day: 1, scene: 'town', map_id: 'grassland', encounter_json: '', level: 1, exp: 0,
    hp: START.maxHp, max_hp: START.maxHp, stamina: START.stamina, max_stamina: START.stamina,
    atk: START.atk, def: START.def, stat_points: 0, weapon_id: '', armor_id: '',
    potions: START.potions, materials: 0, meals: 0, skills_json: JSON.stringify(['ilseom']), rest_used: false,
    dungeon_floor: 0, dungeon_used: false, quest_id: 'q_001', quest_progress: 0,
  };
  character.defense_deck_json = JSON.stringify(defenseDeck_(character));
  return character;
}

/** 장비를 더한 능력치. 시트의 atk, def에는 장비를 뺀 값이 들어 있습니다. */
function totalStats_(character) {
  return { atk: character.atk + gear_(character.weapon_id, 'weapon').value, def: character.def + gear_(character.armor_id, 'armor').value };
}

function defenseDeck_(character) {
  const total = totalStats_(character);
  return {
    level: character.level, maxHp: character.max_hp, atk: total.atk, def: total.def,
    weaponId: character.weapon_id, armorId: character.armor_id, skills: JSON.parse(character.skills_json),
  };
}

/** 화면에 보낼 현재 상태. 이메일과 user_id는 보내지 않습니다. */
function playerView_(player) {
  const user = player.user;
  const c = player.character;
  const total = totalStats_(c);
  const quest = QUESTS[c.quest_id];
  const enemy = readTrip_(c).enemy;
  return {
    scene: c.scene,
    encounter: enemy && { name: enemy.name, level: enemy.level, maxHp: enemy.maxHp, art: enemy.art, elite: enemy.elite },
    currentQuest: {
      id: c.quest_id, title: quest.title, progress: c.quest_progress, goal: quest.goal, rewardGold: quest.rewardGold,
    },
    nextState: {
      nickname: user.nickname, day: c.day, location: ['town', 'map', 'shop', 'arena'].includes(c.scene) ? '산마을' : MAP_NAMES[c.map_id], mapId: c.map_id,
      level: c.level, exp: c.exp, expToNext: c.level * 50, atk: total.atk, def: total.def, statPoints: c.stat_points,
      potions: c.potions, meals: c.meals, materials: c.materials,
      weapon: gear_(c.weapon_id, 'weapon').name,
      armor: gear_(c.armor_id, 'armor').name,
      armored: gear_(c.armor_id, 'armor').id !== 'a0',
      hp: c.hp, maxHp: c.max_hp, stamina: c.stamina, maxStamina: c.max_stamina,
      gold: user.gold, rating: user.rating, arenaLeft: arenaLeft_(user),
    },
    nextActions: user.nickname ? nextActions_(c, user.gold) : [],
    event: user.nickname ? eventView_(c) : null, // 사건 창 (없으면 null)
    shop: c.scene === 'shop' ? shopList_(c, user.gold) : [],
    market: c.scene === 'shop' ? marketList_(c, user.gold) : [], // 장터의 상점 탭
    smith: c.scene === 'shop' ? smithList_(c, user.gold) : [], // 장터의 대장간 탭
    smithTalk: c.scene === 'shop' ? pick_(TEXTS.market.smith) : '', // 대장간 탭을 열 때의 말
    arena: c.scene === 'arena' ? arenaView_(player) : null,
    maps: c.scene === 'map' ? mapList_(c) : [],
  };
}

/* ---------- 시트 ---------- */

const openedSheets = {}; // 요청 1번 안에서만 유지됨

function getSheet_(name) {
  if (openedSheets[name]) return openedSheets[name];
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) throw new Error(name + ' 시트가 없습니다. setupSheets를 실행해 주세요.');
  openedSheets[name] = sheet;
  return sheet;
}

/** 시트의 모든 줄을 { 열 이름: 값 } 목록으로 읽음. row_는 시트의 줄 번호 */
function readAll_(name) {
  const headers = SHEETS[name];
  return getSheet_(name).getDataRange().getValues().slice(1).map((values, index) => {
    const record = { row_: index + 2 };
    headers.forEach((header, i) => {
      if (NUMBER_COLUMNS.includes(header)) record[header] = Number(values[i]) || 0;
      else if (BOOLEAN_COLUMNS.includes(header)) record[header] = values[i] === true;
      else record[header] = String(values[i]);
    });
    return record;
  });
}

function toRow_(name, record) {
  return SHEETS[name].map((header) => (record[header] === undefined ? '' : record[header]));
}

/** 반드시 withLock_ 안에서 사용 */
function insertRecord_(name, record) {
  const sheet = getSheet_(name);
  const row = sheet.getLastRow() + 1;
  if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 100); // 위 줄의 서식을 이어받음
  sheet.getRange(row, 1, 1, SHEETS[name].length).setValues([toRow_(name, record)]);
}

/** 읽어 온 줄을 통째로 바꿈. 반드시 같은 withLock_ 안에서 읽은 record를 사용 */
function updateRecord_(name, record) {
  if (!record.row_) throw new Error(name + '에서 읽어 온 줄이 아닙니다.');
  getSheet_(name).getRange(record.row_, 1, 1, SHEETS[name].length).setValues([toRow_(name, record)]);
}

function now_() {
  return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
}

function today_() {
  return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
}

/* ---------- 편집기에서 직접 실행 ---------- */

/** 저장과 읽기를 시험하고, 시험에 쓴 줄은 지웁니다. */
function testPlayers() {
  const id = 'u_selftest';
  const profile = { userId: id, email: 'test@example.com', name: '시험' };
  const codeOf = (work) => {
    try {
      work();
      return 'OK';
    } catch (error) {
      return error.gameCode || error.message;
    }
  };
  deletePlayer_(id);
  try {
    const first = login_(profile);
    const second = login_(profile);
    const results = {
      새유저: first.isNew && first.nextState.gold === 100 && first.nextState.nickname === '',
      다시읽기: !second.isNew && second.nextState.hp === 100,
      짧은이름: codeOf(() => setNickname_(id, '가')) === 'INVALID_NICKNAME',
      봇이름: codeOf(() => setNickname_(id, '백전노장')) === 'NICKNAME_TAKEN',
      저장: codeOf(() => setNickname_(id, '자동시험용')) === 'OK' && login_(profile).nextState.nickname === '자동시험용',
      두번저장: codeOf(() => setNickname_(id, '다른이름')) === 'NICKNAME_ALREADY_SET',
    };
    const passed = Object.values(results).every(Boolean);
    console.log((passed ? '통과: ' : '실패: ') + JSON.stringify(results));
  } finally {
    deletePlayer_(id);
  }
}

/** 로그인을 붙이기 전에 쓰던 시험용 유저(u_test)를 지움 */
function resetTestUser() {
  deletePlayer_('u_test');
  console.log('시험용 유저를 지웠습니다.');
}

function deletePlayer_(userId) {
  withLock_(() => {
    ['Users', 'Characters'].forEach((name) => {
      const index = readAll_(name).findIndex((row) => row.user_id === userId);
      if (index >= 0) getSheet_(name).deleteRow(index + 2);
    });
  });
}
