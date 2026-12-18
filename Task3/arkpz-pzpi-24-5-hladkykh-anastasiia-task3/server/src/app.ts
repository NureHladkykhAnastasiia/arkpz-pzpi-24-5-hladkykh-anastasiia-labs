import express, { Express, Request, Response } from 'express';
import apiRoutes from './routes/apiRoutes';

export function createApp(): Express {
  const app = express();

  app.use(express.json({ limit: '2mb' }));

  app.get('/', (_req: Request, res: Response) => {
    res.type('html').send(`<!DOCTYPE html>
<html lang="uk">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AQUASENSE NODE</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 36px 24px 64px;
      background: #06080f;
      color: #f1f5f9;
      font-family: Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      line-height: 1.5;
    }
    .wrap {
      max-width: 980px;
      margin: 0 auto;
    }
    .eyebrow {
      font-size: 11px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #64748b;
      margin-bottom: 12px;
    }
    h1 {
      margin: 0 0 14px;
      font-size: clamp(28px, 4.4vw, 44px);
      font-weight: 800;
      line-height: 1.08;
      letter-spacing: -0.025em;
      text-transform: uppercase;
      color: #f8fafc;
    }
    h1 span {
      display: block;
      color: #60a5fa;
    }
    .sub {
      max-width: 640px;
      margin: 0 0 24px;
      font-size: 15px;
      color: #94a3b8;
    }
    .pill-bar {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 18px;
      padding: 11px 18px;
      margin-bottom: 30px;
      background: #0c1322;
      border: 1px solid #1e293b;
      border-radius: 999px;
      font-size: 12px;
      color: #cbd5e1;
    }
    .pill-bar b {
      color: #93c5fd;
    }
    .section-title {
      font-size: 11px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #64748b;
      margin: 0 0 14px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(270px, 1fr));
      gap: 14px;
      margin-bottom: 28px;
    }
    .card {
      background: #0b111e;
      border: 1px solid #1b283d;
      border-radius: 12px;
      padding: 18px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
    }
    .step {
      font-size: 11px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: #3b82f6;
      margin-bottom: 4px;
    }
    .card h2 {
      margin: 0 0 6px;
      font-size: 15px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.02em;
      color: #f8fafc;
    }
    code {
      display: block;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      color: #94a3b8;
      word-break: break-all;
    }
    button {
      align-self: flex-start;
      background: #1d4ed8;
      color: #f8fafc;
      border: 1px solid #2563eb;
      border-radius: 999px;
      padding: 7px 14px;
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      cursor: pointer;
    }
    button:hover {
      background: #2563eb;
      border-color: #3b82f6;
      color: #ffffff;
    }
    pre {
      margin: 0;
      background: #080c14;
      border: 1px solid #1b283d;
      border-radius: 12px;
      padding: 18px;
      overflow: auto;
      max-height: 380px;
      font-size: 12px;
      color: #e2e8f0;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="eyebrow">AQUASENSE NODE // REST API &amp; IOT GATEWAY</div>
    <h1>AQUASENSE NODE<span>WATER TELEMETRY</span></h1>
    <p class="sub">Серверна частина моніторингу якості води: обробка вимірювань, математична аналітика, порогові події, журнал аудиту та прийом пакетів від IoT-клієнта.</p>

    <div class="pill-bar">
      <span><b>API</b> /api</span>
      <span><b>DB</b> AquaSenseDb</span>
      <span><b>IOT</b> Batch Telemetry</span>
      <span><b>LOCALE</b> uk / en</span>
    </div>

    <div class="section-title">Керування та перевірка кінцевих точок</div>
    <div class="grid">
      <div class="card">
        <div>
          <div class="step">01 // SYSTEM</div>
          <h2>Стан сервісу</h2>
          <code>GET /api/health</code>
        </div>
        <button onclick="runGet('/api/health')">Перевірити</button>
      </div>
      <div class="card">
        <div>
          <div class="step">02 // TELEMETRY</div>
          <h2>Проби та агрегати</h2>
          <code>GET /api/samples</code>
        </div>
        <button onclick="runGet('/api/samples')">Завантажити</button>
      </div>
      <div class="card">
        <div>
          <div class="step">03 // ANALYTICS</div>
          <h2>Аналітика проби #1</h2>
          <code>GET /api/samples/1/analytics?window=2</code>
        </div>
        <button onclick="runGet('/api/samples/1/analytics?window=2')">Розрахувати</button>
      </div>
      <div class="card">
        <div>
          <div class="step">04 // ADMIN</div>
          <h2>Порогові правила</h2>
          <code>GET /api/admin/thresholds</code>
        </div>
        <button onclick="runGet('/api/admin/thresholds')">Показати</button>
      </div>
      <div class="card">
        <div>
          <div class="step">05 // ALERTS</div>
          <h2>Події перевищень</h2>
          <code>GET /api/admin/threshold-events</code>
        </div>
        <button onclick="runGet('/api/admin/threshold-events')">Показати</button>
      </div>
      <div class="card">
        <div>
          <div class="step">06 // AUDIT</div>
          <h2>Журнал аудиту</h2>
          <code>GET /api/admin/audit-logs</code>
        </div>
        <button onclick="runGet('/api/admin/audit-logs')">Відкрити</button>
      </div>
    </div>
    <div class="section-title">Відповідь сервера</div>
    <pre id="output">Натисніть будь-яку кнопку вище, щоб отримати відповідь API...</pre>
  </div>

  <script>
    async function runGet(url) {
      const out = document.getElementById('output');
      out.textContent = 'Запит ' + url + '...';
      try {
        const res = await fetch(url);
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
      } catch (err) {
        out.textContent = 'Помилка: ' + err.message;
      }
    }
  </script>
</body>
</html>`);
  });

  app.use('/api', apiRoutes);

  return app;
}

const app = createApp();
export default app;