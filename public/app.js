const socket = io();
let currentUser = null;
let currentRoom = null;
let isBotMatch = false;
let botTimerInterval = null;
let currentLang = 'vi';
let activeChatChannel = 'global';
let isRegisterMode = false;
let selectedSquare = null;
let blockedIds = new Set();
let soundMuted = false;
let capturedPieces = [];
let matchMovesLog = [];
let lastFenTracked = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const i18n = {
  vi: {
    auth_title: 'Đăng nhập hệ thống', login: 'Đăng nhập', register: 'Đăng ký',
    username: 'Tên tài khoản:', password: 'Mật khẩu:', dob: 'Ngày sinh:',
    gender: 'Bản dạng giới (5):', avatar: 'Chọn Avatar:', connect_server: 'Kết nối máy chủ',
    change_avatar: 'Đổi Avatar', lobby: 'Sảnh Server & Phòng', clock_mode: 'Chế độ đồng hồ:',
    clock_auto: 'Tự động chuyển lượt', clock_manual: 'Thủ công (Bấm tay)',
    create_room: '+ Tạo phòng đấu Online', active_rooms: 'Phòng đang mở:',
    press_clock: '⏱️ Bấm đồng hồ', offer_draw: '🤝 Đề nghị hoà', resign: '🏳️ Đầu hàng',
    social_chat: 'Cộng đồng & Chat 2 chiều', add_friend: '+ Kết bạn', send: 'Gửi'
  },
  en: {
    auth_title: 'System Login', login: 'Login', register: 'Register',
    username: 'Username:', password: 'Password:', dob: 'Date of Birth:',
    gender: 'Gender Identity (5):', avatar: 'Select Avatar:', connect_server: 'Connect to Server',
    change_avatar: 'Change Avatar', lobby: 'Server Lobby & Rooms', clock_mode: 'Clock Mode:',
    clock_auto: 'Auto Switch', clock_manual: 'Manual Press',
    create_room: '+ Create Online Room', active_rooms: 'Open Rooms:',
    press_clock: '⏱️ Press Clock', offer_draw: '🤝 Offer Draw', resign: '🏳️ Resign',
    social_chat: 'Social & 2-Way Chat', add_friend: '+ Add Friend', send: 'Send'
  },
  th: {
    auth_title: 'เข้าสู่ระบบ', login: 'เข้าสู่ระบบ', register: 'สมัครสมาชิก',
    username: 'ชื่อผู้ใช้:', password: 'รหัสผ่าน:', dob: 'วันเกิด:',
    gender: 'อัตลักษณ์ทางเพศ (5):', avatar: 'เลือกอวาตาร์:', connect_server: 'เชื่อมต่อเซิร์ฟเวอร์',
    change_avatar: 'เปลี่ยนอวาตาร์', lobby: 'ล็อบบี้และห้องแข่ง', clock_mode: 'โหมดนาฬิกา:',
    clock_auto: 'สลับอัตโนมัติ', clock_manual: 'กดด้วยตนเอง',
    create_room: '+ สร้างห้องออนไลน์', active_rooms: 'ห้องที่เปิดอยู่:',
    press_clock: '⏱️ กดนาฬิกา', offer_draw: '🤝 ขอเสมอ', resign: '🏳️ ยอมแพ้',
    social_chat: 'เพื่อนและแชท 2 ทาง', add_friend: '+ เพิ่มเพื่อน', send: 'ส่ง'
  },
  ja: {
    auth_title: 'システムログイン', login: 'ログイン', register: '新規登録',
    username: 'ユーザー名:', password: 'パスワード:', dob: '生年月日:',
    gender: '性自認 (5種類):', avatar: 'アバター選択:', connect_server: 'サーバー接続',
    change_avatar: 'アバター変更', lobby: 'ロビー＆対局室', clock_mode: '時計モード:',
    clock_auto: '自動切替', clock_manual: '手動押し',
    create_room: '+ オンライン部屋作成', active_rooms: '公開中の部屋:',
    press_clock: '⏱️ 時計を押す', offer_draw: '🤝 引き分け提案', resign: '🏳️ 投了',
    social_chat: 'フレンド＆チャット', add_friend: '+ フレンド申請', send: '送信'
  }
};

function applyLanguage(lang) {
  currentLang = lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (i18n[lang] && i18n[lang][key]) el.textContent = i18n[lang][key];
  });
}

document.getElementById('langSelectAuth').addEventListener('change', (e) => {
  applyLanguage(e.target.value);
  document.getElementById('langSelectMain').value = e.target.value;
});
document.getElementById('langSelectMain').addEventListener('change', (e) => applyLanguage(e.target.value));

