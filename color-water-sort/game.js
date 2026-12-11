"use strict";

const CAPACITY = 4;
const EMPTY_BOTTLES = 2;
const SAVE_KEY = "color-water-sort-v1";
const COLORS = [
  { name: "赤", value: "#ef476f", symbol: "●" },
  { name: "青", value: "#118ab2", symbol: "▲" },
  { name: "黄", value: "#f4b942", symbol: "■" },
  { name: "緑", value: "#2a9d8f", symbol: "◆" },
  { name: "紫", value: "#7b5ea7", symbol: "★" },
  { name: "橙", value: "#f97316", symbol: "♥" },
  { name: "桃", value: "#f78fb3", symbol: "✚" },
  { name: "水色", value: "#38bdf8", symbol: "☾" },
  { name: "茶", value: "#9c6644", symbol: "♣" },
];

function cloneState(state) {
  return state.map((bottle) => bottle.slice());
}

function topColor(bottle) {
  return bottle.length ? bottle[bottle.length - 1] : null;
}

function topRunLength(bottle) {
  if (!bottle.length) return 0;
  const color = topColor(bottle);
  let count = 0;
  for (let i = bottle.length - 1; i >= 0 && bottle[i] === color; i -= 1) count += 1;
  return count;
}

function isCompletedBottle(bottle) {
  return bottle.length === CAPACITY && bottle.every((color) => color === bottle[0]);
}

function isSolved(state) {
  return state.every((bottle) => bottle.length === 0 || isCompletedBottle(bottle));
}

function pourAmount(state, from, to) {
  if (from === to) return 0;
  const source = state[from];
  const destination = state[to];
  if (!source || !destination || source.length === 0 || destination.length >= CAPACITY) return 0;
  if (destination.length > 0 && topColor(destination) !== topColor(source)) return 0;
  return Math.min(topRunLength(source), CAPACITY - destination.length);
}

function applyPour(state, from, to) {
  const amount = pourAmount(state, from, to);
  if (!amount) return null;
  const next = cloneState(state);
  for (let i = 0; i < amount; i += 1) next[to].push(next[from].pop());
  return { state: next, amount };
}

function stateKey(state) {
  return state.map((bottle) => bottle.join(",")).sort().join("|");
}

function possibleMoves(state) {
  const moves = [];
  let emptyDestinationUsed = false;

  for (let from = 0; from < state.length; from += 1) {
    const source = state[from];
    if (!source.length || isCompletedBottle(source)) continue;

    for (let to = 0; to < state.length; to += 1) {
      if (from === to) continue;
      const destination = state[to];
      if (destination.length === 0) {
        // 空ボトル同士は対称なので、探索では最初の1本だけを使う。
        if (emptyDestinationUsed) continue;
        // 単色の山を空ボトルへ移すだけの手は盤面の意味を変えない。
        if (topRunLength(source) === source.length) continue;
      }
      const result = applyPour(state, from, to);
      if (!result) continue;
      moves.push(result.state);
      if (destination.length === 0) emptyDestinationUsed = true;
    }
  }
  return moves;
}

/**
 * 幅優先探索で解けるかを確認する。解ける場合は最短手数、解けない場合は -1。
 * 生成時の確認専用なので、探索数に上限を設けて画面が固まらないようにする。
 */
function solutionDepth(start, nodeLimit = 140000) {
  if (isSolved(start)) return 0;
  const seen = new Set([stateKey(start)]);
  let frontier = [start];
  let depth = 0;
  let nodes = 0;

  while (frontier.length) {
    const nextFrontier = [];
    for (const state of frontier) {
      nodes += 1;
      if (nodes > nodeLimit) return -1;
      for (const next of possibleMoves(state)) {
        if (isSolved(next)) return depth + 1;
        const key = stateKey(next);
        if (!seen.has(key)) {
          seen.add(key);
          nextFrontier.push(next);
        }
      }
    }
    frontier = nextFrontier;
    depth += 1;
  }
  return -1;
}

