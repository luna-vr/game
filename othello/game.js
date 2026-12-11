"use strict";

const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;
const SIZE = 8;
const DIRECTIONS = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0],           [1, 0],
  [-1, 1],  [0, 1],  [1, 1],
];
const POSITION_WEIGHTS = [
  120, -20, 20, 5, 5, 20, -20, 120,
  -20, -40, -5, -5, -5, -5, -40, -20,
   20,  -5, 15, 3, 3, 15,  -5,  20,
    5,  -5,  3, 3, 3,  3,  -5,   5,
    5,  -5,  3, 3, 3,  3,  -5,   5,
   20,  -5, 15, 3, 3, 15,  -5,  20,
  -20, -40, -5, -5, -5, -5, -40, -20,
  120, -20, 20, 5, 5, 20, -20, 120,
];
const SAVE_KEY = "othello-v1";

function opponent(color) {
  return color === BLACK ? WHITE : BLACK;
}

function initialBoard() {
  const board = Array(SIZE * SIZE).fill(EMPTY);
  board[27] = WHITE;
  board[28] = BLACK;
  board[35] = BLACK;
  board[36] = WHITE;
  return board;
}

function flipsForMove(board, index, color) {
  if (!Number.isInteger(index) || index < 0 || index >= 64 || board[index] !== EMPTY) return [];
  const x = index % SIZE;
  const y = Math.floor(index / SIZE);
  const enemy = opponent(color);
  const flips = [];

  for (const [dx, dy] of DIRECTIONS) {
    const line = [];
    let nx = x + dx;
    let ny = y + dy;
    while (nx >= 0 && nx < SIZE && ny >= 0 && ny < SIZE) {
      const value = board[ny * SIZE + nx];
      if (value === enemy) {
        line.push(ny * SIZE + nx);
      } else if (value === color) {
        flips.push(...line);
        break;
      } else {
        break;
      }
      nx += dx;
      ny += dy;
    }
  }
  return flips;
}

function legalMoves(board, color) {
  const moves = [];
  for (let index = 0; index < 64; index += 1) {
    const flips = flipsForMove(board, index, color);
    if (flips.length > 0) moves.push({ index, flips });
  }
  return moves;
}

function applyMove(board, index, color) {
  const flips = flipsForMove(board, index, color);
  if (flips.length === 0) return null;
  const next = board.slice();
  next[index] = color;
  for (const flip of flips) next[flip] = color;
  return { board: next, flips };
}

function countDiscs(board) {
  let black = 0;
  let white = 0;
  for (const value of board) {
    if (value === BLACK) black += 1;
    if (value === WHITE) white += 1;
  }
  return { black, white, empty: 64 - black - white };
}

function gameResult(board) {
  if (legalMoves(board, BLACK).length > 0 || legalMoves(board, WHITE).length > 0) return null;
  const counts = countDiscs(board);
  return {
    ...counts,
    winner: counts.black === counts.white ? EMPTY : (counts.black > counts.white ? BLACK : WHITE),
  };
}

function evaluateBoard(board, color) {
  const enemy = opponent(color);
  const counts = countDiscs(board);
  const ownCount = color === BLACK ? counts.black : counts.white;
  const enemyCount = color === BLACK ? counts.white : counts.black;
  const result = gameResult(board);
  if (result) {
    if (result.winner === EMPTY) return 0;
    return (result.winner === color ? 100000 : -100000) + (ownCount - enemyCount) * 100;
  }

  let score = 0;
  for (let index = 0; index < 64; index += 1) {
    if (board[index] === color) score += POSITION_WEIGHTS[index];
    if (board[index] === enemy) score -= POSITION_WEIGHTS[index];
  }
  const ownMoves = legalMoves(board, color).length;
  const enemyMoves = legalMoves(board, enemy).length;
  score += (ownMoves - enemyMoves) * 12;
  // 終盤だけ石数も重視する。序盤に石を取りすぎる手を避けるため。
  if (counts.empty <= 14) score += (ownCount - enemyCount) * 8;
  return score;
}

