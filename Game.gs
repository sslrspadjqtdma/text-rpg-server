/**
 * 마을, 모험, 탐색, 전투 (기획서 v3.1, 4번)
 */

// false로 바꾸면 아레나 버튼과 아레나 퀘스트가 사라집니다.
const ARENA_OPEN = true;

const MONSTERS = [
  { name: '검은늑대', art: 'wolf', hp: 60, atk: 15, def: 6, exp: 20 },
  { name: '숲도깨비', art: 'imp', hp: 72, atk: 13, def: 8, exp: 25 },
];
const MONSTER_GROWTH = { hp: 7, atk: 3, def: 1, exp: 5 };

/**
 * 모험 지역 (기획서 4.9). open: 마을에서 고를 수 있는 레벨(3 낮을 때부터 탐색으로 발견 가능).
 * level: 내 레벨에 더하는 몬스터 레벨, max: 그 지역 몬스터의 최고 레벨. 나보다 낮은 지역은 쉬워지고 보상도 그대로입니다. chance는 탐색 확률이고 남는 확률은 물약입니다. event: 선택형 사건
 * boss: 지역 보스 (규칙은 Events.gs의 BOSS), gold: 전투 승리 골드, imp: 숲도깨비가 나올 비율, next: 새로 발견할 수 있는 지역과 비율, names: 지역 전용 몬스터 이름
 */
const MAPS = {
  grassland: {
    boss: { name: '늑대왕', art: 'wolf' },
    open: 1,
    chance: { monster: 0.42, event: 0.22, newMap: 0.1, gold: 0.17 }, level: 0, max: 7, gold: 30, imp: 0.5, elite: 0.15,
    next: { moss_forest: 0.5, rocky_ridge: 0.5 },
  },
  moss_forest: {
    boss: { name: '이끼 두목', art: 'imp' },
    open: 3,
    chance: { monster: 0.42, event: 0.22, newMap: 0.1, gold: 0.15 }, level: 1, max: 11, gold: 35, imp: 0.7, elite: 0.15,
    next: { ancient_gate: 0.4, rocky_ridge: 0.6 },
    found: '안개 사이로 이끼 낀 오솔길이 나타났습니다.',
  },
  rocky_ridge: {
    boss: { name: '바위 송곳니', art: 'wolf' },
    open: 5,
    chance: { monster: 0.48, event: 0.22, newMap: 0.12, gold: 0.1 }, level: 2, max: 15, gold: 45, imp: 0.35, elite: 0.22,
    next: { ancient_gate: 0.4, moss_forest: 0.6 },
    found: '거센 바람이 부는 바위 능선에 올라섰습니다.',
  },
  ancient_gate: {
    boss: { name: '석문지기', art: 'imp' },
    open: 8,
    chance: { monster: 0.5, event: 0.24, newMap: 0.08, gold: 0.1 }, level: 4, max: 19, gold: 60, imp: 0.5, elite: 0.3,
    next: { frost_lake: 1 },
    found: '무너진 돌기둥 너머로 거대한 석문이 보입니다.',
  },
  frost_lake: {
    boss: { name: '서리 어금니', art: 'wolf' },
    open: 11,
    chance: { monster: 0.5, event: 0.24, newMap: 0.08, gold: 0.1 }, level: 5, max: 26, gold: 80, imp: 0.4, elite: 0.28,
    next: { ember_canyon: 1 }, names: { wolf: '서리늑대', imp: '얼음도깨비' },
    found: '얼어붙은 호수가 하늘을 비추고 있습니다.',
  },
  ember_canyon: {
    boss: { name: '불꽃 대장', art: 'imp' },
    open: 15,
    chance: { monster: 0.52, event: 0.24, newMap: 0.08, gold: 0.08 }, level: 7, max: 36, gold: 110, imp: 0.6, elite: 0.28,
    next: { sky_ruins: 1 }, names: { wolf: '불꽃늑대', imp: '화염도깨비' },
    found: '갈라진 땅 틈으로 붉은 빛이 솟구칩니다.',
  },
  sky_ruins: {
    boss: { name: '천둥 갈기', art: 'wolf' },
    open: 20,
    chance: { monster: 0.54, event: 0.26, newMap: 0, gold: 0.1 }, level: 9, max: 999, gold: 150, imp: 0.5, elite: 0.3,
    next: {}, names: { wolf: '번개늑대', imp: '구름도깨비' },
    found: '구름 위로 부서진 성이 떠 있습니다.',
  },
};

const RULES = {
  exploreGold: [10, 25],
  exploreExp: 10,
  elite: { stat: 1.5, reward: 2 }, // 나올 확률은 MAPS에 있습니다.
  fleeRate: 0.7,
  damageRandom: 0.2, // ±20%
  skillRate: 1.5,
  maxTurns: 20,
  potionHeal: 50,
  maxPotions: 9,
  potionPrice: 30,
  restStamina: 50,
  levelUp: { maxHp: 5, atk: 2, points: 3 },
  statPerPoint: { atk: 2, def: 2, maxHp: 10 },
};

