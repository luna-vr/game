"use strict";

const COLS = 10;
const ROWS = 20;
const BEST_KEY = "block-puzzle-best-v1";
const LINE_SCORES = [0, 100, 300, 500, 800];

const PIECES = {
  I: {
    color: "#35c4dc",
    matrix: [[1, 1, 1, 1]],
  },
  J: {
    color: "#4f7df0",
    matrix: [
      [1, 0, 0],
      [1, 1, 1],
    ],
  },
  L: {
    color: "#f59b35",
    matrix: [
      [0, 0, 1],
      [1, 1, 1],
    ],
  },
  O: {
    color: "#f4c542",
    matrix: [
      [1, 1],
      [1, 1],
    ],
  },
  S: {
    color: "#57c96b",
    matrix: [
      [0, 1, 1],
      [1, 1, 0],
    ],
  },
  T: {
    color: "#a76fe0",
    matrix: [
      [0, 1, 0],
      [1, 1, 1],
    ],
  },
  Z: {
    color: "#ef5b6b",
    matrix: [
      [1, 1, 0],
      [0, 1, 1],
    ],
  },
};

const PIECE_TYPES = Object.keys(PIECES);

function createBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

function cloneMatrix(matrix) {
  return matrix.map((row) => row.slice());
}

function rotateMatrix(matrix) {
  const height = matrix.length;
  const width = matrix[0].length;
  const rotated = Array.from({ length: width }, () => Array(height).fill(0));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      rotated[x][height - 1 - y] = matrix[y][x];
    }
  }
  return rotated;
}

function collides(board, matrix, offsetX, offsetY) {
  for (let y = 0; y < matrix.length; y += 1) {
    for (let x = 0; x < matrix[y].length; x += 1) {
      if (!matrix[y][x]) continue;
      const boardX = offsetX + x;
      const boardY = offsetY + y;
      if (boardX < 0 || boardX >= COLS || boardY >= ROWS) return true;
      if (boardY >= 0 && board[boardY][boardX]) return true;
    }
  }
  return false;
}

function tryRotate(board, piece) {
  if (piece.type === "O") {
    return { ...piece, matrix: cloneMatrix(piece.matrix) };
  }
  const rotated = rotateMatrix(piece.matrix);
  const kicks = [0, -1, 1, -2, 2];
  for (const kickX of kicks) {
    for (const kickY of [0, -1]) {
      const candidate = {
        ...piece,
        matrix: rotated,
        x: piece.x + kickX,
        y: piece.y + kickY,
      };
      if (!collides(board, candidate.matrix, candidate.x, candidate.y)) {
        return candidate;
      }
    }
  }
  return null;
}

function mergePiece(board, piece) {
  let merged = true;
  piece.matrix.forEach((row, y) => {
    row.forEach((cell, x) => {
      if (!cell) return;
      const boardX = piece.x + x;
      const boardY = piece.y + y;
      if (boardY < 0 || boardY >= ROWS || boardX < 0 || boardX >= COLS) {
        merged = false;
        return;
      }
      board[boardY][boardX] = piece.type;
    });
  });
  return merged;
}

function clearLines(board) {
  const remaining = board.filter((row) => row.some((cell) => !cell));
  const cleared = ROWS - remaining.length;
  while (remaining.length < ROWS) {
    remaining.unshift(Array(COLS).fill(null));
  }
  return { board: remaining, cleared };
}

function scoreForLines(cleared, level) {
  return (LINE_SCORES[cleared] || 0) * level;
}

function levelForLines(lines) {
  return Math.floor(lines / 10) + 1;
}

function dropIntervalForLevel(level) {
  return Math.max(80, 800 - (level - 1) * 65);
}