function shuffled(values, random = Math.random) {
  const result = values.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function fallbackPuzzle(colorCount, random = Math.random) {
  // 色とボトルの並びを入れ替えても解ける、確認済みの型。
  const colorOrder = shuffled(Array.from({ length: colorCount }, (_, i) => i), random);
  const bottles = [];
  for (let i = 0; i < colorCount; i += 1) {
    bottles.push([0, 1, 2, 3].map((offset) => colorOrder[(i + offset) % colorCount]));
  }
  return [...shuffled(bottles, random), [], []];
}

function generatePuzzle(colorCount, random = Math.random) {
  const minimumDepth = colorCount * 2 + 2;

  for (let attempt = 0; attempt < 90; attempt += 1) {
    const units = [];
    for (let color = 0; color < colorCount; color += 1) {
      for (let i = 0; i < CAPACITY; i += 1) units.push(color);
    }
    const mixed = shuffled(units, random);
    const state = [];
    for (let i = 0; i < colorCount; i += 1) {
      state.push(mixed.slice(i * CAPACITY, (i + 1) * CAPACITY));
    }
    state.push([], []);

    if (state.some(isCompletedBottle)) continue;
    const depth = solutionDepth(state);
    if (depth >= minimumDepth) return state;
  }

  return fallbackPuzzle(colorCount, random);
}

function colorCountForLevel(level) {
  return Math.min(3 + Math.max(0, level - 1), COLORS.length);
}

function isValidState(state, colorCount) {
  if (!Array.isArray(state) || state.length !== colorCount + EMPTY_BOTTLES) return false;
  const counts = Array(colorCount).fill(0);
  for (const bottle of state) {
    if (!Array.isArray(bottle) || bottle.length > CAPACITY) return false;
    for (const color of bottle) {
      if (!Number.isInteger(color) || color < 0 || color >= colorCount) return false;
      counts[color] += 1;
    }
  }
  return counts.every((count) => count === CAPACITY);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    CAPACITY,
    applyPour,
    colorCountForLevel,
    fallbackPuzzle,
    generatePuzzle,
    isCompletedBottle,
    isSolved,
    isValidState,
    pourAmount,
    solutionDepth,
    topRunLength,
  };
}

