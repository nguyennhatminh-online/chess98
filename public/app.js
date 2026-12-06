const socket = io();
let currentUser = null;
let currentRoom = null;
let currentLang = 'vi';
let activeChatChannel = 'global';
let isRegisterMode = false;
let selectedSquare = null;
let blockedIds = new Set();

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
function playRetroSound(type) {
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);

  if (type === 'move') {
    osc.type = 'square';
    osc.frequency.setValueAtTime(480, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(760, audioCtx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.08);
  } else if (type === 'notify') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(659.25, audioCtx.currentTime);
    osc.frequency.setValueAtTime(987.77, audioCtx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.22);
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
  renderBoard2D('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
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
    playRetroSound('move');
  }
};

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
          <span>🚫 ${otherName} (Blocked)</span>
          <button class="glass-btn mini" onclick="unblockUser(${otherId})">Gỡ chặn</button>
        </div>`;
    } else if (r.status === 'pending' && !isSender) {
      container.innerHTML += `
        <div class="chat-msg-item" style="display:flex;justify-content:space-between;">
          <span>📩 ${otherAvatar} ${otherName}</span>
          <div>
            <button class="glass-btn mini primary" onclick="acceptFriend(${otherId})">Đồng ý</button>
            <button class="glass-btn mini" onclick="unfriendUser(${otherId})">Từ chối</button>
          </div>
        </div>`;
    } else if (r.status === 'accepted') {
      container.innerHTML += `
        <div class="chat-msg-item" style="display:flex;justify-content:space-between;">
          <span>🤝 ${otherAvatar} <b>${otherName}</b></span>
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
  await fetch('/api/friends/accept', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: currentUser.id, senderId })
  });
  loadSocialList();
};

window.unfriendUser = async (otherId) => {
  await fetch('/api/friends/unfriend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: currentUser.id, otherId })
  });
  loadSocialList();
};

window.blockUser = async (targetId) => {
  await fetch('/api/friends/block', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: currentUser.id, targetId })
  });
  loadSocialList();
};

window.unblockUser = async (targetId) => {
  await fetch('/api/friends/unblock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: currentUser.id, targetId })
  });
  loadSocialList();
};

socket.on('social_refresh', loadSocialList);

const pieceUnicode = {
  p: '♟', r: '♜', n: '♞', b: '♝', q: '♛', k: '♚',
  P: '♙', R: '♖', N: '♘', B: '♗', Q: '♕', K: '♔'
};

document.getElementById('btnCreateRoom').onclick = () => {
  socket.emit('create_room', {
    user: currentUser,
    serverRegion: document.getElementById('serverSelect').value,
    clockMode: document.getElementById('clockModeSelect').value,
    initialMinutes: 10
  });
};

socket.on('rooms_update', (rooms) => {
  const list = document.getElementById('roomList');
  list.innerHTML = '';
  rooms.forEach((r) => {
    list.innerHTML += `
      <div class="chat-msg-item" style="display:flex;justify-content:space-between;align-items:center;">
        <div>
          <b style="color:#38e8ff;">[${r.id}]</b> ${r.serverRegion}<br/>
          <small>⬜ ${r.white} vs ⬛ ${r.black}</small>
        </div>
        ${!r.isFull ? `<button class="glass-btn mini primary" onclick="joinRoom('${r.id}')">Vào</button>` : '<span>Full</span>'}
      </div>`;
  });
});

window.joinRoom = (roomId) => {
  socket.emit('join_room', { roomId, user: currentUser });
};

socket.on('room_joined', (room) => {
  currentRoom = room;
  playRetroSound('notify');
  document.getElementById('roomTitle').textContent = `Phòng ${room.id} (${room.clockMode.toUpperCase()})`;
  document.getElementById('whitePlayerLabel').textContent = `⬜ ${room.white ? room.white.username + ' (' + room.white.elo + ')' : '---'}`;
  document.getElementById('blackPlayerLabel').textContent = `⬛ ${room.black ? room.black.username + ' (' + room.black.elo + ')' : 'Đang chờ...'}`;
  document.getElementById('btnManualClock').style.display = room.clockMode === 'manual' ? 'inline-block' : 'none';
  renderBoard2D(room.fen);
});

