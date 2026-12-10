(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const hud = document.getElementById("hud");
  const heightEl = document.getElementById("height");
  const stabilityFill = document.getElementById("stability-fill");
  const panel = document.getElementById("panel");
  const message = document.getElementById("message");
  const primaryButton = document.getElementById("primary-button");
  const secondaryButton = document.getElementById("secondary-button");
  const tiltView = document.getElementById("tilt-view");
  const tiltDot = document.getElementById("tilt-dot");
  const sensitivityRow = document.getElementById("sensitivity-row");
  const sensitivityInput = document.getElementById("sensitivity");
  const sensitivityValue = document.getElementById("sensitivity-value");

  const TAU = Math.PI * 2;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, t) => a + (b - a) * t;

  let viewW = 0;
  let viewH = 0;
  let dpr = 1;

  const sensor = {
    listening: false,
    hasValue: false,
    beta: 0,
    gamma: 0,
    lastAt: 0,
  };

  const game = {
    state: "permission", // permission | calibration | playing | broken
    centerBeta: null,
    centerGamma: null,
    sensitivity: Number(sensitivityInput.value),
    heightCm: 0,
    maxHeightCm: 0,
    elapsed: 0,
    cone: { x: 0, y: 0, vx: 0, vy: 0 },
    lean: { x: 0, y: 0, vx: 0, vy: 0 },
    stress: 0,
    lastAngle: null,
    angleSpeed: 0,
    wobbleSeed: Math.random() * 1000,
    breakAt: 0,
    breakDirection: 1,
    finalScore: 0,
  };

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  window.addEventListener("resize", resize);
  resize();

  function onOrientation(event) {
    if (event.beta == null || event.gamma == null) return;
    sensor.beta = event.beta;
    sensor.gamma = event.gamma;
    sensor.hasValue = true;
    sensor.lastAt = performance.now();

    if (game.state === "calibration") {
      const dx = clamp((sensor.gamma - (game.centerGamma ?? sensor.gamma)) / game.sensitivity, -1, 1);
      const dy = clamp(-(sensor.beta - (game.centerBeta ?? sensor.beta)) / game.sensitivity, -1, 1);
      tiltDot.style.transform = `translate(calc(-50% + ${dx * 48}px), calc(-50% + ${dy * 48}px))`;
    }
  }

  function startListening() {
    if (sensor.listening) return;
    window.addEventListener("deviceorientation", onOrientation, true);
    sensor.listening = true;
  }

  async function requestGyro() {
    primaryButton.disabled = true;
    message.textContent = "ジャイロの許可を確認しています…";

    try {
      const requests = [];
      if (typeof DeviceOrientationEvent !== "undefined" &&
          typeof DeviceOrientationEvent.requestPermission === "function") {
        requests.push(DeviceOrientationEvent.requestPermission());
      }
      if (typeof DeviceMotionEvent !== "undefined" &&
          typeof DeviceMotionEvent.requestPermission === "function") {
        requests.push(DeviceMotionEvent.requestPermission());
      }
      const results = await Promise.all(requests);
      if (results.some((result) => result !== "granted")) {
        throw new Error("permission-denied");
      }
    } catch (error) {
      primaryButton.disabled = false;
      primaryButton.textContent = "もう一度ジャイロを許可する";
      message.textContent = "ジャイロの使用が許可されませんでした。このゲームはジャイロ操作のみなので、許可してから遊んでください。";
      return;
    }

    startListening();
    message.textContent = "ジャイロの値を待っています…";
    const startedAt = performance.now();
    const waitForSensor = () => {
      if (sensor.hasValue) {
        showCalibration();
        return;
      }
      if (performance.now() - startedAt > 5000) {
        primaryButton.disabled = false;
        primaryButton.textContent = "もう一度試す";
        message.textContent = "ジャイロの値が届きませんでした。スマホのブラウザで開いているか確認してください。";
        return;
      }
      requestAnimationFrame(waitForSensor);
    };
    waitForSensor();
  }

  function showCalibration() {
    game.state = "calibration";
    game.centerBeta = sensor.beta;
    game.centerGamma = sensor.gamma;
    panel.hidden = false;
    hud.hidden = true;
    tiltView.hidden = false;
    sensitivityRow.hidden = false;
    secondaryButton.hidden = true;
    primaryButton.disabled = false;
    primaryButton.textContent = "この角度を中心にしてスタート";
    message.textContent = "遊びやすい角度でスマホを持ってください。その角度を中心にして、傾けた分だけコーンが前後左右へ動きます。";
  }

  function resetGame() {
    game.heightCm = 0;
    game.maxHeightCm = 0;
    game.elapsed = 0;
    game.cone = { x: 0, y: 0, vx: 0, vy: 0 };
    game.lean = { x: 0, y: 0, vx: 0, vy: 0 };
    game.stress = 0;
    game.lastAngle = null;
    game.angleSpeed = 0;
    game.wobbleSeed = Math.random() * 1000;
    game.finalScore = 0;
  }

  function startGame() {
    if (!sensor.hasValue) return;
    game.centerBeta = sensor.beta;
    game.centerGamma = sensor.gamma;
    resetGame();
    game.state = "playing";
    panel.hidden = true;
    hud.hidden = false;
    if (navigator.wakeLock) {
      navigator.wakeLock.request("screen").catch(() => {});
    }
  }

  primaryButton.addEventListener("click", () => {
    if (game.state === "permission") {
      requestGyro();
    } else if (game.state === "calibration" || game.state === "broken") {
      startGame();
    }
  });

  secondaryButton.addEventListener("click", () => {
    if (sensor.hasValue) showCalibration();
  });

  sensitivityInput.addEventListener("input", () => {
    game.sensitivity = Number(sensitivityInput.value);
    sensitivityValue.textContent =
      game.sensitivity <= 13 ? "敏感" :
      game.sensitivity >= 24 ? "ゆっくり" : "標準";
  });

  function tiltInput() {
    if (!sensor.hasValue || game.centerBeta == null || game.centerGamma == null) {
      return { x: 0, y: 0 };
    }
    const deadZone = 1.4;
    let dx = sensor.gamma - game.centerGamma;
    let dy = -(sensor.beta - game.centerBeta);
    dx = Math.abs(dx) < deadZone ? 0 : dx - Math.sign(dx) * deadZone;
    dy = Math.abs(dy) < deadZone ? 0 : dy - Math.sign(dy) * deadZone;
    return {
      x: clamp(dx / game.sensitivity, -1, 1),
      y: clamp(dy / game.sensitivity, -1, 1),
    };
  }

  function updatePlaying(dt) {
    game.elapsed += dt;

    // クリームはサーバーから一定量ずつ垂れてくる。
    const dispenseRate = 3.1 + Math.min(game.heightCm / 90, 1.4);
    game.heightCm += dispenseRate * dt;
    game.maxHeightCm = Math.max(game.maxHeightCm, game.heightCm);

    const input = tiltInput();
    const targetX = input.x;
    const targetY = input.y;

    const oldX = game.cone.x;
    const oldY = game.cone.y;
    const follow = 1 - Math.exp(-dt * 7.5);
    game.cone.x = lerp(game.cone.x, targetX, follow);
    game.cone.y = lerp(game.cone.y, targetY, follow);
    game.cone.vx = dt > 0 ? (game.cone.x - oldX) / dt : 0;
    game.cone.vy = dt > 0 ? (game.cone.y - oldY) / dt : 0;

    const radius = Math.hypot(game.cone.x, game.cone.y);
    const angle = Math.atan2(game.cone.y, game.cone.x);
    if (game.lastAngle != null && radius > 0.18) {
      let delta = angle - game.lastAngle;
      while (delta > Math.PI) delta -= TAU;
      while (delta < -Math.PI) delta += TAU;
      const instantSpeed = Math.abs(delta) / Math.max(dt, 0.001);
      game.angleSpeed = lerp(game.angleSpeed, instantSpeed, 1 - Math.exp(-dt * 5));
    } else {
      game.angleSpeed = lerp(game.angleSpeed, 0, 1 - Math.exp(-dt * 3));
    }
    game.lastAngle = angle;

    const heightFactor = clamp(game.heightCm / 110, 0, 1.35);
    const idealRadius = 0.68;
    const radiusError = radius - idealRadius;
    const windingQuality = clamp(1 - Math.abs(radiusError) / 0.55, 0, 1);
    const turningQuality = clamp(game.angleSpeed / 2.4, 0, 1);
    const unevenness = 1 - (windingQuality * 0.65 + turningQuality * 0.35);

    // 高いほど、コーンの急な動きと巻きムラが重心の揺れに変わりやすい。
    const disturbance = 0.18 + heightFactor * 1.25;
    const time = game.elapsed + game.wobbleSeed;
    const wobbleX = Math.sin(time * 1.7) * 0.22 + Math.sin(time * 3.1) * 0.1;
    const wobbleY = Math.cos(time * 1.45) * 0.2 + Math.sin(time * 2.6) * 0.09;

    const spring = lerp(5.2, 1.15, clamp(heightFactor, 0, 1));
    const damping = lerp(2.4, 0.72, clamp(heightFactor, 0, 1));
    const toppling = heightFactor * heightFactor * 2.15;

    const forceX =
      -game.lean.x * spring +
      game.lean.x * toppling -
      game.cone.vx * disturbance * 0.42 +
      game.cone.x * unevenness * disturbance * 0.34 +
      wobbleX * unevenness * disturbance;
    const forceY =
      -game.lean.y * spring +
      game.lean.y * toppling -
      game.cone.vy * disturbance * 0.42 +
      game.cone.y * unevenness * disturbance * 0.34 +
      wobbleY * unevenness * disturbance;

    game.lean.vx += (forceX - game.lean.vx * damping) * dt;
    game.lean.vy += (forceY - game.lean.vy * damping) * dt;
    game.lean.x += game.lean.vx * dt;
    game.lean.y += game.lean.vy * dt;

    const leanAmount = Math.hypot(game.lean.x, game.lean.y);
    const leanSpeed = Math.hypot(game.lean.vx, game.lean.vy);
    const rawStress = leanAmount * (0.72 + heightFactor * 0.72) + leanSpeed * 0.16;
    game.stress = lerp(game.stress, rawStress, 1 - Math.exp(-dt * 8));

    heightEl.textContent = game.heightCm.toFixed(1);
    stabilityFill.style.width = `${clamp(game.stress * 100, 0, 100)}%`;

    if (game.stress >= 1 || leanAmount > 1.25) {
      breakCream();
    }
  }

  function breakCream() {
    game.state = "broken";
    game.breakAt = performance.now();
    game.finalScore = game.maxHeightCm;
    game.breakDirection = game.lean.x >= 0 ? 1 : -1;
    window.setTimeout(() => {
      if (game.state !== "broken") return;
      panel.hidden = false;
      tiltView.hidden = true;
      sensitivityRow.hidden = true;
      secondaryButton.hidden = false;
      primaryButton.disabled = false;
      primaryButton.textContent = "もう一度巻く";
      message.textContent = `折れました。最高到達点は ${game.finalScore.toFixed(1)}cm です。`;
    }, 900);
  }

  function roundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawBackground(centerX, groundY) {
    const gradient = ctx.createLinearGradient(0, 0, 0, viewH);
    gradient.addColorStop(0, "#fff8ec");
    gradient.addColorStop(0.48, "#ffe9c9");
    gradient.addColorStop(1, "#f7c98b");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, viewW, viewH);

    // 斜め上から見た作業台。奥行きが分かる大きな楕円の天板にする。
    ctx.save();
    ctx.shadowColor = "rgba(112,63,20,.22)";
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 18;
    ctx.beginPath();
    ctx.ellipse(centerX, groundY + viewH * 0.075, viewW * 0.58, viewH * 0.19, 0, 0, TAU);
    ctx.fillStyle = "#fff1d6";
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.ellipse(centerX, groundY + viewH * 0.062, viewW * 0.54, viewH * 0.17, 0, 0, TAU);
    ctx.fillStyle = "#ffedcb";
    ctx.fill();
    ctx.strokeStyle = "rgba(217,119,6,.28)";
    ctx.lineWidth = 3;
    ctx.stroke();

    // 天板の奥行きを示す同心楕円
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.ellipse(
        centerX,
        groundY + viewH * 0.062,
        viewW * (0.54 - i * 0.105),
        viewH * (0.17 - i * 0.033),
        0, 0, TAU
      );
      ctx.strokeStyle = "rgba(217,119,6,.13)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawMachine(nozzleX, nozzleY) {
    const machineW = Math.min(viewW * 0.76, 380);
    const machineH = 86;
    const depth = 30;
    const x = nozzleX - machineW / 2;
    const y = Math.max(48, nozzleY - machineH - 42);

    // 機械の上面と側面を描き、奥に置かれた立体物として見せる。
    ctx.save();
    ctx.shadowColor = "rgba(112,63,20,.2)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 12;
    ctx.beginPath();
    ctx.moveTo(x + depth, y - depth * 0.55);
    ctx.lineTo(x + machineW + depth, y - depth * 0.55);
    ctx.lineTo(x + machineW, y);
    ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x + machineW, y);
    ctx.lineTo(x + machineW + depth, y - depth * 0.55);
    ctx.lineTo(x + machineW + depth, y + machineH - depth * 0.55);
    ctx.lineTo(x + machineW, y + machineH);
    ctx.closePath();
    ctx.fillStyle = "#dbe4ee";
    ctx.fill();

    roundedRect(x, y, machineW, machineH, 24);
    ctx.fillStyle = "#f8fafc";
    ctx.fill();
    ctx.restore();

    roundedRect(x + 18, y + 16, machineW - 36, 34, 17);
    ctx.fillStyle = "#fde68a";
    ctx.fill();
    ctx.fillStyle = "#92400e";
    ctx.font = "800 15px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SOFT SERVE", nozzleX, y + 38);

    // ノズルは円筒として描く。
    const nozzleTopY = y + machineH - 2;
    const nozzleGradient = ctx.createLinearGradient(nozzleX - 30, 0, nozzleX + 30, 0);
    nozzleGradient.addColorStop(0, "#94a3b8");
    nozzleGradient.addColorStop(0.42, "#f1f5f9");
    nozzleGradient.addColorStop(1, "#64748b");
    ctx.beginPath();
    ctx.moveTo(nozzleX - 30, nozzleTopY);
    ctx.lineTo(nozzleX + 30, nozzleTopY);
    ctx.lineTo(nozzleX + 17, nozzleY);
    ctx.lineTo(nozzleX - 17, nozzleY);
    ctx.closePath();
    ctx.fillStyle = nozzleGradient;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(nozzleX, nozzleY, 17, 6, 0, 0, TAU);
    ctx.fillStyle = "#475569";
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(nozzleX, nozzleY - 1, 11, 3.5, 0, 0, TAU);
    ctx.fillStyle = "#fffbeb";
    ctx.fill();
  }

  function drawCone(cx, cy, scale, depthScale) {
    const w = 118 * scale * depthScale;
    const h = 118 * scale * depthScale;
    const rimY = 20 * scale * depthScale;

    // コーン本体。上面の開口が見えるよう、口を深い楕円にする。
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(-w / 2, 0);
    ctx.quadraticCurveTo(-w * 0.34, h * 0.58, -7 * scale, h);
    ctx.quadraticCurveTo(0, h + 13 * scale, 7 * scale, h);
    ctx.quadraticCurveTo(w * 0.34, h * 0.58, w / 2, 0);
    ctx.quadraticCurveTo(0, rimY * 1.55, -w / 2, 0);
    ctx.closePath();
    const gradient = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    gradient.addColorStop(0, "#92400e");
    gradient.addColorStop(0.34, "#d97706");
    gradient.addColorStop(0.58, "#fbbf24");
    gradient.addColorStop(1, "#92400e");
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.clip();
    ctx.strokeStyle = "rgba(120,53,15,.45)";
    ctx.lineWidth = Math.max(2, 4 * scale);
    for (let i = -6; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 22 * scale, -10);
      ctx.lineTo(i * 22 * scale + 54 * scale, h + 12);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i * 22 * scale, -10);
      ctx.lineTo(i * 22 * scale - 54 * scale, h + 12);
      ctx.stroke();
    }
    ctx.restore();

    // 開口部と内側
    ctx.beginPath();
    ctx.ellipse(cx, cy, w / 2, rimY, 0, 0, TAU);
    ctx.fillStyle = "#f59e0b";
    ctx.fill();
    ctx.strokeStyle = "#92400e";
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy - 1 * scale, w * 0.42, rimY * 0.72, 0, 0, TAU);
    ctx.fillStyle = "#78350f";
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2 * scale, w * 0.42, rimY * 0.58, 0, 0, Math.PI);
    ctx.strokeStyle = "rgba(255,255,255,.35)";
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.stroke();
  }

  function creamPoint(baseX, baseY, scale, towerPx, t, angle, breakProgress) {
    const curve = t * t;
    let centerX = baseX + game.lean.x * 96 * scale * curve;
    let centerY = baseY - t * towerPx + game.lean.y * 42 * scale * curve;
    if (breakProgress > 0 && t > 0.42) {
      const fall = (t - 0.42) / 0.58;
      centerX += game.breakDirection * breakProgress * breakProgress * 190 * scale * fall;
      centerY += breakProgress * breakProgress * 220 * scale * fall;
    }
    const radius = 62 * scale * lerp(1, 0.3, Math.pow(t, 0.82));
    return {
      x: centerX + Math.cos(angle) * radius,
      // 斜め上視点なので、円周の前後は縦方向へ圧縮して投影する。
      y: centerY + Math.sin(angle) * radius * 0.42,
      centerX,
      centerY,
      radius,
      depth: Math.sin(angle),
    };
  }

  function drawCream(baseX, baseY, scale, towerPx) {
    const breakProgress = game.state === "broken"
      ? clamp((performance.now() - game.breakAt) / 900, 0, 1)
      : 0;
    const turns = clamp(2.2 + game.heightCm / 18, 2.2, 8.5);
    const segments = Math.round(turns * 42);
    const tube = clamp(25 * scale * (1 - game.heightCm / 420), 13 * scale, 25 * scale);

    // まず塔の芯を描き、螺旋チューブの隙間から背景が見えないようにする。
    const coreSteps = 28;
    for (let i = 0; i <= coreSteps; i++) {
      const t = i / coreSteps;
      const p = creamPoint(baseX, baseY, scale, towerPx, t, 0, breakProgress);
      ctx.beginPath();
      ctx.ellipse(p.centerX, p.centerY, p.radius * 0.92, p.radius * 0.42, 0, 0, TAU);
      ctx.fillStyle = i % 2 ? "#fff7d6" : "#ffedb8";
      ctx.fill();
    }

    // 螺旋を短いチューブ片として描く。奥側を先、手前側を後に描くことで巻きの前後関係を出す。
    const pieces = [];
    for (let i = 0; i < segments; i++) {
      const t0 = i / segments;
      const t1 = (i + 1) / segments;
      const a0 = -Math.PI / 2 + t0 * turns * TAU;
      const a1 = -Math.PI / 2 + t1 * turns * TAU;
      const p0 = creamPoint(baseX, baseY, scale, towerPx, t0, a0, breakProgress);
      const p1 = creamPoint(baseX, baseY, scale, towerPx, t1, a1, breakProgress);
      pieces.push({ p0, p1, depth: (p0.depth + p1.depth) / 2, t: t0 });
    }
    pieces.sort((a, b) => a.depth - b.depth);

    for (const piece of pieces) {
      const front = clamp((piece.depth + 1) / 2, 0, 1);
      const width = tube * lerp(0.72, 1.12, front) * lerp(1, 0.62, piece.t);
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = front > 0.62 ? "#fffdf2" : front > 0.35 ? "#fff3c4" : "#f7d98b";
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(piece.p0.x, piece.p0.y);
      ctx.lineTo(piece.p1.x, piece.p1.y);
      ctx.stroke();

      if (front > 0.45) {
        ctx.strokeStyle = "rgba(255,255,255,.88)";
        ctx.lineWidth = Math.max(2, width * 0.28);
        ctx.beginPath();
        ctx.moveTo(piece.p0.x - width * 0.12, piece.p0.y - width * 0.24);
        ctx.lineTo(piece.p1.x - width * 0.12, piece.p1.y - width * 0.24);
        ctx.stroke();
      }
      ctx.restore();
    }

    const topCenter = creamPoint(baseX, baseY, scale, towerPx, 1, 0, breakProgress);
    const topAngle = -Math.PI / 2 + turns * TAU;
    const top = creamPoint(baseX, baseY, scale, towerPx, 1, topAngle, breakProgress);

    if (game.state !== "broken") {
      // 上面が見える先端の巻き
      ctx.beginPath();
      ctx.ellipse(topCenter.centerX, topCenter.centerY - 8 * scale, 25 * scale, 11 * scale, -0.18, 0, TAU);
      ctx.fillStyle = "#fffdf2";
      ctx.fill();
      ctx.strokeStyle = "rgba(217,119,6,.3)";
      ctx.lineWidth = Math.max(1.5, 2 * scale);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(topCenter.centerX - 12 * scale, topCenter.centerY - 8 * scale);
      ctx.quadraticCurveTo(
        topCenter.centerX + 2 * scale,
        topCenter.centerY - 42 * scale,
        topCenter.centerX + 24 * scale,
        topCenter.centerY - 30 * scale
      );
      ctx.quadraticCurveTo(
        topCenter.centerX + 8 * scale,
        topCenter.centerY - 16 * scale,
        topCenter.centerX + 15 * scale,
        topCenter.centerY - 4 * scale
      );
      ctx.closePath();
      ctx.fillStyle = "#fffbeb";
      ctx.fill();
      ctx.stroke();
    }
    return { x: top.x, y: top.y - tube * 0.25 };
  }

  function drawGuide(centerX, centerY, radiusX, radiusY) {
    ctx.save();
    ctx.setLineDash([9, 9]);
    ctx.strokeStyle = "rgba(180,83,9,.55)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "rgba(255,255,255,.55)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(centerX, centerY - 2, radiusX, radiusY, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  function drawShadow(coneX, coneY, scale, towerPx) {
    const shadowX = coneX + 34 * scale + game.lean.x * 54 * scale;
    const shadowY = coneY + 126 * scale;
    ctx.save();
    ctx.fillStyle = "rgba(120,53,15,.2)";
    ctx.beginPath();
    ctx.ellipse(shadowX, shadowY, 82 * scale, 22 * scale, -0.08, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(120,53,15,.13)";
    ctx.beginPath();
    ctx.ellipse(
      shadowX + game.lean.x * towerPx * 0.12,
      shadowY - 8 * scale,
      (58 + towerPx * 0.08) * scale,
      17 * scale,
      -0.08, 0, TAU
    );
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    const centerX = viewW / 2;
    const nozzleY = Math.max(188, viewH * 0.255);
    const guideY = viewH * 0.735;
    const radiusX = Math.min(viewW * 0.32, 158);
    const radiusY = Math.min(viewH * 0.075, 62);

    drawBackground(centerX, guideY);
    drawGuide(centerX, guideY, radiusX * 0.68, radiusY * 0.68);
    drawMachine(centerX, nozzleY);

    const heightScale = clamp(1 - game.heightCm / 280, 0.52, 1);
    const depthScale = lerp(0.88, 1.13, clamp((game.cone.y + 1) / 2, 0, 1));
    const scale = Math.min(viewW / 430, 1.08) * heightScale;
    const coneX = centerX + game.cone.x * radiusX;
    const coneY = guideY + game.cone.y * radiusY;
    const towerPx = clamp(42 + game.heightCm * 2.05 * heightScale, 42, viewH * 0.43);
    const creamBaseY = coneY - 4 * scale;

    drawShadow(coneX, coneY, scale * depthScale, towerPx);
    // 奥側のコーン口を先に描き、クリームの根元で自然に隠れるようにする。
    drawCone(coneX, coneY, scale, depthScale);
    const top = drawCream(coneX, creamBaseY, scale * depthScale, towerPx);

    if (game.state === "playing" || game.state === "calibration") {
      ctx.save();
      ctx.strokeStyle = "#fffbeb";
      ctx.lineWidth = Math.max(14, 21 * scale);
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(217,119,6,.28)";
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(centerX, nozzleY + 3);
      ctx.quadraticCurveTo(
        centerX + Math.sin(performance.now() / 180) * 4,
        (nozzleY + top.y) / 2,
        top.x,
        top.y
      );
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.9)";
      ctx.lineWidth = Math.max(4, 6 * scale);
      ctx.beginPath();
      ctx.moveTo(centerX - 5 * scale, nozzleY + 5);
      ctx.quadraticCurveTo(centerX - 5 * scale, (nozzleY + top.y) / 2, top.x - 5 * scale, top.y);
      ctx.stroke();
      ctx.restore();
    }

    if (game.state === "playing" && game.stress > 0.68) {
      ctx.save();
      ctx.fillStyle = `rgba(220,38,38,${(game.stress - 0.68) * 0.22})`;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.restore();
    }
  }

  let lastTime = performance.now();
  function frame(now) {
    const dt = clamp((now - lastTime) / 1000, 0, 0.05);
    lastTime = now;
    if (game.state === "playing") updatePlaying(dt);
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