function search(board, turn, rootColor, depth, alpha, beta) {
  const moves = legalMoves(board, turn);
  const enemyMoves = legalMoves(board, opponent(turn));
  if (depth === 0 || (moves.length === 0 && enemyMoves.length === 0)) {
    return evaluateBoard(board, rootColor);
  }
  if (moves.length === 0) {
    return search(board, opponent(turn), rootColor, depth - 1, alpha, beta);
  }

  const ordered = moves
    .map((move) => ({ ...move, order: POSITION_WEIGHTS[move.index] + move.flips.length }))
    .sort((a, b) => b.order - a.order);

  if (turn === rootColor) {
    let best = -Infinity;
    for (const move of ordered) {
      const next = applyMove(board, move.index, turn).board;
      best = Math.max(best, search(next, opponent(turn), rootColor, depth - 1, alpha, beta));
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  }

  let best = Infinity;
  for (const move of ordered) {
    const next = applyMove(board, move.index, turn).board;
    best = Math.min(best, search(next, opponent(turn), rootColor, depth - 1, alpha, beta));
    beta = Math.min(beta, best);
    if (beta <= alpha) break;
  }
  return best;
}

function chooseCpuMove(board, color, difficulty, random = Math.random) {
  const moves = legalMoves(board, color);
  if (moves.length === 0) return null;
  if (difficulty === "weak") {
    // たまに角など良い手も選ぶが、基本的にはランダム。
    if (random() < 0.18) {
      return moves.reduce((best, move) =>
        POSITION_WEIGHTS[move.index] > POSITION_WEIGHTS[best.index] ? move : best).index;
    }
    return moves[Math.floor(random() * moves.length)].index;
  }

  const empties = countDiscs(board).empty;
  const depth = difficulty === "strong" ? (empties <= 10 ? 8 : 4) : 2;
  let bestScore = -Infinity;
  let bestMoves = [];
  for (const move of moves) {
    const next = applyMove(board, move.index, color).board;
    const score = search(next, opponent(color), color, depth - 1, -Infinity, Infinity)
      + (difficulty === "normal" ? random() * 18 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [move.index];
    } else if (score === bestScore) {
      bestMoves.push(move.index);
    }
  }
  return bestMoves[Math.floor(random() * bestMoves.length)];
}

function createState(settings = {}) {
  return {
    board: initialBoard(),
    turn: BLACK,
    mode: settings.mode === "two" ? "two" : "cpu",
    playerColor: settings.playerColor === WHITE ? WHITE : BLACK,
    difficulty: ["weak", "normal", "strong"].includes(settings.difficulty)
      ? settings.difficulty : "normal",
    history: [],
    lastMove: null,
    lastFlipped: [],
    gameOver: false,
    winner: null,
    message: "黒の番です。置ける場所が表示されています。",
  };
}

function snapshot(state) {
  return {
    board: state.board.slice(),
    turn: state.turn,
    lastMove: state.lastMove,
    lastFlipped: state.lastFlipped.slice(),
    gameOver: state.gameOver,
    winner: state.winner,
    message: state.message,
  };
}

function colorName(color) {
  return color === BLACK ? "黒" : "白";
}

function makeMove(state, index) {
  if (state.gameOver) return false;
  const applied = applyMove(state.board, index, state.turn);
  if (!applied) return false;

  state.history.push(snapshot(state));
  const mover = state.turn;
  state.board = applied.board;
  state.lastMove = index;
  state.lastFlipped = applied.flips;

  const next = opponent(mover);
  const nextMoves = legalMoves(state.board, next);
  const moverMoves = legalMoves(state.board, mover);
  if (nextMoves.length === 0 && moverMoves.length === 0) {
    const result = gameResult(state.board);
    state.gameOver = true;
    state.winner = result.winner;
    state.turn = next;
    state.message = result.winner === EMPTY
      ? `終局：黒 ${result.black} 対 白 ${result.white}。引き分けです。`
      : `終局：黒 ${result.black} 対 白 ${result.white}。${colorName(result.winner)}の勝ちです！`;
  } else if (nextMoves.length === 0) {
    state.turn = mover;
    state.message = `${colorName(next)}は置ける場所がないためパスです。もう一度${colorName(mover)}の番です。`;
  } else {
    state.turn = next;
    state.message = `${colorName(next)}の番です。`;
  }
  return true;
}

function undoState(state) {
  if (state.history.length === 0) return false;
  if (state.mode === "two") {
    Object.assign(state, state.history.pop());
  } else {
    // CPU対戦では、CPUの手と自分の手をまとめて戻し、自分の番にする。
    let restored = null;
    while (state.history.length > 0) {
      restored = state.history.pop();
      if (restored.turn === state.playerColor) break;
    }
    if (!restored) return false;
    Object.assign(state, restored);
  }
  state.message = state.gameOver
    ? state.message
    : `${colorName(state.turn)}の番です。`;
  return true;
}

function isValidBoard(board) {
  return Array.isArray(board) && board.length === 64
    && board.every((value) => value === EMPTY || value === BLACK || value === WHITE);
}

function sanitizeState(raw) {
  if (!raw || !isValidBoard(raw.board)) return null;
  const state = createState(raw);
  state.board = raw.board.slice();
  state.turn = raw.turn === WHITE ? WHITE : BLACK;
  state.lastMove = Number.isInteger(raw.lastMove) && raw.lastMove >= 0 && raw.lastMove < 64
    ? raw.lastMove : null;
  state.lastFlipped = Array.isArray(raw.lastFlipped)
    ? raw.lastFlipped.filter((index) => Number.isInteger(index) && index >= 0 && index < 64)
    : [];
  state.history = Array.isArray(raw.history)
    ? raw.history.filter((item) => item && isValidBoard(item.board)).slice(-80).map((item) => ({
      board: item.board.slice(),
      turn: item.turn === WHITE ? WHITE : BLACK,
      lastMove: Number.isInteger(item.lastMove) ? item.lastMove : null,
      lastFlipped: Array.isArray(item.lastFlipped) ? item.lastFlipped : [],
      gameOver: Boolean(item.gameOver),
      winner: [EMPTY, BLACK, WHITE].includes(item.winner) ? item.winner : null,
      message: typeof item.message === "string" ? item.message : "",
    }))
    : [];

  const result = gameResult(state.board);
  if (result) {
    state.gameOver = true;
    state.winner = result.winner;
    state.message = result.winner === EMPTY
      ? `終局：黒 ${result.black} 対 白 ${result.white}。引き分けです。`
      : `終局：黒 ${result.black} 対 白 ${result.white}。${colorName(result.winner)}の勝ちです！`;
  } else {
    state.gameOver = false;
    state.winner = null;
    if (legalMoves(state.board, state.turn).length === 0) state.turn = opponent(state.turn);
    state.message = typeof raw.message === "string" && raw.message
      ? raw.message : `${colorName(state.turn)}の番です。`;
  }
  return state;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    EMPTY, BLACK, WHITE, initialBoard, flipsForMove, legalMoves, applyMove,
    countDiscs, gameResult, chooseCpuMove, createState, makeMove, undoState, sanitizeState,
  };
}