const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
window.toggleSoundMute = () => {
  soundMuted = !soundMuted;
  document.getElementById('soundStatusLabel').textContent = soundMuted ? 'LIQUID OS • SFX OFF' : 'LIQUID OS • SFX ON';
};

function playRetroSound(type) {
  if (soundMuted) return;
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);

  if (type === 'glide') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.16);
    gain.gain.setValueAtTime(0.08, now);
    osc.start(now);
    osc.stop(now + 0.18);
  } else if (type === 'capture') {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.25);
    gain.gain.setValueAtTime(0.11, now);
    osc.start(now);
    osc.stop(now + 0.26);
  } else if (type === 'tray') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.setValueAtTime(420, now + 0.08);
    gain.gain.setValueAtTime(0.09, now);
    osc.start(now);
    osc.stop(now + 0.18);
  } else if (type === 'notify') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(659.25, now);
    osc.frequency.setValueAtTime(987.77, now + 0.1);
    gain.gain.setValueAtTime(0.1, now);
    osc.start(now);
    osc.stop(now + 0.22);
  }
}

document.getElementById('tabLogin').onclick = () => {
  isRegisterMode = false;
  document.getElementById('registerFields').style.display = 'none';
  document.getElementById('tabLogin').classList.add('active');
  document.getElementById('tabRegister').classList.remove('active');
};

document.getElementById('tabRegister').onclick = () => {
  isRegisterMode = true;
  document.getElementById('registerFields').style.display = 'block';
  document.getElementById('tabRegister').classList.add('active');
  document.getElementById('tabLogin').classList.remove('active');
};

document.getElementById('authForm').onsubmit = async (e) => {
  e.preventDefault();
  const username = document.getElementById('authUsername').value;
  const password = document.getElementById('authPassword').value;
  const payload = { username, password };

  if (isRegisterMode) {
    payload.dob = document.getElementById('authDob').value || '2000-01-01';
    payload.gender = document.getElementById('authGender').value;
    payload.avatar = document.getElementById('authAvatar').value;
  }

  const endpoint = isRegisterMode ? '/api/register' : '/api/login';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();

  if (!res.ok) {
    document.getElementById('authError').textContent = data.error;
    return;
  }

  currentUser = data;
  playRetroSound('notify');
  document.getElementById('authModal').style.display = 'none';
  document.getElementById('desktop').style.display = 'block';

  document.getElementById('myUsernameDisplay').textContent = currentUser.username;
  document.getElementById('myEloDisplay').textContent = currentUser.elo;
  document.getElementById('myAvatarDisplay').textContent = currentUser.avatar;

  socket.emit('user_online', {
    ...currentUser,
    serverRegion: document.getElementById('serverSelect').value
  });

  loadSocialList();
  renderBoard2D(lastFenTracked);
  updateEvalSidebar(lastFenTracked, 0);
};

window.openUserProfile = async (username) => {
  const res = await fetch(`/api/users/${encodeURIComponent(username)}`);
  const data = await res.json();
  const modal = document.getElementById('profileModal');
  const body = document.getElementById('profileModalBody');
  if (!res.ok) {
    body.innerHTML = `<div class="error-text">${data.error}</div>`;
  } else {
    body.innerHTML = `
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:10px;">
        <div class="avatar-orb" style="width:54px;height:54px;font-size:28px;">${data.avatar}</div>
        <div>
          <h3 style="margin:0;">${data.username}</h3>
          <span class="elo-pill" style="margin-left:0;">ELO ${data.elo}</span>
        </div>
      </div>
      <div><b>Ngày sinh:</b> ${data.dob}</div>
      <div><b>Bản dạng giới:</b> ${data.gender}</div>
      <div><b>Thành tích:</b> Thắng ${data.wins || 0} • Thua ${data.losses || 0} • Hoà ${data.draws || 0}</div>
    `;
  }
  modal.style.display = 'flex';
  playRetroSound('notify');
};

document.getElementById('btnCloseProfile').onclick = () => {
  document.getElementById('profileModal').style.display = 'none';
};

document.getElementById('btnChangeAvatar').onclick = async () => {
  const icons = ['💠', '🐬', '🧊', '🤖', '👑', '🌊', '💎', '🦋'];
  const next = icons[(icons.indexOf(currentUser.avatar) + 1) % icons.length];
  const res = await fetch('/api/avatar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: currentUser.id, avatar: next })
  });
  if (res.ok) {
    currentUser.avatar = next;
    document.getElementById('myAvatarDisplay').textContent = next;
    playRetroSound('glide');
  }
};

document.getElementById('serverSelect').addEventListener('change', (e) => {
  if (currentUser) {
    socket.emit('switch_server', { userId: currentUser.id, serverRegion: e.target.value });
  }
});

