import { DurableObject } from "cloudflare:workers";
import { Party } from "./party.js";
import { cartela, complete, randomPattern } from "../public/games.js";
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
export class Room extends DurableObject {
  async fetch(request) {
    const q = new URL(request.url).searchParams;
    const id = q.get("id") || "";
    const name = (q.get("name") || "").trim().slice(0, 20) || "Player";
    const [client, server] = Object.values(new WebSocketPair());
    const state = (await this.ctx.storage.get("state")) ||
      (q.has("create") ? { players: {}, called: [], winner: null, host: id } : null);

    if (state) state.pattern ||= randomPattern();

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
      state.players[id] ||= { name, card: null, no: null };
      await this.save(state);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    const state = await this.ctx.storage.get("state");
    if (!state) return;
    const { id } = ws.deserializeAttachment();
    const isHost = state.host === id;

    const pick = /^pick:(\d{1,3})$/.exec(message);
    if (pick) {
      const no = Number(pick[1]);
      if (no < 1 || no > 200 || state.called.length) return;
      const online = this.ctx.getWebSockets().map((s) => s.deserializeAttachment().id);
      for (const [other, p] of Object.entries(state.players)) {
        if (other === id || p.no !== no) continue;
        if (online.includes(other)) return ws.send(JSON.stringify({ notice: "That cartela is taken." }));
        p.no = p.card = null;
      }
      Object.assign(state.players[id], { no, card: cartela(no) });
    } else if (message === "call" && isHost && !state.winner && !(Date.now() < state.hold)) {
      const left = [...Array(75)].map((_, i) => i + 1)
        .filter((n) => !state.called.includes(n));
      if (left.length) state.called.push(shuffle(left)[0]);
    } else if (message.startsWith("bingo:") && !state.winner && !(Date.now() < state.hold)) {
      const me = state.players[id];
      if (!me.card) return;
      // Only the player's own ticks on called numbers count
      const ticks = message.slice(6).split(",").map(Number).filter((n) => state.called.includes(n));
      const ok = complete(me.card, ticks, state.pattern);
      state.verdict = { n: Date.now(), name: me.name, ok };
      state.hold = Date.now() + 3000;
      if (ok) state.winner = me.name;
    } else if (message === "new" && isHost) {
      state.called = [];
      state.winner = null;
      state.verdict = null;
      state.hold = 0;
      state.pattern = randomPattern();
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
        no: state.players[id].no,
        taken: online.map((p) => state.players[p].no).filter(Boolean),
        called: state.called,
        pattern: state.pattern,
        verdict: state.verdict || null,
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

