'use strict';

/* Chess engine + UI. The engine is exported for Node tests. */

const FILES = 'abcdefgh';
const PIECE_GLYPHS = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const PIECE_NAMES = { k: 'キング', q: 'クイーン', r: 'ルーク', b: 'ビショップ', n: 'ナイト', p: 'ポーン' };
const PIECE_VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const KNIGHT_OFFSETS = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
const KING_OFFSETS = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const ROOK_DIRS = [[-1,0],[1,0],[0,-1],[0,1]];
const BISHOP_DIRS = [[-1,-1],[-1,1],[1,-1],[1,1]];

function idx(row, col) { return row * 8 + col; }
function rowOf(square) { return Math.floor(square / 8); }
function colOf(square) { return square % 8; }
function inside(row, col) { return row >= 0 && row < 8 && col >= 0 && col < 8; }
function opposite(color) { return color === 'w' ? 'b' : 'w'; }
function squareName(square) { return FILES[colOf(square)] + String(8 - rowOf(square)); }
function parseSquare(name) {
  const col = FILES.indexOf(name[0]);
  const row = 8 - Number(name[1]);
  return inside(row, col) ? idx(row, col) : -1;
}
function piece(type, color) { return { type, color }; }

function initialState() {
  const board = Array(64).fill(null);
  const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let col = 0; col < 8; col++) {
    board[idx(0, col)] = piece(back[col], 'b');
    board[idx(1, col)] = piece('p', 'b');
    board[idx(6, col)] = piece('p', 'w');
    board[idx(7, col)] = piece(back[col], 'w');
  }
  return {
    board,
    turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    halfmove: 0,
    fullmove: 1,
  };
}

function cloneState(state) {
  return {
    board: state.board.map((p) => p ? { type: p.type, color: p.color } : null),
    turn: state.turn,
    castling: { ...state.castling },
    enPassant: state.enPassant,
    halfmove: state.halfmove || 0,
    fullmove: state.fullmove || 1,
  };
}

function findKing(board, color) {
  return board.findIndex((p) => p && p.type === 'k' && p.color === color);
}

function isSquareAttacked(board, square, byColor) {
  const row = rowOf(square);
  const col = colOf(square);

  // Pawns: a white pawn attacks upward (-row), so it sits one row below target.
  const pawnRow = byColor === 'w' ? row + 1 : row - 1;
  for (const dc of [-1, 1]) {
    const c = col + dc;
    if (inside(pawnRow, c)) {
      const p = board[idx(pawnRow, c)];
      if (p && p.color === byColor && p.type === 'p') return true;
    }
  }

  for (const [dr, dc] of KNIGHT_OFFSETS) {
    const r = row + dr, c = col + dc;
    if (!inside(r, c)) continue;
    const p = board[idx(r, c)];
    if (p && p.color === byColor && p.type === 'n') return true;
  }

  for (const [dr, dc] of KING_OFFSETS) {
    const r = row + dr, c = col + dc;
    if (!inside(r, c)) continue;
    const p = board[idx(r, c)];
    if (p && p.color === byColor && p.type === 'k') return true;
  }

  const sliderGroups = [
    { dirs: ROOK_DIRS, types: ['r', 'q'] },
    { dirs: BISHOP_DIRS, types: ['b', 'q'] },
  ];
  for (const { dirs, types } of sliderGroups) {
    for (const [dr, dc] of dirs) {
      let r = row + dr, c = col + dc;
      while (inside(r, c)) {
        const p = board[idx(r, c)];
        if (p) {
          if (p.color === byColor && types.includes(p.type)) return true;
          break;
        }
        r += dr; c += dc;
      }
    }
  }
  return false;
}

function isInCheck(state, color) {
  const king = findKing(state.board, color);
  return king >= 0 && isSquareAttacked(state.board, king, opposite(color));
}

function addMove(moves, from, to, extra = {}) {
  moves.push({ from, to, promotion: null, capture: false, enPassant: false, castle: null, doublePawn: false, ...extra });
}