// 상황마다 할 수 있는 행동. 던전은 만들 때 추가합니다.
const SCENE_ACTIONS = {
  town: ARENA_OPEN ? ['adventure', 'shop', 'arena', 'sleep'] : ['adventure', 'shop', 'sleep'],
  map: Object.keys(MAPS).map((id) => 'go_' + id).concat('town'), // 떠날 지역 고르기
  shop: ['town'], // 물건은 shop 목록에서 골라 buy로 삽니다.
  arena: ['town'], // 상대는 arena 목록에서 골라 pvp_battle로 도전합니다.
  adventure: ['explore', 'boss', 'rest', 'potion', 'town'],
  encounter: ['battle', 'flee', 'potion'],
};
const ACTION_INFO = {
  adventure: { label: '모험', hint: '마을 밖으로', cost: 0 },
  shop: { label: '장터', hint: '상점·대장간', cost: 0 },
  arena: { label: '아레나', hint: '모험가 대결', cost: 0 },
  sleep: { label: '취침', hint: '다음 날로', cost: 0 },
  explore: { label: '탐색', hint: '기력 -10', cost: 10 },
  rest: { label: '휴식', hint: '기력 +50', cost: 0 },
  potion: { label: '물약 사용', hint: 'HP +50', cost: 0 },
  town: { label: '마을로', hint: '돌아가기', cost: 0 },
  boss: { label: '보스', hint: '하루 1번', cost: 0 },
  battle: { label: '전투', hint: '기력 -10', cost: 10 },
  flee: { label: '도망가기', hint: '성공 70%', cost: 0 },
};
Object.keys(MAPS).forEach((id) => { // 이름은 다른 파일(MAP_NAMES)에 있어 nextActions_에서 붙임
  ACTION_INFO['go_' + id] = { label: id, hint: '승리 ' + MAPS[id].gold + 'G', cost: 0 };
});
const CHOICE_LIST = ['choice_1', 'choice_2', 'choice_3']; // 사건의 선택지 (Events.gs)
const GAME_ACTIONS = Object.keys(ACTION_INFO).concat('stat_up', 'buy', 'pvp_battle', CHOICE_LIST);

