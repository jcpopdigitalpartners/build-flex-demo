'use client';

import { useState, type FormEvent } from 'react';

import briefs from './briefs.json';
import './workspace.css';
import records from './synthetic-sales.json';

function textField(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function normalize(record: Record<string, unknown>) {
  const field = (key: string) => textField(record[key]);
  const number = (key: string) => typeof record[key] === 'number' ? record[key] : 0;
  return {
    id: field('id'), account: field('account'), rep: field('rep'),
    region: field('region'), stage: field('stage'), usd: number('usd'),
    workflow: field('workflow'), segment: field('segment'), hardware: field('hardware'),
    pilot: field('pilot'), priority: field('priority'), alternative: field('alternative'),
    headline: field('headline'), buyer: field('buyer'), blocker: field('blocker'),
    closeDate: field('closeDate'), users: number('users'), sites: number('sites'),
    monthlyTasks: number('monthlyTasks'), minutesPerTask: number('minutesPerTask'),
    synthetic: true,
  };
}
const deals = records.map(normalize);
type Deal = ReturnType<typeof normalize>;
const openDeals = deals.filter((d) => d.stage !== 'Won' && d.stage !== 'Lost');
const enterprise = openDeals.slice().sort((a, b) => b.usd - a.usd);
const money = (value: number) => '$' + value.toLocaleString('en-US');
const snapshot = 'Synthetic sales data • December 20, 2026';

function summarize(rows: Deal[]) {
  const won = rows.filter((d) => d.stage === 'Won');
  const lost = rows.filter((d) => d.stage === 'Lost').length;
  const closed = won.length + lost;
  const sum = (items: Deal[]) => items.reduce((total, d) => total + d.usd, 0);
  const active = rows.filter((d) => d.stage !== 'Won' && d.stage !== 'Lost');
  return {
    won: won.length,
    lost,
    closed,
    winRate: closed ? ((100 * won.length) / closed).toFixed(1) + '%' : 'N/A',
    bookingsUSD: sum(won),
    open: active.length,
    pipelineUSD: sum(active),
    largeDeals: active.filter((d) => d.usd >= 100_000).length,
  };
}

const team = summarize(deals);
const reps = Array.from(new Set(deals.map((d) => d.rep)))
  .sort()
  .map((rep) => {
    const rows = deals.filter((d) => d.rep === rep);
    return { rep, region: rows[0].region, ...summarize(rows) };
  });

const endpoint = 'http://127.0.0.1:11434/api/generate';
const model = 'qwen';

const studies = Array.from(new Set(deals.map((d) => d.workflow)))
  .sort()
  .map((name) => ({
    name,
    ...summarize(deals.filter((d) => d.workflow === name)),
  }));
const sectors = Array.from(new Set(deals.map((d) => d.segment)))
  .sort()
  .map((name) => ({
    name,
    ...summarize(deals.filter((d) => d.segment === name)),
  }));
const productContext = [
  'Independent Boltline simulation. All customers, forecast values, volumes, times and outcomes are fictional. USD is a simulated first-year opportunity amount, never vendor pricing.',
  'Boltline connects hardware inventory, installed configurations, work plans and orders. Integrations include built-in connectors, Violet Labs and GraphQL. Confirm specific mappings.',
  'Boltline Agent links answers to records and requires approval for changes. You are a separate local sales assistant without access to Boltline systems.',
  'Do not guarantee deployment, regulatory compliance, pricing, savings, integrations or competitor performance.',
].join(' ');
const instructions = {
  plan: [
    'Write a print-ready three-step plan for closing the selected hardware workflow opportunity.',
    'For each step include an action, owner, measurable target and deadline.',
    'Use roles when names are missing. Label proposed targets and dates.',
    'Use only supplied playbook details. Write in plain text with numbered steps.',
  ].join(' '),
  metrics: [
    'Answer the sales metrics question in plain text. Show calculations.',
    'Use only supplied figures. If data is missing, explain what you need.',
    'Do not invent team or individual performance data.',
  ].join(' '),
};

type Mode = keyof typeof instructions;
type Result =
  | { status: 'idle' | 'loading' }
  | { status: 'error'; message: string }
  | { status: 'done'; request: string; text: string; elapsedMs: number };

async function generate(
  mode: Mode,
  request: string,
  deal?: Deal,
): Promise<string> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      system: instructions[mode],
      prompt: [
        snapshot,
        productContext,
        mode === 'plan'
          ? 'Selected opportunity (closeDate is a target): ' +
            JSON.stringify(deal)
          : 'Q4 to date. Win rate = won / closed. Pipeline is unweighted. ' +
            'Use the supplied totals. No historical trends available. ' +
            JSON.stringify({
              team,
              reps,
              workflows: studies,
              sectors,
              selectedOpportunity: deal,
            }),
        request,
      ].join('\n'),
    }),
  });

  const data = await response.json().catch(() => null);
  if (typeof data?.error === 'string') throw new Error(data.error);
  if (!response.ok) throw new Error(`Ollama returned HTTP ${response.status}.`);
  if (typeof data?.response !== 'string' || !data.response.trim()) {
    throw new Error('Ollama returned an empty or invalid response.');
  }

  return data.response.trim();
}

