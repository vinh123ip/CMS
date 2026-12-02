import type { CartItemPayload, Variant } from '../../api/types';

export interface CartLine {
  key: string;
  variant: Variant;
  extraMilk: boolean;
  qty: number;
}

export function makeCartLineKey(variantId: string, extraMilk: boolean): string {
  return `${variantId}::${extraMilk ? 'extra' : 'std'}`;
}

export function addVariantToCart(
  lines: CartLine[],
  variant: Variant,
  extraMilk: boolean,
  qty = 1,
): CartLine[] {
  const effectiveExtraMilk = variant.allows_extra_milk ? extraMilk : false;
  const key = makeCartLineKey(variant.variant_id, effectiveExtraMilk);
  const existing = lines.find((line) => line.key === key);
  if (existing) {
    return lines.map((line) =>
      line.key === key
        ? { ...line, qty: Math.min(100, line.qty + qty) }
        : line,
    );
  }
  return [
    ...lines,
    {
      key,
      variant,
      extraMilk: effectiveExtraMilk,
      qty: Math.max(1, Math.min(100, qty)),
    },
  ];
}

export function updateCartLineQty(
  lines: CartLine[],
  key: string,
  delta: number,
): CartLine[] {
  return lines
    .map((line) =>
      line.key === key ? { ...line, qty: line.qty + delta } : line,
    )
    .filter((line) => line.qty > 0);
}

export function removeCartLine(lines: CartLine[], key: string): CartLine[] {
  return lines.filter((line) => line.key !== key);
}

export function calculateCartTotal(lines: CartLine[]): number {
  return lines.reduce(
    (sum, line) => sum + line.variant.unit_price_vnd * line.qty,
    0,
  );
}

export function toCartItemPayloads(lines: CartLine[]): CartItemPayload[] {
  return lines.map((line) => ({
    variant_id: line.variant.variant_id,
    extra_milk: line.extraMilk,
    qty: line.qty,
  }));
}