function generatePseudoMoves(state, color = state.turn) {
  const moves = [];
  const board = state.board;

  for (let from = 0; from < 64; from++) {
    const p = board[from];
    if (!p || p.color !== color) continue;
    const row = rowOf(from), col = colOf(from);

    if (p.type === 'p') {
      const dir = color === 'w' ? -1 : 1;
      const startRow = color === 'w' ? 6 : 1;
      const promotionRow = color === 'w' ? 0 : 7;
      const oneRow = row + dir;

      if (inside(oneRow, col) && !board[idx(oneRow, col)]) {
        const to = idx(oneRow, col);
        if (oneRow === promotionRow) {
          for (const promotion of ['q', 'r', 'b', 'n']) addMove(moves, from, to, { promotion });
        } else {
          addMove(moves, from, to);
          const twoRow = row + dir * 2;
          if (row === startRow && !board[idx(twoRow, col)]) {
            addMove(moves, from, idx(twoRow, col), { doublePawn: true });
          }
        }
      }

      for (const dc of [-1, 1]) {
        const r = row + dir, c = col + dc;
        if (!inside(r, c)) continue;
        const to = idx(r, c);
        const target = board[to];
        if (target && target.color !== color) {
          if (r === promotionRow) {
            for (const promotion of ['q', 'r', 'b', 'n']) addMove(moves, from, to, { promotion, capture: true });
          } else {
            addMove(moves, from, to, { capture: true });
          }
        } else if (!target && state.enPassant === to) {
          const captured = board[idx(row, c)];
          if (captured && captured.type === 'p' && captured.color !== color) {
            addMove(moves, from, to, { capture: true, enPassant: true });
          }
        }
      }
      continue;
    }

    if (p.type === 'n' || p.type === 'k') {
      const offsets = p.type === 'n' ? KNIGHT_OFFSETS : KING_OFFSETS;
      for (const [dr, dc] of offsets) {
        const r = row + dr, c = col + dc;
        if (!inside(r, c)) continue;
        const to = idx(r, c);
        const target = board[to];
        if (!target || target.color !== color) addMove(moves, from, to, { capture: Boolean(target) });
      }

      if (p.type === 'k') addCastlingMoves(state, color, from, moves);
      continue;
    }

    const dirs = p.type === 'r' ? ROOK_DIRS : p.type === 'b' ? BISHOP_DIRS : ROOK_DIRS.concat(BISHOP_DIRS);
    for (const [dr, dc] of dirs) {
      let r = row + dr, c = col + dc;
      while (inside(r, c)) {
        const to = idx(r, c);
        const target = board[to];
        if (!target) {
          addMove(moves, from, to);
        } else {
          if (target.color !== color) addMove(moves, from, to, { capture: true });
          break;
        }
        r += dr; c += dc;
      }
    }
  }
  return moves;
}

function addCastlingMoves(state, color, kingFrom, moves) {
  const homeRow = color === 'w' ? 7 : 0;
  if (kingFrom !== idx(homeRow, 4) || isInCheck(state, color)) return;
  const enemy = opposite(color);
  const specs = [
    { right: color === 'w' ? 'wK' : 'bK', rookCol: 7, kingToCol: 6, emptyCols: [5, 6], safeCols: [5, 6], castle: 'K' },
    { right: color === 'w' ? 'wQ' : 'bQ', rookCol: 0, kingToCol: 2, emptyCols: [1, 2, 3], safeCols: [3, 2], castle: 'Q' },
  ];

  for (const spec of specs) {
    if (!state.castling[spec.right]) continue;
    const rook = state.board[idx(homeRow, spec.rookCol)];
    if (!rook || rook.type !== 'r' || rook.color !== color) continue;
    if (spec.emptyCols.some((c) => state.board[idx(homeRow, c)])) continue;
    if (spec.safeCols.some((c) => isSquareAttacked(state.board, idx(homeRow, c), enemy))) continue;
    addMove(moves, kingFrom, idx(homeRow, spec.kingToCol), { castle: spec.castle });
  }
}