// 같은 문장이 반복되지 않도록 여러 개 중에서 고릅니다. 자유롭게 늘려도 됩니다.
const TEXTS = {
  enter: {
    grassland: ['풀잎에 이슬이 맺혀 있습니다.', '바람이 등을 밀어 줍니다.', '멀리서 새소리가 들립니다.'],
    moss_forest: ['발밑이 폭신하고 축축합니다.', '반딧불이 길을 비춥니다.', '나무들이 속삭이는 듯합니다.'],
    rocky_ridge: ['찬 바람이 뺨을 때립니다.', '돌이 발밑에서 굴러떨어집니다.', '구름이 발아래로 흐릅니다.'],
    ancient_gate: ['푸른 빛이 고요히 일렁입니다.', '오래된 기운이 느껴집니다.', '발소리가 길게 울립니다.'],
    frost_lake: ['숨이 하얗게 얼어붙습니다.', '얼음 밑에서 무언가 지나갑니다.', '발밑의 얼음이 낮게 웁니다.'],
    ember_canyon: ['뜨거운 바람이 얼굴을 덮칩니다.', '재가 눈처럼 흩날립니다.', '바위 틈에서 불씨가 튑니다.'],
    sky_ruins: ['구름이 발목을 스칩니다.', '멀리서 천둥이 울립니다.', '부서진 종이 바람에 흔들립니다.'],
  },
  market: { // 장터: 풍경 한 줄 + 사람의 말 한 줄
    scene: [
      '장터가 사람들로 북적입니다.', '엿장수의 가위 소리가 장터에 울립니다.', '국밥 솥에서 하얀 김이 피어오릅니다.', '갓 구운 떡 냄새가 코끝을 간질입니다.',
      '아이들이 좌판 사이를 뛰어다닙니다.', '줄타기 광대에게 구경꾼이 몰려 있습니다.', '비단 장수가 고운 천을 펼쳐 보입니다.', '대장간에서 망치 소리가 울려 퍼집니다.',
      '흥정하는 목소리가 여기저기서 들립니다.', '봇짐을 진 상인들이 길게 줄지어 들어옵니다.', '처마 끝 등불이 바람에 흔들립니다.', '좌판 아래에서 고양이가 하품을 합니다.',
    ],
    talk: [
      '"어서 오시오! 좋은 물건이 들어왔소."', '"오늘도 무사히 돌아왔구려."', '"구경은 공짜요, 천천히 보시오!"', '"산 너머 소식은 좀 들었소?"',
      '"요즘 산길이 험하다던데 몸조심하시오."', '"단골이니 특별히 좋은 걸로 보여 드리지."', '"무기는 아끼지 말고 갈고닦아야 하는 법이오."', '"어제는 하늘 성터를 봤다는 이가 다녀갔소."',
      '"늑대가 발을 헛디디면 그때가 기회라오!"', '"도깨비가 방망이를 높이 들거든 얼른 피하시오."',
    ],
    potion: ['"물약이 다 떨어졌구려. 하나 챙겨 가시오."', '"물약도 없이 산에 가려고? 큰일 나오!"'],
    bare: ['"그 낡은 검으로 산에 간다고? 무기부터 보시오."', '"검이 영 부실하구려. 이리 와서 골라 보시오."'],
    rich: ['"주머니가 두둑해 보이는구려! 이쪽으로 오시오."', '"돈꿰미 소리가 여기까지 들리는구려!"'],
    buyPotion: ['"상처엔 이만한 게 없소."', '"식기 전에 마시면 더 좋소."', '"깨지지 않게 조심하시오."', '"덤으로 엿 하나 드리리다."'],
    buyGear: ['"임자를 제대로 만났구려!"', '"아주 잘 어울리오!"', '"그걸 알아보다니 눈썰미가 좋소."', '"오래오래 함께하시오."'],
    smith: [
      '"불은 이미 달궈 놨소. 무얼 두드려 드릴까?"', '"쇠는 거짓말을 하지 않는 법이지."', '화덕의 열기가 얼굴에 훅 끼칩니다.', '"세 번까지는 내 이름을 걸고 성공시켜 주겠소."',
      '"망가질 걱정은 마시오. 돈만 좀 날릴 뿐이지!"', '"새 장비로 바꿔도 두드린 솜씨는 그대로 옮겨 드리리다."', '대장장이가 집게로 붉은 쇳덩이를 뒤집습니다.', '"좋은 칼은 산에서 목숨을 구해 준다오."',
    ],
    success: [
      '대장장이가 땀을 닦으며 웃습니다.', '불꽃이 튀며 쇠가 푸르게 빛납니다.', '"어떻소, 몸에 착 감기지 않소?"', '마지막 망치질에 맑은 소리가 울립니다.',
      '"내 평생 손꼽을 만한 솜씨요!"', '구경꾼들이 탄성을 지릅니다.', '차가운 물에 담그자 하얀 김이 솟습니다.', '"이제 웬만한 놈은 겁낼 것 없소."',
    ],
    successBase: ['"낡았어도 주인을 잘 만나면 보물이 되지."', '묵은 때가 벗겨지고 새것처럼 반짝입니다.', '"손때 묻은 물건은 함부로 버리는 게 아니라오."', '오랜 친구가 다시 태어난 듯합니다.'],
    fail: ['대장장이가 머리를 긁적입니다.', '"허허, 쇠가 말을 듣지 않는구려."', '"불이 약했나. 다시 한번 해 봅시다."', '불씨만 튀고 쇠는 그대로입니다.',
      '"오늘은 쇠의 기분이 별로인가 보오."', '망치가 빗나가 대장장이가 헛기침을 합니다.', '"이런 날도 있는 법이지. 허허."', '화덕의 불이 푹 꺼져 버렸습니다.'],
    leave: ['장터를 나왔습니다.', '"또 들르시오!" 인사를 뒤로하고 장터를 나왔습니다.', '북적이는 장터를 빠져나왔습니다.', '떡 하나를 입에 물고 장터를 나왔습니다.'],
  },
  home: [
    '산마을로 돌아왔습니다. 굴뚝마다 저녁 연기가 오릅니다.', '아이들이 달려와 모험 이야기를 조릅니다.',
    '대장간의 망치 소리가 반겨 줍니다.', '마을 어귀의 등불이 하나둘 켜집니다.', '구수한 밥 냄새에 긴장이 풀립니다.',
  ],
  rest: ['나무 그늘에 앉아 숨을 골랐습니다.', '바위에 기대 하늘을 바라봤습니다.', '모닥불을 피우고 손을 녹였습니다.', '주먹밥을 꺼내 허기를 달랬습니다.'],
  morning: ['아침이 밝았습니다.', '닭 울음소리에 눈을 떴습니다.', '창으로 햇살이 쏟아집니다.', '푹 자고 일어나니 몸이 가볍습니다.'],
  gold: [
    '낡은 보따리 속에서 엽전 꾸러미를 찾았습니다.', '나무뿌리 사이에 엽전이 반짝입니다.', '빈 까치집에서 엽전이 떨어졌습니다.',
    '무너진 돌탑 아래에서 돈주머니를 찾았습니다.', '개울 바닥에서 엽전을 건졌습니다.', '누군가 흘린 돈꿰미를 주웠습니다.',
  ],
  potion: ['누군가 두고 간 물약 한 병을 찾았습니다.', '약초꾼의 바구니에서 물약을 찾았습니다.', '바위틈에 물약 한 병이 끼어 있습니다.', '버려진 짐 속에 멀쩡한 물약이 있습니다.'],
  monster: ['등 뒤에서 낮은 숨소리가 들립니다.', '어둠 속에서 눈빛이 번뜩입니다.', '갑자기 새들이 날아오릅니다.', '발밑의 땅이 가볍게 떨립니다.'],
  monsterIn: {
    grassland: ['수풀이 크게 흔들립니다.', '풀숲이 길게 갈라집니다.'],
    moss_forest: ['이끼 낀 나무 뒤에서 무언가 움직입니다.', '반딧불이 한꺼번에 꺼집니다.'],
    rocky_ridge: ['머리 위로 돌조각이 떨어집니다.', '바람 소리에 울음소리가 섞입니다.'],
    ancient_gate: ['석문의 빛이 붉게 바뀝니다.', '돌기둥 뒤로 긴 그림자가 드리웁니다.'],
    frost_lake: ['얼음에 금이 가는 소리가 들립니다.', '눈보라 속에서 두 눈이 빛납니다.'],
    ember_canyon: ['불길 사이로 그림자가 일렁입니다.', '재 더미가 들썩입니다.'],
    sky_ruins: ['구름이 갈라지며 번개가 칩니다.', '무너진 성벽 위에서 무언가 내려다봅니다.'],
  },
  fled: ['에게서 무사히 도망쳤습니다.', '의 눈을 피해 몸을 숨겼습니다.', '보다 한발 먼저 언덕을 넘었습니다.'],
  attack: [
    '날카로운 일격이 명중했습니다!', '빈틈을 파고들었습니다!', '힘껏 베어 냈습니다!', '몸을 낮춰 올려 베었습니다!',
    '한 발 앞서 찔렀습니다!', '검끝이 정확히 닿았습니다!', '흐름을 타고 이어 베었습니다!', '기합과 함께 내리쳤습니다!',
  ],
  hurt: {
    wolf: ['의 반격!', '의 날카로운 이빨!', '의 앞발 공격!', '의 거친 돌진!'],
    imp: ['의 반격!', '의 방망이질!', '의 돌팔매!', '의 짓궂은 발차기!'],
    other: ['의 반격!', '의 빠른 베기!', '의 찌르기!'],
  },
};

/* ---------- 요청 처리 ---------- */

function act_(userId, action, request) {
  let match = null;
  const answer = withLock_(() => {
    if (action === 'arena' || action === 'pvp_battle') startSeasonIfNew_(); // 유저를 읽기 전에 초기화
    const player = readPlayer_(userId);
    if (!player) throw gameError_('LOGIN_REQUIRED', '먼저 로그인해 주세요.');
    if (!player.user.nickname) throw gameError_('NICKNAME_REQUIRED', '닉네임을 먼저 정해 주세요.');

    const userBefore = JSON.stringify(player.user);
    const result = applyAction_(player, action, request);
    const time = now_();
    if (result.enemy && !player.match) { // 기록이 많을수록 느려져 리포트에 필요한 전투만 남김
      result.logId = 'a_' + Utilities.getUuid();
      getSheet_('ActionLogs').appendRow(toRow_('ActionLogs', {
        log_id: result.logId, user_id: userId, day: player.character.day, action: 'battle',
        result_json: JSON.stringify({ summary: result.summary, player: result.player, enemy: result.enemy, events: result.events }),
        created_at: time,
      }));
    }
    if (player.match) saveMatch_(player.match, time);
    match = player.match;
    player.character.updated_at = time;
    updateRecord_('Characters', player.character);
    if (JSON.stringify(player.user) !== userBefore) {
      player.user.updated_at = time;
      updateRecord_('Users', player.user);
    }
    return Object.assign(result, playerView_(player));
  });
  if (match) notifyMatch_(match); // 오래 걸릴 수 있어 잠금 밖에서 보냄
  return answer;
}

