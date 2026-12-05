import { orderGate, quoteGate } from './opportunity-sales-gates';

const READY = { hasPriceBook: true, productCount: 1, hasPrimaryContact: true };

describe('opportunity sales gates', () => {
  describe('quoteGate', () => {
    it('allows a deal at Propose with a book, products and a primary contact', () => {
      expect(quoteGate('Propose', READY).allowed).toBeTrue();
    });

    it('lists every step a deal is missing', () => {
      const gate = quoteGate('Qualify', { hasPriceBook: false, productCount: 0, hasPrimaryContact: false });
      expect(gate.allowed).toBeFalse();
      expect(gate.checklist?.filter(step => !step.done).length).toBe(4);
    });

    it('refuses a lost deal outright, and does not block on a stage the pipeline does not know', () => {
      expect(quoteGate('Closed Lost', READY).checklist).toBeUndefined();
      expect(quoteGate('Closed Lost', READY).allowed).toBeFalse();
      expect(quoteGate('Our Own Stage', READY).allowed).toBeTrue();
    });

    it('refuses a won deal and a deal with an order outright, saying which', () => {
      const won = quoteGate('Closed Won', READY);
      expect([won.allowed, won.checklist]).toEqual([false, undefined]);
      expect(won.reason).toBe('Quotes cannot be created because this opportunity is Closed Won.');
      expect(quoteGate('Closed Lost', READY).reason).toBe('Quotes cannot be created because this opportunity is Closed Lost.');
      const ordered = quoteGate('Negotiate', { ...READY, orderNumber: 'ORD-0007' });
      expect(ordered.allowed).toBeFalse();
      expect(ordered.reason).toBe('Quotes cannot be created because this opportunity already has an order (ORD-0007).');
      expect(quoteGate('Negotiate', { ...READY, orderNumber: null }).allowed).toBeTrue();
    });

  });

  describe('orderGate', () => {
    it('refuses until the deal is won, unordered and has products', () => {
      expect(orderGate('Propose', null, 1).allowed).toBeFalse();
      expect(orderGate('Closed Won', 'O-1', 1).reason).toContain('O-1');
      expect(orderGate('Closed Won', null, 0).allowed).toBeFalse();
      expect(orderGate('Closed Won', null, 1).allowed).toBeTrue();
    });
  });
});
