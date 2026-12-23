/**
 * 구글 로그인 확인 (기획서 v3.1, 7.2)
 * 프로젝트 설정 > 스크립트 속성에 GOOGLE_CLIENT_ID를 넣어야 합니다.
 */

const TOKEN_INFO_URL = 'https://oauth2.googleapis.com/tokeninfo?id_token=';

/** 요청에 담긴 ID 토큰을 확인하고 { userId, email, name }을 반환 */
function verifyUser_(request) {
  const token = request.idToken;
  if (!token) throw gameError_('LOGIN_REQUIRED', '구글 로그인이 필요합니다.');
  if (typeof token !== 'string' || token.length > 5000 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) {
    throw tokenError_();
  }

  // 같은 토큰은 구글에 다시 묻지 않습니다. 원문 대신 해시를 키로 씁니다.
  const cache = CacheService.getScriptCache();
  const key = 'token_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  const cached = cache.get(key);
  let info = cached ? JSON.parse(cached) : null;

  if (!info) {
    info = askGoogle_(token);
    const seconds = Math.min(info.exp - nowSeconds_(), 21600);
    if (seconds > 0) cache.put(key, JSON.stringify(info), seconds);
  }
  if (info.exp <= nowSeconds_()) throw tokenError_();
  return { userId: 'u_' + info.sub, email: info.email, name: info.name };
}

function askGoogle_(token) {
  const clientId = PropertiesService.getScriptProperties().getProperty('GOOGLE_CLIENT_ID');
  if (!clientId) throw gameError_('SERVER_SETUP', '서버에 GOOGLE_CLIENT_ID가 설정되지 않았습니다.');

  const response = UrlFetchApp.fetch(TOKEN_INFO_URL + encodeURIComponent(token), { muteHttpExceptions: true });
  const status = response.getResponseCode();
  if (status >= 500 || status === 429) throw gameError_('SERVER_BUSY', '구글 확인 서버가 바쁩니다. 잠시 후 다시 시도해 주세요.');
  if (status !== 200) throw tokenError_();

  const info = JSON.parse(response.getContentText());
  const issuers = ['accounts.google.com', 'https://accounts.google.com'];
  const valid = info.aud === clientId.trim() && issuers.includes(info.iss) && Number(info.exp) > nowSeconds_() && info.sub;
  if (!valid) throw tokenError_();
  return { sub: String(info.sub), email: info.email || '', name: info.name || '', exp: Number(info.exp) };
}

function tokenError_() {
  return gameError_('TOKEN_EXPIRED', '로그인이 만료됐습니다. 다시 로그인해 주세요.');
}

function nowSeconds_() {
  return Math.floor(Date.now() / 1000);
}

/** 배포 전에 꼭 실행하세요. 외부 연결 권한을 허용하고 설정을 확인합니다. */
function testAuth() {
  const clientId = PropertiesService.getScriptProperties().getProperty('GOOGLE_CLIENT_ID') || '';
  const codeOf = (request) => {
    try {
      verifyUser_(request);
      return 'OK';
    } catch (error) {
      return error.gameCode || error.message;
    }
  };
  const results = {
    클라이언트ID: /^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId.trim()),
    로그인없음: codeOf({}) === 'LOGIN_REQUIRED',
    가짜토큰: codeOf({ idToken: 'aaa.bbb.ccc' }) === 'TOKEN_EXPIRED',
  };
  const passed = Object.values(results).every(Boolean);
  console.log((passed ? '통과: ' : '실패: ') + JSON.stringify(results));
}
