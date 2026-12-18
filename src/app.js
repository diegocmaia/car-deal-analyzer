import { analyzeDeal, annualToMonthly, brl, pct, negotiationScript, offerHistory, verdict } from './deal.js';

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
const saveRoundBtn = document.getElementById('saveRound');
const exampleBox = document.getElementById('example');

// Input kinds (data-kind): money and int accept digits only, decimal accepts a comma or a dot.
const KIND = {};
for (const k of Object.keys(DEFAULTS)) KIND[k] = form.elements[k].dataset.kind || 'text';

const intFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

function toDisplay(kind, v) {
  if (kind === 'text') return v;
  if (kind === 'money') return v ? intFmt.format(v) : '';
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
let rounds = []; // dealer offers recorded so far: [{ price, tradeIn }]
let isExample = false; // the form still holds the sample deal from DEFAULTS

// Rounds go in the hash as "price-tradeIn" pairs joined by "_": rodadas=215000-96000_213000-100000
const encodeRounds = (list) => list.map((r) => `${r.price}-${r.tradeIn}`).join('_');
function decodeRounds(str) {
  if (!str) return [];
  return str.split('_')
    .map((pair) => pair.split('-').map(Number))
    .filter(([price, tradeIn]) => Number.isFinite(price) && Number.isFinite(tradeIn))
    .map(([price, tradeIn]) => ({ price, tradeIn }));
}

function readState() {
  const params = new URLSearchParams(location.hash.slice(1));
  const state = { ...DEFAULTS };
  for (const [k, v] of params) if (k in state) state[k] = KIND[k] === 'text' ? v : Number(v) || 0;
  return {
    state,
    dealer: params.get('loja') === '1',
    rounds: decodeRounds(params.get('rodadas')),
    // No hash at all means a first visit: the form shows the sample deal.
    isExample: !location.hash.slice(1) || params.get('ex') === '1',
  };
}

function writeState(state) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(state)) params.set(k, v);
  if (rounds.length) params.set('rodadas', encodeRounds(rounds));
  if (dealer) params.set('loja', '1');
  if (isExample) params.set('ex', '1');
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

// "?" button that opens a plain-language explanation (popover in index.html).
const help = (key) =>
  `<button type="button" class="help" popovertarget="h-${key}" aria-label="O que é isso?">?</button>`;

// What the verdict card says. In dealer mode the whole card is blurred, so plain values here.
const VERDICT = {
  close: {
    title: 'Bom negócio: pode fechar',
    text: () => 'A diferença está na sua meta ou abaixo dela. Peça tudo por escrito antes de assinar.',
  },
  push: {
    title: 'Aceitável: tente chegar na meta',
    text: (v) => `Está dentro do seu limite, mas ainda faltam ${brl(v.toTarget)} para a meta.`,
  },
  stop: {
    title: 'Acima do seu limite: não feche assim',
    text: (v) => `A diferença precisa cair ${brl(v.toWalkAway)} para chegar no seu limite, e ${brl(v.toTarget)} para a meta.`,
  },
};

function verdictCard(a) {
  if (a.price <= 0) return '';
  const v = verdict(a);
  if (!v) {
    return `<div class="card verdict none"><p>Preencha o <strong>valor FIPE do seu usado</strong> em “Seus dados” para saber se a proposta é boa.</p></div>`;
  }
  const body = `<strong class="verdict-title">${VERDICT[v.key].title}</strong><span class="verdict-text">${VERDICT[v.key].text(v)}</span>`;
  return dealer
    ? `<div class="card verdict"><span class="verdict-label">Veredito</span>${secret(body)}</div>`
    : `<div class="card verdict ${v.key}">${body}</div>`;
}

