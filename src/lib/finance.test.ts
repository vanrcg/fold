import { describe, expect, it } from "vitest";
import {
  applyDepositToEnvelopes,
  applyExpenseToEnvelope,
  checkMaintainingBalance,
  deriveCappedTargetPercent,
  formatMoney,
  fromCentavos,
  getAllocatableInflow,
  getCurrencySymbol,
  getSpendableBalance,
  rebalanceEnvelopes,
  splitAmountByTargets,
  toCentavos,
  validateAllocationPercents,
} from "./finance";

describe("money conversion & formatting", () => {
  it("converts major units to integer centavos without float drift", () => {
    expect(toCentavos(100.5)).toBe(10050);
    expect(toCentavos(0.1 + 0.2)).toBe(30);
    expect(fromCentavos(10050)).toBe(100.5);
    expect(formatMoney(10050, "PHP")).toContain("100.50");
  });
});

describe("maintaining balance & spendable balance", () => {
  it("excludes maintaining balance from spendable balance", () => {
    expect(getSpendableBalance(1000000, 200000)).toBe(800000);
    expect(getSpendableBalance(150000, 200000)).toBe(0);
  });

  it("detects when an expense dips into maintaining balance", () => {
    const safe = checkMaintainingBalance(1000000, 200000, 800000);
    expect(safe).toEqual({
      dipsIntoMaintaining: false,
      newTotal: 200000,
      deficit: 0,
    });

    const dipping = checkMaintainingBalance(1000000, 200000, 850000);
    expect(dipping).toEqual({
      dipsIntoMaintaining: true,
      newTotal: 150000,
      deficit: 50000,
    });
  });
});

describe("allocation validation & dynamic splitting", () => {
  it("rejects total target percent above 100%", () => {
    const res = validateAllocationPercents([
      { categoryId: "a", targetPercent: 60 },
      { categoryId: "b", targetPercent: 50 },
    ]);
    expect(res.valid).toBe(false);
  });

  it("routes rounding remainder to unallocated when sum < 100%", () => {
    // 33% + 33% = 66% of 101 centavos -> floor(33.33)=33 each (66), unallocated = 35
    const res = splitAmountByTargets(101, [
      { categoryId: "food", targetPercent: 33 },
      { categoryId: "bills", targetPercent: 33 },
    ]);
    expect(res.allocations).toEqual({ food: 33, bills: 33 });
    expect(res.unallocated).toBe(35);
    expect(res.allocations.food + res.allocations.bills + res.unallocated).toBe(101);
  });

  it("distributes rounding remainder to largest-remainder targets when sum === 100%", () => {
    // 50% / 50% of 101 centavos -> 51 and 50, unallocated = 0
    const res = splitAmountByTargets(101, [
      { categoryId: "needs", targetPercent: 50 },
      { categoryId: "wants", targetPercent: 50 },
    ]);
    expect(res.unallocated).toBe(0);
    expect(res.allocations.needs + res.allocations.wants).toBe(101);

    // 33.33 / 33.33 / 33.34 of 100 centavos -> exact sum 100, unallocated = 0
    const thirds = splitAmountByTargets(100, [
      { categoryId: "a", targetPercent: 33.33 },
      { categoryId: "b", targetPercent: 33.33 },
      { categoryId: "c", targetPercent: 33.34 },
    ]);
    expect(thirds.unallocated).toBe(0);
    expect(thirds.allocations.a + thirds.allocations.b + thirds.allocations.c).toBe(100);
    expect(thirds.allocations.c).toBe(34);
  });

  it("rebalances only the spendable balance (excluding maintaining balance)", () => {
    const res = rebalanceEnvelopes(1000000, 200000, [
      { categoryId: "bills", targetPercent: 50 },
      { categoryId: "food", targetPercent: 30 },
      { categoryId: "savings", targetPercent: 20 },
    ]);
    expect(res.allocations).toEqual({
      bills: 400000,
      food: 240000,
      savings: 160000,
    });
    expect(res.unallocated).toBe(0);
  });

  it("auto-splits deposits into existing envelopes and deducts expenses from single envelope", () => {
    const afterDeposit = applyDepositToEnvelopes(
      { bills: 100000, food: 50000 },
      200000,
      [
        { categoryId: "bills", targetPercent: 50 },
        { categoryId: "food", targetPercent: 40 },
      ],
    );
    expect(afterDeposit.updatedEnvelopes).toEqual({
      bills: 200000,
      food: 130000,
    });
    expect(afterDeposit.addedUnallocated).toBe(20000);

    const afterExpense = applyExpenseToEnvelope(130000, 150000);
    expect(afterExpense).toEqual({
      newAllocated: -20000,
      overspentBy: 20000,
    });
  });

  it("refills maintaining reserve before auto-splitting inflow into envelopes", () => {
    // Card has 1,500 total vs 2,000 maintaining (500 deficit); deposit 1,000 -> 500 refill, 500 allocatable
    expect(getAllocatableInflow(150000, 200000, 100000)).toEqual({
      reserveTopUp: 50000,
      allocatable: 50000,
    });

    // Deposit smaller than deficit -> 100% goes to reserve, 0 allocatable
    expect(getAllocatableInflow(150000, 200000, 30000)).toEqual({
      reserveTopUp: 30000,
      allocatable: 0,
    });

    // Already above maintaining -> 0 reserve top-up, 100% allocatable
    expect(getAllocatableInflow(250000, 200000, 100000)).toEqual({
      reserveTopUp: 0,
      allocatable: 100000,
    });
  });

  it("resolves dynamic currency symbols cleanly", () => {
    expect(getCurrencySymbol("PHP")).toBe("₱");
    expect(getCurrencySymbol("USD")).toBe("$");
    expect(getCurrencySymbol("EUR")).toBe("€");
    expect(getCurrencySymbol("JPY")).toBe("¥");
  });

  it("derives target percent from exact amount and caps to remaining headroom", () => {
    // 3,500 of 10,000 with 40% used by others -> 35% (fits in 60% headroom)
    expect(deriveCappedTargetPercent(350000, 1000000, 40)).toBe(35);

    // 6,000 of 10,000 with 50% kept by unedited row -> capped to 50% headroom
    expect(deriveCappedTargetPercent(600000, 1000000, 50)).toBe(50);

    // 3,333.33 of 10,000 -> 33.33%
    expect(deriveCappedTargetPercent(333333, 1000000, 0)).toBe(33.33);

    // Zero spendable or zero amount -> 0%
    expect(deriveCappedTargetPercent(50000, 0, 0)).toBe(0);
    expect(deriveCappedTargetPercent(0, 1000000, 20)).toBe(0);
  });
});