async function loadSocialList() {
  const res = await fetch(`/api/social/${currentUser.id}`);
  const rows = await res.json();
  const container = document.getElementById('socialList');
  container.innerHTML = '';
  blockedIds.clear();

  rows.forEach((r) => {
    const isSender = r.user_id === currentUser.id;
    const otherId = isSender ? r.target_id : r.user_id;
    const otherName = isSender ? r.target_name : r.sender_name;
    const otherAvatar = isSender ? r.target_avatar : r.sender_avatar;

    if (r.status === 'blocked' && isSender) {
      blockedIds.add(otherId);
      container.innerHTML += `
        <div class="chat-msg-item" style="display:flex;justify-content:space-between;color:#ff9eb5;">
          <span>🚫 <b class="clickable-name" onclick="openUserProfile('${otherName}')">${otherName}</b></span>
          <button class="glass-btn mini" onclick="unblockUser(${otherId})">Gỡ chặn</button>
        </div>`;
    } else if (r.status === 'pending' && !isSender) {
      container.innerHTML += `
        <div class="chat-msg-item" style="display:flex;justify-content:space-between;">
          <span>📩 ${otherAvatar} <b class="clickable-name" onclick="openUserProfile('${otherName}')">${otherName}</b></span>
          <div>
            <button class="glass-btn mini primary" onclick="acceptFriend(${otherId})">Đồng ý</button>
            <button class="glass-btn mini" onclick="unfriendUser(${otherId})">Từ chối</button>
          </div>
        </div>`;
    } else if (r.status === 'accepted') {
      container.innerHTML += `
        <div class="chat-msg-item" style="display:flex;justify-content:space-between;">
          <span>🤝 ${otherAvatar} <b class="clickable-name" onclick="openUserProfile('${otherName}')">${otherName}</b></span>
          <div>
            <button class="glass-btn mini" onclick="unfriendUser(${otherId})">Huỷ KB</button>
            <button class="glass-btn mini danger" onclick="blockUser(${otherId})">Block</button>
          </div>
        </div>`;
    }
  });
}

document.getElementById('btnAddFriend').onclick = async () => {
  const targetUsername = document.getElementById('friendSearchInput').value;
  if (!targetUsername) return;
  const res = await fetch('/api/friends/request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: currentUser.id, targetUsername })
  });
  const data = await res.json();
  if (!res.ok) alert(data.error);
  else {
    document.getElementById('friendSearchInput').value = '';
    loadSocialList();
  }
};

