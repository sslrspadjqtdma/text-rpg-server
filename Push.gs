/**
 * 휴대폰 알림 (웹 푸시 표준: RFC 8291 암호화, RFC 8292 서버 인증)
 * 처음 한 번 setupPush를 실행하면 서버 열쇠, PushSubs 시트, 매주 월요일 오전 9시 예약이 만들어집니다.
 */

const PUSH = { contact: 'https://text-rpg-web-three.vercel.app', maxDevices: 5, ttl: 24 * 60 * 60, sheet: 'PushSubs' };
const PUSH_COLUMNS = ['endpoint', 'user_id', 'p256dh', 'auth', 'created_at'];

// 알림을 전달하는 브라우저 회사의 주소만 허용합니다.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^web\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

/* ---------- 준비 ---------- */

function setupPush() {
  const properties = PropertiesService.getScriptProperties();
  if (!properties.getProperty('VAPID_PRIVATE')) {
    const pair = newKeyPair_(); // 다시 만들면 기존 알림이 모두 끊기므로 한 번만 만듭니다.
    properties.setProperties({ VAPID_PRIVATE: toBase64_(pair.secret), VAPID_PUBLIC: toBase64_(pair.open) });
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName(PUSH.sheet)) {
    const sheet = ss.insertSheet(PUSH.sheet);
    sheet.getRange(1, 1, sheet.getMaxRows(), PUSH_COLUMNS.length).setNumberFormat('@');
    sheet.getRange(1, 1, 1, PUSH_COLUMNS.length).setValues([PUSH_COLUMNS]);
    sheet.setFrozenRows(1);
  }
  ScriptApp.getProjectTriggers()
    .filter((trigger) => trigger.getHandlerFunction() === 'sendWeeklyResults')
    .forEach((trigger) => ScriptApp.deleteTrigger(trigger));
  ScriptApp.newTrigger('sendWeeklyResults').timeBased()
    .onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(9).inTimezone('Asia/Seoul').create();
  console.log('완료: 알림 준비. 매주 월요일 오전 9시대에 주간 결과를 보냅니다.');
}

/* ---------- 켜고 끄기 ---------- */

function pushKey_() {
  const key = PropertiesService.getScriptProperties().getProperty('VAPID_PUBLIC');
  if (!key) throw gameError_('PUSH_NOT_READY', '알림이 아직 준비되지 않았습니다.');
  return { publicKey: key };
}

function pushOn_(userId, input) {
  const device = checkDevice_(input);
  withLock_(() => {
    const sheet = getSheet_(PUSH.sheet);
    const all = readDevices_();
    // 같은 기기는 주인을 바꾸고, 한 사람당 최근 기기만 남깁니다.
    const mine = all.filter((one) => one.user_id === userId && one.endpoint !== device.endpoint);
    const extra = mine.slice(0, Math.max(0, mine.length - PUSH.maxDevices + 1)).map((one) => one.endpoint);
    removeDevices_(extra.concat(device.endpoint));
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, PUSH_COLUMNS.length).setNumberFormat('@')
      .setValues([[device.endpoint, userId, device.p256dh, device.auth, now_()]]);
  });
  const sent = sendPush_(device, { title: '알림이 켜졌습니다', body: '아레나 결과와 주간 랭킹을 알려 드릴게요.', tag: 'welcome' });
  if (!sent) throw gameError_('PUSH_FAILED', '알림을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.');
  return { on: true };
}

function pushOff_(userId, endpoint) {
  withLock_(() => {
    removeDevices_(readDevices_().filter((one) => one.user_id === userId && one.endpoint === endpoint).map((one) => one.endpoint));
  });
  return { on: false };
}

