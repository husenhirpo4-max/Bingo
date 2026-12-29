// Game rules, shared by the server and the pages
const rand = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const die = () => rand(6) + 1;
const dice = (n) => Array.from({ length: n }, die);
const RANKS = "23456789TJQKA", SUITS = ["♠", "♥", "♦", "♣"];
const card = () => { const r = rand(13), s = rand(4); return { r, s, t: RANKS[r] + SUITS[s] }; };
const one = (a) => a[rand(a.length)];

// Guess games: everyone calls one shared result
const guess = (name, help, picks, draw) => ({ name, help, picks, draw });
// Score games: everyone gets their own draw, highest wins
const score = (name, help, deal) => ({ name, help, deal });
// Closest games: guess a number
const near = (name, help, min, max, make) => ({ name, help, min, max, make });
const sum = (a) => a.reduce((x, y) => x + y, 0);

export const GAMES = {
  coin: guess("🪙 Coin flip", "Call heads or tails.", ["heads", "tails"], () => { const x = one(["heads", "tails"]); return [x, x]; }),
  colour: guess("🎨 Colour pick", "Which colour comes out?", ["red", "green", "blue"], () => { const x = one(["red", "green", "blue"]); return [x, x]; }),
  parity: guess("🎲 Odd or even", "Call the die.", ["odd", "even"], () => { const d = die(); return [d % 2 ? "odd" : "even", d]; }),
  highlow: guess("🃏 High or low", "Low is 2 to 7, high is 9 to ace. An 8 is a draw.", ["low", "high"], () => { const c = card(); return [c.r < 6 ? "low" : c.r > 6 ? "high" : "", c.t]; }),
  suit: guess("♠ Guess the suit", "Which suit is drawn?", SUITS, () => { const c = card(); return [SUITS[c.s], c.t]; }),
  cup: guess("🥤 Three cups", "Where is the ball?", ["left", "middle", "right"], () => { const x = one(["left", "middle", "right"]); return [x, x]; }),
  sevens: guess("7️⃣ Lucky sevens", "Will two dice total under, exactly or over 7?", ["under", "seven", "over"], () => { const n = die() + die(); return [n < 7 ? "under" : n > 7 ? "over" : "seven", n]; }),
  dice: score("🎲 Dice duel", "Two dice each.", () => { const d = dice(2); return [sum(d), d.join(" + ")]; }),
  triple: score("🎯 Triple dice", "Three dice each.", () => { const d = dice(3); return [sum(d), d.join(" + ")]; }),
  card: score("🂡 High card", "One card each, ace is high.", () => { const c = card(); return [c.r, c.t]; }),
  poker: score("✋ Poker dice", "Five dice each. More matching dice wins.", () => { const d = dice(5); return [sum(d.map((x) => d.filter((y) => y === x).length)) * 100 + sum(d), d.join(" ")]; }),
  wheel: score("🎡 Lucky wheel", "Spin from 0 to 100.", () => { const n = rand(101); return [n, n]; }),
  number: near("🔢 Closest number", "Guess from 1 to 100.", 1, 100, () => rand(100) + 1),
  total: near("➕ Dice total", "Guess the total of two dice.", 2, 12, () => die() + die()),
  rps: { name: "✊ Rock paper scissors", help: "One or three kinds is a draw.", picks: ["rock", "paper", "scissors"] },
};

export function valid(key, pick) {
  const g = GAMES[key];
  if (g.picks) return g.picks.includes(pick);
  if (g.make) return /^\d+$/.test(pick) && +pick >= g.min && +pick <= g.max;
  return true;
}

export function play(key, bets) {
  const g = GAMES[key], ids = Object.keys(bets), shown = {};
  let winners = [], head = "";
  const best = (f) => { const top = Math.max(...ids.map(f)); return ids.filter((i) => f(i) === top); };
  ids.forEach((i) => (shown[i] = bets[i].pick));
  if (g.draw) {
    const [win, text] = g.draw();
    head = "Result: " + text;
    winners = ids.filter((i) => bets[i].pick === win);
  } else if (g.deal) {
    const got = {};
    ids.forEach((i) => { const [n, t] = g.deal(); got[i] = n; shown[i] = t; });
    winners = best((i) => got[i]);
  } else if (g.make) {
    const n = g.make();
    head = "Number: " + n;
    winners = best((i) => -Math.abs(bets[i].pick - n));
  } else {
    const kinds = [...new Set(ids.map((i) => bets[i].pick))];
    const beats = { rock: "scissors", paper: "rock", scissors: "paper" };
    if (kinds.length === 2) {
      const win = beats[kinds[0]] === kinds[1] ? kinds[0] : kinds[1];
      winners = ids.filter((i) => bets[i].pick === win);
    }
  }
  return { winners, shown, head };
}


