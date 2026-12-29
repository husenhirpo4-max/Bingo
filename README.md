# Bingo (single player and live multiplayer)

Run locally: `npm install`, then `npm run dev`.

Deploy:
1. Push these files (with the `src` and `public` folders) to a GitHub repository.
2. In Cloudflare: Workers & Pages > Create > Import a repository.
3. Keep the Worker name `bingo` and the deploy command `npx wrangler deploy`.

Every push to the main branch then redeploys the game.
