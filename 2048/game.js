"use strict";

/* ---------- 純粋ロジック（Nodeテスト対象） ---------- */
const SIZE = 4;
const STORAGE_KEY = "2048-v1";
const HISTORY_LIMIT = 100;

function emptyBoard() {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
}

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

/*
 * 1列分を先頭方向へ寄せて合体させる。
 * 合体は1回の移動で各タイル1回まで（例: [2,2,2,2] -> [4,4,0,0]、[4,4,8] -> [8,8]）。
 * 戻り値: { line, gained, mergedIndexes } mergedIndexes は合体で生まれた位置。
 */
function slideLine(line) {
  const tiles = line.filter((v) => v !== 0);
  const result = [];
  const mergedIndexes = [];
  let gained = 0;
  for (let i = 0; i < tiles.length; i++) {
    if (i + 1 < tiles.length && tiles[i] === tiles[i + 1]) {
      const value = tiles[i] * 2;
      mergedIndexes.push(result.length);
      result.push(value);
      gained += value;
      i++;
    } else {
      result.push(tiles[i]);
    }
  }
  while (result.length < SIZE) result.push(0);
  return { line: result, gained, mergedIndexes };
}

/* 方向ごとの列座標（先頭＝寄せる側から順） */
function lineCoords(dir) {
  const lines = [];
  for (let i = 0; i < SIZE; i++) {
    const coords = [];
    for (let j = 0; j < SIZE; j++) {
      if (dir === "left") coords.push([i, j]);
      else if (dir === "right") coords.push([i, SIZE - 1 - j]);
      else if (dir === "up") coords.push([j, i]);
      else if (dir === "down") coords.push([SIZE - 1 - j, i]);
    }
    lines.push(coords);
  }
  return lines;
}

/*
 * 盤面を指定方向へ動かす。元の盤面は変更しない。
 * 戻り値: { board, moved, gained, mergedPositions }
 */
function move(board, dir) {
  const next = emptyBoard();
  const mergedPositions = [];
  let gained = 0;
  for (const coords of lineCoords(dir)) {
    const line = coords.map(([r, c]) => board[r][c]);
    const slid = slideLine(line);
    gained += slid.gained;
    coords.forEach(([r, c], idx) => {
      next[r][c] = slid.line[idx];
    });
    for (const idx of slid.mergedIndexes) {
      mergedPositions.push(coords[idx]);
    }
  }
  const moved = next.some((row, r) => row.some((v, c) => v !== board[r][c]));
  return { board: next, moved, gained, mergedPositions };
}

function emptyCells(board) {
  const cells = [];
  board.forEach((row, r) => row.forEach((v, c) => {
    if (v === 0) cells.push([r, c]);
  }));
  return cells;
}

/* 空きマスに 2（90%）または 4（10%）を置く。置いた位置を返す。置けなければ null。 */
function addRandomTile(board, rng = Math.random) {
  const cells = emptyCells(board);
  if (cells.length === 0) return null;
  const [r, c] = cells[Math.floor(rng() * cells.length)];
  board[r][c] = rng() < 0.9 ? 2 : 4;
  return [r, c];
}

function canMove(board) {
  if (emptyCells(board).length > 0) return true;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (c + 1 < SIZE && board[r][c] === board[r][c + 1]) return true;
      if (r + 1 < SIZE && board[r][c] === board[r + 1][c]) return true;
    }
  }
  return false;
}

function hasValue(board, value) {
  return board.some((row) => row.some((v) => v >= value));
}

function isValidBoard(board) {
  return Array.isArray(board) && board.length === SIZE &&
    board.every((row) => Array.isArray(row) && row.length === SIZE &&
      row.every((v) => Number.isInteger(v) && (v === 0 || (v >= 2 && (v & (v - 1)) === 0))));
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    SIZE, emptyBoard, cloneBoard, slideLine, move,
    emptyCells, addRandomTile, canMove, hasValue, isValidBoard,
  };
}

