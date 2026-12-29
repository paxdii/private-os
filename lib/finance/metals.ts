// Coins and bars. One ledger unit is one piece; `quoteMultiplier` turns the
// futures price per troy ounce into the metal value of that piece. Pure
// functions, used by the booking dialog and the server.
import type { FinanceAsset } from './types';

export const OUNCE_GRAMS = 31.1034768;

export const METALS = {
  gold: { label: 'Gold', quote: 'GC=F' },
  silver: { label: 'Silber', quote: 'SI=F' },
  platinum: { label: 'Platin', quote: 'PL=F' },
  palladium: { label: 'Palladium', quote: 'PA=F' },
} as const;
export type MetalKey = keyof typeof METALS;
export const METAL_KEYS = Object.keys(METALS) as MetalKey[];

/** `fineGrams` is the pure metal in one piece, not its total weight. */
export type MetalDraft = { name: string; metal: MetalKey; fineGrams: number };

const OUNCE_FRACTIONS = [1, 1 / 2, 1 / 4, 1 / 10, 1 / 20, 1 / 25];

// Invoices round: half an ounce is printed as 15.55 g. Snap back to the exact
// fraction; gram bars (1 g, 5 g, 10 g …) are far enough away to stay as they are.
export function ouncesPerPiece(fineGrams: number): number {
  const ounces = fineGrams / OUNCE_GRAMS;
  return OUNCE_FRACTIONS.find((fraction) => Math.abs(ounces / fraction - 1) < 0.004) ?? ounces;
}

export function metalAsset({ name, metal, fineGrams }: MetalDraft): Partial<FinanceAsset> {
  return {
    name: name.trim(), cls: 'metals', identifier: METALS[metal].label, currency: 'EUR',
    metalYahooSymbol: METALS[metal].quote, quoteMultiplier: ouncesPerPiece(fineGrams), active: false,
  };
}

const nameKey = (name: string) => name.toLowerCase().replace(/½/g, '1/2').replace(/¼/g, '1/4').replace(/[^a-z0-9äöüß]/g, '');

/** The position this piece already belongs to: same metal, same fine weight, same name. */
export function findMetalAsset(assets: FinanceAsset[], draft: MetalDraft): FinanceAsset | undefined {
  const ounces = ouncesPerPiece(draft.fineGrams);
  return assets.find((asset) => asset.cls === 'metals' && !asset.importedDummy
    && (asset.metalYahooSymbol || asset.yahooSymbol) === METALS[draft.metal].quote
    && Math.abs((asset.quoteMultiplier ?? 1) / ounces - 1) < 0.004 && nameKey(asset.name) === nameKey(draft.name));
}

/** Fine weight of one ledger unit in grams, for metals priced per ounce. */
export function fineGramsOf(asset: Pick<FinanceAsset, 'cls' | 'quoteMultiplier'>): number | undefined {
  return asset.cls === 'metals' ? Math.round((asset.quoteMultiplier ?? 1) * OUNCE_GRAMS * 1000) / 1000 : undefined;
}