if (typeof document !== "undefined") {
  const board = document.querySelector("#board");
  const message = document.querySelector("#message");
  const levelValue = document.querySelector("#levelValue");
  const movesValue = document.querySelector("#movesValue");
  const clearsValue = document.querySelector("#clearsValue");
  const colorsValue = document.querySelector("#colorsValue");
  const undoButton = document.querySelector("#undoButton");
  const restartButton = document.querySelector("#restartButton");
  const newButton = document.querySelector("#newButton");
  const clearOverlay = document.querySelector("#clearOverlay");
  const clearText = document.querySelector("#clearText");
  const nextButton = document.querySelector("#nextButton");
  const stayButton = document.querySelector("#stayButton");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let game = loadGame() || createGame(1, 0);
  let selected = null;
  let animating = false;

  function createGame(level, clears) {
    const initial = generatePuzzle(colorCountForLevel(level));
    return {
      level,
      clears,
      initial,
      bottles: cloneState(initial),
      moves: 0,
      history: [],
      counted: false,
    };
  }

  function loadGame() {
    try {
      const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (!saved || !Number.isInteger(saved.level) || saved.level < 1) return null;
      const colorCount = colorCountForLevel(saved.level);
      if (!isValidState(saved.initial, colorCount) || !isValidState(saved.bottles, colorCount)) return null;
      if (!Number.isInteger(saved.moves) || saved.moves < 0) return null;
      if (!Number.isInteger(saved.clears) || saved.clears < 0) return null;
      const history = Array.isArray(saved.history)
        ? saved.history.filter((item) => item && isValidState(item.bottles, colorCount) && Number.isInteger(item.moves))
        : [];
      return {
        level: saved.level,
        clears: saved.clears,
        initial: cloneState(saved.initial),
        bottles: cloneState(saved.bottles),
        moves: saved.moves,
        history: history.slice(-200),
        counted: Boolean(saved.counted),
      };
    } catch {
      return null;
    }
  }

  function saveGame() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(game));
    } catch {
      // 保存できない環境でもゲーム自体は続けられるようにする。
    }
  }

  function setMessage(text) {
    message.textContent = text;
  }

  function bottleLabel(index, bottle) {
    if (!bottle.length) return `${index + 1}番のボトル、空`;
    const contents = bottle.map((color) => COLORS[color].name).join("、");
    const completed = isCompletedBottle(bottle) ? "、完成" : "";
    return `${index + 1}番のボトル、下から${contents}${completed}`;
  }

  function render() {
    const colorCount = colorCountForLevel(game.level);
    levelValue.textContent = game.level;
    movesValue.textContent = game.moves;
    clearsValue.textContent = game.clears;
    colorsValue.textContent = colorCount;
    undoButton.disabled = animating || game.history.length === 0;
    restartButton.disabled = animating || game.moves === 0;
    newButton.disabled = animating;

    board.replaceChildren();
    game.bottles.forEach((bottle, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "bottle";
      button.dataset.index = index;
      button.setAttribute("aria-label", bottleLabel(index, bottle));
      button.setAttribute("aria-pressed", String(selected === index));
      if (selected === index) button.classList.add("selected");
      if (isCompletedBottle(bottle)) button.classList.add("completed");

      const neck = document.createElement("span");
      neck.className = "neck";
      const glass = document.createElement("span");
      glass.className = "glass";
      const liquid = document.createElement("span");
      liquid.className = "liquid";

      bottle.forEach((color) => {
        const unit = document.createElement("span");
        unit.className = `unit pattern-${color % 4}`;
        unit.style.backgroundColor = COLORS[color].value;
        unit.textContent = COLORS[color].symbol;
        unit.setAttribute("aria-hidden", "true");
        liquid.append(unit);
      });

      const mark = document.createElement("span");
      mark.className = "complete-mark";
      mark.textContent = "✓";
      mark.setAttribute("aria-hidden", "true");

      glass.append(liquid);
      button.append(neck, glass, mark);
      button.addEventListener("click", () => handleBottleTap(index));
      board.append(button);
    });
  }

  function shakeBottle(index) {
    const element = board.querySelector(`[data-index="${index}"]`);
    if (!element) return;
    element.classList.remove("shake");
    void element.offsetWidth;
    element.classList.add("shake");
  }

  function animatePour(from, to, amount, color) {
    if (reducedMotion) return Promise.resolve();
    const source = board.querySelector(`[data-index="${from}"]`);
    const destination = board.querySelector(`[data-index="${to}"]`);
    if (!source || !destination || !source.animate) return Promise.resolve();

    source.classList.add("pouring");
    const sourceRect = source.getBoundingClientRect();
    const destinationRect = destination.getBoundingClientRect();
    const startX = sourceRect.left + sourceRect.width / 2 - 9;
    const startY = sourceRect.top - 8;
    const endX = destinationRect.left + destinationRect.width / 2 - 9;
    const endY = destinationRect.top - 4;
    const animations = [];

    for (let i = 0; i < amount; i += 1) {
      const droplet = document.createElement("span");
      droplet.className = "droplet";
      droplet.style.backgroundColor = COLORS[color].value;
      droplet.style.left = `${startX}px`;
      droplet.style.top = `${startY}px`;
      document.body.append(droplet);
      const animation = droplet.animate(
        [
          { transform: "translate(0, 0) scale(.75)", opacity: 0 },
          { transform: `translate(${(endX - startX) * .45}px, -34px) scale(1)`, opacity: 1, offset: .45 },
          { transform: `translate(${endX - startX}px, ${endY - startY}px) scale(.8)`, opacity: .95 },
        ],
        { duration: 340, delay: i * 55, easing: "cubic-bezier(.2,.7,.3,1)", fill: "both" },
      );
      animations.push(animation.finished.catch(() => {}).finally(() => droplet.remove()));
    }

    return Promise.all(animations);
  }

  async function handleBottleTap(index) {
    if (animating) return;
    if (isSolved(game.bottles)) {
      setMessage("クリア済みです。次のレベルか新しい問題を選んでください。");
      return;
    }

    if (selected === null) {
      if (!game.bottles[index].length) {
        setMessage("空のボトルは選べません。色水の入ったボトルを選んでください。");
        shakeBottle(index);
        return;
      }
      if (isCompletedBottle(game.bottles[index])) {
        setMessage("そのボトルは完成しています。");
        shakeBottle(index);
        return;
      }
      selected = index;
      setMessage(`${index + 1}番のボトルを選択中。移し先をタップしてください。`);
      render();
      return;
    }

    if (selected === index) {
      selected = null;
      setMessage("選択を解除しました。");
      render();
      return;
    }

    const from = selected;
    const result = applyPour(game.bottles, from, index);
    if (!result) {
      const destination = game.bottles[index];
      if (destination.length >= CAPACITY) {
        setMessage("そのボトルはいっぱいです。");
      } else {
        setMessage("一番上の色が同じボトルか、空のボトルへだけ移せます。");
      }
      shakeBottle(index);
      return;
    }

    const color = topColor(game.bottles[from]);
    animating = true;
    render();
    await animatePour(from, index, result.amount, color);

    game.history.push({ bottles: cloneState(game.bottles), moves: game.moves });
    if (game.history.length > 200) game.history.shift();
    game.bottles = result.state;
    game.moves += 1;
    selected = null;
    animating = false;

    if (isSolved(game.bottles)) {
      if (!game.counted) {
        game.clears += 1;
        game.counted = true;
      }
      saveGame();
      render();
      clearText.textContent = `レベル${game.level}を${game.moves}手でクリアしました。合計${game.clears}回クリアです。`;
      clearOverlay.hidden = false;
      nextButton.focus();
      return;
    }

    setMessage(`${result.amount}段移しました。次に移したいボトルを選んでください。`);
    saveGame();
    render();
  }

  undoButton.addEventListener("click", () => {
    if (animating || !game.history.length) return;
    const previous = game.history.pop();
    game.bottles = cloneState(previous.bottles);
    game.moves = previous.moves;
    selected = null;
    clearOverlay.hidden = true;
    setMessage("1手戻しました。");
    saveGame();
    render();
  });

  restartButton.addEventListener("click", () => {
    if (animating) return;
    game.bottles = cloneState(game.initial);
    game.moves = 0;
    game.history = [];
    selected = null;
    clearOverlay.hidden = true;
    setMessage("最初からやり直します。");
    saveGame();
    render();
  });

  newButton.addEventListener("click", () => {
    if (animating) return;
    game = createGame(game.level, game.clears);
    selected = null;
    clearOverlay.hidden = true;
    setMessage("新しい問題です。移したいボトルを選んでください。");
    saveGame();
    render();
  });

  nextButton.addEventListener("click", () => {
    game = createGame(game.level + 1, game.clears);
    selected = null;
    clearOverlay.hidden = true;
    setMessage(`レベル${game.level}です。色数は${colorCountForLevel(game.level)}色です。`);
    saveGame();
    render();
  });

  stayButton.addEventListener("click", () => {
    clearOverlay.hidden = true;
    setMessage("クリア済みです。次の問題は下のボタンから選べます。");
  });

  if (isSolved(game.bottles) && game.moves > 0) {
    setMessage("クリア済みの盤面です。新しい問題を選んでください。");
  }
  saveGame();
  render();
}