function heroCard(a) {
  if (a.price <= 0) {
    return `<div class="card hero"><span>Diferença a pagar ${help('diferenca')}</span>
      <p class="hint">Preencha o preço do carro novo e a avaliação do seu usado.</p></div>`;
  }
  const split = a.tradeIn > a.price
    ? `Seu usado vale mais que o carro novo: a loja deveria te pagar ${brl(a.tradeIn - a.price)}.`
    : `preço ${brl(a.price)} − seu usado ${brl(a.tradeIn)}`;
  const financed = a.installments > 0
    ? `<p class="hero-fin">Financiando: ${brl(a.cashAtSigning)} de entrada + ${a.installments}× ${brl(a.installment)}
        = <strong>${brl(a.nominalDifference)}</strong> no total
        <small>(${brl(a.realDifference)} em valor de hoje ${help('hoje')})</small></p>`
    : '';
  return `<div class="card hero">
    <span>Diferença a pagar ${help('diferenca')}</span>
    <strong>${brl(a.cashPrice)}</strong>
    <em>${split}</em>
    ${financed}
  </div>`;
}

// Change in difference to pay: a drop is good for the buyer.
const change = (v) => v === 0
  ? '<span class="muted">sem mudança</span>'
  : `<span class="${v < 0 ? 'pos' : 'neg'}">${v < 0 ? '−' : '+'}${brl(Math.abs(v))}</span>`;

const TREND = {
  moving: 'A loja ainda está cedendo. Continue negociando.',
  slowing: 'As concessões estão diminuindo: a loja pode estar perto do limite dela.',
  stalled: 'A loja não cedeu na última rodada. Tente outro argumento: uma proposta concorrente por escrito ou incluir itens (emplacamento, IPVA, revisões).',
  worse: 'A diferença subiu na última rodada. Peça para voltar à proposta anterior, por escrito.',
};

function isUnsaved(s) {
  const last = rounds.at(-1);
  return !last || last.price !== s.price || last.tradeIn !== s.tradeInOffer;
}

