// Pure deal math — no DOM, so it runs in the browser and in `node --test`.
// All money in BRL (number), rates as monthly decimals (0.01 = 1% a.m.).

export const TRADE_IN_BANDS = [
  { min: 0.0, max: 0.8, key: 'bad', label: 'Muito baixa' },
  { min: 0.8, max: 0.85, key: 'low', label: 'Abaixo do mercado' },
  { min: 0.85, max: 0.92, key: 'fair', label: 'Justa' },
  { min: 0.92, max: Infinity, key: 'great', label: 'Excelente' },
];

/** Fixed installment (Price/PMT). Zero rate → simple division. */
export function installment(principal, monthlyRate, n) {
  if (n <= 0 || principal <= 0) return 0;
  if (!monthlyRate) return principal / n;
  const r = monthlyRate;
  return (principal * r) / (1 - Math.pow(1 + r, -n));
}

/** Present value of n equal payments, first one month from now. */
export function presentValue(payment, monthlyRate, n) {
  if (n <= 0 || payment <= 0) return 0;
  if (!monthlyRate) return payment * n;
  const r = monthlyRate;
  return (payment * (1 - Math.pow(1 + r, -n))) / r;
}

/** Converts an annual rate (0.14 = 14% a.a.) to an equivalent monthly rate. */
export function annualToMonthly(annual) {
  return Math.pow(1 + annual, 1 / 12) - 1;
}

export function rateTradeIn(pctOfFipe) {
  return TRADE_IN_BANDS.find((b) => pctOfFipe >= b.min && pctOfFipe < b.max);
}

/**
 * @param {object} d
 * @param {number} d.price            new car price (after any discount already given)
 * @param {number} d.tradeInOffer     dealer's offer for the used car (0 if none)
 * @param {number} d.tradeInFipe      FIPE value of the used car (0 if none)
 * @param {number} d.downPct          required down payment as share of price (0.7)
 * @param {number} d.installments     number of monthly installments (0 = cash)
 * @param {number} d.monthlyRate      financing rate per month (0 for "taxa zero")
 * @param {number} d.fees             fees added to the financed amount (TAC, IOF, seguro…)
 * @param {number} d.opportunityRate  what the buyer's money earns per month elsewhere
 */
export function analyzeDeal(d) {
  const price = d.price || 0;
  const tradeIn = d.tradeInOffer || 0;
  const fipe = d.tradeInFipe || 0;
  const n = d.installments || 0;
  const financing = n > 0;

  // Down payment: the trade-in counts toward it; anything above it reduces the financed part.
  const requiredDown = financing ? price * (d.downPct ?? 0) : price;
  const upfront = Math.min(price, Math.max(requiredDown, tradeIn));
  const cashAtSigning = Math.max(0, upfront - tradeIn);
  const financed = financing ? Math.max(0, price - upfront) + (d.fees || 0) : 0;

  const pmt = installment(financed, d.monthlyRate || 0, n);
  const totalInstallments = pmt * n;
  const pvInstallments = presentValue(pmt, d.opportunityRate || 0, n);

  // "Diferença": what leaves the buyer's pocket on top of the used car.
  const nominalDifference = cashAtSigning + totalInstallments;
  const realDifference = cashAtSigning + pvInstallments; // in today's money

  // How much the financing is worth vs. paying the same price in cash today.
  // A cash discount larger than this beats the financing offer.
  const cashPrice = Math.max(0, price - tradeIn);
  const financingBenefit = financing ? cashPrice - realDifference : 0;

  const pctOfFipe = fipe > 0 ? tradeIn / fipe : null;
  const band = pctOfFipe != null ? rateTradeIn(pctOfFipe) : null;

  // Negotiation targets, expressed as the difference to pay (price − trade-in).
  // tradeInAt is the trade-in value each target implies at the current price: context for
  // the buyer, not a separate number to negotiate (a price cut changes it).
  let targets = null;
  if (fipe > 0) {
    const opening = roundTo(price - fipe * 0.95, 500);
    const target = roundTo(price - fipe * 0.9, 500);
    const walkAway = roundTo(price - fipe * 0.85, 500);
    targets = {
      opening,
      target,
      walkAway,
      tradeInAt: { opening: price - opening, target: price - target, walkAway: price - walkAway },
      tradeInFair: [fipe * 0.85, fipe * 0.92],
      moneyLeftOnTable: Math.max(0, fipe * 0.85 - tradeIn),
    };
  }

  return {
    price,
    tradeIn,
    fipe,
    requiredDown,
    cashAtSigning,
    financed,
    installment: pmt,
    installments: n,
    totalInstallments,
    pvInstallments,
    hiddenInterest: totalInstallments - Math.max(0, financed - (d.fees || 0)),
    nominalDifference,
    realDifference,
    cashPrice,
    financingBenefit,
    pctOfFipe,
    band,
    targets,
  };
}