function capturedPieceForMove(state, move) {
  if (move.enPassant) return state.board[idx(rowOf(move.from), colOf(move.to))];
  return state.board[move.to];
}

function makeMove(state, move) {
  const next = cloneState(state);
  const moving = next.board[move.from];
  if (!moving) throw new Error('No piece on from square');
  const captured = capturedPieceForMove(next, move);

  next.board[move.from] = null;
  if (move.enPassant) next.board[idx(rowOf(move.from), colOf(move.to))] = null;
  next.board[move.to] = move.promotion ? piece(move.promotion, moving.color) : moving;

  if (move.castle) {
    const row = rowOf(move.from);
    if (move.castle === 'K') {
      next.board[idx(row, 5)] = next.board[idx(row, 7)];
      next.board[idx(row, 7)] = null;
    } else {
      next.board[idx(row, 3)] = next.board[idx(row, 0)];
      next.board[idx(row, 0)] = null;
    }
  }

  if (moving.type === 'k') {
    if (moving.color === 'w') { next.castling.wK = false; next.castling.wQ = false; }
    else { next.castling.bK = false; next.castling.bQ = false; }
  }
  const rookHomes = [
    [idx(7, 0), 'wQ'], [idx(7, 7), 'wK'], [idx(0, 0), 'bQ'], [idx(0, 7), 'bK'],
  ];
  for (const [square, right] of rookHomes) {
    if (move.from === square || move.to === square) next.castling[right] = false;
  }

  next.enPassant = move.doublePawn ? idx((rowOf(move.from) + rowOf(move.to)) / 2, colOf(move.from)) : null;
  next.halfmove = moving.type === 'p' || captured ? 0 : (state.halfmove || 0) + 1;
  if (state.turn === 'b') next.fullmove = (state.fullmove || 1) + 1;
  next.turn = opposite(state.turn);
  return next;
}

function generateLegalMoves(state, color = state.turn) {
  // Legal moves are for the side to move; color is accepted for convenience in tests/UI.
  const working = color === state.turn ? state : { ...cloneState(state), turn: color };
  return generatePseudoMoves(working, color).filter((move) => {
    const next = makeMove(working, move);
    return !isInCheck(next, color);
  });
}

function gameStatus(state) {
  const legalMoves = generateLegalMoves(state, state.turn);
  const inCheck = isInCheck(state, state.turn);
  if (legalMoves.length === 0) {
    if (inCheck) return { over: true, result: 'checkmate', winner: opposite(state.turn), inCheck, legalMoves };
    return { over: true, result: 'stalemate', winner: null, inCheck, legalMoves };
  }
  if ((state.halfmove || 0) >= 100) {
    return { over: true, result: 'draw', winner: null, inCheck, legalMoves };
  }
  return { over: false, result: inCheck ? 'check' : 'playing', winner: null, inCheck, legalMoves };
}

function moveToNotation(state, move) {
  if (move.castle === 'K') return finishNotation(state, move, 'O-O');
  if (move.castle === 'Q') return finishNotation(state, move, 'O-O-O');
  const moving = state.board[move.from];
  const capture = Boolean(capturedPieceForMove(state, move));
  let text;
  if (moving.type === 'p') {
    text = capture ? FILES[colOf(move.from)] + 'x' + squareName(move.to) : squareName(move.to);
    if (move.promotion) text += '=' + move.promotion.toUpperCase();
  } else {
    text = moving.type.toUpperCase().replace('N', 'N') + (capture ? 'x' : '') + squareName(move.to);
  }
  return finishNotation(state, move, text);
}

function finishNotation(state, move, base) {
  const next = makeMove(state, move);
  const status = gameStatus(next);
  if (status.result === 'checkmate') return base + '#';
  if (status.inCheck) return base + '+';
  return base;
}

