const crypto = require('node:crypto');

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;

const globalStore = globalThis;
if (!globalStore.__oauthPendingStates) {
  globalStore.__oauthPendingStates = new Map();
}
const pendingStates = globalStore.__oauthPendingStates;

const STATE_COOKIE_NAME = 'oauth_state_nonce';
const SESSION_COOKIE_NAME = 'chess98_session';

function getAppUrl() {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

function getExpectedOrigin() {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

function isAllowedRequestOrigin(req) {
  const originHeader = req.headers.origin;
  if (!originHeader) {
    // Allow non-CORS same-origin custom header fallback if Origin is omitted by older clients
    return req.headers['x-requested-with'] === 'XMLHttpRequest';
  }
  const expected = getExpectedOrigin();
  if (originHeader === expected) return true;
  // Also allow matching forwarded host (useful during local dev when APP_URL is unset)
  const forwardedHost = req.headers['x-forwarded-host'] || req.headers.host;
  if (forwardedHost) {
    try {
      const originHost = new URL(originHeader).host;
      if (originHost === forwardedHost) return true;
    } catch {
      return false;
    }
  }
  return false;
}

function getRedirectUri(callbackPath) {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

function createOAuthState(provider, remember = true) {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    provider,
    remember: Boolean(remember),
    expiresAt: now + STATE_TTL_MS
  });
  return { state, nonce };
}

function consumeOAuthState(incomingState, cookieNonce, expectedProvider) {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return null;
  if (expectedProvider && entry.provider !== expectedProvider) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (expectedBuf.length !== actualBuf.length) return null;
  if (!crypto.timingSafeEqual(expectedBuf, actualBuf)) return null;

  return entry;
}

function renderOAuthCallbackHtml(success, errorMessage) {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Đăng nhập thất bại' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Đăng nhập thành công! Cửa sổ này sẽ tự động đóng.'
    : 'Đăng nhập không thành công. Bạn có thể đóng cửa sổ này và thử lại.';

  return `<!doctype html>
<html lang="vi">
  <head><meta charset="utf-8" /><title>chess98 OAuth</title></head>
  <body style="font-family:sans-serif;background:#0a192f;color:#e2f1ff;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}

function getProviderConfigs() {
  return {
    google: {
      name: 'Google',
      clientId: process.env['GOOGLE_CLIENT_ID'] || '',
      clientSecret: process.env['GOOGLE_CLIENT_SECRET'] || '',
      authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      callbackPath: '/auth/callback/google',
      scope: 'openid email profile',
      secretNames: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']
    },
    facebook: {
      name: 'Facebook',
      clientId: process.env['FACEBOOK_CLIENT_ID'] || '',
      clientSecret: process.env['FACEBOOK_CLIENT_SECRET'] || '',
      authorizeUrl: 'https://www.facebook.com/v19.0/dialog/oauth',
      tokenUrl: 'https://graph.facebook.com/v19.0/oauth/access_token',
      callbackPath: '/auth/callback/facebook',
      scope: 'public_profile,email',
      secretNames: ['FACEBOOK_CLIENT_ID', 'FACEBOOK_CLIENT_SECRET']
    },
    apple: {
      name: 'Apple',
      clientId: process.env['APPLE_CLIENT_ID'] || '',
      clientSecret: process.env['APPLE_CLIENT_SECRET'] || '',
      authorizeUrl: 'https://appleid.apple.com/auth/authorize',
      tokenUrl: 'https://appleid.apple.com/auth/token',
      callbackPath: '/auth/callback/apple',
      scope: 'name email',
      secretNames: ['APPLE_CLIENT_ID', 'APPLE_CLIENT_SECRET']
    }
  };
}

function decodeJwtPayload(jwt) {
  if (!jwt || typeof jwt !== 'string') return null;
  const parts = jwt.split('.');
  if (parts.length < 2) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), '=');
    return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

module.exports = {
  STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  getAppUrl,
  getExpectedOrigin,
  isAllowedRequestOrigin,
  getRedirectUri,
  sha256Hex,
  createOAuthState,
  consumeOAuthState,
  renderOAuthCallbackHtml,
  getProviderConfigs,
  decodeJwtPayload
};
