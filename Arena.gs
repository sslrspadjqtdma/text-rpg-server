/**
 * 아레나: 다른 유저의 방어 데이터와 겨루는 비동기 PvP (기획서 v3.1, 4.3)
 * 처음 한 번 setupArena를 실행하면 강한 봇 2명이 추가됩니다.
 */

const ARENA = { cost: 25, winGold: 50, k: 32, listSize: 4, rankSize: 7, historySize: 7, historyRows: 300 };

const STRONG_BOTS = [
  { id: 'bot_004', name: '무명 검사', level: 7, hp: 180, atk: 60, def: 30, rating: 1180 },
  { id: 'bot_005', name: '석문 수호자', level: 10, hp: 240, atk: 76, def: 44, rating: 1300 },
];

function setupArena() {
  STRONG_BOTS.forEach((bot) => BOTS.push(bot));
  const added = addBots_(SpreadsheetApp.getActiveSpreadsheet());
  console.log('완료: 봇 ' + added + '명 추가 (이미 있으면 0명)');
}

function isBot_(userId) {
  return userId.indexOf('bot_') === 0;
}

function arenaLeft_(user) {
  return Math.max(0, ARENA_LIMIT_PER_DAY - (user.arena_date === today_() ? user.arena_count : 0));
}

/* ---------- 주간 시즌: 월요일 0시 ~ 일요일 (한국 시간) ---------- */

/** 이번 시즌의 날짜. start는 월요일이고 시즌을 구분하는 이름으로도 씁니다. */
function season_(now) {
  const day = 24 * 60 * 60 * 1000;
  const korea = (now || Date.now()) + 9 * 60 * 60 * 1000;
  const passed = (new Date(korea).getUTCDay() + 6) % 7; // 월요일부터 지난 날 수
  const text = (time) => new Date(time).toISOString().slice(0, 10);
  const start = text(korea - passed * day);
  const end = text(korea + (6 - passed) * day);
  const short = (date) => Number(date.slice(5, 7)) + '.' + Number(date.slice(8, 10));
  return { start: start, end: end, daysLeft: 7 - passed, label: short(start) + ' ~ ' + short(end) };
}

/**
 * 새 주가 되면 유저의 레이팅을 처음 점수로 되돌리고 지난 시즌 1위를 남깁니다. 봇의 점수는 그대로입니다.
 * 예약 실행 없이, 새 주에 누군가 처음 아레나를 이용할 때 한 번 실행됩니다. 반드시 withLock_ 안에서 사용
 */
function startSeasonIfNew_(now) {
  const properties = PropertiesService.getScriptProperties();
  const saved = properties.getProperty('ARENA_SEASON');
  const current = season_(now).start;
  if (saved === current) return false;

  let winner = '';
  let results = [];
  if (saved) {
    const users = readAll_('Users');
    const best = users.filter((user) => !isBot_(user.user_id) && user.nickname !== '' && user.rating > START.rating)
      .sort((a, b) => b.rating - a.rating)[0];
    if (best) winner = best.nickname + ' ' + best.rating + '점';
    // 월요일 오전에 보낼 주간 결과. 점수가 그대로면 참가하지 않은 것으로 봅니다.
    const played = users.filter((user) => !isBot_(user.user_id) && user.nickname !== '' && user.rating !== START.rating);
    results = played.sort((a, b) => b.rating - a.rating).slice(0, 100).map((user) => ({
      id: user.user_id, rating: user.rating, rank: played.filter((one) => one.rating > user.rating).length + 1,
    }));
    const column = SHEETS.Users.indexOf('rating') + 1;
    getSheet_('Users').getRange(2, column, users.length, 1)
      .setValues(users.map((user) => [isBot_(user.user_id) ? user.rating : START.rating]));
  }
  properties.setProperties({ ARENA_SEASON: current, ARENA_LAST_WINNER: winner, ARENA_WEEKLY: JSON.stringify(results) });
  return true;
}

/** 도전할 수 없는 이유. 도전할 수 있으면 빈 문자열 */
function arenaBlock_(player) {
  if (arenaLeft_(player.user) < 1) return '오늘 도전 끝';
  if (player.character.stamina < ARENA.cost) return '기력 부족';
  if (player.character.hp < 2) return 'HP 부족';
  return '';
}