window.acceptFriend = async (senderId) => {
  await fetch('/api/friends/accept', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: currentUser.id, senderId }) });
  loadSocialList();
};
window.unfriendUser = async (otherId) => {
  await fetch('/api/friends/unfriend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: currentUser.id, otherId }) });
  loadSocialList();
};
window.blockUser = async (targetId) => {
  await fetch('/api/friends/block', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: currentUser.id, targetId }) });
  loadSocialList();
};
window.unblockUser = async (targetId) => {
  await fetch('/api/friends/unblock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: currentUser.id, targetId }) });
  loadSocialList();
};
socket.on('social_refresh', loadSocialList);

const pieceUnicode = {
  p: '♟', r: '♜', n: '♞', b: '♝', q: '♛', k: '♚',
  P: '♙', R: '♖', N: '♘', B: '♗', Q: '♕', K: '♔'
};

function getTimeSettingsFromUI() {
  const baseSeconds = Math.max(10, Math.min(86400, Number(document.getElementById('baseTimeSelect').value) || 600));
  const incrementSeconds = Math.max(0, Math.min(600, Number(document.getElementById('incrementInput').value) || 0));
  const delaySeconds = Math.max(0, Math.min(60, Number(document.getElementById('delayInput').value) || 0));
  const clockMode = document.getElementById('clockModeSelect').value;
  const rated = document.getElementById('ratedModeSelect').value === 'rated';
  return { baseSeconds, incrementSeconds, delaySeconds, clockMode, rated };
}

function formatClockDisplay(sec) {
  const safe = Math.max(0, Number(sec) || 0);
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

function stopBotClock() {
  if (botTimerInterval) {
    clearInterval(botTimerInterval);
    botTimerInterval = null;
  }
}

document.getElementById('btnCreateRoom').onclick = () => {
  stopBotClock();
  isBotMatch = false;
  const cfg = getTimeSettingsFromUI();
  socket.emit('create_room', {
    user: currentUser,
    serverRegion: document.getElementById('serverSelect').value,
    ...cfg
  });
};

document.getElementById('btnPlayStockfish19').onclick = () => {
  stopBotClock();
  const cfg = getTimeSettingsFromUI();
  isBotMatch = true;
  capturedPieces = [];
  matchMovesLog = [];
  lastFenTracked = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  renderCapturedTray();

  currentRoom = {
    id: 'SF19-' + Math.floor(100 + Math.random() * 900),
    white: currentUser,
    black: { id: -19, username: 'Stockfish 19', elo: 3650, avatar: '🐟' },
    chess: new Chess(),
    fen: lastFenTracked,
    clockMode: cfg.clockMode,
    rated: false,
    whiteTime: cfg.baseSeconds,
    blackTime: cfg.baseSeconds,
    whiteDelayLeft: cfg.delaySeconds,
    blackDelayLeft: cfg.delaySeconds,
    delaySeconds: cfg.delaySeconds,
    incrementSeconds: cfg.incrementSeconds,
    activeClock: 'w'
  };

  document.getElementById('whiteClock').textContent = formatClockDisplay(currentRoom.whiteTime);
  document.getElementById('blackClock').textContent = formatClockDisplay(currentRoom.blackTime);
  document.getElementById('roomTitle').textContent = `🐟 Bot Stockfish 19 (${currentRoom.id})`;
  document.getElementById('whitePlayerLabel').innerHTML = `⬜ <span class="clickable-name" onclick="openUserProfile('${currentUser.username}')">${currentUser.username} (${currentUser.elo})</span>`;
  document.getElementById('blackPlayerLabel').textContent = `⬛ Stockfish 19 (3650)`;
  document.getElementById('btnManualClock').style.display = cfg.clockMode === 'manual' ? 'inline-block' : 'none';

  renderBoard2D(currentRoom.fen);
  updateEvalSidebar(currentRoom.fen, 0);
  if (scene3DInit) rebuild3DPieces(currentRoom.fen);
  playRetroSound('notify');

  botTimerInterval = setInterval(() => {
    if (!currentRoom || !isBotMatch) return stopBotClock();
    if (currentRoom.activeClock === 'w') {
      if (currentRoom.whiteDelayLeft > 0) {
        currentRoom.whiteDelayLeft--;
      } else {
        currentRoom.whiteTime--;
        if (currentRoom.whiteTime <= 0) {
          stopBotClock();
          alert('Hết giờ! Stockfish 19 thắng.');
          runPostMatchAnalysis();
          currentRoom = null;
          return;
        }
      }
    } else {
      if (currentRoom.blackDelayLeft > 0) {
        currentRoom.blackDelayLeft--;
      } else {
        currentRoom.blackTime--;
        if (currentRoom.blackTime <= 0) {
          stopBotClock();
          alert('Hết giờ! Bạn thắng Stockfish 19.');
          runPostMatchAnalysis();
          currentRoom = null;
          return;
        }
      }
    }
    document.getElementById('whiteClock').textContent = formatClockDisplay(currentRoom.whiteTime);
    document.getElementById('blackClock').textContent = formatClockDisplay(currentRoom.blackTime);
  }, 1000);
};

socket.on('rooms_update', (rooms) => {
  const list = document.getElementById('roomList');
  list.innerHTML = '';
  rooms.forEach((r) => {
    const modeTag = r.rated ? 'Rated' : 'Non-Rating';
    list.innerHTML += `
      <div class="chat-msg-item" style="display:flex;justify-content:space-between;align-items:center;">
        <div>
          <b style="color:#38e8ff;">[${r.id}]</b> ${r.serverRegion} • <small>${modeTag}</small><br/>
          <small>⬜ ${r.white} vs ⬛ ${r.black}</small>
        </div>
        ${!r.isFull ? `<button class="glass-btn mini primary" onclick="joinRoom('${r.id}')">Vào</button>` : '<span>Full</span>'}
      </div>`;
  });
});

window.joinRoom = (roomId) => {
  stopBotClock();
  isBotMatch = false;
  socket.emit('join_room', { roomId, user: currentUser });
};

socket.on('room_joined', (room) => {
  currentRoom = room;
  lastFenTracked = room.fen;
  capturedPieces = [];
  matchMovesLog = [];
  renderCapturedTray();
  playRetroSound('notify');
  const modeTag = room.rated ? 'Rated' : 'Non-Rating';
  document.getElementById('whiteClock').textContent = formatClockDisplay(room.whiteTime);
  document.getElementById('blackClock').textContent = formatClockDisplay(room.blackTime);
  document.getElementById('roomTitle').textContent = `Phòng ${room.id} • ${modeTag} (${room.clockMode.toUpperCase()})`;
  document.getElementById('whitePlayerLabel').innerHTML = room.white ? `⬜ <span class="clickable-name" onclick="openUserProfile('${room.white.username}')">${room.white.username} (${room.white.elo})</span>` : '⬜ ---';
  document.getElementById('blackPlayerLabel').innerHTML = room.black ? `⬛ <span class="clickable-name" onclick="openUserProfile('${room.black.username}')">${room.black.username} (${room.black.elo})</span>` : '⬛ Đang chờ...';
  document.getElementById('btnManualClock').style.display = room.clockMode === 'manual' ? 'inline-block' : 'none';
  renderBoard2D(room.fen);
  updateEvalSidebar(room.fen, 0);
  if (scene3DInit) rebuild3DPieces(room.fen);
});

function renderBoard2D(fen) {
  const chess = new Chess(fen);
  const board = chess.board();
  const container = document.getElementById('board2DContainer');
  container.innerHTML = '';
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

  let legalTargets = new Map();
  if (selectedSquare) {
    const moves = chess.moves({ square: selectedSquare, verbose: true });
    for (const m of moves) {
      legalTargets.set(m.to, Boolean(m.captured));
    }
  }

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sqName = files[c] + (8 - r);
      const sqDiv = document.createElement('div');
      sqDiv.id = `sq_${sqName}`;
      sqDiv.className = `sq ${(r + c) % 2 === 0 ? 'light' : 'dark'}`;
      if (selectedSquare === sqName) sqDiv.classList.add('selected');

      const piece = board[r][c];
      if (piece) {
        const key = piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
        const span = document.createElement('span');
        span.className = 'piece-anim';
        span.textContent = pieceUnicode[key];
        sqDiv.appendChild(span);
      }

      if (legalTargets.has(sqName)) {
        const isCap = legalTargets.get(sqName);
        const marker = document.createElement('div');
        marker.className = isCap ? 'legal-capture-ring' : 'legal-dot';
        sqDiv.appendChild(marker);
      }

      sqDiv.onclick = () => onSquareClick(sqName);
      container.appendChild(sqDiv);
    }
  }
}