if (typeof document !== "undefined") {
  const boardElement = document.getElementById("board");
  const messageElement = document.getElementById("message");
  const blackCountElement = document.getElementById("blackCount");
  const whiteCountElement = document.getElementById("whiteCount");
  const blackScoreCard = document.getElementById("blackScoreCard");
  const whiteScoreCard = document.getElementById("whiteScoreCard");
  const turnIndicator = document.getElementById("turnIndicator");
  const modeSelect = document.getElementById("modeSelect");
  const colorSelect = document.getElementById("colorSelect");
  const difficultySelect = document.getElementById("difficultySelect");
  const colorSetting = document.getElementById("colorSetting");
  const difficultySetting = document.getElementById("difficultySetting");
  const settingsElement = document.querySelector(".settings");
  const undoButton = document.getElementById("undoButton");
  const restartButton = document.getElementById("restartButton");

  let state = loadState() || createState();
  let cpuTimer = null;
  let cpuThinking = false;

  function loadState() {
    try {
      const saved = localStorage.getItem(SAVE_KEY);
      return saved ? sanitizeState(JSON.parse(saved)) : null;
    } catch {
      return null;
    }
  }

  function saveState() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch {
      // 保存できない環境でも対局自体は続けられるようにする。
    }
  }

  function isHumanTurn() {
    return !state.gameOver && (state.mode === "two" || state.turn === state.playerColor);
  }

  function coordinateName(index) {
    return `${"ABCDEFGH"[index % SIZE]}${Math.floor(index / SIZE) + 1}`;
  }

  function render() {
    const counts = countDiscs(state.board);
    const legal = new Set(isHumanTurn() && !cpuThinking
      ? legalMoves(state.board, state.turn).map((move) => move.index) : []);
    const flipped = new Set(state.lastFlipped);

    blackCountElement.textContent = String(counts.black);
    whiteCountElement.textContent = String(counts.white);
    blackScoreCard.classList.toggle("active", !state.gameOver && state.turn === BLACK);
    whiteScoreCard.classList.toggle("active", !state.gameOver && state.turn === WHITE);
    turnIndicator.textContent = state.gameOver
      ? "終局"
      : `${colorName(state.turn)}の番${state.mode === "cpu" && state.turn !== state.playerColor ? "（CPU）" : ""}`;
    messageElement.textContent = cpuThinking ? "CPUが考えています…" : state.message;
    messageElement.classList.toggle("result", state.gameOver);

    modeSelect.value = state.mode;
    colorSelect.value = String(state.playerColor);
    difficultySelect.value = state.difficulty;
    colorSetting.hidden = state.mode === "two";
    difficultySetting.hidden = state.mode === "two";
    settingsElement.classList.toggle("two-player", state.mode === "two");
    undoButton.disabled = cpuThinking || state.history.length === 0;

    boardElement.replaceChildren();
    state.board.forEach((value, index) => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cell";
      cell.setAttribute("role", "gridcell");
      const discName = value === BLACK ? "黒石" : value === WHITE ? "白石" : "空き";
      cell.setAttribute("aria-label", `${coordinateName(index)} ${discName}${legal.has(index) ? "、置けます" : ""}`);
      if (legal.has(index)) cell.classList.add("legal");
      if (state.lastMove === index) cell.classList.add("last-move");
      cell.disabled = !legal.has(index);
      if (value !== EMPTY) {
        const disc = document.createElement("span");
        disc.className = `disc ${value === BLACK ? "black" : "white"}${flipped.has(index) || state.lastMove === index ? " flipped" : ""}`;
        cell.appendChild(disc);
      }
      cell.addEventListener("click", () => {
        if (!isHumanTurn() || cpuThinking) return;
        if (makeMove(state, index)) {
          saveState();
          render();
          scheduleCpu();
        }
      });
      boardElement.appendChild(cell);
    });
  }

  function scheduleCpu() {
    if (state.mode !== "cpu" || state.gameOver || state.turn === state.playerColor) return;
    cpuThinking = true;
    render();
    window.clearTimeout(cpuTimer);
    cpuTimer = window.setTimeout(() => {
      const move = chooseCpuMove(state.board, state.turn, state.difficulty);
      cpuThinking = false;
      if (move !== null) makeMove(state, move);
      saveState();
      render();
      // プレイヤーがパスの場合はCPUが続けて打つ。
      scheduleCpu();
    }, 520);
  }

  function newGameFromSettings() {
    window.clearTimeout(cpuTimer);
    cpuThinking = false;
    state = createState({
      mode: modeSelect.value,
      playerColor: Number(colorSelect.value),
      difficulty: difficultySelect.value,
    });
    if (state.mode === "cpu" && state.playerColor === WHITE) {
      state.message = "あなたは白です。CPU（黒）から始まります。";
    }
    saveState();
    render();
    scheduleCpu();
  }

  modeSelect.addEventListener("change", newGameFromSettings);
  colorSelect.addEventListener("change", newGameFromSettings);
  difficultySelect.addEventListener("change", newGameFromSettings);
  restartButton.addEventListener("click", newGameFromSettings);
  undoButton.addEventListener("click", () => {
    if (cpuThinking) return;
    window.clearTimeout(cpuTimer);
    if (undoState(state)) {
      saveState();
      render();
      scheduleCpu();
    }
  });

  render();
  scheduleCpu();
}
