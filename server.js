const express = require('express');
const http = require('http');
const fs = require('fs');
const crypto = require('node:crypto');
const path = require('path');
const { Server } = require('socket.io');
const bcrypt = require('bcryptjs');
const cookieParser = require('cookie-parser');
const { Chess } = require('chess.js');
const { dbGet, dbAll, dbRun } = require('./database');
const { queryStockfishApi } = require('./server/stockfishApi');
const { VariantChess, VARIANT_META } = require('./public/variantEngine');
const { COUNTRIES } = require('./public/countries');
const VALID_COUNTRY_CODES = new Set(COUNTRIES.map((c) => c.code));
const {
  STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  getRedirectUri,
  isAllowedRequestOrigin,
  sha256Hex,
  createOAuthState,
  consumeOAuthState,
  renderOAuthCallbackHtml,
  getProviderConfigs,
  decodeJwtPayload
} = require('./server/oauthHelpers');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: true,
    credentials: true
  }
});

// Trust Nginx reverse proxy for Secure cookies in AI Studio preview
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Serve Firebase client config JSON & Direct AdSense ads.txt
const FIREBASE_CONFIG_PATH = path.join(__dirname, 'firebase-applet-config.json');
function readFirebaseClientConfig() {
  try {
    if (fs.existsSync(FIREBASE_CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(FIREBASE_CONFIG_PATH, 'utf8'));
    }
  } catch {}
  return null;
}

app.get('/firebase-applet-config.json', (_req, res) => {
  const cfg = readFirebaseClientConfig();
  if (!cfg) return res.status(404).json({ error: 'Firebase config not found' });
  res.setHeader('Cache-Control', 'no-store');
  res.json(cfg);
});

app.get('/ads.txt', (_req, res) => {
  const pubId = String(process.env.ADSENSE_PUBLISHER_ID || 'pub-0000000000000000').trim();
  const normalizedPub = pubId.startsWith('ca-') ? pubId.slice(3) : pubId;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(`google.com, ${normalizedPub}, DIRECT, f08c47fec0942fa0\n`);
});

app.get('/api/config/public', (_req, res) => {
  const pubId = String(process.env.ADSENSE_PUBLISHER_ID || '').trim();
  const normalizedPub = pubId ? (pubId.startsWith('ca-') ? pubId : `ca-${pubId}`) : '';
  const slotId = String(process.env.ADSENSE_SLOT_ID || '').trim();
  const fbCfg = readFirebaseClientConfig();
  res.json({
    firebaseConfigured: Boolean(fbCfg && fbCfg.projectId && fbCfg.apiKey),
    firebaseProjectId: fbCfg?.projectId || null,
    adsenseClient: normalizedPub,
    adsenseSlot: slotId,
    adsTxtUrl: '/ads.txt'
  });
});

app.use(express.static(path.join(__dirname, 'public')));

const REMEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SHORT_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none',
  path: '/'
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none',
  path: '/auth/callback'
};

const onlineUsers = new Map(); // userId -> { id, username, avatar, nationality, elo, wins, losses, draws, serverRegion, socketId }
const rooms = new Map();       // roomId -> room state
const pendingChallenges = new Map(); // challengeId -> { id, fromUser, toUserId, cfg, createdAt }
const videoRooms = new Map();  // videoRoomId -> { id, title, hostId, mode, participants: Map<socketId, info>, chat: [], puzzleState, duel: null }

function sanitizeUser(u) {
  if (!u) return null;
  const wins = Number(u.wins) || 0;
  const losses = Number(u.losses) || 0;
  const draws = Number(u.draws) || 0;
  const totalGames = wins + losses + draws;
  const winRate = totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0;
  return {
    id: u.id,
    username: u.username,
    email: u.email || null,
    oauthProvider: u.oauth_provider || null,
    isGuest: u.oauth_provider === 'guest',
    hasPassword: Boolean(u.password_hash),
    dob: u.dob || '2000-01-01',
    gender: u.gender || 'other',
    nationality: u.nationality || 'VN',
    avatar: u.avatar || 'knight',
    elo: Number(u.elo) || 1200,
    wins,
    losses,
    draws,
    totalGames,
    winRate,
    created_at: u.created_at
  };
}

function parseCookieHeader(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  cookieHeader.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      result[k] = decodeURIComponent(v);
    }
  });
  return result;
}

async function createSessionForUser(res, userId, remember) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(rawToken);
  const ttl = remember ? REMEMBER_TTL_MS : SHORT_SESSION_TTL_MS;
  const expiresAt = Date.now() + ttl;

  // Prune expired sessions opportunistically
  await dbRun(`DELETE FROM sessions WHERE expires_at <= ?`, [Date.now()]);
  await dbRun(
    `INSERT INTO sessions (token_hash, user_id, remember, expires_at) VALUES (?, ?, ?, ?)`,
    [tokenHash, userId, remember ? 1 : 0, expiresAt]
  );

  const cookieOpts = { ...BASE_COOKIE_OPTIONS };
  if (remember) {
    cookieOpts.maxAge = REMEMBER_TTL_MS;
  }
  res.cookie(SESSION_COOKIE_NAME, rawToken, cookieOpts);
  return rawToken;
}

async function getUserFromSessionToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const tokenHash = sha256Hex(rawToken);
  const row = await dbGet(
    `SELECT s.expires_at, s.remember, u.*
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [tokenHash]
  );
  if (!row) return null;
  if (row.expires_at <= Date.now()) {
    await dbRun(`DELETE FROM sessions WHERE token_hash = ?`, [tokenHash]);
    return null;
  }
  return { user: sanitizeUser(row), remember: Boolean(row.remember) };
}

async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    const sess = await getUserFromSessionToken(token);
    if (!sess) {
      return res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
    }
    req.user = sess.user;
    req.sessionRemember = sess.remember;
    next();
  } catch (e) {
    res.status(500).json({ error: 'Lỗi xác thực phiên làm việc.' });
  }
}

function requireSafeOrigin(req, res, next) {
  if (!isAllowedRequestOrigin(req)) {
    return res.status(403).json({ error: 'Yêu cầu bị từ chối do nguồn không hợp lệ.' });
  }
  next();
}

// Authentic FIDE / USCF Elo Formula
function getEloKFactor(elo, gamesPlayed) {
  if (gamesPlayed < 30) return 40;
  if (elo >= 2400) return 10;
  return 20;
}

function calculateEloResult(playerW, playerB, scoreW) {
  const rW = Number(playerW.elo) || 1200;
  const rB = Number(playerB.elo) || 1200;
  const expectedW = 1 / (1 + Math.pow(10, (rB - rW) / 400));
  const expectedB = 1 - expectedW;

  const gamesW = (playerW.wins || 0) + (playerW.losses || 0) + (playerW.draws || 0);
  const gamesB = (playerB.wins || 0) + (playerB.losses || 0) + (playerB.draws || 0);

  const kW = getEloKFactor(rW, gamesW);
  const kB = getEloKFactor(rB, gamesB);

  const newEloW = Math.max(100, Math.round(rW + kW * (scoreW - expectedW)));
  const newEloB = Math.max(100, Math.round(rB + kB * ((1 - scoreW) - expectedB)));

  return {
    newEloW,
    diffW: newEloW - rW,
    expectedW: +(expectedW * 100).toFixed(1),
    kW,
    newEloB,
    diffB: newEloB - rB,
    expectedB: +(expectedB * 100).toFixed(1),
    kB
  };
}

async function generateUniqueUsername(baseName) {
  const cleaned = String(baseName || 'player')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_]/g, '')
    .slice(0, 16) || 'player';

  let candidate = cleaned;
  for (let i = 0; i < 15; i++) {
    const existing = await dbGet(`SELECT id FROM users WHERE username = ?`, [candidate]);
    if (!existing) return candidate;
    candidate = `${cleaned.slice(0, 11)}_${Math.floor(1000 + Math.random() * 9000)}`;
  }
  return `player_${crypto.randomBytes(3).toString('hex')}`;
}

async function findOrCreateOAuthUser(provider, oauthId, displayName, email) {
  const existing = await dbGet(
    `SELECT * FROM users WHERE oauth_provider = ? AND oauth_id = ?`,
    [provider, String(oauthId)]
  );
  if (existing) {
    return sanitizeUser(existing);
  }

  const baseName = displayName || (email ? email.split('@')[0] : `${provider}_user`);
  const username = await generateUniqueUsername(baseName);
  const avatarMap = { google: 'queen', facebook: 'rook', apple: 'king' };
  const avatar = avatarMap[provider] || 'knight';

  const inserted = await dbRun(
    `INSERT INTO users (username, password_hash, email, oauth_provider, oauth_id, dob, gender, avatar, elo)
     VALUES (?, NULL, ?, ?, ?, '2000-01-01', 'other', ?, 1200)`,
    [username, email || null, provider, String(oauthId), avatar]
  );

  const created = await dbGet(`SELECT * FROM users WHERE id = ?`, [inserted.lastID]);
  return sanitizeUser(created);
}

// ==================== STOCKFISH API ROUTES ====================

app.post('/api/stockfish/eval', async (req, res) => {
  const { fen, depth } = req.body || {};
  if (!fen || typeof fen !== 'string') {
    return res.status(400).json({ error: 'Thiếu dữ liệu FEN.' });
  }
  try {
    const result = await queryStockfishApi(fen, depth || 12);
    res.json(result);
  } catch (e) {
    res.status(400).json({ error: e.message || 'Không thể phân tích vị trí cờ.' });
  }
});

// ==================== AUTH & REMEMBER ME ROUTES ====================

app.get('/api/auth/me', async (req, res) => {
  try {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    const sess = await getUserFromSessionToken(token);
    if (!sess) {
      return res.json({ authenticated: false, user: null });
    }
    res.json({ authenticated: true, user: sess.user, remember: sess.remember });
  } catch {
    res.json({ authenticated: false, user: null });
  }
});

app.post('/api/register', async (req, res) => {
  const { username, password, dob, gender, nationality, avatar, remember } = req.body || {};
  const validGenders = ['male', 'female', 'non-binary', 'transgender', 'other'];
  const cleanUser = typeof username === 'string' ? username.trim() : '';

  if (!cleanUser || cleanUser.length < 3 || cleanUser.length > 24 || !/^[a-zA-Z0-9_.-]+$/.test(cleanUser)) {
    return res.status(400).json({ error: 'Tên tài khoản cần từ 3-24 ký tự (chữ, số, _, ., -).' });
  }
  if (!password || typeof password !== 'string' || password.length < 4) {
    return res.status(400).json({ error: 'Mật khẩu phải có ít nhất 4 ký tự.' });
  }

  const finalGender = validGenders.includes(gender) ? gender : 'other';
  const finalDob = dob || '2000-01-01';
  const cleanNat = String(nationality || 'VN').toUpperCase();
  const finalNat = VALID_COUNTRY_CODES.has(cleanNat) ? cleanNat : 'VN';
  const finalAvatar = avatar || 'knight';

  try {
    const hash = await bcrypt.hash(password, 10);
    const result = await dbRun(
      `INSERT INTO users (username, password_hash, dob, gender, nationality, avatar, elo) VALUES (?, ?, ?, ?, ?, ?, 1200)`,
      [cleanUser, hash, finalDob, finalGender, finalNat, finalAvatar]
    );
    const created = await dbGet(`SELECT * FROM users WHERE id = ?`, [result.lastID]);
    await createSessionForUser(res, created.id, Boolean(remember));
    res.json(sanitizeUser(created));
  } catch (e) {
    if (String(e.message || '').includes('UNIQUE')) {
      return res.status(400).json({ error: 'Tên tài khoản đã tồn tại!' });
    }
    res.status(500).json({ error: 'Lỗi máy chủ khi đăng ký!' });
  }
});

app.post('/api/login', async (req, res) => {
  const { username, password, remember } = req.body || {};
  const cleanUser = typeof username === 'string' ? username.trim() : '';
  if (!cleanUser || !password) {
    return res.status(400).json({ error: 'Vui lòng nhập đầy đủ tài khoản và mật khẩu.' });
  }

  try {
    const user = await dbGet(`SELECT * FROM users WHERE username = ?`, [cleanUser]);
    if (!user || !user.password_hash) {
      return res.status(401).json({ error: 'Sai tài khoản hoặc mật khẩu!' });
    }
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Sai tài khoản hoặc mật khẩu!' });
    }

    await createSessionForUser(res, user.id, Boolean(remember));
    res.json(sanitizeUser(user));
  } catch {
    res.status(500).json({ error: 'Lỗi máy chủ khi đăng nhập!' });
  }
});

app.post('/api/auth/logout', requireSafeOrigin, async (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (token) {
    await dbRun(`DELETE FROM sessions WHERE token_hash = ?`, [sha256Hex(token)]).catch(() => {});
  }
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// Cryptographic verification of Firebase Auth ID Tokens (RS256 against Google x509 public certs)
let cachedFirebaseCerts = { certs: null, expiresAt: 0 };

async function getFirebasePublicCerts() {
  if (cachedFirebaseCerts.certs && Date.now() < cachedFirebaseCerts.expiresAt) {
    return cachedFirebaseCerts.certs;
  }
  const resp = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  if (!resp.ok) throw new Error('Không thể tải khoá xác thực Firebase từ Google.');
  const cc = resp.headers.get('cache-control') || '';
  const match = cc.match(/max-age=(\d+)/i);
  const maxAgeMs = match ? Number(match[1]) * 1000 : 3600 * 1000;
  const certs = await resp.json();
  cachedFirebaseCerts = { certs, expiresAt: Date.now() + Math.max(60000, maxAgeMs) };
  return certs;
}

async function verifyFirebaseIdToken(idToken) {
  const fbCfg = readFirebaseClientConfig();
  if (!fbCfg || !fbCfg.projectId) {
    throw new Error('Firebase chưa được cấu hình trên máy chủ.');
  }
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) throw new Error('Firebase ID token không hợp lệ.');

  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Thuật toán ký Firebase token không hợp lệ.');
  }

  const certs = await getFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Không tìm thấy chứng chỉ công khai khớp với Firebase token.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  const sigBuf = Buffer.from(parts[2], 'base64url');
  if (!verifier.verify(certPem, sigBuf)) {
    throw new Error('Chữ ký Firebase ID token không hợp lệ.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== fbCfg.projectId) throw new Error('Firebase token audience không khớp.');
  if (payload.iss !== `https://securetoken.google.com/${fbCfg.projectId}`) throw new Error('Firebase token issuer không khớp.');
  if (!payload.sub || typeof payload.sub !== 'string') throw new Error('Firebase token thiếu UID.');
  if (!payload.exp || payload.exp <= nowSec) throw new Error('Firebase token đã hết hạn.');
  return payload;
}

