import { DurableObject } from "cloudflare:workers";

const rand = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const GAMES = ["coin", "dice", "card", "number", "rps"];
const RPS = { rock: "scissors", paper: "rock", scissors: "paper" };

// Returns { winners: [ids], text(id) }
function play(game, bets) {
  const ids = Object.keys(bets);
  const shown = {};
  let winners = [], head = "";
  const best = (score) => {
    const top = Math.max(...ids.map(score));
    return ids.filter((i) => score(i) === top);
  };
  if (game === "coin") {
    const side = rand(2) ? "heads" : "tails";
    head = "Coin: " + side;
    ids.forEach((i) => (shown[i] = bets[i].pick));
    winners = ids.filter((i) => bets[i].pick === side);
  } else if (game === "dice") {
    const roll = {};
    ids.forEach((i) => { const a = rand(6) + 1, b = rand(6) + 1; roll[i] = a + b; shown[i] = `${a} + ${b}`; });
    winners = best((i) => roll[i]);
  } else if (game === "card") {
    const deck = [...Array(52).keys()], got = {};
    ids.forEach((i) => {
      const c = deck.splice(rand(deck.length), 1)[0];
      got[i] = c % 13;
      shown[i] = "23456789TJQKA"[c % 13] + "♠♥♦♣"[Math.floor(c / 13)];
    });
    winners = best((i) => got[i]);
  } else if (game === "number") {
    const n = rand(100) + 1;
    head = "Secret number: " + n;
    ids.forEach((i) => (shown[i] = bets[i].pick));
    winners = best((i) => -Math.abs(Number(bets[i].pick) - n));
  } else {
    ids.forEach((i) => (shown[i] = bets[i].pick));
    const kinds = [...new Set(ids.map((i) => bets[i].pick))];
    if (kinds.length === 2) {
      const win = RPS[kinds[0]] === kinds[1] ? kinds[0] : kinds[1];
      winners = ids.filter((i) => bets[i].pick === win);
    }
  }
  return { winners, shown, head };
}

export class Party extends DurableObject {
  async fetch(request) {
    const q = new URL(request.url).searchParams;
    const id = q.get("id") || "";
    const name = (q.get("name") || "").trim().slice(0, 20) || "Player";
    const [client, server] = Object.values(new WebSocketPair());
    const state = (await this.ctx.storage.get("state")) ||
      (q.has("create") ? { players: {}, bets: {}, game: "coin", host: id, result: [], round: 0 } : null);
    const full = state && !state.players[id] && Object.keys(state.players).length >= 20;
    if (!state || full || id.length < 16) {
      server.accept();
      server.send(JSON.stringify({ error: full ? "That room is full." : "No room has that code." }));
      server.close(1000);
    } else {
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ id });
      state.players[id] ||= { name, coins: 1000 };
      await this.save(state);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    const state = await this.ctx.storage.get("state");
    if (!state) return;
    let m;
    try { m = JSON.parse(message); } catch { return; }
    const { id } = ws.deserializeAttachment();
    const me = state.players[id];
    const fail = (notice) => ws.send(JSON.stringify({ notice }));
    if (m.type === "game" && state.host === id && GAMES.includes(m.game)) {
      state.game = m.game;
      state.bets = {};
      state.result = [];
    } else if (m.type === "bet") {
      const amount = Number(m.amount);
      if (!Number.isInteger(amount) || amount < 1 || amount > me.coins)
        return fail("Bet from 1 up to your coins.");
      const pick = String(m.pick);
      const ok = state.game === "coin" ? ["heads", "tails"].includes(pick)
        : state.game === "rps" ? Object.hasOwn(RPS, pick)
        : state.game === "number" ? /^([1-9]\d?|100)$/.test(pick) : true;
      if (!ok) return fail("Make your choice first.");
      state.bets[id] = { amount, pick };
    } else if (m.type === "play" && state.host === id) {
      const ids = Object.keys(state.bets);
      if (ids.length < 2) return fail("At least 2 players must bet.");
      const { winners, shown, head } = play(state.game, state.bets);
      // Winners share the losers' bets in proportion to their own bet
      if (winners.length && winners.length < ids.length) {
        const losers = ids.filter((i) => !winners.includes(i));
        const pot = losers.reduce((s, i) => s + state.bets[i].amount, 0);
        const staked = winners.reduce((s, i) => s + state.bets[i].amount, 0);
        losers.forEach((i) => (state.players[i].coins -= state.bets[i].amount));
        let paid = 0;
        winners.forEach((i, n) => {
          const share = n === winners.length - 1 ? pot - paid
            : Math.floor((pot * state.bets[i].amount) / staked);
          paid += share;
          state.players[i].coins += share;
        });
      }
      const draw = !winners.length || winners.length === ids.length;
      state.result = [head, ...ids.map((i) =>
        `${state.players[i].name}: ${shown[i]}${!draw && winners.includes(i) ? " 🏆" : ""}`),
        draw ? "Draw. Bets returned." : ""].filter(Boolean);
      state.bets = {};
      state.round++;
      Object.values(state.players).forEach((p) => (p.coins ||= 1000));
    } else return;
    await this.save(state);
  }

  async webSocketClose(ws) {
    const state = await this.ctx.storage.get("state");
    if (state) await this.save(state, ws);
  }

  async save(state, leaving) {
    const sockets = this.ctx.getWebSockets().filter((s) => s !== leaving && s.readyState === 1);
    const online = [...new Set(sockets.map((s) => s.deserializeAttachment().id))];
    if (online.length && !online.includes(state.host)) state.host = online[0];
    await this.ctx.storage.put("state", state);
    await this.ctx.storage.setAlarm(Date.now() + 86400000);
    for (const s of sockets) {
      const { id } = s.deserializeAttachment();
      s.send(JSON.stringify({
        game: state.game, result: state.result, round: state.round,
        host: state.host === id, coins: state.players[id].coins, mine: state.bets[id] || null,
        players: online.map((p) => ({ name: state.players[p].name, coins: state.players[p].coins, ready: !!state.bets[p] })),
      }));
    }
  }

  async alarm() {
    if (!this.ctx.getWebSockets().length) await this.ctx.storage.deleteAll();
  }
}