function checkDevice_(input) {
  const bad = () => gameError_('BAD_REQUEST', '알림을 켤 수 없는 기기입니다.');
  const text = (value) => (typeof value === 'string' ? value : '');
  const device = { endpoint: text(input && input.endpoint), p256dh: text(input && input.p256dh), auth: text(input && input.auth) };
  const host = (/^https:\/\/([a-z0-9.-]+)\/[\w\-.~:/?#@!$&'()*+,;=%]+$/i.exec(device.endpoint) || [])[1] || '';
  if (device.endpoint.length > 1000 || !PUSH_HOSTS.some((rule) => rule.test(host.toLowerCase()))) throw bad();
  if (!/^[\w-]{87}$/.test(device.p256dh) || !/^[\w-]{22}$/.test(device.auth)) throw bad();
  if (!readPoint_(fromBase64_(device.p256dh))) throw bad();
  return device;
}

function readDevices_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PUSH.sheet);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, PUSH_COLUMNS.length).getValues()
    .map((row) => ({ endpoint: String(row[0]), user_id: String(row[1]), p256dh: String(row[2]), auth: String(row[3]) }));
}

/** 반드시 withLock_ 안에서 사용 */
function removeDevices_(endpoints) {
  const sheet = getSheet_(PUSH.sheet);
  const rows = readDevices_();
  for (let i = rows.length - 1; i >= 0; i--) {
    if (endpoints.includes(rows[i].endpoint)) sheet.deleteRow(i + 2);
  }
}

/* ---------- 보내기 ---------- */

/** 알림이 실패해도 게임에는 영향을 주지 않습니다. messages: [{ userId, title, body, tag }] */
function notify_(messages) {
  try {
    const devices = messages.length ? readDevices_() : [];
    const gone = [];
    messages.forEach((message) => {
      devices.filter((device) => device.user_id === message.userId).forEach((device) => {
        if (sendPush_(device, message) === null) gone.push(device.endpoint);
      });
    });
    if (gone.length) withLock_(() => removeDevices_(gone));
  } catch (error) {
    console.warn('알림 실패: ' + (error && error.stack));
  }
}

/** 성공 true, 실패 false, 알림을 끈 기기는 null */
function sendPush_(device, message) {
  try {
    const body = encryptPush_(device, JSON.stringify({ title: message.title, body: message.body, tag: message.tag }));
    const response = UrlFetchApp.fetch(device.endpoint, {
      method: 'post',
      contentType: 'application/octet-stream',
      headers: {
        'Content-Encoding': 'aes128gcm', TTL: String(PUSH.ttl), Urgency: 'normal',
        Authorization: vapidHeader_(/^https:\/\/[^/]+/.exec(device.endpoint)[0]),
      },
      payload: body.map(toSigned_),
      followRedirects: false,
      muteHttpExceptions: true,
    });
    const status = response.getResponseCode();
    if (status >= 200 && status < 300) return true;
    if (status === 404 || status === 410) return null;
    console.warn('알림 거절: HTTP ' + status + ' ' + response.getContentText().slice(0, 200));
  } catch (error) {
    console.warn('알림 오류: ' + (error && error.stack));
  }
  return false;
}

/** 도전받은 유저에게 결과를 알림 */
function notifyMatch_(match) {
  if (!match || !match.defender) return;
  const won = match.row.winner_id === match.defender.user_id;
  const delta = match.row.defender_rating_delta;
  notify_([{
    userId: match.defender.user_id, tag: 'arena',
    title: won ? '아레나 방어 성공!' : '아레나 방어 실패',
    body: match.attackerName + '님이 도전했습니다. 레이팅 ' + (delta >= 0 ? '+' : '') + delta + ' (' + match.defender.rating + '점)',
  }]);
}

/** 매주 월요일 오전에 자동으로 실행됩니다. */
function sendWeeklyResults() {
  const properties = PropertiesService.getScriptProperties();
  const results = withLock_(() => {
    startSeasonIfNew_();
    const saved = properties.getProperty('ARENA_WEEKLY');
    if (saved) properties.deleteProperty('ARENA_WEEKLY'); // 두 번 보내지 않도록 먼저 지움
    return saved ? JSON.parse(saved) : [];
  });
  notify_(results.map((one) => ({
    userId: one.id, tag: 'weekly', title: '지난주 아레나 ' + one.rank + '위',
    body: '최종 ' + one.rating + '점으로 ' + results.length + '명 중 ' + one.rank + '위입니다. 새 시즌이 시작됐습니다!',
  })));
  console.log('주간 결과 대상 ' + results.length + '명');
}

