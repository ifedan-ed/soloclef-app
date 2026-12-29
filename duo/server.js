// The example server of the simulator check (check.sh), on the runner itself:
// made-up data only (answers.json), and a 12-page PDF made here.
const http = require('http');
const answers = require('./answers.json');

const pdf = (() => {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids = [];
  for (let page = 1; page <= 12; page += 1) {
    const lines = [`(Page ${page}) Tj`, ...Array.from({ length: 30 }, (_, i) => `0 -22 Td (Page ${page}, line ${i + 1}: watch feeding and work of breathing.) Tj`)];
    const text = `BT /F1 14 Tf 60 740 Td ${lines.join(' ')} ET`;
    objects.push(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${objects.length} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    kids.push(`${objects.length} 0 R`);
  }
  objects[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.join(' ')}] >>`;
  let out = '%PDF-1.4\n';
  const at = objects.map((o, i) => { const start = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return start; });
  const table = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
})();

let refreshes = 0;
http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  const json = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  const at = () => new Date().toISOString().slice(11, 23);
  console.log(at(), req.method, pathname);
  if (pathname.endsWith('/content')) res.on('close', () => console.log(at(), 'sent', pathname, res.writableFinished));
  if (pathname === '/auth/jwt/refresh') {
    refreshes += 1;
    return json(200, { access_token: `access-${refreshes}`, refresh_token: `refresh-${refreshes}`, token_type: 'bearer', access_expires_at: Math.floor(Date.now() / 1000) + 3600 });
  }
  if (/^\/api\/v1\/documents\/101\/files\/\d+\/content$/.test(pathname)) { res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': pdf.length }); return res.end(pdf); }
  if (req.method === 'PUT') { res.writeHead(204); return res.end(); }
  const answer = answers[`${req.method} ${pathname}`];
  return answer === undefined ? json(404, { detail: 'Not in the example' }) : json(200, answer);
}).listen(8787, '127.0.0.1', () => console.log('listening'));
