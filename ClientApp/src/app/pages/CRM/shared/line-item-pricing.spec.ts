import { lineTotal, planPriceBookSwitch, rollupAmount, roundMoney, validateLineItem } from './line-item-pricing';

describe('line item pricing', () => {
  describe('lineTotal', () => {
    it('is quantity × sales price × (1 − discount / 100), to the cent', () => {
      expect(lineTotal(2, 50000, 10)).toBe(90000);
      expect(lineTotal(3, 19.99, 15)).toBe(50.97);
      expect(lineTotal(3, 0.1, 0)).toBe(0.3);
    });

    it('takes a 100% discount to zero and treats a missing discount as none', () => {
      expect(lineTotal(7, 4500, 100)).toBe(0);
      expect(lineTotal(2, 4500, 0)).toBe(9000);
      expect(lineTotal(2, 4500, undefined as any)).toBe(9000);
    });

    it('totals a free product at zero', () => {
      expect(lineTotal(5, 0, 0)).toBe(0);
    });
  });

  describe('validateLineItem', () => {
    it('refuses a zero, negative, blank or non-numeric quantity', () => {
      expect(validateLineItem({ quantity: 0, unitPrice: 10 })).toBe('Quantity must be 1 or more.');
      expect(validateLineItem({ quantity: -1, unitPrice: 10 })).toBe('Quantity must be 1 or more.');
      expect(validateLineItem({ quantity: '', unitPrice: 10 })).toBe('Quantity must be 1 or more.');
      expect(validateLineItem({ quantity: 'abc', unitPrice: 10 })).toBe('Quantity must be 1 or more.');
    });

    it('refuses a blank or negative sales price, and allows a zero one', () => {
      expect(validateLineItem({ quantity: 1, unitPrice: null })).toBe('Enter a sales price.');
      expect(validateLineItem({ quantity: 1, unitPrice: -0.01 })).toBe('Sales price cannot be negative.');
      expect(validateLineItem({ quantity: 1, unitPrice: 0 })).toBeNull();
    });

    it('allows a discount from 0% to exactly 100%, and refuses anything outside it', () => {
      expect(validateLineItem({ quantity: 1, unitPrice: 10, discount: 100 })).toBeNull();
      expect(validateLineItem({ quantity: 1, unitPrice: 10, discount: '' })).toBeNull();
      expect(validateLineItem({ quantity: 1, unitPrice: 10, discount: 100.01 })).toBe('Discount must be between 0% and 100%.');
      expect(validateLineItem({ quantity: 1, unitPrice: 10, discount: -5 })).toBe('Discount must be between 0% and 100%.');
    });
  });

  it('rolls line totals up to the cent', () => {
    expect(rollupAmount([{ totalPrice: 0.1 }, { totalPrice: 0.2 }])).toBe(0.3);
    expect(rollupAmount([])).toBe(0);
    expect(roundMoney(1.005)).toBe(1.01);
  });

  describe('planPriceBookSwitch', () => {
    const line = (id: string, productId: string, quantity: number, unitPrice: number, discount = 0) => ({
      id, productId, productName: `Product ${productId}`, pricebookEntryId: `old-${productId}`,
      quantity, unitPrice, discount, totalPrice: lineTotal(quantity, unitPrice, discount),
    });

    it('re-prices what the new book sells, keeping quantity and discount, and removes the rest', () => {
      const plan = planPriceBookSwitch(
        [line('a', 'p1', 2, 50000, 10), line('b', 'p2', 1, 8000)],
        [{ id: 'new-p1', productId: 'p1', listPrice: 65000 }, { id: 'new-p3', productId: 'p3', listPrice: 1 }],
      );

      expect(plan.kept).toEqual([jasmine.objectContaining({
        id: 'a', pricebookEntryId: 'new-p1', quantity: 2, unitPrice: 65000, discount: 10, totalPrice: 117000,
      })]);
      expect(plan.removed).toEqual([{ lineId: 'b', productName: 'Product p2' }]);
      expect([plan.amountBefore, plan.amountAfter]).toEqual([98000, 117000]);
    });

    it('removes every line when the new book sells none of them, and plans nothing for no lines', () => {
      expect(planPriceBookSwitch([line('a', 'p1', 1, 10)], [])).toEqual({
        kept: [], removed: [{ lineId: 'a', productName: 'Product p1' }], amountBefore: 10, amountAfter: 0,
      });
      expect(planPriceBookSwitch([], [{ id: 'e', productId: 'p1', listPrice: 1 }]))
        .toEqual({ kept: [], removed: [], amountBefore: 0, amountAfter: 0 });
    });

    it('does not change the lines it was given', () => {
      const lines = [line('a', 'p1', 1, 10)];
      planPriceBookSwitch(lines, [{ id: 'e', productId: 'p1', listPrice: 99 }]);
      expect(lines[0].unitPrice).toBe(10);
    });
  });
});
