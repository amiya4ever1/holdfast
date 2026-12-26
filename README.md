# Holdfast (placeholder name)

A website that writes files into Solana transactions and rebuilds them in the browser. No server, no database, no program of its own.

    npm install
    npm run dev       # work on it
    npm run build     # dist/, ready for any static host
    npm run single    # dist-single/index.html, the whole site in one file

## Make it yours
- `src/brand.ts`: name, tagline, links, token, directory seed, hidden files
- `src/theme.css`: colours and fonts
- `src/ui/icons.tsx`: the `Logo` component. The tab icon, page title and link preview are in `index.html`, along with the site's address (https://www.getholdfast.site)
- `src/scene/train.ts`: the 3D scene on the home page. `poster.webp` and `poster-tall.webp` stand in for it where WebGL is missing
- `src/samples/`: the bundled samples. All artwork, sound and text in them was made for this project

## Switching Mainnet publishing on
The site opens on Mainnet. Slots, speed, prices, wallets and balances come from a free public endpoint. Files also need an RPC that keeps old transactions, so publishing waits until there is one:

1. Get an RPC address for Mainnet that serves `getSignaturesForAddress` and `getTransaction` with history.
2. In Vercel, add it as the environment variable `SOLANA_RPC_URL` for Production, then redeploy. `api/rpc.js` keeps it on the server and only answers this site.
3. Publish one small file and open it again before telling others.

A visitor can also enter an RPC of their own in the network settings.

## Before you announce it
1. Change `directorySeed` once. A new seed is a new, empty directory.
2. Have the code reviewed. `src/lib/writer.ts` holds a temporary key that carries SOL while a file is written.
3. Decide how you handle reports of illegal files: set `links.reportEmail` and add addresses to `hidden`.
