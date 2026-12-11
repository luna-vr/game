'use strict';

/* ===== 純粋ロジック（Nodeテスト用に分離） ===== */

const DIFFICULTIES = {
  beginner:     { label: '初級', rows: 9,  cols: 9,  mines: 10 },
  intermediate: { label: '中級', rows: 16, cols: 16, mines: 40 },
  advanced:     { label: '上級', rows: 16, cols: 30, mines: 99 },
};

function neighborsOf(index, rows, cols) {
  const r = Math.floor(index / cols);
  const c = index % cols;
  const result = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        result.push(nr * cols + nc);
      }
    }
  }
  return result;
}

// safeIndex とその周囲には地雷を置かない
function createBoard(rows, cols, mineCount, safeIndex, rng) {
  const rand = rng || Math.random;
  const total = rows * cols;
  const safe = new Set([safeIndex, ...neighborsOf(safeIndex, rows, cols)]);
  const candidates = [];
  for (let i = 0; i < total; i++) {
    if (!safe.has(i)) candidates.push(i);
  }
  if (mineCount > candidates.length) {
    throw new Error('地雷数が多すぎます');
  }
  // Fisher-Yates シャッフルで地雷位置を選ぶ
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const mineSet = new Set(candidates.slice(0, mineCount));
  const cells = [];
  for (let i = 0; i < total; i++) {
    cells.push({ mine: mineSet.has(i), count: 0, open: false, flag: false });
  }
  for (let i = 0; i < total; i++) {
    if (cells[i].mine) continue;
    cells[i].count = neighborsOf(i, rows, cols).filter((n) => cells[n].mine).length;
  }
  return cells;
}

// 空白マスから自動展開して開く。開いたマスのindex配列を返す
function floodOpen(cells, rows, cols, startIndex) {
  const opened = [];
  const stack = [startIndex];
  while (stack.length > 0) {
    const i = stack.pop();
    const cell = cells[i];
    if (cell.open || cell.flag || cell.mine) continue;
    cell.open = true;
    opened.push(i);
    if (cell.count === 0) {
      for (const n of neighborsOf(i, rows, cols)) {
        if (!cells[n].open) stack.push(n);
      }
    }
  }
  return opened;
}

function isCleared(cells) {
  return cells.every((cell) => cell.mine || cell.open);
}

function countFlags(cells) {
  return cells.filter((cell) => cell.flag).length;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { DIFFICULTIES, neighborsOf, createBoard, floodOpen, isCleared, countFlags };
}

/* ===== UI ===== */

