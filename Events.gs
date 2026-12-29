/**
 * 탐색 중 만나는 선택형 사건과 연속 탐험 보너스
 * 사건을 늘리려면 EVENTS에 한 묶음을 더하면 됩니다. 버튼은 3개이고 이름은 9자 안쪽입니다.
 * 버튼 색은 순서로 정해집니다: 1번 빨강(위험), 2번 초록(안전), 3번 주황(지나가기)
 */

const TRIP = { step: 5, max: 50 }; // 탐색 1번마다 골드 +5%, 최대 +50%

/* ---------- 모험 상태: Characters 시트의 encounter_json ---------- */

/** streak: 연속 탐색 횟수, last: 직전 사건, event: 선택을 기다리는 사건, enemy: 마주친 몬스터 */
function readTrip_(c) {
  const saved = c.encounter_json ? JSON.parse(c.encounter_json) : {};
  if (saved.art) return { streak: 0, last: '', event: null, enemy: saved }; // 예전 형식
  return { streak: saved.streak || 0, last: saved.last || '', event: saved.event || null, enemy: saved.enemy || null };
}

function saveTrip_(c, changes) {
  c.encounter_json = JSON.stringify(Object.assign(readTrip_(c), changes));
}

/** 지금 받는 골드 보너스(%) */
function tripBonus_(c) {
  return Math.min(TRIP.max, readTrip_(c).streak * TRIP.step);
}

function withBonus_(c, gold) {
  return Math.round(gold * (1 + tripBonus_(c) / 100));
}

/* ---------- 사건 ---------- */

const LEAVE = (label, text) => ({ label: label, hint: '아무 일 없음', leave: true, run: (t) => t.say(text) });

const RIDDLES = [
  { ask: '먹을수록 늘어나는 것은?', answer: '나이', wrong: ['물', '밥그릇'] },
  { ask: '파낼수록 커지는 것은?', answer: '구덩이', wrong: ['산', '나무'] },
  { ask: '한번 가면 돌아오지 않는 것은?', answer: '세월', wrong: ['그네', '메아리'] },
  { ask: '낮에는 개어 두고 밤에는 펴는 것은?', answer: '이불', wrong: ['우산', '달력'] },
  { ask: '내 것인데 남이 더 많이 부르는 것은?', answer: '이름', wrong: ['노래', '신발'] },
  { ask: '불을 켜면 생기고 끄면 사라지는 것은?', answer: '그림자', wrong: ['소리', '바람'] },
];