const buttonClass = 'cta';
function RequestPanel({ mode, selected }: { mode: Mode; selected: Deal }) {
  const isPlan = mode === 'plan';
  const [input, setInput] = useState(
    isPlan
      ? 'Build a three-step sales plan. Identify what the customer and software provider must each confirm.'
      : 'Who has the highest win rate and how does it compare with the team?',
  );
  const [result, setResult] = useState<Result>({ status: 'idle' });
  const loading = result.status === 'loading';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const request = input.trim();
    if (!request || loading) return;

    setResult({ status: 'loading' });
    const start = performance.now();

    try {
      const text = await generate(mode, request, selected);
      const elapsedMs = Math.round(performance.now() - start);
      setResult({ status: 'done', request, text, elapsedMs });
    } catch (error) {
      const message =
        error instanceof TypeError
          ? 'Cannot reach Ollama. Check the local service and browser permissions.'
          : error instanceof Error
            ? error.message
            : 'Request failed.';
      setResult({ status: 'error', message });
    }
  }

  return (
    <section className="card ai">
      <h2 className="mb-3 text-xl font-semibold">
        {isPlan ? 'Pilot action plan' : 'Pipeline questions'}
      </h2>
      <p className="note">
        {isPlan
          ? selected.priority
          : 'Team totals and selected opportunity · Q4 to date'}
      </p>
      <form onSubmit={handleSubmit}>
        <label htmlFor={mode} className="block text-sm text-gray-700">
          {isPlan
            ? 'Deal context and playbook details'
            : 'Question and relevant sales figures'}
        </label>
        <textarea
          id={mode}
          rows={3}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={
            isPlan
              ? 'Include the deal stage, team and target close date.'
              : 'We won 12 of 40 deals. What was our win rate?'
          }
          className="w-full rounded-lg border border-gray-300 p-3"
          required
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className={buttonClass}
        >
          {isPlan ? 'Generate Action Plan' : 'Ask Metrics'}
        </button>
      </form>

      {loading && (
        <p role="status" className="mt-4">
          Generating {isPlan ? 'plan' : 'answer'}…
        </p>
      )}
      {result.status === 'error' && (
        <p role="alert" className="mt-4 text-red-700">
          {result.message}
        </p>
      )}
      {result.status === 'done' && (
        <article className="mt-5 space-y-4 border-t pt-4">
          {!isPlan && (
            <p className="font-medium break-words">{result.request}</p>
          )}
          <p className="whitespace-pre-wrap break-words leading-relaxed">
            {result.text}
          </p>
          <p className="text-sm text-gray-600 print:hidden" role="status">
            Generated in {result.elapsedMs.toLocaleString()} ms
          </p>
          {isPlan && (
            <button
              type="button"
              onClick={() => window.print()}
              className={buttonClass}
            >
              Print Plan
            </button>
          )}
        </article>
      )}
    </section>
  );
}