/** 규칙에 따라 player를 바꾸고 결과를 돌려줌. 시트는 건드리지 않습니다. */
function applyAction_(player, action, request) {
  const c = player.character;
  if (action === 'buy') return Object.assign(buy_(player, request.itemId), { levelUp: null, completedQuests: [] });
  if (action === 'pvp_battle') return pvpBattle_(player, request.opponent);
  if (action === 'stat_up') return Object.assign(statUp_(c, request.stats), { levelUp: null, completedQuests: [] });

  if (CHOICE_LIST.includes(action)) return finish_(player, readTrip_(c).duel ? answerDuel_(player, action) : choose_(player, action));

  const blocked = blockReason_(c, action);
  if (blocked) throw gameError_(blocked.code, blocked.message);
  c.stamina -= ACTION_INFO[action].cost;

  const handlers = {
    adventure: () => {
      c.scene = 'map';
      return textResult_('어디로 떠날까요? 멀수록 몬스터가 강하고 보상이 큽니다.');
    },
    shop: () => {
      c.scene = 'shop';
      return linesResult_(marketTexts_(c, player.user.gold));
    },
    arena: () => {
      c.scene = 'arena';
      return textResult_('아레나에 들어섰습니다. 겨룰 상대를 고르세요.');
    },
    town: () => {
      const from = c.scene;
      const streak = readTrip_(c).streak;
      c.scene = 'town';
      c.encounter_json = '';
      if (from === 'map') return textResult_('마을에 남기로 했습니다.');
      if (from === 'shop') return textResult_(pick_(TEXTS.market.leave));
      if (from === 'arena') return textResult_('아레나를 나왔습니다.');
      return textResult_(pick_(TEXTS.home) + (streak >= 2 ? ' (연속 탐험 ' + streak + '회)' : ''));
    },
    rest: () => {
      c.stamina = Math.min(c.max_stamina, c.stamina + RULES.restStamina);
      c.rest_used = true;
      return textResult_(pick_(TEXTS.rest) + ' 기력이 돌아옵니다.');
    },
    sleep: () => {
      c.day += 1;
      c.hp = c.max_hp;
      c.stamina = c.max_stamina;
      c.rest_used = false;
      c.dungeon_used = false;
      c.map_id = 'grassland';
      c.defense_deck_json = JSON.stringify(defenseDeck_(c));
      return textResult_(c.day + '일차. ' + pick_(TEXTS.morning) + ' HP와 기력을 모두 회복했습니다.');
    },
    potion: () => {
      const heal = Math.min(potionHeal_(c), c.max_hp - c.hp);
      c.hp += heal;
      c.potions -= 1;
      return {
        summary: { hpDelta: heal },
        events: [{ step: 1, type: 'HEAL', value: heal, targetHp: c.hp, text: '물약을 마셨습니다. (+' + heal + ')' }],
      };
    },
    explore: () => explore_(player),
    boss: () => meetBoss_(c),
    battle: () => startDuel_(c),
    flee: () => flee_(player),
  };

  const result = action.indexOf('go_') === 0 ? enterMap_(c, action.slice(3)) : handlers[action]();
  if (!result.goals) result.goals = [action];
  return finish_(player, result);
}

/** 고른 지역으로 떠남 */
function enterMap_(c, mapId) {
  c.map_id = mapId;
  c.scene = 'adventure';
  return textResult_(MAP_NAMES[mapId] + '에 들어섰습니다. ' + pick_(TEXTS.enter[mapId]));
}

/** 레벨이 되거나, 오늘 탐색하다 발견한 지역이면 고를 수 있음 */
function mapOpen_(c, mapId) {
  return c.level >= MAPS[mapId].open || c.map_id === mapId;
}

/** 지역 목록. 고르면 go_{id}를 보냅니다. */
function mapList_(c) {
  return Object.keys(MAPS).map((id) => {
    const map = MAPS[id];
    const enabled = mapOpen_(c, id);
    return {
      id: id, name: MAP_NAMES[id], enabled: enabled, reason: enabled ? '' : 'Lv.' + map.open + '부터',
      effect: '몬스터 Lv.' + monsterLevel_(c.level, map) + ' · 승리 ' + map.gold + 'G · 강적 ' + Math.round(map.elite * 100) + '%',
    };
  });
}

/** 경험치와 퀘스트를 반영합니다. */
function finish_(player, result) {
  result.levelUp = gainExp_(player.character, (result.summary && result.summary.expDelta) || 0);
  result.completedQuests = progressQuest_(player, result.goals);
  delete result.goals;
  return result;
}

/** 물약은 50, 최대 HP가 많으면 그 30% */
function potionHeal_(c) {
  return Math.max(RULES.potionHeal, Math.round(c.max_hp * 0.3));
}

function textResult_(text) {
  return linesResult_([text]);
}

function linesResult_(lines) {
  return { events: lines.map((text, i) => ({ step: i + 1, type: 'TEXT', text: text })) };
}

