'use strict';

const SUITS = ['♠', '♥', '♦', '♣'];
const SUIT_NAMES = ['スペード', 'ハート', 'ダイヤ', 'クラブ'];
const RANK_LABELS = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const HAND_NAMES = [
  'ハイカード',
  'ワンペア',
  'ツーペア',
  'スリーカード',
  'ストレート',
  'フラッシュ',
  'フルハウス',
  'フォーカード',
  'ストレートフラッシュ',
  'ロイヤルストレートフラッシュ'
];
const ANTE = 10;
const MAX_BET = 300;
const STORAGE_KEY = 'draw-poker-v1';

function rankLabel(rank) {
  return RANK_LABELS[rank] || String(rank);
}

function createDeck() {
  const deck = [];
  for (let suit = 0; suit < 4; suit += 1) {
    for (let rank = 2; rank <= 14; rank += 1) {
      deck.push({ rank, suit, id: `${suit}-${rank}` });
    }
  }
  return deck;
}

function shuffle(deck, random = Math.random) {
  const result = deck.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function compareTiebreak(a, b) {
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function evaluateHand(cards) {
  if (!Array.isArray(cards) || cards.length !== 5) {
    throw new Error('手札は5枚必要です');
  }

  const ranks = cards.map((card) => card.rank).sort((a, b) => b - a);
  const flush = cards.every((card) => card.suit === cards[0].suit);
  const uniqueRanks = [...new Set(ranks)];
  let straightHigh = 0;

  if (uniqueRanks.length === 5) {
    if (uniqueRanks[0] - uniqueRanks[4] === 4) straightHigh = uniqueRanks[0];
    if (uniqueRanks.join(',') === '14,5,4,3,2') straightHigh = 5;
  }

  const counts = new Map();
  ranks.forEach((rank) => counts.set(rank, (counts.get(rank) || 0) + 1));
  const groups = [...counts.entries()]
    .map(([rank, count]) => ({ rank, count }))
    .sort((a, b) => b.count - a.count || b.rank - a.rank);
  const groupCounts = groups.map((group) => group.count).join(',');
  const groupedRanks = groups.map((group) => group.rank);

  let category;
  let tiebreak;

  if (straightHigh && flush && straightHigh === 14) {
    category = 9;
    tiebreak = [14];
  } else if (straightHigh && flush) {
    category = 8;
    tiebreak = [straightHigh];
  } else if (groupCounts === '4,1') {
    category = 7;
    tiebreak = groupedRanks;
  } else if (groupCounts === '3,2') {
    category = 6;
    tiebreak = groupedRanks;
  } else if (flush) {
    category = 5;
    tiebreak = ranks;
  } else if (straightHigh) {
    category = 4;
    tiebreak = [straightHigh];
  } else if (groupCounts === '3,1,1') {
    category = 3;
    tiebreak = groupedRanks;
  } else if (groupCounts === '2,2,1') {
    category = 2;
    tiebreak = groupedRanks;
  } else if (groupCounts === '2,1,1,1') {
    category = 1;
    tiebreak = groupedRanks;
  } else {
    category = 0;
    tiebreak = ranks;
  }

  return {
    category,
    name: HAND_NAMES[category],
    tiebreak,
    score: category * 10000000000 + tiebreak.reduce(
      (sum, rank, index) => sum + rank * (15 ** (4 - index)),
      0
    )
  };
}

function compareHands(a, b) {
  const evaluationA = Array.isArray(a) ? evaluateHand(a) : a;
  const evaluationB = Array.isArray(b) ? evaluateHand(b) : b;
  if (evaluationA.category !== evaluationB.category) {
    return evaluationA.category - evaluationB.category;
  }
  return compareTiebreak(evaluationA.tiebreak, evaluationB.tiebreak);
}

function distributePots(players) {
  const payouts = new Map(players.map((player) => [player.id, 0]));
  const levels = [...new Set(
    players.map((player) => player.totalBet).filter((amount) => amount > 0)
  )].sort((a, b) => a - b);
  let previous = 0;

  levels.forEach((level) => {
    const contributors = players.filter((player) => player.totalBet >= level);
    const amount = (level - previous) * contributors.length;
    const eligible = contributors.filter((player) => !player.folded);

    if (eligible.length === 0) {
      const share = Math.floor(amount / contributors.length);
      let remainder = amount - share * contributors.length;
      contributors.forEach((player) => {
        payouts.set(player.id, payouts.get(player.id) + share + (remainder > 0 ? 1 : 0));
        if (remainder > 0) remainder -= 1;
      });
    } else {
      const evaluations = eligible.map((player) => ({
        player,
        evaluation: evaluateHand(player.hand)
      }));
      evaluations.sort((a, b) => compareHands(b.evaluation, a.evaluation));
      const best = evaluations[0].evaluation;
      const winners = evaluations
        .filter((entry) => compareHands(entry.evaluation, best) === 0)
        .map((entry) => entry.player);
      const share = Math.floor(amount / winners.length);
      let remainder = amount - share * winners.length;
      winners.forEach((player) => {
        payouts.set(player.id, payouts.get(player.id) + share + (remainder > 0 ? 1 : 0));
        if (remainder > 0) remainder -= 1;
      });
    }
    previous = level;
  });

  return payouts;
}

function chooseDiscards(cards) {
  const evaluation = evaluateHand(cards);
  if (evaluation.category >= 4) return [];

  const counts = new Map();
  cards.forEach((card) => counts.set(card.rank, (counts.get(card.rank) || 0) + 1));
  const pairedRanks = [...counts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([rank]) => rank);

  if (pairedRanks.length > 0) {
    return cards
      .map((card, index) => (pairedRanks.includes(card.rank) ? -1 : index))
      .filter((index) => index >= 0);
  }

  const suitCounts = [0, 0, 0, 0];
  cards.forEach((card) => { suitCounts[card.suit] += 1; });
  const flushSuit = suitCounts.findIndex((count) => count === 4);
  if (flushSuit >= 0) {
    return cards
      .map((card, index) => (card.suit === flushSuit ? -1 : index))
      .filter((index) => index >= 0);
  }

  const unique = [...new Set(cards.map((card) => card.rank))].sort((a, b) => a - b);
  for (let start = 0; start < unique.length; start += 1) {
    const window = unique.filter((rank) => rank >= unique[start] && rank <= unique[start] + 4);
    const wheel = [14, 2, 3, 4, 5].filter((rank) => unique.includes(rank));
    const keepRanks = window.length === 4 ? window : (wheel.length === 4 ? wheel : null);
    if (keepRanks) {
      return cards
        .map((card, index) => (keepRanks.includes(card.rank) ? -1 : index))
        .filter((index) => index >= 0);
    }
  }

  const sortedIndexes = cards
    .map((card, index) => ({ card, index }))
    .sort((a, b) => b.card.rank - a.card.rank);
  const keep = new Set(sortedIndexes.slice(0, 2).map((entry) => entry.index));
  return cards.map((_, index) => index).filter((index) => !keep.has(index));
}

function estimateStrength(cards) {
  const evaluation = evaluateHand(cards);
  const base = [0.1, 0.34, 0.5, 0.64, 0.76, 0.82, 0.9, 0.96, 0.99, 1][evaluation.category];
  let bonus = ((evaluation.tiebreak[0] || 2) - 2) / 12 * 0.05;

  if (evaluation.category === 0) {
    const suitCounts = [0, 0, 0, 0];
    cards.forEach((card) => { suitCounts[card.suit] += 1; });
    if (Math.max(...suitCounts) === 4) bonus += 0.13;
    if (chooseDiscards(cards).length === 1) bonus += 0.08;
  }
  return Math.min(1, base + bonus);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    createDeck,
    shuffle,
    evaluateHand,
    compareHands,
    distributePots,
    chooseDiscards,
    estimateStrength
  };
}

if (typeof document !== 'undefined') {
  const cpuDefinitions = [
    { name: 'CPU・ミント', avatar: 'ミ', aggression: 0.35, looseness: 0.42 },
    { name: 'CPU・ルビー', avatar: 'ル', aggression: 0.72, looseness: 0.58 },
    { name: 'CPU・ソラ', avatar: 'ソ', aggression: 0.5, looseness: 0.3 }
  ];

  const saved = loadSaved();
  const players = [
    makePlayer(0, 'あなた', false, saved.chips, 0.5, 0.5),
    ...cpuDefinitions.map((cpu, index) => makePlayer(
      index + 1,
      cpu.name,
      true,
      1000,
      cpu.aggression,
      cpu.looseness,
      cpu.avatar
    ))
  ];

  const state = {
    phase: 'idle',
    deck: [],
    dealerIndex: 3,
    turnIndex: 0,
    currentBet: 0,
    selected: new Set(),
    handNumber: 0,
    timer: null,
    wins: saved.wins,
    hands: saved.hands
  };

  const elements = {
    playerChips: document.querySelector('#playerChips'),
    pot: document.querySelector('#pot'),
    currentBet: document.querySelector('#currentBet'),
    record: document.querySelector('#record'),
    cpuSeats: document.querySelector('#cpuSeats'),
    phaseLabel: document.querySelector('#phaseLabel'),
    message: document.querySelector('#message'),
    potChips: document.querySelector('#potChips'),
    playerState: document.querySelector('#playerState'),
    playerHandName: document.querySelector('#playerHandName'),
    playerCards: document.querySelector('#playerCards'),
    drawHint: document.querySelector('#drawHint'),
    mainControls: document.querySelector('#mainControls'),
    raiseControls: document.querySelector('#raiseControls'),
    refillButton: document.querySelector('#refillButton'),
    log: document.querySelector('#log'),
    helpButton: document.querySelector('#helpButton'),
    helpDialog: document.querySelector('#helpDialog'),
    closeHelp: document.querySelector('#closeHelp')
  };

  function makePlayer(id, name, isCpu, chips, aggression, looseness, avatar = 'あ') {
    return {
      id,
      name,
      isCpu,
      avatar,
      aggression,
      looseness,
      chips,
      hand: [],
      folded: false,
      roundBet: 0,
      totalBet: 0,
      acted: false,
      state: '待機中',
      winner: false,
      payout: 0
    };
  }

  function loadSaved() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return {
        chips: Number.isFinite(parsed.chips) ? Math.max(0, Math.floor(parsed.chips)) : 1000,
        wins: Number.isFinite(parsed.wins) ? Math.max(0, Math.floor(parsed.wins)) : 0,
        hands: Number.isFinite(parsed.hands) ? Math.max(0, Math.floor(parsed.hands)) : 0
      };
    } catch {
      return { chips: 1000, wins: 0, hands: 0 };
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        chips: players[0].chips,
        wins: state.wins,
        hands: state.hands
      }));
    } catch {
      // 保存できない環境でもゲーム自体は続けられるようにする。
    }
  }

  function format(number) {
    return Math.floor(number).toLocaleString('ja-JP');
  }

  function potAmount() {
    return players.reduce((sum, player) => sum + player.totalBet, 0);
  }

  function activePlayers() {
    return players.filter((player) => !player.folded);
  }

  function addLog(text) {
    const item = document.createElement('li');
    item.textContent = text;
    elements.log.append(item);
    while (elements.log.children.length > 40) elements.log.firstChild.remove();
    elements.log.scrollTop = elements.log.scrollHeight;
  }

  function setMessage(phase, message) {
    elements.phaseLabel.textContent = phase;
    elements.message.textContent = message;
  }

  function cardElement(card, className, faceDown = false) {
    const element = document.createElement('div');
    element.className = `card ${className}${faceDown ? ' back' : ''}`;
    if (faceDown || !card) {
      element.setAttribute('aria-label', '伏せられたカード');
      return element;
    }

    const red = card.suit === 1 || card.suit === 2;
    if (red) element.classList.add('red');
    element.setAttribute(
      'aria-label',
      `${SUIT_NAMES[card.suit]}の${rankLabel(card.rank)}`
    );
    element.innerHTML = `
      <span class="corner top"><span>${rankLabel(card.rank)}</span><span>${SUITS[card.suit]}</span></span>
      <span class="center-suit">${SUITS[card.suit]}</span>
      <span class="corner bottom"><span>${rankLabel(card.rank)}</span><span>${SUITS[card.suit]}</span></span>
    `;
    return element;
  }

  function renderCpuSeats() {
    elements.cpuSeats.replaceChildren();
    players.slice(1).forEach((player) => {
      const seat = document.createElement('article');
      seat.className = 'seat';
      if (state.turnIndex === player.id && state.phase.startsWith('bet')) {
        seat.classList.add('active-turn');
      }
      if (player.folded) seat.classList.add('folded');
      if (player.winner) seat.classList.add('winner');

      const showCards = state.phase === 'showdown' && !player.folded && player.hand.length === 5;
      const handName = showCards ? ` / ${evaluateHand(player.hand).name}` : '';
      seat.innerHTML = `
        <div class="seat-head">
          <span class="avatar">${player.avatar}</span>
          <strong>${player.name}</strong>
          ${state.dealerIndex === player.id && state.phase !== 'idle' ? '<span aria-label="ディーラー">D</span>' : ''}
        </div>
        <div class="seat-meta">チップ ${format(player.chips)} / ベット ${format(player.roundBet)}${handName}</div>
        <div class="seat-state">${player.state}</div>
      `;

      const cards = document.createElement('div');
      cards.className = 'mini-cards';
      const hand = player.hand.length ? player.hand : Array(5).fill(null);
      hand.forEach((card) => cards.append(cardElement(card, 'mini-card', !showCards)));
      seat.append(cards);
      elements.cpuSeats.append(seat);
    });
  }

  function renderPlayerCards() {
    elements.playerCards.replaceChildren();
    const player = players[0];
    const hand = player.hand.length ? player.hand : Array(5).fill(null);
    hand.forEach((card, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'card player-card';
      if (!card) {
        button.classList.add('back');
        button.disabled = true;
        button.setAttribute('aria-label', '伏せられたカード');
      } else {
        if (card.suit === 1 || card.suit === 2) button.classList.add('red');
        button.innerHTML = `
          <span class="corner top"><span>${rankLabel(card.rank)}</span><span>${SUITS[card.suit]}</span></span>
          <span class="center-suit">${SUITS[card.suit]}</span>
          <span class="corner bottom"><span>${rankLabel(card.rank)}</span><span>${SUITS[card.suit]}</span></span>
        `;
        button.setAttribute(
          'aria-label',
          `${SUIT_NAMES[card.suit]}の${rankLabel(card.rank)}${state.selected.has(index) ? '、交換予定' : ''}`
        );
      }

      const selectable = state.phase === 'draw' && !player.folded;
      button.disabled = !selectable;
      if (selectable) button.classList.add('selectable');
      if (state.selected.has(index)) button.classList.add('selected');
      button.addEventListener('click', () => {
        if (state.selected.has(index)) state.selected.delete(index);
        else state.selected.add(index);
        render();
      });
      elements.playerCards.append(button);
    });
  }

  function makeButton(label, onClick, className = '', disabled = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.className = className;
    button.disabled = disabled;
    button.addEventListener('click', onClick);
    return button;
  }

  function renderControls() {
    elements.mainControls.replaceChildren();
    elements.raiseControls.hidden = true;
    const player = players[0];
    const playerTurn = state.phase.startsWith('bet') && state.turnIndex === 0 && !player.folded;

    if (state.phase === 'idle' || state.phase === 'showdown') {
      elements.mainControls.append(makeButton(
        state.phase === 'idle' ? '配札して開始' : '次のゲーム',
        startHand,
        'primary',
        player.chips < ANTE
      ));
      if (player.chips < ANTE) {
        elements.mainControls.append(makeButton('チップを補充', refillChips));
      }
    } else if (state.phase === 'draw') {
      if (!player.folded) {
        elements.mainControls.append(makeButton(
          state.selected.size ? `${state.selected.size}枚交換する` : '交換しない',
          confirmDraw,
          'primary'
        ));
        elements.mainControls.append(makeButton('選択を解除', () => {
          state.selected.clear();
          render();
        }, '', state.selected.size === 0));
      } else {
        elements.mainControls.append(makeButton('CPUの交換中…', () => {}, '', true));
      }
    } else if (playerTurn) {
      const toCall = Math.max(0, state.currentBet - player.roundBet);
      if (toCall === 0) {
        elements.mainControls.append(makeButton('チェック', () => playerBetAction('check'), 'primary'));
      } else {
        elements.mainControls.append(makeButton(
          `コール ${format(Math.min(toCall, player.chips))}`,
          () => playerBetAction('call'),
          'primary'
        ));
      }
      elements.mainControls.append(makeButton('フォールド', () => playerBetAction('fold'), 'danger'));
      elements.raiseControls.hidden = false;
      elements.raiseControls.querySelectorAll('[data-raise]').forEach((button) => {
        const increment = Number(button.dataset.raise);
        const cost = state.currentBet + increment - player.roundBet;
        button.disabled = state.currentBet + increment > MAX_BET || cost > player.chips;
        button.onclick = () => playerBetAction('raise', increment);
      });
    } else {
      const current = players[state.turnIndex];
      elements.mainControls.append(makeButton(
        current && current.isCpu ? `${current.name}の番です…` : '進行中…',
        () => {},
        '',
        true
      ));
    }

    elements.refillButton.hidden = !(
      player.chips < 50 && (state.phase === 'idle' || state.phase === 'showdown')
    );
  }

  function render() {
    const player = players[0];
    elements.playerChips.textContent = format(player.chips);
    elements.pot.textContent = format(potAmount());
    elements.currentBet.textContent = format(state.currentBet);
    elements.record.textContent = `${format(state.wins)}勝 / ${format(state.hands)}戦`;
    elements.playerState.textContent = player.state;
    elements.playerHandName.textContent = player.hand.length === 5
      ? evaluateHand(player.hand).name
      : '';
    elements.drawHint.hidden = !(state.phase === 'draw' && !player.folded);

    const chipCount = Math.min(12, Math.ceil(potAmount() / 50));
    elements.potChips.replaceChildren(
      ...Array.from({ length: chipCount }, () => {
        const chip = document.createElement('span');
        chip.className = 'chip-dot';
        return chip;
      })
    );

    renderCpuSeats();
    renderPlayerCards();
    renderControls();
  }

  function clearTimer() {
    if (state.timer) window.clearTimeout(state.timer);
    state.timer = null;
  }

  function schedule(callback, delay = 700) {
    clearTimer();
    const handNumber = state.handNumber;
    state.timer = window.setTimeout(() => {
      if (handNumber === state.handNumber) callback();
    }, delay);
  }

  function refillChips() {
    players[0].chips += 1000;
    players[0].state = 'チップを補充しました';
    addLog('あなたのチップを1,000補充しました。');
    setMessage('準備完了', 'チップを補充しました。新しいゲームを始めましょう。');
    save();
    render();
  }

  function startHand() {
    clearTimer();
    if (players[0].chips < ANTE) {
      setMessage('チップ不足', 'チップを補充してから始めてください。');
      render();
      return;
    }

    state.handNumber += 1;
    state.dealerIndex = (state.dealerIndex + 1) % players.length;
    state.deck = shuffle(createDeck());
    state.currentBet = 0;
    state.selected.clear();

    players.forEach((player) => {
      if (player.isCpu && player.chips < 100) player.chips = 1000;
      player.hand = [];
      player.folded = false;
      player.roundBet = 0;
      player.totalBet = 0;
      player.acted = false;
      player.winner = false;
      player.payout = 0;
      player.state = 'アンティ10';
      player.chips -= ANTE;
      player.totalBet += ANTE;
    });

    for (let round = 0; round < 5; round += 1) {
      players.forEach((player) => player.hand.push(state.deck.pop()));
    }

    addLog(`第${state.handNumber}ゲーム開始。全員アンティ${ANTE}チップ。`);
    setMessage('交換前のベット', '手札を見て、チェック・コール・レイズ・フォールドを選んでください。');
    startBetting('bet1');
  }

  function nextActiveIndex(fromIndex) {
    for (let step = 1; step <= players.length; step += 1) {
      const index = (fromIndex + step) % players.length;
      if (!players[index].folded) return index;
    }
    return fromIndex;
  }

  function startBetting(phase) {
    state.phase = phase;
    state.currentBet = 0;
    players.forEach((player) => {
      player.roundBet = 0;
      player.acted = player.folded || player.chips === 0;
      if (!player.folded) player.state = 'ベット待ち';
    });
    state.turnIndex = nextActiveIndex(state.dealerIndex);
    render();
    continueBetting();
  }

  function bettingComplete() {
    const active = activePlayers();
    if (active.length <= 1) return true;
    return active.every((player) => (
      player.chips === 0 || (player.acted && player.roundBet === state.currentBet)
    ));
  }

  function findNextActor() {
    for (let step = 0; step < players.length; step += 1) {
      const index = (state.turnIndex + step) % players.length;
      const player = players[index];
      if (!player.folded && player.chips > 0 &&
          (!player.acted || player.roundBet < state.currentBet)) {
        return index;
      }
    }
    return -1;
  }

  function continueBetting() {
    if (activePlayers().length <= 1) {
      finishByFold();
      return;
    }
    if (bettingComplete()) {
      if (state.phase === 'bet1') startDraw();
      else showdown();
      return;
    }

    const actorIndex = findNextActor();
    if (actorIndex < 0) {
      if (state.phase === 'bet1') startDraw();
      else showdown();
      return;
    }
    state.turnIndex = actorIndex;
    const actor = players[actorIndex];
    if (actor.isCpu) {
      actor.state = '考え中…';
      render();
      schedule(() => cpuBetAction(actor), 650 + Math.random() * 450);
    } else {
      actor.state = 'あなたの番';
      setMessage(
        state.phase === 'bet1' ? '交換前のベット' : '交換後のベット',
        state.currentBet > actor.roundBet
          ? `${format(state.currentBet - actor.roundBet)}チップのコールが必要です。`
          : 'チェックするか、レイズできます。'
      );
      render();
    }
  }

  function moveChipsToBet(player, targetRoundBet) {
    const amount = Math.max(0, Math.min(targetRoundBet - player.roundBet, player.chips));
    player.chips -= amount;
    player.roundBet += amount;
    player.totalBet += amount;
    return amount;
  }

  function applyAction(player, action, increment = 0) {
    player.acted = true;
    if (action === 'fold') {
      player.folded = true;
      player.state = 'フォールド';
      addLog(`${player.name}はフォールドしました。`);
    } else if (action === 'check') {
      player.state = 'チェック';
      addLog(`${player.name}はチェックしました。`);
    } else if (action === 'call') {
      const paid = moveChipsToBet(player, state.currentBet);
      player.state = player.chips === 0 ? `オールイン ${format(player.roundBet)}` : `コール ${format(player.roundBet)}`;
      addLog(`${player.name}は${format(paid)}チップをコールしました。`);
    } else if (action === 'raise') {
      const target = Math.min(MAX_BET, state.currentBet + increment);
      const paid = moveChipsToBet(player, target);
      state.currentBet = Math.max(state.currentBet, player.roundBet);
      player.state = player.chips === 0 ? `オールイン ${format(player.roundBet)}` : `レイズ ${format(player.roundBet)}`;
      addLog(`${player.name}は${format(player.roundBet)}チップまでレイズしました（追加${format(paid)}）。`);
    }

    state.turnIndex = nextActiveIndex(player.id);
    render();
    schedule(continueBetting, player.isCpu ? 350 : 180);
  }

  function playerBetAction(action, increment = 0) {
    if (!state.phase.startsWith('bet') || state.turnIndex !== 0) return;
    applyAction(players[0], action, increment);
  }

  function cpuBetAction(player) {
    if (!state.phase.startsWith('bet') || state.turnIndex !== player.id || player.folded) return;

    const strength = estimateStrength(player.hand);
    const toCall = Math.max(0, state.currentBet - player.roundBet);
    const random = Math.random();
    const bluff = random < player.aggression * 0.06;

    if (toCall === 0) {
      const raiseChance = Math.max(0, (strength - 0.42) * 1.15) + player.aggression * 0.12;
      if ((random < raiseChance || bluff) && state.currentBet < MAX_BET && player.chips > 20) {
        const increment = strength > 0.78 && player.chips > 120 ? 50 : 20;
        applyAction(player, 'raise', increment);
      } else {
        applyAction(player, 'check');
      }
      return;
    }

    const potOdds = toCall / Math.max(1, potAmount() + toCall);
    const callThreshold = potOdds * (1.25 - player.looseness * 0.45) + 0.08;
    const canRaise = state.currentBet < MAX_BET && player.chips > toCall + 20;

    if ((strength > 0.72 || bluff) && canRaise && random < 0.35 + player.aggression * 0.45) {
      applyAction(player, 'raise', strength > 0.86 && player.chips > toCall + 100 ? 50 : 20);
    } else if (strength >= callThreshold || toCall <= 20 && strength > 0.18 || bluff) {
      applyAction(player, 'call');
    } else {
      applyAction(player, 'fold');
    }
  }

  function startDraw() {
    state.phase = 'draw';
    state.currentBet = 0;
    state.selected.clear();
    players.forEach((player) => {
      player.roundBet = 0;
      player.state = player.folded ? 'フォールド' : '交換待ち';
    });

    if (players[0].folded) {
      setMessage('カード交換', 'あなたはフォールドしました。CPUがカードを交換しています。');
      render();
      schedule(cpuDrawAndContinue, 800);
    } else {
      setMessage('カード交換', '交換したいカードを選んで、「交換する」を押してください。');
      addLog('カード交換の時間です。');
      render();
    }
  }

  function exchangeCards(player, indexes) {
    indexes.slice().sort((a, b) => a - b).forEach((index) => {
      player.hand[index] = state.deck.pop();
    });
    player.state = indexes.length ? `${indexes.length}枚交換` : '交換なし';
    addLog(`${player.name}は${indexes.length}枚交換しました。`);
  }

  function confirmDraw() {
    if (state.phase !== 'draw' || players[0].folded) return;
    exchangeCards(players[0], [...state.selected]);
    state.selected.clear();
    render();
    schedule(cpuDrawAndContinue, 550);
  }

  function cpuDrawAndContinue() {
    players.slice(1).forEach((player) => {
      if (!player.folded) exchangeCards(player, chooseDiscards(player.hand));
    });
    setMessage('交換後のベット', '新しい手札で、もう一度ベットします。');
    render();
    schedule(() => startBetting('bet2'), 750);
  }

  function finishByFold() {
    const winner = activePlayers()[0];
    if (!winner) return;
    const amount = potAmount();
    winner.chips += amount;
    winner.winner = true;
    winner.payout = amount;
    winner.state = `${format(amount)}チップ獲得`;
    state.phase = 'showdown';
    state.currentBet = 0;
    state.hands += 1;
    if (winner.id === 0) state.wins += 1;
    addLog(`${winner.name}がポット${format(amount)}チップを獲得しました。`);
    setMessage('ゲーム終了', `${winner.name}の勝ちです。ポット${format(amount)}チップを獲得しました。`);
    save();
    render();
  }

  function showdown() {
    state.phase = 'showdown';
    state.currentBet = 0;
    const payouts = distributePots(players);
    const winners = [];

    players.forEach((player) => {
      const payout = payouts.get(player.id) || 0;
      player.payout = payout;
      player.chips += payout;
      player.winner = payout > 0 && !player.folded;
      if (player.winner) winners.push(player);
      if (!player.folded) {
        player.state = `${evaluateHand(player.hand).name}${payout ? ` / +${format(payout)}` : ''}`;
      }
    });

    state.hands += 1;
    if (players[0].winner) state.wins += 1;

    const result = winners
      .map((player) => `${player.name}（${evaluateHand(player.hand).name}、+${format(player.payout)}）`)
      .join('、');
    addLog(`ショーダウン：${result}`);
    setMessage('ショーダウン', winners.length ? `${result} の勝ちです。` : '勝者がいませんでした。');
    save();
    render();
  }

  elements.refillButton.addEventListener('click', refillChips);
  elements.helpButton.addEventListener('click', () => {
    if (typeof elements.helpDialog.showModal === 'function') elements.helpDialog.showModal();
    else elements.helpDialog.setAttribute('open', '');
  });
  elements.closeHelp.addEventListener('click', () => elements.helpDialog.close());

  if (players[0].chips < ANTE) {
    setMessage('チップ不足', 'チップを補充してから新しいゲームを始めましょう。');
  }
  addLog('ドローポーカーへようこそ。アンティは10チップです。');
  render();
}