/* ---------- ブラウザ側 ---------- */
if (typeof document !== "undefined") {
  const boardEl = document.getElementById("board");
  const scoreEl = document.getElementById("scoreValue");
  const bestEl = document.getElementById("bestValue");
  const messageEl = document.getElementById("message");
  const undoButton = document.getElementById("undoButton");
  const restartButton = document.getElementById("restartButton");
  const overlayEl = document.getElementById("overlay");
  const overlayTitleEl = document.getElementById("overlayTitle");
  const overlayTextEl = document.getElementById("overlayText");
  const continueButton = document.getElementById("continueButton");
  const overlayRestartButton = document.getElementById("overlayRestartButton");

  let board = emptyBoard();
  let score = 0;
  let best = 0;
  let history = []; // { board, score, won } のスタック
  let won = false; // 2048到達済み
  let wonShown = false; // 到達表示を閉じた
  let gameOver = false;
  let lastSpawned = null;
  let lastMerged = [];

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        board, score, best, history, won, wonShown,
      }));
    } catch (e) { /* 保存できない環境ではそのまま遊ぶ */ }
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!isValidBoard(data.board)) return false;
      board = data.board;
      score = Number.isFinite(data.score) ? data.score : 0;
      best = Number.isFinite(data.best) ? data.best : 0;
      history = Array.isArray(data.history)
        ? data.history.filter((h) => h && isValidBoard(h.board)).slice(-HISTORY_LIMIT)
        : [];
      won = Boolean(data.won) || hasValue(board, 2048);
      wonShown = Boolean(data.wonShown);
      gameOver = !canMove(board);
      return true;
    } catch (e) {
      return false;
    }
  }

  function newGame() {
    board = emptyBoard();
    score = 0;
    history = [];
    won = false;
    wonShown = false;
    gameOver = false;
    lastMerged = [];
    addRandomTile(board);
    lastSpawned = addRandomTile(board);
    messageEl.textContent = "";
    save();
    render();
  }

  function tileClass(value) {
    const digits = String(value).length;
    const kind = value <= 2048 ? `tile-${value}` : "tile-super";
    return `tile ${kind} digits-${Math.min(digits, 5)}`;
  }

  function render() {
    boardEl.innerHTML = "";
    const mergedSet = new Set(lastMerged.map(([r, c]) => `${r},${c}`));
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const cell = document.createElement("div");
        cell.className = "cell";
        const value = board[r][c];
        if (value !== 0) {
          const tile = document.createElement("div");
          tile.className = tileClass(value);
          if (lastSpawned && lastSpawned[0] === r && lastSpawned[1] === c) tile.classList.add("new");
          if (mergedSet.has(`${r},${c}`)) tile.classList.add("merged");
          tile.textContent = value;
          cell.appendChild(tile);
        }
        boardEl.appendChild(cell);
      }
    }
    scoreEl.textContent = score;
    bestEl.textContent = best;
    undoButton.disabled = history.length === 0;

    if (won && !wonShown) {
      overlayTitleEl.textContent = "🎉 2048達成！";
      overlayTextEl.textContent = `スコア ${score}。このまま続けて、さらに大きなタイルを目指せます。`;
      continueButton.hidden = false;
      overlayEl.hidden = false;
    } else if (gameOver) {
      overlayTitleEl.textContent = "ゲームオーバー";
      overlayTextEl.textContent = `スコア ${score}／ベスト ${best}。もう一度挑戦しよう。`;
      continueButton.hidden = true;
      overlayEl.hidden = false;
    } else {
      overlayEl.hidden = true;
    }
  }

  function doMove(dir) {
    if (gameOver) return;
    if (won && !wonShown) return; // 到達表示中は操作を受け付けない
    const result = move(board, dir);
    if (!result.moved) return;
    history.push({ board: cloneBoard(board), score, won });
    if (history.length > HISTORY_LIMIT) history.shift();
    board = result.board;
    score += result.gained;
    if (score > best) best = score;
    lastMerged = result.mergedPositions;
    lastSpawned = addRandomTile(board);
    if (!won && hasValue(board, 2048)) {
      won = true;
      messageEl.textContent = "2048タイルができました！";
    }
    gameOver = !canMove(board);
    save();
    render();
  }

  function undo() {
    const prev = history.pop();
    if (!prev) return;
    board = prev.board;
    score = prev.score;
    won = prev.won;
    if (!won) wonShown = false;
    gameOver = false;
    lastSpawned = null;
    lastMerged = [];
    messageEl.textContent = "1手戻しました。";
    save();
    render();
  }

  undoButton.addEventListener("click", undo);
  restartButton.addEventListener("click", () => {
    if (score > 0 && !gameOver && !window.confirm("最初からやり直しますか？ 今の盤面は消えます。")) return;
    newGame();
  });
  overlayRestartButton.addEventListener("click", newGame);
  continueButton.addEventListener("click", () => {
    wonShown = true;
    save();
    render();
  });

  const KEY_DIRS = {
    ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
    a: "left", d: "right", w: "up", s: "down",
    A: "left", D: "right", W: "up", S: "down",
  };
  document.addEventListener("keydown", (event) => {
    const dir = KEY_DIRS[event.key];
    if (!dir) return;
    event.preventDefault();
    doMove(dir);
  });

  let touchStart = null;
  boardEl.addEventListener("touchstart", (event) => {
    const t = event.changedTouches[0];
    touchStart = { x: t.clientX, y: t.clientY };
  }, { passive: true });
  boardEl.addEventListener("touchmove", (event) => {
    event.preventDefault(); // 盤面上のスワイプで画面がスクロールしないように
  }, { passive: false });
  boardEl.addEventListener("touchend", (event) => {
    if (!touchStart) return;
    const t = event.changedTouches[0];
    const dx = t.clientX - touchStart.x;
    const dy = t.clientY - touchStart.y;
    touchStart = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) doMove(dx > 0 ? "right" : "left");
    else doMove(dy > 0 ? "down" : "up");
  });

  if (!load() || emptyCells(board).length === SIZE * SIZE) {
    newGame();
  } else {
    lastSpawned = null;
    render();
  }
}