app.post('/api/auth/firebase', requireSafeOrigin, async (req, res) => {
  try {
    const authHeader = String(req.headers.authorization || '');
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!idToken) {
      return res.status(401).json({ error: 'Thiếu Firebase ID token.' });
    }
    const decoded = await verifyFirebaseIdToken(idToken);
    const body = req.body || {};
    const signInProvider = decoded.firebase?.sign_in_provider || '';
    const providerMap = {
      'google.com': 'google',
      'facebook.com': 'facebook',
      'apple.com': 'apple'
    };
    const requestedProvider = ['google', 'facebook', 'apple'].includes(body.provider) ? body.provider : 'google';
    const provider = providerMap[signInProvider] || requestedProvider;

    const displayName = decoded.name || body.displayName || (decoded.email ? decoded.email.split('@')[0] : `${provider}_player`);
    const email = decoded.email || body.email || null;

    const user = await findOrCreateOAuthUser(provider, `fb_${decoded.sub}`, displayName, email);
    await createSessionForUser(res, user.id, body.remember !== false);
    res.json(user);
  } catch (err) {
    console.error('Firebase Auth verify error:', err);
    res.status(401).json({ error: err.message || 'Xác thực Firebase thất bại.' });
  }
});

// Guest Mode Instant Play
app.post('/api/auth/guest', requireSafeOrigin, async (req, res) => {
  try {
    const rawAlias = String(req.body?.nickname || '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 12);
    const baseName = rawAlias ? `Guest_${rawAlias}` : `Guest_${Math.floor(1000 + Math.random() * 9000)}`;
    const username = await generateUniqueUsername(baseName);
    const guestOauthId = `guest_${crypto.randomBytes(8).toString('hex')}`;
    const inserted = await dbRun(
      `INSERT INTO users (username, password_hash, email, oauth_provider, oauth_id, dob, gender, nationality, avatar, elo)
       VALUES (?, NULL, NULL, 'guest', ?, '2000-01-01', 'other', 'VN', 'pawn', 1200)`,
      [username, guestOauthId]
    );
    const created = await dbGet(`SELECT * FROM users WHERE id = ?`, [inserted.lastID]);
    await createSessionForUser(res, created.id, false);
    res.json(sanitizeUser(created));
  } catch (err) {
    console.error('Guest login error:', err);
    res.status(500).json({ error: 'Không thể khởi tạo phiên Khách (Guest).' });
  }
});

// Delete own account after strict password verification
app.post('/api/auth/delete-account', requireAuth, requireSafeOrigin, async (req, res) => {
  const { password } = req.body || {};
  try {
    const fullUser = await dbGet(`SELECT * FROM users WHERE id = ?`, [req.user.id]);
    if (!fullUser) {
      return res.status(404).json({ error: 'Tài khoản không tồn tại.' });
    }

    if (fullUser.password_hash) {
      if (!password || typeof password !== 'string') {
        return res.status(400).json({ error: 'Vui lòng nhập mật khẩu để xác nhận xoá tài khoản.' });
      }
      const valid = await bcrypt.compare(password, fullUser.password_hash);
      if (!valid) {
        return res.status(401).json({ error: 'Mật khẩu không chính xác! Không thể xoá tài khoản.' });
      }
    } else {
      // OAuth-only account without password: require exact username confirmation in the password field
      if (!password || String(password).trim() !== fullUser.username) {
        return res.status(400).json({
          error: `Tài khoản đăng nhập qua ${fullUser.oauth_provider || 'OAuth'} không dùng mật khẩu. Hãy nhập chính xác tên tài khoản "${fullUser.username}" để xác nhận xoá.`
        });
      }
    }

    const uid = fullUser.id;
    // Remove dependent rows cleanly using parameterized queries
    await dbRun(`DELETE FROM sessions WHERE user_id = ?`, [uid]);
    await dbRun(`DELETE FROM relationships WHERE user_id = ? OR target_id = ?`, [uid, uid]);
    await dbRun(`DELETE FROM puzzle_progress WHERE user_id = ?`, [uid]);
    await dbRun(`DELETE FROM tournament_participants WHERE user_id = ?`, [uid]);
    await dbRun(`DELETE FROM tournament_matches WHERE white_id = ? OR black_id = ?`, [uid, uid]);
    await dbRun(`DELETE FROM match_history WHERE white_id = ? OR black_id = ?`, [uid, uid]);
    await dbRun(`DELETE FROM users WHERE id = ?`, [uid]);

    // Disconnect active socket if present
    const active = onlineUsers.get(uid);
    if (active) {
      onlineUsers.delete(uid);
      io.emit('online_users_update', Array.from(onlineUsers.values()));
    }

    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ deleted: true });
  } catch (err) {
    console.error('Delete account error:', err);
    res.status(500).json({ error: 'Lỗi máy chủ khi xoá tài khoản.' });
  }
});

// ==================== OAUTH 2.0 (GOOGLE, FACEBOOK, APPLE) ====================

app.get('/api/auth/providers', (_req, res) => {
  const configs = getProviderConfigs();
  const summary = {};
  for (const [key, cfg] of Object.entries(configs)) {
    summary[key] = {
      name: cfg.name,
      configured: Boolean(cfg.clientId && cfg.clientSecret),
      callbackUrl: getRedirectUri(cfg.callbackPath),
      secretNames: cfg.secretNames
    };
  }
  res.json(summary);
});

app.get('/api/auth/oauth/:provider/url', (req, res) => {
  const provider = String(req.params.provider || '').toLowerCase();
  const configs = getProviderConfigs();
  const cfg = configs[provider];
  if (!cfg) {
    return res.status(404).json({ error: 'Nhà cung cấp đăng nhập không được hỗ trợ.' });
  }
  if (!cfg.clientId || !cfg.clientSecret) {
    return res.status(400).json({
      error: `Chưa cấu hình ${cfg.name} OAuth. Vui lòng thêm ${cfg.secretNames.join(' và ')} trong Settings > Secrets.`,
      callbackUrl: getRedirectUri(cfg.callbackPath),
      secretNames: cfg.secretNames
    });
  }

  const remember = req.query.remember !== '0';
  const { state, nonce } = createOAuthState(provider, remember);
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000
  });

  const redirectUri = getRedirectUri(cfg.callbackPath);
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: cfg.scope,
    state
  });

  if (provider === 'google') {
    params.set('access_type', 'offline');
    params.set('prompt', 'select_account');
  } else if (provider === 'apple') {
    params.set('response_mode', 'form_post');
  }

  res.json({ url: `${cfg.authorizeUrl}?${params.toString()}` });
});

// Google OAuth callback
app.get(['/auth/callback/google', '/auth/callback/google/'], async (req, res) => {
  const error = typeof req.query.error === 'string' ? req.query.error : undefined;
  const code = typeof req.query.code === 'string' ? req.query.code : undefined;
  const state = typeof req.query.state === 'string' ? req.query.state : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME];
  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const stateEntry = consumeOAuthState(state, stateNonce, 'google');
  if (error || !code || !stateEntry) {
    return res.status(400).type('html').send(renderOAuthCallbackHtml(false, error || 'Phiên OAuth Google không hợp lệ.'));
  }

  try {
    const cfg = getProviderConfigs().google;
    const tokenResp = await fetch(cfg.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        code,
        redirect_uri: getRedirectUri(cfg.callbackPath)
      })
    });
    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Google token exchange failed');
    }

    const profileResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    const profile = await profileResp.json();
    if (!profileResp.ok || !profile.sub) {
      throw new Error('Không lấy được thông tin tài khoản Google.');
    }

    const user = await findOrCreateOAuthUser('google', profile.sub, profile.name, profile.email);
    await createSessionForUser(res, user.id, stateEntry.remember);
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Google OAuth error:', err);
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'Đăng nhập Google thất bại.'));
  }
});