const tabs = [
  'Overview',
  'Action plan',
  'Metrics',
  'Brief Studio',
  'Comparison',
  'Preview & export',
];
const focus: Record<string, [string, string, string, string]> = {
  'Order tracking': [
    'Order history',
    'Orders can be recorded before parts arrive, including purchases from retailers.',
    'Product',
    'How are purchase records linked to incoming parts?',
  ],
  Integrations: [
    'System connections',
    'Boltline lists direct connectors, an extended library through Violet Labs and a GraphQL API. Confirm support for each system.',
    'Integrations',
    'Which fields can be exchanged with the current tools?',
  ],
  'Configuration history': [
    'Configuration history',
    'Boltline connects installed components to assembly records across design, test and service.',
    'Product',
    'How are previous configurations reconstructed?',
  ],
};
const prompts = [
  'How is the installed part history verified?',
  'How are procedures and completion checks recorded?',
  'Which records support an answer, and who approves changes?',
];
function initial(d: Deal) {
  return {
    workflow: d.workflow,
    client: d.account,
    brand: 'Boltline',
    volume: String(d.monthlyTasks || ''),
    minutes: String(d.minutesPerTask || ''),
    titleText: d.headline,
    intro: d.hardware && d.priority ? 'For the ' + d.hardware + ' team. ' + d.priority : '',
    other: d.alternative,
    email: '',
    next: d.pilot,
    rows: prompts.map((question, i) => ({
      priority:
        i === 0 && focus[d.workflow]
          ? focus[d.workflow][0]
          : ['Traceability', 'Work instructions', 'Approval controls'][i],
      question: i === 0 && focus[d.workflow] ? focus[d.workflow][3] : question,
      source: 'Open question',
    })),
    demo: true,
    approved: false,
  };
}
type Draft = ReturnType<typeof initial>;
function claims(d: Draft) {
  const selected = focus[d.workflow];
  return [
    selected
      ? { fact: selected[1], source: 'Boltline · ' + selected[2] }
      : {
          fact: 'Inventory records connect installed parts to their assembly history. QR labels support part lookup.',
          source: 'Boltline · Product',
        },
    {
      fact: 'Work Plans combine instructions, images and checklists. Workflows can coordinate recurring tasks.',
      source: 'Boltline · Product',
    },
    {
      fact: 'Boltline Agent links answers to supporting records. A person must approve proposed changes.',
      source: 'Boltline · Agent',
    },
  ];
}
function buildBrief(d: Draft) {
  const t = document.createElement('template');
  t.innerHTML = briefs.boltline.template;
  const root = t.content;
  if (!d.demo) root.querySelector('#badge')?.remove();
  root.querySelectorAll<HTMLElement>('[data-k]').forEach((el) => {
    el.textContent = String(d[el.dataset.k as keyof Draft]);
  });
  claims(d).forEach(({ fact, source }, i) => {
    const tr = document.createElement('tr');
    const r = d.rows[i];
    [r.priority, fact, r.question].forEach((value, j) => {
      const cell = document.createElement(j ? 'td' : 'th');
      cell.textContent = value;
      if (j) {
        const cite = document.createElement('cite');
        cite.textContent = j === 1 ? source : r.source;
        cell.append(cite);
      }
      tr.append(cell);
    });
    root.querySelector('tbody')!.append(tr);
  });
  root.querySelector('#volume')!.setAttribute('value', d.volume);
  root.querySelector('#minutes')!.setAttribute('value', d.minutes);
  const link = root.querySelector<HTMLAnchorElement>('#contact')!;
  if (d.email)
    link.href = 'mailto:' + encodeURIComponent(d.email).replace('%40', '@');
  else link.remove();
  const title = document.createElement('title');
  title.textContent = d.client + ' | Workflow brief';
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    title.outerHTML +
    '<body>' +
    t.innerHTML +
    '<script>' +
    briefs.boltline.calc +
    '</script></body></html>'
  );
}

export default function Dashboard() {
  const [accepted, setAccepted] = useState(false);
  const [checked, setChecked] = useState(false);

  if (accepted) {
    if (!enterprise.length || !enterprise.some(d => d.workflow && d.monthlyTasks && d.minutesPerTask)) {
      return <main className="bolt-entry"><div role="alert">
        <h1>Check the sales dataset</h1>
        <p>Replace synthetic-sales.json beside page.tsx with the Boltline version in the ZIP, then reload. No compatible open opportunities were found.</p>
      </div></main>;
    }
    return <Workspace />;
  }

  return (
    <main className="bolt-entry">
      <form
        autoComplete="off"
        aria-labelledby="entry-heading"
        onSubmit={(event) => {
          event.preventDefault();
          if (checked) setAccepted(true);
        }}
      >
        <div className="entry-brand">
          <span aria-hidden="true">◩</span> BOLTLINE / SALES DEMO
        </div>
        <h1 id="entry-heading">Before you enter</h1>
        <p id="entry-notice">
          All data in this application is synthetic, disposable, and intended
          solely for demonstration and testing purposes. It may be modified,
          reset, or discarded at any time without notice. No actual customer
          relationships, transactions, or commercial commitments are
          represented.
        </p>
        <label>
          <input
            type="checkbox"
            required
            checked={checked}
            aria-describedby="entry-notice"
            onChange={(event) => setChecked(event.target.checked)}
          />
          I agree to these stipulations.
        </label>
        <button type="submit" disabled={!checked}>
          Enter workspace <span aria-hidden="true">→</span>
        </button>
      </form>
    </main>
  );
}