const EVENTS = {
  chest: {
    title: '버려진 보물 상자',
    story: '덩굴에 반쯤 덮인 상자가 길가에 놓여 있습니다. 자물쇠는 녹이 슬었지만, 누군가 최근에 손댄 흔적이 있습니다. 흔들어 보니 안에서 덜그럭 소리가 납니다.',
    text: '낡은 상자가 있습니다. 안에서 덜그럭 소리가 납니다.',
    choices: () => [
      {
        label: '억지로 연다', hint: '큰 골드 / 함정',
        run: (t) => {
          if (Math.random() < 0.6) t.say('자물쇠가 부서지며 엽전이 쏟아집니다!').gold(2.2);
          else t.say('독침이 튀어나왔습니다!').hurt(0.2);
        },
      },
      { label: '조심히 연다', hint: '기력 -5 · 안전', stamina: 5, run: (t) => t.say('함정을 풀고 상자를 열었습니다.').gold(1) },
      LEAVE('지나간다', '수상한 상자는 건드리지 않는 것이 좋겠습니다.'),
    ],
  },
  traveler: {
    title: '쓰러진 나그네',
    story: '다리를 다친 나그네가 길가에 주저앉아 있습니다. 늑대를 피해 밤새 달렸다고 합니다. 그가 힘겹게 고개를 들어 당신을 바라봅니다.',
    text: '상처 입은 나그네가 길가에 주저앉아 있습니다.',
    choices: () => [
      { label: '물약을 준다', hint: '물약 -1 · 사례', potion: 1, run: (t) => t.say('나그네가 고마워하며 주머니를 건넵니다.').gold(2.5).exp(20) },
      { label: '부축해 준다', hint: '기력 -10 · 경험', stamina: 10, run: (t) => t.say('함께 걸으며 숨은 길과 요령을 배웠습니다.').exp(35) },
      LEAVE('지나친다', '무거운 마음으로 길을 재촉했습니다.'),
    ],
  },
  peddler: {
    title: '떠돌이 상인의 보따리',
    story: '커다란 보따리를 멘 상인이 나무 그늘에서 손짓합니다. "마을에서는 못 구하는 물건이오." 그의 눈이 장난스럽게 반짝입니다.',
    text: '떠돌이 상인이 보따리를 풀어 놓고 손짓합니다.',
    choices: () => [
      {
        label: '부적을 산다', hint: '골드 -40 · 운',  price: 40,
        run: (t) => {
          if (Math.random() < 0.5) t.say('부적이 빛나더니 숨겨진 돈주머니를 알려 줍니다! (-40G)').goldExact(110);
          else t.say('부적은 그냥 종이였습니다. 상인은 이미 사라졌습니다. (-40G)');
        },
      },
      { label: '물약을 산다', hint: '골드 -20', price: 20, needRoom: true, run: (t) => t.say('시장보다 싸게 물약을 샀습니다. (-20G)').addPotion() },
      LEAVE('거절한다', '상인이 어깨를 으쓱하고 떠났습니다.'),
    ],
  },
  fork: {
    title: '두 갈래 길',
    story: '길이 둘로 갈라집니다. 한쪽에는 햇살이 비치고, 다른 쪽은 나무가 우거져 앞이 보이지 않습니다. 어두운 길에서 희미한 쇳소리가 들려옵니다.',
    text: '길이 둘로 갈라집니다. 한쪽은 밝고, 한쪽은 어둡습니다.',
    choices: () => [
      {
        label: '어두운 길', hint: '큰 골드 / 강적',
        run: (t) => {
          if (Math.random() < 0.5) t.say('어둠 끝에서 버려진 짐수레를 찾았습니다!').gold(2.6);
          else t.say('어둠 속에서 무언가 눈을 떴습니다.').monster({ elite: true });
        },
      },
      { label: '밝은 길', hint: '작은 골드', run: (t) => t.say('햇살 드는 길에서 떨어진 엽전을 주웠습니다.').gold(0.7) },
      LEAVE('되돌아간다', '왔던 길로 조심스럽게 물러났습니다.'),
    ],
  },
  altar: {
    title: '이끼 낀 제단',
    story: '오래전에 잊힌 제단이 희미하게 빛납니다. 닳아 버린 글자 사이로 한 문장만 읽을 수 있습니다. "바치는 자에게 돌려주리라."',
    text: '이끼 낀 제단에 희미한 빛이 감돕니다.',
    choices: () => [
      { label: '피를 바친다', hint: 'HP 감소 · 경험', minHp: 0.3, run: (t) => t.say('제단이 붉게 빛나며 옛 기억을 보여 줍니다.').hurt(0.25).exp(45) },
      { label: '골드를 바친다', hint: '골드 -30 · 회복', price: 30, run: (t) => t.say('따뜻한 빛이 온몸을 감쌉니다. (-30G)').heal(1) },
      LEAVE('절만 한다', '예를 갖추고 조용히 물러났습니다.'),
    ],
  },
  spring: {
    title: '바위틈의 샘',
    story: '바위틈에서 맑은 물이 솟아납니다. 물가에는 작은 짐승들의 발자국이 가득합니다. 차가운 물소리에 지친 몸이 먼저 반응합니다.',
    text: '바위틈에서 맑은 샘물이 솟아납니다.',
    choices: () => [
      {
        label: '마신다', hint: 'HP 회복 / 배탈',
        run: (t) => {
          if (Math.random() < 0.8) t.say('시원한 물이 온몸에 퍼집니다.').heal(0.4);
          else t.say('배가 살살 아파 옵니다.').tired(15);
        },
      },
      { label: '세수를 한다', hint: '기력 +15', run: (t) => t.say('정신이 번쩍 듭니다. 기력이 돌아옵니다.').tired(-15) },
      LEAVE('지나간다', '샘물 소리를 뒤로하고 걸었습니다.'),
    ],
  },
  hut: {
    title: '무너진 오두막',
    story: '지붕이 내려앉은 오두막이 숲가에 서 있습니다. 문은 반쯤 열려 있고, 안쪽은 어둡습니다. 마루 밑에서 무언가 바스락거립니다.',
    text: '무너져 가는 오두막이 있습니다. 문이 반쯤 열려 있습니다.',
    choices: () => [
      {
        label: '안을 뒤진다', hint: '보물 / 몬스터',
        run: (t) => {
          const dice = Math.random();
          if (dice < 0.4) t.say('선반 뒤에서 물약을 찾았습니다.').addPotion();
          else if (dice < 0.7) t.say('마루 밑에서 돈주머니를 찾았습니다.').gold(1.6);
          else t.say('안에 있던 것이 뛰쳐나옵니다!').monster({});
        },
      },
      { label: '쉬어 간다', hint: 'HP +20%', run: (t) => t.say('처마 밑에서 잠시 눈을 붙였습니다.').heal(0.2) },
      LEAVE('지나간다', '삐걱거리는 소리가 멀어집니다.'),
    ],
  },
  riddle: {
    title: '장승의 수수께끼',
    story: '길가의 장승이 눈을 번쩍 뜹니다. "오랜만에 사람이로구나. 내 문제를 맞히면 상을 주고, 틀리면 꿀밤이다!"',
    text: '길가의 장승이 말을 겁니다. "맞히면 보내 주지."',
    start: () => {
      const pick = randomInt_(0, RIDDLES.length - 1);
      const list = [RIDDLES[pick].answer].concat(RIDDLES[pick].wrong);
      const turn = randomInt_(0, 2);
      return { ask: RIDDLES[pick].ask, answer: RIDDLES[pick].answer, list: list.slice(turn).concat(list.slice(0, turn)) };
    },
    choices: (state) => state.list.map((word) => ({
      label: word, hint: '정답은?',
      run: (t) => {
        if (word === state.answer) t.say('"제법이구나!" 장승이 껄껄 웃습니다.').gold(1.8).exp(15);
        else t.say('"틀렸다!" 장승이 지팡이로 콩 때립니다. 답은 ' + state.answer + '입니다.').hurt(0.08);
      },
    })),
  },
  tracks: {
    title: '거대한 발자국',
    story: '사람 손바닥의 두 배나 되는 발자국이 숲 안쪽으로 이어집니다. 흙이 아직 축축한 것을 보니 지나간 지 얼마 되지 않았습니다.',
    text: '커다란 발자국이 숲 안쪽으로 이어집니다.',
    choices: () => [
      { label: '뒤쫓는다', hint: '강한 몬스터', run: (t) => t.say('발자국의 주인과 마주쳤습니다!').monster({ elite: true }) },
      { label: '숨어 노린다', hint: '기력 -5 · 기습', stamina: 5, run: (t) => t.say('기습에 성공했습니다! 상대의 HP가 줄었습니다.').monster({ hp: 0.6 }) },
      LEAVE('피해 간다', '발소리를 죽이고 멀리 돌아갔습니다.'),
    ],
  },
  goblin: {
    title: '꼬마 도깨비의 내기',
    story: '꼬마 도깨비가 길을 막고 주먹을 내밉니다. "내 손에 든 도토리가 홀이게, 짝이게?" 허리춤에서 엽전 소리가 짤랑거립니다.',
    text: '꼬마 도깨비가 주먹을 내밉니다. "홀이게, 짝이게?"',
    choices: () => {
      const bet = (word) => ({
        label: word, hint: '골드 30 내기', price: 30,
        run: (t) => {
          if (Math.random() < 0.55) t.say('"에잇, 맞혔네!" 도깨비가 엽전을 던집니다. (-30G)').goldExact(65);
          else t.say('"히히, 틀렸지!" 도깨비가 사라졌습니다. (-30G)');
        },
      });
      return [bet('홀'), bet('짝'), LEAVE('안 한다', '도깨비가 입을 삐죽이며 사라졌습니다.')];
    },
  },
};