function animateMoveWithGlideAndCapture(fromSq, toSq, movingPieceSymbol, capturedPieceSymbol, onComplete) {
  const fromEl = document.getElementById(`sq_${fromSq}`);
  const toEl = document.getElementById(`sq_${toSq}`);
  const trayEl = document.getElementById('captureTray');
  const trayBadge = document.getElementById('trayStateBadge');

  if (!fromEl || !toEl) {
    if (onComplete) onComplete();
    return;
  }

  const rFrom = fromEl.getBoundingClientRect();
  const rTo = toEl.getBoundingClientRect();

  const glider = document.createElement('div');
  glider.className = 'glide-piece';
  glider.textContent = movingPieceSymbol;
  glider.style.left = `${rFrom.left + rFrom.width / 2 - 18}px`;
  glider.style.top = `${rFrom.top + rFrom.height / 2 - 18}px`;
  document.body.appendChild(glider);
  playRetroSound('glide');

  requestAnimationFrame(() => {
    const dx = rTo.left - rFrom.left;
    const dy = rTo.top - rFrom.top;
    glider.style.transform = `translate(${dx}px, ${dy}px) scale(1.15)`;
  });

  if (capturedPieceSymbol) {
    setTimeout(() => {
      playRetroSound('capture');
      const flyer = document.createElement('div');
      flyer.className = 'flying-captured-piece';
      flyer.textContent = capturedPieceSymbol;
      flyer.style.left = `${rTo.left + rTo.width / 2 - 17}px`;
      flyer.style.top = `${rTo.top + rTo.height / 2 - 17}px`;
      document.body.appendChild(flyer);

      trayEl.classList.remove('closed');
      trayEl.classList.add('open');
      trayBadge.textContent = 'Đang mở...';
      playRetroSound('tray');

      const rTray = trayEl.getBoundingClientRect();
      requestAnimationFrame(() => {
        flyer.style.left = `${rTray.left + 40}px`;
        flyer.style.top = `${rTray.top + 12}px`;
        flyer.style.transform = 'rotate(360deg) scale(0.75)';
      });

      setTimeout(() => {
        flyer.remove();
        capturedPieces.push(capturedPieceSymbol);
        renderCapturedTray();
        trayBadge.textContent = 'Đóng ngăn...';
        playRetroSound('tray');

        setTimeout(() => {
          trayEl.classList.remove('open');
          trayEl.classList.add('closed');
          trayBadge.textContent = 'Đóng';
        }, 450);
      }, 750);
    }, 550);
  }

  setTimeout(() => {
    glider.remove();
    if (onComplete) onComplete();
  }, 1000);
}

function renderCapturedTray() {
  const list = document.getElementById('capturedPiecesList');
  list.innerHTML = '';
  capturedPieces.forEach((sym) => {
    const item = document.createElement('span');
    item.className = 'tray-piece-item';
    item.textContent = sym;
    list.appendChild(item);
  });
}