/** 아레나 화면에 보낼 상대, 랭킹, 전적. user_id는 보내지 않고 닉네임으로 구분합니다. */
function arenaView_(player) {
  const me = player.user;
  const users = player.users.filter((user) => user.nickname !== '');
  const levels = {};
  player.characters.forEach((c) => {
    levels[c.user_id] = c.level;
  });
  const reason = arenaBlock_(player);

  const opponents = users
    .filter((user) => user.user_id !== me.user_id && levels[user.user_id])
    .sort((a, b) => Math.abs(a.rating - me.rating) - Math.abs(b.rating - me.rating))
    .slice(0, ARENA.listSize)
    .sort((a, b) => b.rating - a.rating)
    .map((user) => ({
      name: user.nickname, level: levels[user.user_id], rating: user.rating, isBot: isBot_(user.user_id),
      enabled: reason === '', reason: reason,
    }));

  const ranked = users.filter((user) => !isBot_(user.user_id)).sort((a, b) => b.rating - a.rating);
  const rankOf = (user) => ranked.filter((one) => one.rating > user.rating).length + 1; // 점수가 같으면 같은 순위
  return {
    left: arenaLeft_(me), limit: ARENA_LIMIT_PER_DAY, cost: ARENA.cost, winGold: ARENA.winGold,
    rating: me.rating, myRank: rankOf(me),
    season: Object.assign(season_(), {
      lastWinner: PropertiesService.getScriptProperties().getProperty('ARENA_LAST_WINNER') || '',
    }),
    opponents: opponents,
    ranking: ranked.slice(0, ARENA.rankSize).map((user) => ({
      rank: rankOf(user), name: user.nickname, level: levels[user.user_id] || 1, rating: user.rating, isMe: user.user_id === me.user_id,
    })),
    history: arenaHistory_(me.user_id, player.users),
  };
}

/** 최근 전적. 느려지지 않게 전투 기록(battle_log_json)은 읽지 않습니다. */
function arenaHistory_(userId, users) {
  const sheet = getSheet_('PvpLogs');
  const last = sheet.getLastRow();
  if (last < 2) return [];
  const names = {};
  users.forEach((user) => {
    names[user.user_id] = user.nickname;
  });
  const first = Math.max(2, last - ARENA.historyRows + 1);
  return sheet.getRange(first, 1, last - first + 1, 7).getValues()
    .filter((row) => row[2] === userId || row[3] === userId)
    .slice(-ARENA.historySize).reverse()
    .map((row) => {
      const attacking = row[2] === userId;
      return {
        role: attacking ? 'attack' : 'defense',
        opponent: names[attacking ? row[3] : row[2]] || '떠난 모험가',
        result: row[4] === userId ? 'WIN' : 'LOSE',
        ratingDelta: Number(attacking ? row[5] : row[6]) || 0,
      };
    });
}

/** 전투를 계산합니다. 시트에 쓸 내용은 player.match에 넣고, 저장은 act_가 saveMatch_로 합니다. */
function pvpBattle_(player, name) {
  const c = player.character;
  const me = player.user;
  if (c.scene !== 'arena') throw gameError_('WRONG_SCENE', '아레나에서만 도전할 수 있습니다.');
  const reason = arenaBlock_(player);
  if (reason) throw gameError_('CANNOT_FIGHT', reason);
  const defender = typeof name === 'string' && name !== ''
    ? player.users.find((user) => user.nickname === name && user.user_id !== me.user_id) : null;
  const rival = defender && player.characters.find((one) => one.user_id === defender.user_id);
  if (!rival) throw gameError_('BAD_REQUEST', '상대를 찾지 못했습니다.');

  const deck = JSON.parse(rival.defense_deck_json);
  const total = totalStats_(c);
  const startHp = c.hp;
  const fight = simulateFight_({ hp: c.hp, maxHp: c.max_hp, atk: total.atk, def: total.def },
    { name: name, maxHp: deck.maxHp, atk: deck.atk, def: deck.def });

  const change = eloChange_(me.rating, defender.rating, fight.win);
  const myDelta = Math.max(change, -me.rating);
  const rivalDelta = isBot_(defender.user_id) ? 0 : Math.max(-change, -defender.rating);
  me.rating += myDelta;
  defender.rating += rivalDelta;
  me.arena_count = me.arena_date === today_() ? me.arena_count + 1 : 1;
  me.arena_date = today_();
  const gold = fight.win ? ARENA.winGold : 0;
  me.gold += gold;
  c.stamina -= ARENA.cost;
  c.hp = Math.max(1, fight.playerHp);
  c.scene = 'town';

  const battle = {
    pvp: true,
    summary: { result: fight.win ? 'WIN' : 'LOSE', goldDelta: gold, expDelta: 0, ratingDelta: myDelta },
    player: { name: me.nickname, level: c.level, startHp: startHp, maxHp: c.max_hp },
    enemy: { name: name, level: deck.level, startHp: deck.maxHp, maxHp: deck.maxHp, art: 'player', elite: false },
    events: fight.events,
  };
  player.match = {
    attackerName: me.nickname,
    defender: rivalDelta === 0 ? null : defender,
    row: {
      match_id: 'm_' + Utilities.getUuid(), day: c.day, attacker_id: me.user_id, defender_id: defender.user_id,
      winner_id: fight.win ? me.user_id : defender.user_id, attacker_rating_delta: myDelta, defender_rating_delta: rivalDelta,
      battle_log_json: JSON.stringify(battle),
    },
  };
  const sign = (n) => (n >= 0 ? '+' : '') + n;
  return {
    logId: player.match.row.match_id,
    summary: battle.summary, player: battle.player, enemy: battle.enemy,
    events: fight.events.concat({
      step: fight.events.length + 1, type: 'TEXT', text: '아레나 레이팅 ' + sign(myDelta) + ' (' + me.rating + '점)',
    }),
    levelUp: null,
    completedQuests: progressQuest_(player, ['arena']),
  };
}

