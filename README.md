# web3coverage crypto

Crypto prices, news and token unlocks from [web3coverage.com](https://web3coverage.com/?utm_source=obsidian&utm_medium=addon) in your notes.

## Code blocks

Prices for chosen coins.

````
```web3-prices
BTC, ETH, SOL
```
````

Leave the block empty to get the top 10 coins, or write `limit: 25` (up to 100). Coins outside the top 100 are listed as not found.

Latest headlines. Options are `limit` (up to 30) and `lang` (`en` or `ru`).

````
```web3-news
limit: 5
```
````

Token unlocks, dates in UTC. Options are `days` (up to 60) and `limit` (up to 50). The largest unlocks of the period are picked first, then sorted by date.

````
```web3-unlocks
days: 30
limit: 10
```
````

## Command

**Insert market brief** adds total market cap, BTC dominance, the Fear and Greed index, BTC, ETH and SOL prices and five headlines at the cursor. The command has no default hotkey.

## Data and privacy

The data is read-only and comes from the public web3coverage endpoint `https://web3coverage.com/mcp`. No API key or account is needed. Responses are cached for 2 minutes. The plugin sends network requests only to web3coverage.com and collects nothing. Links to the site carry utm tags only. Privacy policy: https://web3coverage.com/en/privacy.

## Install manually

Copy `main.js`, `manifest.json` and `styles.css` to `.obsidian/plugins/web-three-coverage-crypto/` in your vault.

## Contact

help@web3coverage.com.