/** 직전과 다른 사건을 골라 선택을 기다립니다. */
function meetEvent_(c, forcedId) {
  const last = readTrip_(c).last;
  const id = forcedId || pick_(Object.keys(EVENTS).filter((one) => one !== last));
  const event = EVENTS[id];
  const state = event.start ? event.start() : {};
  saveTrip_(c, { last: id, event: { id: id, state: state } });
  const lines = [event.text].concat(state.ask || []);
  return {
    summary: { result: 'EVENT', expDelta: RULES.exploreExp },
    events: lines.map((text, i) => ({ step: i + 1, type: i === lines.length - 1 ? 'WARN' : 'TEXT', text: text })),
  };
}

/** 사건 창에 보여 줄 내용. 없으면 null. 그림은 Unity의 Art/event_{id} */
function eventView_(c) {
  const event = readTrip_(c).event;
  if (!event || c.scene !== 'adventure' || !EVENTS[event.id]) return null;
  const one = EVENTS[event.id];
  return { id: event.id, title: one.title, story: one.story, ask: event.state.ask || '' };
}

/** 선택을 기다리는 사건의 버튼. 없으면 null */
function choices_(c, gold) {
  const event = readTrip_(c).event;
  if (!event || c.scene !== 'adventure') return null;
  if (!EVENTS[event.id]) return [LEAVE('지나간다', '다시 길을 나섰습니다.')].map((one) => Object.assign(one, { reason: '' })); // 사건이 삭제된 경우
  return EVENTS[event.id].choices(event.state).map((choice) => Object.assign(choice, { reason: choiceBlock_(c, choice, gold) }));
}