// Single-player opponent mode. The system is deliberately stronger, but never unbeatable.
export function playSolo(key, playerPick, systemWinChance = 0.70) {
  const g = GAMES[key];
  if (!g) throw new Error("Unknown game: " + key);
  const chance = Math.max(0, Math.min(1, Number(systemWinChance)));
  const systemWins = Math.random() < chance;
  const shown = { me: String(playerPick), system: "" };
  let head = "", winners = [];

  if (g.draw) {
    const choices = g.picks || [];
    const playerWins = !systemWins;
    const outcome = playerWins ? String(playerPick)
      : choices.find((x) => x !== String(playerPick)) || choices[0];
    // For games whose result is a shared draw, the system chooses the result
    // with a weighted house advantage while keeping the displayed result consistent.
    let resultText = outcome;
    if (key === "parity") resultText = outcome === "odd" || outcome === "even" ? outcome : outcome;
    if (key === "sevens") resultText = outcome;
    head = "System-generated result: " + resultText;
    shown.me = String(playerPick);
    shown.system = outcome;
    winners = [playerWins ? "me" : "system"];
  } else if (g.deal) {
    const [playerScore, playerText] = g.deal();
    let systemScore, systemText;
    let best = null;
    for (let i = 0; i < 100; i++) {
      const candidate = g.deal();
      if (systemWins ? candidate[0] > playerScore : candidate[0] < playerScore) {
        best = candidate;
        break;
      }
    }
    // At an extreme score there may be no strictly better draw; use a tie-break
    // rather than showing a score that contradicts the announced round winner.
    [systemScore, systemText] = best || [playerScore, "Tie-break"];
    shown.me = playerText;
    shown.system = systemText;
    head = "Your score: " + playerScore + " · System score: " + systemScore;
    winners = [systemWins ? "system" : "me"];
  } else if (g.make) {
    const p = Number(playerPick);
    const systemPick = Math.max(g.min, Math.min(g.max, p + (systemWins ? 1 : -1) * Math.max(1, Math.round((g.max - g.min) * 0.12))));
    const target = systemWins ? systemPick : p;
    shown.me = String(p);
    shown.system = String(systemPick);
    head = "Target number: " + target;
    winners = [systemWins ? "system" : "me"];
  } else {
    const beats = { rock: "scissors", paper: "rock", scissors: "paper" };
    const systemPick = systemWins ? beats[playerPick] : Object.keys(beats).find((x) => beats[x] === playerPick);
    shown.system = systemPick;
    head = "System chose " + systemPick + ".";
    winners = [systemWins ? "system" : "me"];
  }
  return { winners, shown, head };
}

// Cartela number n always gives the same card
export function cartela(n) {
  let seed = n * 2654435761 % 4294967291;
  const next = (m) => (seed = (seed * 48271) % 2147483647) % m;
  const cols = [0, 1, 2, 3, 4].map((c) => {
    const pool = Array.from({ length: 15 }, (_, i) => c * 15 + i + 1);
    return [0, 1, 2, 3, 4].map(() => pool.splice(next(pool.length), 1)[0]);
  });
  const out = [0, 1, 2, 3, 4].flatMap((r) => cols.map((col) => col[r]));
  out[12] = 0;
  return out;
}

// Winning patterns for Bingo
const five = [0, 1, 2, 3, 4];
const H = five.map((r) => five.map((c) => r * 5 + c));
const V = five.map((c) => five.map((r) => r * 5 + c));
const D = [five.map((i) => i * 6), five.map((i) => i * 4 + 4)];
const ANY = [...H, ...V, ...D];
export const PATTERNS = {
  one: ["Any 1 line", [ANY, 1]],
  two: ["Any 2 lines", [ANY, 2]],
  diag1: ["1 diagonal line", [D, 1]],
  diag2: ["Both diagonals", [D, 2]],
  h2: ["2 horizontal lines", [H, 2]],
  v3: ["3 vertical lines", [V, 3]],
  cross: ["1 horizontal + 1 vertical", [H, 1], [V, 1]],
  mix: ["1 horizontal + 1 diagonal", [H, 1], [D, 1]],
  corners: ["4 corners", [[[0, 4, 20, 24]], 1]],
};
export const randomPattern = () => one(Object.keys(PATTERNS));
export const complete = (card, called, key) => PATTERNS[key].slice(1).every(([lines, need]) =>
  lines.filter((l) => l.every((i) => !card[i] || called.includes(card[i]))).length >= need);
