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
  canPayCash: 0, // most buyers can't pay the full price at once
};

const form = document.getElementById('deal');
const out = document.getElementById('results');
const bar = document.getElementById('bar');
const plan = document.getElementById('plan');
const dealerBtn = document.getElementById('dealerMode');

// Input kinds (data-kind): money and int accept digits only, decimal accepts a comma or a dot.
const KIND = {};
for (const k of Object.keys(DEFAULTS)) KIND[k] = form.elements[k].dataset.kind || 'text';

const intFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

function toDisplay(kind, v) {
  if (kind === 'text') return v;
  if (kind === 'money') return intFmt.format(v);
  if (kind === 'decimal') return String(v).replace('.', ',');
  return String(v);
}

function parse(kind, s) {
  if (kind === 'text') return s;
  if (kind === 'decimal') return Number(s.replace(',', '.').replace(/[^\d.]/g, '')) || 0;
  return Number(s.replace(/\D/g, '')) || 0;
}

// Reformat a money field as the user types ("96000" → "96.000"), keeping the caret after the same digit.
function reformatMoney(el) {
  const digitsBeforeCaret = el.value.slice(0, el.selectionStart).replace(/\D/g, '').length;
  const digits = el.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  el.value = digits ? intFmt.format(Number(digits)) : '';
  let pos = 0;
  for (let seen = 0; pos < el.value.length && seen < digitsBeforeCaret; pos++) {
    if (/\d/.test(el.value[pos])) seen++;
  }
  el.setSelectionRange(pos, pos);
}

// State lives in the URL hash (never sent to a server) so a deal can be bookmarked/shared.
let dealer = false;

function readState() {
  const params = new URLSearchParams(location.hash.slice(1));
  const state = { ...DEFAULTS };
  for (const [k, v] of params) if (k in state) state[k] = KIND[k] === 'text' ? v : Number(v) || 0;
  return { state, dealer: params.get('loja') === '1' };
}

function writeState(state) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(state)) params.set(k, v);
  if (dealer) params.set('loja', '1');
  history.replaceState(null, '', `#${params}`);
}

function fillForm(state) {
  for (const [k, v] of Object.entries(state)) {
    if (KIND[k] === 'bool') form.elements[k].checked = Boolean(v);
    else form.elements[k].value = toDisplay(KIND[k], v);
  }
}

function formState() {
  const s = {};
  for (const k of Object.keys(DEFAULTS)) {
    s[k] = KIND[k] === 'bool' ? Number(form.elements[k].checked) : parse(KIND[k], form.elements[k].value);
  }
  return s;
}

// In dealer mode, numbers that give away the buyer's limits are blurred until pressed and held.
const secret = (html) => dealer
  ? `<span class="secret" tabindex="0" role="button" aria-label="Valor oculto. Segure para ver">${html}</span>`
  : html;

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
          <div class="goal"><span>Meta</span><strong>${secret(brl(a.targets.target))}</strong><em>usado a 90% FIPE</em></div>
          <div><span>Limite</span><strong>${secret(brl(a.targets.walkAway))}</strong><em>usado a 85% FIPE</em></div>
          <div class="now"><span>Proposta atual</span><strong>${brl(a.cashPrice)}</strong><em>${pct(a.pctOfFipe)} FIPE</em></div>
        </div>
        ${a.targets.moneyLeftOnTable > 0
          ? `<p class="warn">Aceitando a oferta atual você deixa pelo menos <strong>${secret(brl(a.targets.moneyLeftOnTable))}</strong> na mesa.</p>`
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
          <dt>Quanto o financiamento vale pra você</dt><dd class="${a.financingBenefit >= 0 ? 'pos' : 'neg'}">${secret(brl(a.financingBenefit))}</dd>
        </dl>
        <p class="hint">${a.financingBenefit >= 0
          ? (s.canPayCash
            ? `Um desconto à vista maior que <strong>${secret(brl(a.financingBenefit))}</strong> é melhor que esse financiamento.`
            : `Esse financiamento vale <strong>${secret(brl(a.financingBenefit))}</strong> pra você, comparado a juros de mercado.
               <span class="if-cash">Se tiver o valor todo para pagar à vista, marque isso em “Seus dados” para comparar com um desconto.</span>`)
          : (s.canPayCash
            ? `Esse financiamento custa mais do que seu dinheiro rende. Pagar à vista é melhor.`
            : `Esse financiamento custa mais do que seu dinheiro rende. Compare o CET com outras linhas de crédito antes de fechar.`)}</p>
      </div>`
    : '';

  out.innerHTML = `
    ${dealer ? `<p class="mode-note">Modo loja: metas ocultas. Segure um valor borrado para ver.</p>` : ''}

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
      <ol class="script">${negotiationScript(a, { newCar: s.newCar || undefined, usedCar: s.usedCar || undefined, canPayCash: Boolean(s.canPayCash) })
        .map((l) => `<li>${l}</li>`).join('')}</ol>
      <button type="button" id="copy">Copiar roteiro</button>
    </div>`;

  bar.innerHTML = `<span>Você paga além do usado</span><strong>${brl(a.nominalDifference)}</strong>${band}`;
  watchHero();

  document.getElementById('copy').onclick = async (e) => {
    const text = [...out.querySelectorAll('.script li')].map((li) => li.textContent).join('\n\n');
    try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copiado!'; }
    catch { e.target.textContent = 'Não foi possível copiar'; }
  };
}

// Mobile: show the summary bar only while the big number at the top is scrolled out of view.
const heroObserver = 'IntersectionObserver' in window
  ? new IntersectionObserver(([entry]) => bar.classList.toggle('on', !entry.isIntersecting))
  : null;

function watchHero() {
  if (!heroObserver) return;
  heroObserver.disconnect();
  heroObserver.observe(out.querySelector('.hero'));
}

// Hold to reveal: pointer press, or Space/Enter for keyboard users.
const hideSecrets = () => out.querySelectorAll('.secret.show').forEach((el) => el.classList.remove('show'));
out.addEventListener('pointerdown', (e) => e.target.closest('.secret')?.classList.add('show'));
document.addEventListener('pointerup', hideSecrets);
document.addEventListener('pointercancel', hideSecrets);
out.addEventListener('contextmenu', (e) => { if (e.target.closest('.secret')) e.preventDefault(); });
out.addEventListener('keydown', (e) => {
  const el = e.target.closest('.secret');
  if (el && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); el.classList.add('show'); }
});
out.addEventListener('keyup', hideSecrets);
out.addEventListener('focusout', hideSecrets);

function setDealer(on) {
  dealer = on;
  document.body.classList.toggle('dealer', on);
  dealerBtn.setAttribute('aria-pressed', String(on));
  if (on) plan.open = false; // the FIPE value is enough to work out the limit
  const s = formState();
  writeState(s);
  render(s);
}

dealerBtn.addEventListener('click', () => setDealer(!dealer));

const initial = readState();
fillForm(initial.state);
setDealer(initial.dealer);

form.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.kind === 'money') reformatMoney(el);
  else if (el.dataset.kind === 'int') el.value = el.value.replace(/\D/g, '');
  const s = formState();
  writeState(s);
  render(s);
});
