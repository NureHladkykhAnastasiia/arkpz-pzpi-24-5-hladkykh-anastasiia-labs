const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.join(__dirname, 'iot-config.json');

function loadConfig() {
  const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  return JSON.parse(raw);
}

function saveConfig(cfg) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (key.startsWith('--')) {
      const name = key.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[name] = true;
      } else {
        args[name] = next;
        i++;
      }
    }
  }
  return args;
}

function applyArgsToConfig(cfg, args) {
  if (args['api-url']) cfg.apiBaseUrl = String(args['api-url']);
  if (args['sample']) cfg.sampleId = Number(args['sample']);
  if (args['station']) cfg.stationId = Number(args['station']);
  if (args['calibration-id']) cfg.calibrationId = Number(args['calibration-id']);
  if (args['interval']) cfg.pollIntervalMs = Math.max(500, Number(args['interval']));
  if (args['batch']) cfg.batchSize = Math.max(1, Number(args['batch']));
  if (args['window']) cfg.windowSize = Math.max(1, Number(args['window']));
  if (args['temp-offset'] !== undefined) cfg.calibration.tempOffsetC = Number(args['temp-offset']);
  if (args['turb-slope'] !== undefined) cfg.calibration.turbiditySlope = Number(args['turb-slope']);
  if (args['turb-intercept'] !== undefined) cfg.calibration.turbidityIntercept = Number(args['turb-intercept']);
  if (args['max-temp'] !== undefined) cfg.thresholds.maxTempC = Number(args['max-temp']);
  if (args['max-turb'] !== undefined) cfg.thresholds.maxTurbidityNtu = Number(args['max-turb']);
  if (args['lang']) cfg.localization.lang = String(args['lang']);
  if (args['units']) cfg.localization.units = String(args['units']);
  return cfg;
}

// Математическая обработка данных на IoT-устройстве
function readRawSensor() {
  const rawTemp = Number((16 + Math.random() * 16).toFixed(2)); // 16..32 °C
  const rawTurb = Number((2 + Math.random() * 28).toFixed(2));  // 2..30 NTU
  return {
    temperatureC: rawTemp,
    turbidityNtu: rawTurb,
    sensorHealth: 'OK',
    measuredAtUtc: new Date().toISOString()
  };
}

function calibrateReading(raw, cal) {
  const tempOffset = Number(cal.tempOffsetC ?? 0);
  const slope = Number(cal.turbiditySlope ?? 1);
  const intercept = Number(cal.turbidityIntercept ?? 0);

  const temperatureC = Number((raw.temperatureC + tempOffset).toFixed(2));
  const turbidityNtu = Number(Math.max(0, raw.turbidityNtu * slope + intercept).toFixed(2));

  return {
    ...raw,
    temperatureC,
    turbidityNtu
  };
}

function smoothWindow(values, windowSize) {
  const win = Math.max(1, Math.min(windowSize, values.length || 1));
  const slice = values.slice(-win);
  const sum = slice.reduce((a, b) => a + b, 0);
  return Number((sum / slice.length).toFixed(2));
}

function checkLocalThresholds(reading, thresholds) {
  const alerts = [];
  if (thresholds.minTempC !== null && thresholds.minTempC !== undefined && reading.temperatureC < thresholds.minTempC) {
    alerts.push(`Temp ${reading.temperatureC}°C < min ${thresholds.minTempC}°C`);
  }
  if (thresholds.maxTempC !== null && thresholds.maxTempC !== undefined && reading.temperatureC > thresholds.maxTempC) {
    alerts.push(`Temp ${reading.temperatureC}°C > max ${thresholds.maxTempC}°C`);
  }
  if (
    thresholds.maxTurbidityNtu !== null &&
    thresholds.maxTurbidityNtu !== undefined &&
    reading.turbidityNtu > thresholds.maxTurbidityNtu
  ) {
    alerts.push(`Turbidity ${reading.turbidityNtu} NTU > max ${thresholds.maxTurbidityNtu} NTU`);
  }
  return alerts;
}

async function sendBatch(cfg, buffer) {
  const url = `${cfg.apiBaseUrl}/samples/${cfg.sampleId}/measurements?lang=${encodeURIComponent(
    cfg.localization.lang
  )}&units=${encodeURIComponent(cfg.localization.units)}&tz=${encodeURIComponent(cfg.localization.timeZone)}`;

  const payload = {
    stationId: cfg.stationId,
    calibrationId: cfg.calibrationId,
    readings: buffer
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const body = await res.json();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${JSON.stringify(body)}`);
  }
  return body;
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  let cfg = loadConfig();
  cfg = applyArgsToConfig(cfg, args);

  if (args['save']) {
    saveConfig(cfg);
    console.log('Saved updated config to iot-config.json');
  }

  if (args['show-config']) {
    console.log(JSON.stringify(cfg, null, 2));
    return;
  }

  const maxCycles = args['cycles'] ? Number(args['cycles']) : Infinity;
  const buffer = [];
  const tempHistory = [];
  const turbHistory = [];
  let cycle = 0;

  console.log(
    `IoT Client [${cfg.deviceId}] started -> sample=${cfg.sampleId}, station=${cfg.stationId}, interval=${cfg.pollIntervalMs}ms, batch=${cfg.batchSize}`
  );

  while (cycle < maxCycles) {
    cycle++;
    const raw = readRawSensor();
    const calibrated = calibrateReading(raw, cfg.calibration);

    tempHistory.push(calibrated.temperatureC);
    turbHistory.push(calibrated.turbidityNtu);

    const smaTemp = smoothWindow(tempHistory, cfg.windowSize);
    const smaTurb = smoothWindow(turbHistory, cfg.windowSize);
    const alerts = checkLocalThresholds(calibrated, cfg.thresholds);

    buffer.push(calibrated);
    console.log(
      `[#${cycle}] raw=(${raw.temperatureC}°C, ${raw.turbidityNtu} NTU) -> cal=(${calibrated.temperatureC}°C, ${calibrated.turbidityNtu} NTU) | SMA=${smaTemp}°C/${smaTurb} NTU` +
        (alerts.length ? ` | ALERT: ${alerts.join('; ')}` : '')
    );

    if (buffer.length >= cfg.batchSize) {
      const batchToSend = buffer.splice(0, buffer.length);
      try {
        const resp = await sendBatch(cfg, batchToSend);
        console.log(
          `   -> Sent batch (${batchToSend.length} items): inserted=${resp.insertedCount}, events=${resp.thresholdEventsCreated}`
        );
      } catch (err) {
        console.error(`   -> Send failed, keeping ${batchToSend.length} items in buffer:`, err.message);
        buffer.unshift(...batchToSend);
      }
    }

    if (cycle < maxCycles) {
      await new Promise((r) => setTimeout(r, cfg.pollIntervalMs));
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});