async function onSquareClick(sqName) {
  if (!currentRoom) return;
  const chess = new Chess(currentRoom.fen);

  if (!selectedSquare) {
    const p = chess.get(sqName);
    if (p && p.color === chess.turn()) {
      selectedSquare = sqName;
      renderBoard2D(currentRoom.fen);
    }
    return;
  }

  if (selectedSquare === sqName) {
    selectedSquare = null;
    renderBoard2D(currentRoom.fen);
    return;
  }

  const fromSq = selectedSquare;
  const toSq = sqName;
  selectedSquare = null;

  const pFrom = chess.get(fromSq);
  const pTo = chess.get(toSq);
  const movingSym = pFrom ? pieceUnicode[pFrom.color === 'w' ? pFrom.type.toUpperCase() : pFrom.type] : '';
  const capturedSym = pTo ? pieceUnicode[pTo.color === 'w' ? pTo.type.toUpperCase() : pTo.type] : null;

  if (isBotMatch) {
    const fenBefore = currentRoom.chess.fen();
    const moveObj = currentRoom.chess.move({ from: fromSq, to: toSq, promotion: 'q' });
    if (!moveObj) {
      renderBoard2D(currentRoom.fen);
      return;
    }

    currentRoom.whiteTime = Math.min(86400, currentRoom.whiteTime + (currentRoom.incrementSeconds || 0));
    if (currentRoom.clockMode === 'auto') {
      currentRoom.activeClock = 'b';
      currentRoom.blackDelayLeft = currentRoom.delaySeconds || 0;
    }
    document.getElementById('whiteClock').textContent = formatClockDisplay(currentRoom.whiteTime);

    currentRoom.fen = currentRoom.chess.fen();
    lastFenTracked = currentRoom.fen;
    matchMovesLog.push({
      san: moveObj.san,
      color: moveObj.color,
      fenBefore,
      fenAfter: currentRoom.fen
    });

    animateMoveWithGlideAndCapture(fromSq, toSq, movingSym, capturedSym, async () => {
      renderBoard2D(currentRoom.fen);
      if (scene3DInit) rebuild3DPieces(currentRoom.fen);

      const evalRes = await fetch('/api/stockfish/eval', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fen: currentRoom.fen, depth: 12 })
      }).then((r) => r.json());

      updateEvalSidebar(currentRoom.fen, evalRes.centipawns || 0);

      if (currentRoom.chess.isGameOver()) {
        stopBotClock();
        alert('Ván đấu với Stockfish 19 đã kết thúc!');
        runPostMatchAnalysis();
        currentRoom = null;
        return;
      }

      if (evalRes.bestMove && evalRes.bestMove.length >= 4) {
        const bFrom = evalRes.bestMove.slice(0, 2);
        const bTo = evalRes.bestMove.slice(2, 4);
        const bPromo = evalRes.bestMove[4] || 'q';
        const botFenBefore = currentRoom.chess.fen();
        const bpFrom = currentRoom.chess.get(bFrom);
        const bpTo = currentRoom.chess.get(bTo);
        const bMove = currentRoom.chess.move({ from: bFrom, to: bTo, promotion: bPromo });
        if (bMove) {
          currentRoom.blackTime = Math.min(86400, currentRoom.blackTime + (currentRoom.incrementSeconds || 0));
          if (currentRoom.clockMode === 'auto') {
            currentRoom.activeClock = 'w';
            currentRoom.whiteDelayLeft = currentRoom.delaySeconds || 0;
          }
          document.getElementById('blackClock').textContent = formatClockDisplay(currentRoom.blackTime);

          currentRoom.fen = currentRoom.chess.fen();
          lastFenTracked = currentRoom.fen;
          matchMovesLog.push({
            san: bMove.san,
            color: bMove.color,
            fenBefore: botFenBefore,
            fenAfter: currentRoom.fen
          });
          const bMovSym = bpFrom ? pieceUnicode[bpFrom.color === 'w' ? bpFrom.type.toUpperCase() : bpFrom.type] : '';
          const bCapSym = bpTo ? pieceUnicode[bpTo.color === 'w' ? bpTo.type.toUpperCase() : bpTo.type] : null;

          animateMoveWithGlideAndCapture(bFrom, bTo, bMovSym, bCapSym, async () => {
            renderBoard2D(currentRoom.fen);
            if (scene3DInit) rebuild3DPieces(currentRoom.fen);

            const postBotEval = await fetch('/api/stockfish/eval', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ fen: currentRoom.fen, depth: 12 })
            }).then((r) => r.json());
            updateEvalSidebar(currentRoom.fen, postBotEval.centipawns || 0);

            if (currentRoom.chess.isGameOver()) {
              stopBotClock();
              alert('Ván đấu với Stockfish 19 đã kết thúc!');
              runPostMatchAnalysis();
              currentRoom = null;
            }
          });
        }
      }
    });
  } else {
    socket.emit('make_move', {
      roomId: currentRoom.id,
      from: fromSq,
      to: toSq,
      promotion: 'q'
    });
    renderBoard2D(currentRoom.fen);
  }
}

