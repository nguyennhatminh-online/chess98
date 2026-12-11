/* chess98 Client Engine: Play, Stockfish API, SVG Pieces, Remember Me, OAuth, Learn, Tournament, Social & Audio */
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const socket = io({ withCredentials: true });

let currentUser = null;
let currentRoom = null;
let isBotMatch = false;
let botUserSide = 'w';
let botDepth = 12;
let botThinking = false;
let botTimerInterval = null;

let currentLang = 'vi';
let activeChatChannel = 'global';
let isRegisterMode = false;
let selectedSquare = null;
let selectedDropPiece = null;
let lastMoveSquares = null; // { from, to }
let lastMoveFx = null; // { to, isDrop, wasCapture }
let boardFlipped = false;
let currentBoardTheme = 'ocean';
let soundMuted = false;

let capturedByWhite = []; // Black pieces captured by White
let capturedByBlack = []; // White pieces captured by Black
let matchMovesLog = [];
let lastFenTracked = START_FEN;
let lastGameOverRoomId = null;

let blockedIds = new Set();
let socialRowsCache = [];
let solvedPuzzleIds = new Set();

// Learn view state
let activeLearnTab = 'puzzles';
let activePuzzleIndex = 0;
let activeVideoLessonIndex = 0;
let puzzleChess = null;
let puzzleStepIdx = 0;
let puzzleSelectedSq = null;
let puzzleHintSquares = [];

let activeLessonIndex = 0;
let lessonStepIndex = 0;
let lessonChess = null;

// OAuth popup tracking
let oauthPopupRef = null;
let oauthPollTimer = null;

// 3D scene state
let scene3DInit = false;
let pieces3DGroup = null;

// ==================== HELPERS ====================

function chessInCheck(c) {
  return typeof c.inCheck === 'function' ? c.inCheck() : c.in_check();
}
function chessIsCheckmate(c) {
  return typeof c.isCheckmate === 'function' ? c.isCheckmate() : c.in_checkmate();
}
function chessIsStalemate(c) {
  return typeof c.isStalemate === 'function' ? c.isStalemate() : c.in_stalemate();
}
function chessIsThreefold(c) {
  return typeof c.isThreefoldRepetition === 'function' ? c.isThreefoldRepetition() : c.in_threefold_repetition();
}
function chessIsInsufficient(c) {
  return typeof c.isInsufficientMaterial === 'function' ? c.isInsufficientMaterial() : c.insufficient_material();
}
function chessIsDraw(c) {
  return typeof c.isDraw === 'function' ? c.isDraw() : c.in_draw();
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast-item ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 4200);
}

let confirmCallback = null;
function openConfirmModal(title, message, onConfirm, okText = 'Đồng ý', cancelText = 'Huỷ') {
  document.getElementById('confirmModalTitle').textContent = title;
  document.getElementById('confirmModalMessage').textContent = message;
  document.getElementById('btnConfirmOk').textContent = okText;
  document.getElementById('btnConfirmCancel').textContent = cancelText;
  confirmCallback = onConfirm;
  document.getElementById('confirmModal').style.display = 'flex';
}

function closeConfirmModal() {
  document.getElementById('confirmModal').style.display = 'none';
  confirmCallback = null;
}

document.getElementById('btnConfirmCancel').onclick = () => {
  if (confirmCallback && confirmCallback.onCancel) confirmCallback.onCancel();
  closeConfirmModal();
};

document.getElementById('btnConfirmOk').onclick = () => {
  const cb = confirmCallback;
  closeConfirmModal();
  if (typeof cb === 'function') cb();
  else if (cb && typeof cb.onOk === 'function') cb.onOk();
};

async function apiFetch(url, options = {}) {
  const headers = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(options.headers || {})
  };
  if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(options.body);
  }
  const resp = await fetch(url, {
    credentials: 'include',
    ...options,
    headers
  });
  let data = null;
  try {
    data = await resp.json();
  } catch {
    data = {};
  }
  return { ok: resp.ok, status: resp.status, data };
}

function formatClockDisplay(sec) {
  const safe = Math.max(0, Math.floor(Number(sec) || 0));
  if (safe >= 3600) {
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ==================== I18N ====================

const i18n = {
  vi: {
    login: 'Đăng nhập', register: 'Đăng ký', username: 'Tên tài khoản', password: 'Mật khẩu',
    dob: 'Ngày sinh', gender: 'Bản dạng giới', avatar: 'Biểu tượng quân cờ',
    remember_me: 'Ghi nhớ đăng nhập (Remember me · 30 ngày)',
    connect_server: 'Đăng nhập vào bàn cờ', or_continue_with: 'Hoặc đăng nhập / đăng ký nhanh qua',
    nav_play: 'Chơi cờ', nav_learn: 'Học cờ', nav_tournament: 'Giải đấu', nav_social: 'Bạn bè',
    logout: 'Đăng xuất', lobby: 'Sảnh thi đấu', clock_mode: 'Đồng hồ',
    clock_auto: 'Tự động', clock_manual: 'Bấm tay', create_room: 'Tạo phòng đấu Online',
    active_rooms: 'Phòng đang mở', press_clock: 'Bấm đồng hồ', offer_draw: 'Đề nghị hoà',
    resign: 'Đầu hàng', send: 'Gửi'
  },
  en: {
    login: 'Sign In', register: 'Register', username: 'Username', password: 'Password',
    dob: 'Date of Birth', gender: 'Gender Identity', avatar: 'Chess Piece Avatar',
    remember_me: 'Remember me (30 days)',
    connect_server: 'Enter Arena', or_continue_with: 'Or continue with',
    nav_play: 'Play', nav_learn: 'Learn', nav_tournament: 'Tournaments', nav_social: 'Friends',
    logout: 'Sign Out', lobby: 'Match Lobby', clock_mode: 'Clock',
    clock_auto: 'Auto', clock_manual: 'Manual', create_room: 'Create Online Room',
    active_rooms: 'Open Rooms', press_clock: 'Press Clock', offer_draw: 'Offer Draw',
    resign: 'Resign', send: 'Send'
  },
  th: {
    login: 'เข้าสู่ระบบ', register: 'สมัครสมาชิก', username: 'ชื่อผู้ใช้', password: 'รหัสผ่าน',
    dob: 'วันเกิด', gender: 'อัตลักษณ์ทางเพศ', avatar: 'หมากประจำตัว',
    remember_me: 'จดจำการเข้าสู่ระบบ (30 วัน)',
    connect_server: 'เข้าสู่กระดาน', or_continue_with: 'หรือดำเนินการต่อด้วย',
    nav_play: 'เล่นหมากรุก', nav_learn: 'เรียนรู้', nav_tournament: 'ทัวร์นาเมนต์', nav_social: 'เพื่อน',
    logout: 'ออกจากระบบ', lobby: 'ล็อบบี้แข่ง', clock_mode: 'นาฬิกา',
    clock_auto: 'อัตโนมัติ', clock_manual: 'กดเอง', create_room: 'สร้างห้องออนไลน์',
    active_rooms: 'ห้องที่เปิดอยู่', press_clock: 'กดนาฬิกา', offer_draw: 'ขอเสมอ',
    resign: 'ยอมแพ้', send: 'ส่ง'
  },
  ja: {
    login: 'ログイン', register: '新規登録', username: 'ユーザー名', password: 'パスワード',
    dob: '生年月日', gender: '性自認', avatar: '駒アバター',
    remember_me: 'ログイン状態を保持（30日間）',
    connect_server: '対局場へ入る', or_continue_with: '外部アカウントで続ける',
    nav_play: '対局', nav_learn: '学習', nav_tournament: '大会', nav_social: 'フレンド',
    logout: 'ログアウト', lobby: '対局ロビー', clock_mode: '時計',
    clock_auto: '自動', clock_manual: '手動', create_room: 'オンライン部屋を作成',
    active_rooms: '公開中の部屋', press_clock: '時計を押す', offer_draw: '引き分け提案',
    resign: '投了', send: '送信'
  }
};

function applyLanguage(lang) {
  currentLang = lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (i18n[lang] && i18n[lang][key]) {
      el.textContent = i18n[lang][key];
    }
  });
}

document.getElementById('langSelectAuth').addEventListener('change', (e) => {
  applyLanguage(e.target.value);
  document.getElementById('langSelectMain').value = e.target.value;
});
document.getElementById('langSelectMain').addEventListener('change', (e) => {
  applyLanguage(e.target.value);
  document.getElementById('langSelectAuth').value = e.target.value;
});

// ==================== WEB AUDIO ENGINE (INCLUDING CHECK SOUND!) ====================

let audioCtx = null;
function ensureAudioCtx() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(ctx, { type = 'sine', freqStart, freqEnd, startOffset = 0, duration = 0.14, volume = 0.12 }) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  if (freqEnd && freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playChessSound(type) {
  if (soundMuted) return;
  const ctx = ensureAudioCtx();
  if (!ctx) return;

  if (type === 'move') {
    playTone(ctx, { type: 'triangle', freqStart: 280, freqEnd: 170, duration: 0.08, volume: 0.14 });
    playTone(ctx, { type: 'sine', freqStart: 520, freqEnd: 310, startOffset: 0.02, duration: 0.07, volume: 0.06 });
  } else if (type === 'capture') {
    playTone(ctx, { type: 'sawtooth', freqStart: 360, freqEnd: 110, duration: 0.14, volume: 0.15 });
    playTone(ctx, { type: 'triangle', freqStart: 620, freqEnd: 240, startOffset: 0.03, duration: 0.12, volume: 0.1 });
  } else if (type === 'check') {
    // Unmistakable sharp check alert sound (double high-contrast chime + urgent harmonic)
    playTone(ctx, { type: 'sawtooth', freqStart: 880, freqEnd: 740, startOffset: 0, duration: 0.14, volume: 0.14 });
    playTone(ctx, { type: 'triangle', freqStart: 1318.5, freqEnd: 1174.6, startOffset: 0.01, duration: 0.16, volume: 0.12 });
    playTone(ctx, { type: 'sawtooth', freqStart: 987.77, freqEnd: 880, startOffset: 0.16, duration: 0.22, volume: 0.16 });
    playTone(ctx, { type: 'triangle', freqStart: 1480, freqEnd: 1318.5, startOffset: 0.17, duration: 0.24, volume: 0.11 });
  } else if (type === 'castle') {
    playTone(ctx, { type: 'triangle', freqStart: 260, freqEnd: 160, startOffset: 0, duration: 0.08, volume: 0.13 });
    playTone(ctx, { type: 'triangle', freqStart: 310, freqEnd: 190, startOffset: 0.1, duration: 0.09, volume: 0.13 });
  } else if (type === 'promote') {
    playTone(ctx, { type: 'triangle', freqStart: 523.25, freqEnd: 523.25, startOffset: 0, duration: 0.1, volume: 0.12 });
    playTone(ctx, { type: 'triangle', freqStart: 659.25, freqEnd: 659.25, startOffset: 0.09, duration: 0.1, volume: 0.12 });
    playTone(ctx, { type: 'triangle', freqStart: 783.99, freqEnd: 1046.5, startOffset: 0.18, duration: 0.2, volume: 0.14 });
  } else if (type === 'victory') {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      playTone(ctx, { type: 'triangle', freqStart: f, freqEnd: f, startOffset: idx * 0.1, duration: 0.24, volume: 0.14 });
    });
  } else if (type === 'defeat') {
    [392.0, 349.23, 311.13, 261.63].forEach((f, idx) => {
      playTone(ctx, { type: 'sawtooth', freqStart: f, freqEnd: f * 0.96, startOffset: idx * 0.13, duration: 0.22, volume: 0.1 });
    });
  } else if (type === 'draw') {
    playTone(ctx, { type: 'triangle', freqStart: 440, freqEnd: 440, startOffset: 0, duration: 0.18, volume: 0.11 });
    playTone(ctx, { type: 'triangle', freqStart: 554.37, freqEnd: 554.37, startOffset: 0.16, duration: 0.22, volume: 0.11 });
  } else if (type === 'notify') {
    playTone(ctx, { type: 'sine', freqStart: 660, freqEnd: 880, duration: 0.14, volume: 0.09 });
  }
}

document.getElementById('btnSoundToggle').onclick = () => {
  soundMuted = !soundMuted;
  document.getElementById('btnSoundToggle').textContent = soundMuted ? 'SFX: Tắt' : 'SFX: Bật';
  if (!soundMuted) playChessSound('notify');
};

function flashCheckBanner(bannerId, frameId) {
  const el = document.getElementById(bannerId);
  if (el) {
    el.style.display = 'block';
    clearTimeout(el._timer);
    el._timer = setTimeout(() => {
      el.style.display = 'none';
    }, 1900);
  }
  if (frameId) triggerBoardShake(frameId);
}

function triggerBoardShake(frameId) {
  const frame = document.getElementById(frameId);
  if (!frame) return;
  frame.classList.remove('board-shake');
  void frame.offsetWidth;
  frame.classList.add('board-shake');
  setTimeout(() => frame.classList.remove('board-shake'), 420);
}

function triggerCaptureBurst(sqId) {
  const sqEl = document.getElementById(sqId);
  if (!sqEl) return;
  const ring = document.createElement('div');
  ring.className = 'capture-burst-fx';
  sqEl.appendChild(ring);
  setTimeout(() => ring.remove(), 450);
}

function triggerVictoryConfetti() {
  const canvas = document.getElementById('fxConfettiCanvas');
  if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const colors = ['#38bdf8', '#10b981', '#fbbf24', '#f472b6', '#a78bfa', '#ffffff'];
  const pieces = Array.from({ length: 85 }, () => ({
    x: Math.random() * canvas.width,
    y: -20 - Math.random() * 140,
    vx: (Math.random() - 0.5) * 4.5,
    vy: 2.8 + Math.random() * 4.5,
    size: 6 + Math.random() * 6,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.2,
    color: colors[Math.floor(Math.random() * colors.length)]
  }));

  let frame = 0;
  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = 0;
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.08;
      p.rot += p.vrot;
      if (p.y < canvas.height + 24) {
        alive++;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
    }
    frame++;
    if (alive > 0 && frame < 160) {
      requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }
  requestAnimationFrame(tick);
}

// ==================== 227 COUNTRIES SELECTOR ====================

function populateCountrySelect(selectEl, selectedCode = 'VN', filterQuery = '') {
  if (!selectEl || !window.CountriesData) return;
  const q = String(filterQuery || '').trim().toLowerCase();
  const list = q
    ? CountriesData.COUNTRIES.filter((c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q))
    : CountriesData.COUNTRIES;

  selectEl.innerHTML = list.map((c) => {
    const flag = CountriesData.getCountryFlag(c.code);
    const sel = c.code === selectedCode ? 'selected' : '';
    return `<option value="${c.code}" ${sel}>${flag} ${escapeHtml(c.name)} (${c.code})</option>`;
  }).join('');

  if (!list.length) {
    selectEl.innerHTML = '<option value="VN">🇻🇳 Việt Nam (VN)</option>';
  }
}

// ==================== BRAND EMBLEMS & AVATAR PICKER ====================

function initStaticSvgs() {
  document.getElementById('authBrandEmblem').innerHTML = ChessPieces.getPieceSvg('w', 'n');
  document.getElementById('headerBrandEmblem').innerHTML = ChessPieces.getPieceSvg('w', 'n');

  const picker = document.getElementById('avatarPickerGrid');
  const avatars = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];
  picker.innerHTML = '';
  avatars.forEach((av) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `avatar-option-btn ${av === 'knight' ? 'selected' : ''}`;
    btn.dataset.avatar = av;
    btn.innerHTML = ChessPieces.getAvatarSvg(av);
    btn.onclick = () => {
      document.getElementById('authAvatar').value = av;
      picker.querySelectorAll('.avatar-option-btn').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
    };
    picker.appendChild(btn);
  });

  // Populate 227-country nationality dropdown on registration form
  const natSelect = document.getElementById('authNationality');
  const natSearch = document.getElementById('authNationalitySearch');
  populateCountrySelect(natSelect, 'VN', '');
  if (natSearch) {
    natSearch.addEventListener('input', () => {
      const currentVal = natSelect.value || 'VN';
      populateCountrySelect(natSelect, currentVal, natSearch.value);
    });
  }
}