// Facebook OAuth callback
app.get(['/auth/callback/facebook', '/auth/callback/facebook/'], async (req, res) => {
  const error = typeof req.query.error === 'string' ? req.query.error : undefined;
  const code = typeof req.query.code === 'string' ? req.query.code : undefined;
  const state = typeof req.query.state === 'string' ? req.query.state : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME];
  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const stateEntry = consumeOAuthState(state, stateNonce, 'facebook');
  if (error || !code || !stateEntry) {
    return res.status(400).type('html').send(renderOAuthCallbackHtml(false, error || 'Phiên OAuth Facebook không hợp lệ.'));
  }

  try {
    const cfg = getProviderConfigs().facebook;
    const tokenParams = new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: getRedirectUri(cfg.callbackPath),
      code
    });
    const tokenResp = await fetch(`${cfg.tokenUrl}?${tokenParams.toString()}`, {
      headers: { Accept: 'application/json' }
    });
    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error?.message || 'Facebook token exchange failed');
    }

    const profileResp = await fetch(
      `https://graph.facebook.com/me?fields=id,name,email&access_token=${encodeURIComponent(tokenData.access_token)}`
    );
    const profile = await profileResp.json();
    if (!profileResp.ok || !profile.id) {
      throw new Error('Không lấy được thông tin tài khoản Facebook.');
    }

    const user = await findOrCreateOAuthUser('facebook', profile.id, profile.name, profile.email);
    await createSessionForUser(res, user.id, stateEntry.remember);
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Facebook OAuth error:', err);
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'Đăng nhập Facebook thất bại.'));
  }
});

// Apple OAuth callback (supports both POST form_post and GET)
async function handleAppleCallback(req, res) {
  const payload = req.method === 'POST' ? (req.body || {}) : (req.query || {});
  const error = typeof payload.error === 'string' ? payload.error : undefined;
  const code = typeof payload.code === 'string' ? payload.code : undefined;
  const state = typeof payload.state === 'string' ? payload.state : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME];
  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const stateEntry = consumeOAuthState(state, stateNonce, 'apple');
  if (error || !code || !stateEntry) {
    return res.status(400).type('html').send(renderOAuthCallbackHtml(false, error || 'Phiên OAuth Apple không hợp lệ.'));
  }

  try {
    const cfg = getProviderConfigs().apple;
    const tokenResp = await fetch(cfg.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        code,
        redirect_uri: getRedirectUri(cfg.callbackPath)
      })
    });
    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.id_token) {
      throw new Error(tokenData.error || 'Apple token exchange failed');
    }

    const claims = decodeJwtPayload(tokenData.id_token);
    if (!claims || !claims.sub) {
      throw new Error('Apple ID token không hợp lệ.');
    }

    let displayName = null;
    if (payload.user) {
      try {
        const parsedUser = typeof payload.user === 'string' ? JSON.parse(payload.user) : payload.user;
        const first = parsedUser?.name?.firstName || '';
        const last = parsedUser?.name?.lastName || '';
        displayName = `${first} ${last}`.trim() || null;
      } catch {
        // Ignore optional name parse error
      }
    }

    const user = await findOrCreateOAuthUser('apple', claims.sub, displayName, claims.email);
    await createSessionForUser(res, user.id, stateEntry.remember);
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Apple OAuth error:', err);
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'Đăng nhập Apple thất bại.'));
  }
}

app.get(['/auth/callback/apple', '/auth/callback/apple/'], handleAppleCallback);
app.post(['/auth/callback/apple', '/auth/callback/apple/'], handleAppleCallback);

// ==================== USER, PROFILE, LEADERBOARD ====================

app.get('/api/leaderboard', async (_req, res) => {
  try {
    const rows = await dbAll(
      `SELECT id, username, avatar, nationality, elo, wins, losses, draws
       FROM users
       ORDER BY elo DESC, wins DESC
       LIMIT 30`
    );
    res.json(rows.map((r) => ({ ...r, online: onlineUsers.has(r.id) })));
  } catch {
    res.status(500).json({ error: 'Không thể tải bảng xếp hạng.' });
  }
});

app.get('/api/users/search', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json([]);
  try {
    const rows = await dbAll(
      `SELECT u.id, u.username, u.avatar, u.nationality, u.elo, u.wins, u.losses, u.draws
       FROM users u
       WHERE u.username LIKE ? AND u.id != ?
         AND NOT EXISTS (
           SELECT 1 FROM relationships r
           WHERE r.user_id = u.id AND r.target_id = ? AND r.status = 'blocked'
         )
       ORDER BY u.elo DESC
       LIMIT 15`,
      [`%${q}%`, req.user.id, req.user.id]
    );
    res.json(rows.map((r) => ({ ...r, online: onlineUsers.has(r.id) })));
  } catch {
    res.status(500).json({ error: 'Lỗi tìm kiếm người chơi.' });
  }
});

// Full user profile (all non-password information)
app.get('/api/users/:username', async (req, res) => {
  const username = String(req.params.username || '').trim();
  try {
    const user = await dbGet(
      `SELECT id, username, email, dob, gender, nationality, avatar, elo, wins, losses, draws, oauth_provider, created_at,
              CASE WHEN password_hash IS NOT NULL THEN 1 ELSE 0 END AS has_pw
       FROM users WHERE username = ?`,
      [username]
    );
    if (!user) return res.status(404).json({ error: 'Không tìm thấy hồ sơ người chơi!' });

    const history = await dbAll(
      `SELECT m.*, uw.username AS white_name, ub.username AS black_name
       FROM match_history m
       JOIN users uw ON uw.id = m.white_id
       JOIN users ub ON ub.id = m.black_id
       WHERE m.white_id = ? OR m.black_id = ?
       ORDER BY m.created_at DESC
       LIMIT 12`,
      [user.id, user.id]
    );

    const puzzlesRow = await dbGet(`SELECT COUNT(*) AS cnt FROM puzzle_progress WHERE user_id = ?`, [user.id]);
    const trnRow = await dbGet(`SELECT COUNT(*) AS cnt FROM tournament_participants WHERE user_id = ?`, [user.id]);
    const friendsRow = await dbGet(
      `SELECT COUNT(*) AS cnt FROM relationships WHERE (user_id = ? OR target_id = ?) AND status = 'accepted'`,
      [user.id, user.id]
    );

    const onlineMeta = onlineUsers.get(user.id);
    const sanitized = sanitizeUser({ ...user, password_hash: user.has_pw ? 'set' : null });

    res.json({
      ...sanitized,
      online: Boolean(onlineMeta),
      serverRegion: onlineMeta?.serverRegion || 'Offline',
      puzzlesSolvedCount: puzzlesRow?.cnt || 0,
      tournamentsJoined: trnRow?.cnt || 0,
      friendsCount: friendsRow?.cnt || 0,
      history
    });
  } catch {
    res.status(500).json({ error: 'Lỗi tải hồ sơ.' });
  }
});

app.post('/api/profile/update', requireAuth, requireSafeOrigin, async (req, res) => {
  const { dob, gender, nationality, email, avatar } = req.body || {};
  const validGenders = ['male', 'female', 'non-binary', 'transgender', 'other'];
  const allowedAvatars = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];

  try {
    const current = await dbGet(`SELECT * FROM users WHERE id = ?`, [req.user.id]);
    if (!current) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });

    const nextDob = typeof dob === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dob) ? dob : current.dob;
    const nextGender = validGenders.includes(gender) ? gender : current.gender;
    const cleanNat = String(nationality || current.nationality || 'VN').toUpperCase();
    const nextNat = VALID_COUNTRY_CODES.has(cleanNat) ? cleanNat : (current.nationality || 'VN');
    const nextAvatar = allowedAvatars.includes(avatar) ? avatar : current.avatar;
    const nextEmail = typeof email === 'string' ? (email.trim().slice(0, 120) || null) : current.email;

    await dbRun(
      `UPDATE users SET dob = ?, gender = ?, nationality = ?, email = ?, avatar = ? WHERE id = ?`,
      [nextDob, nextGender, nextNat, nextEmail, nextAvatar, req.user.id]
    );

    const updated = sanitizeUser(await dbGet(`SELECT * FROM users WHERE id = ?`, [req.user.id]));
    if (onlineUsers.has(req.user.id)) {
      Object.assign(onlineUsers.get(req.user.id), updated);
      io.emit('online_users_update', Array.from(onlineUsers.values()));
    }
    res.json({ success: true, user: updated });
  } catch {
    res.status(500).json({ error: 'Không thể cập nhật thông tin hồ sơ.' });
  }
});

app.post('/api/avatar', requireAuth, requireSafeOrigin, async (req, res) => {
  const allowed = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];
  const avatar = allowed.includes(req.body?.avatar) ? req.body.avatar : 'knight';
  try {
    await dbRun(`UPDATE users SET avatar = ? WHERE id = ?`, [avatar, req.user.id]);
    if (onlineUsers.has(req.user.id)) {
      onlineUsers.get(req.user.id).avatar = avatar;
      io.emit('online_users_update', Array.from(onlineUsers.values()));
    }
    res.json({ success: true, avatar });
  } catch {
    res.status(500).json({ error: 'Không thể cập nhật biểu tượng.' });
  }
});

// ==================== SOCIAL: FRIENDS, UNFRIEND, BLOCK ====================

app.get('/api/social', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const rows = await dbAll(
      `SELECT r.user_id, r.target_id, r.status,
              u1.username AS sender_name, u1.avatar AS sender_avatar, u1.elo AS sender_elo,
              u2.username AS target_name, u2.avatar AS target_avatar, u2.elo AS target_elo
       FROM relationships r
       JOIN users u1 ON r.user_id = u1.id
       JOIN users u2 ON r.target_id = u2.id
       WHERE r.user_id = ? OR r.target_id = ?
       ORDER BY r.updated_at DESC`,
      [userId, userId]
    );
    const enriched = rows.map((r) => {
      const isSender = r.user_id === userId;
      const otherId = isSender ? r.target_id : r.user_id;
      return {
        ...r,
        otherId,
        otherOnline: onlineUsers.has(otherId)
      };
    });
    res.json(enriched);
  } catch {
    res.status(500).json({ error: 'Không thể tải danh sách bạn bè.' });
  }
});

