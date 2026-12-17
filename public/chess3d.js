/* Interactive Rotatable & Playable 3D Chess Engine (Three.js)
 * - Full 360-degree damped Orbit Rotation (Mouse/Touch Drag) + Wheel Zoom + Presets
 * - Direct Click-to-Move Raycasting (distinguishes drag vs click < 6px)
 * - Multi-part sculpted Staunton 3D pieces + 3D Rubber Duck for Duck Chess
 * - Visual legal move markers, selected piece hover lift, check halo, KOTH hill & Atomic shockwave
 */
(function (global) {
  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const HILL_SET = new Set(['d4', 'e4', 'd5', 'e5']);

  const BOARD_PALETTES = {
    ocean: { light: 0xdbeafe, dark: 0x1d4ed8, frame: 0x0b172c, rim: 0x38bdf8, bgLiquid: 0x071326, bg98: 0x008080 },
    wood: { light: 0xf3dfc1, dark: 0x8b5a2b, frame: 0x3b2314, rim: 0xd9a066, bgLiquid: 0x1a120b, bg98: 0x008080 },
    emerald: { light: 0xe2f5ea, dark: 0x1e6b45, frame: 0x0d2b1c, rim: 0x34d399, bgLiquid: 0x071a12, bg98: 0x008080 }
  };

  let container = null;
  let scene = null;
  let camera = null;
  let renderer = null;
  let squareGroup = null;
  let piecesGroup = null;
  let markersGroup = null;
  let fxGroup = null;
  let boardFrameMesh = null;
  let boardRimMesh = null;
  let onSquareClickCb = null;
  let initialized = false;
  let animFrameId = null;

  const squareMeshes = new Map(); // 'e4' -> Mesh
  const squareBaseColors = new Map();
  const pieceGroups = new Map(); // 'e4' -> Group
  const activeExplosions = [];

  // Orbit camera spherical state with smooth exponential damping
  let targetYaw = 0;       // radians around Y (0 = White bottom, Math.PI = Black bottom)
  let currentYaw = 0;
  let targetPitch = 0.78;  // polar angle from vertical (0.18..1.32)
  let currentPitch = 0.78;
  let targetDist = 11.4;
  let currentDist = 11.4;

  let isDragging = false;
  let pointerDownX = 0;
  let pointerDownY = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let movedDistance = 0;

  let currentBoardTheme = 'ocean';
  let currentPieceTheme = 'staunton';
  let currentUiTheme = 'liquid';
  let lastSyncPayload = null;
  let hoveredSquare = null;

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function detectSoftwareGl() {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return false;
    }
  }

  function sqToWorld(sq) {
    const c = FILES.indexOf(sq[0]);
    const r = 8 - Number(sq[1]);
    return { x: c - 3.5, z: r - 3.5 };
  }

  function buildPieceMaterial(color) {
    const t = window.ChessPieces?.getThemeConfig(currentPieceTheme) || {
      mesh3d: { wColor: 0xf8fafc, wRough: 0.25, wMetal: 0.08, bColor: 0x1e293b, bRough: 0.28, bMetal: 0.16 }
    };
    const m = t.mesh3d || { wColor: 0xf8fafc, wRough: 0.25, wMetal: 0.08, bColor: 0x1e293b, bRough: 0.28, bMetal: 0.16 };
    if (color === 'w') {
      return new THREE.MeshStandardMaterial({
        color: m.wColor,
        roughness: m.wRough,
        metalness: m.wMetal
      });
    }
    return new THREE.MeshStandardMaterial({
      color: m.bColor,
      roughness: m.bRough,
      metalness: m.bMetal
    });
  }

  function buildAccentMaterial(color) {
    const isRoyal = currentPieceTheme === 'royal_gold';
    const isGlass = currentPieceTheme === 'neon_glass';
    const hex = isRoyal
      ? (color === 'w' ? 0xd97706 : 0xfbbf24)
      : isGlass
        ? (color === 'w' ? 0x38bdf8 : 0xc084fc)
        : (color === 'w' ? 0xcbd5e1 : 0x64748b);
    return new THREE.MeshStandardMaterial({ color: hex, roughness: 0.25, metalness: 0.55 });
  }

  function create3DChessPiece(type, color) {
    const group = new THREE.Group();
    const tp = String(type || 'p').toLowerCase();

    if (tp === 'duck') {
      const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.28, metalness: 0.08 });
      const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35, metalness: 0.05 });
      const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.1 });

      const body = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 14), yellowMat);
      body.scale.set(1.15, 0.78, 0.92);
      body.position.set(0, 0.24, 0);
      body.castShadow = true;
      group.add(body);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), yellowMat);
      head.position.set(0.16, 0.46, 0);
      head.castShadow = true;
      group.add(head);

      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 12), orangeMat);
      beak.rotation.z = -Math.PI / 2;
      beak.position.set(0.36, 0.44, 0);
      group.add(beak);

      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 10), yellowMat);
      tail.rotation.z = 0.9;
      tail.position.set(-0.28, 0.34, 0);
      group.add(tail);

      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMat);
      eyeL.position.set(0.24, 0.52, 0.13);
      const eyeR = eyeL.clone();
      eyeR.position.z = -0.13;
      group.add(eyeL, eyeR);

      return group;
    }

    const mat = buildPieceMaterial(color);
    const accent = buildAccentMaterial(color);

    // Base plinth (all pieces share a weighted Staunton base)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.37, 0.12, 20), mat);
    base.position.y = 0.06;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.025, 8, 20), accent);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.y = 0.13;
    group.add(baseRing);

    if (tp === 'p') {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.24, 0.34, 16), mat);
      stem.position.y = 0.29;
      stem.castShadow = true;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.05, 16), accent);
      collar.position.y = 0.46;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 14), mat);
      head.position.y = 0.60;
      head.castShadow = true;
      group.add(stem, collar, head);
    } else if (tp === 'r') {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.26, 0.56, 18), mat);
      tower.position.y = 0.40;
      tower.castShadow = true;
      const topRim = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.23, 0.12, 18), mat);
      topRim.position.y = 0.72;
      group.add(tower, topRim);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.09), accent);
        merlon.position.set(Math.cos(ang) * 0.2, 0.82, Math.sin(ang) * 0.2);
        merlon.rotation.y = -ang;
        group.add(merlon);
      }
    } else if (tp === 'n') {
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.25, 0.42, 16), mat);
      neck.position.set(0, 0.33, 0.03);
      neck.rotation.x = -0.18;
      neck.castShadow = true;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.38), mat);
      head.position.set(0, 0.62, color === 'w' ? -0.07 : 0.07);
      head.rotation.x = color === 'w' ? 0.26 : -0.26;
      head.castShadow = true;
      const mane = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.14), accent);
      mane.position.set(0, 0.58, color === 'w' ? 0.12 : -0.12);
      const earL = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 8), mat);
      earL.position.set(-0.07, 0.80, color === 'w' ? 0.02 : -0.02);
      const earR = earL.clone();
      earR.position.x = 0.07;
      group.add(neck, head, mane, earL, earR);
    } else if (tp === 'b') {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.25, 0.56, 18), mat);
      body.position.y = 0.40;
      body.castShadow = true;
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.03, 8, 18), accent);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 0.66;
      const miter = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 14), mat);
      miter.scale.set(0.95, 1.38, 0.95);
      miter.position.y = 0.82;
      miter.castShadow = true;
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), accent);
      finial.position.y = 1.08;
      group.add(body, collar, miter, finial);
    } else if (tp === 'q') {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.27, 0.68, 20), mat);
      body.position.y = 0.46;
      body.castShadow = true;
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.035, 8, 20), accent);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 0.80;
      const coronet = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.16, 0.16, 18), mat);
      coronet.position.y = 0.92;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), accent);
      orb.position.y = 1.07;
      group.add(body, collar, coronet, orb);
    } else if (tp === 'k') {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.29, 0.78, 20), mat);
      body.position.y = 0.51;
      body.castShadow = true;
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.038, 8, 20), accent);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 0.90;
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.16, 18), mat);
      crown.position.y = 1.02;
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.06), accent);
      crossV.position.y = 1.21;
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.06), accent);
      crossH.position.y = 1.24;
      group.add(body, collar, crown, crossV, crossH);
    }

    return group;
  }

  function applyBoardPalette() {
    if (!scene) return;
    const pal = BOARD_PALETTES[currentBoardTheme] || BOARD_PALETTES.ocean;
    scene.background = new THREE.Color(currentUiTheme === 'win98' ? pal.bg98 : pal.bgLiquid);
    if (boardFrameMesh) boardFrameMesh.material.color.setHex(pal.frame);
    if (boardRimMesh) boardRimMesh.material.color.setHex(pal.rim);

    squareMeshes.forEach((mesh, sq) => {
      const c = FILES.indexOf(sq[0]);
      const r = 8 - Number(sq[1]);
      const hex = (r + c) % 2 === 0 ? pal.light : pal.dark;
      squareBaseColors.set(sq, hex);
      mesh.material.color.setHex(hex);
    });
  }

  function updateCameraTransform(dt) {
    if (!camera) return;
    const factor = 1 - Math.exp(-10 * Math.min(dt, 0.1));
    currentYaw += (targetYaw - currentYaw) * factor;
    currentPitch += (targetPitch - currentPitch) * factor;
    currentDist += (targetDist - currentDist) * factor;

    const sinP = Math.sin(currentPitch);
    camera.position.set(
      Math.sin(currentYaw) * sinP * currentDist,
      Math.cos(currentPitch) * currentDist,
      Math.cos(currentYaw) * sinP * currentDist
    );
    camera.lookAt(0, 0.15, 0);
  }

  function init(containerId, onSquareClick) {
    container = document.getElementById(containerId);
    if (!container || typeof THREE === 'undefined') return false;
    onSquareClickCb = onSquareClick;

    if (initialized) {
      resize();
      return true;
    }

    const isSoftGl = detectSoftwareGl();
    const w = container.clientWidth || 500;
    const h = container.clientHeight || 500;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    renderer = new THREE.WebGLRenderer({ antialias: !isSoftGl, powerPreference: 'high-performance' });
    renderer.setSize(w, h);
    renderer.setPixelRatio(isSoftGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Balanced 3-point warm/cool studio lighting
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.05);
    keyLight.position.set(6, 12, 8);
    if (!isSoftGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.camera.left = -6;
      keyLight.shadow.camera.right = 6;
      keyLight.shadow.camera.top = 6;
      keyLight.shadow.camera.bottom = -6;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.45);
    rimLight.position.set(-7, 6, -7);
    scene.add(rimLight);

    // Sculpted board frame & rim
    boardFrameMesh = new THREE.Mesh(
      new THREE.BoxGeometry(8.9, 0.42, 8.9),
      new THREE.MeshStandardMaterial({ color: 0x0b172c, roughness: 0.4, metalness: 0.25 })
    );
    boardFrameMesh.position.y = -0.24;
    boardFrameMesh.receiveShadow = true;
    scene.add(boardFrameMesh);

    boardRimMesh = new THREE.Mesh(
      new THREE.BoxGeometry(9.02, 0.08, 9.02),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25, metalness: 0.6 })
    );
    boardRimMesh.position.y = -0.05;
    scene.add(boardRimMesh);

    // Squares
    squareGroup = new THREE.Group();
    scene.add(squareGroup);
    const sqGeo = new THREE.BoxGeometry(1, 0.14, 1);
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sq = FILES[c] + (8 - r);
        const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.08 });
        const mesh = new THREE.Mesh(sqGeo, mat);
        mesh.position.set(c - 3.5, -0.07, r - 3.5);
        mesh.receiveShadow = true;
        mesh.userData.square = sq;
        squareGroup.add(mesh);
        squareMeshes.set(sq, mesh);
      }
    }

    piecesGroup = new THREE.Group();
    markersGroup = new THREE.Group();
    fxGroup = new THREE.Group();
    scene.add(piecesGroup, markersGroup, fxGroup);

    applyBoardPalette();
    bindPointerControls(renderer.domElement);

    initialized = true;
    let lastTs = performance.now();
    const tick = (now) => {
      animFrameId = requestAnimationFrame(tick);
      if (!container || container.style.display === 'none') return;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      updateCameraTransform(dt);

      // Gentle hover lift on selected piece
      if (lastSyncPayload?.selectedSq) {
        const pg = pieceGroups.get(lastSyncPayload.selectedSq);
        if (pg) {
          pg.position.y = 0.18 + Math.sin(now * 0.006) * 0.05;
        }
      }

      // Animate Atomic explosion shockwave rings
      for (let i = activeExplosions.length - 1; i >= 0; i--) {
        const ex = activeExplosions[i];
        ex.age += dt;
        const p = ex.age / 0.65;
        if (p >= 1) {
          fxGroup.remove(ex.mesh);
          ex.mesh.geometry.dispose();
          ex.mesh.material.dispose();
          activeExplosions.splice(i, 1);
        } else {
          const s = 0.4 + p * 2.2;
          ex.mesh.scale.set(s, s, s);
          ex.mesh.material.opacity = 1 - p;
        }
      }

      renderer.render(scene, camera);
    };
    animFrameId = requestAnimationFrame(tick);
    return true;
  }

  function getSquareUnderPointer(clientX, clientY) {
    if (!renderer || !camera) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);

    // Check pieces first (walk parent chain for userData.square), then squares
    const pieceHits = raycaster.intersectObjects(piecesGroup.children, true);
    if (pieceHits.length > 0) {
      let obj = pieceHits[0].object;
      while (obj && !obj.userData.square) obj = obj.parent;
      if (obj?.userData?.square) return obj.userData.square;
    }

    const sqHits = raycaster.intersectObjects(squareGroup.children, false);
    if (sqHits.length > 0 && sqHits[0].object.userData.square) {
      return sqHits[0].object.userData.square;
    }
    return null;
  }

  function bindPointerControls(canvas) {
    canvas.style.cursor = 'grab';
    canvas.style.touchAction = 'none';

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      isDragging = true;
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      movedDistance = 0;
      canvas.setPointerCapture?.(e.pointerId);
      canvas.style.cursor = 'grabbing';
    });

    canvas.addEventListener('pointermove', (e) => {
      if (isDragging) {
        const dx = e.clientX - lastPointerX;
        const dy = e.clientY - lastPointerY;
        movedDistance += Math.hypot(dx, dy);
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;

        targetYaw -= dx * 0.0085;
        targetPitch = Math.max(0.22, Math.min(1.32, targetPitch - dy * 0.007));
      } else {
        const sq = getSquareUnderPointer(e.clientX, e.clientY);
        if (sq !== hoveredSquare) {
          hoveredSquare = sq;
          canvas.style.cursor = sq ? 'pointer' : 'grab';
        }
      }
    });

    const handleRelease = (e) => {
      if (!isDragging) return;
      isDragging = false;
      canvas.style.cursor = 'grab';
      const totalMove = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (totalMove < 7 && movedDistance < 10) {
        const sq = getSquareUnderPointer(e.clientX, e.clientY);
        if (sq && typeof onSquareClickCb === 'function') {
          onSquareClickCb(sq);
        }
      }
    };

    canvas.addEventListener('pointerup', handleRelease);
    canvas.addEventListener('pointercancel', () => { isDragging = false; canvas.style.cursor = 'grab'; });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      targetDist = Math.max(6.8, Math.min(18.5, targetDist + e.deltaY * 0.008));
    }, { passive: false });
  }

  function clearGroup(grp) {
    while (grp.children.length > 0) {
      grp.remove(grp.children[0]);
    }
  }

  function sync(engine, state = {}) {
    if (!initialized || !engine) return;
    lastSyncPayload = state;
    const {
      selectedSq = null,
      selectedDrop = null,
      lastMove = null,
      flipped = false
    } = state;

    // Reset square tints
    squareMeshes.forEach((mesh, sq) => {
      const baseHex = squareBaseColors.get(sq) ?? 0xffffff;
      mesh.material.color.setHex(baseHex);
      mesh.material.emissive.setHex(0x000000);
      mesh.material.emissiveIntensity = 0;

      if (engine.variant === 'koth' && HILL_SET.has(sq)) {
        mesh.material.emissive.setHex(0xf59e0b);
        mesh.material.emissiveIntensity = 0.25;
      }
      if (lastMove && (lastMove.from === sq || lastMove.to === sq)) {
        mesh.material.emissive.setHex(0xeab308);
        mesh.material.emissiveIntensity = 0.35;
      }
      if (selectedSq === sq) {
        mesh.material.emissive.setHex(0x38bdf8);
        mesh.material.emissiveIntensity = 0.55;
      }
    });

    // Highlight checked King
    if (typeof engine.inCheck === 'function' && engine.inCheck()) {
      const board = engine.board();
      const turn = engine.turn();
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          if (p && p.type === 'k' && p.color === turn) {
            const kSq = FILES[c] + (8 - r);
            const km = squareMeshes.get(kSq);
            if (km) {
              km.material.emissive.setHex(0xef4444);
              km.material.emissiveIntensity = 0.72;
            }
          }
        }
      }
    }

    // Rebuild 3D pieces + Rubber Duck
    clearGroup(piecesGroup);
    pieceGroups.clear();
    const board = engine.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (!p) continue;
        const sq = FILES[c] + (8 - r);
        const meshGroup = create3DChessPiece(p.type, p.color);
        meshGroup.position.set(c - 3.5, 0, r - 3.5);
        meshGroup.userData.square = sq;
        piecesGroup.add(meshGroup);
        pieceGroups.set(sq, meshGroup);
      }
    }

    if (engine.variant === 'duck' && engine.duckSquare) {
      const { x, z } = sqToWorld(engine.duckSquare);
      const duckMesh = create3DChessPiece('duck', 'w');
      duckMesh.position.set(x, 0, z);
      duckMesh.userData.square = engine.duckSquare;
      piecesGroup.add(duckMesh);
      pieceGroups.set(engine.duckSquare, duckMesh);
    }

    // Rebuild legal move / drop / duck-placement target markers
    clearGroup(markersGroup);
    const legalTargets = new Map();
    if (engine.variant === 'duck' && engine.duckPhase === 'place_duck') {
      engine.legalDuckSquares().forEach((sq) => legalTargets.set(sq, 'duck'));
    } else if (selectedDrop && engine.variant === 'crazyhouse') {
      engine.legalDrops(selectedDrop).forEach((d) => legalTargets.set(d.to, 'drop'));
    } else if (selectedSq) {
      engine.moves({ square: selectedSq, verbose: true }).forEach((m) => {
        legalTargets.set(m.to, m.captured ? 'capture' : 'move');
      });
    }

    legalTargets.forEach((kind, sq) => {
      const { x, z } = sqToWorld(sq);
      let marker;
      if (kind === 'capture') {
        marker = new THREE.Mesh(
          new THREE.RingGeometry(0.32, 0.44, 24),
          new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
        );
      } else if (kind === 'duck') {
        marker = new THREE.Mesh(
          new THREE.CircleGeometry(0.16, 18),
          new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
        );
      } else {
        marker = new THREE.Mesh(
          new THREE.CircleGeometry(0.18, 20),
          new THREE.MeshBasicMaterial({ color: 0x34d399, side: THREE.DoubleSide, transparent: true, opacity: 0.88 })
        );
      }
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(x, 0.025, z);
      markersGroup.add(marker);
    });

    // If first sync or flip requested explicitly via setCameraPreset
    if (state.snapFlip) {
      targetYaw = flipped ? Math.PI : 0;
    }
  }

  function triggerExplosion(squares = []) {
    if (!initialized || !fxGroup || !Array.isArray(squares)) return;
    squares.forEach((sq) => {
      const { x, z } = sqToWorld(sq);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.18, 0.42, 24),
        new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.12, z);
      fxGroup.add(ring);
      activeExplosions.push({ mesh: ring, age: 0 });
    });
  }

  function setCameraPreset(preset) {
    if (preset === 'white') {
      targetYaw = 0;
      targetPitch = 0.78;
      targetDist = 11.4;
    } else if (preset === 'black') {
      targetYaw = Math.PI;
      targetPitch = 0.78;
      targetDist = 11.4;
    } else if (preset === 'top') {
      targetPitch = 0.24;
      targetDist = 12.2;
    } else if (preset === 'side') {
      targetYaw = Math.PI / 2;
      targetPitch = 0.82;
      targetDist = 11.8;
    }
  }

  function setThemes(boardTheme, pieceTheme, uiTheme) {
    if (boardTheme) currentBoardTheme = boardTheme;
    if (pieceTheme) currentPieceTheme = pieceTheme;
    if (uiTheme) currentUiTheme = uiTheme;
    if (initialized) {
      applyBoardPalette();
    }
  }

  function resize() {
    if (!initialized || !container || !renderer || !camera) return;
    const w = container.clientWidth || 500;
    const h = container.clientHeight || 500;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  global.Chess3D = {
    init,
    sync,
    triggerExplosion,
    setCameraPreset,
    setThemes,
    resize,
    isInitialized: () => initialized
  };
})(typeof window !== 'undefined' ? window : globalThis);