/* ---------- 서버 인증 (VAPID, ES256) ---------- */

function vapidHeader_(origin) {
  const properties = PropertiesService.getScriptProperties();
  const secret = fromBase64_(properties.getProperty('VAPID_PRIVATE'));
  const json = (value) => toBase64_(utf8_(JSON.stringify(value)));
  const text = json({ typ: 'JWT', alg: 'ES256' }) + '.'
    + json({ aud: origin, exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, sub: PUSH.contact });
  return 'vapid t=' + text + '.' + toBase64_(sign_(secret, utf8_(text))) + ', k=' + properties.getProperty('VAPID_PUBLIC');
}

function sign_(secret, bytes) {
  const n = CURVE.n;
  const d = toNumber_(secret);
  const z = toNumber_(sha256_(bytes));
  for (;;) {
    const k = mod_(toNumber_(hmac_(secret, randomBytes_(32).concat(bytes))), n);
    if (k === CURVE.zero) continue;
    const r = mod_(multiply_(k, CURVE.g).x, n);
    const s = mod_(inverse_(k, n) * (z + r * d), n);
    if (r !== CURVE.zero && s !== CURVE.zero) return toBytes_(r).concat(toBytes_(s));
  }
}

/* ---------- 내용 암호화 (aes128gcm) ---------- */

function encryptPush_(device, text) {
  const theirs = fromBase64_(device.p256dh);
  const pair = newKeyPair_();
  const shared = toBytes_(multiply_(toNumber_(pair.secret), readPoint_(theirs)).x);
  const secret = hkdf_(fromBase64_(device.auth), shared, utf8_('WebPush: info').concat(0, theirs, pair.open), 32);
  const salt = randomBytes_(16);
  const key = hkdf_(salt, secret, utf8_('Content-Encoding: aes128gcm').concat(0), 16);
  const nonce = hkdf_(salt, secret, utf8_('Content-Encoding: nonce').concat(0), 12);
  const sealed = aesGcm_(key, nonce, utf8_(text).concat(2));
  return salt.concat(0, 0, 16, 0, pair.open.length, pair.open, sealed);
}

function hkdf_(salt, input, info, length) {
  return hmac_(hmac_(salt, input), info.concat(1)).slice(0, length);
}

function aesGcm_(key, nonce, data) {
  const round = aesKeys_(key);
  const hash = aesBlock_(round, new Array(16).fill(0));
  const counter = (i) => nonce.concat(0, 0, (i >> 8) & 255, i & 255);
  const out = [];
  for (let i = 0; i < data.length; i += 16) {
    const mask = aesBlock_(round, counter(i / 16 + 2));
    data.slice(i, i + 16).forEach((byte, j) => out.push(byte ^ mask[j]));
  }
  const bits = out.length * 8;
  const blocks = out.concat(new Array((16 - (out.length % 16)) % 16).fill(0))
    .concat(new Array(12).fill(0), (bits >>> 24) & 255, (bits >>> 16) & 255, (bits >>> 8) & 255, bits & 255);
  let tag = new Array(16).fill(0);
  for (let i = 0; i < blocks.length; i += 16) {
    tag = ghash_(tag.map((byte, j) => byte ^ blocks[i + j]), hash);
  }
  const first = aesBlock_(round, counter(1));
  return out.concat(tag.map((byte, j) => byte ^ first[j]));
}

function ghash_(x, h) {
  const z = new Array(16).fill(0);
  const v = h.slice();
  for (let i = 0; i < 128; i++) {
    if ((x[i >> 3] >> (7 - (i & 7))) & 1) for (let j = 0; j < 16; j++) z[j] ^= v[j];
    const last = v[15] & 1;
    for (let j = 15; j > 0; j--) v[j] = (v[j] >> 1) | ((v[j - 1] & 1) << 7);
    v[0] >>= 1;
    if (last) v[0] ^= 0xe1;
  }
  return z;
}

