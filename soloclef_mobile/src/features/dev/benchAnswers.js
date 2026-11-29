// The test answers (tests/fixtures/answers/, written from here by
// scripts/bench/make-answers.js; tests/render-fixtures.test.ts checks they
// are the same): made, not recorded, so no real person's answer is in
// them. Kept in the app's source so a device build with the dev screens
// (EAS profile "bench", P1) streams the same 50 KB answer as the browser
// tests, without the files in the bundle. Built from the shapes Soloclef's
// answers take: headings, paragraphs with `[citation:…]` markers of every
// kind, bold and italics, nested and task lists, tables (one long), code
// in several languages, Mermaid, maths in every delimiter the web turns
// into `$$`, quotes, images and links.
//
// mixed-50k.md   about 50 KB of all of it (the plan's S4 answer)
// maths.md       60 formulas, inline and display
// code.md        long code blocks, one over 13 KB
// table-long.md  one table of 200 rows (one block that keeps growing)
// list-long.md   one list of 400 items (the other)
// footnotes.md   footnotes and a link definition (read whole each paint)
// streamed.md    an answer as it streams: bare [n] labels, no markers

function makeAnswers() {
// A small deterministic generator, so the answers are the same each time.
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const chunk = () => 4000 + Math.floor(rnd() * 60000);

const WORDS = ('the a of in to and with for on is are was by from that this as at be or an it which into than has its may can over between '
  + 'patients dose infusion children fever sepsis antibiotics evidence trial cohort outcome risk score clearance renal hepatic weight '
  + 'guideline review analysis signal model notebook source report summary measure interval median baseline follow-up adverse '
  + 'treatment response group study data result figure table method approach threshold').split(' ');

function sentence(cites = true) {
  const n = 8 + Math.floor(rnd() * 16);
  const words = Array.from({ length: n }, () => pick(WORDS));
  words[0] = words[0][0].toUpperCase() + words[0].slice(1);
  if (rnd() < 0.25) words[2] = `**${words[2]}**`;
  if (rnd() < 0.15) words[5] = `*${words[5]}*`;
  if (rnd() < 0.1) words[4] = `\`${words[4]}\``;
  let s = words.join(' ') + '.';
  if (cites && rnd() < 0.55) {
    const kind = rnd();
    if (kind < 0.6) s += ` [citation:${chunk()}]`;
    else if (kind < 0.75) s += ` [citation:${chunk()}, ${chunk()}]`;
    else if (kind < 0.88) s += ` [citation:https://www.example.org/articles/${chunk()}]`;
    else if (kind < 0.95) s += ` [citation:run_3f2a9c1e-7b4d-4e8a-9c2f-${String(chunk()).padStart(12, '0')}]`;
    else s += ' [citation:doc-12]';
  }
  return s;
}

const paragraph = (k = 3 + Math.floor(rnd() * 4), cites = true) => Array.from({ length: k }, () => sentence(cites)).join(' ');

const CODE = {
  python: `def creatinine_clearance(age, weight_kg, serum_cr, female=False):
    """Cockcroft-Gault, in mL/min."""
    value = ((140 - age) * weight_kg) / (72 * serum_cr)
    return value * 0.85 if female else value  # adjusted for sex

for patient in cohort:
    print(f"{patient.id}: {creatinine_clearance(patient.age, patient.weight, patient.cr):.1f}")`,
  typescript: `type Dose = { mgPerKg: number; maxMg: number };

export function doseFor(weightKg: number, dose: Dose): number {
  const mg = Math.round(weightKg * dose.mgPerKg * 10) / 10;
  return Math.min(mg, dose.maxMg);
}

const amoxicillin: Dose = { mgPerKg: 45, maxMg: 1000 };
console.log(doseFor(18.4, amoxicillin));`,
  bash: `# Re-index the notebook's sources
for id in $(curl -s "$SERVER/api/v1/notebooks/42/sources" | jq -r '.[].id'); do
  curl -s -X POST "$SERVER/api/v1/documents/$id/reindex" -H "Authorization: Bearer $TOKEN"
done`,
  json: `{
  "notebook": 42,
  "sources": [
    { "id": 1, "title": "Sepsis guideline 2026", "enabled": true },
    { "id": 2, "title": "Fluids review", "enabled": false }
  ],
  "response_length": "default"
}`,
  sql: `SELECT d.title, COUNT(c.id) AS chunks, MAX(c.created_at) AS last_indexed
FROM documents d
JOIN chunks c ON c.document_id = d.id
WHERE d.notebook_id = 42 AND d.status = 'ready'
GROUP BY d.title
ORDER BY chunks DESC
LIMIT 20;`,
};

const MERMAID = [
  `flowchart TD
    A[Fever in a child under 3 months] --> B{Well appearing?}
    B -- Yes --> C[Urine, blood, CRP]
    B -- No --> D[Full septic screen and antibiotics]
    C --> E{Any result abnormal?}
    E -- Yes --> D
    E -- No --> F[Observe and review in 24 h]`,
  `sequenceDiagram
    participant App
    participant Server
    App->>Server: POST /new_chat
    Server-->>App: text deltas
    App->>Server: GET /turn-status
    Server-->>App: busy
    Server-->>App: finish`,
];

const MATHS_INLINE = ['x^2', 'CO_2', '\\alpha + \\beta', '\\frac{a}{b}', 'e^{i\\pi} + 1 = 0', '\\sum_{i=1}^{n} x_i', '\\sqrt{2}', 'p < 0.05', '\\hat{\\theta}_{ML}', '\\int_0^1 x\\,dx'];
const MATHS_DISPLAY = [
  '\\mathrm{CrCl} = \\frac{(140 - \\text{age}) \\times \\text{weight}}{72 \\times S_{cr}}',
  '\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}',
  '\\hat{\\beta} = (X^\\top X)^{-1} X^\\top y',
  '\\begin{aligned} f(x) &= (x+1)^2 \\\\ &= x^2 + 2x + 1 \\end{aligned}',
  'P(A \\mid B) = \\frac{P(B \\mid A)\\,P(A)}{P(B)}',
  '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}^{-1} = \\frac{1}{ad - bc} \\begin{pmatrix} d & -b \\\\ -c & a \\end{pmatrix}',
  '\\sigma = \\sqrt{\\frac{1}{N} \\sum_{i=1}^{N} (x_i - \\mu)^2}',
  '\\text{BMI} = \\frac{\\text{mass (kg)}}{\\text{height (m)}^2}',
];

function inlineMath() {
  const tex = pick(MATHS_INLINE);
  return rnd() < 0.5 ? `\\(${tex}\\)` : `$$${tex}$$`;
}
function displayMath() {
  const tex = pick(MATHS_DISPLAY);
  const form = rnd();
  if (form < 0.4) return `$$\n${tex}\n$$`;
  if (form < 0.8) return `\\[\n${tex}\n\\]`;
  return `\\begin{equation}${tex}\\end{equation}`;
}

function table(rows) {
  const head = '| Drug | Dose (mg/kg) | Route | Max | Notes |\n|:---|---:|:---:|---:|:---|';
  const body = Array.from({ length: rows }, (_, i) => `| ${pick(['Amoxicillin', 'Ceftriaxone', 'Gentamicin', 'Vancomycin', 'Paracetamol', 'Ibuprofen'])} ${i + 1} | ${(rnd() * 50).toFixed(1)} | ${pick(['oral', 'IV', 'IM'])} | ${Math.floor(rnd() * 2000)} mg | ${sentence(rnd() < 0.5).slice(0, 60)} |`);
  return [head, ...body].join('\n');
}

function list(items, ordered = false, nested = true) {
  const out = [];
  for (let i = 0; i < items; i += 1) {
    out.push(`${ordered ? `${i + 1}.` : '-'} ${sentence()}`);
    if (nested && rnd() < 0.2) out.push(`   ${ordered ? '-' : '-'} ${sentence(false)}`);
  }
  return out.join('\n');
}

function section(i) {
  const parts = [`## ${i + 1}. ${pick(['Background', 'Dosing', 'Evidence', 'Monitoring', 'Risks', 'What the sources agree on', 'Open questions'])}`];
  parts.push(paragraph());
  const shape = i % 8;
  if (shape === 0) parts.push(list(6));
  if (shape === 1) parts.push(table(8));
  if (shape === 2) parts.push('```python\n' + CODE.python + '\n```');
  if (shape === 3) parts.push(`${paragraph(2)} With ${inlineMath()} and ${inlineMath()} in the line.`, displayMath());
  if (shape === 4) parts.push('> ' + paragraph(2) + '\n>\n> ' + paragraph(1));
  if (shape === 5) parts.push('```mermaid\n' + pick(MERMAID) + '\n```');
  if (shape === 6) parts.push(list(5, true), '- [x] ' + sentence(false) + '\n- [ ] ' + sentence(false));
  if (shape === 7) parts.push('```' + pick(['typescript', 'bash', 'json', 'sql']) + '\n' + CODE[pick(['typescript', 'bash', 'json', 'sql'])] + '\n```');
  if (i % 5 === 2) parts.push(`![Kaplan–Meier curve, by group](https://images.example.org/figure-${i}.png)`);
  if (i % 6 === 4) parts.push(`See [the guideline](https://www.example.org/guideline/${i}) and ~~the older advice~~.`);
  parts.push(paragraph());
  if (i % 7 === 6) parts.push('---');
  return parts.join('\n\n');
}

function build(target) {
  const out = ['# Summary of the sources', paragraph(4)];
  let i = 0;
  while (out.join('\n\n').length < target) out.push(section(i++));
  return out.join('\n\n') + '\n';
}

  const out = {};
  out['mixed-50k.md'] = build(50_000);
  seed = 11;
  out['maths.md'] = Array.from({ length: 30 }, (_, i) => `${sentence(false)} Here ${inlineMath()} holds.\n\n${displayMath()}\n\nStep ${i + 1}.`).join('\n\n') + '\n';
  seed = 13;
  out['code.md'] = ['Three programs.', '```python\n' + Array.from({ length: 40 }, () => CODE.python).join('\n\n') + '\n```', '```typescript\n' + CODE.typescript + '\n```', '```json\n' + CODE.json + '\n```', '```text\nplain text, no colour\n```'].join('\n\n') + '\n';
  seed = 17;
  out['table-long.md'] = 'The whole formulary.\n\n' + table(200) + '\n';
  seed = 19;
  out['list-long.md'] = 'Every point the sources make.\n\n' + list(400, false, false) + '\n';
  seed = 23;
  out['footnotes.md'] = `${paragraph(2)}[^1] And again.[^note]\n\nA [reference link][guide] and more.\n\n${paragraph(2)}\n\n[^1]: The first note.\n[^note]: A named note with **bold**.\n\n[guide]: https://www.example.org/guide\n`;
  seed = 29;
  out['streamed.md'] = build(12_000).replace(/\[citation:[^\]]+\]/g, () => `[${1 + Math.floor(rnd() * 9)}]`);
  return out;
}

module.exports = { makeAnswers };
