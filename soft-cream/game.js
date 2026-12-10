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

  function drawBackground() {
    const gradient = ctx.createLinearGradient(0, 0, 0, viewH);
    gradient.addColorStop(0, "#fff8ec");
    gradient.addColorStop(0.58, "#ffe9c9");
    gradient.addColorStop(1, "#ffd9ad");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.fillStyle = "rgba(255,255,255,.42)";
    for (let i = 0; i < 7; i++) {
      const x = (i * 173 + 41) % Math.max(viewW, 1);
      const y = 120 + ((i * 211) % Math.max(viewH - 180, 1));
      ctx.beginPath();
      ctx.arc(x, y, 24 + (i % 3) * 13, 0, TAU);
      ctx.fill();
    }
  }

  function drawMachine(nozzleX, nozzleY) {
    const machineW = Math.min(viewW * 0.72, 360);
    const machineH = 92;
    const x = nozzleX - machineW / 2;
    const y = Math.max(54, nozzleY - machineH - 28);

    ctx.save();
    ctx.shadowColor = "rgba(112,63,20,.18)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    roundedRect(x, y, machineW, machineH, 26);
    ctx.fillStyle = "#f8fafc";
    ctx.fill();
    ctx.restore();

    roundedRect(x + 18, y + 18, machineW - 36, 34, 17);
    ctx.fillStyle = "#fde68a";
    ctx.fill();

    ctx.fillStyle = "#92400e";
    ctx.font = "800 15px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SOFT SERVE", nozzleX, y + 40);

    ctx.fillStyle = "#cbd5e1";
    ctx.beginPath();
    ctx.moveTo(nozzleX - 28, y + machineH - 4);
    ctx.lineTo(nozzleX + 28, y + machineH - 4);
    ctx.lineTo(nozzleX + 13, nozzleY);
    ctx.lineTo(nozzleX - 13, nozzleY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#94a3b8";
    roundedRect(nozzleX - 16, nozzleY - 8, 32, 12, 5);
    ctx.fill();
  }

  function drawCone(cx, cy, scale) {
    const w = 104 * scale;
    const h = 150 * scale;
    ctx.save();
    ctx.translate(cx, cy);

    ctx.beginPath();
    ctx.moveTo(-w / 2, 0);
    ctx.lineTo(w / 2, 0);
    ctx.lineTo(8 * scale, h);
    ctx.quadraticCurveTo(0, h + 12 * scale, -8 * scale, h);
    ctx.closePath();
    const gradient = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    gradient.addColorStop(0, "#b45309");
    gradient.addColorStop(0.45, "#f59e0b");
    gradient.addColorStop(1, "#92400e");
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.clip();
    ctx.strokeStyle = "rgba(120,53,15,.42)";
    ctx.lineWidth = Math.max(2, 4 * scale);
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 22 * scale, -8);
      ctx.lineTo(i * 22 * scale + 58 * scale, h + 8);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i * 22 * scale, -8);
      ctx.lineTo(i * 22 * scale - 58 * scale, h + 8);
      ctx.stroke();
    }
    ctx.restore();

    ctx.beginPath();
    ctx.ellipse(cx, cy, w / 2, 15 * scale, 0, 0, TAU);
    ctx.fillStyle = "#fbbf24";
    ctx.fill();
    ctx.strokeStyle = "#b45309";
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.stroke();
  }

  function drawCream(baseX, baseY, scale, towerPx) {
    const layers = Math.max(3, Math.min(64, Math.round(game.heightCm / 2.2)));
    const breakProgress = game.state === "broken"
      ? clamp((performance.now() - game.breakAt) / 900, 0, 1)
      : 0;

    for (let i = 0; i < layers; i++) {
      const t = layers === 1 ? 0 : i / (layers - 1);
      const y = baseY - t * towerPx;
      const curve = t * t;
      let x = baseX + game.lean.x * 92 * scale * curve;
      let depthOffset = game.lean.y * 34 * scale * curve;

      if (breakProgress > 0 && t > 0.42) {
        const fall = (t - 0.42) / 0.58;
        x += game.breakDirection * breakProgress * breakProgress * 190 * scale * fall;
        depthOffset += breakProgress * breakProgress * 210 * scale * fall;
      }

      const taper = lerp(1, 0.34, Math.pow(t, 0.82));
      const swirl = 1 + Math.sin(i * 1.65) * 0.075;
      const w = 118 * scale * taper * swirl;
      const h = Math.max(13 * scale, (towerPx / layers) * 1.55);

      ctx.save();
      ctx.translate(x, y + depthOffset);
      ctx.rotate(game.lean.x * 0.16 * t + (breakProgress > 0 && t > 0.42 ? game.breakDirection * breakProgress * 0.75 : 0));
      ctx.beginPath();
      ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, TAU);
      const gradient = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      gradient.addColorStop(0, "#fde68a");
      gradient.addColorStop(0.35, "#fffbeb");
      gradient.addColorStop(0.72, "#ffffff");
      gradient.addColorStop(1, "#fcd34d");
      ctx.fillStyle = gradient;
      ctx.fill();
      ctx.strokeStyle = "rgba(217,119,6,.22)";
      ctx.lineWidth = Math.max(1, 2 * scale);
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(-w * 0.14, -h * 0.13, w * 0.28, h * 0.2, -0.18, Math.PI * 1.05, Math.PI * 1.82);
      ctx.strokeStyle = "rgba(255,255,255,.9)";
      ctx.lineWidth = Math.max(2, 4 * scale);
      ctx.stroke();
      ctx.restore();
    }

    // 先端の小さな巻き
    const topX = baseX + game.lean.x * 92 * scale;
    const topY = baseY - towerPx + game.lean.y * 34 * scale;
    if (game.state !== "broken") {
      ctx.beginPath();
      ctx.moveTo(topX - 17 * scale, topY + 4 * scale);
      ctx.quadraticCurveTo(topX - 4 * scale, topY - 34 * scale, topX + 20 * scale, topY - 25 * scale);
      ctx.quadraticCurveTo(topX + 5 * scale, topY - 10 * scale, topX + 17 * scale, topY + 5 * scale);
      ctx.closePath();
      ctx.fillStyle = "#fffbeb";
      ctx.fill();
      ctx.strokeStyle = "rgba(217,119,6,.25)";
      ctx.stroke();
    }
    return { x: topX, y: topY - 12 * scale };
  }

  function drawGuide(centerX, centerY, radiusX, radiusY) {
    ctx.save();
    ctx.setLineDash([8, 9]);
    ctx.strokeStyle = "rgba(217,119,6,.48)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  function draw() {
    drawBackground();

    const centerX = viewW / 2;
    const nozzleY = Math.max(176, viewH * 0.24);
    const guideY = viewH * 0.78;
    const radiusX = Math.min(viewW * 0.31, 150);
    const radiusY = Math.min(viewH * 0.055, 48);

    drawGuide(centerX, guideY, radiusX * 0.68, radiusY * 0.68);
    drawMachine(centerX, nozzleY);

    const heightScale = clamp(1 - game.heightCm / 260, 0.48, 1);
    const scale = Math.min(viewW / 430, 1.08) * heightScale;
    const coneX = centerX + game.cone.x * radiusX;
    const coneY = guideY + game.cone.y * radiusY;
    const towerPx = clamp(34 + game.heightCm * 2.25 * heightScale, 34, viewH * 0.46);
    const creamBaseY = coneY - 8 * scale;

    const top = drawCream(coneX, creamBaseY, scale, towerPx);
    drawCone(coneX, coneY, scale);

    if (game.state === "playing" || game.state === "calibration") {
      ctx.save();
      ctx.strokeStyle = "#fffbeb";
      ctx.lineWidth = Math.max(13, 20 * scale);
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(217,119,6,.25)";
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(centerX, nozzleY + 4);
      ctx.quadraticCurveTo(
        centerX + Math.sin(performance.now() / 180) * 4,
        (nozzleY + top.y) / 2,
        top.x,
        top.y
      );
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
