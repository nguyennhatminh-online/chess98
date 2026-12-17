/* chess98 2-Way Video Call, Camera/Mic, Screen Share, Meeting Chat, Synced Puzzles & Live Camera Chess Duel */
(function () {
  const ICE_CONFIG = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  };

  let activeVideoRoom = null;
  let localCamStream = null;
  let localScreenStream = null;
  let screenShareMode = null; // 'display' | 'board_canvas' | null
  let boardShareCanvas = null;
  let boardShareRaf = null;
  let camEnabled = true;
  let micEnabled = true;
  let isScreenSharing = false;
  const peerConnections = new Map(); // remoteSocketId -> RTCPeerConnection
  const remoteStreams = new Map();   // remoteSocketId -> MediaStream
  const pieceCanvasImageCache = new Map(); // 'wK' -> HTMLImageElement

  // Collaborative Puzzle state inside Video Meeting
  let vidPuzzleIndex = 0;
  let vidPuzzleStepIdx = 0;
  let vidPuzzleChess = null;
  let vidPuzzleSelectedSq = null;
  let vidPuzzleHintSquares = [];

  // Live Camera Duel state
  let vidDuelEngine = null;
  let vidDuelSelectedSq = null;
  let vidDuelSelectedDrop = null;
  let vidDuelLastMove = null;
  let vidDuelMoveFx = null;

  // ==================== MEDIA (CAMERA, MIC, SCREEN SHARE) ====================

  function getPieceCanvasImage(color, type) {
    const key = color + type.toUpperCase();
    if (pieceCanvasImageCache.has(key)) return pieceCanvasImageCache.get(key);
    const rawSvg = window.ChessPieces ? ChessPieces.getPieceSvg(color, type) : '';
    if (!rawSvg) return null;
    const svgWithNs = rawSvg.includes('xmlns=')
      ? rawSvg
      : rawSvg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgWithNs);
    pieceCanvasImageCache.set(key, img);
    return img;
  }

  function preloadAllPieceCanvasImages() {
    ['w', 'b'].forEach((c) => {
      ['k', 'q', 'r', 'b', 'n', 'p'].forEach((t) => getPieceCanvasImage(c, t));
    });
  }

  function getActiveOutgoingStream() {
    if (isScreenSharing && localScreenStream) {
      const combined = new MediaStream();
      localScreenStream.getVideoTracks().forEach((t) => combined.addTrack(t));
      if (localCamStream) {
        localCamStream.getAudioTracks().forEach((t) => combined.addTrack(t));
      }
      return combined;
    }
    return localCamStream;
  }

  function setScreenShareNotice(visible, message) {
    const notice = document.getElementById('screenShareNotice');
    const txt = document.getElementById('screenShareNoticeText');
    const link = document.getElementById('linkOpenFullTab');
    if (link) link.href = window.location.href;
    if (txt && message) txt.textContent = message;
    if (notice) notice.style.display = visible ? 'flex' : 'none';
  }

  function updateLocalMediaUI() {
    const camBtn = document.getElementById('btnToggleCam');
    const micBtn = document.getElementById('btnToggleMic');
    const shareBtn = document.getElementById('btnShareScreen');
    const statusTag = document.getElementById('localMediaStatus');
    const localTile = document.getElementById('localVideoTile');
    const localVideoEl = document.getElementById('localVideoEl');

    if (camBtn) camBtn.textContent = camEnabled && localCamStream ? 'Camera: Bật' : 'Camera: Tắt';
    if (micBtn) micBtn.textContent = micEnabled && localCamStream ? 'Mic: Bật' : 'Mic: Tắt';
    if (shareBtn) {
      shareBtn.textContent = isScreenSharing ? 'Dừng chia sẻ màn hình' : 'Chia sẻ màn hình';
      shareBtn.classList.toggle('primary', isScreenSharing);
      shareBtn.classList.toggle('ghost', !isScreenSharing);
    }
    if (localTile) {
      localTile.classList.toggle('screen-sharing-tile', isScreenSharing);
    }
    if (localVideoEl) {
      const streamToShow = isScreenSharing && localScreenStream ? localScreenStream : localCamStream;
      if (localVideoEl.srcObject !== streamToShow) {
        localVideoEl.srcObject = streamToShow || null;
        if (streamToShow) {
          localVideoEl.play().catch(() => {});
        }
      }
    }
    if (statusTag) {
      if (isScreenSharing) {
        statusTag.textContent = screenShareMode === 'board_canvas'
          ? 'Đang chia sẻ bàn cờ trực tiếp'
          : 'Đang chia sẻ màn hình';
        statusTag.className = 'video-status-tag live';
      } else if (localCamStream && (camEnabled || micEnabled)) {
        statusTag.textContent = `${camEnabled ? 'Cam Bật' : 'Cam Tắt'} · ${micEnabled ? 'Mic Bật' : 'Mic Tắt'}`;
        statusTag.className = 'video-status-tag live';
      } else {
        statusTag.textContent = 'Chưa bật cam/mic';
        statusTag.className = 'video-status-tag';
      }
    }

    if (activeVideoRoom) {
      socket.emit('video_media_state', {
        videoRoomId: activeVideoRoom.id,
        camOn: Boolean(localCamStream && camEnabled),
        micOn: Boolean(localCamStream && micEnabled),
        screenSharing: isScreenSharing
      });
    }
  }

  async function ensureLocalCameraMic() {
    if (localCamStream) {
      updateLocalMediaUI();
      return localCamStream;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('Trình duyệt không hỗ trợ truy cập Camera/Mic.', 'error');
      return null;
    }
    try {
      localCamStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 400 }, facingMode: 'user' },
        audio: { echoCancellation: true, noiseSuppression: true }
      });
      camEnabled = true;
      micEnabled = true;
      updateLocalMediaUI();
      return localCamStream;
    } catch {
      // Fallback: try audio-only if camera missing/blocked
      try {
        localCamStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        camEnabled = false;
        micEnabled = true;
        updateLocalMediaUI();
        showToast('Không tìm thấy camera — đã kết nối bằng Microphone.', 'info');
        return localCamStream;
      } catch {
        showToast('Chưa cấp quyền Camera/Mic. Bạn vẫn có thể trò chuyện, chia sẻ màn hình và đấu cờ.', 'info');
        updateLocalMediaUI();
        return null;
      }
    }
  }

  async function toggleCamera() {
    if (!localCamStream) {
      await ensureLocalCameraMic();
      attachLocalTracksToAllPeers();
      return;
    }
    const videoTracks = localCamStream.getVideoTracks();
    if (!videoTracks.length) {
      showToast('Thiết bị không có track camera.', 'info');
      return;
    }
    camEnabled = !camEnabled;
    videoTracks.forEach((t) => { t.enabled = camEnabled; });
    updateLocalMediaUI();
  }

  async function toggleMic() {
    if (!localCamStream) {
      await ensureLocalCameraMic();
      attachLocalTracksToAllPeers();
      return;
    }
    const audioTracks = localCamStream.getAudioTracks();
    if (!audioTracks.length) {
      showToast('Thiết bị không có track microphone.', 'info');
      return;
    }
    micEnabled = !micEnabled;
    audioTracks.forEach((t) => { t.enabled = micEnabled; });
    updateLocalMediaUI();
  }

  async function renegotiatePeer(remoteSocketId, pc) {
    if (!activeVideoRoom || !pc || pc.signalingState !== 'stable') return;
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('webrtc_offer', {
        videoRoomId: activeVideoRoom.id,
        targetSocketId: remoteSocketId,
        offer: pc.localDescription
      });
    } catch {}
  }

  function applyOutgoingVideoTrackToPeers(videoTrack, streamForAdd) {
    peerConnections.forEach((pc, remoteSocketId) => {
      const videoSender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
      if (videoSender) {
        videoSender.replaceTrack(videoTrack).catch(() => {});
      } else if (videoTrack && streamForAdd) {
        pc.addTrack(videoTrack, streamForAdd);
        renegotiatePeer(remoteSocketId, pc);
      }
    });
  }

  function getActiveBoardSnapshotForCanvas() {
    const isPuzzleActive = document.getElementById('videoPuzzlePane')?.classList.contains('active');
    if (isPuzzleActive && vidPuzzleChess) {
      const puz = window.LearnData?.CHESS_PUZZLES?.[vidPuzzleIndex];
      return {
        title: `Chess Puzzle: ${puz ? puz.title : 'Chiến thuật'}`,
        subtitle: puz ? puz.goal : 'Đang giải câu đố cùng phòng họp',
        board: vidPuzzleChess.board(),
        turn: vidPuzzleChess.turn(),
        lastMove: null,
        whiteLabel: 'Trắng',
        blackLabel: 'Đen',
        whiteClock: '--:--',
        blackClock: '--:--',
        variantLabel: 'Puzzle'
      };
    }

    if (vidDuelEngine && activeVideoRoom?.duel) {
      const d = activeVideoRoom.duel;
      const vMeta = ChessVariants.VARIANT_META[d.variant || 'standard'] || ChessVariants.VARIANT_META.standard;
      return {
        title: `Đấu Camera · ${vMeta.label}`,
        subtitle: d.ended ? 'Ván đấu đã kết thúc' : `Lượt đi: ${vidDuelEngine.turn() === 'w' ? 'Trắng' : 'Đen'}`,
        board: vidDuelEngine.board(),
        turn: vidDuelEngine.turn(),
        lastMove: vidDuelLastMove,
        whiteLabel: d.white?.username || 'Trắng',
        blackLabel: d.black?.username || 'Đen',
        whiteClock: formatClockDisplay(d.whiteTime),
        blackClock: formatClockDisplay(d.blackTime),
        variantLabel: vMeta.short
      };
    }

    // Fallback: capture main room board or default starting position
    const fallbackEng = (typeof currentRoom !== 'undefined' && currentRoom?.engine)
      ? currentRoom.engine
      : new ChessVariants.VariantChess('standard');
    const vKey = fallbackEng.variant || 'standard';
    const vMeta = ChessVariants.VARIANT_META[vKey] || ChessVariants.VARIANT_META.standard;
    return {
      title: `chess98 Live Screen · ${vMeta.label}`,
      subtitle: activeVideoRoom ? `Phòng Video #${activeVideoRoom.id}` : 'Không gian chia sẻ bàn cờ trực tiếp',
      board: fallbackEng.board(),
      turn: fallbackEng.turn(),
      lastMove: typeof lastMoveSquares !== 'undefined' ? lastMoveSquares : null,
      whiteLabel: (typeof currentRoom !== 'undefined' && currentRoom?.white?.username) || (currentUser?.username || 'Trắng'),
      blackLabel: (typeof currentRoom !== 'undefined' && currentRoom?.black?.username) || 'Đối thủ',
      whiteClock: (typeof currentRoom !== 'undefined' && typeof currentRoom?.whiteTime === 'number') ? formatClockDisplay(currentRoom.whiteTime) : '10:00',
      blackClock: (typeof currentRoom !== 'undefined' && typeof currentRoom?.blackTime === 'number') ? formatClockDisplay(currentRoom.blackTime) : '10:00',
      variantLabel: vMeta.short
    };
  }

  function startBoardCanvasScreenShare() {
    preloadAllPieceCanvasImages();
    boardShareCanvas = document.createElement('canvas');
    boardShareCanvas.width = 960;
    boardShareCanvas.height = 540;
    const ctx = boardShareCanvas.getContext('2d');
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

    const drawFrame = () => {
      if (!boardShareCanvas || !ctx) return;
      const snap = getActiveBoardSnapshotForCanvas();

      // Background
      const grad = ctx.createLinearGradient(0, 0, 960, 540);
      grad.addColorStop(0, '#071326');
      grad.addColorStop(1, '#0f2747');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 960, 540);

      // Board dimensions
      const boardSize = 464;
      const sqSize = boardSize / 8;
      const bx = 38;
      const by = 38;

      // Board border glow
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.fillRect(bx - 6, by - 6, boardSize + 12, boardSize + 12);

      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const sqName = files[c] + (8 - r);
          const isLight = (r + c) % 2 === 0;
          ctx.fillStyle = isLight ? '#dbeafe' : '#2563eb';
          ctx.fillRect(bx + c * sqSize, by + r * sqSize, sqSize, sqSize);

          if (snap.lastMove && (snap.lastMove.from === sqName || snap.lastMove.to === sqName)) {
            ctx.fillStyle = 'rgba(250, 204, 21, 0.42)';
            ctx.fillRect(bx + c * sqSize, by + r * sqSize, sqSize, sqSize);
          }

          const piece = snap.board[r]?.[c];
          if (piece) {
            const img = getPieceCanvasImage(piece.color, piece.type);
            if (img && img.complete && img.naturalWidth > 0) {
              ctx.drawImage(img, bx + c * sqSize + 4, by + r * sqSize + 4, sqSize - 8, sqSize - 8);
            }
          }
        }
      }

      // Coordinates along edges
      ctx.font = 'bold 11px sans-serif';
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
        ctx.fillText(String(8 - i), bx - 16, by + i * sqSize + sqSize / 2 + 4);
        ctx.fillText(files[i], bx + i * sqSize + sqSize / 2 - 4, by + boardSize + 18);
      }

      // Right info panel
      const px = 532;
      ctx.fillStyle = 'rgba(15, 31, 56, 0.85)';
      ctx.fillRect(px, 38, 390, 464);
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px, 38, 390, 464);

      // Live badge
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(px + 26, 70, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('LIVE SCREEN SHARE · CHESS98', px + 40, 75);

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 21px sans-serif';
      ctx.fillText(snap.title.slice(0, 30), px + 22, 118);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '14px sans-serif';
      ctx.fillText(snap.subtitle.slice(0, 44), px + 22, 146);

      // Player boxes
      const drawPlayerBox = (y, label, clock, isTurn) => {
        ctx.fillStyle = isTurn ? 'rgba(56, 189, 248, 0.22)' : 'rgba(15, 23, 42, 0.65)';
        ctx.fillRect(px + 22, y, 346, 74);
        ctx.strokeStyle = isTurn ? '#38bdf8' : 'rgba(148, 163, 184, 0.25)';
        ctx.strokeRect(px + 22, y, 346, 74);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText(label.slice(0, 22), px + 36, y + 34);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '13px sans-serif';
        ctx.fillText(isTurn ? 'Đang tới lượt đi' : 'Đang chờ lượt', px + 36, y + 56);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 24px monospace';
        ctx.fillText(clock, px + 268, y + 46);
      };

      drawPlayerBox(182, `Đen: ${snap.blackLabel}`, snap.blackClock, snap.turn === 'b');
      drawPlayerBox(274, `Trắng: ${snap.whiteLabel}`, snap.whiteClock, snap.turn === 'w');

      // Footer info
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '13px sans-serif';
      ctx.fillText(`Người chia sẻ: ${currentUser?.username || 'Player'}`, px + 22, 396);
      ctx.fillText(`Biến thể: ${snap.variantLabel}`, px + 22, 422);
      ctx.fillStyle = '#64748b';
      ctx.font = '12px monospace';
      ctx.fillText(new Date().toLocaleTimeString('vi-VN'), px + 22, 476);

      if (isScreenSharing && screenShareMode === 'board_canvas') {
        boardShareRaf = setTimeout(() => {
          if (isScreenSharing && screenShareMode === 'board_canvas') {
            requestAnimationFrame(drawFrame);
          }
        }, 65);
      }
    };

    const stream = boardShareCanvas.captureStream ? boardShareCanvas.captureStream(15) : null;
    if (!stream) return null;
    isScreenSharing = true;
    screenShareMode = 'board_canvas';
    localScreenStream = stream;
    drawFrame();

    const screenTrack = stream.getVideoTracks()[0];
    if (screenTrack) {
      applyOutgoingVideoTrackToPeers(screenTrack, stream);
      screenTrack.onended = () => stopScreenShare();
    }
    updateLocalMediaUI();
    return stream;
  }

  function isDisplayCaptureBlockedByPolicy(err) {
    const msg = String(err?.message || '').toLowerCase();
    const name = String(err?.name || '');
    if (msg.includes('permissions policy') || msg.includes('display-capture') || msg.includes('disallowed')) {
      return true;
    }
    const inIframe = window.self !== window.top;
    if (inIframe && (name === 'NotAllowedError' || name === 'SecurityError')) {
      return true;
    }
    return false;
  }

  async function toggleScreenShare() {
    if (isScreenSharing) {
      stopScreenShare();
      return;
    }

    const policyAllowsDisplay = !(
      (document.featurePolicy && typeof document.featurePolicy.allowsFeature === 'function' && !document.featurePolicy.allowsFeature('display-capture')) ||
      (document.permissionsPolicy && typeof document.permissionsPolicy.allowsFeature === 'function' && !document.permissionsPolicy.allowsFeature('display-capture'))
    );

    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia || !policyAllowsDisplay) {
      const started = startBoardCanvasScreenShare();
      if (started) {
        setScreenShareNotice(
          true,
          'Khung xem trước nhúng (iframe) chặn quay màn hình máy tính. Đã tự động bật Chia sẻ Bàn cờ trực tiếp — hoặc mở tab mới để chia sẻ toàn màn hình máy tính.'
        );
        showToast('Đang chia sẻ màn hình bàn cờ trực tiếp! (Mở tab riêng nếu muốn chia sẻ màn hình máy tính)', 'info');
      } else {
        showToast('Trình duyệt không hỗ trợ chia sẻ màn hình ở chế độ này.', 'error');
      }
      return;
    }

    try {
      localScreenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'always' },
        audio: false
      });
      const screenTrack = localScreenStream.getVideoTracks()[0];
      isScreenSharing = true;
      screenShareMode = 'display';
      setScreenShareNotice(false);

      applyOutgoingVideoTrackToPeers(screenTrack, localScreenStream);

      screenTrack.onended = () => {
        stopScreenShare();
      };
      updateLocalMediaUI();
      showToast('Đang chia sẻ màn hình tới phòng Video!', 'success');
    } catch (err) {
      if (isDisplayCaptureBlockedByPolicy(err)) {
        const started = startBoardCanvasScreenShare();
        if (started) {
          setScreenShareNotice(
            true,
            'Khung xem trước nhúng (iframe) chặn quay màn hình máy tính. Đã tự động bật Chia sẻ Bàn cờ trực tiếp — hoặc mở tab mới để chia sẻ toàn màn hình máy tính.'
          );
          showToast('Đã bật Chia sẻ Bàn cờ trực tiếp! Mở tab riêng để chia sẻ toàn màn hình máy tính.', 'info');
          return;
        }
      }
      if (err && (err.name === 'AbortError' || String(err.message || '').toLowerCase().includes('cancel'))) {
        showToast('Bạn đã huỷ chọn màn hình chia sẻ.', 'info');
      } else if (err && err.name === 'NotAllowedError') {
        showToast('Trình duyệt từ chối quyền chia sẻ màn hình. Hãy cấp quyền Quay màn hình hoặc mở ở tab riêng.', 'error');
      } else {
        showToast(`Không thể chia sẻ màn hình: ${err?.message || 'Lỗi thiết bị'}`, 'error');
      }
    }
  }

  function stopScreenShare() {
    if (boardShareRaf) {
      clearTimeout(boardShareRaf);
      boardShareRaf = null;
    }
    boardShareCanvas = null;
    if (localScreenStream) {
      localScreenStream.getTracks().forEach((t) => t.stop());
      localScreenStream = null;
    }
    isScreenSharing = false;
    screenShareMode = null;
    setScreenShareNotice(false);

    const camTrack = localCamStream ? localCamStream.getVideoTracks()[0] : null;
    peerConnections.forEach((pc) => {
      const videoSender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
      if (videoSender) {
        videoSender.replaceTrack(camTrack || null).catch(() => {});
      }
    });
    updateLocalMediaUI();
  }

  function attachLocalTracksToAllPeers() {
    const stream = getActiveOutgoingStream();
    if (!stream) return;
    peerConnections.forEach((pc, remoteSocketId) => {
      let added = false;
      stream.getTracks().forEach((track) => {
        const exists = pc.getSenders().some((s) => s.track && s.track.kind === track.kind);
        if (!exists) {
          pc.addTrack(track, stream);
          added = true;
        }
      });
      if (added) renegotiatePeer(remoteSocketId, pc);
    });
  }

  // ==================== WEBRTC PEER CONNECTION MESH ====================

  function createPeerConnection(remoteSocketId, remotePeerMeta) {
    if (peerConnections.has(remoteSocketId)) {
      return peerConnections.get(remoteSocketId);
    }

    const pc = new RTCPeerConnection(ICE_CONFIG);
    peerConnections.set(remoteSocketId, pc);

    const outgoing = getActiveOutgoingStream();
    if (outgoing) {
      outgoing.getTracks().forEach((track) => pc.addTrack(track, outgoing));
    }

    pc.onicecandidate = (e) => {
      if (e.candidate && activeVideoRoom) {
        socket.emit('webrtc_ice_candidate', {
          videoRoomId: activeVideoRoom.id,
          targetSocketId: remoteSocketId,
          candidate: e.candidate
        });
      }
    };

    pc.ontrack = (e) => {
      const [stream] = e.streams;
      if (stream) {
        remoteStreams.set(remoteSocketId, stream);
        renderRemoteVideoTiles();
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        removePeerConnection(remoteSocketId);
      }
    };

    if (remotePeerMeta) {
      pc._peerMeta = remotePeerMeta;
    }
    return pc;
  }

  function removePeerConnection(remoteSocketId) {
    const pc = peerConnections.get(remoteSocketId);
    if (pc) {
      try { pc.close(); } catch {}
      peerConnections.delete(remoteSocketId);
    }
    remoteStreams.delete(remoteSocketId);
    renderRemoteVideoTiles();
  }

  function closeAllPeers() {
    peerConnections.forEach((pc) => {
      try { pc.close(); } catch {}
    });
    peerConnections.clear();
    remoteStreams.clear();
    renderRemoteVideoTiles();
  }

  function renderRemoteVideoTiles() {
    const grid = document.getElementById('videoFeedsGrid');
    if (!grid) return;

    // Keep local tile, remove old remote tiles
    grid.querySelectorAll('.remote-tile').forEach((el) => el.remove());
    const placeholder = document.getElementById('remotePlaceholderTile');

    const participants = activeVideoRoom?.participants || [];
    const remotes = participants.filter((p) => p.socketId !== socket.id);

    if (placeholder) {
      placeholder.style.display = remotes.length === 0 ? 'flex' : 'none';
    }

    remotes.forEach((peer) => {
      const tile = document.createElement('div');
      tile.className = `video-tile remote-tile ${peer.screenSharing ? 'screen-sharing-tile' : ''}`;
      tile.dataset.socketId = peer.socketId;

      const vid = document.createElement('video');
      vid.autoplay = true;
      vid.playsInline = true;
      const stream = remoteStreams.get(peer.socketId);
      if (stream) {
        vid.srcObject = stream;
      }
      tile.appendChild(vid);

      const overlay = document.createElement('div');
      overlay.className = 'video-tile-overlay';
      const flag = window.CountriesData ? CountriesData.getCountryFlag(peer.nationality || 'VN') : '';
      const statusText = peer.screenSharing
        ? 'Chia sẻ màn hình'
        : `${peer.camOn ? 'Cam Bật' : 'Cam Tắt'} · ${peer.micOn ? 'Mic Bật' : 'Mic Tắt'}`;
      overlay.innerHTML = `
        <span class="video-name-tag">${flag} ${escapeHtml(peer.username)} (Elo ${peer.elo || 1200})</span>
        <span class="video-status-tag ${stream ? 'live' : ''}">${statusText}</span>
      `;
      tile.appendChild(overlay);
      grid.appendChild(tile);
    });
  }

  // ==================== SOCKET EVENTS FOR VIDEO CALLS ====================

  socket.on('video_rooms_update', (list) => {
    const el = document.getElementById('videoRoomsList');
    const countEl = document.getElementById('videoRoomCountMeta');
    if (countEl) countEl.textContent = `${list.length} phòng`;
    if (!el) return;
    if (!list.length) {
      el.innerHTML = '<p class="empty-state">Chưa có phòng Video nào. Tạo phòng để bật Camera/Mic gọi 2 chiều!</p>';
      return;
    }
    el.innerHTML = list.map((vr) => {
      const modeLbl = vr.mode === 'duel' ? 'Đấu Camera' : 'Học Puzzles';
      const vShort = ChessVariants.VARIANT_META[vr.variant || 'standard']?.short || 'Cổ điển';
      return `
        <div class="list-row">
          <div class="list-row-main">
            <span class="list-row-title">${escapeHtml(vr.title)}</span>
            <span class="list-row-meta mono-num">${escapeHtml(vr.id)} · ${modeLbl} · ${escapeHtml(vShort)} · ${vr.participantCount}/4</span>
          </div>
          <div class="list-row-actions">
            <button type="button" class="btn primary compact" onclick="joinVideoRoom('${escapeHtml(vr.id)}')">Vào Cam</button>
          </div>
        </div>
      `;
    }).join('');
  });

  socket.on('video_room_joined', async (roomState) => {
    activeVideoRoom = roomState;
    await ensureLocalCameraMic();
    applyVideoRoomState(roomState);
    if (roomState.mode === 'study') switchVideoChessTab('puzzles');
    else switchVideoChessTab('duel');
    playChessSound('notify');
  });

  socket.on('video_room_state', (roomState) => {
    if (!activeVideoRoom || activeVideoRoom.id !== roomState.id) return;
    activeVideoRoom = roomState;
    applyVideoRoomState(roomState);
  });

  socket.on('video_peer_joined', async ({ videoRoomId, peer }) => {
    if (!activeVideoRoom || activeVideoRoom.id !== videoRoomId) return;
    showToast(`${peer.username} đã tham gia cuộc gọi Video!`, 'success');
    playChessSound('notify');
    await ensureLocalCameraMic();

    // Existing participant creates and sends WebRTC offer to the newcomer
    const pc = createPeerConnection(peer.socketId, peer);
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('webrtc_offer', {
        videoRoomId,
        targetSocketId: peer.socketId,
        offer
      });
    } catch (err) {
      console.error('WebRTC offer error:', err);
    }
  });

  socket.on('webrtc_offer', async ({ videoRoomId, fromSocketId, fromPeer, offer }) => {
    if (!activeVideoRoom || activeVideoRoom.id !== videoRoomId) return;
    await ensureLocalCameraMic();
    const pc = createPeerConnection(fromSocketId, fromPeer);
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('webrtc_answer', {
        videoRoomId,
        targetSocketId: fromSocketId,
        answer
      });
    } catch (err) {
      console.error('WebRTC answer error:', err);
    }
  });

  socket.on('webrtc_answer', async ({ videoRoomId, fromSocketId, answer }) => {
    if (!activeVideoRoom || activeVideoRoom.id !== videoRoomId) return;
    const pc = peerConnections.get(fromSocketId);
    if (!pc) return;
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(answer));
    } catch (err) {
      console.error('WebRTC setRemoteDescription error:', err);
    }
  });

  socket.on('webrtc_ice_candidate', async ({ videoRoomId, fromSocketId, candidate }) => {
    if (!activeVideoRoom || activeVideoRoom.id !== videoRoomId || !candidate) return;
    const pc = peerConnections.get(fromSocketId);
    if (!pc) return;
    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // ignore benign early candidate race
    }
  });

  socket.on('video_peer_left', ({ videoRoomId, socketId, username }) => {
    if (!activeVideoRoom || activeVideoRoom.id !== videoRoomId) return;
    removePeerConnection(socketId);
    if (username) showToast(`${username} đã rời phòng Video.`, 'info');
  });

  socket.on('video_chat_message', ({ videoRoomId, message }) => {
    if (!activeVideoRoom || activeVideoRoom.id !== videoRoomId) return;
    activeVideoRoom.chat = [...(activeVideoRoom.chat || []), message];
    renderVideoChat();
  });

  socket.on('video_puzzle_updated', ({ videoRoomId, puzzleState }) => {
    if (!activeVideoRoom || activeVideoRoom.id !== videoRoomId) return;
    activeVideoRoom.puzzleState = puzzleState;
    applySyncedVideoPuzzle(puzzleState);
  });

  socket.on('video_duel_moved', (data) => {
    if (!activeVideoRoom || activeVideoRoom.id !== data.videoRoomId || !activeVideoRoom.duel) return;
    Object.assign(activeVideoRoom.duel, {
      fen: data.fen,
      turn: data.turn,
      inCheck: data.inCheck,
      pockets: data.pockets,
      promotedSquares: data.promotedSquares,
      checksGiven: data.checksGiven,
      duckSquare: data.duckSquare,
      duckPhase: data.duckPhase,
      mustCapture: data.mustCapture,
      whiteTime: data.whiteTime,
      blackTime: data.blackTime,
      movesHistory: data.movesHistory
    });
    vidDuelEngine = new ChessVariants.VariantChess(data.variant || activeVideoRoom.duel.variant, data);
    if (data.move && data.explodedSquares && data.explodedSquares.length) {
      data.move.explodedSquares = data.explodedSquares;
    }
    vidDuelLastMove = data.move
      ? (data.move.placeDuck
        ? { from: data.move.placeDuck, to: data.move.placeDuck }
        : data.move.drop
          ? { from: data.move.to, to: data.move.to }
          : { from: data.move.from, to: data.move.to })
      : null;
    vidDuelMoveFx = data.move
      ? { to: data.move.placeDuck || data.move.to, isDrop: Boolean(data.move.drop || data.move.placeDuck), wasCapture: Boolean(data.move.captured) }
      : null;

    playMoveAudio(data.move, Boolean(data.inCheck));
    if (data.inCheck) flashCheckBanner('videoDuelCheckBanner', 'videoDuelBoardFrame');
    renderVideoDuelArea();
    if (data.explodedSquares && data.explodedSquares.length) {
      triggerAtomicExplosion(data.explodedSquares, 'vdsq_', 'videoDuelBoardFrame');
    } else if (data.move?.captured) {
      triggerCaptureBurst(`vdsq_${data.move.to}`);
    }
  });

  socket.on('video_duel_clock', ({ videoRoomId, whiteTime, blackTime }) => {
    if (!activeVideoRoom || activeVideoRoom.id !== videoRoomId || !activeVideoRoom.duel) return;
    activeVideoRoom.duel.whiteTime = whiteTime;
    activeVideoRoom.duel.blackTime = blackTime;
    const wEl = document.getElementById('videoDuelWhiteClock');
    const bEl = document.getElementById('videoDuelBlackClock');
    if (wEl) {
      wEl.textContent = formatClockDisplay(whiteTime);
      wEl.classList.toggle('low-time', whiteTime <= 20);
    }
    if (bEl) {
      bEl.textContent = formatClockDisplay(blackTime);
      bEl.classList.toggle('low-time', blackTime <= 20);
    }
  });

  socket.on('video_duel_gameover', (payload) => {
    if (!activeVideoRoom || activeVideoRoom.id !== payload.videoRoomId) return;
    if (activeVideoRoom.duel) activeVideoRoom.duel.ended = true;
    lastGameOverRoomId = null;
    showGameOverModal(payload);
    renderVideoDuelArea();
  });

  socket.on('video_invite_received', ({ videoRoomId, title, fromUsername }) => {
    playChessSound('notify');
    openConfirmModal(
      'Lời mời gọi Video & Đấu Camera',
      `${fromUsername} mời bạn vào phòng Video "${title}" (${videoRoomId}) để gọi 2 chiều và đấu cờ trực tiếp.`,
      () => {
        switchMainView('video');
        joinVideoRoom(videoRoomId);
      },
      'Vào phòng Video',
      'Để sau'
    );
  });

  // ==================== VIDEO ROOM UI SYNC ====================

  function applyVideoRoomState(roomState) {
    document.getElementById('activeVideoRoomTitle').textContent = `${roomState.title} (${roomState.id})`;
    document.getElementById('activeVideoRoomMeta').textContent = `Chủ phòng: ${roomState.hostName} · ${roomState.participants.length}/4 người trong cuộc gọi`;
    document.getElementById('btnCopyVideoCode').style.display = 'inline-flex';
    document.getElementById('btnLeaveVideoRoom').style.display = 'inline-flex';
    document.getElementById('localVideoLabel').textContent = `${currentUser?.username || 'Bạn'} (Bạn)`;

    const countEl = document.getElementById('videoParticipantCount');
    if (countEl) countEl.textContent = `${roomState.participants.length} người`;

    const pList = document.getElementById('videoParticipantsList');
    if (pList) {
      pList.innerHTML = roomState.participants.map((p) => {
        const flag = window.CountriesData ? CountriesData.getCountryFlag(p.nationality || 'VN') : '';
        return `
          <div class="list-row">
            <div class="list-row-main">
              <span class="list-row-title">
                <span class="piece-avatar-sm">${ChessPieces.getAvatarSvg(p.avatar)}</span>
                <span class="clickable-name" onclick="openUserProfile('${escapeHtml(p.username)}')">${flag} ${escapeHtml(p.username)}</span>
              </span>
              <span class="list-row-meta mono-num">Elo ${p.elo || 1200} · ${p.screenSharing ? 'Đang share' : (p.camOn ? 'Cam' : 'Tắt cam')}</span>
            </div>
          </div>
        `;
      }).join('') || '<p class="empty-state">Chưa có thành viên.</p>';
    }

    renderRemoteVideoTiles();
    renderVideoChat();
    if (roomState.puzzleState) applySyncedVideoPuzzle(roomState.puzzleState);

    if (roomState.duel) {
      vidDuelEngine = new ChessVariants.VariantChess(roomState.duel.variant || 'standard', roomState.duel);
    } else {
      vidDuelEngine = null;
    }
    renderVideoDuelArea();
  }

  function renderVideoChat() {
    const feed = document.getElementById('videoChatMessages');
    if (!feed) return;
    const msgs = activeVideoRoom?.chat || [];
    if (!msgs.length) {
      feed.innerHTML = '<p class="empty-state">Chưa có tin nhắn trong cuộc họp.</p>';
      return;
    }
    feed.innerHTML = msgs.map((m) => `
      <div class="chat-item">
        <span class="chat-time mono-num">[${escapeHtml(m.time)}]</span>
        <strong class="clickable-name" onclick="openUserProfile('${escapeHtml(m.senderName)}')">${escapeHtml(m.senderName)}:</strong>
        <span>${escapeHtml(m.text)}</span>
      </div>
    `).join('');
    feed.scrollTop = feed.scrollHeight;
  }

  function switchVideoChessTab(tab) {
    document.getElementById('btnVideoTabDuel').classList.toggle('active', tab === 'duel');
    document.getElementById('btnVideoTabPuzzles').classList.toggle('active', tab === 'puzzles');
    document.getElementById('videoDuelPane').classList.toggle('active', tab === 'duel');
    document.getElementById('videoPuzzlePane').classList.toggle('active', tab === 'puzzles');
    if (tab === 'puzzles') renderVideoPuzzleBoard();
    else renderVideoDuelArea();
  }

  // ==================== COLLABORATIVE CHESS PUZZLES IN VIDEO CALL ====================

  function initVideoPuzzleDropdown() {
    const sel = document.getElementById('videoPuzzleSelect');
    if (!sel || !window.ChessLearnData) return;
    sel.innerHTML = ChessLearnData.PUZZLES.map((p, i) => `<option value="${i}">${escapeHtml(p.title)}</option>`).join('');
    sel.onchange = () => {
      loadVideoPuzzleLocal(Number(sel.value) || 0, true);
    };
  }

  function loadVideoPuzzleLocal(idx, broadcast) {
    const list = ChessLearnData.PUZZLES;
    vidPuzzleIndex = ((idx % list.length) + list.length) % list.length;
    const p = list[vidPuzzleIndex];
    vidPuzzleChess = new Chess(p.fen);
    vidPuzzleStepIdx = 0;
    vidPuzzleSelectedSq = null;
    vidPuzzleHintSquares = [];

    const sel = document.getElementById('videoPuzzleSelect');
    if (sel) sel.value = String(vidPuzzleIndex);

    const fbText = `${p.title} — Lượt Trắng, cùng nhau giải chiến thuật!`;
    document.getElementById('videoPuzzleFeedback').className = 'learn-feedback';
    document.getElementById('videoPuzzleFeedback').textContent = fbText;
    renderVideoPuzzleBoard();

    if (broadcast && activeVideoRoom) {
      socket.emit('video_puzzle_sync', {
        videoRoomId: activeVideoRoom.id,
        puzzleIndex: vidPuzzleIndex,
        stepIndex: 0,
        fen: vidPuzzleChess.fen(),
        solved: false,
        feedback: fbText
      });
    }
  }

  function applySyncedVideoPuzzle(pState) {
    if (!pState) return;
    const p = ChessLearnData.PUZZLES[pState.puzzleIndex || 0] || ChessLearnData.PUZZLES[0];
    vidPuzzleIndex = pState.puzzleIndex || 0;
    vidPuzzleStepIdx = pState.stepIndex || 0;
    vidPuzzleChess = new Chess(pState.fen || p.fen);
    vidPuzzleSelectedSq = null;
    const sel = document.getElementById('videoPuzzleSelect');
    if (sel) sel.value = String(vidPuzzleIndex);
    const fb = document.getElementById('videoPuzzleFeedback');
    if (fb && pState.feedback) {
      fb.className = `learn-feedback ${pState.solved ? 'success' : ''}`;
      fb.textContent = pState.updatedBy ? `${pState.feedback} (${pState.updatedBy})` : pState.feedback;
    }
    renderVideoPuzzleBoard();
  }

  function renderVideoPuzzleBoard() {
    if (!vidPuzzleChess) loadVideoPuzzleLocal(0, false);
    renderChessBoardTo('videoPuzzleBoardContainer', vidPuzzleChess.fen(), {
      flipped: false,
      selectedSq: vidPuzzleSelectedSq,
      hintSquares: vidPuzzleHintSquares,
      onSquareClickHandler: onVideoPuzzleSquareClick,
      idPrefix: 'vpsq_'
    });
  }

  function onVideoPuzzleSquareClick(sqName) {
    const p = ChessLearnData.PUZZLES[vidPuzzleIndex];
    if (!vidPuzzleChess || vidPuzzleStepIdx >= p.solution.length) return;

    if (!vidPuzzleSelectedSq) {
      const piece = vidPuzzleChess.get(sqName);
      if (piece && piece.color === vidPuzzleChess.turn()) {
        vidPuzzleSelectedSq = sqName;
        renderVideoPuzzleBoard();
      }
      return;
    }

    if (vidPuzzleSelectedSq === sqName) {
      vidPuzzleSelectedSq = null;
      renderVideoPuzzleBoard();
      return;
    }

    const clicked = vidPuzzleChess.get(sqName);
    if (clicked && clicked.color === vidPuzzleChess.turn()) {
      vidPuzzleSelectedSq = sqName;
      renderVideoPuzzleBoard();
      return;
    }

    const fromSq = vidPuzzleSelectedSq;
    const toSq = sqName;
    vidPuzzleSelectedSq = null;
    vidPuzzleHintSquares = [];

    const expected = p.solution[vidPuzzleStepIdx];
    const testMove = vidPuzzleChess.move({ from: fromSq, to: toSq, promotion: 'q' });
    if (!testMove) {
      renderVideoPuzzleBoard();
      return;
    }

    const isMate = chessIsCheckmate(vidPuzzleChess);
    if (fromSq + toSq === expected.slice(0, 4) || isMate) {
      const inChk = chessInCheck(vidPuzzleChess);
      playMoveAudio(testMove, inChk);
      if (inChk) flashCheckBanner('videoPuzzleCheckBanner');
      vidPuzzleStepIdx++;
      const solved = vidPuzzleStepIdx >= p.solution.length || isMate;
      const fbText = solved ? `Chính xác! ${p.explanation}` : 'Đúng rồi! Đang chờ nước đáp trả...';

      if (solved) {
        playChessSound('victory');
        triggerVictoryConfetti();
      }
      renderVideoPuzzleBoard();
      document.getElementById('videoPuzzleFeedback').className = 'learn-feedback success';
      document.getElementById('videoPuzzleFeedback').textContent = fbText;

      if (activeVideoRoom) {
        socket.emit('video_puzzle_sync', {
          videoRoomId: activeVideoRoom.id,
          puzzleIndex: vidPuzzleIndex,
          stepIndex: vidPuzzleStepIdx,
          fen: vidPuzzleChess.fen(),
          solved,
          lastMove: { from: fromSq, to: toSq },
          feedback: fbText
        });
      }

      if (!solved) {
        const replyUci = p.solution[vidPuzzleStepIdx];
        setTimeout(() => {
          const rep = vidPuzzleChess.move({ from: replyUci.slice(0, 2), to: replyUci.slice(2, 4), promotion: replyUci[4] || 'q' });
          if (rep) {
            vidPuzzleStepIdx++;
            playMoveAudio(rep, chessInCheck(vidPuzzleChess));
            renderVideoPuzzleBoard();
            const nextMsg = 'Tuyệt vời! Tìm nước kết thúc tiếp theo.';
            document.getElementById('videoPuzzleFeedback').textContent = nextMsg;
            if (activeVideoRoom) {
              socket.emit('video_puzzle_sync', {
                videoRoomId: activeVideoRoom.id,
                puzzleIndex: vidPuzzleIndex,
                stepIndex: vidPuzzleStepIdx,
                fen: vidPuzzleChess.fen(),
                solved: false,
                feedback: nextMsg
              });
            }
          }
        }, 460);
      }
    } else {
      vidPuzzleChess.undo();
      playChessSound('defeat');
      document.getElementById('videoPuzzleFeedback').className = 'learn-feedback error';
      document.getElementById('videoPuzzleFeedback').textContent = 'Chưa chính xác! Thử nước khác hoặc nhấn Gợi ý.';
      renderVideoPuzzleBoard();
    }
  }

  // ==================== LIVE CAMERA DUEL BOARD ====================

  function getVideoDuelMyColor() {
    if (!activeVideoRoom?.duel || activeVideoRoom.duel.ended || !currentUser || !vidDuelEngine) return null;
    const d = activeVideoRoom.duel;
    if (d.white?.id === currentUser.id) return 'w';
    if (d.black?.id === currentUser.id) return 'b';
    return null;
  }

  function renderVideoDuelArea() {
    const duel = activeVideoRoom?.duel;
    const wLabel = document.getElementById('videoDuelWhiteLabel');
    const bLabel = document.getElementById('videoDuelBlackLabel');
    const wClock = document.getElementById('videoDuelWhiteClock');
    const bClock = document.getElementById('videoDuelBlackClock');
    const vLabel = document.getElementById('videoDuelVariantLabel');
    const resignBtn = document.getElementById('btnVideoDuelResign');
    const statusEl = document.getElementById('videoDuelStatus');

    if (!duel || !vidDuelEngine) {
      if (wLabel) wLabel.textContent = 'Trắng: Chờ ghép';
      if (bLabel) bLabel.textContent = 'Đen: Chờ ghép';
      if (vLabel) vLabel.textContent = ChessVariants.VARIANT_META[document.getElementById('videoRoomVariantSelect')?.value || 'standard']?.short || 'Cổ điển';
      if (resignBtn) resignBtn.style.display = 'none';
      const emptyEng = new ChessVariants.VariantChess('standard');
      renderChessBoardTo('videoDuelBoardContainer', emptyEng.fen(), { flipped: false, engine: emptyEng, idPrefix: 'vdsq_' });
      renderCrazyhousePockets(null, 'videoDuelPocketTop', 'videoDuelPocketBottom', false, null, null, null);
      return;
    }

    const myColor = getVideoDuelMyColor();
    const flipped = myColor === 'b';
    const vMeta = ChessVariants.VARIANT_META[vidDuelEngine.variant] || ChessVariants.VARIANT_META.standard;

    wLabel.textContent = `Trắng: ${duel.white.username}`;
    bLabel.textContent = `Đen: ${duel.black.username}`;
    wClock.textContent = formatClockDisplay(duel.whiteTime);
    bClock.textContent = formatClockDisplay(duel.blackTime);
    vLabel.textContent = vidDuelEngine.variant === 'threecheck'
      ? `${vMeta.short} (${vidDuelEngine.checksGiven.w}/3 - ${vidDuelEngine.checksGiven.b}/3)`
      : vMeta.short;
    resignBtn.style.display = myColor && !duel.ended ? 'inline-flex' : 'none';

    const turnName = vidDuelEngine.turn() === 'w' ? duel.white.username : duel.black.username;
    statusEl.className = 'learn-feedback';
    const duckTip = vidDuelEngine.variant === 'duck' && vidDuelEngine.duckPhase === 'place_duck'
      ? ' · BƯỚC 2: Bấm ô trống để đặt Con Vịt!'
      : '';
    statusEl.textContent = duel.ended
      ? 'Trận đấu camera đã kết thúc — nhấn "Bắt đầu Đấu Camera" để đấu ván mới!'
      : `Lượt đi của ${turnName} (${vidDuelEngine.turn() === 'w' ? 'Trắng' : 'Đen'})${vidDuelEngine.hasMandatoryCapture() ? ' · BẮT BUỘC ĂN QUÂN!' : ''}${duckTip}`;

    renderChessBoardTo('videoDuelBoardContainer', vidDuelEngine.fen(), {
      flipped,
      selectedSq: vidDuelSelectedSq,
      selectedDrop: vidDuelSelectedDrop,
      lastMove: vidDuelLastMove,
      moveFx: vidDuelMoveFx,
      engine: vidDuelEngine,
      onSquareClickHandler: onVideoDuelSquareClick,
      idPrefix: 'vdsq_'
    });

    const canDropColor = myColor && !duel.ended && vidDuelEngine.turn() === myColor ? myColor : null;
    renderCrazyhousePockets(
      vidDuelEngine,
      'videoDuelPocketTop',
      'videoDuelPocketBottom',
      flipped,
      canDropColor,
      vidDuelSelectedDrop,
      (pieceType) => {
        vidDuelSelectedSq = null;
        vidDuelSelectedDrop = pieceType;
        renderVideoDuelArea();
      }
    );
  }

  async function onVideoDuelSquareClick(sqName) {
    if (!activeVideoRoom?.duel || activeVideoRoom.duel.ended || !vidDuelEngine) return;
    const myColor = getVideoDuelMyColor();
    if (!myColor || vidDuelEngine.turn() !== myColor) return;

    if (vidDuelEngine.variant === 'duck' && vidDuelEngine.duckPhase === 'place_duck') {
      if (vidDuelEngine.legalDuckSquares().includes(sqName)) {
        socket.emit('video_duel_move', { videoRoomId: activeVideoRoom.id, placeDuck: sqName });
      } else {
        showToast('Duck Chess: Bấm vào một ô trống để đặt Con Vịt!', 'info');
      }
      return;
    }

    if (vidDuelSelectedDrop && vidDuelEngine.variant === 'crazyhouse') {
      const dropPiece = vidDuelSelectedDrop;
      const legal = vidDuelEngine.legalDrops(dropPiece);
      vidDuelSelectedDrop = null;
      if (legal.some((d) => d.to === sqName)) {
        socket.emit('video_duel_move', { videoRoomId: activeVideoRoom.id, drop: dropPiece, to: sqName });
      }
      renderVideoDuelArea();
      return;
    }

    if (!vidDuelSelectedSq) {
      const p = vidDuelEngine.get(sqName);
      if (p && p.color === myColor) {
        vidDuelSelectedSq = sqName;
        renderVideoDuelArea();
      }
      return;
    }

    if (vidDuelSelectedSq === sqName) {
      vidDuelSelectedSq = null;
      renderVideoDuelArea();
      return;
    }

    const clicked = vidDuelEngine.get(sqName);
    if (clicked && clicked.color === myColor) {
      vidDuelSelectedSq = sqName;
      renderVideoDuelArea();
      return;
    }

    const fromSq = vidDuelSelectedSq;
    const toSq = sqName;
    vidDuelSelectedSq = null;

    const legalMoves = vidDuelEngine.moves({ square: fromSq }).filter((m) => m.to === toSq);
    if (!legalMoves.length) {
      if (vidDuelEngine.variant === 'antichess' && vidDuelEngine.hasMandatoryCapture()) {
        showToast('Antichess: Bắt buộc phải ăn quân!', 'error');
      }
      renderVideoDuelArea();
      return;
    }

    let promotion = 'q';
    if (legalMoves.some((m) => m.promotion)) {
      promotion = await pickPromotionPiece(myColor, vidDuelEngine.variant === 'antichess');
    }

    socket.emit('video_duel_move', {
      videoRoomId: activeVideoRoom.id,
      from: fromSq,
      to: toSq,
      promotion
    });
    renderVideoDuelArea();
  }

  // ==================== BUTTON BINDINGS & PUBLIC HOOKS ====================

  window.joinVideoRoom = async (videoRoomId) => {
    await ensureLocalCameraMic();
    socket.emit('video_room_join', { videoRoomId });
  };

  window.inviteUserToVideoDuel = async (targetId, targetName) => {
    switchMainView('video');
    if (!activeVideoRoom) {
      await ensureLocalCameraMic();
      socket.emit('video_room_create', {
        title: `Đấu Camera cùng ${targetName}`,
        mode: 'duel',
        variant: document.getElementById('videoRoomVariantSelect')?.value || 'standard'
      });
      // Send invite once room is created
      const onceHandler = (roomState) => {
        socket.emit('video_invite_friend', { targetId, videoRoomId: roomState.id });
        socket.off('video_room_joined', onceHandler);
      };
      socket.on('video_room_joined', onceHandler);
    } else {
      socket.emit('video_invite_friend', { targetId, videoRoomId: activeVideoRoom.id });
    }
  };

  window.onEnterVideoView = () => {
    initVideoPuzzleDropdown();
    renderVideoDuelArea();
    renderVideoPuzzleBoard();
  };

  window.cleanupVideoStudioOnLogout = () => {
    leaveCurrentVideoRoom(true);
  };

  function leaveCurrentVideoRoom(silent = false) {
    if (activeVideoRoom) {
      socket.emit('video_room_leave');
    }
    stopScreenShare();
    if (localCamStream) {
      localCamStream.getTracks().forEach((t) => t.stop());
      localCamStream = null;
    }
    closeAllPeers();
    activeVideoRoom = null;
    vidDuelEngine = null;

    document.getElementById('activeVideoRoomTitle').textContent = 'Phòng Học Video & Đấu Trực Tiếp Camera';
    document.getElementById('activeVideoRoomMeta').textContent = 'Bật Camera/Mic hoặc tạo phòng để gọi 2 chiều, chia sẻ màn hình và đấu cờ trực tiếp';
    document.getElementById('btnCopyVideoCode').style.display = 'none';
    document.getElementById('btnLeaveVideoRoom').style.display = 'none';
    document.getElementById('videoParticipantsList').innerHTML = '<p class="empty-state">Chưa tham gia phòng Video nào.</p>';
    document.getElementById('videoParticipantCount').textContent = '0 người';
    document.getElementById('videoChatMessages').innerHTML = '';
    updateLocalMediaUI();
    renderVideoDuelArea();
    if (!silent) showToast('Đã rời phòng gọi Video.', 'info');
  }

  document.getElementById('btnCreateVideoRoom').onclick = async () => {
    await ensureLocalCameraMic();
    socket.emit('video_room_create', {
      title: document.getElementById('videoRoomTitleInput').value.trim(),
      mode: document.getElementById('videoRoomModeSelect').value,
      variant: document.getElementById('videoRoomVariantSelect').value
    });
  };

  document.getElementById('btnJoinVideoByCode').onclick = () => {
    const code = document.getElementById('videoRoomJoinCodeInput').value.trim();
    if (!code) return showToast('Vui lòng nhập mã phòng Video (VD: VID-1234).', 'error');
    window.joinVideoRoom(code);
  };

  document.getElementById('btnToggleCam').onclick = toggleCamera;
  document.getElementById('btnToggleMic').onclick = toggleMic;
  document.getElementById('btnShareScreen').onclick = toggleScreenShare;
  document.getElementById('btnLeaveVideoRoom').onclick = () => leaveCurrentVideoRoom(false);

  document.getElementById('btnCopyVideoCode').onclick = async () => {
    if (!activeVideoRoom) return;
    try {
      await navigator.clipboard.writeText(activeVideoRoom.id);
      showToast(`Đã sao chép mã phòng ${activeVideoRoom.id}!`, 'success');
    } catch {
      showToast(`Mã phòng của bạn là: ${activeVideoRoom.id}`, 'info');
    }
  };

  document.getElementById('btnVideoTabDuel').onclick = () => switchVideoChessTab('duel');
  document.getElementById('btnVideoTabPuzzles').onclick = () => switchVideoChessTab('puzzles');

  document.getElementById('btnStartVideoDuel').onclick = () => {
    if (!activeVideoRoom) {
      showToast('Hãy tạo hoặc tham gia một phòng Video trước!', 'error');
      return;
    }
    switchVideoChessTab('duel');
    socket.emit('video_duel_start', {
      videoRoomId: activeVideoRoom.id,
      variant: document.getElementById('videoRoomVariantSelect').value || 'standard',
      baseSeconds: 300,
      incrementSeconds: 3
    });
  };

  document.getElementById('btnVideoDuelResign').onclick = () => {
    if (!activeVideoRoom?.duel || activeVideoRoom.duel.ended) return;
    openConfirmModal(
      'Đầu hàng trận đấu Camera',
      'Bạn chắc chắn muốn đầu hàng trận đấu trực tiếp trên camera?',
      () => {
        socket.emit('video_duel_resign', { videoRoomId: activeVideoRoom.id });
      },
      'Đầu hàng',
      'Tiếp tục'
    );
  };

  function sendVideoMeetingChat() {
    const input = document.getElementById('videoChatInput');
    const text = input.value.trim();
    if (!text) return;
    if (!activeVideoRoom) {
      showToast('Hãy tham gia một phòng Video để chat trong cuộc họp!', 'error');
      return;
    }
    socket.emit('video_chat_send', { videoRoomId: activeVideoRoom.id, text });
    input.value = '';
  }

  document.getElementById('btnSendVideoChat').onclick = sendVideoMeetingChat;
  document.getElementById('videoChatInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendVideoMeetingChat();
  });

  document.getElementById('btnVideoPuzzleHint').onclick = () => {
    const p = ChessLearnData.PUZZLES[vidPuzzleIndex];
    const expected = p.solution[vidPuzzleStepIdx];
    if (expected) {
      vidPuzzleHintSquares = [expected.slice(0, 2)];
      renderVideoPuzzleBoard();
    }
    document.getElementById('videoPuzzleFeedback').textContent = `Gợi ý: ${p.hint}`;
  };

  document.getElementById('btnVideoPuzzleReset').onclick = () => loadVideoPuzzleLocal(vidPuzzleIndex, true);
  document.getElementById('btnVideoPuzzleNext').onclick = () => loadVideoPuzzleLocal(vidPuzzleIndex + 1, true);

  initVideoPuzzleDropdown();
})();
