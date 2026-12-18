import { Router, Request, Response } from 'express';
import { SampleRepository } from '../repositories/sampleRepository';
import { MeasurementRepository } from '../repositories/measurementRepository';
import { CalibrationRepository } from '../repositories/calibrationRepository';
import { AdminRepository } from '../repositories/adminRepository';
import { LlmService } from '../services/llmService';
import { computeSeriesStats, computeSimpleMovingAverage } from '../services/analyticsService';
import {
  convertDepth,
  convertTemperature,
  formatUtcToLocal,
  getLocalizedMessage,
  normalizeLang,
  normalizeUnitSystem,
  sortByLocale
} from '../services/localizationService';

const router = Router();

const sampleRepo = new SampleRepository();
const measurementRepo = new MeasurementRepository();
const calibrationRepo = new CalibrationRepository();
const adminRepo = new AdminRepository();
const llmService = new LlmService();

router.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'AquaSense Node Web API',
    timestampUtc: new Date().toISOString()
  });
});

router.get('/samples', async (req: Request, res: Response) => {
  try {
    const lang = normalizeLang(String(req.query.lang || 'uk'));
    const units = normalizeUnitSystem(String(req.query.units || 'metric'));
    const timeZone = String(req.query.tz || 'Europe/Kyiv');

    const rows = await sampleRepo.findAll();
    const mapped = rows.map((s) => {
      const depthInfo = convertDepth(s.DepthMeters, units, lang);
      return {
        id: s.Id,
        qrCode: s.QrCode,
        title: s.Title,
        monitoringPointId: s.MonitoringPointId,
        pointTitle: s.PointTitle,
        depth: depthInfo.value,
        depthUnit: depthInfo.unit,
        status: s.Status,
        startedAtUtc: s.StartedAtUtc.toISOString(),
        startedAtLocal: formatUtcToLocal(s.StartedAtUtc, timeZone, lang),
        timeZone
      };
    });

    const sorted = sortByLocale(mapped, (item) => item.title, lang);
    res.json({ lang, units, timeZone, items: sorted });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/samples', async (req: Request, res: Response) => {
  try {
    const lang = normalizeLang(String(req.query.lang || req.body.lang || 'uk'));
    const { qrCode, title, monitoringPointId } = req.body;

    if (!qrCode || !title || !monitoringPointId) {
      res.status(400).json({ error: 'qrCode, title and monitoringPointId are required' });
      return;
    }

    const created = await sampleRepo.create({
      qrCode: String(qrCode),
      title: String(title),
      monitoringPointId: Number(monitoringPointId)
    });

    await adminRepo.writeAuditLog({
      userId: 1,
      actionName: 'CREATE_SAMPLE',
      entityName: 'Samples',
      details: `Created sample #${created.Id} (${created.QrCode})`
    });

    res.status(201).json({
      message: getLocalizedMessage('sampleCreated', lang),
      sample: created
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/samples/:id/measurements', async (req: Request, res: Response) => {
  try {
    const sampleId = Number(req.params.id);
    const lang = normalizeLang(String(req.query.lang || req.body.lang || 'uk'));
    const units = normalizeUnitSystem(String(req.query.units || req.body.units || 'metric'));
    const timeZone = String(req.query.tz || req.body.tz || 'Europe/Kyiv');

    const stationId = Number(req.body.stationId || 1);
    const calibrationId = req.body.calibrationId ? Number(req.body.calibrationId) : null;
    const readings = Array.isArray(req.body.readings)
      ? req.body.readings
      : req.body.temperatureC !== undefined && req.body.turbidityNtu !== undefined
      ? [
          {
            temperatureC: Number(req.body.temperatureC),
            turbidityNtu: Number(req.body.turbidityNtu),
            sensorHealth: req.body.sensorHealth ? String(req.body.sensorHealth) : 'OK',
            measuredAtUtc: req.body.measuredAtUtc ? String(req.body.measuredAtUtc) : new Date().toISOString()
          }
        ]
      : [];

    if (!Number.isInteger(sampleId) || sampleId <= 0 || readings.length === 0) {
      res.status(400).json({ error: 'Valid sampleId and non-empty readings are required' });
      return;
    }

    const result = await measurementRepo.ingestBatchTransactional({
      sampleId,
      stationId,
      calibrationId,
      readings
    });

    const agg = result.aggregates;
    const localizedAgg = agg
      ? {
          measurementCount: agg.MeasurementCount,
          avgTemperature: agg.AvgTemperatureC !== null ? convertTemperature(agg.AvgTemperatureC, units) : null,
          minTemperature: agg.MinTemperatureC !== null ? convertTemperature(agg.MinTemperatureC, units) : null,
          maxTemperature: agg.MaxTemperatureC !== null ? convertTemperature(agg.MaxTemperatureC, units) : null,
          avgTurbidityNtu: agg.AvgTurbidityNtu,
          minTurbidityNtu: agg.MinTurbidityNtu,
          maxTurbidityNtu: agg.MaxTurbidityNtu,
          updatedAtUtc: agg.UpdatedAtUtc.toISOString(),
          updatedAtLocal: formatUtcToLocal(agg.UpdatedAtUtc, timeZone, lang)
        }
      : null;

    res.status(201).json({
      message: getLocalizedMessage('telemetrySaved', lang),
      insertedCount: result.insertedCount,
      thresholdEventsCreated: result.eventsCreated,
      aggregates: localizedAgg
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/samples/:id/summary', async (req: Request, res: Response) => {
  try {
    const sampleId = Number(req.params.id);
    const lang = normalizeLang(String(req.query.lang || 'uk'));
    const units = normalizeUnitSystem(String(req.query.units || 'metric'));
    const timeZone = String(req.query.tz || 'Europe/Kyiv');

    const sample = await sampleRepo.findById(sampleId);
    if (!sample) {
      res.status(404).json({ error: 'Sample not found' });
      return;
    }

    const aggregates = await measurementRepo.getAggregatesBySampleId(sampleId);
    const recent = await measurementRepo.getRecentMeasurementsBySampleId(sampleId, 20);

    const localizedRecent = recent.map((r: {
      Id: number;
      TemperatureC: number;
      TurbidityNtu: number;
      SensorHealth: string;
      MeasuredAtUtc: Date;
    }) => {
      const temp = convertTemperature(Number(r.TemperatureC), units);
      return {
        id: r.Id,
        temperature: temp.value,
        temperatureUnit: temp.unit,
        turbidityNtu: Number(r.TurbidityNtu),
        sensorHealth: r.SensorHealth,
        measuredAtUtc: new Date(r.MeasuredAtUtc).toISOString(),
        measuredAtLocal: formatUtcToLocal(new Date(r.MeasuredAtUtc), timeZone, lang)
      };
    });

    res.json({
      sample,
      aggregates,
      recentMeasurements: localizedRecent
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/samples/:id/analytics', async (req: Request, res: Response) => {
  try {
    const sampleId = Number(req.params.id);
    const windowSize = Number(req.query.window || 3);

    const sample = await sampleRepo.findById(sampleId);
    if (!sample) {
      res.status(404).json({ error: 'Sample not found' });
      return;
    }

    const recent = await measurementRepo.getRecentMeasurementsBySampleId(sampleId, 50);
    const chronological = [...recent].reverse();

    const temps = chronological.map((r: { TemperatureC: number }) => Number(r.TemperatureC));
    const turbidities = chronological.map((r: { TurbidityNtu: number }) => Number(r.TurbidityNtu));

    res.json({
      sampleId,
      windowSize,
      temperatureStats: computeSeriesStats(temps),
      turbidityStats: computeSeriesStats(turbidities),
      temperatureSma: computeSimpleMovingAverage(temps, windowSize),
      turbiditySma: computeSimpleMovingAverage(turbidities, windowSize)
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/calibrations', async (req: Request, res: Response) => {
  try {
    const lang = normalizeLang(String(req.query.lang || req.body.lang || 'uk'));
    const stationId = Number(req.body.stationId || 1);
    const performedByUserId = Number(req.body.performedByUserId || 1);
    const channel = req.body.channel === 'Web' || req.body.channel === 'Admin' ? req.body.channel : 'BLE';
    const tempOffsetC = Number(req.body.tempOffsetC ?? 0);
    const turbiditySlope = Number(req.body.turbiditySlope ?? 1);
    const turbidityIntercept = Number(req.body.turbidityIntercept ?? 0);
    const referenceNote = req.body.referenceNote ? String(req.body.referenceNote) : undefined;

    const created = await calibrationRepo.createSession({
      stationId,
      performedByUserId,
      channel,
      tempOffsetC,
      turbiditySlope,
      turbidityIntercept,
      referenceNote
    });

    await adminRepo.writeAuditLog({
      userId: performedByUserId,
      actionName: 'CREATE_CALIBRATION',
      entityName: 'CalibrationSessions',
      details: `Calibration #${created.id} on station #${stationId} via ${channel}`
    });

    res.status(201).json({
      message: getLocalizedMessage('calibrationSaved', lang),
      calibration: created
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/stations/:id/passport', async (req: Request, res: Response) => {
  try {
    const stationId = Number(req.params.id);
    const passport = await calibrationRepo.getPassportByStationId(stationId);
    if (!passport.station) {
      res.status(404).json({ error: 'Station not found' });
      return;
    }
    res.json(passport);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/samples/:id/llm-analyze', async (req: Request, res: Response) => {
  try {
    const sampleId = Number(req.params.id);
    const lang = normalizeLang(String(req.query.lang || req.body.lang || 'uk'));

    const sample = await sampleRepo.findById(sampleId);
    if (!sample) {
      res.status(404).json({ error: 'Sample not found' });
      return;
    }

    const aggregates = await measurementRepo.getAggregatesBySampleId(sampleId);
    const passport = await calibrationRepo.getPassportByStationId(sample.MonitoringPointId);
    const latestChannel = passport.sessions[0]?.Channel ?? null;

    const analysis = await llmService.analyzeSample({
      sampleTitle: sample.Title,
      aggregates,
      eventsCount: sample.Status === 'Alert' ? 2 : 0,
      latestCalibrationChannel: latestChannel,
      lang
    });

    const analysisId = await adminRepo.saveLlmAnalysis({
      sampleId,
      explanationText: analysis.explanationText,
      recalibrationRecommended: analysis.recalibrationRecommended,
      recalibrationReason: analysis.recalibrationReason,
      modelName: analysis.modelName
    });

    res.status(201).json({
      id: analysisId,
      sampleId,
      ...analysis
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/admin/users', async (_req: Request, res: Response) => {
  try {
    const users = await adminRepo.listUsers();
    res.json({ users });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.patch('/admin/users/:id', async (req: Request, res: Response) => {
  try {
    const userId = Number(req.params.id);
    const updated = await adminRepo.updateUser(userId, {
      role: req.body.role ? String(req.body.role) : undefined,
      isActive: typeof req.body.isActive === 'boolean' ? req.body.isActive : undefined
    });

    if (!updated) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    await adminRepo.writeAuditLog({
      userId: 1,
      actionName: 'UPDATE_USER',
      entityName: 'Users',
      details: `Updated user #${userId}: role=${updated.Role}, isActive=${updated.IsActive}`
    });

    res.json({ user: updated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/admin/audit-logs', async (req: Request, res: Response) => {
  try {
    const limit = Number(req.query.limit || 50);
    const logs = await adminRepo.listAuditLogs(limit);
    res.json({ logs });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/admin/thresholds', async (_req: Request, res: Response) => {
  try {
    const rules = await adminRepo.listThresholdRules();
    res.json({ rules });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/admin/thresholds', async (req: Request, res: Response) => {
  try {
    const { monitoringPointId, minTempC, maxTempC, maxTurbidityNtu, isEnabled } = req.body;
    if (!monitoringPointId) {
      res.status(400).json({ error: 'monitoringPointId is required' });
      return;
    }

    const created = await adminRepo.createThresholdRule({
      monitoringPointId: Number(monitoringPointId),
      minTempC: minTempC !== undefined && minTempC !== null ? Number(minTempC) : null,
      maxTempC: maxTempC !== undefined && maxTempC !== null ? Number(maxTempC) : null,
      maxTurbidityNtu: maxTurbidityNtu !== undefined && maxTurbidityNtu !== null ? Number(maxTurbidityNtu) : null,
      isEnabled
    });

    await adminRepo.writeAuditLog({
      userId: 1,
      actionName: 'CREATE_THRESHOLD_RULE',
      entityName: 'ThresholdRules',
      details: `Created rule #${created.Id} for point #${monitoringPointId}`
    });

    res.status(201).json({ rule: created });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/admin/threshold-events', async (req: Request, res: Response) => {
  try {
    const limit = Number(req.query.limit || 50);
    const events = await adminRepo.listThresholdEvents(limit);
    res.json({ events });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/admin/export', async (_req: Request, res: Response) => {
  try {
    const snapshot = await adminRepo.exportSnapshot();
    res.json(snapshot);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;