// ==================== AUTH, REMEMBER ME & OAUTH (GOOGLE, APPLE, FACEBOOK) ====================

function showAuthError(msg) {
  const el = document.getElementById('authError');
  if (!msg) {
    el.style.display = 'none';
    el.textContent = '';
  } else {
    el.style.display = 'block';
    el.textContent = msg;
  }
}

document.getElementById('tabLogin').onclick = () => {
  isRegisterMode = false;
  document.getElementById('registerFields').style.display = 'none';
  document.getElementById('tabLogin').classList.add('active');
  document.getElementById('tabRegister').classList.remove('active');
  document.getElementById('btnAuthSubmit').textContent = i18n[currentLang]?.connect_server || 'Đăng nhập vào bàn cờ';
  showAuthError('');
};

document.getElementById('tabRegister').onclick = () => {
  isRegisterMode = true;
  document.getElementById('registerFields').style.display = 'block';
  document.getElementById('tabRegister').classList.add('active');
  document.getElementById('tabLogin').classList.remove('active');
  document.getElementById('btnAuthSubmit').textContent = 'Tạo tài khoản mới';
  showAuthError('');
};

document.getElementById('authForm').onsubmit = async (e) => {
  e.preventDefault();
  showAuthError('');
  const username = document.getElementById('authUsername').value.trim();
  const password = document.getElementById('authPassword').value;
  const remember = document.getElementById('authRememberMe').checked;
  const payload = { username, password, remember };

  if (isRegisterMode) {
    payload.dob = document.getElementById('authDob').value || '2000-01-01';
    payload.gender = document.getElementById('authGender').value;
    payload.nationality = document.getElementById('authNationality').value || 'VN';
    payload.avatar = document.getElementById('authAvatar').value || 'knight';
  }

  const endpoint = isRegisterMode ? '/api/register' : '/api/login';
  const { ok, data } = await apiFetch(endpoint, { method: 'POST', body: payload });
  if (!ok) {
    showAuthError(data.error || 'Không thể đăng nhập.');
    return;
  }

  enterAppWithUser(data);
};

function stopOAuthPolling() {
  if (oauthPollTimer !== null) {
    clearInterval(oauthPollTimer);
    oauthPollTimer = null;
  }
}

window.addEventListener('message', async (event) => {
  // Strict exact-origin validation (OAuth security requirement)
  if (event.origin !== window.location.origin) return;
  if (!oauthPopupRef || event.source !== oauthPopupRef) return;

  if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
    stopOAuthPolling();
    oauthPopupRef = null;
    const { ok, data } = await apiFetch('/api/auth/me');
    if (ok && data.authenticated && data.user) {
      enterAppWithUser(data.user);
      showToast('Đăng nhập tài khoản liên kết thành công!', 'success');
    }
  } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
    stopOAuthPolling();
    oauthPopupRef = null;
    showAuthError(event.data.error || 'Đăng nhập OAuth thất bại.');
  }
});

async function startOAuthFlow(provider) {
  showAuthError('');
  const hintBox = document.getElementById('oauthHintBox');
  hintBox.style.display = 'none';

  const remember = document.getElementById('authRememberMe').checked ? '1' : '0';
  const { ok, data } = await apiFetch(`/api/auth/oauth/${provider}/url?remember=${remember}`);
  if (!ok || !data.url) {
    hintBox.style.display = 'block';
    hintBox.textContent = data.error || `Không thể khởi tạo đăng nhập ${provider}.`;
    if (data.callbackUrl) {
      const cbLine = document.createElement('div');
      cbLine.style.marginTop = '6px';
      cbLine.textContent = `Callback URL: ${data.callbackUrl}`;
      hintBox.appendChild(cbLine);
    }
    return;
  }

  // Open provider's authorization URL directly from user click gesture
  const popup = window.open(data.url, `oauth_${provider}`, 'width=560,height=680');
  if (!popup) {
    showAuthError('Trình duyệt đã chặn cửa sổ bật lên (popup). Vui lòng cho phép popup để đăng nhập.');
    return;
  }

  oauthPopupRef = popup;
  stopOAuthPolling();
  oauthPollTimer = setInterval(async () => {
    if (!popup.closed) return;
    stopOAuthPolling();
    oauthPopupRef = null;
    const { ok: meOk, data: meData } = await apiFetch('/api/auth/me');
    if (meOk && meData.authenticated && meData.user && !currentUser) {
      enterAppWithUser(meData.user);
      showToast('Đăng nhập thành công!', 'success');
    }
  }, 500);
}

document.getElementById('btnOAuthGoogle').onclick = () => startOAuthFlow('google');
document.getElementById('btnOAuthApple').onclick = () => startOAuthFlow('apple');
document.getElementById('btnOAuthFacebook').onclick = () => startOAuthFlow('facebook');

function enterAppWithUser(user) {
  currentUser = user;
  document.getElementById('authModal').style.display = 'none';
  document.getElementById('desktop').style.display = 'block';
  updateHeaderUserUI();

  // Reconnect socket so handshake picks up freshly set HttpOnly session cookie
  socket.disconnect();
  socket.connect();

  loadSocialList();
  loadPuzzleProgress();
  loadTournaments();
  loadLeaderboard();
  renderBoard2D(lastFenTracked);
  renderCapturedTrays();
  updateEvalSidebar(lastFenTracked, 0, null);
  initLearnView();
  playChessSound('notify');
}

function updateHeaderUserUI() {
  if (!currentUser) return;
  document.getElementById('myUsernameDisplay').textContent = currentUser.username;
  document.getElementById('myEloDisplay').textContent = currentUser.elo;
  document.getElementById('myAvatarDisplay').innerHTML = ChessPieces.getAvatarSvg(currentUser.avatar);
}

socket.on('connect', () => {
  if (currentUser) {
    socket.emit('user_online', {
      serverRegion: document.getElementById('serverSelect').value
    });
  }
});

document.getElementById('btnLogout').onclick = async () => {
  stopBotClock();
  if (typeof window.cleanupVideoStudioOnLogout === 'function') window.cleanupVideoStudioOnLogout();
  await apiFetch('/api/auth/logout', { method: 'POST' });
  currentUser = null;
  currentRoom = null;
  isBotMatch = false;
  document.getElementById('desktop').style.display = 'none';
  document.getElementById('authModal').style.display = 'flex';
  showToast('Đã đăng xuất khỏi hệ thống.', 'info');
};

async function checkRememberedSession() {
  const { ok, data } = await apiFetch('/api/auth/me');
  if (ok && data.authenticated && data.user) {
    enterAppWithUser(data.user);
  }
}

// ==================== TOP NAVIGATION & RIGHT TABS ====================

function switchMainView(viewName) {
  document.querySelectorAll('.nav-link').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  const map = { play: 'viewPlay', learn: 'viewLearn', video: 'viewVideo', tournament: 'viewTournament', social: 'viewSocial' };
  Object.entries(map).forEach(([k, id]) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('active', k === viewName);
  });

  if (viewName === 'tournament') {
    loadTournaments();
    loadLeaderboard();
  } else if (viewName === 'social') {
    loadSocialList();
  } else if (viewName === 'learn') {
    renderLearnView();
  } else if (viewName === 'video' && typeof window.onEnterVideoView === 'function') {
    window.onEnterVideoView();
  }
}

document.querySelectorAll('.nav-link').forEach((btn) => {
  btn.onclick = () => switchMainView(btn.dataset.view);
});
document.getElementById('navBrandLink').onclick = (e) => {
  e.preventDefault();
  switchMainView('play');
};

function switchRightTab(tab) {
  const tabs = {
    moves: ['rightTabMoves', 'panelMovesTab'],
    chat: ['rightTabChat', 'panelChatTab'],
    analysis: ['rightTabAnalysis', 'panelAnalysisTab']
  };
  Object.entries(tabs).forEach(([k, [btnId, paneId]]) => {
    document.getElementById(btnId).classList.toggle('active', k === tab);
    document.getElementById(paneId).classList.toggle('active', k === tab);
  });
}

document.getElementById('rightTabMoves').onclick = () => switchRightTab('moves');
document.getElementById('rightTabChat').onclick = () => switchRightTab('chat');
document.getElementById('rightTabAnalysis').onclick = () => switchRightTab('analysis');

// ==================== PROFILE MODAL ====================

document.getElementById('btnMyProfile').onclick = () => {
  if (currentUser) openUserProfile(currentUser.username);
};

document.getElementById('btnCloseProfile').onclick = () => {
  document.getElementById('profileModal').style.display = 'none';
};

window.openUserProfile = async (username) => {
  const { ok, data } = await apiFetch(`/api/users/${encodeURIComponent(username)}`);
  const modal = document.getElementById('profileModal');
  const body = document.getElementById('profileModalBody');

  if (!ok) {
    body.innerHTML = `<div class="error-banner">${escapeHtml(data.error || 'Không tìm thấy hồ sơ.')}</div>`;
    modal.style.display = 'flex';
    return;
  }

  const isMe = currentUser && currentUser.id === data.id;
  const genderMap = {
    male: 'Nam (Male)',
    female: 'Nữ (Female)',
    'non-binary': 'Phi nhị nguyên (Non-binary)',
    transgender: 'Chuyển giới (Transgender)',
    other: 'Khác (Other)'
  };
  const providerLabel = data.oauthProvider
    ? `${data.oauthProvider.toUpperCase()} OAuth`
    : 'Tài khoản & Mật khẩu';
  const natFormatted = window.CountriesData
    ? CountriesData.formatCountry(data.nationality || 'VN')
    : (data.nationality || 'VN');
  const joinedStr = data.created_at ? new Date(data.created_at).toLocaleDateString('vi-VN') : '—';

  const historyRows = (data.history || []).map((m) => {
    const isWhite = m.white_id === data.id;
    const opp = isWhite ? m.black_name : m.white_name;
    const outcome = m.winner_color === 'draw' ? 'Hoà' : ((isWhite && m.winner_color === 'w') || (!isWhite && m.winner_color === 'b')) ? 'Thắng' : 'Thua';
    const cls = outcome === 'Thắng' ? 'result-label-win' : outcome === 'Thua' ? 'result-label-loss' : 'result-label-draw';
    const eloAfter = isWhite ? m.white_elo_after : m.black_elo_after;
    const vName = ChessVariants.VARIANT_META[m.variant || 'standard']?.short || 'Standard';
    return `<div class="list-row">
      <div class="list-row-main">
        <span class="list-row-title">vs ${escapeHtml(opp)} <span class="muted-meta">· ${escapeHtml(vName)}</span></span>
        <span class="list-row-meta">${escapeHtml(m.reason)}</span>
      </div>
      <div class="list-row-actions mono-num">
        <span class="${cls}">${outcome}</span>
        <span class="muted-meta">${eloAfter || ''}</span>
      </div>
    </div>`;
  }).join('') || '<p class="empty-state">Chưa có lịch sử đấu xếp hạng.</p>';

  body.innerHTML = `
    <div class="profile-header-row">
      <div class="piece-avatar-lg">${ChessPieces.getAvatarSvg(data.avatar)}</div>
      <div>
        <h3>${escapeHtml(data.username)} <span class="muted-meta mono-num">#${data.id}</span></h3>
        <div class="muted-meta">${natFormatted} · ${data.online ? '<span class="online-text">Đang trực tuyến</span>' : 'Ngoại tuyến'} (${escapeHtml(data.serverRegion || 'Offline')})</div>
      </div>
    </div>

    <div class="profile-stats-row mono-num">
      <div class="stat-cell"><strong>${data.elo}</strong><span>Elo</span></div>
      <div class="stat-cell"><strong class="result-label-win">${data.wins}</strong><span>Thắng (${data.winRate || 0}%)</span></div>
      <div class="stat-cell"><strong class="result-label-loss">${data.losses}</strong><span>Thua</span></div>
      <div class="stat-cell"><strong class="result-label-draw">${data.draws}</strong><span>Hoà</span></div>
    </div>

    <div>
      <div class="sub-heading">Toàn bộ thông tin hồ sơ</div>
      <div class="profile-details-grid">
        <div class="profile-detail-item">
          <span class="profile-detail-label">ID kỳ thủ</span>
          <span class="profile-detail-value mono-num">#${data.id}</span>
        </div>
        <div class="profile-detail-item">
          <span class="profile-detail-label">Tên tài khoản</span>
          <span class="profile-detail-value">${escapeHtml(data.username)}</span>
        </div>
        <div class="profile-detail-item">
          <span class="profile-detail-label">Quốc tịch</span>
          <span class="profile-detail-value">${escapeHtml(natFormatted)}</span>
        </div>
        <div class="profile-detail-item">
          <span class="profile-detail-label">Ngày sinh (DOB)</span>
          <span class="profile-detail-value mono-num">${escapeHtml(data.dob || '2000-01-01')}</span>
        </div>
        <div class="profile-detail-item">
          <span class="profile-detail-label">Bản dạng giới</span>
          <span class="profile-detail-value">${escapeHtml(genderMap[data.gender] || data.gender || 'Khác')}</span>
        </div>
        <div class="profile-detail-item">
          <span class="profile-detail-label">Email</span>
          <span class="profile-detail-value">${escapeHtml(data.email || 'Chưa cập nhật')}</span>
        </div>
        <div class="profile-detail-item">
          <span class="profile-detail-label">Phương thức đăng nhập</span>
          <span class="profile-detail-value">${escapeHtml(providerLabel)}</span>
        </div>
        <div class="profile-detail-item">
          <span class="profile-detail-label">Biểu tượng quân cờ</span>
          <span class="profile-detail-value">${escapeHtml(data.avatar || 'knight')}</span>
        </div>
        <div class="profile-detail-item">
          <span class="profile-detail-label">Ngày tham gia</span>
          <span class="profile-detail-value mono-num">${escapeHtml(joinedStr)}</span>
        </div>
        <div class="profile-detail-item">
          <span class="profile-detail-label">Tổng số ván / Bạn bè</span>
          <span class="profile-detail-value mono-num">${data.totalGames || 0} ván · ${data.friendsCount || 0} bạn bè</span>
        </div>
        <div class="profile-detail-item">
          <span class="profile-detail-label">Bài tập đã giải</span>
          <span class="profile-detail-value mono-num">${data.puzzlesSolvedCount || 0} / ${ChessLearnData.PUZZLES.length} bài</span>
        </div>
        <div class="profile-detail-item">
          <span class="profile-detail-label">Giải đấu đã tham gia</span>
          <span class="profile-detail-value mono-num">${data.tournamentsJoined || 0} giải</span>
        </div>
      </div>
    </div>

    ${isMe ? `
      <div class="profile-edit-box">
        <div class="sub-heading">Cập nhật hồ sơ &amp; Quốc tịch (227 quốc gia)</div>
        <div class="avatar-picker-grid" id="profileAvatarGrid"></div>
        <div class="form-row-2" style="margin-top:8px;">
          <div class="form-group" style="margin-bottom:0;">
            <label for="profileEditDob">Ngày sinh</label>
            <input type="date" id="profileEditDob" class="input-field" value="${escapeHtml(data.dob || '2000-01-01')}" />
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label for="profileEditGender">Bản dạng giới</label>
            <select id="profileEditGender" class="input-field">
              <option value="male" ${data.gender === 'male' ? 'selected' : ''}>Nam</option>
              <option value="female" ${data.gender === 'female' ? 'selected' : ''}>Nữ</option>
              <option value="non-binary" ${data.gender === 'non-binary' ? 'selected' : ''}>Phi nhị nguyên</option>
              <option value="transgender" ${data.gender === 'transgender' ? 'selected' : ''}>Chuyển giới</option>
              <option value="other" ${data.gender === 'other' ? 'selected' : ''}>Khác</option>
            </select>
          </div>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label for="profileEditEmail">Email</label>
          <input type="email" id="profileEditEmail" class="input-field" placeholder="ban@email.com" value="${escapeHtml(data.email || '')}" />
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label for="profileEditNat">Quốc tịch (227 lựa chọn)</label>
          <input type="text" id="profileEditNatSearch" class="input-field compact-search" placeholder="Tìm nhanh quốc tịch..." />
          <select id="profileEditNat" class="input-field"></select>
        </div>
        <button type="button" id="btnSaveProfileEdit" class="btn secondary compact" style="align-self:flex-start;">Lưu thông tin hồ sơ</button>
      </div>

      <div class="danger-zone-box">
        <h3>Xoá tài khoản vĩnh viễn</h3>
        <p class="muted-meta" style="margin:0;">
          ${data.hasPassword
            ? 'Nhập mật khẩu hiện tại của bạn để xác nhận xoá vĩnh viễn tài khoản, phiên đăng nhập và toàn bộ dữ liệu.'
            : `Tài khoản liên kết ${escapeHtml(data.oauthProvider || 'OAuth')} không có mật khẩu — hãy nhập chính xác tên tài khoản "${escapeHtml(data.username)}" để xác nhận xoá.`}
        </p>
        <div class="search-row">
          <input type="password" id="deleteAccountPassword" class="input-field" placeholder="${data.hasPassword ? 'Nhập mật khẩu để xác nhận xoá...' : 'Nhập tên tài khoản để xác nhận...'}" autocomplete="current-password" />
          <button type="button" id="btnConfirmDeleteAccount" class="btn danger compact">Xoá tài khoản</button>
        </div>
        <div id="deleteAccountError" class="error-banner" style="display:none;margin-bottom:0;"></div>
      </div>
    ` : `
      <div class="modal-actions" style="justify-content:flex-start;flex-wrap:wrap;">
        <button type="button" class="btn primary compact" id="btnProfileAddFriend">Kết bạn</button>
        <button type="button" class="btn secondary compact" id="btnProfileChallenge">Thách đấu</button>
        <button type="button" class="btn secondary compact" id="btnProfileInviteVideo">Mời Đấu Camera</button>
        <button type="button" class="btn danger compact" id="btnProfileBlock">Chặn (Block)</button>
      </div>
    `}

    <div>
      <div class="sub-heading">Các ván đấu gần đây</div>
      <div class="scroll-list short-list">${historyRows}</div>
    </div>
  `;

  if (isMe) {
    let chosenAvatar = data.avatar || 'knight';
    const grid = document.getElementById('profileAvatarGrid');
    ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'].forEach((av) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `avatar-option-btn ${av === chosenAvatar ? 'selected' : ''}`;
      b.innerHTML = ChessPieces.getAvatarSvg(av);
      b.onclick = () => {
        chosenAvatar = av;
        grid.querySelectorAll('.avatar-option-btn').forEach((x) => x.classList.remove('selected'));
        b.classList.add('selected');
      };
      grid.appendChild(b);
    });

    const natSel = document.getElementById('profileEditNat');
    const natSearch = document.getElementById('profileEditNatSearch');
    populateCountrySelect(natSel, data.nationality || 'VN', '');
    natSearch.addEventListener('input', () => {
      populateCountrySelect(natSel, natSel.value || data.nationality || 'VN', natSearch.value);
    });

    document.getElementById('btnSaveProfileEdit').onclick = async () => {
      const res = await apiFetch('/api/profile/update', {
        method: 'POST',
        body: {
          dob: document.getElementById('profileEditDob').value,
          gender: document.getElementById('profileEditGender').value,
          email: document.getElementById('profileEditEmail').value,
          nationality: natSel.value,
          avatar: chosenAvatar
        }
      });
      if (res.ok && res.data.user) {
        currentUser = res.data.user;
        updateHeaderUserUI();
        showToast('Đã lưu toàn bộ thông tin hồ sơ!', 'success');
        openUserProfile(currentUser.username);
      } else {
        showToast(res.data.error || 'Không thể lưu hồ sơ.', 'error');
      }
    };

    document.getElementById('btnConfirmDeleteAccount').onclick = async () => {
      const pwInput = document.getElementById('deleteAccountPassword');
      const errBox = document.getElementById('deleteAccountError');
      const pw = pwInput.value;
      errBox.style.display = 'none';
      if (!pw) {
        errBox.style.display = 'block';
        errBox.textContent = data.hasPassword ? 'Vui lòng nhập mật khẩu để xoá tài khoản.' : `Vui lòng nhập "${data.username}" để xác nhận.`;
        return;
      }
      const res = await apiFetch('/api/auth/delete-account', {
        method: 'POST',
        body: { password: pw }
      });
      if (!res.ok) {
        errBox.style.display = 'block';
        errBox.textContent = res.data.error || 'Không thể xoá tài khoản.';
        return;
      }
      // Clean logout & reset state
      stopBotClock();
      if (typeof window.cleanupVideoStudioOnLogout === 'function') window.cleanupVideoStudioOnLogout();
      modal.style.display = 'none';
      currentUser = null;
      currentRoom = null;
      isBotMatch = false;
      document.getElementById('desktop').style.display = 'none';
      document.getElementById('authModal').style.display = 'flex';
      document.getElementById('authUsername').value = '';
      document.getElementById('authPassword').value = '';
      showToast('Tài khoản đã được xoá vĩnh viễn.', 'info');
    };
  } else {
    document.getElementById('btnProfileAddFriend').onclick = async () => {
      const res = await apiFetch('/api/friends/request', { method: 'POST', body: { targetUsername: data.username } });
      if (res.ok) {
        showToast(`Đã gửi lời mời kết bạn tới ${data.username}.`, 'success');
        loadSocialList();
      } else {
        showToast(res.data.error || 'Không thể gửi lời mời.', 'error');
      }
    };
    document.getElementById('btnProfileChallenge').onclick = () => {
      challengeFriend(data.id, data.username);
      modal.style.display = 'none';
    };
    document.getElementById('btnProfileInviteVideo').onclick = () => {
      modal.style.display = 'none';
      if (typeof window.inviteUserToVideoDuel === 'function') {
        window.inviteUserToVideoDuel(data.id, data.username);
      }
    };
    document.getElementById('btnProfileBlock').onclick = async () => {
      await blockUser(data.id);
      modal.style.display = 'none';
    };
  }

  modal.style.display = 'flex';
};