app.post('/api/friends/request', requireAuth, requireSafeOrigin, async (req, res) => {
  const userId = req.user.id;
  const targetUsername = String(req.body?.targetUsername || '').trim();
  if (!targetUsername) return res.status(400).json({ error: 'Vui lòng nhập tên người chơi.' });

  try {
    const target = await dbGet(`SELECT id, username FROM users WHERE username = ?`, [targetUsername]);
    if (!target) return res.status(404).json({ error: 'Không tìm thấy người chơi này!' });
    if (target.id === userId) return res.status(400).json({ error: 'Không thể tự kết bạn với chính mình!' });

    const blocked = await dbGet(
      `SELECT * FROM relationships
       WHERE ((user_id = ? AND target_id = ?) OR (user_id = ? AND target_id = ?)) AND status = 'blocked'`,
      [userId, target.id, target.id, userId]
    );
    if (blocked) return res.status(403).json({ error: 'Không thể gửi lời mời do trạng thái chặn!' });

    const existing = await dbGet(
      `SELECT * FROM relationships
       WHERE (user_id = ? AND target_id = ?) OR (user_id = ? AND target_id = ?)`,
      [userId, target.id, target.id, userId]
    );
    if (existing && existing.status === 'accepted') {
      return res.status(400).json({ error: 'Hai bạn đã là bạn bè!' });
    }
    if (existing && existing.status === 'pending' && existing.user_id === target.id) {
      // Mutual request -> auto accept!
      await dbRun(`UPDATE relationships SET status = 'accepted', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [existing.id]);
    } else {
      await dbRun(
        `INSERT INTO relationships (user_id, target_id, status, updated_at) VALUES (?, ?, 'pending', CURRENT_TIMESTAMP)
         ON CONFLICT(user_id, target_id) DO UPDATE SET status = 'pending', updated_at = CURRENT_TIMESTAMP`,
        [userId, target.id]
      );
    }

    const targetOnline = onlineUsers.get(target.id);
    if (targetOnline) io.to(targetOnline.socketId).emit('social_refresh');
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Lỗi gửi lời mời kết bạn!' });
  }
});

app.post('/api/friends/accept', requireAuth, requireSafeOrigin, async (req, res) => {
  const userId = req.user.id;
  const senderId = Number(req.body?.senderId);
  if (!senderId) return res.status(400).json({ error: 'Thiếu ID người gửi.' });

  try {
    await dbRun(
      `UPDATE relationships SET status = 'accepted', updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ? AND target_id = ? AND status = 'pending'`,
      [senderId, userId]
    );
    const senderOnline = onlineUsers.get(senderId);
    if (senderOnline) io.to(senderOnline.socketId).emit('social_refresh');
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Lỗi xác nhận kết bạn!' });
  }
});

app.post('/api/friends/unfriend', requireAuth, requireSafeOrigin, async (req, res) => {
  const userId = req.user.id;
  const otherId = Number(req.body?.otherId);
  if (!otherId) return res.status(400).json({ error: 'Thiếu ID người chơi.' });

  try {
    await dbRun(
      `DELETE FROM relationships
       WHERE ((user_id = ? AND target_id = ?) OR (user_id = ? AND target_id = ?))
         AND status IN ('accepted', 'pending')`,
      [userId, otherId, otherId, userId]
    );
    const otherOnline = onlineUsers.get(otherId);
    if (otherOnline) io.to(otherOnline.socketId).emit('social_refresh');
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Lỗi huỷ kết bạn!' });
  }
});

app.post('/api/friends/block', requireAuth, requireSafeOrigin, async (req, res) => {
  const userId = req.user.id;
  const targetId = Number(req.body?.targetId);
  if (!targetId || targetId === userId) return res.status(400).json({ error: 'ID người chơi không hợp lệ.' });

  try {
    await dbRun(
      `DELETE FROM relationships WHERE (user_id = ? AND target_id = ?) OR (user_id = ? AND target_id = ?)`,
      [userId, targetId, targetId, userId]
    );
    await dbRun(
      `INSERT INTO relationships (user_id, target_id, status, updated_at) VALUES (?, ?, 'blocked', CURRENT_TIMESTAMP)`,
      [userId, targetId]
    );
    const targetOnline = onlineUsers.get(targetId);
    if (targetOnline) io.to(targetOnline.socketId).emit('social_refresh');
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Lỗi chặn người chơi!' });
  }
});

app.post('/api/friends/unblock', requireAuth, requireSafeOrigin, async (req, res) => {
  const userId = req.user.id;
  const targetId = Number(req.body?.targetId);
  if (!targetId) return res.status(400).json({ error: 'Thiếu ID người chơi.' });

  try {
    await dbRun(
      `DELETE FROM relationships WHERE user_id = ? AND target_id = ? AND status = 'blocked'`,
      [userId, targetId]
    );
    const targetOnline = onlineUsers.get(targetId);
    if (targetOnline) io.to(targetOnline.socketId).emit('social_refresh');
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Lỗi gỡ chặn!' });
  }
});

// ==================== PUZZLES / LEARN PROGRESS ====================

app.get('/api/puzzles/progress', requireAuth, async (req, res) => {
  try {
    const rows = await dbAll(`SELECT puzzle_id, solved_at FROM puzzle_progress WHERE user_id = ?`, [req.user.id]);
    res.json(rows.map((r) => r.puzzle_id));
  } catch {
    res.status(500).json({ error: 'Không thể tải tiến độ bài tập.' });
  }
});

app.post('/api/puzzles/solve', requireAuth, requireSafeOrigin, async (req, res) => {
  const puzzleId = String(req.body?.puzzleId || '').trim().slice(0, 64);
  if (!puzzleId) return res.status(400).json({ error: 'Thiếu mã bài tập.' });
  try {
    await dbRun(
      `INSERT OR IGNORE INTO puzzle_progress (user_id, puzzle_id) VALUES (?, ?)`,
      [req.user.id, puzzleId]
    );
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Lỗi lưu tiến độ.' });
  }
});

// ==================== TOURNAMENT SYSTEM ====================

async function getAllTournamentsEnriched() {
  const list = await dbAll(
    `SELECT t.*, u.username AS creator_name
     FROM tournaments t
     JOIN users u ON u.id = t.creator_id
     ORDER BY CASE t.status WHEN 'running' THEN 0 WHEN 'open' THEN 1 ELSE 2 END, t.created_at DESC
     LIMIT 30`
  );

  for (const t of list) {
    t.participants = await dbAll(
      `SELECT tp.*, u.username, u.avatar, u.elo
       FROM tournament_participants tp
       JOIN users u ON u.id = tp.user_id
       WHERE tp.tournament_id = ?
       ORDER BY tp.points DESC, tp.wins DESC, u.elo DESC`,
      [t.id]
    );
    t.matches = await dbAll(
      `SELECT tm.*, uw.username AS white_name, ub.username AS black_name
       FROM tournament_matches tm
       JOIN users uw ON uw.id = tm.white_id
       JOIN users ub ON ub.id = tm.black_id
       WHERE tm.tournament_id = ?
       ORDER BY tm.round DESC, tm.id ASC`,
      [t.id]
    );
  }
  return list;
}

async function broadcastTournaments() {
  try {
    const list = await getAllTournamentsEnriched();
    io.emit('tournaments_update', list);
  } catch {
    // ignore broadcast error
  }
}

function createRoomInstance({ whiteUser, blackUser, serverRegion, variant, clockMode, baseSeconds, incrementSeconds, delaySeconds, rated, tournamentId, tournamentMatchId }) {
  const roomId = (tournamentId ? 'T' : 'R') + Math.floor(1000 + Math.random() * 9000);
  const clampedBase = Math.max(10, Math.min(86400, Number(baseSeconds) || 600));
  const clampedInc = Math.max(0, Math.min(600, Number(incrementSeconds) || 0));
  const clampedDelay = Math.max(0, Math.min(60, Number(delaySeconds) || 0));
  const cleanVariant = VARIANT_META[variant] ? variant : 'standard';
  const engine = new VariantChess(cleanVariant);

  const room = {
    id: roomId,
    serverRegion: serverRegion || 'ASIA-VN',
    variant: cleanVariant,
    white: whiteUser,
    black: blackUser || null,
    engine,
    clockMode: clockMode || 'auto',
    rated: rated !== false,
    baseSeconds: clampedBase,
    incrementSeconds: clampedInc,
    delaySeconds: clampedDelay,
    whiteTime: clampedBase,
    blackTime: clampedBase,
    whiteDelayLeft: clampedDelay,
    blackDelayLeft: clampedDelay,
    activeClock: 'w',
    drawOfferBy: null,
    movesHistory: [],
    ended: false,
    interval: null,
    tournamentId: tournamentId || null,
    tournamentMatchId: tournamentMatchId || null
  };
  rooms.set(roomId, room);
  return room;
}

function startRoomClock(room) {
  if (room.interval) clearInterval(room.interval);
  room.interval = setInterval(() => {
    if (room.ended) {
      clearInterval(room.interval);
      return;
    }
    if (room.activeClock === 'w') {
      if (room.whiteDelayLeft > 0) {
        room.whiteDelayLeft--;
      } else {
        room.whiteTime--;
        if (room.whiteTime <= 0) {
          endGameAndCalculateElo(room.id, 'b', 'Hết giờ (Timeout)');
          return;
        }
      }
    } else {
      if (room.blackDelayLeft > 0) {
        room.blackDelayLeft--;
      } else {
        room.blackTime--;
        if (room.blackTime <= 0) {
          endGameAndCalculateElo(room.id, 'w', 'Hết giờ (Timeout)');
          return;
        }
      }
    }
    io.to(room.id).emit('clock_tick', {
      whiteTime: room.whiteTime,
      blackTime: room.blackTime,
      activeClock: room.activeClock
    });
  }, 1000);
}

async function pairTournamentRound(tournament, roundNum) {
  const activePlayers = await dbAll(
    `SELECT tp.user_id, u.username, u.avatar, u.elo, u.wins, u.losses, u.draws
     FROM tournament_participants tp
     JOIN users u ON u.id = tp.user_id
     WHERE tp.tournament_id = ? AND tp.eliminated = 0
     ORDER BY tp.points DESC, u.elo DESC`,
    [tournament.id]
  );

  if (activePlayers.length < 2) {
    const winner = activePlayers[0];
    await dbRun(
      `UPDATE tournaments SET status = 'finished', winner_username = ? WHERE id = ?`,
      [winner ? winner.username : null, tournament.id]
    );
    await broadcastTournaments();
    return;
  }

  for (let i = 0; i + 1 < activePlayers.length; i += 2) {
    const p1 = activePlayers[i];
    const p2 = activePlayers[i + 1];
    const matchRes = await dbRun(
      `INSERT INTO tournament_matches (tournament_id, round, white_id, black_id, status) VALUES (?, ?, ?, ?, 'playing')`,
      [tournament.id, roundNum, p1.user_id, p2.user_id]
    );

    const whiteUser = { id: p1.user_id, username: p1.username, avatar: p1.avatar, elo: p1.elo, wins: p1.wins, losses: p1.losses, draws: p1.draws };
    const blackUser = { id: p2.user_id, username: p2.username, avatar: p2.avatar, elo: p2.elo, wins: p2.wins, losses: p2.losses, draws: p2.draws };

    const room = createRoomInstance({
      whiteUser,
      blackUser,
      serverRegion: 'TOURNAMENT',
      clockMode: 'auto',
      baseSeconds: tournament.base_seconds,
      incrementSeconds: tournament.increment_seconds,
      delaySeconds: 0,
      rated: Boolean(tournament.rated),
      tournamentId: tournament.id,
      tournamentMatchId: matchRes.lastID
    });

    await dbRun(`UPDATE tournament_matches SET room_id = ? WHERE id = ?`, [room.id, matchRes.lastID]);
    startRoomClock(room);

    // Join sockets of both players if online and alert them
    const s1 = onlineUsers.get(p1.user_id);
    const s2 = onlineUsers.get(p2.user_id);
    const payload = {
      tournamentId: tournament.id,
      tournamentName: tournament.name,
      round: roundNum,
      room: serializeRoom(room)
    };
    if (s1) {
      const sock1 = io.sockets.sockets.get(s1.socketId);
      if (sock1) sock1.join(room.id);
      io.to(s1.socketId).emit('tournament_match_ready', payload);
    }
    if (s2) {
      const sock2 = io.sockets.sockets.get(s2.socketId);
      if (sock2) sock2.join(room.id);
      io.to(s2.socketId).emit('tournament_match_ready', payload);
    }
  }

  // If odd number of players, last player gets a bye (+2 pts)
  if (activePlayers.length % 2 === 1) {
    const byePlayer = activePlayers[activePlayers.length - 1];
    await dbRun(
      `UPDATE tournament_participants SET points = points + 2, wins = wins + 1 WHERE tournament_id = ? AND user_id = ?`,
      [tournament.id, byePlayer.user_id]
    );
  }

  io.emit('rooms_update', getPublicRooms());
  await broadcastTournaments();
}

async function handleTournamentMatchEnd(room, winnerColor) {
  if (!room.tournamentId || !room.tournamentMatchId) return;
  try {
    const t = await dbGet(`SELECT * FROM tournaments WHERE id = ?`, [room.tournamentId]);
    if (!t || t.status !== 'running') return;

    const resultStr = winnerColor === 'w' ? '1-0' : winnerColor === 'b' ? '0-1' : '1/2-1/2';
    await dbRun(
      `UPDATE tournament_matches SET status = 'finished', result = ? WHERE id = ?`,
      [resultStr, room.tournamentMatchId]
    );

    if (winnerColor === 'w') {
      const wRow = await dbGet(`SELECT streak FROM tournament_participants WHERE tournament_id = ? AND user_id = ?`, [t.id, room.white.id]);
      const bonus = t.format === 'arena' && (wRow?.streak || 0) >= 2 ? 1 : 0;
      await dbRun(
        `UPDATE tournament_participants SET points = points + ?, wins = wins + 1, streak = streak + 1 WHERE tournament_id = ? AND user_id = ?`,
        [2 + bonus, t.id, room.white.id]
      );
      await dbRun(
        `UPDATE tournament_participants SET losses = losses + 1, streak = 0, eliminated = CASE WHEN ? = 'knockout' THEN 1 ELSE eliminated END WHERE tournament_id = ? AND user_id = ?`,
        [t.format, t.id, room.black.id]
      );
    } else if (winnerColor === 'b') {
      const bRow = await dbGet(`SELECT streak FROM tournament_participants WHERE tournament_id = ? AND user_id = ?`, [t.id, room.black.id]);
      const bonus = t.format === 'arena' && (bRow?.streak || 0) >= 2 ? 1 : 0;
      await dbRun(
        `UPDATE tournament_participants SET points = points + ?, wins = wins + 1, streak = streak + 1 WHERE tournament_id = ? AND user_id = ?`,
        [2 + bonus, t.id, room.black.id]
      );
      await dbRun(
        `UPDATE tournament_participants SET losses = losses + 1, streak = 0, eliminated = CASE WHEN ? = 'knockout' THEN 1 ELSE eliminated END WHERE tournament_id = ? AND user_id = ?`,
        [t.format, t.id, room.white.id]
      );
    } else {
      await dbRun(
        `UPDATE tournament_participants SET points = points + 1, draws = draws + 1, streak = 0 WHERE tournament_id = ? AND user_id IN (?, ?)`,
        [t.id, room.white.id, room.black.id]
      );
    }

    // Check if current round is finished
    const matchInfo = await dbGet(`SELECT round FROM tournament_matches WHERE id = ?`, [room.tournamentMatchId]);
    const currentRound = matchInfo?.round || 1;
    const remaining = await dbGet(
      `SELECT COUNT(*) AS cnt FROM tournament_matches WHERE tournament_id = ? AND round = ? AND status != 'finished'`,
      [t.id, currentRound]
    );

    if (remaining && remaining.cnt === 0) {
      if (t.format === 'knockout') {
        const alive = await dbAll(
          `SELECT tp.user_id, u.username FROM tournament_participants tp JOIN users u ON u.id = tp.user_id WHERE tp.tournament_id = ? AND tp.eliminated = 0`,
          [t.id]
        );
        if (alive.length <= 1) {
          await dbRun(
            `UPDATE tournaments SET status = 'finished', winner_username = ? WHERE id = ?`,
            [alive[0]?.username || null, t.id]
          );
        } else {
          await pairTournamentRound(t, currentRound + 1);
          return;
        }
      } else if (currentRound >= 3) {
        // Arena 3-round Swiss concludes automatically
        const leader = await dbGet(
          `SELECT u.username FROM tournament_participants tp JOIN users u ON u.id = tp.user_id
           WHERE tp.tournament_id = ? ORDER BY tp.points DESC, tp.wins DESC, u.elo DESC LIMIT 1`,
          [t.id]
        );
        await dbRun(
          `UPDATE tournaments SET status = 'finished', winner_username = ? WHERE id = ?`,
          [leader?.username || null, t.id]
        );
      } else {
        await pairTournamentRound(t, currentRound + 1);
        return;
      }
    }

    await broadcastTournaments();
  } catch (e) {
    console.error('Tournament match update error:', e);
  }
}

app.get('/api/tournaments', async (_req, res) => {
  try {
    const list = await getAllTournamentsEnriched();
    res.json(list);
  } catch {
    res.status(500).json({ error: 'Không thể tải danh sách giải đấu.' });
  }
});

app.post('/api/tournaments', requireAuth, requireSafeOrigin, async (req, res) => {
  const { name, format, baseSeconds, incrementSeconds, rated, maxPlayers } = req.body || {};
  const cleanName = String(name || '').trim().slice(0, 60);
  if (cleanName.length < 3) {
    return res.status(400).json({ error: 'Tên giải đấu cần ít nhất 3 ký tự.' });
  }
  const cleanFormat = format === 'knockout' ? 'knockout' : 'arena';
  const cleanBase = Math.max(60, Math.min(3600, Number(baseSeconds) || 300));
  const cleanInc = Math.max(0, Math.min(60, Number(incrementSeconds) || 3));
  const cleanMax = [4, 8, 16].includes(Number(maxPlayers)) ? Number(maxPlayers) : 8;
  const id = 'TRN-' + Math.floor(1000 + Math.random() * 9000);

  try {
    await dbRun(
      `INSERT INTO tournaments (id, name, creator_id, format, base_seconds, increment_seconds, rated, max_players, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')`,
      [id, cleanName, req.user.id, cleanFormat, cleanBase, cleanInc, rated !== false ? 1 : 0, cleanMax]
    );
    await dbRun(
      `INSERT OR IGNORE INTO tournament_participants (tournament_id, user_id) VALUES (?, ?)`,
      [id, req.user.id]
    );
    await broadcastTournaments();
    res.json({ success: true, id });
  } catch {
    res.status(500).json({ error: 'Không thể tạo giải đấu.' });
  }
});

app.post('/api/tournaments/:id/join', requireAuth, requireSafeOrigin, async (req, res) => {
  const id = req.params.id;
  try {
    const t = await dbGet(`SELECT * FROM tournaments WHERE id = ?`, [id]);
    if (!t) return res.status(404).json({ error: 'Giải đấu không tồn tại.' });
    if (t.status !== 'open') return res.status(400).json({ error: 'Giải đấu đã bắt đầu hoặc kết thúc.' });

    const countRow = await dbGet(`SELECT COUNT(*) AS cnt FROM tournament_participants WHERE tournament_id = ?`, [id]);
    if (countRow.cnt >= t.max_players) {
      return res.status(400).json({ error: 'Giải đấu đã đủ người tham gia.' });
    }

    await dbRun(`INSERT OR IGNORE INTO tournament_participants (tournament_id, user_id) VALUES (?, ?)`, [id, req.user.id]);
    await broadcastTournaments();
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Không thể tham gia giải đấu.' });
  }
});

app.post('/api/tournaments/:id/leave', requireAuth, requireSafeOrigin, async (req, res) => {
  const id = req.params.id;
  try {
    const t = await dbGet(`SELECT * FROM tournaments WHERE id = ?`, [id]);
    if (!t || t.status !== 'open') return res.status(400).json({ error: 'Không thể rời giải đấu lúc này.' });

    await dbRun(`DELETE FROM tournament_participants WHERE tournament_id = ? AND user_id = ?`, [id, req.user.id]);
    await broadcastTournaments();
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Lỗi rời giải đấu.' });
  }
});

app.post('/api/tournaments/:id/start', requireAuth, requireSafeOrigin, async (req, res) => {
  const id = req.params.id;
  try {
    const t = await dbGet(`SELECT * FROM tournaments WHERE id = ?`, [id]);
    if (!t) return res.status(404).json({ error: 'Giải đấu không tồn tại.' });
    if (t.creator_id !== req.user.id) return res.status(403).json({ error: 'Chỉ chủ giải đấu mới có thể bắt đầu.' });
    if (t.status !== 'open') return res.status(400).json({ error: 'Giải đấu không ở trạng thái chờ.' });

    const countRow = await dbGet(`SELECT COUNT(*) AS cnt FROM tournament_participants WHERE tournament_id = ?`, [id]);
    if (countRow.cnt < 2) {
      return res.status(400).json({ error: 'Cần ít nhất 2 kỳ thủ để bắt đầu giải đấu!' });
    }

    await dbRun(`UPDATE tournaments SET status = 'running' WHERE id = ?`, [id]);
    await pairTournamentRound(t, 1);
    res.json({ success: true });
  } catch (e) {
    console.error('Start tournament error:', e);
    res.status(500).json({ error: 'Không thể bắt đầu giải đấu.' });
  }
});

app.post('/api/tournaments/:id/finish', requireAuth, requireSafeOrigin, async (req, res) => {
  const id = req.params.id;
  try {
    const t = await dbGet(`SELECT * FROM tournaments WHERE id = ?`, [id]);
    if (!t) return res.status(404).json({ error: 'Giải đấu không tồn tại.' });
    if (t.creator_id !== req.user.id) return res.status(403).json({ error: 'Chỉ chủ giải đấu mới có thể kết thúc giải.' });

    const leader = await dbGet(
      `SELECT u.username FROM tournament_participants tp JOIN users u ON u.id = tp.user_id
       WHERE tp.tournament_id = ? ORDER BY tp.points DESC, tp.wins DESC, u.elo DESC LIMIT 1`,
      [id]
    );
    await dbRun(`UPDATE tournaments SET status = 'finished', winner_username = ? WHERE id = ?`, [leader?.username || null, id]);
    await broadcastTournaments();
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Không thể kết thúc giải đấu.' });
  }
});

// ==================== GAME END & ELO CALCULATION ====================

async function endGameAndCalculateElo(roomId, winnerColor, reason) {
  const room = rooms.get(roomId);
  if (!room || room.ended) return;
  room.ended = true;
  if (room.interval) {
    clearInterval(room.interval);
    room.interval = null;
  }

  const wPlayer = room.white;
  const bPlayer = room.black;
  if (!wPlayer || !bPlayer) return;

  // Fetch freshest ELO/stats from DB so formula is 100% accurate
  const dbW = await dbGet(`SELECT id, username, elo, wins, losses, draws FROM users WHERE id = ?`, [wPlayer.id]) || wPlayer;
  const dbB = await dbGet(`SELECT id, username, elo, wins, losses, draws FROM users WHERE id = ?`, [bPlayer.id]) || bPlayer;

  const isRated = room.rated !== false;
  let scoreW = 0.5;
  if (winnerColor === 'w') scoreW = 1;
  else if (winnerColor === 'b') scoreW = 0;

  const eloCalc = calculateEloResult(dbW, dbB, scoreW);
  const newEloW = isRated ? eloCalc.newEloW : dbW.elo;
  const newEloB = isRated ? eloCalc.newEloB : dbB.elo;
  const diffW = isRated ? eloCalc.diffW : 0;
  const diffB = isRated ? eloCalc.diffB : 0;

  if (isRated) {
    await dbRun(`UPDATE users SET elo = ? WHERE id = ?`, [newEloW, dbW.id]);
    await dbRun(`UPDATE users SET elo = ? WHERE id = ?`, [newEloB, dbB.id]);
    if (onlineUsers.has(dbW.id)) onlineUsers.get(dbW.id).elo = newEloW;
    if (onlineUsers.has(dbB.id)) onlineUsers.get(dbB.id).elo = newEloB;
  }

  if (winnerColor === 'w') {
    await dbRun(`UPDATE users SET wins = COALESCE(wins, 0) + 1 WHERE id = ?`, [dbW.id]);
    await dbRun(`UPDATE users SET losses = COALESCE(losses, 0) + 1 WHERE id = ?`, [dbB.id]);
  } else if (winnerColor === 'b') {
    await dbRun(`UPDATE users SET losses = COALESCE(losses, 0) + 1 WHERE id = ?`, [dbW.id]);
    await dbRun(`UPDATE users SET wins = COALESCE(wins, 0) + 1 WHERE id = ?`, [dbB.id]);
  } else {
    await dbRun(`UPDATE users SET draws = COALESCE(draws, 0) + 1 WHERE id = ?`, [dbW.id]);
    await dbRun(`UPDATE users SET draws = COALESCE(draws, 0) + 1 WHERE id = ?`, [dbB.id]);
  }

  await dbRun(
    `INSERT INTO match_history
      (white_id, black_id, winner_color, reason, variant, rated, white_elo_before, white_elo_after, black_elo_before, black_elo_after, tournament_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [dbW.id, dbB.id, winnerColor, reason, room.variant || 'standard', isRated ? 1 : 0, dbW.elo, newEloW, dbB.elo, newEloB, room.tournamentId || null]
  ).catch(() => {});

  const payload = {
    roomId,
    variant: room.variant || 'standard',
    winnerColor,
    reason,
    rated: isRated,
    tournamentId: room.tournamentId || null,
    movesHistory: room.movesHistory || [],
    white: {
      id: dbW.id,
      username: dbW.username,
      oldElo: dbW.elo,
      newElo: newEloW,
      diff: diffW,
      expected: eloCalc.expectedW,
      kFactor: eloCalc.kW,
      result: winnerColor === 'w' ? 'win' : winnerColor === 'b' ? 'loss' : 'draw'
    },
    black: {
      id: dbB.id,
      username: dbB.username,
      oldElo: dbB.elo,
      newElo: newEloB,
      diff: diffB,
      expected: eloCalc.expectedB,
      kFactor: eloCalc.kB,
      result: winnerColor === 'b' ? 'win' : winnerColor === 'w' ? 'loss' : 'draw'
    }
  };

  // Emit to room AND directly to both players so neither side ever misses the Win/Loss banner
  io.to(roomId).emit('game_over', payload);
  const wOnline = onlineUsers.get(dbW.id);
  const bOnline = onlineUsers.get(dbB.id);
  if (wOnline) io.to(wOnline.socketId).emit('game_over_direct', payload);
  if (bOnline) io.to(bOnline.socketId).emit('game_over_direct', payload);

  if (room.tournamentId) {
    await handleTournamentMatchEnd(room, winnerColor);
  }

  io.emit('online_users_update', Array.from(onlineUsers.values()));
  io.emit('rooms_update', getPublicRooms());
}

function getPublicRooms() {
  const list = [];
  rooms.forEach((r) => {
    if (!r.ended) {
      list.push({
        id: r.id,
        serverRegion: r.serverRegion,
        variant: r.variant || 'standard',
        white: r.white ? `${r.white.username} (${r.white.elo})` : 'Đang chờ...',
        black: r.black ? `${r.black.username} (${r.black.elo})` : 'Đang chờ...',
        whiteId: r.white?.id || null,
        blackId: r.black?.id || null,
        clockMode: r.clockMode,
        rated: r.rated !== false,
        baseSeconds: r.baseSeconds,
        incrementSeconds: r.incrementSeconds,
        delaySeconds: r.delaySeconds,
        tournamentId: r.tournamentId || null,
        isFull: Boolean(r.white && r.black)
      });
    }
  });
  return list;
}

function serializeRoom(room) {
  const vState = room.engine.serializeState();
  return {
    id: room.id,
    serverRegion: room.serverRegion,
    variant: vState.variant,
    chess960Id: vState.chess960Id,
    pockets: vState.pockets,
    promotedSquares: vState.promotedSquares,
    checksGiven: vState.checksGiven,
    mustCapture: vState.mustCapture,
    duckSquare: vState.duckSquare || null,
    duckPhase: vState.duckPhase || 'move',
    explodedSquares: vState.explodedSquares || [],
    white: room.white,
    black: room.black,
    fen: vState.fen,
    turn: vState.turn,
    inCheck: vState.inCheck,
    clockMode: room.clockMode,
    rated: room.rated !== false,
    baseSeconds: room.baseSeconds,
    incrementSeconds: room.incrementSeconds,
    delaySeconds: room.delaySeconds,
    whiteTime: room.whiteTime,
    blackTime: room.blackTime,
    activeClock: room.activeClock,
    tournamentId: room.tournamentId || null,
    movesHistory: room.movesHistory || []
  };
}

function getPublicVideoRooms() {
  const list = [];
  videoRooms.forEach((vr) => {
    list.push({
      id: vr.id,
      title: vr.title,
      hostName: vr.hostName,
      mode: vr.mode,
      variant: vr.variant || 'standard',
      participantCount: vr.participants.size,
      participants: Array.from(vr.participants.values()).map((p) => ({
        username: p.username,
        avatar: p.avatar,
        nationality: p.nationality
      }))
    });
  });
  return list;
}

function serializeVideoRoom(vr) {
  return {
    id: vr.id,
    title: vr.title,
    hostId: vr.hostId,
    hostName: vr.hostName,
    mode: vr.mode,
    variant: vr.variant || 'standard',
    participants: Array.from(vr.participants.values()),
    chat: vr.chat.slice(-80),
    puzzleState: vr.puzzleState,
    duel: vr.duel ? {
      active: !vr.duel.ended,
      ended: vr.duel.ended,
      white: vr.duel.white,
      black: vr.duel.black,
      baseSeconds: vr.duel.baseSeconds,
      incrementSeconds: vr.duel.incrementSeconds,
      whiteTime: vr.duel.whiteTime,
      blackTime: vr.duel.blackTime,
      movesHistory: vr.duel.movesHistory,
      ...vr.duel.engine.serializeState()
    } : null
  };
}

function startVideoDuelClock(vr) {
  if (!vr.duel) return;
  if (vr.duel.interval) clearInterval(vr.duel.interval);
  vr.duel.interval = setInterval(() => {
    if (!vr.duel || vr.duel.ended) {
      if (vr.duel?.interval) clearInterval(vr.duel.interval);
      return;
    }
    const turn = vr.duel.engine.turn();
    if (turn === 'w') {
      vr.duel.whiteTime--;
      if (vr.duel.whiteTime <= 0) {
        finishVideoDuel(vr, 'b', 'Hết giờ đấu camera (Timeout)');
        return;
      }
    } else {
      vr.duel.blackTime--;
      if (vr.duel.blackTime <= 0) {
        finishVideoDuel(vr, 'w', 'Hết giờ đấu camera (Timeout)');
        return;
      }
    }
    io.to(`video_${vr.id}`).emit('video_duel_clock', {
      videoRoomId: vr.id,
      whiteTime: vr.duel.whiteTime,
      blackTime: vr.duel.blackTime,
      turn
    });
  }, 1000);
}

function finishVideoDuel(vr, winnerColor, reason) {
  if (!vr.duel || vr.duel.ended) return;
  vr.duel.ended = true;
  if (vr.duel.interval) {
    clearInterval(vr.duel.interval);
    vr.duel.interval = null;
  }
  const w = vr.duel.white;
  const b = vr.duel.black;
  const payload = {
    roomId: vr.id,
    videoRoomId: vr.id,
    variant: vr.duel.engine.variant,
    winnerColor,
    reason,
    rated: false,
    movesHistory: vr.duel.movesHistory || [],
    white: {
      id: w.id,
      username: w.username,
      oldElo: w.elo || 1200,
      newElo: w.elo || 1200,
      diff: 0,
      result: winnerColor === 'w' ? 'win' : winnerColor === 'b' ? 'loss' : 'draw'
    },
    black: {
      id: b.id,
      username: b.username,
      oldElo: b.elo || 1200,
      newElo: b.elo || 1200,
      diff: 0,
      result: winnerColor === 'b' ? 'win' : winnerColor === 'w' ? 'loss' : 'draw'
    }
  };
  io.to(`video_${vr.id}`).emit('video_duel_gameover', payload);
  io.to(`video_${vr.id}`).emit('video_room_state', serializeVideoRoom(vr));
}

// ==================== SOCKET.IO REALTIME ENGINE ====================

io.use(async (socket, next) => {
  try {
    const cookies = parseCookieHeader(socket.handshake.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    const sess = await getUserFromSessionToken(token);
    if (sess && sess.user) {
      socket.authUser = sess.user;
    }
  } catch {
    // Allow connection to upgrade once authenticated
  }
  next();
});

io.on('connection', (socket) => {
  socket.on('user_online', async (clientMeta) => {
    // Re-check session cookie on user_online (important right after login without page reload)
    const cookies = parseCookieHeader(socket.handshake.headers.cookie);
    const sess = await getUserFromSessionToken(cookies[SESSION_COOKIE_NAME]);
    const user = sess?.user || socket.authUser;
    if (!user) return;

    socket.authUser = user;
    socket.userId = user.id;
    const region = clientMeta?.serverRegion || 'ASIA-VN';

    onlineUsers.set(user.id, {
      ...user,
      serverRegion: region,
      socketId: socket.id
    });

    socket.join(`server_${region}`);
    io.emit('online_users_update', Array.from(onlineUsers.values()));
    socket.emit('rooms_update', getPublicRooms());
    socket.emit('video_rooms_update', getPublicVideoRooms());
  });

  socket.on('switch_server', ({ serverRegion }) => {
    if (!socket.userId || !serverRegion) return;
    const u = onlineUsers.get(socket.userId);
    if (u) {
      socket.leave(`server_${u.serverRegion}`);
      u.serverRegion = serverRegion;
      socket.join(`server_${serverRegion}`);
      io.emit('online_users_update', Array.from(onlineUsers.values()));
    }
  });

  socket.on('create_room', async (cfg) => {
    if (!socket.userId) return;
    const freshUser = sanitizeUser(await dbGet(`SELECT * FROM users WHERE id = ?`, [socket.userId]));
    if (!freshUser) return;

    const room = createRoomInstance({
      whiteUser: freshUser,
      blackUser: null,
      serverRegion: cfg?.serverRegion || 'ASIA-VN',
      variant: cfg?.variant || 'standard',
      clockMode: cfg?.clockMode || 'auto',
      baseSeconds: cfg?.baseSeconds || 600,
      incrementSeconds: cfg?.incrementSeconds || 5,
      delaySeconds: cfg?.delaySeconds || 0,
      rated: cfg?.rated !== false
    });

    socket.join(room.id);
    socket.emit('room_joined', serializeRoom(room));
    io.emit('rooms_update', getPublicRooms());
  });

  socket.on('join_room', async ({ roomId }) => {
    if (!socket.userId) return;
    const room = rooms.get(roomId);
    if (!room || room.ended) return socket.emit('error_msg', 'Phòng không tồn tại hoặc đã kết thúc!');

    const freshUser = sanitizeUser(await dbGet(`SELECT * FROM users WHERE id = ?`, [socket.userId]));
    if (!freshUser) return;

    if (room.white && room.white.id === freshUser.id) {
      socket.join(roomId);
      return socket.emit('room_joined', serializeRoom(room));
    }
    if (room.black && room.black.id === freshUser.id) {
      socket.join(roomId);
      return socket.emit('room_joined', serializeRoom(room));
    }

    // Check if either player blocked the other
    if (room.white) {
      const blocked = await dbGet(
        `SELECT 1 FROM relationships WHERE ((user_id = ? AND target_id = ?) OR (user_id = ? AND target_id = ?)) AND status = 'blocked'`,
        [freshUser.id, room.white.id, room.white.id, freshUser.id]
      );
      if (blocked) {
        return socket.emit('error_msg', 'Không thể vào phòng do trạng thái chặn.');
      }
    }

    if (room.black) {
      // Allow spectating full rooms
      socket.join(roomId);
      return socket.emit('room_joined', serializeRoom(room));
    }

    room.black = freshUser;
    socket.join(roomId);
    startRoomClock(room);

    io.to(roomId).emit('room_joined', serializeRoom(room));
    io.emit('rooms_update', getPublicRooms());
  });

  socket.on('challenge_friend', async ({ targetId, cfg }) => {
    if (!socket.userId || !targetId) return;
    const targetOnline = onlineUsers.get(Number(targetId));
    if (!targetOnline) return socket.emit('error_msg', 'Người chơi hiện không trực tuyến.');

    const blocked = await dbGet(
      `SELECT 1 FROM relationships WHERE ((user_id = ? AND target_id = ?) OR (user_id = ? AND target_id = ?)) AND status = 'blocked'`,
      [socket.userId, targetId, targetId, socket.userId]
    );
    if (blocked) return socket.emit('error_msg', 'Không thể thách đấu do trạng thái chặn.');

    const fromUser = sanitizeUser(await dbGet(`SELECT * FROM users WHERE id = ?`, [socket.userId]));
    const challengeId = 'CH-' + crypto.randomBytes(4).toString('hex');
    pendingChallenges.set(challengeId, {
      id: challengeId,
      fromUser,
      toUserId: Number(targetId),
      cfg: cfg || { baseSeconds: 300, incrementSeconds: 3, delaySeconds: 0, clockMode: 'auto', rated: true },
      createdAt: Date.now()
    });

    io.to(targetOnline.socketId).emit('friend_challenge_received', {
      challengeId,
      fromUser,
      cfg: pendingChallenges.get(challengeId).cfg
    });
    socket.emit('toast_msg', `Đã gửi lời thách đấu tới ${targetOnline.username}!`);
  });

  socket.on('respond_challenge', async ({ challengeId, accept }) => {
    if (!socket.userId) return;
    const ch = pendingChallenges.get(challengeId);
    if (!ch || ch.toUserId !== socket.userId) return;
    pendingChallenges.delete(challengeId);

    const challengerOnline = onlineUsers.get(ch.fromUser.id);
    if (!accept) {
      if (challengerOnline) {
        io.to(challengerOnline.socketId).emit('toast_msg', 'Lời thách đấu đã bị từ chối.');
      }
      return;
    }

    const acceptor = sanitizeUser(await dbGet(`SELECT * FROM users WHERE id = ?`, [socket.userId]));
    const freshChallenger = sanitizeUser(await dbGet(`SELECT * FROM users WHERE id = ?`, [ch.fromUser.id]));
    if (!acceptor || !freshChallenger) return;

    const room = createRoomInstance({
      whiteUser: freshChallenger,
      blackUser: acceptor,
      serverRegion: 'FRIEND-MATCH',
      ...ch.cfg
    });
    startRoomClock(room);

    socket.join(room.id);
    if (challengerOnline) {
      const s = io.sockets.sockets.get(challengerOnline.socketId);
      if (s) s.join(room.id);
    }

    io.to(room.id).emit('room_joined', serializeRoom(room));
    io.emit('rooms_update', getPublicRooms());
  });

  socket.on('make_move', ({ roomId, from, to, promotion, drop, placeDuck }) => {
    const room = rooms.get(roomId);
    if (!room || room.ended || !room.white || !room.black) return;

    const turn = room.engine.turn();
    if ((turn === 'w' && socket.userId !== room.white.id) || (turn === 'b' && socket.userId !== room.black.id)) {
      return;
    }

    try {
      const move = room.engine.move({ from, to, promotion: promotion || 'q', drop, placeDuck });
      if (!move) return;

      const turnChanged = room.engine.turn() !== turn;
      if (turnChanged) {
        if (turn === 'w') {
          room.whiteTime = Math.min(86400, room.whiteTime + room.incrementSeconds);
        } else {
          room.blackTime = Math.min(86400, room.blackTime + room.incrementSeconds);
        }
      }

      if (room.clockMode === 'auto') {
        room.activeClock = room.engine.turn();
        if (turnChanged) {
          if (room.activeClock === 'w') room.whiteDelayLeft = room.delaySeconds;
          else room.blackDelayLeft = room.delaySeconds;
        }
      }

      room.drawOfferBy = null;
      const vState = room.engine.serializeState();
      const overStatus = room.engine.getGameOverStatus(turn);

      room.movesHistory.push({
        san: move.san,
        from: move.from,
        to: move.to,
        drop: move.drop || null,
        placeDuck: move.placeDuck || null,
        color: move.color,
        piece: move.piece,
        captured: move.captured || null,
        flags: move.flags,
        inCheck: vState.inCheck,
        fenBefore: move.fenBefore,
        fenAfter: vState.fen
      });

      io.to(roomId).emit('move_made', {
        roomId,
        variant: vState.variant,
        fen: vState.fen,
        move,
        turn: vState.turn,
        inCheck: vState.inCheck,
        pockets: vState.pockets,
        promotedSquares: vState.promotedSquares,
        checksGiven: vState.checksGiven,
        mustCapture: vState.mustCapture,
        duckSquare: vState.duckSquare || null,
        duckPhase: vState.duckPhase || 'move',
        explodedSquares: vState.explodedSquares || [],
        isCheckmate: overStatus.over && overStatus.winnerColor !== 'draw',
        activeClock: room.activeClock,
        whiteTime: room.whiteTime,
        blackTime: room.blackTime
      });

      if (overStatus.over) {
        endGameAndCalculateElo(roomId, overStatus.winnerColor, overStatus.reason);
      }
    } catch {
      // Ignore illegal moves
    }
  });

  socket.on('press_manual_clock', ({ roomId }) => {
    const room = rooms.get(roomId);
    if (!room || room.ended || room.clockMode !== 'manual') return;
    if (room.activeClock === 'w' && socket.userId === room.white?.id) {
      room.activeClock = 'b';
      room.blackDelayLeft = room.delaySeconds;
    } else if (room.activeClock === 'b' && socket.userId === room.black?.id) {
      room.activeClock = 'w';
      room.whiteDelayLeft = room.delaySeconds;
    }
    io.to(roomId).emit('clock_tick', {
      whiteTime: room.whiteTime,
      blackTime: room.blackTime,
      activeClock: room.activeClock
    });
  });

  socket.on('offer_draw', ({ roomId }) => {
    const room = rooms.get(roomId);
    if (!room || room.ended) return;
    if (socket.userId !== room.white?.id && socket.userId !== room.black?.id) return;
    room.drawOfferBy = socket.userId;
    socket.to(roomId).emit('draw_offered', { byUserId: socket.userId, roomId });
  });

  socket.on('accept_draw', ({ roomId }) => {
    const room = rooms.get(roomId);
    if (!room || room.ended || !room.drawOfferBy || room.drawOfferBy === socket.userId) return;
    endGameAndCalculateElo(roomId, 'draw', 'Hai bên đồng ý hoà');
  });

  socket.on('resign_game', ({ roomId }) => {
    const room = rooms.get(roomId);
    if (!room || room.ended) return;
    if (socket.userId !== room.white?.id && socket.userId !== room.black?.id) return;
    const winnerColor = socket.userId === room.white?.id ? 'b' : 'w';
    endGameAndCalculateElo(roomId, winnerColor, 'Đầu hàng (Resignation)');
  });

  socket.on('send_chat', ({ channel, roomId, serverRegion, text }) => {
    if (!socket.authUser || !text || typeof text !== 'string' || !text.trim()) return;
    const msg = {
      senderId: socket.authUser.id,
      senderName: socket.authUser.username,
      senderAvatar: socket.authUser.avatar,
      text: text.trim().slice(0, 300),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    if (channel === 'room' && roomId) {
      io.to(roomId).emit('receive_chat', { channel: 'room', ...msg });
    } else {
      io.to(`server_${serverRegion || 'ASIA-VN'}`).emit('receive_chat', { channel: 'global', ...msg });
    }
  });

  // ==================== 2-WAY VIDEO CALL, SCREEN SHARE, MEETING CHAT, PUZZLES & LIVE CAMERA DUEL ====================

  function removeSocketFromVideoRooms(sock) {
    videoRooms.forEach((vr, vrId) => {
      if (vr.participants.has(sock.id)) {
        const leaving = vr.participants.get(sock.id);
        vr.participants.delete(sock.id);
        sock.leave(`video_${vrId}`);
        io.to(`video_${vrId}`).emit('video_peer_left', {
          videoRoomId: vrId,
          socketId: sock.id,
          username: leaving?.username
        });
        if (vr.participants.size === 0) {
          if (vr.duel?.interval) clearInterval(vr.duel.interval);
          videoRooms.delete(vrId);
        } else {
          io.to(`video_${vrId}`).emit('video_room_state', serializeVideoRoom(vr));
        }
        io.emit('video_rooms_update', getPublicVideoRooms());
      }
    });
  }

  socket.on('video_room_create', async ({ title, mode, variant }) => {
    if (!socket.userId) return;
    removeSocketFromVideoRooms(socket);
    const user = sanitizeUser(await dbGet(`SELECT * FROM users WHERE id = ?`, [socket.userId]));
    if (!user) return;

    const vrId = 'VID-' + Math.floor(1000 + Math.random() * 9000);
    const cleanTitle = String(title || `Phòng Video của ${user.username}`).trim().slice(0, 60);
    const cleanVariant = VARIANT_META[variant] ? variant : 'standard';

    const vr = {
      id: vrId,
      title: cleanTitle,
      hostId: user.id,
      hostName: user.username,
      mode: mode === 'duel' ? 'duel' : 'study',
      variant: cleanVariant,
      participants: new Map(),
      chat: [],
      puzzleState: {
        puzzleIndex: 0,
        stepIndex: 0,
        fen: null,
        solved: false,
        feedback: 'Chọn một bài tập cờ để cùng giải trên màn hình gọi video.'
      },
      duel: null
    };

    vr.participants.set(socket.id, {
      socketId: socket.id,
      id: user.id,
      username: user.username,
      avatar: user.avatar,
      nationality: user.nationality,
      elo: user.elo,
      camOn: true,
      micOn: true,
      screenSharing: false
    });

    videoRooms.set(vrId, vr);
    socket.join(`video_${vrId}`);
    socket.emit('video_room_joined', serializeVideoRoom(vr));
    io.emit('video_rooms_update', getPublicVideoRooms());
  });

  socket.on('video_room_join', async ({ videoRoomId }) => {
    if (!socket.userId || !videoRoomId) return;
    const cleanId = String(videoRoomId).trim().toUpperCase();
    const vr = videoRooms.get(cleanId);
    if (!vr) return socket.emit('error_msg', 'Không tìm thấy phòng Video này!');
    if (vr.participants.size >= 4 && !vr.participants.has(socket.id)) {
      return socket.emit('error_msg', 'Phòng Video đã đủ 4 người tham gia.');
    }

    const user = sanitizeUser(await dbGet(`SELECT * FROM users WHERE id = ?`, [socket.userId]));
    if (!user) return;

    // Enforce block rules against everyone in the video room
    for (const p of vr.participants.values()) {
      if (p.id !== user.id) {
        const blocked = await dbGet(
          `SELECT 1 FROM relationships WHERE ((user_id = ? AND target_id = ?) OR (user_id = ? AND target_id = ?)) AND status = 'blocked'`,
          [user.id, p.id, p.id, user.id]
        );
        if (blocked) {
          return socket.emit('error_msg', 'Không thể tham gia phòng Video do trạng thái chặn.');
        }
      }
    }

    removeSocketFromVideoRooms(socket);

    const participantInfo = {
      socketId: socket.id,
      id: user.id,
      username: user.username,
      avatar: user.avatar,
      nationality: user.nationality,
      elo: user.elo,
      camOn: true,
      micOn: true,
      screenSharing: false
    };

    vr.participants.set(socket.id, participantInfo);
    socket.join(`video_${cleanId}`);

    // Send full room state to joiner, and notify existing peers to initiate WebRTC connection
    socket.emit('video_room_joined', serializeVideoRoom(vr));
    socket.to(`video_${cleanId}`).emit('video_peer_joined', {
      videoRoomId: cleanId,
      peer: participantInfo
    });
    io.to(`video_${cleanId}`).emit('video_room_state', serializeVideoRoom(vr));
    io.emit('video_rooms_update', getPublicVideoRooms());
  });

  socket.on('video_room_leave', () => {
    removeSocketFromVideoRooms(socket);
  });

  socket.on('video_invite_friend', ({ targetId, videoRoomId }) => {
    if (!socket.authUser || !targetId || !videoRoomId) return;
    const vr = videoRooms.get(String(videoRoomId).trim().toUpperCase());
    if (!vr || !vr.participants.has(socket.id)) return;
    const targetOnline = onlineUsers.get(Number(targetId));
    if (!targetOnline) return socket.emit('error_msg', 'Bạn bè hiện không trực tuyến.');
    io.to(targetOnline.socketId).emit('video_invite_received', {
      videoRoomId: vr.id,
      title: vr.title,
      fromUsername: socket.authUser.username,
      mode: vr.mode
    });
    socket.emit('toast_msg', `Đã mời ${targetOnline.username} vào phòng Video ${vr.id}!`);
  });

  socket.on('webrtc_offer', ({ videoRoomId, targetSocketId, offer }) => {
    const vr = videoRooms.get(videoRoomId);
    if (!vr || !vr.participants.has(socket.id) || !vr.participants.has(targetSocketId)) return;
    io.to(targetSocketId).emit('webrtc_offer', {
      videoRoomId,
      fromSocketId: socket.id,
      fromPeer: vr.participants.get(socket.id),
      offer
    });
  });

  socket.on('webrtc_answer', ({ videoRoomId, targetSocketId, answer }) => {
    const vr = videoRooms.get(videoRoomId);
    if (!vr || !vr.participants.has(socket.id) || !vr.participants.has(targetSocketId)) return;
    io.to(targetSocketId).emit('webrtc_answer', {
      videoRoomId,
      fromSocketId: socket.id,
      answer
    });
  });

  socket.on('webrtc_ice_candidate', ({ videoRoomId, targetSocketId, candidate }) => {
    const vr = videoRooms.get(videoRoomId);
    if (!vr || !vr.participants.has(socket.id) || !vr.participants.has(targetSocketId)) return;
    io.to(targetSocketId).emit('webrtc_ice_candidate', {
      videoRoomId,
      fromSocketId: socket.id,
      candidate
    });
  });

  socket.on('video_media_state', ({ videoRoomId, camOn, micOn, screenSharing }) => {
    const vr = videoRooms.get(videoRoomId);
    if (!vr || !vr.participants.has(socket.id)) return;
    const p = vr.participants.get(socket.id);
    if (typeof camOn === 'boolean') p.camOn = camOn;
    if (typeof micOn === 'boolean') p.micOn = micOn;
    if (typeof screenSharing === 'boolean') p.screenSharing = screenSharing;
    io.to(`video_${videoRoomId}`).emit('video_room_state', serializeVideoRoom(vr));
  });

  socket.on('video_chat_send', ({ videoRoomId, text }) => {
    const vr = videoRooms.get(videoRoomId);
    if (!vr || !vr.participants.has(socket.id) || !text || typeof text !== 'string' || !text.trim()) return;
    const p = vr.participants.get(socket.id);
    const msg = {
      id: crypto.randomBytes(4).toString('hex'),
      senderId: p.id,
      senderName: p.username,
      senderAvatar: p.avatar,
      text: text.trim().slice(0, 300),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    vr.chat.push(msg);
    if (vr.chat.length > 100) vr.chat.shift();
    io.to(`video_${videoRoomId}`).emit('video_chat_message', { videoRoomId, message: msg });
  });

  socket.on('video_puzzle_sync', ({ videoRoomId, puzzleIndex, stepIndex, fen, solved, lastMove, feedback }) => {
    const vr = videoRooms.get(videoRoomId);
    if (!vr || !vr.participants.has(socket.id)) return;
    vr.puzzleState = {
      puzzleIndex: Number(puzzleIndex) || 0,
      stepIndex: Number(stepIndex) || 0,
      fen: typeof fen === 'string' ? fen : null,
      solved: Boolean(solved),
      lastMove: lastMove || null,
      feedback: typeof feedback === 'string' ? feedback.slice(0, 240) : '',
      updatedBy: vr.participants.get(socket.id)?.username || ''
    };
    io.to(`video_${videoRoomId}`).emit('video_puzzle_updated', {
      videoRoomId,
      puzzleState: vr.puzzleState
    });
  });

  socket.on('video_duel_start', ({ videoRoomId, variant, baseSeconds, incrementSeconds }) => {
    const vr = videoRooms.get(videoRoomId);
    if (!vr || !vr.participants.has(socket.id)) return;
    const list = Array.from(vr.participants.values());
    if (list.length < 2) {
      return socket.emit('error_msg', 'Cần ít nhất 2 người trong cuộc gọi Video để bắt đầu đấu trực tiếp trên camera!');
    }

    if (vr.duel?.interval) clearInterval(vr.duel.interval);
    const cleanVariant = VARIANT_META[variant] ? variant : (vr.variant || 'standard');
    const cleanBase = Math.max(30, Math.min(3600, Number(baseSeconds) || 300));
    const cleanInc = Math.max(0, Math.min(60, Number(incrementSeconds) || 3));

    vr.variant = cleanVariant;
    vr.mode = 'duel';
    vr.duel = {
      white: list[0],
      black: list[1],
      engine: new VariantChess(cleanVariant),
      baseSeconds: cleanBase,
      incrementSeconds: cleanInc,
      whiteTime: cleanBase,
      blackTime: cleanBase,
      movesHistory: [],
      ended: false,
      interval: null
    };

    startVideoDuelClock(vr);
    io.to(`video_${videoRoomId}`).emit('video_room_state', serializeVideoRoom(vr));
    io.to(`video_${videoRoomId}`).emit('toast_msg', `Bắt đầu đấu trực tiếp Camera (${VARIANT_META[cleanVariant].short}): ${list[0].username} vs ${list[1].username}!`);
  });

  socket.on('video_duel_move', ({ videoRoomId, from, to, promotion, drop, placeDuck }) => {
    const vr = videoRooms.get(videoRoomId);
    if (!vr || !vr.duel || vr.duel.ended) return;
    const turn = vr.duel.engine.turn();
    if ((turn === 'w' && socket.userId !== vr.duel.white.id) || (turn === 'b' && socket.userId !== vr.duel.black.id)) {
      return;
    }

    const move = vr.duel.engine.move({ from, to, promotion: promotion || 'q', drop, placeDuck });
    if (!move) return;

    if (vr.duel.engine.turn() !== turn) {
      if (turn === 'w') vr.duel.whiteTime = Math.min(3600, vr.duel.whiteTime + vr.duel.incrementSeconds);
      else vr.duel.blackTime = Math.min(3600, vr.duel.blackTime + vr.duel.incrementSeconds);
    }

    const vState = vr.duel.engine.serializeState();
    vr.duel.movesHistory.push({
      san: move.san,
      from: move.from,
      to: move.to,
      drop: move.drop || null,
      color: move.color,
      piece: move.piece,
      captured: move.captured || null,
      inCheck: vState.inCheck,
      fenAfter: vState.fen
    });

    io.to(`video_${videoRoomId}`).emit('video_duel_moved', {
      videoRoomId,
      move,
      whiteTime: vr.duel.whiteTime,
      blackTime: vr.duel.blackTime,
      movesHistory: vr.duel.movesHistory,
      ...vState
    });

    const over = vr.duel.engine.getGameOverStatus(turn);
    if (over.over) {
      finishVideoDuel(vr, over.winnerColor, over.reason);
    }
  });

  socket.on('video_duel_resign', ({ videoRoomId }) => {
    const vr = videoRooms.get(videoRoomId);
    if (!vr || !vr.duel || vr.duel.ended) return;
    if (socket.userId !== vr.duel.white.id && socket.userId !== vr.duel.black.id) return;
    const winner = socket.userId === vr.duel.white.id ? 'b' : 'w';
    finishVideoDuel(vr, winner, 'Đầu hàng trong trận đấu camera');
  });

  socket.on('disconnect', () => {
    removeSocketFromVideoRooms(socket);
    if (socket.userId) {
      const current = onlineUsers.get(socket.userId);
      if (current && current.socketId === socket.id) {
        onlineUsers.delete(socket.userId);
        io.emit('online_users_update', Array.from(onlineUsers.values()));
      }
    }
  });
});

const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`chess98 service listening on http://0.0.0.0:${PORT}`);
});