function renderBoard2D(fen) {
  const chess = new Chess(fen);
  const board = chess.board();
  const container = document.getElementById('board2DContainer');
  container.innerHTML = '';
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sqName = files[c] + (8 - r);
      const sqDiv = document.createElement('div');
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

      sqDiv.onclick = () => onSquareClick(sqName);
      container.appendChild(sqDiv);
    }
  }
}

function onSquareClick(sqName) {
  if (!currentRoom) return;
  if (!selectedSquare) {
    selectedSquare = sqName;
    renderBoard2D(currentRoom.fen);
  } else {
    if (selectedSquare !== sqName) {
      socket.emit('make_move', {
        roomId: currentRoom.id,
        from: selectedSquare,
        to: sqName,
        promotion: 'q'
      });
    }
    selectedSquare = null;
    renderBoard2D(currentRoom.fen);
  }
}

socket.on('move_made', ({ fen }) => {
  if (currentRoom) currentRoom.fen = fen;
  playRetroSound('move');
  renderBoard2D(fen);
});

socket.on('clock_tick', ({ whiteTime, blackTime }) => {
  const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  document.getElementById('whiteClock').textContent = fmt(whiteTime);
  document.getElementById('blackClock').textContent = fmt(blackTime);
});

document.getElementById('btnManualClock').onclick = () => {
  if (currentRoom) socket.emit('press_manual_clock', { roomId: currentRoom.id });
};

document.getElementById('btnOfferDraw').onclick = () => {
  if (currentRoom) socket.emit('offer_draw', { roomId: currentRoom.id });
};

socket.on('draw_offered', () => {
  if (confirm('Đối thủ đề nghị hoà! Bạn có đồng ý không?')) {
    socket.emit('accept_draw', { roomId: currentRoom.id });
  }
});

document.getElementById('btnResign').onclick = () => {
  if (currentRoom && confirm('Bạn chắc chắn muốn đầu hàng?')) {
    socket.emit('resign_game', { roomId: currentRoom.id });
  }
};

socket.on('game_over', ({ winnerColor, reason, white, black }) => {
  playRetroSound('notify');
  if (currentUser.username === white.username) {
    currentUser.elo = white.newElo;
  } else if (currentUser.username === black.username) {
    currentUser.elo = black.newElo;
  }
  document.getElementById('myEloDisplay').textContent = currentUser.elo;
  alert(`KẾT THÚC TRẬN ĐẤU: ${reason}
⬜ ${white.username}: ${white.oldElo} -> ${white.newElo} (${white.diff >= 0 ? '+' : ''}${white.diff})
⬛ ${black.username}: ${black.oldElo} -> ${black.newElo} (${black.diff >= 0 ? '+' : ''}${black.diff})`);
  currentRoom = null;
});

let scene3DInit = false;
document.getElementById('btnMode2D').onclick = () => {
  document.getElementById('board2DContainer').style.display = 'grid';
  document.getElementById('board3DContainer').style.display = 'none';
  document.getElementById('btnMode2D').classList.add('active');
  document.getElementById('btnMode3D').classList.remove('active');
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
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(412, 412);
    box.appendChild(renderer.domElement);

    const light = new THREE.DirectionalLight(0x7eeeff, 1.5);
    light.position.set(5, 10, 7);
    scene.add(light);
    scene.add(new THREE.AmbientLight(0x1d4ed8, 0.9));

    for (let x = 0; x < 8; x++) {
      for (let z = 0; z < 8; z++) {
        const geo = new THREE.BoxGeometry(1, 0.22, 1);
        const mat = new THREE.MeshPhysicalMaterial({
          color: (x + z) % 2 === 0 ? 0xd6f0ff : 0x0077ff,
          transmission: 0.35,
          roughness: 0.15,
          metalness: 0.1
        });
        const sq = new THREE.Mesh(geo, mat);
        sq.position.set(x - 3.5, 0, z - 3.5);
        scene.add(sq);
      }
    }
    camera.position.set(0, 8, 8);
    camera.lookAt(0, 0, 0);
    function animate() {
      requestAnimationFrame(animate);
      scene.rotation.y += 0.005;
      renderer.render(scene, camera);
    }
    animate();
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
  box.innerHTML += `<div class="chat-msg-item"><small style="color:#7dd3fc;">[${msg.time}]</small> ${msg.senderAvatar} <b>${msg.senderName}:</b> ${msg.text}</div>`;
  box.scrollTop = box.scrollHeight;
});

setInterval(() => {
  document.getElementById('taskbarClock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}, 1000);