function xtime_(byte) {
  return ((byte << 1) ^ (byte & 128 ? 0x11b : 0)) & 255;
}

const AES = { box: null };

function aesBox_() {
  if (AES.box) return AES.box;
  const box = [];
  let p = 1;
  let q = 1;
  do {
    p ^= xtime_(p);
    q ^= q << 1;
    q ^= q << 2;
    q ^= q << 4;
    q &= 255;
    if (q & 128) q ^= 9;
    const turn = (n) => ((q << n) | (q >> (8 - n))) & 255;
    box[p] = q ^ turn(1) ^ turn(2) ^ turn(3) ^ turn(4) ^ 0x63;
  } while (p !== 1);
  box[0] = 0x63;
  AES.box = box;
  return box;
}

function aesKeys_(key) {
  const box = aesBox_();
  const words = [0, 4, 8, 12].map((i) => key.slice(i, i + 4));
  let constant = 1;
  for (let i = 4; i < 44; i++) {
    let word = words[i - 1].slice();
    if (i % 4 === 0) {
      word = [word[1], word[2], word[3], word[0]].map((byte) => box[byte]);
      word[0] ^= constant;
      constant = xtime_(constant);
    }
    words.push(word.map((byte, j) => byte ^ words[i - 4][j]));
  }
  return words;
}

function aesBlock_(words, block) {
  const box = aesBox_();
  const addKey = (state, turn) => state.map((byte, i) => byte ^ words[turn * 4 + (i >> 2)][i & 3]);
  let state = addKey(block, 0);
  for (let turn = 1; turn <= 10; turn++) {
    const moved = state.map((_, i) => box[state[(i + 4 * (i & 3)) % 16]]);
    state = addKey(turn === 10 ? moved : moved.map((byte, i) => {
      const start = i & 12;
      const at = (n) => moved[start + ((i + n) & 3)];
      return xtime_(byte) ^ xtime_(at(1)) ^ at(1) ^ at(2) ^ at(3);
    }), turn);
  }
  return state;
}

/* ---------- 타원 곡선 P-256 ---------- */