/** 할 수 없는 행동이면 이유를, 할 수 있으면 null을 반환 */
function blockReason_(c, action) {
  const trip = readTrip_(c);
  if ((trip.event && c.scene === 'adventure') || trip.duel) return { code: 'WRONG_SCENE', message: '먼저 선택해 주세요.' };
  if (!(SCENE_ACTIONS[c.scene] || []).includes(action)) return { code: 'WRONG_SCENE', message: '지금은 할 수 없는 행동입니다.' };
  if (c.stamina < ACTION_INFO[action].cost) return { code: 'NOT_ENOUGH_STAMINA', message: '기력 부족' };
  if (action.indexOf('go_') === 0 && !mapOpen_(c, action.slice(3))) return { code: 'MAP_LOCKED', message: 'Lv.' + MAPS[action.slice(3)].open + '부터' };
  if (action === 'boss' && c.dungeon_used) return { code: 'BOSS_USED', message: '내일 다시' };
  if (action === 'boss' && trip.streak < BOSS.streak) return { code: 'BOSS_HIDDEN', message: '탐험 ' + trip.streak + '/' + BOSS.streak };
  if (action === 'battle' && c.hp < 2) return { code: 'LOW_HP', message: 'HP 부족' };
  if (action === 'rest' && c.rest_used) return { code: 'REST_USED', message: '오늘은 사용함' };
  if (action === 'potion' && c.potions < 1) return { code: 'NO_POTION', message: '물약 없음' };
  if (action === 'potion' && c.hp >= c.max_hp) return { code: 'HP_FULL', message: 'HP 가득 참' };
  return null;
}

function nextActions_(c, gold) {
  const choices = choices_(c, gold);
  if (choices) {
    return choices.map((choice, i) => {
      const view = { id: CHOICE_LIST[i], label: choice.label, hint: choice.hint, costStamina: choice.stamina || 0, enabled: !choice.reason };
      if (choice.reason) view.reason = choice.reason;
      return view;
    });
  }
  const bonus = tripBonus_(c);
  let ids = SCENE_ACTIONS[c.scene] || [];
  if (c.scene === 'map') ids = ids.filter((id) => id !== 'town' && mapOpen_(c, id.slice(3))).slice(-4).concat('town'); // 전체 목록은 maps로 보냄
  return ids.map((id) => {
    const info = ACTION_INFO[id];
    const blocked = blockReason_(c, id);
    const view = { id: id, label: info.label, hint: info.hint, costStamina: info.cost, enabled: !blocked };
    if (id.indexOf('go_') === 0) view.label = MAP_NAMES[id.slice(3)];
    if (c.scene === 'map' && id === 'town') view.label = '취소';
    if (id === 'explore' && bonus) view.hint = '골드 +' + bonus + '%';
    if (id === 'town' && bonus) view.hint = '보너스 종료';
    if (id === 'boss') view.hint = MAPS[c.map_id].boss.name;
    if (id === 'potion') view.hint = 'HP +' + potionHeal_(c) + ' · ' + c.potions + '개';
    if (blocked) view.reason = blocked.message;
    return view;
  });
}

/* ---------- 상점 ---------- */

/** 탭이 없는 예전 화면용: 상점 목록에서 착용 중인 장비 줄이 강화 줄로 바뀜 */
function shopList_(c, gold) {
  const smith = smithList_(c, gold);
  return marketList_(c, gold).map((item) => (item.equipped ? smith.find((one) => one.kind === item.kind) : item));
}

/** 장터의 상점 탭. reason이 비어 있으면 살 수 있습니다. */
function marketList_(c, gold) {
  const potion = {
    id: 'potion', name: '물약', kind: 'potion', value: potionHeal_(c), price: RULES.potionPrice,
    effect: 'HP +' + potionHeal_(c) + ' · 보유 ' + c.potions + '개', equipped: false,
    reason: c.potions >= RULES.maxPotions ? '최대 ' + RULES.maxPotions + '개' : '',
  };
  const gears = Object.keys(ITEMS).map((id) => {
    const item = ITEMS[id];
    const worn = gear_(item.kind === 'weapon' ? c.weapon_id : c.armor_id, item.kind);
    return {
      id: id, name: worn.id === id ? worn.name : item.name, kind: item.kind, value: item.value, price: item.price,
      effect: (item.kind === 'weapon' ? '공격 +' : '방어 +') + (item.value + worn.plus * UPGRADE.value), equipped: worn.id === id,
      reason: item.value > worn.base.value ? '' : (worn.id === id ? '착용 중' : '약한 장비'),
    };
  });
  return priced_([potion].concat(gears), gold);
}

/** 장터의 대장간 탭. 무기와 갑옷 한 줄씩. 기본 장비도 강화됩니다. */
function smithList_(c, gold) {
  return priced_([upgradeRow_(gear_(c.weapon_id, 'weapon')), upgradeRow_(gear_(c.armor_id, 'armor'))], gold);
}

function priced_(items, gold) {
  return items.map((item) => {
    if (!item.reason && gold < item.price) item.reason = '골드 부족';
    item.enabled = item.reason === '';
    return item;
  });
}

function upgradeRow_(worn) {
  const max = worn.plus >= UPGRADE.rates.length;
  const label = worn.base.kind === 'weapon' ? '공격 +' : '방어 +';
  return {
    id: 'up_' + worn.base.kind, name: worn.base.name + ' +' + worn.plus + (max ? '' : ' → +' + (worn.plus + 1)), kind: worn.base.kind,
    value: worn.value, price: UPGRADE.price + UPGRADE.priceUp * worn.plus, equipped: false, reason: max ? '최고 단계' : '',
    rate: max ? 0 : Math.round(UPGRADE.rates[worn.plus] * 100), plus: worn.plus, maxPlus: UPGRADE.rates.length,
    effect: max ? label + worn.value + ' · 강화 끝'
      : label + worn.value + ' → +' + (worn.value + UPGRADE.value) + ' · 성공 ' + Math.round(UPGRADE.rates[worn.plus] * 100) + '%',
  };
}

/** 들어올 때의 문장 2줄. 절반은 캐릭터의 사정에 맞는 말을 겁니다. */
function marketTexts_(c, gold) {
  const text = TEXTS.market;
  const fit = [].concat(c.potions < 1 ? text.potion : [], gear_(c.weapon_id, 'weapon').id === 'w0' ? text.bare : [], gold >= 1000 ? text.rich : []);
  return [pick_(text.scene), pick_(fit.length && Math.random() < 0.5 ? fit : text.talk)];
}