if (typeof document !== 'undefined') {
  const SAVE_KEY = 'minesweeper-v1';
  const BEST_KEY = 'minesweeper-best-v1';

  const boardEl = document.getElementById('board');
  const remainingEl = document.getElementById('remaining');
  const timerEl = document.getElementById('timer');
  const bestEl = document.getElementById('best');
  const messageEl = document.getElementById('message');
  const flagModeBtn = document.getElementById('flag-mode');
  const newGameBtn = document.getElementById('new-game');
  const difficultyBtns = [...document.querySelectorAll('[data-difficulty]')];

  let difficulty = 'beginner';
  let cells = null;        // 地雷配置前は null（最初のクリックで配置）
  let status = 'ready';    // ready | playing | win | lose
  let elapsed = 0;         // 秒
  let timerId = null;
  let flagMode = false;
  let explodedIndex = -1;

  function config() { return DIFFICULTIES[difficulty]; }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m + ':' + String(s).padStart(2, '0');
  }

  function loadBest() {
    try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; }
    catch { return {}; }
  }

  function saveBest() {
    const best = loadBest();
    if (best[difficulty] == null || elapsed < best[difficulty]) {
      best[difficulty] = elapsed;
      try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch { /* 保存できなくても遊べる */ }
    }
  }

  function saveGame() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        difficulty, status, elapsed, explodedIndex,
        cells: cells ? cells.map((c) => [c.mine ? 1 : 0, c.count, c.open ? 1 : 0, c.flag ? 1 : 0]) : null,
      }));
    } catch { /* 保存できなくても遊べる */ }
  }

  function loadGame() {
    try {
      const data = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (!data || !DIFFICULTIES[data.difficulty]) return false;
      const cfg = DIFFICULTIES[data.difficulty];
      if (data.cells && data.cells.length !== cfg.rows * cfg.cols) return false;
      difficulty = data.difficulty;
      status = data.status || 'ready';
      elapsed = data.elapsed || 0;
      explodedIndex = data.explodedIndex ?? -1;
      cells = data.cells
        ? data.cells.map(([mine, count, open, flag]) => ({ mine: !!mine, count, open: !!open, flag: !!flag }))
        : null;
      return true;
    } catch { return false; }
  }

  function startTimer() {
    stopTimer();
    timerId = setInterval(() => {
      elapsed++;
      timerEl.textContent = formatTime(elapsed);
      if (elapsed % 5 === 0) saveGame();
    }, 1000);
  }

  function stopTimer() {
    if (timerId !== null) { clearInterval(timerId); timerId = null; }
  }

  function newGame(nextDifficulty) {
    if (nextDifficulty) difficulty = nextDifficulty;
    cells = null;
    status = 'ready';
    elapsed = 0;
    explodedIndex = -1;
    stopTimer();
    messageEl.textContent = '';
    messageEl.className = 'message';
    render();
    saveGame();
  }

  function ensureBoard(safeIndex) {
    if (cells) return;
    const cfg = config();
    cells = createBoard(cfg.rows, cfg.cols, cfg.mines, safeIndex);
  }

  function emptyCells() {
    const cfg = config();
    return Array.from({ length: cfg.rows * cfg.cols }, () => ({ mine: false, count: 0, open: false, flag: false }));
  }

  function render() {
    const cfg = config();
    const view = cells || emptyCells();
    difficultyBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.difficulty === difficulty));

    // セルサイズ：画面幅に収まる範囲で、押しやすさを優先
    const available = Math.min(window.innerWidth - 36, 720);
    const fit = Math.floor((available - 8) / cfg.cols) - 2;
    const cellSize = Math.max(26, Math.min(40, fit));
    boardEl.style.setProperty('--cols', cfg.cols);
    boardEl.style.setProperty('--cell', cellSize + 'px');

    boardEl.innerHTML = '';
    view.forEach((cell, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cell';
      btn.dataset.index = i;
      const r = Math.floor(i / cfg.cols) + 1;
      const c = (i % cfg.cols) + 1;
      btn.setAttribute('aria-label', r + '行' + c + '列');
      if (cell.open) {
        btn.classList.add('open');
        if (cell.mine) {
          btn.classList.add('mine');
          if (i === explodedIndex) btn.classList.add('exploded');
          btn.textContent = '💣';
        } else if (cell.count > 0) {
          btn.classList.add('n' + cell.count);
          btn.textContent = cell.count;
        }
      } else if (cell.flag) {
        btn.textContent = '🚩';
        if (status === 'lose' && cells && !cell.mine) btn.classList.add('wrong-flag');
      } else if (status === 'lose' && cell.mine) {
        btn.classList.add('open', 'mine');
        btn.textContent = '💣';
      }
      boardEl.appendChild(btn);
    });

    const flags = cells ? countFlags(cells) : 0;
    remainingEl.textContent = cfg.mines - flags;
    timerEl.textContent = formatTime(elapsed);
    const best = loadBest()[difficulty];
    bestEl.textContent = best == null ? '--:--' : formatTime(best);
  }

  function finish(win) {
    status = win ? 'win' : 'lose';
    stopTimer();
    if (win) {
      saveBest();
      messageEl.textContent = '🎉 クリア！ タイム ' + formatTime(elapsed);
      messageEl.className = 'message win';
    } else {
      messageEl.textContent = '💥 地雷を踏んでしまいました…';
      messageEl.className = 'message lose';
    }
    render();
    saveGame();
  }

  function openCell(index) {
    if (status === 'win' || status === 'lose') return;
    ensureBoard(index);
    const cell = cells[index];
    if (cell.flag) return;
    if (status === 'ready') {
      status = 'playing';
      startTimer();
    }
    if (cell.mine) {
      cell.open = true;
      explodedIndex = index;
      finish(false);
      return;
    }
    const cfg = config();
    floodOpen(cells, cfg.rows, cfg.cols, index);
    if (isCleared(cells)) { finish(true); return; }
    render();
    saveGame();
  }

  // 開いた数字マス：周りの旗数が数字と合えば、残りの閉じたマスを開く
  function chord(index) {
    if (status !== 'playing' || !cells) return;
    const cfg = config();
    const cell = cells[index];
    if (!cell.open || cell.count === 0) return;
    const ns = neighborsOf(index, cfg.rows, cfg.cols);
    const flags = ns.filter((n) => cells[n].flag).length;
    if (flags !== cell.count) return;
    for (const n of ns) {
      if (!cells[n].open && !cells[n].flag) {
        if (cells[n].mine) {
          cells[n].open = true;
          explodedIndex = n;
          finish(false);
          return;
        }
        floodOpen(cells, cfg.rows, cfg.cols, n);
      }
    }
    if (isCleared(cells)) { finish(true); return; }
    render();
    saveGame();
  }

  function toggleFlag(index) {
    if (status === 'win' || status === 'lose') return;
    ensureBoard(index);
    const cell = cells[index];
    if (cell.open) return;
    cell.flag = !cell.flag;
    render();
    saveGame();
  }

  function handleTap(index) {
    if (flagMode) { toggleFlag(index); return; }
    if (cells && cells[index].open) { chord(index); return; }
    openCell(index);
  }

  // 長押しで旗（スマホ）／右クリックで旗（PC）
  let longPressTimer = null;
  let suppressClick = false;

  boardEl.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('.cell');
    if (!btn || e.pointerType === 'mouse') return;
    const index = Number(btn.dataset.index);
    longPressTimer = setTimeout(() => {
      suppressClick = true;
      toggleFlag(index);
      if (navigator.vibrate) navigator.vibrate(30);
    }, 400);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
    boardEl.addEventListener(type, () => {
      if (longPressTimer !== null) { clearTimeout(longPressTimer); longPressTimer = null; }
    });
  }
  boardEl.addEventListener('contextmenu', (e) => {
    const btn = e.target.closest('.cell');
    if (!btn) return;
    e.preventDefault();
    toggleFlag(Number(btn.dataset.index));
  });
  boardEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.cell');
    if (!btn) return;
    if (suppressClick) { suppressClick = false; return; }
    handleTap(Number(btn.dataset.index));
  });

  flagModeBtn.addEventListener('click', () => {
    flagMode = !flagMode;
    flagModeBtn.setAttribute('aria-pressed', String(flagMode));
    flagModeBtn.textContent = '🚩 旗モード：' + (flagMode ? 'ON' : 'OFF');
  });

  newGameBtn.addEventListener('click', () => newGame());
  difficultyBtns.forEach((btn) => {
    btn.addEventListener('click', () => newGame(btn.dataset.difficulty));
  });
  window.addEventListener('resize', render);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(); });

  // 途中盤面があれば復元、なければ新規
  if (loadGame()) {
    render();
    if (status === 'playing') startTimer();
    if (status === 'win') { messageEl.textContent = '🎉 クリア済み！ タイム ' + formatTime(elapsed); messageEl.className = 'message win'; }
    if (status === 'lose') { messageEl.textContent = '💥 ゲームオーバー'; messageEl.className = 'message lose'; }
  } else {
    newGame('beginner');
  }
}
