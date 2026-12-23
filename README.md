# Holdfast (placeholder name)

A website that writes files into Solana transactions and rebuilds them in the browser. No server, no database, no program of its own.

    npm install
    npm run dev       # work on it
    npm run build     # dist/, ready for any static host
    npm run single    # dist-single/index.html, the whole site in one file

## Make it yours
- `src/brand.ts`: name, tagline, links, token, directory seed, opening film, hidden files
- `src/theme.css`: colours and fonts
- `src/ui/icons.tsx`: the `Logo` component. The tab icon and page title are in `index.html`
- `src/samples/`: the bundled samples. All artwork, sound and text in them was made for this project

## Before going live on Mainnet
1. Change `directorySeed` once. A new seed is a new, empty directory.
2. Visitors need an RPC that keeps history and returns memos. The shared public one does not, so publishing on Mainnet is blocked until a visitor sets their own. To offer one, put its address (restricted to your domain) in `clusters.mainnet.rpc` in `src/brand.ts` and set `publicRpc: false` there.
3. Have the code reviewed. `src/lib/writer.ts` holds a temporary key that carries SOL while a file is written.
4. Decide how you handle reports of illegal files: set `links.reportEmail` and add addresses to `hidden`.