// ==================== SOCIAL: FRIENDS, UNFRIEND, BLOCK, CHALLENGE ====================

async function loadSocialList() {
  if (!currentUser) return;
  const { ok, data } = await apiFetch('/api/social');
  if (!ok || !Array.isArray(data)) return;
  socialRowsCache = data;
  blockedIds.clear();

  const pendingEl = document.getElementById('pendingRequestsList');
  const friendsEl = document.getElementById('acceptedFriendsList');
  const blockedEl = document.getElementById('blockedUsersList');

  const pendingItems = [];
  const acceptedItems = [];
  const blockedItems = [];

  data.forEach((r) => {
    const isSender = r.user_id === currentUser.id;
    const otherId = isSender ? r.target_id : r.user_id;
    const otherName = isSender ? r.target_name : r.sender_name;
    const otherAvatar = isSender ? r.target_avatar : r.sender_avatar;
    const otherElo = isSender ? r.target_elo : r.sender_elo;

    if (r.status === 'blocked' && isSender) {
      blockedIds.add(otherId);
      blockedItems.push({ otherId, otherName, otherAvatar, otherElo });
    } else if (r.status === 'pending') {
      pendingItems.push({ otherId, otherName, otherAvatar, otherElo, isSender, online: r.otherOnline });
    } else if (r.status === 'accepted') {
      acceptedItems.push({ otherId, otherName, otherAvatar, otherElo, online: r.otherOnline });
    }
  });

  document.getElementById('friendsCountMeta').textContent = `${acceptedItems.length} bạn bè`;

  pendingEl.innerHTML = pendingItems.length
    ? pendingItems.map((p) => `
      <div class="list-row">
        <div class="list-row-main">
          <span class="list-row-title">
            <span class="piece-avatar-sm">${ChessPieces.getAvatarSvg(p.otherAvatar)}</span>
            <span class="clickable-name" onclick="openUserProfile('${escapeHtml(p.otherName)}')">${escapeHtml(p.otherName)}</span>
          </span>
          <span class="list-row-meta mono-num">Elo ${p.otherElo} · ${p.isSender ? 'Đã gửi lời mời' : 'Muốn kết bạn với bạn'}</span>
        </div>
        <div class="list-row-actions">
          ${p.isSender
            ? `<button type="button" class="btn ghost compact" onclick="unfriendUser(${p.otherId})">Huỷ lời mời</button>`
            : `<button type="button" class="btn primary compact" onclick="acceptFriend(${p.otherId})">Đồng ý</button>
               <button type="button" class="btn ghost compact" onclick="unfriendUser(${p.otherId})">Từ chối</button>`}
        </div>
      </div>
    `).join('')
    : '<p class="empty-state">Không có lời mời kết bạn nào.</p>';

  friendsEl.innerHTML = acceptedItems.length
    ? acceptedItems.map((f) => `
      <div class="list-row">
        <div class="list-row-main">
          <span class="list-row-title">
            <span class="piece-avatar-sm">${ChessPieces.getAvatarSvg(f.otherAvatar)}</span>
            <span class="clickable-name" onclick="openUserProfile('${escapeHtml(f.otherName)}')">${escapeHtml(f.otherName)}</span>
          </span>
          <span class="list-row-meta mono-num">
            Elo ${f.otherElo} · <span class="${f.online ? 'online-text' : ''}">${f.online ? 'Trực tuyến' : 'Ngoại tuyến'}</span>
          </span>
        </div>
        <div class="list-row-actions">
          ${f.online ? `<button type="button" class="btn secondary compact" onclick="challengeFriend(${f.otherId}, '${escapeHtml(f.otherName)}')">Thách đấu</button>` : ''}
          <button type="button" class="btn ghost compact" onclick="unfriendUser(${f.otherId})">Huỷ kết bạn</button>
          <button type="button" class="btn danger compact" onclick="blockUser(${f.otherId})">Block</button>
        </div>
      </div>
    `).join('')
    : '<p class="empty-state">Bạn chưa có bạn bè nào. Hãy tìm kiếm kỳ thủ ở cột bên trái để kết bạn.</p>';

  blockedEl.innerHTML = blockedItems.length
    ? blockedItems.map((b) => `
      <div class="list-row">
        <div class="list-row-main">
          <span class="list-row-title">
            <span class="piece-avatar-sm">${ChessPieces.getAvatarSvg(b.otherAvatar)}</span>
            <span>${escapeHtml(b.otherName)}</span>
          </span>
          <span class="list-row-meta mono-num">Elo ${b.otherElo} · Đã chặn</span>
        </div>
        <div class="list-row-actions">
          <button type="button" class="btn ghost compact" onclick="unblockUser(${b.otherId})">Gỡ chặn</button>
        </div>
      </div>
    `).join('')
    : '<p class="empty-state">Danh sách chặn đang trống.</p>';
}

async function searchUsers() {
  const q = document.getElementById('socialSearchInput').value.trim();
  const box = document.getElementById('socialSearchResults');
  if (!q) {
    box.innerHTML = '<p class="empty-state">Nhập tên tài khoản để tìm kiếm.</p>';
    return;
  }
  const { ok, data } = await apiFetch(`/api/users/search?q=${encodeURIComponent(q)}`);
  if (!ok || !data.length) {
    box.innerHTML = '<p class="empty-state">Không tìm thấy người chơi phù hợp.</p>';
    return;
  }
  box.innerHTML = data.map((u) => `
    <div class="list-row">
      <div class="list-row-main">
        <span class="list-row-title">
          <span class="piece-avatar-sm">${ChessPieces.getAvatarSvg(u.avatar)}</span>
          <span class="clickable-name" onclick="openUserProfile('${escapeHtml(u.username)}')">${escapeHtml(u.username)}</span>
        </span>
        <span class="list-row-meta mono-num">Elo ${u.elo} · ${u.wins}T / ${u.losses}B · ${u.online ? 'Trực tuyến' : 'Ngoại tuyến'}</span>
      </div>
      <div class="list-row-actions">
        <button type="button" class="btn primary compact" onclick="sendFriendRequest('${escapeHtml(u.username)}')">Kết bạn</button>
        <button type="button" class="btn danger compact" onclick="blockUser(${u.id})">Block</button>
      </div>
    </div>
  `).join('');
}

document.getElementById('btnSocialSearch').onclick = searchUsers;
document.getElementById('socialSearchInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') searchUsers();
});

document.getElementById('btnQuickAddFriend').onclick = async () => {
  const name = document.getElementById('socialSearchInput').value.trim();
  if (!name) return;
  await sendFriendRequest(name);
};

window.sendFriendRequest = async (targetUsername) => {
  const { ok, data } = await apiFetch('/api/friends/request', { method: 'POST', body: { targetUsername } });
  if (!ok) {
    showToast(data.error || 'Không thể gửi lời mời kết bạn.', 'error');
  } else {
    showToast(`Đã gửi lời mời kết bạn tới ${targetUsername}!`, 'success');
    loadSocialList();
  }
};

window.acceptFriend = async (senderId) => {
  const { ok } = await apiFetch('/api/friends/accept', { method: 'POST', body: { senderId } });
  if (ok) {
    showToast('Đã trở thành bạn bè!', 'success');
    loadSocialList();
  }
};

window.unfriendUser = async (otherId) => {
  const { ok } = await apiFetch('/api/friends/unfriend', { method: 'POST', body: { otherId } });
  if (ok) {
    showToast('Đã huỷ kết bạn / lời mời.', 'info');
    loadSocialList();
  }
};

window.blockUser = async (targetId) => {
  const { ok } = await apiFetch('/api/friends/block', { method: 'POST', body: { targetId } });
  if (ok) {
    showToast('Đã chặn người chơi này.', 'info');
    loadSocialList();
  }
};

window.unblockUser = async (targetId) => {
  const { ok } = await apiFetch('/api/friends/unblock', { method: 'POST', body: { targetId } });
  if (ok) {
    showToast('Đã gỡ chặn người chơi.', 'success');
    loadSocialList();
  }
};

window.challengeFriend = (targetId, targetName) => {
  const cfg = getTimeSettingsFromUI();
  socket.emit('challenge_friend', { targetId, cfg });
  showToast(`Đang gửi lời thách đấu tới ${targetName}...`, 'info');
};

socket.on('social_refresh', loadSocialList);
socket.on('online_users_update', () => {
  if (document.getElementById('viewSocial').classList.contains('active')) loadSocialList();
});

socket.on('friend_challenge_received', ({ challengeId, fromUser, cfg }) => {
  playChessSound('notify');
  const mins = Math.round((cfg.baseSeconds || 300) / 60);
  openConfirmModal(
    'Lời thách đấu từ bạn bè',
    `${fromUser.username} (Elo ${fromUser.elo}) mời bạn đấu ${mins} phút + ${cfg.incrementSeconds || 0}s (${cfg.rated ? 'Tính Elo' : 'Giao hữu'}).`,
    {
      onOk: () => {
        socket.emit('respond_challenge', { challengeId, accept: true });
        switchMainView('play');
      },
      onCancel: () => {
        socket.emit('respond_challenge', { challengeId, accept: false });
      }
    },
    'Nhận lời thách đấu',
    'Từ chối'
  );
});

// ==================== MATCHMAKING & STOCKFISH BOT ====================

function getTimeSettingsFromUI() {
  const baseSeconds = Math.max(10, Math.min(86400, Number(document.getElementById('baseTimeSelect').value) || 600));
  const incrementSeconds = Math.max(0, Math.min(600, Number(document.getElementById('incrementInput').value) || 0));
  const delaySeconds = Math.max(0, Math.min(60, Number(document.getElementById('delayInput').value) || 0));
  const clockMode = document.getElementById('clockModeSelect').value;
  const rated = document.getElementById('ratedModeSelect').value === 'rated';
  return { baseSeconds, incrementSeconds, delaySeconds, clockMode, rated };
}

function stopBotClock() {
  if (botTimerInterval) {
    clearInterval(botTimerInterval);
    botTimerInterval = null;
  }
  botThinking = false;
}

document.getElementById('serverSelect').addEventListener('change', (e) => {
  if (currentUser) {
    socket.emit('switch_server', { serverRegion: e.target.value });
  }
});