function choiceBlock_(c, choice, gold) {
  if (choice.stamina && c.stamina < choice.stamina) return '기력 부족';
  if (choice.price && gold < choice.price) return '골드 부족';
  if (choice.potion && c.potions < choice.potion) return '물약 없음';
  if (choice.needRoom && c.potions >= RULES.maxPotions) return '물약 최대';
  if (choice.minHp && c.hp < c.max_hp * choice.minHp) return 'HP 부족';
  return '';
}

function choose_(player, action) {
  const c = player.character;
  const choice = (choices_(c, player.user.gold) || [])[CHOICE_LIST.indexOf(action)];
  if (!choice) throw gameError_('WRONG_SCENE', '지금은 고를 수 없습니다.');
  if (choice.reason) throw gameError_('CANNOT_CHOOSE', choice.reason);
  c.stamina -= choice.stamina || 0;
  c.potions -= choice.potion || 0;
  player.user.gold -= choice.price || 0;
  saveTrip_(c, { event: null });

  const tool = eventTool_(player);
  choice.run(tool);
  tool.result.goals = choice.leave ? [] : ['event'];
  return tool.result;
}

/** 사건의 결과를 만드는 도구. 이어서 부를 수 있습니다. */
function eventTool_(player) {
  const c = player.character;
  const result = { summary: { result: 'CHOICE', goldDelta: 0, expDelta: 0, potionDelta: 0 }, events: [] };
  const push = (event) => result.events.push(Object.assign({ step: result.events.length + 1 }, event));
  const tool = {
    result: result,
    say: (text) => {
      push({ type: 'TEXT', text: text });
      return tool;
    },
    /** 지역의 전투 골드에 비례하고 연속 탐험 보너스를 받음 */
    gold: (rate) => tool.goldExact(withBonus_(c, MAPS[c.map_id].gold * rate * (0.8 + Math.random() * 0.4))),
    goldExact: (amount) => {
      player.user.gold += amount;
      result.summary.goldDelta += amount;
      return tool;
    },
    exp: (amount) => {
      result.summary.expDelta += amount;
      return tool;
    },
    addPotion: () => {
      if (c.potions >= RULES.maxPotions) return tool.say('더 들 수 없어 그 자리에서 팔았습니다.').goldExact(15);
      c.potions += 1;
      result.summary.potionDelta += 1;
      return tool;
    },
    /** 사건으로는 쓰러지지 않음 */
    hurt: (rate) => {
      const damage = Math.min(c.hp - 1, Math.round(c.max_hp * rate));
      c.hp -= damage;
      if (damage > 0) push({ type: 'WARN', text: 'HP가 줄었습니다. (-' + damage + ')' });
      return tool;
    },
    heal: (rate) => {
      const amount = Math.min(c.max_hp - c.hp, Math.round(c.max_hp * rate));
      c.hp += amount;
      if (amount > 0) push({ type: 'HEAL', target: 'player', value: amount, targetHp: c.hp, text: 'HP를 회복했습니다. (+' + amount + ')' });
      return tool;
    },
    tired: (amount) => {
      c.stamina = Math.max(0, Math.min(c.max_stamina, c.stamina - amount));
      return tool;
    },
    monster: (option) => {
      const met = meetMonster_(c, option);
      result.summary.result = 'MONSTER';
      met.events.forEach((event) => push({ type: event.type, text: event.text }));
      return tool;
    },
  };
  return tool;
}