function positionalBonus(p, square) {
  const row = rowOf(square), col = colOf(square);
  const center = 3.5 - Math.max(Math.abs(3.5 - row), Math.abs(3.5 - col));
  if (p.type === 'p') return (p.color === 'w' ? 6 - row : row - 1) * 8 + center * 3;
  if (p.type === 'n' || p.type === 'b') return center * 8;
  if (p.type === 'q') return center * 2;
  if (p.type === 'k') return -center * 4;
  return 0;
}

function evaluate(state) {
  let score = 0;
  for (let square = 0; square < 64; square++) {
    const p = state.board[square];
    if (!p) continue;
    const value = PIECE_VALUES[p.type] + positionalBonus(p, square);
    score += p.color === 'w' ? value : -value;
  }
  return state.turn === 'w' ? score : -score;
}

function orderedMoves(state, moves) {
  return moves.slice().sort((a, b) => {
    const av = capturedPieceForMove(state, a);
    const bv = capturedPieceForMove(state, b);
    const as = (av ? PIECE_VALUES[av.type] * 10 - PIECE_VALUES[state.board[a.from].type] / 10 : 0) + (a.promotion ? 900 : 0);
    const bs = (bv ? PIECE_VALUES[bv.type] * 10 - PIECE_VALUES[state.board[b.from].type] / 10 : 0) + (b.promotion ? 900 : 0);
    return bs - as;
  });
}