document.getElementById('btnCreateRoom').onclick = () => {
  stopBotClock();
  isBotMatch = false;
  lastGameOverRoomId = null;
  const cfg = getTimeSettingsFromUI();
  const variant = document.getElementById('roomVariantSelect').value || 'standard';
  socket.emit('create_room', {
    serverRegion: document.getElementById('serverSelect').value,
    variant,
    ...cfg
  });
};

function startStockfishBotMatch(customFen = null, overrideVariant = null) {
  stopBotClock();
  const cfg = getTimeSettingsFromUI();
  const variant = overrideVariant || document.getElementById('botVariantSelect').value || 'standard';
  botDepth = Number(document.getElementById('botDepthSelect').value) || 12;
  const sideChoice = document.getElementById('botSideSelect').value;
  botUserSide = sideChoice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : sideChoice;
  boardFlipped = botUserSide === 'b';

  isBotMatch = true;
  capturedByWhite = [];
  capturedByBlack = [];
  matchMovesLog = [];
  selectedSquare = null;
  selectedDropPiece = null;
  lastMoveSquares = null;
  lastMoveFx = null;
  lastGameOverRoomId = null;

  const engine = customFen
    ? new ChessVariants.VariantChess(variant, { variant, fen: customFen })
    : new ChessVariants.VariantChess(variant);
  lastFenTracked = engine.fen();

  const botEloMap = { 4: 1100, 8: 1750, 12: 2450, 15: 3200 };
  const vMeta = ChessVariants.VARIANT_META[variant] || ChessVariants.VARIANT_META.standard;
  const botPlayer = {
    id: -19,
    username: variant === 'standard' || variant === 'chess960' || variant === 'koth' || variant === 'threecheck'
      ? `Stockfish API (${vMeta.badge} · D${botDepth})`
      : `Bot ${vMeta.short}`,
    elo: botEloMap[botDepth] || 2450,
    avatar: 'king'
  };

  currentRoom = {
    id: 'SF-' + Math.floor(1000 + Math.random() * 9000),
    variant,
    white: botUserSide === 'w' ? currentUser : botPlayer,
    black: botUserSide === 'b' ? currentUser : botPlayer,
    engine,
    fen: engine.fen(),
    clockMode: cfg.clockMode,
    rated: false,
    whiteTime: cfg.baseSeconds,
    blackTime: cfg.baseSeconds,
    whiteDelayLeft: cfg.delaySeconds,
    blackDelayLeft: cfg.delaySeconds,
    delaySeconds: cfg.delaySeconds,
    incrementSeconds: cfg.incrementSeconds,
    activeClock: engine.turn(),
    ended: false
  };

  syncRoomUI();
  renderBoard2D(currentRoom.fen);
  renderCapturedTrays();
  renderMoveHistory();
  updateEvalSidebar(currentRoom.fen, 0, null);
  if (scene3DInit) rebuild3DPieces(currentRoom.fen);
  playChessSound('notify');

  botTimerInterval = setInterval(() => {
    if (!currentRoom || !isBotMatch || currentRoom.ended) return stopBotClock();
    if (currentRoom.activeClock === 'w') {
      if (currentRoom.whiteDelayLeft > 0) currentRoom.whiteDelayLeft--;
      else {
        currentRoom.whiteTime--;
        if (currentRoom.whiteTime <= 0) {
          finishBotMatch('b', 'Hết giờ (Timeout)');
          return;
        }
      }
    } else {
      if (currentRoom.blackDelayLeft > 0) currentRoom.blackDelayLeft--;
      else {
        currentRoom.blackTime--;
        if (currentRoom.blackTime <= 0) {
          finishBotMatch('w', 'Hết giờ (Timeout)');
          return;
        }
      }
    }
    updateClockBarsUI();
  }, 1000);

  if (currentRoom.engine.turn() !== botUserSide) {
    requestStockfishBotTurn();
  }
}

document.getElementById('btnPlayStockfish').onclick = () => startStockfishBotMatch(null, null);

async function requestStockfishBotTurn() {
  if (!currentRoom || !isBotMatch || currentRoom.ended || botThinking) return;
  botThinking = true;
  const eng = currentRoom.engine;
  const variant = eng.variant;
  document.getElementById('engineStatusMeta').textContent = `Stockfish / Variant Bot đang tính nước (${ChessVariants.VARIANT_META[variant].short})...`;

  let chosenInput = null;
  let evalRes = null;

  // Use live Stockfish API for standard, chess960, koth, threecheck
  if (variant === 'standard' || variant === 'chess960' || variant === 'koth' || variant === 'threecheck') {
    // Check immediate variant tactical win first (e.g., King to hill in KOTH, or 3rd check in Three-Check)
    if (variant === 'koth') {
      const hillWin = eng.moves().find((m) => m.piece === 'k' && ChessVariants.HILL_SQUARES.includes(m.to));
      if (hillWin) chosenInput = { from: hillWin.from, to: hillWin.to, promotion: hillWin.promotion || 'q' };
    } else if (variant === 'threecheck' && (eng.checksGiven[eng.turn()] || 0) >= 2) {
      const checkWin = eng.moves().find((m) => m.san && (m.san.includes('+') || m.san.includes('#')));
      if (checkWin) chosenInput = { from: checkWin.from, to: checkWin.to, promotion: checkWin.promotion || 'q' };
    }

    if (!chosenInput) {
      const { ok, data } = await apiFetch('/api/stockfish/eval', {
        method: 'POST',
        body: { fen: currentRoom.fen, depth: botDepth }
      });
      if (ok && data) {
        evalRes = data;
        if (data.bestMove && data.bestMove.length >= 4) {
          chosenInput = {
            from: data.bestMove.slice(0, 2),
            to: data.bestMove.slice(2, 4),
            promotion: data.bestMove[4] || 'q'
          };
        }
      }
    }
  } else {
    // Antichess & Crazyhouse: slight natural delay + smart variant bot
    await new Promise((r) => setTimeout(r, 340));
    const vMove = eng.chooseVariantBotMove();
    if (vMove) {
      chosenInput = vMove.drop
        ? { drop: vMove.drop, to: vMove.to }
        : { from: vMove.from, to: vMove.to, promotion: vMove.promotion || 'q' };
    }
  }

  botThinking = false;
  if (!currentRoom || !isBotMatch || currentRoom.ended) return;

  if (evalRes) {
    updateEvalSidebar(currentRoom.fen, evalRes.centipawns || 0, evalRes.mate, evalRes.engine, evalRes.continuation);
  }

  let bMove = chosenInput ? eng.move(chosenInput) : null;
  if (!bMove) {
    const fallback = eng.chooseVariantBotMove();
    if (!fallback) return;
    bMove = eng.move(fallback.drop ? { drop: fallback.drop, to: fallback.to } : { from: fallback.from, to: fallback.to, promotion: fallback.promotion || 'q' });
  }
  if (!bMove) return;

  const moverColor = bMove.color;
  if (moverColor === 'w') {
    currentRoom.whiteTime = Math.min(86400, currentRoom.whiteTime + (currentRoom.incrementSeconds || 0));
  } else {
    currentRoom.blackTime = Math.min(86400, currentRoom.blackTime + (currentRoom.incrementSeconds || 0));
  }

  if (currentRoom.clockMode === 'auto') {
    currentRoom.activeClock = eng.turn();
    if (currentRoom.activeClock === 'w') currentRoom.whiteDelayLeft = currentRoom.delaySeconds || 0;
    else currentRoom.blackDelayLeft = currentRoom.delaySeconds || 0;
  }

  if (bMove.captured) {
    if (bMove.color === 'w') capturedByWhite.push({ color: 'b', type: bMove.captured });
    else capturedByBlack.push({ color: 'w', type: bMove.captured });
  }

  currentRoom.fen = eng.fen();
  lastFenTracked = currentRoom.fen;
  lastMoveSquares = bMove.drop ? { from: bMove.to, to: bMove.to } : { from: bMove.from, to: bMove.to };
  lastMoveFx = { to: bMove.to, isDrop: Boolean(bMove.drop), wasCapture: Boolean(bMove.captured) };
  const inCheck = eng.inCheck();

  matchMovesLog.push({
    san: bMove.san,
    from: bMove.from,
    to: bMove.to,
    drop: bMove.drop || null,
    color: bMove.color,
    inCheck,
    fenBefore: bMove.fenBefore,
    fenAfter: currentRoom.fen
  });

  const finalizeBotMove = () => {
    playMoveAudio(bMove, inCheck);
    if (inCheck) flashCheckBanner('checkBanner', 'mainBoardFrame');
    syncRoomUI();
    renderBoard2D(currentRoom.fen);
    if (bMove.captured) triggerCaptureBurst(`sq_${bMove.to}`);
    renderCapturedTrays();
    renderMoveHistory();
    updateClockBarsUI();
    if (scene3DInit) rebuild3DPieces(currentRoom.fen);
    checkBotGameOver(moverColor);
  };

  if (bMove.drop) {
    finalizeBotMove();
  } else {
    animatePieceGlide(bMove.from, bMove.to, { color: bMove.color, type: bMove.piece }, finalizeBotMove);
  }
}

function checkBotGameOver(lastMoverColor) {
  if (!currentRoom || !isBotMatch || currentRoom.ended) return false;
  const over = currentRoom.engine.getGameOverStatus(lastMoverColor);
  if (over.over) {
    finishBotMatch(over.winnerColor, over.reason);
    return true;
  }
  return false;
}

function finishBotMatch(winnerColor, reason) {
  if (!currentRoom || currentRoom.ended) return;
  currentRoom.ended = true;
  stopBotClock();

  const payload = {
    roomId: currentRoom.id,
    variant: currentRoom.variant || 'standard',
    winnerColor,
    reason,
    rated: false,
    movesHistory: matchMovesLog,
    white: {
      id: currentRoom.white.id,
      username: currentRoom.white.username,
      oldElo: currentRoom.white.elo,
      newElo: currentRoom.white.elo,
      diff: 0,
      result: winnerColor === 'w' ? 'win' : winnerColor === 'b' ? 'loss' : 'draw'
    },
    black: {
      id: currentRoom.black.id,
      username: currentRoom.black.username,
      oldElo: currentRoom.black.elo,
      newElo: currentRoom.black.elo,
      diff: 0,
      result: winnerColor === 'b' ? 'win' : winnerColor === 'w' ? 'loss' : 'draw'
    }
  };
  showGameOverModal(payload);
}

// ==================== ONLINE ROOMS & SOCKET EVENTS ====================

socket.on('rooms_update', (roomsList) => {
  const list = document.getElementById('roomList');
  document.getElementById('roomCountLabel').textContent = `${roomsList.length} phòng`;
  if (!roomsList.length) {
    list.innerHTML = '<p class="empty-state">Chưa có phòng mở. Hãy tạo phòng mới hoặc đấu với Stockfish API.</p>';
    return;
  }
  list.innerHTML = roomsList.map((r) => {
    const mins = Math.round((r.baseSeconds || 600) / 60);
    const label = r.rated ? 'Rated' : 'Giao hữu';
    const vMeta = ChessVariants.VARIANT_META[r.variant || 'standard'] || ChessVariants.VARIANT_META.standard;
    const vTag = r.variant && r.variant !== 'standard' ? ` · ${vMeta.badge}` : '';
    const trnTag = r.tournamentId ? ` · Giải ${escapeHtml(r.tournamentId)}` : '';
    return `
      <div class="list-row">
        <div class="list-row-main">
          <span class="list-row-title mono-num">${escapeHtml(r.id)} · ${mins}+${r.incrementSeconds} · ${label}${vTag}${trnTag}</span>
          <span class="list-row-meta">${escapeHtml(r.white)} vs ${escapeHtml(r.black)}</span>
        </div>
        <div class="list-row-actions">
          <button type="button" class="btn ${r.isFull ? 'ghost' : 'primary'} compact" onclick="joinRoom('${escapeHtml(r.id)}')">${r.isFull ? 'Xem' : 'Vào'}</button>
        </div>
      </div>
    `;
  }).join('');
});

window.joinRoom = (roomId) => {
  stopBotClock();
  isBotMatch = false;
  socket.emit('join_room', { roomId });
};

socket.on('room_joined', (room) => {
  stopBotClock();
  isBotMatch = false;
  const eng = new ChessVariants.VariantChess(room.variant || 'standard', room);
  currentRoom = { ...room, engine: eng };
  lastGameOverRoomId = null;
  lastFenTracked = eng.fen();
  selectedSquare = null;
  selectedDropPiece = null;
  lastMoveSquares = null;
  lastMoveFx = null;
  capturedByWhite = [];
  capturedByBlack = [];
  matchMovesLog = room.movesHistory || [];

  matchMovesLog.forEach((m) => {
    if (m.captured) {
      if (m.color === 'w') capturedByWhite.push({ color: 'b', type: m.captured });
      else capturedByBlack.push({ color: 'w', type: m.captured });
    }
  });

  if (currentUser && room.black && room.black.id === currentUser.id) {
    boardFlipped = true;
  } else {
    boardFlipped = false;
  }

  syncRoomUI();
  renderBoard2D(room.fen);
  renderCapturedTrays();
  renderMoveHistory();
  updateEvalSidebar(room.fen, 0, null);
  if (scene3DInit) rebuild3DPieces(room.fen);
  playChessSound('notify');
});

socket.on('error_msg', (msg) => showToast(msg, 'error'));
socket.on('toast_msg', (msg) => showToast(msg, 'info'));

function updateVariantHud(engine) {
  const hud = document.getElementById('variantHudBar');
  if (!hud) return;
  if (!engine || engine.variant === 'standard') {
    hud.style.display = 'none';
    return;
  }
  const meta = ChessVariants.VARIANT_META[engine.variant] || ChessVariants.VARIANT_META.standard;
  hud.style.display = 'flex';
  document.getElementById('variantHudName').textContent = meta.name;
  document.getElementById('variantHudRule').textContent = meta.desc;

  let rightText = '';
  if (engine.variant === 'chess960') {
    rightText = `Vị trí #${engine.chess960Id ?? 0}`;
  } else if (engine.variant === 'threecheck') {
    rightText = `Chiếu: Trắng ${engine.checksGiven.w}/3 · Đen ${engine.checksGiven.b}/3`;
  } else if (engine.variant === 'antichess') {
    rightText = engine.hasMandatoryCapture() ? 'BẮT BUỘC ĂN QUÂN!' : 'Ăn hết / Mất hết quân thắng';
  } else if (engine.variant === 'koth') {
    rightText = 'Đích: d4 · e4 · d5 · e5';
  } else if (engine.variant === 'crazyhouse') {
    rightText = 'Nhấn quân trong Kho để thả';
  }
  document.getElementById('variantHudRight').textContent = rightText;
}

