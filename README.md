# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/suntoro1988/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/suntoro1988/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A pre-token radar for DeFi protocols that record no token. Each one gets an implied value
(launch value × launch odds) fitted on the snapshot from TVL, 7-day growth and time with
no token, tested on tokens the fit never saw, and a priced farm plan with a net-per-hour verdict.

- `dashboard/radar.js` holds the whole model. `main.ts` runs it in Node to write `board.json`,
  and the page runs the same file again in the browser, then checks it matches.
- `dashboard/` is the page: sort any column, filter by verdict, family, chain and watchlist,
  pick a deposit, click a row for its value chain and step-by-step plan.
- `screenshots/` are taken from that page in Chromium.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=sygna1z3&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