function search(state, depth, alpha, beta, ply) {
  const status = gameStatus(state);
  if (status.result === 'checkmate') return -100000 + ply;
  if (status.over) return 0;
  if (depth === 0) return evaluate(state);

  let best = -Infinity;
  for (const move of orderedMoves(state, status.legalMoves)) {
    const score = -search(makeMove(state, move), depth - 1, -beta, -alpha, ply + 1);
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function chooseCpuMove(state, difficulty = 'normal', random = Math.random) {
  const legal = generateLegalMoves(state, state.turn);
  if (!legal.length) return null;
  const depth = difficulty === 'easy' ? 1 : difficulty === 'hard' ? 3 : 2;
  const scored = orderedMoves(state, legal).map((move) => ({
    move,
    score: -search(makeMove(state, move), depth - 1, -Infinity, Infinity, 1),
  })).sort((a, b) => b.score - a.score);

  if (difficulty === 'easy') {
    // Sometimes pick a merely decent move so beginners can win material back.
    const poolSize = Math.max(1, Math.ceil(scored.length * 0.45));
    if (random() < 0.38) return scored[Math.floor(random() * poolSize)].move;
  }
  const bestScore = scored[0].score;
  const best = scored.filter((entry) => entry.score >= bestScore - 8);
  return best[Math.floor(random() * best.length)].move;
}

const ChessEngine = {
  initialState, cloneState, generateLegalMoves, generatePseudoMoves, makeMove,
  isInCheck, isSquareAttacked, gameStatus, chooseCpuMove, moveToNotation,
  squareName, parseSquare, capturedPieceForMove, evaluate,
};

if (typeof module !== 'undefined' && module.exports) module.exports = ChessEngine;

/* ---------------- Browser UI ---------------- */
if (typeof document !== 'undefined') {
  const STORAGE_KEY = 'chess-v1';
  const els = {
    board: document.getElementById('board'),
    status: document.getElementById('status'),
    subStatus: document.getElementById('subStatus'),
    moveList: document.getElementById('moveList'),
    mode: document.getElementById('modeSelect'),
    color: document.getElementById('colorSelect'),
    difficulty: document.getElementById('difficultySelect'),
    newGame: document.getElementById('newGameButton'),
    undo: document.getElementById('undoButton'),
    flip: document.getElementById('flipButton'),
    topCaptured: document.getElementById('topCaptured'),
    bottomCaptured: document.getElementById('bottomCaptured'),
    topCapturedLabel: document.getElementById('topCapturedLabel'),
    bottomCapturedLabel: document.getElementById('bottomCapturedLabel'),
    material: document.getElementById('materialScore'),
    modal: document.getElementById('promotionModal'),
    promotionChoices: document.getElementById('promotionChoices'),
    promotionCancel: document.getElementById('promotionCancel'),
  };

  let app = loadApp() || newApp('cpu', 'w', 'normal');
  let selected = null;
  let legalMoves = [];
  let pendingPromotion = null;
  let cpuTimer = null;
  let cpuThinking = false;

  function newApp(mode, playerColor, difficulty) {
    return {
      version: 1,
      mode,
      playerColor,
      difficulty,
      orientation: mode === 'cpu' ? playerColor : 'w',
      state: initialState(),
      captured: { w: [], b: [] },
      history: [],
      moves: [],
      lastMove: null,
    };
  }

  function snapshot() {
    return JSON.parse(JSON.stringify({
      state: app.state,
      captured: app.captured,
      moves: app.moves,
      lastMove: app.lastMove,
    }));
  }

  function saveApp() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(app)); } catch (_) { /* storage may be unavailable */ }
  }

  function loadApp() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || data.version !== 1 || !data.state || !Array.isArray(data.state.board) || data.state.board.length !== 64) return null;
      data.captured = data.captured && Array.isArray(data.captured.w) && Array.isArray(data.captured.b) ? data.captured : { w: [], b: [] };
      data.history = Array.isArray(data.history) ? data.history : [];
      data.moves = Array.isArray(data.moves) ? data.moves : [];
      data.mode = data.mode === 'two' ? 'two' : 'cpu';
      data.playerColor = data.playerColor === 'b' ? 'b' : 'w';
      data.difficulty = ['easy', 'normal', 'hard'].includes(data.difficulty) ? data.difficulty : 'normal';
      data.orientation = data.orientation === 'b' ? 'b' : 'w';
      return data;
    } catch (_) {
      return null;
    }
  }

  function isHumanTurn() {
    if (gameStatus(app.state).over) return false;
    return app.mode === 'two' || app.state.turn === app.playerColor;
  }

  function colorLabel(color) { return color === 'w' ? '白' : '黒'; }

  function render() {
    els.mode.value = app.mode;
    els.color.value = app.playerColor;
    els.difficulty.value = app.difficulty;
    els.color.disabled = app.mode === 'two';
    els.difficulty.disabled = app.mode === 'two';
    legalMoves = generateLegalMoves(app.state, app.state.turn);
    renderBoard();
    renderCaptured();
    renderStatus();
    renderMoves();
    els.undo.disabled = app.history.length === 0 || cpuThinking;
  }

  function displaySquares() {
    const squares = [];
    const rows = app.orientation === 'w' ? [0,1,2,3,4,5,6,7] : [7,6,5,4,3,2,1,0];
    const cols = app.orientation === 'w' ? [0,1,2,3,4,5,6,7] : [7,6,5,4,3,2,1,0];
    for (const row of rows) for (const col of cols) squares.push(idx(row, col));
    return squares;
  }

  function renderBoard() {
    const status = gameStatus(app.state);
    const legalTargets = new Map();
    if (selected !== null) {
      for (const move of legalMoves.filter((m) => m.from === selected)) legalTargets.set(move.to, move);
    }
    const checkedKing = status.inCheck ? findKing(app.state.board, app.state.turn) : -1;
    els.board.innerHTML = '';

    for (const square of displaySquares()) {
      const row = rowOf(square), col = colOf(square);
      const p = app.state.board[square];
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'square ' + ((row + col) % 2 === 0 ? 'light' : 'dark');
      button.dataset.square = String(square);
      button.setAttribute('role', 'gridcell');
      button.setAttribute('aria-label', squareName(square) + (p ? ' ' + colorLabel(p.color) + 'の' + PIECE_NAMES[p.type] : ' 空きマス'));
      if (selected === square) button.classList.add('selected');
      if (app.lastMove && (app.lastMove.from === square || app.lastMove.to === square)) button.classList.add('last-move');
      if (checkedKing === square) button.classList.add('check');
      if (legalTargets.has(square)) {
        button.classList.add('legal');
        if (legalTargets.get(square).capture) button.classList.add('capture');
      }
      if ((app.orientation === 'w' && col === 0) || (app.orientation === 'b' && col === 7)) {
        const rank = document.createElement('span');
        rank.className = 'coord rank';
        rank.textContent = String(8 - row);
        button.appendChild(rank);
      }
      if ((app.orientation === 'w' && row === 7) || (app.orientation === 'b' && row === 0)) {
        const file = document.createElement('span');
        file.className = 'coord file';
        file.textContent = FILES[col];
        button.appendChild(file);
      }
      if (p) {
        const span = document.createElement('span');
        span.className = 'piece ' + (p.color === 'w' ? 'white' : 'black');
        span.textContent = PIECE_GLYPHS[p.type];
        button.appendChild(span);
      }
      button.addEventListener('click', () => onSquareClick(square));
      els.board.appendChild(button);
    }
  }

  function capturedHtml(types, capturedColor) {
    return types.slice().sort((a, b) => PIECE_VALUES[b] - PIECE_VALUES[a])
      .map((type) => `<span class="piece ${capturedColor === 'w' ? 'white' : 'black'}">${PIECE_GLYPHS[type]}</span>`).join('');
  }

  function renderCaptured() {
    const topColor = opposite(app.orientation);
    const bottomColor = app.orientation;
    els.topCapturedLabel.textContent = colorLabel(topColor) + 'が取った駒';
    els.bottomCapturedLabel.textContent = colorLabel(bottomColor) + 'が取った駒';
    els.topCaptured.innerHTML = capturedHtml(app.captured[topColor], opposite(topColor));
    els.bottomCaptured.innerHTML = capturedHtml(app.captured[bottomColor], opposite(bottomColor));
    const whiteScore = app.captured.w.reduce((sum, type) => sum + PIECE_VALUES[type], 0);
    const blackScore = app.captured.b.reduce((sum, type) => sum + PIECE_VALUES[type], 0);
    const diff = Math.round((whiteScore - blackScore) / 100);
    els.material.textContent = diff === 0 ? '' : (diff > 0 ? '白 +' + diff : '黒 +' + Math.abs(diff));
  }

  function renderStatus() {
    const status = gameStatus(app.state);
    if (status.result === 'checkmate') {
      els.status.textContent = 'チェックメイト！ ' + colorLabel(status.winner) + 'の勝ちです';
      els.subStatus.textContent = '「待った」で戻るか、「最初から」で新しい対局を始められます。';
    } else if (status.result === 'stalemate') {
      els.status.textContent = 'ステイルメイトで引き分けです';
      els.subStatus.textContent = '合法手がありませんが、チェックはかかっていません。';
    } else if (status.result === 'draw') {
      els.status.textContent = '50手ルールで引き分けです';
      els.subStatus.textContent = '駒取りもポーン移動もない手が続きました。';
    } else if (cpuThinking) {
      els.status.textContent = 'CPUが考えています…';
      els.subStatus.textContent = '少し待ってください。';
    } else {
      const who = app.mode === 'cpu'
        ? (app.state.turn === app.playerColor ? 'あなたの番' : 'CPUの番')
        : colorLabel(app.state.turn) + 'の番';
      els.status.textContent = who + 'です' + (status.inCheck ? '（チェック！）' : '');
      els.subStatus.textContent = selected === null
        ? '駒を選んで、光ったマスをタップしてください。'
        : PIECE_NAMES[app.state.board[selected].type] + 'を選択中です。移動先をタップしてください。';
    }
  }

  function renderMoves() {
    els.moveList.innerHTML = '';
    for (let i = 0; i < app.moves.length; i += 2) {
      const li = document.createElement('li');
      li.textContent = app.moves[i] + (app.moves[i + 1] ? '　' + app.moves[i + 1] : '');
      els.moveList.appendChild(li);
    }
    els.moveList.scrollTop = els.moveList.scrollHeight;
  }

  function onSquareClick(square) {
    if (cpuThinking || !isHumanTurn() || pendingPromotion) return;
    const p = app.state.board[square];

    if (selected !== null) {
      const candidates = legalMoves.filter((move) => move.from === selected && move.to === square);
      if (candidates.length > 1) {
        openPromotion(candidates);
        return;
      }
      if (candidates.length === 1) {
        applyMove(candidates[0]);
        return;
      }
    }

    if (p && p.color === app.state.turn) {
      selected = selected === square ? null : square;
    } else {
      selected = null;
    }
    render();
  }

  function openPromotion(candidates) {
    pendingPromotion = candidates;
    const color = app.state.turn;
    els.promotionChoices.innerHTML = '';
    for (const type of ['q', 'r', 'b', 'n']) {
      const move = candidates.find((candidate) => candidate.promotion === type);
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', PIECE_NAMES[type] + 'に昇格');
      button.innerHTML = `<span class="piece ${color === 'w' ? 'white' : 'black'}">${PIECE_GLYPHS[type]}</span>`;
      button.addEventListener('click', () => {
        closePromotion();
        applyMove(move);
      });
      els.promotionChoices.appendChild(button);
    }
    els.modal.hidden = false;
  }

  function closePromotion() {
    pendingPromotion = null;
    els.modal.hidden = true;
  }

  function applyMove(move) {
    const captured = capturedPieceForMove(app.state, move);
    const notation = moveToNotation(app.state, move);
    app.history.push(snapshot());
    if (captured) app.captured[app.state.turn].push(captured.type);
    app.state = makeMove(app.state, move);
    app.moves.push(notation);
    app.lastMove = { from: move.from, to: move.to };
    selected = null;
    saveApp();
    render();
    scheduleCpu();
  }

  function scheduleCpu() {
    if (app.mode !== 'cpu' || gameStatus(app.state).over || app.state.turn === app.playerColor) return;
    cpuThinking = true;
    render();
    cpuTimer = window.setTimeout(() => {
      cpuTimer = null;
      const move = chooseCpuMove(app.state, app.difficulty);
      cpuThinking = false;
      if (move) applyMove(move);
      else render();
    }, 450);
  }

  function cancelCpu() {
    if (cpuTimer !== null) window.clearTimeout(cpuTimer);
    cpuTimer = null;
    cpuThinking = false;
  }

  function startNewGame() {
    cancelCpu();
    closePromotion();
    selected = null;
    app = newApp(els.mode.value, els.color.value, els.difficulty.value);
    saveApp();
    render();
    scheduleCpu();
  }

  function undo() {
    if (!app.history.length) return;
    cancelCpu();
    closePromotion();
    const steps = app.mode === 'cpu' && app.history.length >= 2 ? 2 : 1;
    const target = app.history[app.history.length - steps];
    app.history = app.history.slice(0, app.history.length - steps);
    app.state = target.state;
    app.captured = target.captured;
    app.moves = target.moves;
    app.lastMove = target.lastMove;
    selected = null;
    saveApp();
    render();
    // If undo lands on CPU turn (e.g. only CPU had moved), let CPU move again.
    scheduleCpu();
  }

  els.newGame.addEventListener('click', startNewGame);
  els.undo.addEventListener('click', undo);
  els.flip.addEventListener('click', () => {
    app.orientation = opposite(app.orientation);
    saveApp();
    render();
  });
  els.mode.addEventListener('change', startNewGame);
  els.color.addEventListener('change', startNewGame);
  els.difficulty.addEventListener('change', () => {
    app.difficulty = els.difficulty.value;
    saveApp();
    render();
  });
  els.promotionCancel.addEventListener('click', () => {
    closePromotion();
    render();
  });
  window.addEventListener('beforeunload', saveApp);

  render();
  scheduleCpu();
}
