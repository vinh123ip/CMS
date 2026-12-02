import { describe, expect, it } from 'vitest';
import type { Variant } from '../api/types';
import {
  addVariantToCart,
  calculateCartTotal,
  toCartItemPayloads,
  updateCartLineQty,
} from '../features/pos/cart';

const CA_PHE_SUA_L: Variant = {
  variant_id: 'ca-phe-sua-l',
  name: 'Cà phê sữa',
  size: 'L',
  unit_price_vnd: 35000,
  allows_extra_milk: true,
};

describe('Giỏ hàng POS', () => {
  it('tách riêng hai dòng cùng size khi khác tùy chọn Nhiều sữa và tính tổng đúng 70.000 đ', () => {
    let lines = addVariantToCart([], CA_PHE_SUA_L, false, 1);
    lines = addVariantToCart(lines, CA_PHE_SUA_L, true, 1);

    expect(lines).toHaveLength(2);
    expect(lines[0].extraMilk).toBe(false);
    expect(lines[1].extraMilk).toBe(true);
    expect(calculateCartTotal(lines)).toBe(70000);
    expect(toCartItemPayloads(lines)).toEqual([
      { variant_id: 'ca-phe-sua-l', extra_milk: false, qty: 1 },
      { variant_id: 'ca-phe-sua-l', extra_milk: true, qty: 1 },
    ]);
  });

  it('gộp số lượng khi cùng variant và cùng tùy chọn, xóa dòng khi giảm về 0', () => {
    let lines = addVariantToCart([], CA_PHE_SUA_L, true, 1);
    lines = addVariantToCart(lines, CA_PHE_SUA_L, true, 2);
    expect(lines).toHaveLength(1);
    expect(lines[0].qty).toBe(3);

    lines = updateCartLineQty(lines, lines[0].key, -3);
    expect(lines).toHaveLength(0);
  });
});
