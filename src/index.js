import { DurableObject } from "cloudflare:workers";
import { Party } from "./party.js";
export { Party };

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const code = url.searchParams.get("room") || "";
    if (!["/ws", "/party"].includes(url.pathname) || !/^[A-Z0-9]{5}$/.test(code))
      return new Response("Not found", { status: 404 });
    if (request.headers.get("Upgrade") !== "websocket")
      return new Response("Expected WebSocket", { status: 426 });
    const rooms = url.pathname === "/ws" ? env.ROOMS : env.PARTIES;
    return rooms.get(rooms.idFromName(code)).fetch(request);
  },
};

const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
// Card is row by row; 0 is the free square
const makeCard = () => {
  const cols = [0, 1, 2, 3, 4].map((c) =>
    shuffle([...Array(15)].map((_, i) => c * 15 + i + 1)).slice(0, 5));
  const card = [0, 1, 2, 3, 4].flatMap((r) => cols.map((col) => col[r]));
  card[12] = 0;
  return card;
};
const hasBingo = (card, called) => {
  const five = [0, 1, 2, 3, 4];
  const lines = [
    ...five.map((r) => five.map((c) => r * 5 + c)),
    ...five.map((c) => five.map((r) => r * 5 + c)),
    five.map((i) => i * 6),
    five.map((i) => i * 4 + 4),
  ];
  return lines.some((l) => l.every((i) => !card[i] || called.includes(card[i])));
};

export class Room extends DurableObject {
  async fetch(request) {
    const q = new URL(request.url).searchParams;
    const id = q.get("id") || "";
    const name = (q.get("name") || "").trim().slice(0, 20) || "Player";
    const [client, server] = Object.values(new WebSocketPair());
    const state = (await this.ctx.storage.get("state")) ||
      (q.has("create") ? { players: {}, called: [], winner: null, host: id } : null);

    let error = "";
    if (!state) error = "No room has that code.";
    else if (id.length < 16) error = "Could not join. Reload and try again.";
    else if (!state.players[id] && Object.keys(state.players).length >= 30)
      error = "That room is full.";
    if (error) {
      server.accept();
      server.send(JSON.stringify({ error }));
      server.close(1000);
    } else {
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ id });
      state.players[id] ||= { name, card: makeCard() };
      await this.save(state);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    const state = await this.ctx.storage.get("state");
    if (!state) return;
    const { id } = ws.deserializeAttachment();
    const isHost = state.host === id;

    if (message === "call" && isHost && !state.winner) {
      const left = [...Array(75)].map((_, i) => i + 1)
        .filter((n) => !state.called.includes(n));
      if (left.length) state.called.push(shuffle(left)[0]);
    } else if (message === "bingo" && !state.winner) {
      if (!hasBingo(state.players[id].card, state.called))
        return ws.send(JSON.stringify({ notice: "No line yet. Keep playing." }));
      state.winner = state.players[id].name;
    } else if (message === "new" && isHost) {
      state.called = [];
      state.winner = null;
      for (const p of Object.values(state.players)) p.card = makeCard();
    } else return;
    await this.save(state);
  }

  async webSocketClose(ws) {
    const state = await this.ctx.storage.get("state");
    if (state) await this.save(state, ws);
  }

  async save(state, leaving) {
    const sockets = this.ctx.getWebSockets()
      .filter((s) => s !== leaving && s.readyState === 1);
    const online = [...new Set(sockets.map((s) => s.deserializeAttachment().id))];
    if (online.length && !online.includes(state.host)) state.host = online[0];
    await this.ctx.storage.put("state", state);
    await this.ctx.storage.setAlarm(Date.now() + 86400000);
    for (const s of sockets) {
      const { id } = s.deserializeAttachment();
      s.send(JSON.stringify({
        card: state.players[id].card,
        called: state.called,
        winner: state.winner,
        host: state.host === id,
        players: online.map((p) => state.players[p].name),
      }));
    }
  }

  // Delete rooms left idle for a day
  async alarm() {
    if (!this.ctx.getWebSockets().length) await this.ctx.storage.deleteAll();
  }
}

