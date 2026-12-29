// TradingView names markets by exchange prefix, Yahoo by suffix.
const EXCHANGES: Record<string, string> = {
  DE: 'XETR', F: 'FWB', SG: 'SWB', MU: 'MUN', VI: 'VIE', L: 'LSE', SW: 'SIX', MI: 'MIL',
  PA: 'EURONEXT', AS: 'EURONEXT', BR: 'EURONEXT', LS: 'EURONEXT', MC: 'BME',
  CO: 'OMXCOP', ST: 'OMXSTO', HE: 'OMXHEX', OL: 'OSL', TO: 'TSX', HK: 'HKEX', T: 'TSE', AX: 'ASX',
};
const FUTURES: Record<string, string> = { GC: 'COMEX:GC1!', SI: 'COMEX:SI1!', PL: 'NYMEX:PL1!', PA: 'NYMEX:PA1!' };

/** Chart link for a Yahoo symbol, e.g. SPYL.L → LSE:SPYL, ETH-USD → ETHUSD. */
export function tradingViewUrl(yahooSymbol: string) {
  const symbol = yahooSymbol.toUpperCase();
  const future = symbol.endsWith('=F') ? FUTURES[symbol.slice(0, -2)] : undefined;
  const [, ticker, suffix] = symbol.match(/^(.+)\.([A-Z]+)$/) || [];
  const target = future
    || (ticker ? (EXCHANGES[suffix] ? `${EXCHANGES[suffix]}:${ticker}` : ticker)
      : /-(EUR|USD)$/.test(symbol) ? symbol.replace('-', '')
      : symbol.replace('-', '.'));
  return `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(target)}`;
}