socket.on('move_made', async ({ fen, move, whiteTime, blackTime }) => {
  const prevFen = currentRoom ? currentRoom.fen : lastFenTracked;
  const prevChess = new Chess(prevFen);
  const pFrom = move ? prevChess.get(move.from) : null;
  const pTo = move ? prevChess.get(move.to) : null;
  const movingSym = pFrom ? pieceUnicode[pFrom.color === 'w' ? pFrom.type.toUpperCase() : pFrom.type] : '';
  const capturedSym = pTo ? pieceUnicode[pTo.color === 'w' ? pTo.type.toUpperCase() : pTo.type] : null;

  if (currentRoom) {
    currentRoom.fen = fen;
    if (typeof whiteTime === 'number') {
      currentRoom.whiteTime = whiteTime;
      document.getElementById('whiteClock').textContent = formatClockDisplay(whiteTime);
    }
    if (typeof blackTime === 'number') {
      currentRoom.blackTime = blackTime;
      document.getElementById('blackClock').textContent = formatClockDisplay(blackTime);
    }
  }
  lastFenTracked = fen;
  if (move) {
    matchMovesLog.push({ san: move.san, color: move.color, fenBefore: prevFen, fenAfter: fen });
  }

  animateMoveWithGlideAndCapture(move?.from, move?.to, movingSym, capturedSym, async () => {
    renderBoard2D(fen);
    if (scene3DInit) rebuild3DPieces(fen);

    const evalRes = await fetch('/api/stockfish/eval', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fen, depth: 12 })
    }).then((r) => r.json());
    updateEvalSidebar(fen, evalRes.centipawns || 0);
  });
});

function updateEvalSidebar(fen, centipawns) {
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
  const matDiff = +(whiteMat - blackMat).toFixed(1);
  const badge = document.getElementById('materialAdvantageBadge');
  if (matDiff > 0) badge.textContent = `+${matDiff}`;
  else if (matDiff < 0) badge.textContent = `${matDiff}`;
  else badge.textContent = `⚖️ 0.0`;

  const cpVal = Number(centipawns) || 0;
  const pct = Math.max(5, Math.min(95, 50 + (cpVal / 1000) * 45));
  document.getElementById('cpBarFill').style.height = `${pct}%`;
  document.getElementById('cpScoreLabel').textContent = `${cpVal > 0 ? '+' : ''}${cpVal} cp`;
}

function classifyMoveQuality(cpBefore, cpAfter, color) {
  const delta = color === 'w' ? cpAfter - cpBefore : cpBefore - cpAfter;
  if (delta >= 220) return { label: 'Brilliant !!', cls: 'tag-brilliant' };
  if (delta >= -15) return { label: 'Best ★', cls: 'tag-best' };
  if (delta >= -60) return { label: 'Good ✓', cls: 'tag-good' };
  if (delta >= -140) return { label: 'Inaccuracy ?!', cls: 'tag-inaccuracy' };
  if (delta >= -280) return { label: 'Mistake ?', cls: 'tag-mistake' };
  return { label: 'Blunder ??', cls: 'tag-blunder' };
}

window.runPostMatchAnalysis = async () => {
  const panel = document.getElementById('analysisPanel');
  const list = document.getElementById('analysisMovesList');
  panel.style.display = 'block';
  list.innerHTML = '<div>🐟 Stockfish 19 đang phân tích từng nước đi...</div>';

  if (!matchMovesLog.length) {
    list.innerHTML = '<div>Chưa có nước đi nào để phân tích.</div>';
    return;
  }

  let html = '';
  let runningCp = 0;
  for (let i = 0; i < matchMovesLog.length; i++) {
    const m = matchMovesLog[i];
    const evalData = await fetch('/api/stockfish/eval', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fen: m.fenAfter, depth: 10 })
    }).then((r) => r.json());

    const nextCp = Number(evalData.centipawns) || 0;
    const grade = classifyMoveQuality(runningCp, nextCp, m.color);
    runningCp = nextCp;

    html += `
      <div class="analysis-row">
        <span><b>${i + 1}.</b> ${m.color === 'w' ? '⬜' : '⬛'} <b>${m.san}</b> (${nextCp > 0 ? '+' : ''}${nextCp} cp)</span>
        <span class="${grade.cls}">${grade.label}</span>
      </div>`;
  }
  list.innerHTML = html;
};