/** 실패해도 단계는 내려가지 않습니다. */
function upgrade_(c, item) {
  const key = item.kind === 'weapon' ? 'weapon_id' : 'armor_id';
  const worn = gear_(c[key], item.kind);
  if (Math.random() >= UPGRADE.rates[worn.plus]) {
    return { events: [
      { step: 1, type: 'TEXT', text: pick_(TEXTS.market.fail) },
      { step: 2, type: 'WARN', text: '강화 실패. 장비는 무사합니다. (-' + item.price + 'G)' },
    ] };
  }
  c[key] = worn.id + '+' + (worn.plus + 1);
  return { events: [
    { step: 1, type: 'TEXT', text: pick_(BASE_GEAR[worn.id] && Math.random() < 0.6 ? TEXTS.market.successBase : TEXTS.market.success) },
    { step: 2, type: 'WARN', text: '강화 성공! ' + gear_(c[key], item.kind).name + ' (-' + item.price + 'G)' },
  ] };
}

/** 화면이 보낸 것 중 itemId만 쓰고, 가격과 구입 가능 여부는 서버가 정합니다. */
function buy_(player, itemId) {
  const c = player.character;
  if (c.scene !== 'shop') throw gameError_('WRONG_SCENE', '장터에서만 살 수 있습니다.');
  const item = marketList_(c, player.user.gold).concat(smithList_(c, player.user.gold)).find((one) => one.id === itemId);
  if (!item) throw gameError_('BAD_REQUEST', '없는 물건입니다.');
  if (!item.enabled) throw gameError_('CANNOT_BUY', item.reason);

  player.user.gold -= item.price;
  if (item.kind === 'potion') {
    c.potions += 1;
    return linesResult_([pick_(TEXTS.market.buyPotion), '물약을 샀습니다. (-' + item.price + 'G)']);
  }
  if (item.id.indexOf('up_') === 0) return upgrade_(c, item);
  const key = item.kind === 'weapon' ? 'weapon_id' : 'armor_id';
  const plus = gear_(c[key], item.kind).plus; // 강화 단계는 새 장비로 이어짐
  c[key] = item.id + (plus ? '+' + plus : '');
  return linesResult_([pick_(TEXTS.market.buyGear), item.name + ' 착용! ' + item.effect + ' (-' + item.price + 'G)']);
}

/* ---------- 탐색과 전투 ---------- */

function explore_(player) {
  const c = player.character;
  const chance = MAPS[c.map_id].chance;
  const rich = Math.max(1, MAPS[c.map_id].gold / 60); // 고레벨 지역일수록 많이 주움
  const bonusGold = withBonus_(c, randomInt_(RULES.exploreGold[0], RULES.exploreGold[1]) * rich); // 이번 탐색 전까지의 보너스
  const streak = readTrip_(c).streak + 1;
  saveTrip_(c, { streak: streak });

  const result = rollExplore_(player, chance, bonusGold);
  result.goals = ['explore'];
  if (streak % 5 === 0) {
    result.goals.push('streak');
    result.events.push({
      step: result.events.length + 1, type: 'WARN', text: '연속 탐험 ' + streak + '회! 골드 보너스 +' + tripBonus_(c) + '%',
    });
  }
  return result;
}

function rollExplore_(player, chance, gold) {
  const c = player.character;
  let dice = Math.random();
  const hit = (rate) => {
    dice -= rate;
    return dice < 0;
  };
  if (hit(chance.monster)) return meetMonster_(c, {});
  if (hit(chance.event)) return meetEvent_(c);
  if (hit(chance.newMap) && findable_(c).length) return findNewMap_(c);
  if (hit(chance.gold) || c.potions >= RULES.maxPotions) {
    player.user.gold += gold;
    return Object.assign(textResult_(pick_(TEXTS.gold)),
      { summary: { result: 'GOLD', goldDelta: gold, expDelta: RULES.exploreExp } });
  }
  c.potions += 1;
  return Object.assign(textResult_(pick_(TEXTS.potion)),
    { summary: { result: 'POTION', potionDelta: 1, expDelta: RULES.exploreExp } });
}

/** option.elite: 반드시 강한 몬스터, option.hp: 기습으로 줄어든 HP 비율 */
function meetMonster_(c, option) {
  const enemy = createMonster_(c.level, MAPS[c.map_id], option.elite);
  if (option.hp) enemy.maxHp = Math.round(enemy.maxHp * option.hp);
  c.scene = 'encounter';
  saveTrip_(c, { enemy: enemy });
  const lines = [
    pick_(TEXTS.monster.concat(TEXTS.monsterIn[c.map_id])),
    'Lv.' + enemy.level + ' ' + enemy.name + ' 발견!',
  ];
  const events = lines.map((text, i) => ({ step: i + 1, type: 'TEXT', text: text }));
  if (enemy.elite) events.push({ step: 3, type: 'WARN', text: '강한 몬스터입니다! 이기면 골드와 경험치를 2배로 얻습니다.' });
  return { summary: { result: 'MONSTER' }, events: events };
}

/** 새 지역을 발견하면 바로 이동합니다. 취침하면 초원 길목으로 돌아갑니다. */
function findNewMap_(c) {
  const next = MAPS[c.map_id].next;
  const ids = findable_(c);
  c.map_id = ids.length === 1 || Math.random() < next[ids[0]] ? ids[0] : ids[1];
  const map = MAPS[c.map_id];
  return {
    summary: { result: 'NEW_MAP', expDelta: RULES.exploreExp },
    newMap: { id: c.map_id, name: MAP_NAMES[c.map_id] },
    events: [
      { step: 1, type: 'TEXT', text: map.found },
      { step: 2, type: 'WARN', text: '새 지역 발견: ' + MAP_NAMES[c.map_id] + '! 몬스터 Lv.' + monsterLevel_(c.level, map) + ' · 전투 ' + map.gold + 'G' },
    ],
  };
}