/** Elo 방식. 나보다 강한 상대를 이길수록 많이 오르고, 이기면 최소 1점은 오릅니다. */
function eloChange_(mine, rival, win) {
  const expected = 1 / (1 + Math.pow(10, (rival - mine) / 400));
  const change = Math.round(ARENA.k * ((win ? 1 : 0) - expected));
  return win ? Math.max(1, change) : Math.min(-1, change);
}

/** 반드시 withLock_ 안에서 사용 */
function saveMatch_(match, time) {
  insertRecord_('PvpLogs', Object.assign(match.row, { created_at: time }));
  if (match.defender) {
    match.defender.updated_at = time;
    updateRecord_('Users', match.defender);
  }
}

/** 시트를 건드리지 않고 규칙만 시험 */
function testArena() {
  const make = (id, name) => {
    const profile = { userId: id, email: '', name: '' };
    return { user: Object.assign(newUser_(profile), { nickname: name }), character: newCharacter_(profile) };
  };
  const a = make('u_a', '가나');
  const b = make('u_b', '다라');
  const bot = make('bot_9', '봇봇');
  const player = {
    user: a.user, character: a.character,
    users: [a.user, b.user, bot.user], characters: [a.character, b.character, bot.character],
  };
  const codeOf = (work) => {
    try {
      work();
      return 'OK';
    } catch (error) {
      return error.gameCode || error.message;
    }
  };
  const c = player.character;
  const results = { 아레나밖: codeOf(() => pvpBattle_(player, '다라')) === 'WRONG_SCENE' };
  const fight = (name) => {
    Object.assign(c, { scene: 'arena', stamina: 100, hp: c.max_hp });
    return pvpBattle_(player, name);
  };
  c.scene = 'arena';
  results.없는상대 = codeOf(() => pvpBattle_(player, '없음')) === 'BAD_REQUEST';
  results.나자신 = codeOf(() => pvpBattle_(player, '가나')) === 'BAD_REQUEST';
  fight('다라');
  results.점수합유지 = a.user.rating + b.user.rating === 2000 && a.user.rating !== 1000;
  results.방어자HP유지 = b.character.hp === b.character.max_hp && b.user.gold === START.gold;
  fight('봇봇');
  results.봇점수유지 = bot.user.rating === 1000;
  for (let i = 0; i < 3; i++) fight('봇봇');
  results.하루5회 = codeOf(() => fight('봇봇')) === 'CANNOT_FIGHT';
  a.user.arena_date = '2000-01-01';
  results.다음날초기화 = arenaLeft_(a.user) === ARENA_LIMIT_PER_DAY;
  Object.assign(c, { scene: 'arena', stamina: 24 });
  results.기력부족 = codeOf(() => pvpBattle_(player, '다라')) === 'CANNOT_FIGHT';
  const at = (text) => season_(new Date(text).getTime());
  results.시즌 = at('2026-12-27T14:59:59Z').start === '2026-12-21' && at('2026-12-27T14:59:59Z').daysLeft === 1
    && at('2026-12-27T15:00:00Z').start === '2026-12-28' && at('2026-12-31T16:00:00Z').label === '12.28 ~ 1.3';
  results.점수공식 = eloChange_(1000, 1000, true) === 16 && eloChange_(1000, 1400, true) === 29 && eloChange_(1400, 1000, false) === -29;
  console.log((Object.values(results).every(Boolean) ? '통과: ' : '실패: ') + JSON.stringify(results));
}
