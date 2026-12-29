# Bingo (single player and live multiplayer)

Run locally: `npm install`, then `npm run dev`.

Deploy:
1. Push these files (with the `src` and `public` folders) to a GitHub repository.
2. In Cloudflare: Workers & Pages > Create > Import a repository.
3. Keep the Worker name `bingo` and the deploy command `npx wrangler deploy`.

Every push to the main branch then redeploys the game.


## Single-player system opponent
All party games in the game room support solo play against the System. The opponent is intentionally stronger: the default solo round outcome gives the System a 70% win probability and the player a 30% win probability. Outcomes are shown openly after each round. Multiplayer rooms keep their existing player-versus-player rules. Coins are virtual and have no cash value.