/** 지금 레벨로 발견할 수 있는 지역 */
function findable_(c) {
  return Object.keys(MAPS[c.map_id].next).filter((id) => c.level >= MAPS[id].open - 3);
}

function monsterLevel_(level, map) {
  return Math.min(map.max, level + map.level);
}

function createMonster_(level, map, forceElite, boss) {
  const art = boss ? boss.art : (Math.random() < map.imp ? 'imp' : 'wolf');
  const base = MONSTERS.find((one) => one.art === art);
  const monsterLevel = monsterLevel_(level, map);
  const grow = monsterLevel - 1;
  const elite = !boss && (forceElite || Math.random() < map.elite);
  const rate = elite ? RULES.elite.stat : 1;
  const reward = elite ? RULES.elite.reward : 1;
  const stat = (key, bossRate) => Math.round((base[key] + MONSTER_GROWTH[key] * grow) * (boss ? bossRate : rate));
  const enemy = {
    name: boss ? boss.name : (elite ? '흉포한 ' : '') + (map.names ? map.names[art] : base.name),
    art: base.art, elite: Boolean(boss || elite), level: monsterLevel, // elite면 화면에서 이름이 붉게 나옴
    maxHp: stat('hp', BOSS.hp), atk: stat('atk', BOSS.atk), def: stat('def', BOSS.def),
    exp: (base.exp + MONSTER_GROWTH.exp * grow) * (boss ? BOSS.exp : reward),
    gold: map.gold * (boss ? BOSS.gold : reward),
  };
  if (boss) enemy.boss = true;
  return enemy;
}

/** opening: 승부처의 결과 (Events.gs) */
function battle_(player, opening) {
  const c = player.character;
  const enemy = readTrip_(c).enemy;
  const startHp = c.hp;
  const total = totalStats_(c);
  const fight = simulateFight_({ hp: c.hp, maxHp: c.max_hp, atk: total.atk, def: total.def }, enemy, opening);
  const reward = fight.win && enemy.boss ? beatBoss_(c) : null;

  c.hp = Math.max(1, fight.playerHp);
  const gold = fight.win ? withBonus_(c, enemy.gold) : 0;
  if (fight.win) saveTrip_(c, { enemy: null, duel: null });
  else c.encounter_json = ''; // 지면 연속 탐험도 끝남
  c.scene = fight.win ? 'adventure' : 'town';
  player.user.gold += gold;
  if (reward) fight.events.push({ step: fight.events.length + 1, type: 'WARN', text: reward });
  return {
    summary: { result: fight.win ? 'WIN' : 'LOSE', goldDelta: gold, expDelta: fight.win ? enemy.exp : 0 },
    player: { name: player.user.nickname, level: c.level, startHp: startHp, maxHp: c.max_hp },
    enemy: { name: enemy.name, level: enemy.level, startHp: enemy.maxHp, maxHp: enemy.maxHp, art: enemy.art, elite: enemy.elite },
    events: fight.events,
    goals: fight.win ? ['win'].concat(enemy.elite ? 'elite' : []) : [],
  };
}

function flee_(player) {
  const c = player.character;
  const enemy = readTrip_(c).enemy;
  if (Math.random() < RULES.fleeRate) {
    c.scene = 'adventure';
    saveTrip_(c, { enemy: null });
    return Object.assign(textResult_(enemy.name + pick_(TEXTS.fled)), { summary: { result: 'FLED' } });
  }
  const damage = damage_(enemy.atk, totalStats_(c).def, false);
  c.hp = Math.max(1, c.hp - damage);
  return {
    summary: { result: 'FLEE_FAILED' },
    events: [{
      step: 1, actor: 'enemy', target: 'player', type: 'ATTACK', value: damage, targetHp: c.hp,
      text: '도망치지 못했습니다! ' + enemy.name + '의 공격! (-' + damage + ')',
    }],
  };
}

function damage_(atk, def, isSkill) {
  const random = 1 - RULES.damageRandom + Math.random() * RULES.damageRandom * 2;
  return Math.max(1, Math.round((atk * (isSkill ? RULES.skillRate : 1) - def * 0.5) * random));
}

/** 아레나에서도 같이 씁니다. 도전한 쪽(player)이 먼저 공격 */
function simulateFight_(player, enemy, opening) {
  let playerHp = player.hp;
  let enemyHp = enemy.maxHp;
  const events = [];
  (opening || []).forEach((one) => { // 승부처: 잘 대응하면 내가, 잘못 대응하면 상대가 먼저 때림
    if (playerHp <= 0 || enemyHp <= 0) return;
    const mine = one.grade === 'best';
    const value = mine ? damage_(player.atk, enemy.def, true) : damage_(enemy.atk, player.def, false);
    if (mine) enemyHp = Math.max(0, enemyHp - value);
    else playerHp = Math.max(0, playerHp - value);
    events.push({
      step: events.length + 1, actor: mine ? 'player' : 'enemy', target: mine ? 'enemy' : 'player', type: mine ? 'SKILL' : 'ATTACK',
      value: value, targetHp: mine ? enemyHp : playerHp, text: one.text + ' (-' + value + ')',
    });
  });
  for (let turn = 1; turn <= RULES.maxTurns && playerHp > 0 && enemyHp > 0; turn++) {
    const isSkill = turn % 3 === 0;

    let value = damage_(player.atk, enemy.def, isSkill);
    enemyHp = Math.max(0, enemyHp - value);
    const line = isSkill ? '필살기 [일섬]!' : pick_(TEXTS.attack);
    events.push({
      step: events.length + 1, actor: 'player', target: 'enemy', type: isSkill ? 'SKILL' : 'ATTACK',
      value: value, targetHp: enemyHp, text: line + ' (-' + value + ')',
    });
    if (enemyHp <= 0) break;

    value = damage_(enemy.atk, player.def, isSkill);
    playerHp = Math.max(0, playerHp - value);
    events.push({
      step: events.length + 1, actor: 'enemy', target: 'player', type: isSkill ? 'SKILL' : 'ATTACK',
      value: value, targetHp: playerHp, text: enemy.name + (isSkill ? '의 강한 일격!' : pick_(TEXTS.hurt[enemy.art] || TEXTS.hurt.other)) + ' (-' + value + ')',
    });
    if (playerHp <= 0) break;
  }
  const win = enemyHp <= 0 || (playerHp > 0 && playerHp / player.maxHp > enemyHp / enemy.maxHp);
  return { win: win, playerHp: playerHp, events: events };
}

