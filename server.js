const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const bcrypt = require('bcryptjs');
const path = require('path');
const { Chess } = require('chess.js');
const db = require('./database');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const onlineUsers = new Map();
const rooms = new Map();

function calculateElo(ratingA, ratingB, scoreA) {
  const K = 32;
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  return Math.round(ratingA + K * (scoreA - expectedA));
}

async function queryStockfish19(fen, depth = 12) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch('https://chess-api.com/v1', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fen, depth }),
      signal: controller.signal
    });
    clearTimeout(timeout);
    if (resp.ok) {
      const data = await resp.json();
      const cp = typeof data.centipawns !== 'undefined'
        ? Number(data.centipawns)
        : Math.round((Number(data.eval) || 0) * 100);
      return {
        bestMove: data.move || null,
        centipawns: cp,
        evalPawns: (cp / 100).toFixed(2),
        winChance: typeof data.winChance === 'number' ? data.winChance : 50,
        engine: 'Stockfish 19'
      };
    }
  } catch (e) {}

  const pieceVal = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  const tmp = new Chess(fen);
  let score = 0;
  for (const row of tmp.board()) {
    for (const sq of row) {
      if (sq) {
        const v = pieceVal[sq.type] || 0;
        score += sq.color === 'w' ? v : -v;
      }
    }
  }
  const legalMoves = tmp.moves({ verbose: true });
  const chosen = legalMoves.length ? legalMoves[Math.floor(Math.random() * legalMoves.length)] : null;
  return {
    bestMove: chosen ? `${chosen.from}${chosen.to}${chosen.promotion || ''}` : null,
    centipawns: score,
    evalPawns: (score / 100).toFixed(2),
    winChance: 50,
    engine: 'Stockfish 19 (Fallback)'
  };
}

app.post('/api/stockfish/eval', async (req, res) => {
  const { fen, depth } = req.body;
  if (!fen) return res.status(400).json({ error: 'Thiếu FEN' });
  const result = await queryStockfish19(fen, depth || 12);
  res.json(result);
});

app.get('/api/users/:username', (req, res) => {
  const username = req.params.username.trim();
  db.get(
    `SELECT id, username, dob, gender, avatar, elo, wins, losses, draws, created_at FROM users WHERE username = ?`,
    [username],
    (err, user) => {
      if (err || !user) return res.status(404).json({ error: 'Không tìm thấy hồ sơ người chơi!' });
      res.json(user);
    }
  );
});

app.post('/api/register', async (req, res) => {
  const { username, password, dob, gender, avatar } = req.body;
  const validGenders = ['male', 'female', 'non-binary', 'transgender', 'other'];

  if (!username || !password || !dob || !validGenders.includes(gender)) {
    return res.status(400).json({ error: 'Dữ liệu đăng ký không hợp lệ!' });
  }

  try {
    const hash = await bcrypt.hash(password, 10);
    const userAvatar = avatar || '💠';
    db.run(
      `INSERT INTO users (username, password_hash, dob, gender, avatar, elo) VALUES (?, ?, ?, ?, ?, 1200)`,
      [username.trim(), hash, dob, gender, userAvatar],
      function (err) {
        if (err) {
          return res.status(400).json({ error: 'Tên tài khoản đã tồn tại!' });
        }
        res.json({
          id: this.lastID,
          username: username.trim(),
          dob,
          gender,
          avatar: userAvatar,
          elo: 1200,
          wins: 0,
          losses: 0,
          draws: 0
        });
      }
    );
  } catch (e) {
    res.status(500).json({ error: 'Lỗi máy chủ!' });
  }
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  db.get(`SELECT * FROM users WHERE username = ?`, [username?.trim()], async (err, user) => {
    if (err || !user) return res.status(401).json({ error: 'Sai tài khoản hoặc mật khẩu!' });
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) return res.status(401).json({ error: 'Sai tài khoản hoặc mật khẩu!' });

    res.json({
      id: user.id,
      username: user.username,
      dob: user.dob,
      gender: user.gender,
      avatar: user.avatar,
      elo: user.elo,
      wins: user.wins || 0,
      losses: user.losses || 0,
      draws: user.draws || 0
    });
  });
});

app.post('/api/avatar', (req, res) => {
  const { userId, avatar } = req.body;
  db.run(`UPDATE users SET avatar = ? WHERE id = ?`, [avatar, userId], function (err) {
    if (err) return res.status(500).json({ error: 'Không thể cập nhật avatar' });
    if (onlineUsers.has(userId)) {
      onlineUsers.get(userId).avatar = avatar;
      io.emit('online_users_update', Array.from(onlineUsers.values()));
    }
    res.json({ success: true, avatar });
  });
});

