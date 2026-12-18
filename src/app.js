import { analyzeDeal, annualToMonthly, brl, pct, negotiationScript } from './deal.js';

// Example: Renegade Sahara 2026 (FIPE dez/2026) → Geely EX5 EM-i Max.
const DEFAULTS = {
  newCar: 'Geely EX5 EM-i Max',
  price: 215000,
  usedCar: 'Jeep Renegade Sahara 1.3 T270 2026',
  tradeInOffer: 96000,
  tradeInFipe: 132128,
  downPct: 70,
  installments: 18,
  monthlyRate: 0,
  fees: 0,
  opportunityAnnual: 13,
};

const form = document.getElementById('deal');
const out = document.getElementById('results');
const TEXT = new Set(['newCar', 'usedCar']);

// State lives in the URL hash (never sent to a server) so a deal can be bookmarked/shared.
function readState() {
  const params = new URLSearchParams(location.hash.slice(1));
  const state = { ...DEFAULTS };
  for (const [k, v] of params) if (k in state) state[k] = TEXT.has(k) ? v : Number(v);
  return state;
}

function writeState(state) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(state)) params.set(k, v);
  history.replaceState(null, '', `#${params}`);
}

function fillForm(state) {
  for (const [k, v] of Object.entries(state)) if (form.elements[k]) form.elements[k].value = v;
}

function formState() {
  const s = {};
  for (const k of Object.keys(DEFAULTS)) {
    const v = form.elements[k].value;
    s[k] = TEXT.has(k) ? v : Number(v) || 0;
  }
  return s;
}

function render(s) {
  const a = analyzeDeal({
    price: s.price,
    tradeInOffer: s.tradeInOffer,
    tradeInFipe: s.tradeInFipe,
    downPct: s.downPct / 100,
    installments: s.installments,
    monthlyRate: s.monthlyRate / 100,
    fees: s.fees,
    opportunityRate: annualToMonthly(s.opportunityAnnual / 100),
  });

  const band = a.band
    ? `<span class="badge ${a.band.key}">${a.band.label}</span>`
    : '';

  const targets = a.targets
    ? `<div class="card">
        <h2>Metas de negociação <small>(diferença a pagar)</small></h2>
        <div class="ladder">
          <div><span>Abrir pedindo</span><strong>${brl(a.targets.opening)}</strong><em>usado a 95% FIPE</em></div>
          <div class="goal"><span>Meta</span><strong>${brl(a.targets.target)}</strong><em>usado a 90% FIPE</em></div>
          <div><span>Limite</span><strong>${brl(a.targets.walkAway)}</strong><em>usado a 85% FIPE</em></div>
          <div class="now"><span>Proposta atual</span><strong>${brl(a.cashPrice)}</strong><em>${pct(a.pctOfFipe)} FIPE</em></div>
        </div>
        ${a.targets.moneyLeftOnTable > 0
          ? `<p class="warn">Aceitando a oferta atual você deixa pelo menos <strong>${brl(a.targets.moneyLeftOnTable)}</strong> na mesa.</p>`
          : `<p class="ok">A avaliação já está dentro ou acima da faixa de mercado.</p>`}
      </div>`
    : '';

  const financing = a.installments > 0
    ? `<div class="card">
        <h2>Financiamento</h2>
        <dl>
          <dt>Entrada em dinheiro</dt><dd>${brl(a.cashAtSigning)}</dd>
          <dt>Parcelas</dt><dd>${a.installments}× ${brl(a.installment)}</dd>
          <dt>Juros + tarifas</dt><dd>${brl(a.hiddenInterest)}</dd>
          <dt>Parcelas em valor de hoje</dt><dd>${brl(a.pvInstallments)}</dd>
          <dt>Quanto o financiamento vale pra você</dt><dd class="${a.financingBenefit >= 0 ? 'pos' : 'neg'}">${brl(a.financingBenefit)}</dd>
        </dl>
        <p class="hint">${a.financingBenefit >= 0
          ? `Um desconto à vista maior que <strong>${brl(a.financingBenefit)}</strong> é melhor que esse financiamento.`
          : `Esse financiamento custa mais do que seu dinheiro rende. Pagar à vista é melhor.`}</p>
      </div>`
    : '';

  out.innerHTML = `
    <div class="card hero">
      <span>Você paga além do usado</span>
      <strong>${brl(a.nominalDifference)}</strong>
      ${a.installments > 0 ? `<em>${brl(a.realDifference)} em valor de hoje</em>` : ''}
    </div>

    ${a.fipe > 0 ? `<div class="card">
      <h2>Avaliação do usado ${band}</h2>
      <div class="meter"><div style="width:${Math.min(100, (a.pctOfFipe || 0) * 100)}%"></div>
        <i style="left:85%"></i><i style="left:92%"></i></div>
      <p>${brl(a.tradeIn)} = <strong>${pct(a.pctOfFipe)}</strong> da FIPE. Faixa justa em troca: 85–92%.</p>
    </div>` : ''}

    ${targets}
    ${financing}

    <div class="card">
      <h2>O que dizer na loja</h2>
      <ol class="script">${negotiationScript(a, { newCar: s.newCar || undefined, usedCar: s.usedCar || undefined })
        .map((l) => `<li>${l}</li>`).join('')}</ol>
      <button type="button" id="copy">Copiar roteiro</button>
    </div>`;

  document.getElementById('copy').onclick = async (e) => {
    const text = [...out.querySelectorAll('.script li')].map((li) => li.textContent).join('\n\n');
    try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copiado!'; }
    catch { e.target.textContent = 'Não foi possível copiar'; }
  };
}

const initial = readState();
fillForm(initial);
render(initial);

form.addEventListener('input', () => {
  const s = formState();
  writeState(s);
  render(s);
});