/* ---------- 성장과 퀘스트 ---------- */

function gainExp_(c, exp) {
  const before = c.level;
  c.exp += exp;
  while (c.exp >= c.level * 50) {
    c.exp -= c.level * 50;
    c.level += 1;
    c.max_hp += RULES.levelUp.maxHp;
    c.hp += RULES.levelUp.maxHp;
    c.atk += RULES.levelUp.atk;
    c.stat_points += RULES.levelUp.points;
  }
  const up = c.level - before;
  if (!up) return null;
  return {
    level: c.level, statPoints: up * RULES.levelUp.points, maxHp: up * RULES.levelUp.maxHp, atk: up * RULES.levelUp.atk,
  };
}

function statUp_(c, stats) {
  const keys = ['atk', 'def', 'maxHp'];
  const add = keys.map((key) => (stats && stats[key] !== undefined ? stats[key] : 0));
  const sum = add.reduce((a, b) => a + b, 0);
  if (!add.every((n) => Number.isInteger(n) && n >= 0) || sum < 1 || sum > c.stat_points) {
    throw gameError_('NOT_ENOUGH_POINTS', '능력치 포인트를 확인해 주세요.');
  }
  const gain = keys.map((key, i) => add[i] * RULES.statPerPoint[key]);
  c.atk += gain[0];
  c.def += gain[1];
  c.max_hp += gain[2];
  c.hp += gain[2];
  c.stat_points -= sum;
  return textResult_('능력치를 올렸습니다. 공격력 +' + gain[0] + ', 방어력 +' + gain[1] + ', 최대 HP +' + gain[2]);
}

const QUEST_GOALS = { q_001: 'explore', q_002: 'win', q_003: 'arena', q_004: 'sleep', r_001: 'explore', r_002: 'win', r_003: 'event', r_004: 'streak', r_005: 'elite', r_006: 'perfect' };
const NEXT_QUEST = { q_001: 'q_002', q_002: 'q_003', q_003: 'q_004', q_004: 'r_001', r_001: 'r_002', r_002: 'r_003', r_003: 'r_004', r_004: 'r_005', r_005: 'r_006', r_006: 'r_001' };

/** goals: 이번 행동으로 이룬 것들 */
function progressQuest_(player, goals) {
  const c = player.character;
  skipClosedQuest_(c);
  if (!goals.includes(QUEST_GOALS[c.quest_id])) return [];
  c.quest_progress += 1;
  const quest = QUESTS[c.quest_id];
  if (c.quest_progress < quest.goal) return [];

  player.user.gold += quest.rewardGold;
  const done = { id: c.quest_id, title: quest.title, progress: quest.goal, goal: quest.goal, rewardGold: quest.rewardGold };
  c.quest_id = NEXT_QUEST[c.quest_id];
  c.quest_progress = 0;
  skipClosedQuest_(c);
  return [done];
}

function skipClosedQuest_(c) {
  if (c.quest_id === 'q_003' && !ARENA_OPEN) c.quest_id = NEXT_QUEST.q_003;
}

/* ---------- 도구와 시험 ---------- */

function randomInt_(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function pick_(list) {
  return list[randomInt_(0, list.length - 1)];
}

/** 시트를 건드리지 않고 행동 3,000번을 무작위로 해 봅니다. */
function testGame() {
  const profile = { userId: 'u_selftest', email: '', name: '' };
  const count = {};
  const problems = [];
  const visited = {};
  let player;
  for (let i = 0; i < 3000 && problems.length < 5; i++) {
    if (i % 300 === 0) {
      player = { user: newUser_(profile), character: newCharacter_(profile) };
      player.user.nickname = '시험용';
      player.character.level = [20, 15, 11, 8, 5, 3, 1][(i / 300) % 7]; // 고를 수 있는 지역이 다름
    }
    const c = player.character;
    if (c.stat_points > 0) applyAction_(player, 'stat_up', { stats: { atk: 1 } });
    const enabled = nextActions_(c, player.user.gold).filter((a) => a.enabled);
    if (enabled.length === 0) {
      problems.push('할 수 있는 행동이 없음: ' + c.scene);
      break;
    }
    const locked = c.scene === 'map' && nextActions_(c, 0).some((a) => a.enabled && a.id !== 'town' && !mapOpen_(c, a.id.slice(3)));
    if (locked) problems.push('잠긴 지역이 열려 있음');
    const goods = c.scene === 'shop' ? shopList_(c, player.user.gold).filter((item) => item.enabled) : [];
    const buying = goods.length > 0 && Math.random() < 0.5;
    const action = buying ? 'buy' : pick_(enabled).id;
    applyAction_(player, action, buying ? { itemId: pick_(goods).id } : {});
    count[action] = (count[action] || 0) + 1;
    visited[c.map_id] = true;

    const ok = c.hp >= 1 && c.hp <= c.max_hp && c.stamina >= 0 && c.stamina <= c.max_stamina && c.stat_points >= 0
      && c.potions >= 0 && c.potions <= RULES.maxPotions && player.user.gold >= 0 && c.exp < c.level * 50
      && (c.scene === 'encounter') === (readTrip_(c).enemy !== null)
      && (['adventure', 'encounter'].includes(c.scene) || c.encounter_json === '');
    if (!ok) problems.push(action + ' 뒤 값이 이상함: ' + JSON.stringify(c));
  }
  if (problems.length === 0 && Object.keys(visited).length < Object.keys(MAPS).length) problems.push('가 보지 못한 지역이 있음');
  console.log((problems.length ? '실패: ' + problems.join(' / ') : '통과: ') + JSON.stringify(count));
}