function roundsCard(s, a) {
  saveRoundBtn.disabled = !isUnsaved(s);
  saveRoundBtn.textContent = isUnsaved(s) ? `Registrar como rodada ${rounds.length + 1}` : 'Proposta registrada';
  if (!rounds.length) return '';

  const h = offerHistory(rounds, a.targets ? a.targets.target : null);
  const rows = h.rows.map((r) => `<tr><td>${r.round}ª</td><td>${brl(r.difference)}</td><td>${r.change == null ? '' : change(r.change)}</td></tr>`);
  if (isUnsaved(s)) {
    rows.push(`<tr class="draft"><td>Atual <small>não registrada</small></td><td>${brl(a.cashPrice)}</td>
      <td>${change(a.cashPrice - h.rows.at(-1).difference)}</td></tr>`);
  }

  const summary = [];
  if (h.rows.length > 1) summary.push(`A loja já cedeu <strong>${brl(h.totalConceded)}</strong> desde a primeira proposta.`);
  if (h.gapToTarget != null) {
    summary.push(h.gapToTarget > 0
      ? `Faltam <strong>${secret(brl(h.gapToTarget))}</strong> para a sua meta.`
      : 'A última rodada já está na sua meta.');
  }

  return `<div class="card">
    <h2>Rodadas <small>(diferença a pagar)</small></h2>
    <table class="rounds">
      <thead><tr><th>Rodada</th><th>Diferença</th><th>Variação</th></tr></thead>
      <tbody>${rows.join('')}</tbody>
    </table>
    ${summary.length ? `<p>${summary.join(' ')}</p>` : ''}
    ${h.trend ? `<p class="hint">${TREND[h.trend]}</p>` : ''}
    <div class="actions">
      <button type="button" class="link" data-act="undo">Apagar última rodada</button>
      <button type="button" class="link" data-act="clear">Limpar todas</button>
    </div>
  </div>`;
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
        <h2>Metas de negociação <small>(diferença a pagar)</small> ${help('metas')}</h2>
        <div class="ladder">
          <div><span>Abrir pedindo</span><strong>${brl(a.targets.opening)}</strong><em>pelo usado <b>${brl(a.targets.tradeInAt.opening)}</b></em><em>95% FIPE</em></div>
          <div class="goal"><span>Meta</span><strong>${secret(brl(a.targets.target))}</strong><em>pelo usado <b>${secret(brl(a.targets.tradeInAt.target))}</b></em><em>90% FIPE</em></div>
          <div><span>Limite</span><strong>${secret(brl(a.targets.walkAway))}</strong><em>pelo usado <b>${secret(brl(a.targets.tradeInAt.walkAway))}</b></em><em>85% FIPE</em></div>
          <div class="now"><span>Proposta atual</span><strong>${brl(a.cashPrice)}</strong><em>pelo usado <b>${brl(a.tradeIn)}</b></em><em>${pct(a.pctOfFipe)} FIPE</em></div>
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
          <dt>Parcelas em valor de hoje ${help('hoje')}</dt><dd>${brl(a.pvInstallments)}</dd>
          <dt>Quanto o financiamento vale pra você ${help('vale')}</dt><dd class="${a.financingBenefit >= 0 ? 'pos' : 'neg'}">${secret(brl(a.financingBenefit))}</dd>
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

    ${verdictCard(a)}
    ${heroCard(a)}

    ${roundsCard(s, a)}

    ${a.fipe > 0 ? `<div class="card">
      <h2>Avaliação do usado ${band} ${help('fipe')}</h2>
      <div class="meter"><div style="width:${Math.min(100, (a.pctOfFipe || 0) * 100)}%"></div>
        <i style="left:85%"><b>85%</b></i><i style="left:92%"><b>92%</b></i></div>
      <p>${brl(a.tradeIn)} = <strong>${pct(a.pctOfFipe)}</strong> da FIPE. Faixa justa em troca: 85–92%, ou seja, ${brl(a.fipe * 0.85)} a ${brl(a.fipe * 0.92)}.</p>
    </div>` : ''}

    ${targets}
    ${financing}

    <div class="card">
      <h2>O que dizer na loja</h2>
      <ol class="script">${negotiationScript(a, { newCar: s.newCar || undefined, usedCar: s.usedCar || undefined, canPayCash: Boolean(s.canPayCash) })
        .map((l) => `<li><span class="moment">${l.moment}</span><span class="say">${l.text}</span></li>`).join('')}</ol>
      <button type="button" id="copy">Copiar roteiro</button>
    </div>`;

  bar.innerHTML = `<span>Diferença a pagar</span><strong>${brl(a.cashPrice)}</strong>${band}`;
  watchHero();

  document.getElementById('copy').onclick = async (e) => {
    const text = [...out.querySelectorAll('.script .say')].map((el) => el.textContent).join('\n\n');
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

function update() {
  const s = formState();
  writeState(s);
  render(s);
}

saveRoundBtn.addEventListener('click', () => {
  const s = formState();
  if (!isUnsaved(s)) return;
  rounds.push({ price: s.price, tradeIn: s.tradeInOffer });
  update();
});

out.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'undo') rounds.pop();
  else if (act === 'clear' && confirm('Apagar todas as rodadas registradas?')) rounds = [];
  else return;
  update();
});

function showExample(on) {
  isExample = on;
  exampleBox.hidden = !on;
}

// Clear the sample deal. Keep the opportunity rate default: it's a sensible starting point.
document.getElementById('startFresh').addEventListener('click', () => {
  for (const k of Object.keys(DEFAULTS)) {
    const el = form.elements[k];
    if (KIND[k] === 'bool') el.checked = false;
    else el.value = k === 'opportunityAnnual' ? toDisplay('decimal', DEFAULTS[k]) : '';
  }
  rounds = [];
  showExample(false);
  plan.open = true;
  update();
  form.elements.newCar.focus();
});

document.getElementById('keepExample').addEventListener('click', () => {
  showExample(false);
  update();
});

const initial = readState();
fillForm(initial.state);
rounds = initial.rounds;
showExample(initial.isExample);
setDealer(initial.dealer);

form.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.kind === 'money') reformatMoney(el);
  else if (el.dataset.kind === 'int') el.value = el.value.replace(/\D/g, '');
  const s = formState();
  writeState(s);
  render(s);
});