const CURVE = (() => {
  const big = (hex) => BigInt('0x' + hex);
  return {
    zero: BigInt(0), one: BigInt(1),
    p: big('ffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
    n: big('ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
    b: big('5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'),
    g: {
      x: big('6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
      y: big('4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5'),
    },
  };
})();

function mod_(a, m) {
  const r = a % m;
  return r < CURVE.zero ? r + m : r;
}

function inverse_(a, m) {
  let [r0, r1, s0, s1] = [m, mod_(a, m), CURVE.zero, CURVE.one];
  while (r1 !== CURVE.zero) {
    const q = r0 / r1;
    [r0, r1] = [r1, r0 - q * r1];
    [s0, s1] = [s1, s0 - q * s1];
  }
  return mod_(s0, m);
}

function add_(a, b) {
  if (!a) return b;
  if (!b) return a;
  const p = CURVE.p;
  let slope;
  if (a.x === b.x) {
    if (mod_(a.y + b.y, p) === CURVE.zero) return null;
    slope = mod_(BigInt(3) * (a.x * a.x - CURVE.one) * inverse_(BigInt(2) * a.y, p), p); // a = -3
  } else {
    slope = mod_((b.y - a.y) * inverse_(b.x - a.x, p), p);
  }
  const x = mod_(slope * slope - a.x - b.x, p);
  return { x: x, y: mod_(slope * (a.x - x) - a.y, p) };
}

function multiply_(k, point) {
  let sum = null;
  k.toString(2).split('').forEach((bit) => {
    sum = add_(sum, sum);
    if (bit === '1') sum = add_(sum, point);
  });
  return sum;
}

/** 압축하지 않은 65바이트 공개 열쇠. 곡선 위의 점이 아니면 null */
function readPoint_(bytes) {
  if (bytes.length !== 65 || bytes[0] !== 4) return null;
  const x = toNumber_(bytes.slice(1, 33));
  const y = toNumber_(bytes.slice(33));
  const p = CURVE.p;
  const valid = x < p && y < p && mod_(y * y - (x * x * x - BigInt(3) * x + CURVE.b), p) === CURVE.zero;
  return valid ? { x: x, y: y } : null;
}

function newKeyPair_() {
  let secret;
  do {
    secret = mod_(toNumber_(randomBytes_(32)), CURVE.n);
  } while (secret === CURVE.zero);
  const open = multiply_(secret, CURVE.g);
  return { secret: toBytes_(secret), open: [4].concat(toBytes_(open.x), toBytes_(open.y)) };
}

/* ---------- 바이트 도구 (0~255로 통일) ---------- */

function toSigned_(byte) {
  return byte > 127 ? byte - 256 : byte;
}

function fromSigned_(bytes) {
  return bytes.map((byte) => byte & 255);
}

function utf8_(text) {
  return fromSigned_(Utilities.newBlob(text).getBytes());
}

function sha256_(bytes) {
  return fromSigned_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes.map(toSigned_)));
}

function hmac_(key, bytes) {
  return fromSigned_(Utilities.computeHmacSha256Signature(bytes.map(toSigned_), key.map(toSigned_)));
}

/** UUID v4는 안전한 난수로 만들어지므로 3개를 섞어 씁니다. */
function randomBytes_(length) {
  return sha256_(utf8_(Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid())).slice(0, length);
}

function toNumber_(bytes) {
  return BigInt('0x' + bytes.map((byte) => ('0' + byte.toString(16)).slice(-2)).join(''));
}

function toBytes_(number) {
  const hex = ('0'.repeat(64) + number.toString(16)).slice(-64);
  return hex.match(/../g).map((pair) => parseInt(pair, 16));
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function toBase64_(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const value = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
    text += BASE64[value >> 18] + BASE64[(value >> 12) & 63] + BASE64[(value >> 6) & 63] + BASE64[value & 63];
  }
  return text.slice(0, Math.ceil((bytes.length * 4) / 3));
}

function fromBase64_(text) {
  const bytes = [];
  let value = 0;
  let bits = 0;
  text.split('').forEach((letter) => {
    value = ((value << 6) | BASE64.indexOf(letter)) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >> bits) & 255);
    }
  });
  return bytes;
}

/* ---------- 편집기에서 직접 실행 ---------- */

/** 실제로 알림을 보내지 않고 계산만 시험. 표준 문서에 나온 값과 비교합니다. */
function testPush() {
  const hex = (bytes) => bytes.map((byte) => ('0' + byte.toString(16)).slice(-2)).join('');
  const zeros = new Array(16).fill(0);
  const a = newKeyPair_();
  const b = newKeyPair_();
  const shared = (mine, other) => hex(toBytes_(multiply_(toNumber_(mine.secret), readPoint_(other.open)).x));
  const started = Date.now();
  const sealed = encryptPush_({ p256dh: toBase64_(a.open), auth: toBase64_(randomBytes_(16)) }, '시험');
  const results = {
    AES: hex(aesGcm_(zeros, zeros.slice(0, 12), zeros)) === '0388dace60b6a392f328c2b971b2fe78ab6e47d42cec13bdf53a67b21257bddf',
    열쇠교환: shared(a, b) === shared(b, a),
    글자변환: hex(fromBase64_(toBase64_(a.open))) === hex(a.open),
    암호화: sealed.length === 86 + 6 + 1 + 16,
    주소제한: PUSH_HOSTS.some((rule) => rule.test('fcm.googleapis.com')) && !PUSH_HOSTS.some((rule) => rule.test('example.com')),
    열쇠준비: Boolean(PropertiesService.getScriptProperties().getProperty('VAPID_PRIVATE')),
  };
  console.log((Object.values(results).every(Boolean) ? '통과: ' : '실패: ') + JSON.stringify(results) + ' / 암호화 ' + (Date.now() - started) + 'ms');
}