function createBag(random = Math.random) {
  const bag = PIECE_TYPES.slice();
  for (let i = bag.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}

function ghostY(board, piece) {
  let y = piece.y;
  while (!collides(board, piece.matrix, piece.x, y + 1)) {
    y += 1;
  }
  return y;
}

function makePiece(type) {
  const matrix = cloneMatrix(PIECES[type].matrix);
  return {
    type,
    matrix,
    x: Math.floor((COLS - matrix[0].length) / 2),
    y: 0,
  };
}

const api = {
  COLS,
  ROWS,
  PIECES,
  PIECE_TYPES,
  createBoard,
  cloneMatrix,
  rotateMatrix,
  collides,
  tryRotate,
  mergePiece,
  clearLines,
  scoreForLines,
  levelForLines,
  dropIntervalForLevel,
  createBag,
  ghostY,
  makePiece,
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = api;
}

if (typeof document !== "undefined") {
  const boardCanvas = document.getElementById("boardCanvas");
  const holdCanvas = document.getElementById("holdCanvas");
  const nextCanvas = document.getElementById("nextCanvas");
  const boardCtx = boardCanvas.getContext("2d");
  const holdCtx = holdCanvas.getContext("2d");
  const nextCtx = nextCanvas.getContext("2d");

  const scoreValue = document.getElementById("scoreValue");
  const bestValue = document.getElementById("bestValue");
  const linesValue = document.getElementById("linesValue");
  const levelValue = document.getElementById("levelValue");
  const message = document.getElementById("message");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayText = document.getElementById("overlayText");
  const startButton = document.getElementById("startButton");
  const holdButton = document.getElementById("holdButton");
  const pauseButton = document.getElementById("pauseButton");

  let board = createBoard();
  let queue = [];
  let current = null;
  let holdType = null;
  let canHold = true;
  let score = 0;
  let lines = 0;
  let level = 1;
  let best = loadBest();
  let state = "ready"; // ready / playing / paused / gameover
  let dropAccumulator = 0;
  let lockAccumulator = 0;
  let softDropping = false;
  let lastTime = 0;

  function loadBest() {
    try {
      const value = Number(localStorage.getItem(BEST_KEY));
      return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
    } catch (error) {
      return 0;
    }
  }

  function saveBest() {
    if (score <= best) return;
    best = score;
    try {
      localStorage.setItem(BEST_KEY, String(best));
    } catch (error) {
      // 保存できない環境でもゲームは続行する。
    }
  }

  function refillQueue() {
    while (queue.length < 7) {
      queue.push(...createBag());
    }
  }

  function setMessage(text) {
    message.textContent = text;
  }

  function updateStats() {
    scoreValue.textContent = score.toLocaleString("ja-JP");
    bestValue.textContent = Math.max(best, score).toLocaleString("ja-JP");
    linesValue.textContent = String(lines);
    levelValue.textContent = String(level);
    holdButton.disabled = state !== "playing" || !canHold;
    pauseButton.querySelector("span").textContent = state === "paused" ? "再開" : "停止";
  }

  function showOverlay(title, text, buttonText) {
    overlayTitle.textContent = title;
    overlayText.textContent = text;
    startButton.textContent = buttonText;
    overlay.classList.remove("hidden");
  }

  function hideOverlay() {
    overlay.classList.add("hidden");
  }

  function spawn(type) {
    current = makePiece(type);
    dropAccumulator = 0;
    lockAccumulator = 0;
    if (collides(board, current.matrix, current.x, current.y)) {
      gameOver();
      return false;
    }
    return true;
  }

  function spawnNext() {
    refillQueue();
    const type = queue.shift();
    refillQueue();
    return spawn(type);
  }

  function startGame() {
    board = createBoard();
    queue = [];
    holdType = null;
    canHold = true;
    score = 0;
    lines = 0;
    level = 1;
    softDropping = false;
    refillQueue();
    state = "playing";
    hideOverlay();
    setMessage("ラインをそろえて消そう。");
    spawnNext();
    updateStats();
    draw();
  }

  function gameOver() {
    state = "gameover";
    saveBest();
    setMessage("ゲームオーバー。もう一度挑戦しよう。");
    showOverlay(
      "ゲームオーバー",
      `スコア ${score.toLocaleString("ja-JP")} / ${lines}ライン / レベル${level}`,
      "もう一度"
    );
    updateStats();
    draw();
  }

  function togglePause() {
    if (state === "playing") {
      state = "paused";
      softDropping = false;
      setMessage("一時停止中です。");
      showOverlay("一時停止", "再開ボタン、または P キーで続きから遊べます。", "再開");
    } else if (state === "paused") {
      state = "playing";
      hideOverlay();
      setMessage("再開しました。");
    }
    updateStats();
    draw();
  }

  function lockCurrent() {
    if (!current) return;
    const merged = mergePiece(board, current);
    if (!merged) {
      gameOver();
      return;
    }

    const result = clearLines(board);
    board = result.board;
    if (result.cleared > 0) {
      const gained = scoreForLines(result.cleared, level);
      score += gained;
      lines += result.cleared;
      const newLevel = levelForLines(lines);
      if (newLevel > level) {
        level = newLevel;
        setMessage(`${result.cleared}ライン消去！ レベル${level}になりました。`);
      } else {
        setMessage(`${result.cleared}ライン消去！ +${gained.toLocaleString("ja-JP")}点`);
      }
      saveBest();
    } else {
      setMessage("次のブロックです。");
    }

    canHold = true;
    current = null;
    spawnNext();
    updateStats();
    draw();
  }

  function move(dx) {
    if (state !== "playing" || !current) return false;
    if (collides(board, current.matrix, current.x + dx, current.y)) return false;
    current.x += dx;
    if (collides(board, current.matrix, current.x, current.y + 1)) {
      lockAccumulator = 0;
    }
    draw();
    return true;
  }

  function rotate() {
    if (state !== "playing" || !current) return false;
    const rotated = tryRotate(board, current);
    if (!rotated) return false;
    current = rotated;
    if (collides(board, current.matrix, current.x, current.y + 1)) {
      lockAccumulator = 0;
    }
    draw();
    return true;
  }

  function stepDown(fromSoftDrop = false) {
    if (state !== "playing" || !current) return false;
    if (!collides(board, current.matrix, current.x, current.y + 1)) {
      current.y += 1;
      lockAccumulator = 0;
      if (fromSoftDrop) {
        score += 1;
        saveBest();
        updateStats();
      }
      draw();
      return true;
    }
    return false;
  }

  function hardDrop() {
    if (state !== "playing" || !current) return;
    const targetY = ghostY(board, current);
    const distance = targetY - current.y;
    current.y = targetY;
    score += distance * 2;
    saveBest();
    updateStats();
    lockCurrent();
  }

  function hold() {
    if (state !== "playing" || !current || !canHold) return;
    const currentType = current.type;
    canHold = false;
    if (holdType === null) {
      holdType = currentType;
      current = null;
      spawnNext();
    } else {
      const nextType = holdType;
      holdType = currentType;
      spawn(nextType);
    }
    setMessage("ホールドしました。");
    updateStats();
    draw();
  }

  function update(deltaMs) {
    if (state !== "playing" || !current) return;

    const grounded = collides(board, current.matrix, current.x, current.y + 1);
    if (grounded) {
      lockAccumulator += deltaMs;
      if (lockAccumulator >= 450) {
        lockCurrent();
      }
      return;
    }

    lockAccumulator = 0;
    dropAccumulator += deltaMs;
    const interval = softDropping ? 35 : dropIntervalForLevel(level);
    while (dropAccumulator >= interval && state === "playing" && current) {
      dropAccumulator -= interval;
      if (!stepDown(softDropping)) break;
    }
  }

  function drawCell(ctx, x, y, size, type, alpha = 1, ghost = false) {
    const px = x * size;
    const py = y * size;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (ghost) {
      ctx.strokeStyle = PIECES[type].color;
      ctx.lineWidth = Math.max(2, size * 0.08);
      ctx.strokeRect(px + 3, py + 3, size - 6, size - 6);
    } else {
      ctx.fillStyle = PIECES[type].color;
      roundRect(ctx, px + 1.5, py + 1.5, size - 3, size - 3, Math.max(3, size * 0.16));
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      roundRect(ctx, px + size * 0.16, py + size * 0.12, size * 0.68, size * 0.24, size * 0.1);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.22)";
      ctx.lineWidth = 1;
      roundRect(ctx, px + 1.5, py + 1.5, size - 3, size - 3, Math.max(3, size * 0.16));
      ctx.stroke();
    }
    ctx.restore();
  }

  function roundRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawBoard() {
    const cell = boardCanvas.width / COLS;
    boardCtx.clearRect(0, 0, boardCanvas.width, boardCanvas.height);
    boardCtx.fillStyle = "#101827";
    boardCtx.fillRect(0, 0, boardCanvas.width, boardCanvas.height);

    boardCtx.strokeStyle = "rgba(255,255,255,0.07)";
    boardCtx.lineWidth = 1;
    for (let x = 1; x < COLS; x += 1) {
      boardCtx.beginPath();
      boardCtx.moveTo(x * cell, 0);
      boardCtx.lineTo(x * cell, boardCanvas.height);
      boardCtx.stroke();
    }
    for (let y = 1; y < ROWS; y += 1) {
      boardCtx.beginPath();
      boardCtx.moveTo(0, y * cell);
      boardCtx.lineTo(boardCanvas.width, y * cell);
      boardCtx.stroke();
    }

    board.forEach((row, y) => {
      row.forEach((type, x) => {
        if (type) drawCell(boardCtx, x, y, cell, type);
      });
    });

    if (current && state !== "gameover") {
      const gy = ghostY(board, current);
      if (gy !== current.y) {
        current.matrix.forEach((row, y) => {
          row.forEach((filled, x) => {
            if (filled) {
              drawCell(boardCtx, current.x + x, gy + y, cell, current.type, 0.55, true);
            }
          });
        });
      }
      current.matrix.forEach((row, y) => {
        row.forEach((filled, x) => {
          if (filled) drawCell(boardCtx, current.x + x, current.y + y, cell, current.type);
        });
      });
    }
  }

  function drawPreview(ctx, canvas, type, centerY, dimmed = false) {
    if (!type) return;
    const matrix = PIECES[type].matrix;
    const cell = type === "I" ? 20 : 24;
    const width = matrix[0].length * cell;
    const height = matrix.length * cell;
    const startX = (canvas.width - width) / 2 / cell;
    const startY = (centerY - height / 2) / cell;
    matrix.forEach((row, y) => {
      row.forEach((filled, x) => {
        if (filled) {
          drawCell(ctx, startX + x, startY + y, cell, type, dimmed ? 0.35 : 1);
        }
      });
    });
  }

  function drawPreviews() {
    holdCtx.clearRect(0, 0, holdCanvas.width, holdCanvas.height);
    nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
    drawPreview(holdCtx, holdCanvas, holdType, holdCanvas.height / 2, !canHold);
    refillQueue();
    queue.slice(0, 3).forEach((type, index) => {
      drawPreview(nextCtx, nextCanvas, type, 36 + index * 72);
    });
  }

  function draw() {
    drawBoard();
    drawPreviews();
  }

  function frame(time) {
    if (!lastTime) lastTime = time;
    const delta = Math.min(100, time - lastTime);
    lastTime = time;
    update(delta);
    requestAnimationFrame(frame);
  }

  function bindPress(button, action) {
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      action();
    });
  }

  function bindRepeat(button, action) {
    let timer = null;
    let interval = null;
    const stop = () => {
      if (timer) clearTimeout(timer);
      if (interval) clearInterval(interval);
      timer = null;
      interval = null;
    };
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      button.setPointerCapture?.(event.pointerId);
      action();
      stop();
      timer = setTimeout(() => {
        interval = setInterval(action, 70);
      }, 220);
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((name) => {
      button.addEventListener(name, stop);
    });
  }

  bindRepeat(document.getElementById("leftButton"), () => move(-1));
  bindRepeat(document.getElementById("rightButton"), () => move(1));
  bindPress(document.getElementById("rotateButton"), rotate);
  bindPress(document.getElementById("hardDropButton"), hardDrop);
  bindPress(pauseButton, togglePause);
  bindPress(holdButton, hold);

  const downButton = document.getElementById("downButton");
  downButton.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    downButton.setPointerCapture?.(event.pointerId);
    softDropping = true;
    stepDown(true);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach((name) => {
    downButton.addEventListener(name, () => {
      softDropping = false;
    });
  });

  startButton.addEventListener("click", () => {
    if (state === "paused") {
      togglePause();
    } else {
      startGame();
    }
  });

  document.addEventListener("keydown", (event) => {
    const key = event.key;
    if (["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", " "].includes(key)) {
      event.preventDefault();
    }
    if (event.repeat && [" ", "ArrowUp", "x", "X", "c", "C", "Shift", "p", "P"].includes(key)) {
      return;
    }

    if (key === "Enter" && state !== "playing") {
      if (state === "paused") togglePause();
      else startGame();
      return;
    }
    if (key === "p" || key === "P") {
      togglePause();
      return;
    }
    if (state !== "playing") return;

    switch (key) {
      case "ArrowLeft":
        move(-1);
        break;
      case "ArrowRight":
        move(1);
        break;
      case "ArrowDown":
        softDropping = true;
        stepDown(true);
        break;
      case "ArrowUp":
      case "x":
      case "X":
        rotate();
        break;
      case " ":
        hardDrop();
        break;
      case "c":
      case "C":
      case "Shift":
        hold();
        break;
      default:
        break;
    }
  });

  document.addEventListener("keyup", (event) => {
    if (event.key === "ArrowDown") {
      softDropping = false;
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state === "playing") {
      togglePause();
    }
  });

  refillQueue();
  updateStats();
  draw();
  requestAnimationFrame(frame);
}