socket.on('clock_tick', ({ whiteTime, blackTime }) => {
  document.getElementById('whiteClock').textContent = formatClockDisplay(whiteTime);
  document.getElementById('blackClock').textContent = formatClockDisplay(blackTime);
});

document.getElementById('btnManualClock').onclick = () => {
  if (!currentRoom) return;
  if (isBotMatch) {
    currentRoom.activeClock = currentRoom.activeClock === 'w' ? 'b' : 'w';
    if (currentRoom.activeClock === 'w') currentRoom.whiteDelayLeft = currentRoom.delaySeconds || 0;
    else currentRoom.blackDelayLeft = currentRoom.delaySeconds || 0;
    playRetroSound('tray');
  } else {
    socket.emit('press_manual_clock', { roomId: currentRoom.id });
  }
};

document.getElementById('btnOfferDraw').onclick = () => {
  if (currentRoom && !isBotMatch) socket.emit('offer_draw', { roomId: currentRoom.id });
};

socket.on('draw_offered', () => {
  if (confirm('Đối thủ đề nghị hoà! Bạn có đồng ý không?')) {
    socket.emit('accept_draw', { roomId: currentRoom.id });
  }
});

document.getElementById('btnResign').onclick = () => {
  if (currentRoom && confirm('Bạn chắc chắn muốn đầu hàng?')) {
    if (isBotMatch) {
      stopBotClock();
      runPostMatchAnalysis();
      currentRoom = null;
    } else {
      socket.emit('resign_game', { roomId: currentRoom.id });
    }
  }
};

socket.on('game_over', ({ reason, rated, white, black, movesHistory }) => {
  if (movesHistory && movesHistory.length) matchMovesLog = movesHistory;
  playRetroSound('notify');
  if (currentUser.username === white.username) {
    currentUser.elo = white.newElo;
  } else if (currentUser.username === black.username) {
    currentUser.elo = black.newElo;
  }
  document.getElementById('myEloDisplay').textContent = currentUser.elo;
  const eloInfo = rated
    ? `\n⬜ ${white.username}: ${white.oldElo} -> ${white.newElo} (${white.diff >= 0 ? '+' : ''}${white.diff})\n⬛ ${black.username}: ${black.oldElo} -> ${black.newElo} (${black.diff >= 0 ? '+' : ''}${black.diff})`
    : '\n(Chế độ Non-Rating: Không trao đổi Elo)';
  alert(`KẾT THÚC TRẬN ĐẤU: ${reason}${eloInfo}`);
  runPostMatchAnalysis();
  currentRoom = null;
});

let scene3DInit = false;
let pieces3DGroup = null;

function createSculptedPieceMesh(type, color) {
  const group = new THREE.Group();
  const isWhite = color === 'w';
  const mat = new THREE.MeshPhysicalMaterial({
    color: isWhite ? 0xe6f7ff : 0x0b2545,
    roughness: 0.2,
    metalness: 0.15,
    clearcoat: 0.8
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

  if (!scene3DInit) {
    scene3DInit = true;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(392, 392);
    box.appendChild(renderer.domElement);

    const dirLight = new THREE.DirectionalLight(0xa5f3fc, 1.6);
    dirLight.position.set(6, 11, 7);
    scene.add(dirLight);
    scene.add(new THREE.AmbientLight(0x38bdf8, 0.95));

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 0.22, 8.6),
      new THREE.MeshStandardMaterial({ color: 0x062c5c, roughness: 0.35 })
    );
    frame.position.y = -0.05;
    scene.add(frame);

    for (let x = 0; x < 8; x++) {
      for (let z = 0; z < 8; z++) {
        const sqMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.98, 0.14, 0.98),
          new THREE.MeshPhysicalMaterial({
            color: (x + z) % 2 === 0 ? 0xd6f0ff : 0x0284c7,
            roughness: 0.18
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

document.getElementById('btnSendChat').onclick = () => {
  const input = document.getElementById('chatInput');
  if (!input.value.trim()) return;
  socket.emit('send_chat', {
    channel: activeChatChannel,
    roomId: currentRoom?.id,
    serverRegion: document.getElementById('serverSelect').value,
    sender: currentUser,
    text: input.value
  });
  input.value = '';
};

socket.on('receive_chat', (msg) => {
  if (blockedIds.has(msg.senderId)) return;
  const box = document.getElementById('chatMessages');
  box.innerHTML += `<div class="chat-msg-item"><small style="color:#7dd3fc;">[${msg.time}]</small> ${msg.senderAvatar} <b class="clickable-name" onclick="openUserProfile('${msg.senderName}')">${msg.senderName}:</b> ${msg.text}</div>`;
  box.scrollTop = box.scrollHeight;
});

setInterval(() => {
  document.getElementById('taskbarClock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}, 1000);