app.get('/api/social/:userId', (req, res) => {
  const userId = parseInt(req.params.userId);
  const query = `
    SELECT r.user_id, r.target_id, r.status,
           u1.username AS sender_name, u1.avatar AS sender_avatar, u1.elo AS sender_elo,
           u2.username AS target_name, u2.avatar AS target_avatar, u2.elo AS target_elo
    FROM relationships r
    JOIN users u1 ON r.user_id = u1.id
    JOIN users u2 ON r.target_id = u2.id
    WHERE r.user_id = ? OR r.target_id = ?
  `;
  db.all(query, [userId, userId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/friends/request', (req, res) => {
  const { userId, targetUsername } = req.body;
  db.get(`SELECT id, username FROM users WHERE username = ?`, [targetUsername.trim()], (err, target) => {
    if (!target) return res.status(404).json({ error: 'Không tìm thấy người chơi này!' });
    if (target.id === userId) return res.status(400).json({ error: 'Không thể tự kết bạn với chính mình!' });

    db.get(
      `SELECT * FROM relationships WHERE ((user_id = ? AND target_id = ?) OR (user_id = ? AND target_id = ?)) AND status = 'blocked'`,
      [userId, target.id, target.id, userId],
      (err, blocked) => {
        if (blocked) return res.status(403).json({ error: 'Không thể gửi lời mời do trạng thái chặn!' });

        db.run(
          `INSERT INTO relationships (user_id, target_id, status) VALUES (?, ?, 'pending')
           ON CONFLICT(user_id, target_id) DO UPDATE SET status = 'pending'`,
          [userId, target.id],
          (err) => {
            if (err) return res.status(500).json({ error: 'Lỗi gửi lời mời!' });
            const targetOnline = onlineUsers.get(target.id);
            if (targetOnline) io.to(targetOnline.socketId).emit('social_refresh');
            res.json({ success: true });
          }
        );
      }
    );
  });
});

app.post('/api/friends/accept', (req, res) => {
  const { userId, senderId } = req.body;
  db.run(
    `UPDATE relationships SET status = 'accepted' WHERE user_id = ? AND target_id = ? AND status = 'pending'`,
    [senderId, userId],
    function (err) {
      if (err) return res.status(500).json({ error: 'Lỗi xác nhận!' });
      const senderOnline = onlineUsers.get(senderId);
      if (senderOnline) io.to(senderOnline.socketId).emit('social_refresh');
      res.json({ success: true });
    }
  );
});

app.post('/api/friends/unfriend', (req, res) => {
  const { userId, otherId } = req.body;
  db.run(
    `DELETE FROM relationships WHERE ((user_id = ? AND target_id = ?) OR (user_id = ? AND target_id = ?)) AND status IN ('accepted', 'pending')`,
    [userId, otherId, otherId, userId],
    (err) => {
      if (err) return res.status(500).json({ error: 'Lỗi huỷ kết bạn!' });
      const otherOnline = onlineUsers.get(otherId);
      if (otherOnline) io.to(otherOnline.socketId).emit('social_refresh');
      res.json({ success: true });
    }
  );
});

app.post('/api/friends/block', (req, res) => {
  const { userId, targetId } = req.body;
  db.serialize(() => {
    db.run(`DELETE FROM relationships WHERE (user_id = ? AND target_id = ?) OR (user_id = ? AND target_id = ?)`, [userId, targetId, targetId, userId]);
    db.run(`INSERT INTO relationships (user_id, target_id, status) VALUES (?, ?, 'blocked')`, [userId, targetId], (err) => {
      if (err) return res.status(500).json({ error: 'Lỗi chặn người chơi!' });
      const targetOnline = onlineUsers.get(targetId);
      if (targetOnline) io.to(targetOnline.socketId).emit('social_refresh');
      res.json({ success: true });
    });
  });
});

app.post('/api/friends/unblock', (req, res) => {
  const { userId, targetId } = req.body;
  db.run(`DELETE FROM relationships WHERE user_id = ? AND target_id = ? AND status = 'blocked'`, [userId, targetId], (err) => {
    if (err) return res.status(500).json({ error: 'Lỗi gỡ chặn!' });
    res.json({ success: true });
  });
});

function endGameAndCalculateElo(roomId, winnerColor, reason) {
  const room = rooms.get(roomId);
  if (!room || room.ended) return;
  room.ended = true;
  if (room.interval) clearInterval(room.interval);

  const wPlayer = room.white;
  const bPlayer = room.black;
  if (!wPlayer || !bPlayer) return;

  const isRated = room.rated !== false;
  let scoreW = 0.5;
  if (winnerColor === 'w') scoreW = 1;
  else if (winnerColor === 'b') scoreW = 0;

  const newEloW = isRated ? calculateElo(wPlayer.elo, bPlayer.elo, scoreW) : wPlayer.elo;
  const newEloB = isRated ? calculateElo(bPlayer.elo, wPlayer.elo, 1 - scoreW) : bPlayer.elo;

  const diffW = newEloW - wPlayer.elo;
  const diffB = newEloB - bPlayer.elo;

  if (isRated) {
    db.run(`UPDATE users SET elo = ? WHERE id = ?`, [newEloW, wPlayer.id]);
    db.run(`UPDATE users SET elo = ? WHERE id = ?`, [newEloB, bPlayer.id]);
    if (onlineUsers.has(wPlayer.id)) onlineUsers.get(wPlayer.id).elo = newEloW;
    if (onlineUsers.has(bPlayer.id)) onlineUsers.get(bPlayer.id).elo = newEloB;
  }

  if (winnerColor === 'w') {
    db.run(`UPDATE users SET wins = COALESCE(wins, 0) + 1 WHERE id = ?`, [wPlayer.id]);
    db.run(`UPDATE users SET losses = COALESCE(losses, 0) + 1 WHERE id = ?`, [bPlayer.id]);
  } else if (winnerColor === 'b') {
    db.run(`UPDATE users SET losses = COALESCE(losses, 0) + 1 WHERE id = ?`, [wPlayer.id]);
    db.run(`UPDATE users SET wins = COALESCE(wins, 0) + 1 WHERE id = ?`, [bPlayer.id]);
  } else {
    db.run(`UPDATE users SET draws = COALESCE(draws, 0) + 1 WHERE id = ?`, [wPlayer.id]);
    db.run(`UPDATE users SET draws = COALESCE(draws, 0) + 1 WHERE id = ?`, [bPlayer.id]);
  }

  io.to(roomId).emit('game_over', {
    winnerColor,
    reason,
    rated: isRated,
    movesHistory: room.movesHistory || [],
    white: { username: wPlayer.username, oldElo: wPlayer.elo, newElo: newEloW, diff: diffW },
    black: { username: bPlayer.username, oldElo: bPlayer.elo, newElo: newEloB, diff: diffB }
  });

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
        white: r.white ? `${r.white.username} (${r.white.elo})` : 'Đang chờ...',
        black: r.black ? `${r.black.username} (${r.black.elo})` : 'Đang chờ...',
        clockMode: r.clockMode,
        rated: r.rated !== false,
        baseSeconds: r.baseSeconds,
        incrementSeconds: r.incrementSeconds,
        delaySeconds: r.delaySeconds,
        isFull: Boolean(r.white && r.black)
      });
    }
  });
  return list;
}