export function roundTo(value, step) {
  return Math.round(value / step) * step;
}

export const brl = (v) =>
  (v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

export const pct = (v, digits = 1) =>
  v == null ? '—' : `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: digits })}%`;

/**
 * A short script the buyer can say/send to the dealer (pt-BR), one line per moment of the talk.
 * Most buyers can't pay the full price at once, so the cash-discount question is only
 * included when `canPayCash` is true; otherwise the line asks only about the CET.
 * @returns {{moment: string, text: string}[]}
 */
export function negotiationScript(a, { newCar = 'o carro novo', usedCar = 'meu carro', canPayCash = false } = {}) {
  const lines = [];
  if (a.targets) {
    lines.push({
      moment: 'Para abrir',
      text: `A avaliação de ${brl(a.tradeIn)} no ${usedCar} é ${pct(a.pctOfFipe)} da FIPE (${brl(a.fipe)}). ` +
        `O mercado paga entre ${brl(a.targets.tradeInFair[0])} e ${brl(a.targets.tradeInFair[1])}, e tenho outras propostas nessa faixa.`,
    });
    lines.push({
      moment: 'Para propor',
      text: `Não quero discutir avaliação e desconto separados: quanto eu pago de diferença por ${newCar}? ` +
        `Fecho hoje se a diferença ficar em ${brl(a.targets.opening)}.`,
    });
  }
  if (a.installments > 0) {
    lines.push({
      moment: 'Sobre o financiamento',
      text: canPayCash
        ? `Se eu pagar à vista em vez de financiar, qual o desconto? A taxa zero vale uns ${brl(a.financingBenefit)} para mim, ` +
            `então só compensa se o desconto for maior que isso. E preciso do CET por escrito.`
        : `Preciso do CET por escrito, com TAC, IOF e seguro prestamista discriminados. ` +
            `Se algum desses estiver incluso, quero o valor sem ele.`,
    });
  }
  lines.push({
    moment: 'Se travar',
    text: 'Se o valor não fechar, podem incluir emplacamento, IPVA, wallbox instalado ou revisões?',
  });
  return lines;
}

/**
 * Where the current offer's difference to pay sits against the buyer's targets.
 * 'close': at or below the target. 'push': between target and walk-away. 'stop': above walk-away.
 * Returns null when there are no targets (no FIPE value) or no price yet.
 */
export function verdict(a) {
  if (!a.targets || a.price <= 0) return null;
  const d = a.cashPrice;
  const t = a.targets;
  const toTarget = Math.max(0, d - t.target);
  if (d <= t.target) return { key: 'close', toTarget, toWalkAway: 0 };
  if (d <= t.walkAway) return { key: 'push', toTarget, toWalkAway: 0 };
  return { key: 'stop', toTarget, toWalkAway: d - t.walkAway };
}

/**
 * Round-by-round summary of the dealer's offers, in "difference to pay" (price − trade-in).
 * @param {{price: number, tradeIn: number}[]} rounds  offers in the order they were made
 * @param {number|null} target  the buyer's target difference, or null if unknown
 * @returns rows with each round's difference and change vs. the previous round,
 *   the total the dealer has conceded, the gap to the target (> 0 = still above it),
 *   and the trend of the last round: 'moving' | 'slowing' | 'stalled' | 'worse' | null.
 */
export function offerHistory(rounds, target = null) {
  const diffs = rounds.map((r) => Math.max(0, (r.price || 0) - (r.tradeIn || 0)));
  const rows = rounds.map((r, i) => ({
    round: i + 1,
    price: r.price,
    tradeIn: r.tradeIn,
    difference: diffs[i],
    change: i > 0 ? diffs[i] - diffs[i - 1] : null,
  }));
  if (!rows.length) return { rows, totalConceded: 0, gapToTarget: null, trend: null };

  // A concession is a drop in the difference: positive = the dealer gave ground.
  const concessions = diffs.slice(1).map((d, i) => diffs[i] - d);
  const last = concessions.at(-1);
  let trend = null;
  if (last != null) {
    if (last < 0) trend = 'worse';
    else if (last === 0) trend = 'stalled';
    else if (concessions.length >= 2 && last < concessions.at(-2)) trend = 'slowing';
    else trend = 'moving';
  }

  return {
    rows,
    totalConceded: diffs[0] - diffs.at(-1),
    gapToTarget: target == null ? null : diffs.at(-1) - target,
    trend,
  };
}