/* ---------- 편집기에서 직접 실행 ---------- */

/** 모든 사건의 모든 선택지를 150번씩 해 봅니다. 시트는 건드리지 않습니다. */
function testEvents() {
  const problems = [];
  let count = 0;
  Object.keys(EVENTS).forEach((id) => {
    for (let i = 0; i < 450 && problems.length < 5; i++) {
      const profile = { userId: 'u_selftest', email: '', name: '' };
      const player = { user: newUser_(profile), character: newCharacter_(profile) };
      const c = player.character;
      Object.assign(c, { scene: 'adventure', map_id: Object.keys(MAPS)[i % 7], hp: randomInt_(1, c.max_hp), stamina: randomInt_(0, 100), potions: randomInt_(0, 9) });
      player.user.gold = randomInt_(0, 100);
      meetEvent_(c, id);
      const view = nextActions_(c, player.user.gold);
      const action = CHOICE_LIST[i % 3];
      const button = view[i % 3];
      const shown = eventView_(c);
      if (!shown || !shown.title || shown.title.length > 14 || !shown.story || shown.story.length > 110) problems.push(id + ' 사건 창 이상');
      if (view.length !== 3 || !view.some((one) => one.enabled) || button.label.length > 9) problems.push(id + ' 버튼 이상');
      if (!button.enabled) continue;
      applyAction_(player, action, {});
      count += 1;
      const trip = readTrip_(c);
      const ok = c.hp >= 1 && c.hp <= c.max_hp && c.stamina >= 0 && c.stamina <= 100 && c.potions >= 0 && c.potions <= 9
        && player.user.gold >= 0 && Number.isInteger(player.user.gold) && Number.isInteger(c.hp)
        && trip.event === null && (c.scene === 'encounter') === (trip.enemy !== null);
      if (!ok) problems.push(id + ' ' + button.label + ' 뒤 값이 이상함');
    }
  });
  console.log((problems.length ? '실패: ' + problems.join(' / ') : '통과: ') + '사건 ' + Object.keys(EVENTS).length + '종, 선택 ' + count + '번');
}