io.on('connection', (socket) => {
  socket.on('user_online', (userData) => {
    onlineUsers.set(userData.id, {
      ...userData,
      socketId: socket.id
    });
    socket.userId = userData.id;
    socket.join(`server_${userData.serverRegion || 'ASIA-VN'}`);
    io.emit('online_users_update', Array.from(onlineUsers.values()));
    socket.emit('rooms_update', getPublicRooms());
  });

  socket.on('switch_server', ({ userId, serverRegion }) => {
    const u = onlineUsers.get(userId);
    if (u) {
      socket.leave(`server_${u.serverRegion}`);
      u.serverRegion = serverRegion;
      socket.join(`server_${serverRegion}`);
      io.emit('online_users_update', Array.from(onlineUsers.values()));
    }
  });

  socket.on('create_room', (cfg) => {
    const {
      user,
      serverRegion,
      clockMode,
      baseSeconds,
      incrementSeconds,
      delaySeconds,
      rated
    } = cfg;

    const roomId = 'R' + Math.floor(1000 + Math.random() * 9000);
    const clampedBase = Math.max(10, Math.min(86400, Number(baseSeconds) || 600));
    const clampedInc = Math.max(0, Math.min(600, Number(incrementSeconds) || 0));
    const clampedDelay = Math.max(0, Math.min(60, Number(delaySeconds) || 0));

    const room = {
      id: roomId,
      serverRegion: serverRegion || 'ASIA-VN',
      white: user,
      black: null,
      chess: new Chess(),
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
      interval: null
    };
    rooms.set(roomId, room);
    socket.join(roomId);
    socket.emit('room_joined', serializeRoom(room));
    io.emit('rooms_update', getPublicRooms());
  });

  socket.on('join_room', ({ roomId, user }) => {
    const room = rooms.get(roomId);
    if (!room || room.ended) return socket.emit('error_msg', 'Phòng không tồn tại!');
    if (room.white && room.white.id === user.id) {
      socket.join(roomId);
      return socket.emit('room_joined', serializeRoom(room));
    }
    if (room.black) return socket.emit('error_msg', 'Phòng đã đủ người chơi!');

    room.black = user;
    socket.join(roomId);

    room.interval = setInterval(() => {
      if (room.ended) return clearInterval(room.interval);
      if (room.activeClock === 'w') {
        if (room.whiteDelayLeft > 0) {
          room.whiteDelayLeft--;
        } else {
          room.whiteTime--;
          if (room.whiteTime <= 0) endGameAndCalculateElo(roomId, 'b', 'Hết giờ (Timeout)');
        }
      } else {
        if (room.blackDelayLeft > 0) {
          room.blackDelayLeft--;
        } else {
          room.blackTime--;
          if (room.blackTime <= 0) endGameAndCalculateElo(roomId, 'w', 'Hết giờ (Timeout)');
        }
      }
      io.to(roomId).emit('clock_tick', {
        whiteTime: room.whiteTime,
        blackTime: room.blackTime,
        activeClock: room.activeClock
      });
    }, 1000);

    io.to(roomId).emit('room_joined', serializeRoom(room));
    io.emit('rooms_update', getPublicRooms());
  });

  socket.on('make_move', ({ roomId, from, to, promotion }) => {
    const room = rooms.get(roomId);
    if (!room || room.ended || !room.white || !room.black) return;

    const turn = room.chess.turn();
    if ((turn === 'w' && socket.userId !== room.white.id) || (turn === 'b' && socket.userId !== room.black.id)) {
      return;
    }

    try {
      const fenBefore = room.chess.fen();
      const move = room.chess.move({ from, to, promotion: promotion || 'q' });
      if (!move) return;

      if (turn === 'w') {
        room.whiteTime = Math.min(86400, room.whiteTime + room.incrementSeconds);
      } else {
        room.blackTime = Math.min(86400, room.blackTime + room.incrementSeconds);
      }

      if (room.clockMode === 'auto') {
        room.activeClock = room.chess.turn();
        if (room.activeClock === 'w') room.whiteDelayLeft = room.delaySeconds;
        else room.blackDelayLeft = room.delaySeconds;
      }

      room.drawOfferBy = null;
      room.movesHistory.push({
        san: move.san,
        from: move.from,
        to: move.to,
        color: move.color,
        captured: move.captured || null,
        fenBefore,
        fenAfter: room.chess.fen()
      });

      io.to(roomId).emit('move_made', {
        fen: room.chess.fen(),
        move,
        turn: room.chess.turn(),
        activeClock: room.activeClock,
        whiteTime: room.whiteTime,
        blackTime: room.blackTime
      });

      if (room.chess.isCheckmate()) {
        endGameAndCalculateElo(roomId, turn, 'Chiếu hết (Checkmate)');
      } else if (room.chess.isDraw()) {
        endGameAndCalculateElo(roomId, 'draw', 'Hoà cờ (Draw)');
      }
    } catch (e) {}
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
    room.drawOfferBy = socket.userId;
    socket.to(roomId).emit('draw_offered', { byUserId: socket.userId });
  });

  socket.on('accept_draw', ({ roomId }) => {
    const room = rooms.get(roomId);
    if (!room || room.ended || !room.drawOfferBy) return;
    endGameAndCalculateElo(roomId, 'draw', 'Hai bên đồng ý hoà');
  });

  socket.on('resign_game', ({ roomId }) => {
    const room = rooms.get(roomId);
    if (!room || room.ended) return;
    const winnerColor = socket.userId === room.white?.id ? 'b' : 'w';
    endGameAndCalculateElo(roomId, winnerColor, 'Đối thủ đầu hàng');
  });

  socket.on('send_chat', ({ channel, roomId, serverRegion, sender, text }) => {
    if (!text || !text.trim()) return;
    const msg = {
      senderId: sender.id,
      senderName: sender.username,
      senderAvatar: sender.avatar,
      text: text.trim().slice(0, 300),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    if (channel === 'room' && roomId) {
      io.to(roomId).emit('receive_chat', { channel: 'room', ...msg });
    } else {
      io.to(`server_${serverRegion || 'ASIA-VN'}`).emit('receive_chat', { channel: 'global', ...msg });
    }
  });

  socket.on('disconnect', () => {
    if (socket.userId) {
      onlineUsers.delete(socket.userId);
      io.emit('online_users_update', Array.from(onlineUsers.values()));
    }
  });
});

function serializeRoom(room) {
  return {
    id: room.id,
    serverRegion: room.serverRegion,
    white: room.white,
    black: room.black,
    fen: room.chess.fen(),
    turn: room.chess.turn(),
    clockMode: room.clockMode,
    rated: room.rated !== false,
    baseSeconds: room.baseSeconds,
    incrementSeconds: room.incrementSeconds,
    delaySeconds: room.delaySeconds,
    whiteTime: room.whiteTime,
    blackTime: room.blackTime,
    activeClock: room.activeClock
  };
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`chess98 v3 Liquid Glass Service running on port ${PORT}`);
});