function renderCrazyhousePockets(engine, topBarId, bottomBarId, flipped, canDropColor, activeDropPiece, onPickDrop) {
  const topEl = document.getElementById(topBarId);
  const botEl = document.getElementById(bottomBarId);
  if (!topEl || !botEl) return;
  if (!engine || engine.variant !== 'crazyhouse') {
    topEl.style.display = 'none';
    botEl.style.display = 'none';
    return;
  }

  topEl.style.display = 'flex';
  botEl.style.display = 'flex';
  const topColor = flipped ? 'w' : 'b';
  const botColor = flipped ? 'b' : 'w';
  const types = ['q', 'r', 'b', 'n', 'p'];

  const renderOne = (el, color) => {
    const pocket = engine.pockets?.[color] || {};
    const label = color === 'w' ? 'Kho Trắng:' : 'Kho Đen:';
    const isMyTurnToDrop = canDropColor === color;
    el.innerHTML = `<span class="pocket-label">${label}</span>`;
    types.forEach((t) => {
      const count = pocket[t] || 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pocket-piece-btn ${isMyTurnToDrop && activeDropPiece === t ? 'selected-drop' : ''}`;
      btn.disabled = !isMyTurnToDrop || count <= 0;
      btn.innerHTML = `${ChessPieces.getPieceSvg(color, t)}<span class="pocket-count mono-num">${count}</span>`;
      btn.onclick = () => {
        if (onPickDrop) onPickDrop(activeDropPiece === t ? null : t);
      };
      el.appendChild(btn);
    });
  };

  renderOne(topEl, topColor);
  renderOne(botEl, botColor);
}

function syncRoomUI() {
  if (!currentRoom) return;
  const vMeta = ChessVariants.VARIANT_META[currentRoom.variant || 'standard'] || ChessVariants.VARIANT_META.standard;
  const modeTag = currentRoom.rated ? 'Rated (Tính Elo)' : 'Giao hữu';
  const trnPrefix = currentRoom.tournamentId ? `Giải ${currentRoom.tournamentId} · ` : '';
  const varTag = currentRoom.variant && currentRoom.variant !== 'standard' ? ` · ${vMeta.short}` : '';
  document.getElementById('roomTitle').textContent = isBotMatch
    ? `Đấu máy${varTag} · ${currentRoom.id}`
    : `${trnPrefix}Phòng ${currentRoom.id}${varTag} · ${modeTag}`;

  document.getElementById('btnManualClock').style.display = currentRoom.clockMode === 'manual' ? 'inline-flex' : 'none';
  updateVariantHud(currentRoom.engine);
  updateClockBarsUI();
}

function updateClockBarsUI() {
  if (!currentRoom) return;
  const topColor = boardFlipped ? 'w' : 'b';
  const bottomColor = boardFlipped ? 'b' : 'w';

  const topPlayer = topColor === 'w' ? currentRoom.white : currentRoom.black;
  const bottomPlayer = bottomColor === 'w' ? currentRoom.white : currentRoom.black;

  const topTime = topColor === 'w' ? currentRoom.whiteTime : currentRoom.blackTime;
  const bottomTime = bottomColor === 'w' ? currentRoom.whiteTime : currentRoom.blackTime;

  const topColorName = topColor === 'w' ? 'Trắng' : 'Đen';
  const bottomColorName = bottomColor === 'w' ? 'Trắng' : 'Đen';

  document.getElementById('topPlayerAvatar').innerHTML = ChessPieces.getAvatarSvg(topPlayer?.avatar || (topColor === 'w' ? 'king' : 'queen'));
  document.getElementById('bottomPlayerAvatar').innerHTML = ChessPieces.getAvatarSvg(bottomPlayer?.avatar || (bottomColor === 'w' ? 'king' : 'queen'));

  const topLabelEl = document.getElementById('topPlayerLabel');
  if (topPlayer) {
    topLabelEl.innerHTML = topPlayer.id > 0
      ? `${topColorName} · <span class="clickable-name" onclick="openUserProfile('${escapeHtml(topPlayer.username)}')">${escapeHtml(topPlayer.username)}</span> <span class="muted-meta mono-num">(${topPlayer.elo})</span>`
      : `${topColorName} · ${escapeHtml(topPlayer.username)} <span class="muted-meta mono-num">(${topPlayer.elo})</span>`;
  } else {
    topLabelEl.textContent = `${topColorName} · Đang chờ đối thủ...`;
  }

  const bottomLabelEl = document.getElementById('bottomPlayerLabel');
  if (bottomPlayer) {
    bottomLabelEl.innerHTML = bottomPlayer.id > 0
      ? `${bottomColorName} · <span class="clickable-name" onclick="openUserProfile('${escapeHtml(bottomPlayer.username)}')">${escapeHtml(bottomPlayer.username)}</span> <span class="muted-meta mono-num">(${bottomPlayer.elo})</span>`
      : `${bottomColorName} · ${escapeHtml(bottomPlayer.username)} <span class="muted-meta mono-num">(${bottomPlayer.elo})</span>`;
  } else {
    bottomLabelEl.textContent = `${bottomColorName} · Đang chờ đối thủ...`;
  }

  const topClockEl = document.getElementById('topClock');
  const bottomClockEl = document.getElementById('bottomClock');
  topClockEl.textContent = formatClockDisplay(topTime);
  bottomClockEl.textContent = formatClockDisplay(bottomTime);
  topClockEl.classList.toggle('low-time', topTime <= 20);
  bottomClockEl.classList.toggle('low-time', bottomTime <= 20);

  document.getElementById('topClockBar').classList.toggle('active-turn', currentRoom.activeClock === topColor && !currentRoom.ended);
  document.getElementById('bottomClockBar').classList.toggle('active-turn', currentRoom.activeClock === bottomColor && !currentRoom.ended);
}

socket.on('clock_tick', ({ whiteTime, blackTime, activeClock }) => {
  if (!currentRoom || isBotMatch) return;
  currentRoom.whiteTime = whiteTime;
  currentRoom.blackTime = blackTime;
  currentRoom.activeClock = activeClock;
  updateClockBarsUI();
});

// ==================== 2D SVG CHESSBOARD RENDERER ====================

function findKingSquare(chess, color) {
  const board = chess.board();
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type === 'k' && p.color === color) {
        return files[c] + (8 - r);
      }
    }
  }
  return null;
}

function renderChessBoardTo(containerId, fen, options = {}) {
  const {
    flipped = false,
    selectedSq = null,
    selectedDrop = null,
    lastMove = null,
    moveFx = null,
    hintSquares = [],
    engine = null,
    onSquareClickHandler = null,
    idPrefix = 'sq_'
  } = options;

  const activeEngine = engine || new ChessVariants.VariantChess('standard', { variant: 'standard', fen });
  const board = activeEngine.board();
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';

  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const inCheck = chessInCheck(activeEngine);
  const checkedKingSq = inCheck ? findKingSquare(activeEngine, activeEngine.turn()) : null;
  const isKoth = activeEngine.variant === 'koth';

  const legalTargets = new Map();
  if (selectedDrop && activeEngine.variant === 'crazyhouse') {
    const drops = activeEngine.legalDrops(selectedDrop);
    for (const d of drops) legalTargets.set(d.to, false);
  } else if (selectedSq) {
    const moves = activeEngine.moves({ square: selectedSq, verbose: true });
    for (const m of moves) {
      legalTargets.set(m.to, Boolean(m.captured));
    }
  }

  const forcedCaptureOrigins = new Set();
  if (activeEngine.variant === 'antichess' && activeEngine.hasMandatoryCapture()) {
    activeEngine.moves().forEach((m) => forcedCaptureOrigins.add(m.from));
  }

  for (let rowIdx = 0; rowIdx < 8; rowIdx++) {
    for (let colIdx = 0; colIdx < 8; colIdx++) {
      const r = flipped ? 7 - rowIdx : rowIdx;
      const c = flipped ? 7 - colIdx : colIdx;
      const sqName = files[c] + (8 - r);

      const sqDiv = document.createElement('div');
      sqDiv.id = `${idPrefix}${sqName}`;
      sqDiv.className = `sq ${(r + c) % 2 === 0 ? 'light' : 'dark'}`;
      if (isKoth && ChessVariants.HILL_SQUARES.includes(sqName)) sqDiv.classList.add('hill-sq');
      if (forcedCaptureOrigins.has(sqName)) sqDiv.classList.add('forced-capture-from');
      if (selectedSq === sqName) sqDiv.classList.add('selected');
      if (lastMove && (lastMove.from === sqName || lastMove.to === sqName)) sqDiv.classList.add('last-move-sq');
      if (checkedKingSq === sqName) sqDiv.classList.add('king-in-check');
      if (hintSquares.includes(sqName)) sqDiv.classList.add('hint-sq');

      if (colIdx === 0) {
        const rankSpan = document.createElement('span');
        rankSpan.className = 'coord-rank';
        rankSpan.textContent = String(8 - r);
        sqDiv.appendChild(rankSpan);
      }
      if (rowIdx === 7) {
        const fileSpan = document.createElement('span');
        fileSpan.className = 'coord-file';
        fileSpan.textContent = files[c];
        sqDiv.appendChild(fileSpan);
      }

      const piece = board[r][c];
      if (piece) {
        const wrap = document.createElement('div');
        wrap.className = 'piece-wrapper';
        if (moveFx && moveFx.to === sqName) {
          wrap.classList.add(moveFx.isDrop ? 'piece-dropped' : 'piece-landed');
        }
        wrap.innerHTML = ChessPieces.getPieceSvg(piece.color, piece.type);
        sqDiv.appendChild(wrap);
      }

      if (legalTargets.has(sqName)) {
        const marker = document.createElement('div');
        marker.className = legalTargets.get(sqName) ? 'legal-capture-ring' : 'legal-dot';
        sqDiv.appendChild(marker);
      }

      if (onSquareClickHandler) {
        sqDiv.onclick = () => onSquareClickHandler(sqName);
      }
      container.appendChild(sqDiv);
    }
  }
}

function getMainPlayableColor() {
  if (!currentRoom || currentRoom.ended || !currentRoom.engine) return null;
  const turn = currentRoom.engine.turn();
  if (isBotMatch) return !botThinking && turn === botUserSide ? turn : null;
  if (!currentRoom.white || !currentRoom.black || !currentUser) return null;
  if (turn === 'w' && currentUser.id === currentRoom.white.id) return 'w';
  if (turn === 'b' && currentUser.id === currentRoom.black.id) return 'b';
  return null;
}

function renderBoard2D(fen) {
  const eng = currentRoom?.engine || new ChessVariants.VariantChess('standard', { variant: 'standard', fen });
  renderChessBoardTo('board2DContainer', eng.fen(), {
    flipped: boardFlipped,
    selectedSq: selectedSquare,
    selectedDrop: selectedDropPiece,
    lastMove: lastMoveSquares,
    moveFx: lastMoveFx,
    engine: eng,
    onSquareClickHandler: onMainSquareClick,
    idPrefix: 'sq_'
  });
  renderCrazyhousePockets(
    eng,
    'topPocketBar',
    'bottomPocketBar',
    boardFlipped,
    getMainPlayableColor(),
    selectedDropPiece,
    (pieceType) => {
      selectedSquare = null;
      selectedDropPiece = pieceType;
      renderBoard2D(eng.fen());
    }
  );
  updateVariantHud(eng);
}

function animatePieceGlide(fromSq, toSq, pieceObj, onComplete) {
  const fromEl = document.getElementById(`sq_${fromSq}`);
  const toEl = document.getElementById(`sq_${toSq}`);
  if (!fromEl || !toEl || !pieceObj) {
    if (onComplete) onComplete();
    return;
  }

  const rFrom = fromEl.getBoundingClientRect();
  const rTo = toEl.getBoundingClientRect();

  const glider = document.createElement('div');
  glider.className = 'glide-piece';
  glider.innerHTML = ChessPieces.getPieceSvg(pieceObj.color, pieceObj.type);
  glider.style.width = `${rFrom.width * 0.86}px`;
  glider.style.height = `${rFrom.height * 0.86}px`;
  glider.style.left = `${rFrom.left + rFrom.width * 0.07}px`;
  glider.style.top = `${rFrom.top + rFrom.height * 0.07}px`;
  document.body.appendChild(glider);

  requestAnimationFrame(() => {
    const dx = rTo.left - rFrom.left;
    const dy = rTo.top - rFrom.top;
    glider.style.transform = `translate(${dx}px, ${dy}px)`;
  });

  setTimeout(() => {
    glider.remove();
    if (onComplete) onComplete();
  }, 220);
}

function playMoveAudio(moveObj, inCheck) {
  if (inCheck) {
    playChessSound('check');
  } else if (moveObj?.promotion) {
    playChessSound('promote');
  } else if (moveObj?.flags && (moveObj.flags.includes('k') || moveObj.flags.includes('q'))) {
    playChessSound('castle');
  } else if (moveObj?.captured) {
    playChessSound('capture');
  } else {
    playChessSound('move');
  }
}

function renderCapturedTrays() {
  const wEl = document.getElementById('capturedByWhite');
  const bEl = document.getElementById('capturedByBlack');
  const order = { q: 1, r: 2, b: 3, n: 4, p: 5 };
  const sortFn = (a, b) => (order[a.type] || 9) - (order[b.type] || 9);

  wEl.innerHTML = [...capturedByWhite].sort(sortFn)
    .map((p) => `<span class="capture-piece-item">${ChessPieces.getPieceSvg(p.color, p.type)}</span>`)
    .join('') || '<span class="muted-meta">—</span>';

  bEl.innerHTML = [...capturedByBlack].sort(sortFn)
    .map((p) => `<span class="capture-piece-item">${ChessPieces.getPieceSvg(p.color, p.type)}</span>`)
    .join('') || '<span class="muted-meta">—</span>';
}

function renderMoveHistory() {
  const box = document.getElementById('moveHistoryList');
  document.getElementById('moveCountMeta').textContent = `${matchMovesLog.length} nước`;
  if (!matchMovesLog.length) {
    box.innerHTML = '<span class="muted-meta" style="grid-column:1/-1;">Chưa có nước đi nào.</span>';
    return;
  }

  let html = '';
  for (let i = 0; i < matchMovesLog.length; i += 2) {
    const moveNum = Math.floor(i / 2) + 1;
    const wMove = matchMovesLog[i]?.san || '';
    const bMove = matchMovesLog[i + 1]?.san || '';
    html += `<span class="move-num">${moveNum}.</span><span>${escapeHtml(wMove)}</span><span>${escapeHtml(bMove)}</span>`;
  }
  box.innerHTML = html;
  box.scrollTop = box.scrollHeight;
}

// ==================== PAWN PROMOTION PICKER ====================

function pickPromotionPiece(color, allowKing = false) {
  return new Promise((resolve) => {
    const modal = document.getElementById('promotionModal');
    const grid = document.getElementById('promotionOptions');
    grid.innerHTML = '';
    const choices = allowKing ? ['q', 'r', 'b', 'n', 'k'] : ['q', 'r', 'b', 'n'];
    grid.style.gridTemplateColumns = `repeat(${choices.length}, 1fr)`;
    choices.forEach((type) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'promo-choice-btn';
      btn.innerHTML = ChessPieces.getPieceSvg(color, type);
      btn.onclick = () => {
        modal.style.display = 'none';
        resolve(type);
      };
      grid.appendChild(btn);
    });
    modal.style.display = 'flex';
  });
}

// ==================== BOARD CLICK & MOVE EXECUTION (ALL 6 VARIANTS) ====================

async function onMainSquareClick(sqName) {
  if (!currentRoom || currentRoom.ended || !currentRoom.engine) return;
  if (isBotMatch && botThinking) return;

  const eng = currentRoom.engine;
  const turn = eng.turn();

  // Enforce side ownership
  if (isBotMatch) {
    if (turn !== botUserSide) return;
  } else {
    if (!currentRoom.white || !currentRoom.black) return;
    if (turn === 'w' && currentUser.id !== currentRoom.white.id) return;
    if (turn === 'b' && currentUser.id !== currentRoom.black.id) return;
  }

  // Handle Crazyhouse pocket drop!
  if (selectedDropPiece && eng.variant === 'crazyhouse') {
    const dropPiece = selectedDropPiece;
    const legalDrops = eng.legalDrops(dropPiece);
    const matchedDrop = legalDrops.find((d) => d.to === sqName);
    selectedDropPiece = null;
    if (!matchedDrop) {
      renderBoard2D(eng.fen());
      return;
    }

    if (isBotMatch) {
      const moveObj = eng.move({ drop: dropPiece, to: sqName });
      if (!moveObj) { renderBoard2D(eng.fen()); return; }
      finishLocalUserMove(moveObj);
    } else {
      socket.emit('make_move', { roomId: currentRoom.id, drop: dropPiece, to: sqName });
      renderBoard2D(eng.fen());
    }
    return;
  }

  if (!selectedSquare) {
    const p = eng.get(sqName);
    if (p && p.color === turn) {
      selectedSquare = sqName;
      renderBoard2D(eng.fen());
    }
    return;
  }

  if (selectedSquare === sqName) {
    selectedSquare = null;
    renderBoard2D(eng.fen());
    return;
  }

  const clickedPiece = eng.get(sqName);
  if (clickedPiece && clickedPiece.color === turn) {
    selectedSquare = sqName;
    renderBoard2D(eng.fen());
    return;
  }

  const fromSq = selectedSquare;
  const toSq = sqName;
  selectedSquare = null;

  const legalMoves = eng.moves({ square: fromSq }).filter((m) => m.to === toSq);
  if (!legalMoves.length) {
    if (eng.variant === 'antichess' && eng.hasMandatoryCapture()) {
      showToast('Luật Antichess: Bạn BẮT BUỘC phải ăn quân!', 'error');
    }
    renderBoard2D(eng.fen());
    return;
  }

  let promotion = undefined;
  if (legalMoves.some((m) => m.promotion)) {
    promotion = await pickPromotionPiece(turn, eng.variant === 'antichess');
  }

  if (isBotMatch) {
    const pFrom = eng.get(fromSq);
    const moveObj = eng.move({ from: fromSq, to: toSq, promotion });
    if (!moveObj) {
      renderBoard2D(eng.fen());
      return;
    }
    animatePieceGlide(fromSq, toSq, pFrom, () => finishLocalUserMove(moveObj));
  } else {
    socket.emit('make_move', {
      roomId: currentRoom.id,
      from: fromSq,
      to: toSq,
      promotion: promotion || 'q'
    });
    renderBoard2D(eng.fen());
  }
}

async function finishLocalUserMove(moveObj) {
  const eng = currentRoom.engine;
  if (moveObj.color === 'w') {
    currentRoom.whiteTime = Math.min(86400, currentRoom.whiteTime + (currentRoom.incrementSeconds || 0));
  } else {
    currentRoom.blackTime = Math.min(86400, currentRoom.blackTime + (currentRoom.incrementSeconds || 0));
  }
  if (currentRoom.clockMode === 'auto') {
    currentRoom.activeClock = eng.turn();
    if (currentRoom.activeClock === 'w') currentRoom.whiteDelayLeft = currentRoom.delaySeconds || 0;
    else currentRoom.blackDelayLeft = currentRoom.delaySeconds || 0;
  }

  if (moveObj.captured) {
    if (moveObj.color === 'w') capturedByWhite.push({ color: 'b', type: moveObj.captured });
    else capturedByBlack.push({ color: 'w', type: moveObj.captured });
  }

  currentRoom.fen = eng.fen();
  lastFenTracked = currentRoom.fen;
  lastMoveSquares = moveObj.drop ? { from: moveObj.to, to: moveObj.to } : { from: moveObj.from, to: moveObj.to };
  lastMoveFx = { to: moveObj.to, isDrop: Boolean(moveObj.drop), wasCapture: Boolean(moveObj.captured) };
  const inCheck = eng.inCheck();

  matchMovesLog.push({
    san: moveObj.san,
    from: moveObj.from,
    to: moveObj.to,
    drop: moveObj.drop || null,
    color: moveObj.color,
    inCheck,
    fenBefore: moveObj.fenBefore,
    fenAfter: currentRoom.fen
  });

  playMoveAudio(moveObj, inCheck);
  if (inCheck) flashCheckBanner('checkBanner', 'mainBoardFrame');
  syncRoomUI();
  renderBoard2D(currentRoom.fen);
  if (moveObj.captured) triggerCaptureBurst(`sq_${moveObj.to}`);
  renderCapturedTrays();
  renderMoveHistory();
  updateClockBarsUI();
  if (scene3DInit) rebuild3DPieces(currentRoom.fen);

  if (!checkBotGameOver(moveObj.color)) {
    await requestStockfishBotTurn();
  }
}

socket.on('move_made', ({ variant, fen, move, inCheck, pockets, promotedSquares, checksGiven, activeClock, whiteTime, blackTime }) => {
  const prevFen = currentRoom ? currentRoom.fen : lastFenTracked;
  const pFrom = move ? { color: move.color, type: move.piece } : null;

  if (currentRoom) {
    currentRoom.fen = fen;
    currentRoom.activeClock = activeClock;
    if (typeof whiteTime === 'number') currentRoom.whiteTime = whiteTime;
    if (typeof blackTime === 'number') currentRoom.blackTime = blackTime;
    if (!currentRoom.engine) {
      currentRoom.engine = new ChessVariants.VariantChess(variant || currentRoom.variant || 'standard', { variant, fen, pockets, promotedSquares, checksGiven });
    } else {
      currentRoom.engine.loadState({ variant: variant || currentRoom.variant, fen, pockets, promotedSquares, checksGiven });
    }
  }
  lastFenTracked = fen;
  if (move) {
    lastMoveSquares = move.drop ? { from: move.to, to: move.to } : { from: move.from, to: move.to };
    lastMoveFx = { to: move.to, isDrop: Boolean(move.drop), wasCapture: Boolean(move.captured) };
    if (move.captured) {
      if (move.color === 'w') capturedByWhite.push({ color: 'b', type: move.captured });
      else capturedByBlack.push({ color: 'w', type: move.captured });
    }
    matchMovesLog.push({
      san: move.san,
      from: move.from,
      to: move.to,
      drop: move.drop || null,
      color: move.color,
      inCheck,
      fenBefore: prevFen,
      fenAfter: fen
    });
  }

  const finalizeRemoteMove = async () => {
    playMoveAudio(move, Boolean(inCheck));
    if (inCheck) flashCheckBanner('checkBanner', 'mainBoardFrame');

    syncRoomUI();
    renderBoard2D(fen);
    if (move?.captured) triggerCaptureBurst(`sq_${move.to}`);
    renderCapturedTrays();
    renderMoveHistory();
    updateClockBarsUI();
    if (scene3DInit) rebuild3DPieces(fen);

    if ((variant || 'standard') !== 'antichess') {
      const { ok, data: evalRes } = await apiFetch('/api/stockfish/eval', {
        method: 'POST',
        body: { fen, depth: 10 }
      });
      if (ok && evalRes) {
        updateEvalSidebar(fen, evalRes.centipawns || 0, evalRes.mate, evalRes.engine, evalRes.continuation);
      }
    }
  };

  if (!move || move.drop) {
    finalizeRemoteMove();
  } else {
    animatePieceGlide(move.from, move.to, pFrom, finalizeRemoteMove);
  }
});

// ==================== BOARD CONTROLS, THEME, 3D & EVAL SIDEBAR ====================

document.getElementById('boardThemeSelect').addEventListener('change', (e) => {
  currentBoardTheme = e.target.value;
  const boardEl = document.getElementById('board2DContainer');
  const learnBoardEl = document.getElementById('learnBoardContainer');
  ['theme-ocean', 'theme-wood', 'theme-emerald'].forEach((cls) => {
    boardEl.classList.remove(cls);
    learnBoardEl.classList.remove(cls);
  });
  boardEl.classList.add(`theme-${currentBoardTheme}`);
  learnBoardEl.classList.add(`theme-${currentBoardTheme}`);
});

document.getElementById('btnFlipBoard').onclick = () => {
  boardFlipped = !boardFlipped;
  renderBoard2D(currentRoom ? currentRoom.fen : lastFenTracked);
  updateClockBarsUI();
};

function updateEvalSidebar(fen, centipawns, mate = null, engineName = null, continuation = '') {
  const matWeights = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const tmp = new Chess(fen);
  let whiteMat = 0;
  let blackMat = 0;
  for (const row of tmp.board()) {
    for (const sq of row) {
      if (sq) {
        const w = matWeights[sq.type] || 0;
        if (sq.color === 'w') whiteMat += w;
        else blackMat += w;
      }
    }
  }
  const matDiff = whiteMat - blackMat;
  document.getElementById('materialAdvantageBadge').textContent = matDiff > 0 ? `+${matDiff}` : `${matDiff}`;

  const cpVal = Number(centipawns) || 0;
  let pct = 50 + (cpVal / 800) * 45;
  if (mate !== null && mate !== undefined) {
    pct = mate > 0 ? 97 : 3;
  }
  pct = Math.max(4, Math.min(96, pct));
  document.getElementById('cpBarFill').style.height = `${pct}%`;

  const scoreLabel = mate !== null && mate !== undefined
    ? `${mate > 0 ? 'M' : '-M'}${Math.abs(mate)}`
    : `${cpVal > 0 ? '+' : ''}${(cpVal / 100).toFixed(1)}`;
  document.getElementById('cpScoreLabel').textContent = scoreLabel;

  if (engineName) {
    document.getElementById('engineStatusMeta').textContent = `${engineName} · Đánh giá ${scoreLabel}`;
  }

  const lineBox = document.getElementById('stockfishBestMoveBox');
  if (continuation) {
    lineBox.style.display = 'block';
    lineBox.textContent = `Biến tốt nhất (${engineName || 'Stockfish'}): ${continuation}`;
  } else {
    lineBox.style.display = 'none';
  }
}

function classifyMoveQuality(cpBefore, cpAfter, color) {
  const delta = color === 'w' ? cpAfter - cpBefore : cpBefore - cpAfter;
  if (delta >= 220) return { label: 'Brilliant !!', cls: 'tag-brilliant' };
  if (delta >= -20) return { label: 'Best', cls: 'tag-best' };
  if (delta >= -65) return { label: 'Good', cls: 'tag-good' };
  if (delta >= -140) return { label: 'Inaccuracy ?!', cls: 'tag-inaccuracy' };
  if (delta >= -280) return { label: 'Mistake ?', cls: 'tag-mistake' };
  return { label: 'Blunder ??', cls: 'tag-blunder' };
}

async function runPostMatchAnalysis() {
  switchRightTab('analysis');
  const list = document.getElementById('analysisMovesList');
  if (!matchMovesLog.length) {
    list.innerHTML = '<p class="empty-state">Chưa có nước đi nào để phân tích.</p>';
    return;
  }

  list.innerHTML = '<p class="empty-state">Đang kết nối Stockfish API phân tích từng nước đi...</p>';
  let html = '';
  let runningCp = 0;

  for (let i = 0; i < matchMovesLog.length; i++) {
    const m = matchMovesLog[i];
    const { data: evalData } = await apiFetch('/api/stockfish/eval', {
      method: 'POST',
      body: { fen: m.fenAfter, depth: 10 }
    });
    const nextCp = Number(evalData?.centipawns) || 0;
    const grade = classifyMoveQuality(runningCp, nextCp, m.color);
    runningCp = nextCp;

    const sideLabel = m.color === 'w' ? 'Trắng' : 'Đen';
    const evalStr = `${nextCp > 0 ? '+' : ''}${(nextCp / 100).toFixed(2)}`;
    html += `
      <div class="analysis-row">
        <span class="mono-num"><strong>${i + 1}.</strong> ${sideLabel} <strong>${escapeHtml(m.san)}</strong> <span class="muted-meta">(${evalStr})</span></span>
        <span class="${grade.cls}">${grade.label}</span>
      </div>`;
    list.innerHTML = html;
  }
}

document.getElementById('btnAnalyzeMatch').onclick = runPostMatchAnalysis;
document.getElementById('btnRunAnalysisSmall').onclick = runPostMatchAnalysis;

document.getElementById('btnManualClock').onclick = () => {
  if (!currentRoom || currentRoom.ended) return;
  if (isBotMatch) {
    currentRoom.activeClock = currentRoom.activeClock === 'w' ? 'b' : 'w';
    if (currentRoom.activeClock === 'w') currentRoom.whiteDelayLeft = currentRoom.delaySeconds || 0;
    else currentRoom.blackDelayLeft = currentRoom.delaySeconds || 0;
    updateClockBarsUI();
    playChessSound('move');
  } else {
    socket.emit('press_manual_clock', { roomId: currentRoom.id });
  }
};

document.getElementById('btnOfferDraw').onclick = () => {
  if (!currentRoom || currentRoom.ended) return;
  if (isBotMatch) {
    showToast('Chế độ đấu Stockfish API không hỗ trợ đề nghị hoà.', 'info');
    return;
  }
  socket.emit('offer_draw', { roomId: currentRoom.id });
  showToast('Đã gửi đề nghị hoà tới đối thủ.', 'info');
};

socket.on('draw_offered', ({ roomId }) => {
  playChessSound('notify');
  openConfirmModal(
    'Đề nghị hoà cờ',
    'Đối thủ đề nghị kết thúc ván đấu với kết quả Hoà. Bạn có đồng ý không?',
    () => {
      socket.emit('accept_draw', { roomId });
    },
    'Đồng ý hoà',
    'Từ chối'
  );
});

document.getElementById('btnResign').onclick = () => {
  if (!currentRoom || currentRoom.ended) return;
  openConfirmModal(
    'Xác nhận đầu hàng',
    'Bạn có chắc chắn muốn đầu hàng ván đấu hiện tại?',
    () => {
      if (isBotMatch) {
        const winner = botUserSide === 'w' ? 'b' : 'w';
        finishBotMatch(winner, 'Bạn đã đầu hàng');
      } else {
        socket.emit('resign_game', { roomId: currentRoom.id });
      }
    },
    'Đầu hàng',
    'Tiếp tục đánh'
  );
};

// ==================== GAME OVER MODAL ON BOTH SIDES ====================

function showGameOverModal(payload) {
  if (!payload || (payload.roomId && payload.roomId === lastGameOverRoomId)) return;
  lastGameOverRoomId = payload.roomId || String(Date.now());

  if (payload.movesHistory && payload.movesHistory.length) {
    matchMovesLog = payload.movesHistory;
    renderMoveHistory();
  }

  const { winnerColor, reason, rated, white, black } = payload;

  // Update local user Elo if affected
  if (currentUser) {
    if (white && currentUser.id === white.id) {
      currentUser.elo = white.newElo;
      updateHeaderUserUI();
    } else if (black && currentUser.id === black.id) {
      currentUser.elo = black.newElo;
      updateHeaderUserUI();
    }
  }

  // Determine personalized Win / Loss / Draw banner for THIS player's side!
  const amWhite = currentUser && white && currentUser.id === white.id;
  const amBlack = currentUser && black && currentUser.id === black.id;

  let headline = 'VÁN ĐẤU KẾT THÚC';
  let bannerClass = 'draw';

  if (winnerColor === 'draw') {
    headline = 'HOÀ CỜ!';
    bannerClass = 'draw';
    playChessSound('draw');
  } else if (amWhite) {
    if (winnerColor === 'w') {
      headline = 'BẠN ĐÃ THẮNG!';
      bannerClass = 'victory';
      playChessSound('victory');
      triggerVictoryConfetti();
    } else {
      headline = 'BẠN ĐÃ THUA!';
      bannerClass = 'defeat';
      playChessSound('defeat');
    }
  } else if (amBlack) {
    if (winnerColor === 'b') {
      headline = 'BẠN ĐÃ THẮNG!';
      bannerClass = 'victory';
      playChessSound('victory');
      triggerVictoryConfetti();
    } else {
      headline = 'BẠN ĐÃ THUA!';
      bannerClass = 'defeat';
      playChessSound('defeat');
    }
  } else {
    headline = winnerColor === 'w' ? 'QUÂN TRẮNG THẮNG!' : 'QUÂN ĐEN THẮNG!';
    bannerClass = 'victory';
    playChessSound('notify');
  }

  const bannerEl = document.getElementById('gameOverBanner');
  bannerEl.className = `game-over-banner ${bannerClass}`;
  document.getElementById('gameOverHeadline').textContent = headline;
  document.getElementById('gameOverReason').textContent = reason || 'Kết thúc ván cờ';

  const renderSideCard = (sideLabel, sideData, isMe) => {
    const resLabel = sideData.result === 'win' ? 'ĐÃ THẮNG' : sideData.result === 'loss' ? 'ĐÃ THUA' : 'HOÀ';
    const resCls = sideData.result === 'win' ? 'result-label-win' : sideData.result === 'loss' ? 'result-label-loss' : 'result-label-draw';
    const boxCls = sideData.result === 'win' ? 'winner-box' : sideData.result === 'loss' ? 'loser-box' : '';
    const diffStr = sideData.diff >= 0 ? `+${sideData.diff}` : `${sideData.diff}`;
    return {
      cls: `side-result-box ${boxCls}`,
      html: `
        <div class="muted-meta">${sideLabel}${isMe ? ' (Bạn)' : ''}</div>
        <strong>${escapeHtml(sideData.username)}</strong>
        <div class="${resCls}">${resLabel}</div>
        <div class="mono-num muted-meta">
          Elo: ${sideData.oldElo} → <strong>${sideData.newElo}</strong>
          ${rated ? `(<span class="${sideData.diff >= 0 ? 'result-label-win' : 'result-label-loss'}">${diffStr}</span>)` : '(Không tính Elo)'}
        </div>
      `
    };
  };

  const wCard = renderSideCard('Quân Trắng', white, amWhite);
  const bCard = renderSideCard('Quân Đen', black, amBlack);

  const wBox = document.getElementById('resultWhiteCard');
  wBox.className = wCard.cls;
  wBox.innerHTML = wCard.html;

  const bBox = document.getElementById('resultBlackCard');
  bBox.className = bCard.cls;
  bBox.innerHTML = bCard.html;

  const eloInfoEl = document.getElementById('eloFormulaSummary');
  if (rated && white.expected !== undefined) {
    eloInfoEl.textContent = `Công thức Elo FIDE (R' = R + K × (S - E)): Trắng K=${white.kFactor}, kỳ vọng ${white.expected}% · Đen K=${black.kFactor}, kỳ vọng ${black.expected}%.`;
  } else {
    eloInfoEl.textContent = 'Trận giao hữu / Đấu máy Stockfish — hệ số Elo xếp hạng không thay đổi.';
  }

  document.getElementById('gameOverModal').style.display = 'flex';
  if (currentRoom) currentRoom.ended = true;
}

socket.on('game_over', showGameOverModal);
socket.on('game_over_direct', showGameOverModal);

document.getElementById('btnGameOverClose').onclick = () => {
  document.getElementById('gameOverModal').style.display = 'none';
};

document.getElementById('btnGameOverAnalyze').onclick = () => {
  document.getElementById('gameOverModal').style.display = 'none';
  runPostMatchAnalysis();
};

// ==================== LEARN: PUZZLES, LESSONS & PIECE GUIDE ====================

async function loadPuzzleProgress() {
  if (!currentUser) return;
  const { ok, data } = await apiFetch('/api/puzzles/progress');
  if (ok && Array.isArray(data)) {
    solvedPuzzleIds = new Set(data);
    updatePuzzleProgressLabel();
  }
}

function updatePuzzleProgressLabel() {
  const total = ChessLearnData.PUZZLES.length;
  document.getElementById('puzzleProgressMeta').textContent = `${solvedPuzzleIds.size} / ${total} đã giải`;
}

function initLearnView() {
  loadPuzzle(0);
  loadLesson(0);
  renderPieceGuide();
  renderLearnView();
}

document.querySelectorAll('[data-learn-tab]').forEach((btn) => {
  btn.onclick = () => {
    activeLearnTab = btn.dataset.learnTab;
    document.querySelectorAll('[data-learn-tab]').forEach((b) => b.classList.toggle('active', b === btn));
    renderLearnView();
  };
});

function renderLearnView() {
  const stage = document.getElementById('learnInteractiveStage');
  const videoStage = document.getElementById('videoLessonStage');
  const guide = document.getElementById('pieceGuideGrid');
  const puzCtrl = document.getElementById('puzzleControlsRow');
  const lesCtrl = document.getElementById('lessonControlsRow');
  const listEl = document.getElementById('learnItemList');

  if (activeLearnTab === 'pieces') {
    stage.style.display = 'none';
    if (videoStage) videoStage.style.display = 'none';
    guide.style.display = 'grid';
    document.getElementById('learnBoardTitle').textContent = 'Hệ thống quân cờ & Điểm giá trị';
    document.getElementById('learnBoardSubtitle').textContent = 'Tìm hiểu sức mạnh và cách di chuyển từng quân cờ';
    document.getElementById('learnListHeading').textContent = 'Mẹo chiến thuật cốt lõi';
    listEl.innerHTML = `
      <div class="list-row"><div class="list-row-main"><span class="list-row-title">1. Kiểm soát trung tâm</span><span class="list-row-meta">4 ô e4, d4, e5, d5 là trái tim của bàn cờ. Hãy đưa tốt và Mã hướng vào trung tâm ngay đầu ván.</span></div></div>
      <div class="list-row"><div class="list-row-main"><span class="list-row-title">2. Phát triển quân nhẹ trước</span><span class="list-row-meta">Ưu tiên đưa Mã và Tượng ra chiến đấu trước khi di chuyển Hậu quá sớm.</span></div></div>
      <div class="list-row"><div class="list-row-main"><span class="list-row-title">3. An toàn cho Vua (Nhập thành)</span><span class="list-row-meta">Nhập thành sớm giúp bảo vệ Vua sau hàng tốt và kết nối hai quân Xe.</span></div></div>
      <div class="list-row"><div class="list-row-main"><span class="list-row-title">4. Đếm đòn tấn công trước khi đi</span><span class="list-row-meta">Luôn kiểm tra 3 yếu tố: Chiếu Vua (Checks), Ăn quân (Captures), Đe doạ (Threats).</span></div></div>
    `;
    return;
  }

  if (activeLearnTab === 'videos') {
    stage.style.display = 'none';
    guide.style.display = 'none';
    if (videoStage) videoStage.style.display = 'flex';
    const vids = ChessLearnData.VIDEO_LESSONS || [];
    const v = vids[activeVideoLessonIndex % vids.length];
    document.getElementById('learnBoardTitle').textContent = 'Học Cờ Vua qua Video';
    document.getElementById('learnBoardSubtitle').textContent = `${v.category} · ${v.level} · Thời lượng ${v.duration}`;
    document.getElementById('learnListHeading').textContent = 'Khoá học Video';
    document.getElementById('learnVideoIframe').src = `https://www.youtube.com/embed/${v.youtubeId}?rel=0`;
    document.getElementById('videoLessonTitle').textContent = v.title;
    document.getElementById('videoLessonInstructor').textContent = `${v.instructor} · ${v.duration}`;
    document.getElementById('videoLessonSummary').textContent = v.summary;

    document.getElementById('btnVideoPracticeFen').onclick = () => {
      switchMainView('play');
      startStockfishBotMatch(v.practiceFen, v.variant || 'standard');
      showToast('Đã nạp thế cờ từ bài giảng video vào bàn đấu!', 'success');
    };
    document.getElementById('btnOpenLiveVideoFromLearn').onclick = () => {
      switchMainView('video');
    };

    listEl.innerHTML = vids.map((item, idx) => `
      <button type="button" class="learn-card-btn ${idx === activeVideoLessonIndex ? 'active' : ''}" onclick="selectVideoLesson(${idx})">
        <div style="display:flex;justify-content:space-between;gap:8px;">
          <strong>${escapeHtml(item.title)}</strong>
          <span class="muted-meta mono-num">${escapeHtml(item.duration)}</span>
        </div>
        <span class="muted-meta">${escapeHtml(item.category)} · ${escapeHtml(item.level)}</span>
      </button>
    `).join('');
    return;
  }

  stage.style.display = 'block';
  if (videoStage) videoStage.style.display = 'none';
  guide.style.display = 'none';

  if (activeLearnTab === 'puzzles') {
    puzCtrl.style.display = 'flex';
    lesCtrl.style.display = 'none';
    document.getElementById('learnListHeading').textContent = 'Bài tập chiến thuật';
    updatePuzzleProgressLabel();
    renderPuzzleBoard();

    listEl.innerHTML = ChessLearnData.PUZZLES.map((p, idx) => {
      const solved = solvedPuzzleIds.has(p.id);
      return `
        <button type="button" class="learn-card-btn ${idx === activePuzzleIndex ? 'active' : ''}" onclick="selectPuzzle(${idx})">
          <div style="display:flex;justify-content:space-between;gap:8px;">
            <strong>${escapeHtml(p.title)}</strong>
            <span class="${solved ? 'result-label-win' : 'muted-meta'}">${solved ? 'Đã giải' : `Elo ${p.rating}`}</span>
          </div>
          <span class="muted-meta">${escapeHtml(p.difficulty)} · ${escapeHtml(p.theme)}</span>
        </button>
      `;
    }).join('');
  } else {
    puzCtrl.style.display = 'none';
    lesCtrl.style.display = 'flex';
    document.getElementById('learnListHeading').textContent = 'Bài học Khai cuộc & Tàn cuộc';
    renderLessonBoard();

    listEl.innerHTML = ChessLearnData.LESSONS.map((l, idx) => `
      <button type="button" class="learn-card-btn ${idx === activeLessonIndex ? 'active' : ''}" onclick="selectLesson(${idx})">
        <strong>${escapeHtml(l.title)}</strong>
        <span class="muted-meta">${escapeHtml(l.category)} · ${escapeHtml(l.level)} · ${l.steps.length} nước</span>
      </button>
    `).join('');
  }
}

window.selectVideoLesson = (idx) => {
  activeVideoLessonIndex = idx;
  renderLearnView();
};

function renderPieceGuide() {
  const grid = document.getElementById('pieceGuideGrid');
  grid.innerHTML = ChessLearnData.PIECE_GUIDE.map((item) => `
    <div class="piece-guide-card">
      <div class="piece-guide-icon">${ChessPieces.getPieceSvg('w', item.type)}</div>
      <div>
        <strong>${escapeHtml(item.name)}</strong>
        <div class="muted-meta mono-num" style="margin:2px 0 4px;">Giá trị: ${escapeHtml(item.value)}</div>
        <p class="muted-meta">${escapeHtml(item.desc)}</p>
      </div>
    </div>
  `).join('');
}

function loadPuzzle(idx) {
  activePuzzleIndex = idx % ChessLearnData.PUZZLES.length;
  const p = ChessLearnData.PUZZLES[activePuzzleIndex];
  puzzleChess = new Chess(p.fen);
  puzzleStepIdx = 0;
  puzzleSelectedSq = null;
  puzzleHintSquares = [];

  document.getElementById('learnBoardTitle').textContent = p.title;
  document.getElementById('learnBoardSubtitle').textContent = `${p.difficulty} · ${p.theme} · Mức Elo ${p.rating}`;
  const fb = document.getElementById('learnFeedbackBox');
  fb.className = 'learn-feedback';
  fb.textContent = 'Lượt của Trắng — Hãy tìm nước đi chiến thuật chính xác nhất!';
}

window.selectPuzzle = (idx) => {
  loadPuzzle(idx);
  renderLearnView();
};

function renderPuzzleBoard() {
  if (!puzzleChess) loadPuzzle(0);
  renderChessBoardTo('learnBoardContainer', puzzleChess.fen(), {
    flipped: false,
    selectedSq: puzzleSelectedSq,
    hintSquares: puzzleHintSquares,
    onSquareClickHandler: onPuzzleSquareClick,
    idPrefix: 'lsq_'
  });
}

async function onPuzzleSquareClick(sqName) {
  const p = ChessLearnData.PUZZLES[activePuzzleIndex];
  if (!puzzleChess || puzzleStepIdx >= p.solution.length) return;

  if (!puzzleSelectedSq) {
    const piece = puzzleChess.get(sqName);
    if (piece && piece.color === puzzleChess.turn()) {
      puzzleSelectedSq = sqName;
      renderPuzzleBoard();
    }
    return;
  }

  if (puzzleSelectedSq === sqName) {
    puzzleSelectedSq = null;
    renderPuzzleBoard();
    return;
  }

  const clickedPiece = puzzleChess.get(sqName);
  if (clickedPiece && clickedPiece.color === puzzleChess.turn()) {
    puzzleSelectedSq = sqName;
    renderPuzzleBoard();
    return;
  }

  const fromSq = puzzleSelectedSq;
  const toSq = sqName;
  puzzleSelectedSq = null;
  puzzleHintSquares = [];

  const expectedUci = p.solution[puzzleStepIdx];
  const candidate = fromSq + toSq;
  const fb = document.getElementById('learnFeedbackBox');

  // Check legality first
  const testMove = puzzleChess.move({ from: fromSq, to: toSq, promotion: 'q' });
  if (!testMove) {
    renderPuzzleBoard();
    return;
  }

  // Accept exact solution OR any immediate checkmate!
  const isMate = chessIsCheckmate(puzzleChess);
  if (candidate === expectedUci.slice(0, 4) || isMate) {
    const inCheck = chessInCheck(puzzleChess);
    playMoveAudio(testMove, inCheck);
    if (inCheck) flashCheckBanner('learnCheckBanner');
    puzzleStepIdx++;
    renderPuzzleBoard();

    if (puzzleStepIdx >= p.solution.length || isMate) {
      fb.className = 'learn-feedback success';
      fb.textContent = `Chính xác! ${p.explanation}`;
      playChessSound('victory');
      triggerVictoryConfetti();
      solvedPuzzleIds.add(p.id);
      updatePuzzleProgressLabel();
      apiFetch('/api/puzzles/solve', { method: 'POST', body: { puzzleId: p.id } });
      renderLearnView();
    } else {
      fb.className = 'learn-feedback success';
      fb.textContent = 'Nước đi chính xác! Đối thủ đang đáp trả...';
      // Auto-play opponent's forced reply
      const replyUci = p.solution[puzzleStepIdx];
      setTimeout(() => {
        const rep = puzzleChess.move({ from: replyUci.slice(0, 2), to: replyUci.slice(2, 4), promotion: replyUci[4] || 'q' });
        if (rep) {
          puzzleStepIdx++;
          playMoveAudio(rep, chessInCheck(puzzleChess));
          renderPuzzleBoard();
          fb.className = 'learn-feedback';
          fb.textContent = 'Tốt lắm! Hãy tung đòn kết liễu ở nước tiếp theo.';
        }
      }, 480);
    }
  } else {
    puzzleChess.undo();
    playChessSound('defeat');
    fb.className = 'learn-feedback error';
    fb.textContent = 'Chưa chính xác! Hãy thử lại hoặc nhấn "Gợi ý" / "Hỏi Stockfish API".';
    renderPuzzleBoard();
  }
}

document.getElementById('btnPuzzleHint').onclick = () => {
  const p = ChessLearnData.PUZZLES[activePuzzleIndex];
  const expected = p.solution[puzzleStepIdx];
  if (expected) {
    puzzleHintSquares = [expected.slice(0, 2)];
    renderPuzzleBoard();
  }
  const fb = document.getElementById('learnFeedbackBox');
  fb.className = 'learn-feedback';
  fb.textContent = `Gợi ý: ${p.hint}`;
};

document.getElementById('btnPuzzleStockfish').onclick = async () => {
  if (!puzzleChess) return;
  const fb = document.getElementById('learnFeedbackBox');
  fb.className = 'learn-feedback';
  fb.textContent = 'Đang hỏi Stockfish API...';
  const { ok, data } = await apiFetch('/api/stockfish/eval', {
    method: 'POST',
    body: { fen: puzzleChess.fen(), depth: 12 }
  });
  if (ok && data?.bestMove) {
    const f = data.bestMove.slice(0, 2);
    const t = data.bestMove.slice(2, 4);
    puzzleHintSquares = [f, t];
    renderPuzzleBoard();
    fb.className = 'learn-feedback success';
    fb.textContent = `${data.engine} gợi ý nước tốt nhất: ${f} → ${t} (Đánh giá: ${data.mate ? 'M' + data.mate : data.evalPawns})`;
  } else {
    fb.textContent = 'Không thể lấy gợi ý từ Stockfish API lúc này.';
  }
};

document.getElementById('btnPuzzleReset').onclick = () => {
  loadPuzzle(activePuzzleIndex);
  renderPuzzleBoard();
};

document.getElementById('btnPuzzleNext').onclick = () => {
  loadPuzzle(activePuzzleIndex + 1);
  renderLearnView();
};

// Opening & Endgame Lessons
function loadLesson(idx) {
  activeLessonIndex = idx % ChessLearnData.LESSONS.length;
  lessonStepIndex = 0;
  const les = ChessLearnData.LESSONS[activeLessonIndex];
  lessonChess = new Chess(les.fen);
}

window.selectLesson = (idx) => {
  loadLesson(idx);
  renderLearnView();
};

function renderLessonBoard() {
  const les = ChessLearnData.LESSONS[activeLessonIndex];
  lessonChess = new Chess(les.fen);
  let lastMove = null;
  for (let i = 0; i < lessonStepIndex; i++) {
    const uci = les.steps[i].move;
    const m = lessonChess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
    if (m) lastMove = { from: m.from, to: m.to };
  }

  document.getElementById('learnBoardTitle').textContent = les.title;
  document.getElementById('learnBoardSubtitle').textContent = `${les.category} · ${les.level} · Bước ${lessonStepIndex}/${les.steps.length}`;

  const fb = document.getElementById('learnFeedbackBox');
  fb.className = 'learn-feedback';
  fb.textContent = lessonStepIndex === 0 ? les.summary : les.steps[lessonStepIndex - 1].text;

  renderChessBoardTo('learnBoardContainer', lessonChess.fen(), {
    flipped: false,
    lastMove,
    idPrefix: 'lsq_'
  });
}

document.getElementById('btnLessonPrev').onclick = () => {
  if (lessonStepIndex > 0) {
    lessonStepIndex--;
    renderLessonBoard();
    playChessSound('move');
  }
};

document.getElementById('btnLessonNext').onclick = () => {
  const les = ChessLearnData.LESSONS[activeLessonIndex];
  if (lessonStepIndex < les.steps.length) {
    lessonStepIndex++;
    renderLessonBoard();
    const inChk = chessInCheck(lessonChess);
    playChessSound(inChk ? 'check' : 'move');
    if (inChk) flashCheckBanner('learnCheckBanner');
  }
};

document.getElementById('btnLessonReset').onclick = () => {
  lessonStepIndex = 0;
  renderLessonBoard();
};

document.getElementById('btnLessonPracticeBot').onclick = () => {
  if (!lessonChess) return;
  const fen = lessonChess.fen();
  switchMainView('play');
  startStockfishBotMatch(fen);
  showToast('Đã nạp thế cờ bài học vào bàn đấu Stockfish API!', 'success');
};

// ==================== TOURNAMENTS & LEADERBOARD ====================

async function loadLeaderboard() {
  const { ok, data } = await apiFetch('/api/leaderboard');
  const box = document.getElementById('leaderboardList');
  if (!ok || !data.length) {
    box.innerHTML = '<p class="empty-state">Chưa có dữ liệu bảng xếp hạng.</p>';
    return;
  }
  box.innerHTML = data.map((u, idx) => {
    const flag = window.CountriesData ? CountriesData.getCountryFlag(u.nationality || 'VN') : '';
    return `
    <div class="list-row">
      <div class="list-row-main">
        <span class="list-row-title">
          <span class="mono-num muted-meta">#${idx + 1}</span>
          <span class="piece-avatar-sm">${ChessPieces.getAvatarSvg(u.avatar)}</span>
          <span class="clickable-name" onclick="openUserProfile('${escapeHtml(u.username)}')">${flag} ${escapeHtml(u.username)}</span>
        </span>
        <span class="list-row-meta mono-num">${u.wins}T · ${u.draws}H · ${u.losses}B</span>
      </div>
      <strong class="mono-num">${u.elo}</strong>
    </div>
  `;
  }).join('');
}

document.getElementById('btnRefreshLeaderboard').onclick = loadLeaderboard;

async function loadTournaments() {
  const { ok, data } = await apiFetch('/api/tournaments');
  if (ok && Array.isArray(data)) {
    renderTournaments(data);
  }
}

document.getElementById('btnRefreshTournaments').onclick = loadTournaments;
socket.on('tournaments_update', (list) => {
  if (Array.isArray(list)) renderTournaments(list);
});

socket.on('tournament_match_ready', ({ tournamentName, round, room }) => {
  playChessSound('notify');
  showToast(`Giải đấu "${tournamentName}" (Vòng ${round}) đã ghép cặp! Đang vào bàn đấu...`, 'success');
  switchMainView('play');
  socket.emit('join_room', { roomId: room.id });
});

function renderTournaments(list) {
  const box = document.getElementById('tournamentsList');
  if (!list.length) {
    box.innerHTML = '<p class="empty-state">Chưa có giải đấu nào. Hãy tạo giải đấu đầu tiên ở cột bên trái!</p>';
    return;
  }

  box.innerHTML = list.map((t) => {
    const isJoined = currentUser && t.participants.some((p) => p.user_id === currentUser.id);
    const isHost = currentUser && t.creator_id === currentUser.id;
    const mins = Math.round((t.base_seconds || 300) / 60);
    const statusMap = {
      open: { text: 'Đang mở đăng ký', cls: 'status-text-open' },
      running: { text: 'Đang thi đấu', cls: 'status-text-running' },
      finished: { text: `Đã kết thúc${t.winner_username ? ` · Vô địch: ${t.winner_username}` : ''}`, cls: 'status-text-finished' }
    };
    const st = statusMap[t.status] || statusMap.open;

    const standingsHtml = t.participants.length
      ? `<table class="standings-table mono-num">
          <thead><tr><th>#</th><th>Kỳ thủ</th><th>Điểm</th><th>T/H/B</th><th>Elo</th></tr></thead>
          <tbody>
            ${t.participants.map((p, idx) => `
              <tr>
                <td>${idx + 1}</td>
                <td><span class="clickable-name" onclick="openUserProfile('${escapeHtml(p.username)}')">${escapeHtml(p.username)}</span>${p.eliminated ? ' (Loại)' : ''}</td>
                <td><strong>${p.points}</strong></td>
                <td>${p.wins}/${p.draws}/${p.losses}</td>
                <td>${p.elo}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>`
      : '<p class="empty-state">Chưa có kỳ thủ đăng ký.</p>';

    const matchesHtml = t.matches && t.matches.length
      ? `<div style="margin-top:8px;">
          <div class="sub-heading">Các trận đấu</div>
          <div class="scroll-list short-list">
            ${t.matches.map((m) => `
              <div class="list-row">
                <span class="list-row-meta mono-num">V${m.round} · <strong>${escapeHtml(m.white_name)}</strong> vs <strong>${escapeHtml(m.black_name)}</strong></span>
                <div class="list-row-actions">
                  ${m.status === 'playing' && m.room_id
                    ? `<button type="button" class="btn secondary compact" onclick="joinTournamentRoom('${escapeHtml(m.room_id)}')">Vào bàn</button>`
                    : `<span class="mono-num muted-meta">${escapeHtml(m.result || m.status)}</span>`}
                </div>
              </div>
            `).join('')}
          </div>
        </div>`
      : '';

    return `
      <div class="tournament-card">
        <div class="tournament-card-top">
          <div>
            <div class="tournament-title">${escapeHtml(t.name)}</div>
            <div class="muted-meta mono-num">
              ${t.format === 'knockout' ? 'Loại trực tiếp' : 'Arena'} · ${mins}+${t.increment_seconds} · ${t.rated ? 'Tính Elo' : 'Giao hữu'} · ${t.participants.length}/${t.max_players} kỳ thủ
            </div>
            <div class="${st.cls}" style="margin-top:4px;font-size:12.5px;">${escapeHtml(st.text)}</div>
          </div>
          <div class="list-row-actions">
            ${t.status === 'open' && !isJoined ? `<button type="button" class="btn primary compact" onclick="joinTournament('${escapeHtml(t.id)}')">Tham gia</button>` : ''}
            ${t.status === 'open' && isJoined && !isHost ? `<button type="button" class="btn ghost compact" onclick="leaveTournament('${escapeHtml(t.id)}')">Rời giải</button>` : ''}
            ${t.status === 'open' && isHost ? `<button type="button" class="btn secondary compact" onclick="startTournament('${escapeHtml(t.id)}')">Bắt đầu giải</button>` : ''}
            ${t.status === 'running' && isHost ? `<button type="button" class="btn ghost compact" onclick="finishTournament('${escapeHtml(t.id)}')">Kết thúc giải</button>` : ''}
          </div>
        </div>
        ${standingsHtml}
        ${matchesHtml}
      </div>
    `;
  }).join('');
}

document.getElementById('createTournamentForm').onsubmit = async (e) => {
  e.preventDefault();
  const payload = {
    name: document.getElementById('trnNameInput').value.trim(),
    format: document.getElementById('trnFormatSelect').value,
    maxPlayers: Number(document.getElementById('trnMaxSelect').value),
    baseSeconds: Number(document.getElementById('trnBaseSelect').value),
    incrementSeconds: Number(document.getElementById('trnIncInput').value),
    rated: document.getElementById('trnRatedSelect').value === '1'
  };
  const { ok, data } = await apiFetch('/api/tournaments', { method: 'POST', body: payload });
  if (!ok) {
    showToast(data.error || 'Không thể tạo giải đấu.', 'error');
  } else {
    document.getElementById('trnNameInput').value = '';
    showToast('Đã mở giải đấu mới!', 'success');
    loadTournaments();
  }
};

window.joinTournament = async (id) => {
  const { ok, data } = await apiFetch(`/api/tournaments/${encodeURIComponent(id)}/join`, { method: 'POST' });
  if (!ok) showToast(data.error || 'Không thể tham gia.', 'error');
  else showToast('Đã đăng ký tham gia giải đấu!', 'success');
};

window.leaveTournament = async (id) => {
  const { ok, data } = await apiFetch(`/api/tournaments/${encodeURIComponent(id)}/leave`, { method: 'POST' });
  if (!ok) showToast(data.error || 'Không thể rời giải.', 'error');
  else showToast('Đã rời khỏi giải đấu.', 'info');
};

window.startTournament = async (id) => {
  const { ok, data } = await apiFetch(`/api/tournaments/${encodeURIComponent(id)}/start`, { method: 'POST' });
  if (!ok) showToast(data.error || 'Không thể bắt đầu giải đấu.', 'error');
  else showToast('Giải đấu đã bắt đầu và ghép cặp thi đấu!', 'success');
};

window.finishTournament = async (id) => {
  const { ok, data } = await apiFetch(`/api/tournaments/${encodeURIComponent(id)}/finish`, { method: 'POST' });
  if (!ok) showToast(data.error || 'Không thể kết thúc giải đấu.', 'error');
  else showToast('Giải đấu đã tổng kết xong!', 'success');
};

window.joinTournamentRoom = (roomId) => {
  switchMainView('play');
  joinRoom(roomId);
};

// ==================== CHAT ====================

document.getElementById('chatTabGlobal').onclick = () => {
  activeChatChannel = 'global';
  document.getElementById('chatTabGlobal').classList.add('active');
  document.getElementById('chatTabRoom').classList.remove('active');
};

document.getElementById('chatTabRoom').onclick = () => {
  activeChatChannel = 'room';
  document.getElementById('chatTabRoom').classList.add('active');
  document.getElementById('chatTabGlobal').classList.remove('active');
};

function sendChatMessage() {
  const input = document.getElementById('chatInput');
  const text = input.value.trim();
  if (!text || !currentUser) return;
  socket.emit('send_chat', {
    channel: activeChatChannel,
    roomId: currentRoom?.id,
    serverRegion: document.getElementById('serverSelect').value,
    text
  });
  input.value = '';
}

document.getElementById('btnSendChat').onclick = sendChatMessage;
document.getElementById('chatInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sendChatMessage();
});

socket.on('receive_chat', (msg) => {
  if (blockedIds.has(msg.senderId)) return;
  const box = document.getElementById('chatMessages');
  const item = document.createElement('div');
  item.className = 'chat-item';
  item.innerHTML = `<span class="chat-time mono-num">[${escapeHtml(msg.time)}]</span> <strong class="clickable-name" onclick="openUserProfile('${escapeHtml(msg.senderName)}')">${escapeHtml(msg.senderName)}:</strong> ${escapeHtml(msg.text)}`;
  box.appendChild(item);
  box.scrollTop = box.scrollHeight;
});

// ==================== 3D SCULPTED MODE ====================

function createSculptedPieceMesh(type, color) {
  const group = new THREE.Group();
  const isWhite = color === 'w';
  const mat = new THREE.MeshPhysicalMaterial({
    color: isWhite ? 0xf1f5f9 : 0x1e293b,
    roughness: 0.25,
    metalness: 0.15,
    clearcoat: 0.65
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.14, 24), mat);
  base.position.y = 0.07;
  group.add(base);

  if (type === 'p') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 0.32, 20), mat);
    body.position.y = 0.26;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 20, 20), mat);
    head.position.y = 0.52;
    group.add(body, head);
  } else if (type === 'r') {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.56, 20), mat);
    tower.position.y = 0.38;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.14, 8), mat);
    crown.position.y = 0.7;
    group.add(tower, crown);
  } else if (type === 'n') {
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.45, 0.36), mat);
    neck.position.set(0, 0.36, 0.04);
    neck.rotation.x = 0.35;
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.35), mat);
    snout.position.set(0, 0.55, 0.16);
    group.add(neck, snout);
  } else if (type === 'b') {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.68, 24), mat);
    cone.position.y = 0.45;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 16), mat);
    tip.position.y = 0.84;
    group.add(cone, tip);
  } else if (type === 'q') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 0.72, 24), mat);
    body.position.y = 0.48;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 20), mat);
    orb.position.y = 0.92;
    group.add(body, orb);
  } else if (type === 'k') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, 0.82, 24), mat);
    body.position.y = 0.52;
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.08), mat);
    vBar.position.y = 1.04;
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.08), mat);
    hBar.position.y = 1.07;
    group.add(body, vBar, hBar);
  }
  return group;
}

function rebuild3DPieces(fen) {
  if (!pieces3DGroup) return;
  while (pieces3DGroup.children.length > 0) {
    pieces3DGroup.remove(pieces3DGroup.children[0]);
  }
  const tmp = new Chess(fen);
  const b = tmp.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = b[r][c];
      if (sq) {
        const mesh = createSculptedPieceMesh(sq.type, sq.color);
        mesh.position.set(c - 3.5, 0.12, r - 3.5);
        pieces3DGroup.add(mesh);
      }
    }
  }
}

document.getElementById('btnMode2D').onclick = () => {
  document.getElementById('board2DContainer').style.display = 'grid';
  document.getElementById('board3DContainer').style.display = 'none';
  document.getElementById('btnMode2D').classList.add('active');
  document.getElementById('btnMode3D').classList.remove('active');
  renderBoard2D(currentRoom ? currentRoom.fen : lastFenTracked);
};

document.getElementById('btnMode3D').onclick = () => {
  document.getElementById('board2DContainer').style.display = 'none';
  const box = document.getElementById('board3DContainer');
  box.style.display = 'block';
  document.getElementById('btnMode3D').classList.add('active');
  document.getElementById('btnMode2D').classList.remove('active');

  if (!scene3DInit && typeof THREE !== 'undefined') {
    scene3DInit = true;
    const size = box.clientWidth || 480;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(size, size);
    box.appendChild(renderer.domElement);

    const dirLight = new THREE.DirectionalLight(0xe0f2fe, 1.5);
    dirLight.position.set(6, 11, 7);
    scene.add(dirLight);
    scene.add(new THREE.AmbientLight(0x94a3b8, 0.95));

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 0.22, 8.6),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 })
    );
    frame.position.y = -0.05;
    scene.add(frame);

    for (let x = 0; x < 8; x++) {
      for (let z = 0; z < 8; z++) {
        const sqMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.98, 0.14, 0.98),
          new THREE.MeshPhysicalMaterial({
            color: (x + z) % 2 === 0 ? 0xdce8f5 : 0x4a74a5,
            roughness: 0.22
          })
        );
        sqMesh.position.set(x - 3.5, 0.06, z - 3.5);
        scene.add(sqMesh);
      }
    }

    pieces3DGroup = new THREE.Group();
    scene.add(pieces3DGroup);
    rebuild3DPieces(currentRoom ? currentRoom.fen : lastFenTracked);

    camera.position.set(0, 7.8, 7.8);
    camera.lookAt(0, 0.2, 0);

    function animate3D() {
      requestAnimationFrame(animate3D);
      renderer.render(scene, camera);
    }
    animate3D();
  } else {
    rebuild3DPieces(currentRoom ? currentRoom.fen : lastFenTracked);
  }
};

// ==================== BOOT ====================

initStaticSvgs();
checkRememberedSession();