function Workspace() {
  const [id, choose] = useState(enterprise[0].id);
  const [tab, show] = useState(0);
  const [drafts, save] = useState<Record<string, Draft>>({});
  const [search, filter] = useState('');
  const [repSearch, setRepSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('');
  const deal = enterprise.find((o) => o.id === id)!;
  const matches = enterprise.filter((o) =>
    [o.account, o.rep, o.id, o.workflow, o.segment]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const regions = Array.from(new Set(reps.map((rep) => rep.region).filter(Boolean))).sort();
  const repQuery = repSearch.trim().toLowerCase();
  const filteredReps = reps.filter(
    (rep) =>
      rep.rep.toLowerCase().includes(repQuery) &&
      (!regionFilter || rep.region === regionFilter),
  );
  const d = drafts[id] ?? initial(deal);
  function update(patch: Partial<Draft>) {
    save((prev) => ({ ...prev, [id]: { ...d, approved: false, ...patch } }));
  }
  function input(
    k:
      | 'client'
      | 'other'
      | 'volume'
      | 'minutes'
      | 'titleText'
      | 'intro'
      | 'next'
      | 'email',
    name: string,
    long = false,
  ) {
    const props = {
      value: d[k],
      onChange: (e: { target: { value: string } }) =>
        update({ [k]: e.target.value }),
    };
    return (
      <label>
        {name}
        {long ? (
          <textarea rows={3} {...props} />
        ) : (
          <input
            type={
              k === 'volume' || k === 'minutes'
                ? 'number'
                : k === 'email'
                  ? 'email'
                  : 'text'
            }
            {...props}
          />
        )}
      </label>
    );
  }
  const invalid =
    [
      d.client,
      d.other,
      d.titleText,
      d.intro,
      d.next,
      ...d.rows.flatMap((r) => [r.priority, r.question, r.source]),
    ].some((v) => !textField(v).trim()) ||
    !Number.isSafeInteger(+d.volume) ||
    +d.volume < 1 ||
    !Number.isSafeInteger(+d.minutes) ||
    +d.minutes < 1 ||
    !!(d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email));
  const missing = d.rows.some(
    (r, i) =>
      r.question !== initial(deal).rows[i].question &&
      textField(r.source).trim().toLowerCase() === 'open question',
  );
  const issue = invalid
    ? 'Check the required fields in Brief Studio and Comparison. Enter positive whole numbers for workload values.'
    : !d.demo && missing
      ? 'Add sources for edited alternative claims in Comparison.'
      : !d.demo && !d.approved
        ? 'Review and approve the customer copy before export.'
        : '';
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([buildBrief(d)], { type: 'text/html;charset=utf-8' }),
    );
    a.download = d.client.replace(/[^a-z0-9]+/gi, '-') + '-brief.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  return (
    <main className="bolt">
      <aside>
        <div className="logo">
          <b>◩</b> BOLTLINE <span>/ DEMO</span>
        </div>
        <label>
          Open opportunities · {enterprise.length}
          <input
            type="search"
            placeholder="Search account, rep or workflow"
            value={search}
            onChange={(e) => filter(e.target.value)}
          />
        </label>
        <select
          aria-label="Opportunity"
          value={id}
          onChange={(e) => {
            choose(e.target.value);
            filter('');
          }}
        >
          {!matches.includes(deal) && (
            <option value={id}>{deal.account}</option>
          )}
          {matches.map((o) => (
            <option key={o.id} value={o.id}>
              {o.account}
            </option>
          ))}
        </select>
        {search && (
          <div className="hits">
            {matches.length === 0
              ? 'No matches'
              : matches.slice(0, 4).map((o) => (
                  <button
                    key={o.id}
                    onClick={() => {
                      choose(o.id);
                      filter('');
                    }}
                  >
                    {o.account}
                  </button>
                ))}
          </div>
        )}
        <div className="price">{money(deal.usd)}</div>
        <small>
          First-year estimate · {deal.stage} · Close {deal.closeDate}
        </small>
        <dl>
          {[
            ['Owner', deal.rep],
            ['Region', deal.region],
            ['Industry', deal.segment],
            ['Buyer', deal.buyer],
            ['Pilot users', deal.users],
          ].map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <small>Internal blocker</small>
        <p>{deal.blocker}</p>
        <button className="cta" onClick={() => show(3)}>
          Edit customer brief ↗
        </button>
        <p className="fine">
          Independent demo · Synthetic first-year values
          <br />
          Drafts last until you reload this page.
        </p>
      </aside>
      <div className="desk">
        <header>
          <small>
            {deal.id} &nbsp; / &nbsp; {deal.workflow}
          </small>
          <h1>{deal.account}</h1>
        </header>
        <nav role="tablist" aria-label="Opportunity workspace">
          {tabs.map((name, i) => (
            <button
              key={name}
              id={'tab' + i}
              aria-controls={'panel' + i}
              role="tab"
              aria-selected={tab === i}
              tabIndex={tab === i ? 0 : -1}
              onClick={() => show(i)}
              onKeyDown={(e) => {
                const n = (
                  {
                    ArrowRight: (i + 1) % tabs.length,
                    ArrowLeft: (i + tabs.length - 1) % tabs.length,
                    Home: 0,
                    End: tabs.length - 1,
                  } as Record<string, number>
                )[e.key];
                if (n !== undefined) {
                  e.preventDefault();
                  show(n);
                  document.getElementById('tab' + n)?.focus();
                }
              }}
            >
              {name}
            </button>
          ))}
        </nav>
        {tabs.map((name, i) => (
          <div
            key={name}
            role="tabpanel"
            id={'panel' + i}
            aria-labelledby={'tab' + i}
            hidden={tab !== i}
          >
            {i === 0 && (
              <>
                <section className="hero">
                  <small>Pilot objective</small>
                  <h2>{deal.headline}</h2>
                  <p>{deal.priority}</p>
                  <button className="cta" onClick={() => show(1)}>
                    Plan next steps →
                  </button>
                </section>
                <div className="split">
                  <section className="card">
                    <small>Pilot scope</small>
                    <h3>
                      {deal.hardware} · {deal.sites} site
                      {deal.sites === 1 ? '' : 's'}
                    </h3>

                    <p>{deal.pilot}</p>
                  </section>
                  <section className="card">
                    <small>Alternative</small>
                    <h3>{d.other}</h3>
                    <p>
                      Use the same sample build to compare part history, work
                      instructions and approval controls.
                    </p>
                    <button onClick={() => show(4)}>Review comparison →</button>
                  </section>
                </div>
              </>
            )}
            {i === 1 && <RequestPanel key={id} mode="plan" selected={deal} />}
            {i === 2 && (
              <>
                <section className="card">
                  <small>Simulated first-year pipeline · {snapshot}</small>
                  <h2>{money(team.pipelineUSD)} open</h2>
                  <p>
                    {team.open} open · {team.largeDeals} at $100K+ · {team.won}{' '}
                    wins from {team.closed} closed · {team.winRate} win rate
                  </p>
                  {studies.map((s) => (
                    <p key={s.name}>
                      {s.name} · {s.open} open · {money(s.pipelineUSD)}
                    </p>
                  ))}
                  <h3>Industry pipeline</h3>
                  {sectors.map((s) => (
                    <p key={s.name}>
                      {s.name} · {s.open} open · {money(s.pipelineUSD)}
                    </p>
                  ))}
                  <h3>Salespeople</h3>
                  <div className="rep-filters">
                    <input
                      type="search"
                      aria-label="Search salespeople"
                      placeholder="Search name"
                      value={repSearch}
                      onChange={(event) => setRepSearch(event.target.value)}
                    />
                    <select
                      aria-label="Filter salespeople by region"
                      value={regionFilter}
                      onChange={(event) => setRegionFilter(event.target.value)}
                    >
                      <option value="">All regions</option>
                      {regions.map((region) => (
                        <option key={region} value={region}>
                          {region}
                        </option>
                      ))}
                    </select>
                    <span className="rep-count" role="status">
                      {filteredReps.length}/{reps.length}
                    </span>
                  </div>
                  <div className="scroll">
                    <table aria-label="Sales metrics by salesperson">
                      <thead>
                        <tr>
                          {[
                            'Rep',
                            'Region',
                            'Won',
                            'Lost',
                            'Win rate',
                            'Bookings',
                            'Pipeline',
                          ].map((k) => (
                            <th key={k}>{k}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <>
                          {filteredReps.map((r) => (
                            <tr key={r.rep}>
                              {[
                                r.rep,
                                r.region,
                                r.won,
                                r.lost,
                                r.winRate,
                                money(r.bookingsUSD),
                                money(r.pipelineUSD),
                              ].map((v, j) => (
                                <td key={j}>{v}</td>
                              ))}
                            </tr>
                          ))}
                          {filteredReps.length === 0 && (
                            <tr>
                              <td colSpan={7}>No salespeople match these filters.</td>
                            </tr>
                          )}
                          <tr className="team-total">
                            {[
                              'Team',
                              'All',
                              team.won,
                              team.lost,
                              team.winRate,
                              money(team.bookingsUSD),
                              money(team.pipelineUSD),
                            ].map((v, j) => (
                              <td key={j}>{v}</td>
                            ))}
                          </tr>
                        </>
                      </tbody>
                    </table>
                  </div>
                </section>
                <RequestPanel key={id} mode="metrics" selected={deal} />
              </>
            )}
            {i === 3 && (
              <section className="card">
                <small>Customer copy</small>
                <h2>Brief Studio</h2>
                <p>
                  These edits apply to the brief only. The sales record stays
                  unchanged.
                </p>
                <div className="split">
                  {input('client', 'Prepared for')}
                  <label>
                    Product
                    <input readOnly value={d.brand} />
                  </label>
                  {input('volume', 'Monthly workflow runs')}
                  {input('minutes', 'Minutes per run')}
                </div>
                {input('titleText', 'Headline')}
                {input('intro', 'Customer priority', true)}
                {input('next', 'Next step', true)}
                {input('email', 'Contact email (optional)')}
                <button className="cta" onClick={() => show(4)}>
                  Compare alternatives →
                </button>
              </section>
            )}
            {i === 4 && (
              <section className="card">
                <small>Competitive positioning</small>
                <h2>Workflow comparison</h2>
                {input('other', 'Alternative')}
                <p>
                  Keep unanswered items as questions. Cite the source for every
                  new competitive claim.
                </p>
                {claims(d).map((item, j) => (
                  <div className="row" key={j}>
                    <div>
                      <small>{d.brand}</small>
                      <h3>{d.rows[j].priority}</h3>
                      <p>{item.fact}</p>
                      <small>{item.source}</small>
                    </div>
                    <div>
                      {(['priority', 'question', 'source'] as const).map(
                        (key, k) => (
                          <label key={key}>
                            {['Criterion', d.other, 'Alternative source'][k]}
                            <input
                              value={d.rows[j][key]}
                              onChange={(e) =>
                                update({
                                  rows: d.rows.map((r, n) =>
                                    n === j
                                      ? { ...r, [key]: e.target.value }
                                      : r,
                                  ),
                                })
                              }
                            />
                          </label>
                        ),
                      )}
                    </div>
                  </div>
                ))}
                <button className="cta" onClick={() => show(5)}>
                  Preview brief →
                </button>
              </section>
            )}
            {i === 5 && tab === 5 && (
              <>
                <section className="card review">
                  <label>
                    <input
                      type="checkbox"
                      checked={d.demo}
                      onChange={(e) => update({ demo: e.target.checked })}
                    />{' '}
                    Show synthetic scenario label
                  </label>
                  {!d.demo && (
                    <label>
                      <input
                        type="checkbox"
                        checked={d.approved}
                        onChange={(e) => update({ approved: e.target.checked })}
                      />{' '}
                      I verified the sources and replaced all fictional inputs.
                    </label>
                  )}
                  <button className="cta" disabled={!!issue} onClick={download}>
                    Download customer HTML ↓
                  </button>
                  <p role="status">
                    {issue ||
                      'Calculator changes are temporary. Set export defaults in Brief Studio.'}
                  </p>
                </section>
                <iframe
                  title="Customer preview"
                  sandbox="allow-scripts allow-modals allow-popups"
                  srcDoc={buildBrief(d)}
                />
              </>
            )}
          </div>
        ))}
      </div>
    </main>
  );
}
