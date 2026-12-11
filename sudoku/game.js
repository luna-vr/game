(function () {
  'use strict';

  var DIFFICULTIES = {
    easy: { label: '簡単', hints: 40 },
    normal: { label: '普通', hints: 32 },
    hard: { label: '難しい', hints: 26 }
  };
  var SAVE_KEY = 'sudoku-v1';
  var INITIAL_UNLOCKED = 6;
  var UNLOCK_STEP_CLEARS = 3;
  var UNLOCK_STEP_PUZZLES = 3;

  function hashSeed(text) {
    var h = 2166136261 >>> 0;
    var s = String(text);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function makeRng(seed) {
    var state = hashSeed(seed) || 1;
    return function () {
      state += 0x6D2B79F5;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(values, rng) {
    var result = values.slice();
    for (var i = result.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = result[i];
      result[i] = result[j];
      result[j] = tmp;
    }
    return result;
  }

  function range(n) {
    var values = [];
    for (var i = 0; i < n; i++) values.push(i);
    return values;
  }

  function generateSolvedGrid(rng) {
    var bands = shuffled(range(3), rng);
    var rows = [];
    bands.forEach(function (band) {
      shuffled(range(3), rng).forEach(function (offset) { rows.push(band * 3 + offset); });
    });
    var stacks = shuffled(range(3), rng);
    var cols = [];
    stacks.forEach(function (stack) {
      shuffled(range(3), rng).forEach(function (offset) { cols.push(stack * 3 + offset); });
    });
    var digits = shuffled([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
    var grid = new Array(81);
    for (var r = 0; r < 9; r++) {
      for (var c = 0; c < 9; c++) {
        var base = (rows[r] * 3 + Math.floor(rows[r] / 3) + cols[c]) % 9;
        grid[r * 9 + c] = digits[base];
      }
    }
    return grid;
  }

  function countSolutions(input, limit) {
    var grid = input.slice();
    var rowMask = new Array(9).fill(0);
    var colMask = new Array(9).fill(0);
    var boxMask = new Array(9).fill(0);
    var i, r, c, b, bit;

    for (i = 0; i < 81; i++) {
      var value = grid[i];
      if (!value) continue;
      r = Math.floor(i / 9); c = i % 9; b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
      bit = 1 << value;
      if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) return 0;
      rowMask[r] |= bit; colMask[c] |= bit; boxMask[b] |= bit;
    }

    var count = 0;
    function search() {
      if (count >= limit) return;
      var bestIndex = -1;
      var bestMask = 0;
      var bestCount = 10;
      for (var idx = 0; idx < 81; idx++) {
        if (grid[idx]) continue;
        var rr = Math.floor(idx / 9);
        var cc = idx % 9;
        var bb = Math.floor(rr / 3) * 3 + Math.floor(cc / 3);
        var mask = (~(rowMask[rr] | colMask[cc] | boxMask[bb])) & 0x3FE;
        var n = 0;
        var m = mask;
        while (m) { m &= m - 1; n++; }
        if (n === 0) return;
        if (n < bestCount) {
          bestCount = n;
          bestIndex = idx;
          bestMask = mask;
          if (n === 1) break;
        }
      }
      if (bestIndex === -1) {
        count++;
        return;
      }
      var row = Math.floor(bestIndex / 9);
      var col = bestIndex % 9;
      var box = Math.floor(row / 3) * 3 + Math.floor(col / 3);
      for (var digit = 1; digit <= 9; digit++) {
        var digitBit = 1 << digit;
        if (!(bestMask & digitBit)) continue;
        grid[bestIndex] = digit;
        rowMask[row] |= digitBit; colMask[col] |= digitBit; boxMask[box] |= digitBit;
        search();
        grid[bestIndex] = 0;
        rowMask[row] &= ~digitBit; colMask[col] &= ~digitBit; boxMask[box] &= ~digitBit;
        if (count >= limit) return;
      }
    }
    search();
    return count;
  }

  function generatePuzzle(difficulty, seed) {
    var config = DIFFICULTIES[difficulty];
    if (!config) throw new Error('Unknown difficulty: ' + difficulty);
    var rng = makeRng(seed);

    for (var attempt = 0; attempt < 300; attempt++) {
      var solution = generateSolvedGrid(rng);
      var puzzle = solution.slice();
      var hints = 81;
      var order = shuffled(range(81), rng);
      for (var i = 0; i < order.length && hints > config.hints; i++) {
        var index = order[i];
        var removed = puzzle[index];
        puzzle[index] = 0;
        if (countSolutions(puzzle, 2) !== 1) {
          puzzle[index] = removed;
        } else {
          hints--;
        }
      }
      if (hints === config.hints) {
        return { puzzle: puzzle, solution: solution, hints: hints, seed: String(seed), difficulty: difficulty };
      }
    }
    throw new Error('問題を生成できませんでした。もう一度お試しください。');
  }

  function unlockedCount(totalClears) {
    var clears = Math.max(0, Math.floor(Number(totalClears) || 0));
    return INITIAL_UNLOCKED + Math.floor(clears / UNLOCK_STEP_CLEARS) * UNLOCK_STEP_PUZZLES;
  }

  function isSolved(entries, solution) {
    if (!entries || !solution || entries.length !== 81 || solution.length !== 81) return false;
    for (var i = 0; i < 81; i++) if (entries[i] !== solution[i]) return false;
    return true;
  }

  var logic = {
    DIFFICULTIES: DIFFICULTIES,
    generatePuzzle: generatePuzzle,
    countSolutions: countSolutions,
    unlockedCount: unlockedCount,
    isSolved: isSolved
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = logic;
  if (typeof document === 'undefined') return;

  var els = {
    puzzleLabel: document.getElementById('puzzleLabel'),
    clearsValue: document.getElementById('clearsValue'),
    unlockedValue: document.getElementById('unlockedValue'),
    unlockHint: document.getElementById('unlockHint'),
    puzzleButtons: document.getElementById('puzzleButtons'),
    freeButton: document.getElementById('freeButton'),
    message: document.getElementById('message'),
    board: document.getElementById('board'),
    numberPad: document.getElementById('numberPad'),
    memoButton: document.getElementById('memoButton'),
    eraseButton: document.getElementById('eraseButton'),
    restartButton: document.getElementById('restartButton'),
    nextButton: document.getElementById('nextButton'),
    saveText: document.getElementById('saveText'),
    exportButton: document.getElementById('exportButton'),
    downloadButton: document.getElementById('downloadButton'),
    importButton: document.getElementById('importButton'),
    importFile: document.getElementById('importFile'),
    clearOverlay: document.getElementById('clearOverlay'),
    clearText: document.getElementById('clearText'),
    overlayNextButton: document.getElementById('overlayNextButton'),
    stayButton: document.getElementById('stayButton'),
    difficultyButtons: Array.prototype.slice.call(document.querySelectorAll('[data-difficulty]'))
  };

  var state = loadState() || createInitialState();
  var lastTap = { index: -1, time: 0 };

  function emptyNotes() {
    return Array.from({ length: 81 }, function () { return []; });
  }

  function createInitialState() {
    var initial = {
      version: 1,
      totalClears: 0,
      cleared: { easy: [], normal: [], hard: [] },
      cache: {},
      current: null
    };
    initial.current = makeCurrent('easy', 1, initial);
    return initial;
  }

  function puzzleSeed(difficulty, number) {
    return 'sudoku-v1-' + difficulty + '-' + number;
  }

  function getNumberedPuzzle(difficulty, number, targetState) {
    var key = difficulty + '-' + number;
    if (targetState.cache && targetState.cache[key]) return targetState.cache[key];
    var generated = generatePuzzle(difficulty, puzzleSeed(difficulty, number));
    if (!targetState.cache) targetState.cache = {};
    targetState.cache[key] = { puzzle: generated.puzzle, solution: generated.solution };
    return targetState.cache[key];
  }

  function makeCurrent(difficulty, number, targetState) {
    var data = getNumberedPuzzle(difficulty, number, targetState);
    return {
      mode: 'numbered',
      difficulty: difficulty,
      number: number,
      seed: puzzleSeed(difficulty, number),
      puzzle: data.puzzle.slice(),
      solution: data.solution.slice(),
      entries: data.puzzle.slice(),
      notes: emptyNotes(),
      selected: firstEmpty(data.puzzle),
      memoMode: false,
      completed: false
    };
  }

  function makeFreeCurrent(difficulty) {
    var seed = 'free-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    var generated = generatePuzzle(difficulty, seed);
    return {
      mode: 'free',
      difficulty: difficulty,
      number: null,
      seed: seed,
      puzzle: generated.puzzle,
      solution: generated.solution,
      entries: generated.puzzle.slice(),
      notes: emptyNotes(),
      selected: firstEmpty(generated.puzzle),
      memoMode: false,
      completed: false
    };
  }

  function firstEmpty(puzzle) {
    var index = puzzle.indexOf(0);
    return index === -1 ? 0 : index;
  }

  function sanitizeGrid(value, allowZero) {
    if (!Array.isArray(value) || value.length !== 81) return null;
    var result = [];
    for (var i = 0; i < 81; i++) {
      var n = Number(value[i]);
      if (!Number.isInteger(n) || n < (allowZero ? 0 : 1) || n > 9) return null;
      result.push(n);
    }
    return result;
  }

  function sanitizeState(raw) {
    if (!raw || typeof raw !== 'object' || !raw.current) return null;
    var current = raw.current;
    var difficulty = DIFFICULTIES[current.difficulty] ? current.difficulty : 'easy';
    var puzzle = sanitizeGrid(current.puzzle, true);
    var solution = sanitizeGrid(current.solution, false);
    var entries = sanitizeGrid(current.entries, true);
    if (!puzzle || !solution || !entries) return null;
    for (var i = 0; i < 81; i++) {
      if (puzzle[i] && puzzle[i] !== solution[i]) return null;
      if (puzzle[i]) entries[i] = puzzle[i];
    }
    if (countSolutions(puzzle, 2) !== 1) return null;

    var notes = emptyNotes();
    if (Array.isArray(current.notes)) {
      for (var n = 0; n < 81; n++) {
        if (Array.isArray(current.notes[n])) {
          notes[n] = current.notes[n].map(Number).filter(function (digit, pos, arr) {
            return Number.isInteger(digit) && digit >= 1 && digit <= 9 && arr.indexOf(digit) === pos;
          }).sort();
        }
        if (entries[n]) notes[n] = [];
      }
    }

    var cleared = { easy: [], normal: [], hard: [] };
    Object.keys(cleared).forEach(function (key) {
      if (raw.cleared && Array.isArray(raw.cleared[key])) {
        cleared[key] = raw.cleared[key].map(Number).filter(function (number, pos, arr) {
          return Number.isInteger(number) && number >= 1 && arr.indexOf(number) === pos;
        }).sort(function (a, b) { return a - b; });
      }
    });

    var cache = {};
    if (raw.cache && typeof raw.cache === 'object') {
      Object.keys(raw.cache).forEach(function (key) {
        var item = raw.cache[key];
        var cachedPuzzle = item && sanitizeGrid(item.puzzle, true);
        var cachedSolution = item && sanitizeGrid(item.solution, false);
        if (cachedPuzzle && cachedSolution) cache[key] = { puzzle: cachedPuzzle, solution: cachedSolution };
      });
    }

    var selected = Number(current.selected);
    if (!Number.isInteger(selected) || selected < 0 || selected > 80) selected = firstEmpty(puzzle);

    return {
      version: 1,
      totalClears: Math.max(0, Math.floor(Number(raw.totalClears) || 0)),
      cleared: cleared,
      cache: cache,
      current: {
        mode: current.mode === 'free' ? 'free' : 'numbered',
        difficulty: difficulty,
        number: current.mode === 'free' ? null : Math.max(1, Math.floor(Number(current.number) || 1)),
        seed: String(current.seed || ''),
        puzzle: puzzle,
        solution: solution,
        entries: entries,
        notes: notes,
        selected: selected,
        memoMode: Boolean(current.memoMode),
        completed: Boolean(current.completed) && isSolved(entries, solution)
      }
    };
  }

  function loadState() {
    try {
      var text = localStorage.getItem(SAVE_KEY);
      return text ? sanitizeState(JSON.parse(text)) : null;
    } catch (error) {
      return null;
    }
  }

  function saveState() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (error) {
      setMessage('保存できませんでした。ブラウザの保存容量を確認してください。');
    }
  }

  function setMessage(text) {
    els.message.textContent = text;
  }

  function currentLabel() {
    var current = state.current;
    return DIFFICULTIES[current.difficulty].label + (current.mode === 'free' ? ' フリー' : ' No.' + current.number);
  }

  function render() {
    var current = state.current;
    var unlocked = unlockedCount(state.totalClears);
    els.puzzleLabel.textContent = currentLabel();
    els.clearsValue.textContent = state.totalClears;
    els.unlockedValue.textContent = '各' + unlocked + '問';
    var remainder = UNLOCK_STEP_CLEARS - (state.totalClears % UNLOCK_STEP_CLEARS);
    els.unlockHint.textContent = 'あと' + remainder + '回クリアで各+3問';

    els.difficultyButtons.forEach(function (button) {
      button.classList.toggle('active', button.dataset.difficulty === current.difficulty);
      button.setAttribute('aria-pressed', button.dataset.difficulty === current.difficulty ? 'true' : 'false');
    });

    renderPuzzleButtons(unlocked);
    renderBoard();
    els.memoButton.textContent = 'メモ ' + (current.memoMode ? 'ON' : 'OFF');
    els.memoButton.classList.toggle('active', current.memoMode);
    els.memoButton.setAttribute('aria-pressed', current.memoMode ? 'true' : 'false');
    els.nextButton.hidden = !current.completed;
  }

  function renderPuzzleButtons(unlocked) {
    var current = state.current;
    els.puzzleButtons.innerHTML = '';
    for (var number = 1; number <= unlocked; number++) {
      (function (num) {
        var button = document.createElement('button');
        var cleared = state.cleared[current.difficulty].indexOf(num) !== -1;
        button.type = 'button';
        button.textContent = (cleared ? '✓ ' : '') + num;
        button.className = [
          current.mode === 'numbered' && current.number === num ? 'current' : '',
          cleared ? 'cleared' : ''
        ].join(' ').trim();
        button.setAttribute('aria-label', DIFFICULTIES[current.difficulty].label + ' No.' + num + (cleared ? ' クリア済み' : ''));
        button.addEventListener('click', function () { startNumbered(current.difficulty, num); });
        els.puzzleButtons.appendChild(button);
      })(number);
    }
  }

  function peersOf(index) {
    var row = Math.floor(index / 9);
    var col = index % 9;
    var peers = new Set();
    for (var i = 0; i < 9; i++) {
      peers.add(row * 9 + i);
      peers.add(i * 9 + col);
    }
    var boxRow = Math.floor(row / 3) * 3;
    var boxCol = Math.floor(col / 3) * 3;
    for (var r = 0; r < 3; r++) {
      for (var c = 0; c < 3; c++) peers.add((boxRow + r) * 9 + boxCol + c);
    }
    return peers;
  }

  function renderBoard() {
    var current = state.current;
    var selected = current.selected;
    var selectedValue = current.entries[selected];
    var peers = peersOf(selected);
    els.board.innerHTML = '';

    for (var i = 0; i < 81; i++) {
      (function (index) {
        var row = Math.floor(index / 9);
        var col = index % 9;
        var cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'cell';
        if (current.puzzle[index]) cell.classList.add('hint');
        if (peers.has(index)) cell.classList.add('peer');
        if (selectedValue && current.entries[index] === selectedValue) cell.classList.add('same');
        if (index === selected) cell.classList.add('selected');
        if (col === 2 || col === 5) cell.classList.add('box-right');
        if (row === 2 || row === 5) cell.classList.add('box-bottom');
        cell.setAttribute('aria-label', (row + 1) + '行' + (col + 1) + '列' + (current.entries[index] ? ' ' + current.entries[index] : ' 空き'));

        if (current.entries[index]) {
          cell.textContent = current.entries[index];
        } else if (current.notes[index].length) {
          var notes = document.createElement('span');
          notes.className = 'notes';
          for (var digit = 1; digit <= 9; digit++) {
            var note = document.createElement('span');
            note.textContent = current.notes[index].indexOf(digit) !== -1 ? digit : '';
            notes.appendChild(note);
          }
          cell.appendChild(notes);
        }

        cell.addEventListener('click', function () { handleCellTap(index); });
        cell.addEventListener('dblclick', function (event) {
          event.preventDefault();
          removeEntry(index);
        });
        els.board.appendChild(cell);
      })(i);
    }
  }

  function handleCellTap(index) {
    var now = Date.now();
    var isDouble = lastTap.index === index && now - lastTap.time <= 380;
    lastTap = { index: index, time: now };
    state.current.selected = index;
    if (isDouble) {
      removeEntry(index);
      lastTap = { index: -1, time: 0 };
      return;
    }
    saveState();
    render();
  }

  function removeEntry(index) {
    var current = state.current;
    current.selected = index;
    if (current.puzzle[index]) {
      setMessage('最初のヒント数字は消せません。');
      render();
      return;
    }
    if (current.entries[index]) {
      current.entries[index] = 0;
      current.completed = false;
      setMessage('数字を外しました。');
    } else if (current.notes[index].length) {
      current.notes[index] = [];
      setMessage('メモを消しました。');
    }
    saveState();
    render();
  }

  function inputDigit(digit) {
    var current = state.current;
    var index = current.selected;
    if (current.puzzle[index]) {
      setMessage('最初のヒント数字は変更できません。');
      return;
    }

    if (current.memoMode) {
      if (current.entries[index]) {
        setMessage('数字が入っているマスにはメモできません。');
        return;
      }
      var notes = current.notes[index];
      var pos = notes.indexOf(digit);
      if (pos === -1) notes.push(digit); else notes.splice(pos, 1);
      notes.sort();
      setMessage('メモを更新しました。');
    } else {
      current.entries[index] = digit;
      current.notes[index] = [];
      peersOf(index).forEach(function (peer) {
        var peerNotes = current.notes[peer];
        var notePos = peerNotes.indexOf(digit);
        if (notePos !== -1) peerNotes.splice(notePos, 1);
      });
      setMessage(digit + 'を入れました。');
      checkClear();
    }
    saveState();
    render();
  }

  function checkClear() {
    var current = state.current;
    if (current.completed || !isSolved(current.entries, current.solution)) return;
    current.completed = true;
    var beforeUnlocked = unlockedCount(state.totalClears);
    state.totalClears++;
    if (current.mode === 'numbered') {
      var list = state.cleared[current.difficulty];
      if (list.indexOf(current.number) === -1) {
        list.push(current.number);
        list.sort(function (a, b) { return a - b; });
      }
    }
    var afterUnlocked = unlockedCount(state.totalClears);
    var extra = afterUnlocked > beforeUnlocked ? ' 番号付き問題が各難易度' + afterUnlocked + '問まで解放されました！' : '';
    els.clearText.textContent = currentLabel() + 'をクリアしました。合計' + state.totalClears + '回クリアです。' + extra;
    els.clearOverlay.hidden = false;
    setMessage('クリア！おめでとうございます。');
  }

  function startNumbered(difficulty, number) {
    setMessage('問題を準備しています…');
    setTimeout(function () {
      try {
        state.current = makeCurrent(difficulty, number, state);
        saveState();
        render();
        setMessage(currentLabel() + 'です。マスを選んで数字を入れてください。');
      } catch (error) {
        setMessage(error.message);
      }
    }, 20);
  }

  function startFree(difficulty) {
    setMessage('フリー問題を生成しています…');
    setTimeout(function () {
      try {
        state.current = makeFreeCurrent(difficulty || state.current.difficulty);
        saveState();
        render();
        setMessage(currentLabel() + 'です。解は1つだけです。');
      } catch (error) {
        setMessage(error.message);
      }
    }, 20);
  }

  function goNext() {
    var current = state.current;
    els.clearOverlay.hidden = true;
    if (current.mode === 'free') {
      startFree(current.difficulty);
      return;
    }
    var next = current.number + 1;
    if (next <= unlockedCount(state.totalClears)) startNumbered(current.difficulty, next);
    else startFree(current.difficulty);
  }

  function buildNumberPad() {
    for (var digit = 1; digit <= 9; digit++) {
      (function (value) {
        var button = document.createElement('button');
        button.type = 'button';
        button.textContent = value;
        button.setAttribute('aria-label', value + 'を入力');
        button.addEventListener('click', function () { inputDigit(value); });
        els.numberPad.appendChild(button);
      })(digit);
    }
  }

  els.difficultyButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      var difficulty = button.dataset.difficulty;
      if (difficulty === state.current.difficulty) return;
      var number = state.current.mode === 'numbered' ? Math.min(state.current.number, unlockedCount(state.totalClears)) : 1;
      startNumbered(difficulty, number);
    });
  });

  els.freeButton.addEventListener('click', function () { startFree(state.current.difficulty); });
  els.memoButton.addEventListener('click', function () {
    state.current.memoMode = !state.current.memoMode;
    saveState();
    render();
    setMessage(state.current.memoMode ? 'メモモードです。候補数字をタップしてください。' : '通常入力に戻りました。');
  });
  els.eraseButton.addEventListener('click', function () { removeEntry(state.current.selected); });
  els.restartButton.addEventListener('click', function () {
    var current = state.current;
    current.entries = current.puzzle.slice();
    current.notes = emptyNotes();
    current.selected = firstEmpty(current.puzzle);
    current.completed = false;
    saveState();
    render();
    setMessage('最初からやり直します。');
  });
  els.nextButton.addEventListener('click', goNext);
  els.overlayNextButton.addEventListener('click', goNext);
  els.stayButton.addEventListener('click', function () { els.clearOverlay.hidden = true; });

  els.exportButton.addEventListener('click', function () {
    els.saveText.value = JSON.stringify(state);
    els.saveText.select();
    setMessage('セーブデータを書き出しました。文字列を保存してください。');
  });
  els.downloadButton.addEventListener('click', function () {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'sudoku-save.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    setMessage('セーブデータをファイル保存しました。');
  });
  els.importButton.addEventListener('click', function () { importSaveText(els.saveText.value); });
  els.importFile.addEventListener('change', function () {
    var file = els.importFile.files && els.importFile.files[0];
    if (!file) return;
    file.text().then(function (text) {
      els.saveText.value = text;
      importSaveText(text);
    }).catch(function () {
      setMessage('ファイルを読めませんでした。');
    });
  });

  function importSaveText(text) {
    try {
      var imported = sanitizeState(JSON.parse(text));
      if (!imported) throw new Error('invalid');
      state = imported;
      saveState();
      render();
      setMessage('セーブデータを読み込みました。');
    } catch (error) {
      setMessage('セーブデータを読み込めませんでした。内容を確認してください。');
    }
  }

  document.addEventListener('keydown', function (event) {
    if (event.target && (event.target.tagName === 'TEXTAREA' || event.target.tagName === 'INPUT')) return;
    var current = state.current;
    var index = current.selected;
    var row = Math.floor(index / 9);
    var col = index % 9;
    if (/^[1-9]$/.test(event.key)) {
      inputDigit(Number(event.key));
    } else if (event.key === 'Backspace' || event.key === 'Delete' || event.key === '0') {
      event.preventDefault();
      removeEntry(index);
    } else if (event.key.toLowerCase() === 'm') {
      els.memoButton.click();
    } else if (event.key.startsWith('Arrow')) {
      event.preventDefault();
      if (event.key === 'ArrowLeft') col = Math.max(0, col - 1);
      if (event.key === 'ArrowRight') col = Math.min(8, col + 1);
      if (event.key === 'ArrowUp') row = Math.max(0, row - 1);
      if (event.key === 'ArrowDown') row = Math.min(8, row + 1);
      current.selected = row * 9 + col;
      saveState();
      render();
    }
  });

  buildNumberPad();
  saveState();
  render();
})();
