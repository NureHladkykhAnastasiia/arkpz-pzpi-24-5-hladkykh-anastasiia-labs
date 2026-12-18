import sql from 'mssql';
import { getDbPool } from '../db/pool';

export interface TelemetryReadingInput {
  temperatureC: number;
  turbidityNtu: number;
  sensorHealth?: string;
  measuredAtUtc?: string;
}

export interface ThresholdRuleRecord {
  Id: number;
  MonitoringPointId: number;
  MinTempC: number | null;
  MaxTempC: number | null;
  MaxTurbidityNtu: number | null;
}

export interface SampleAggregateRecord {
  SampleId: number;
  MeasurementCount: number;
  AvgTemperatureC: number | null;
  MinTemperatureC: number | null;
  MaxTemperatureC: number | null;
  AvgTurbidityNtu: number | null;
  MinTurbidityNtu: number | null;
  MaxTurbidityNtu: number | null;
  UpdatedAtUtc: Date;
}

export class MeasurementRepository {
  async ingestBatchTransactional(params: {
    sampleId: number;
    stationId: number;
    calibrationId?: number | null;
    readings: TelemetryReadingInput[];
  }): Promise<{ insertedCount: number; aggregates: SampleAggregateRecord | null; eventsCreated: number }> {
    const pool = await getDbPool();
    const transaction = new sql.Transaction(pool);
    await transaction.begin();

    try {
      const sampleCheck = await new sql.Request(transaction)
        .input('SampleId', sql.Int, params.sampleId)
        .query(`
          SELECT Id, MonitoringPointId
          FROM dbo.Samples
          WHERE Id = @SampleId
        `);

      if (sampleCheck.recordset.length === 0) {
        throw new Error(`Sample with Id=${params.sampleId} not found`);
      }

      const monitoringPointId = sampleCheck.recordset[0].MonitoringPointId;

      for (const reading of params.readings) {
        const measuredAt = reading.measuredAtUtc ? new Date(reading.measuredAtUtc) : new Date();
        await new sql.Request(transaction)
          .input('SampleId', sql.Int, params.sampleId)
          .input('StationId', sql.Int, params.stationId)
          .input('CalibrationId', sql.Int, params.calibrationId ?? null)
          .input('TemperatureC', sql.Decimal(6, 2), reading.temperatureC)
          .input('TurbidityNtu', sql.Decimal(8, 2), reading.turbidityNtu)
          .input('SensorHealth', sql.NVarChar(50), reading.sensorHealth || 'OK')
          .input('MeasuredAtUtc', sql.DateTime2(3), measuredAt)
          .query(`
            INSERT INTO dbo.Measurements (
              SampleId, StationId, CalibrationId, TemperatureC, TurbidityNtu, SensorHealth, MeasuredAtUtc
            )
            VALUES (
              @SampleId, @StationId, @CalibrationId, @TemperatureC, @TurbidityNtu, @SensorHealth, @MeasuredAtUtc
            )
          `);
      }

      await new sql.Request(transaction)
        .input('SampleId', sql.Int, params.sampleId)
        .query(`
          MERGE dbo.SampleAggregates AS target
          USING (
            SELECT
              @SampleId AS SampleId,
              COUNT(*) AS MeasurementCount,
              CAST(AVG(TemperatureC) AS DECIMAL(6, 2)) AS AvgTemp,
              CAST(MIN(TemperatureC) AS DECIMAL(6, 2)) AS MinTemp,
              CAST(MAX(TemperatureC) AS DECIMAL(6, 2)) AS MaxTemp,
              CAST(AVG(TurbidityNtu) AS DECIMAL(8, 2)) AS AvgTurb,
              CAST(MIN(TurbidityNtu) AS DECIMAL(8, 2)) AS MinTurb,
              CAST(MAX(TurbidityNtu) AS DECIMAL(8, 2)) AS MaxTurb
            FROM dbo.Measurements
            WHERE SampleId = @SampleId
          ) AS src
          ON target.SampleId = src.SampleId
          WHEN MATCHED THEN
            UPDATE SET
              MeasurementCount = src.MeasurementCount,
              AvgTemperatureC = src.AvgTemp,
              MinTemperatureC = src.MinTemp,
              MaxTemperatureC = src.MaxTemp,
              AvgTurbidityNtu = src.AvgTurb,
              MinTurbidityNtu = src.MinTurb,
              MaxTurbidityNtu = src.MaxTurb,
              UpdatedAtUtc = SYSUTCDATETIME()
          WHEN NOT MATCHED THEN
            INSERT (
              SampleId, MeasurementCount,
              AvgTemperatureC, MinTemperatureC, MaxTemperatureC,
              AvgTurbidityNtu, MinTurbidityNtu, MaxTurbidityNtu
            )
            VALUES (
              src.SampleId, src.MeasurementCount,
              src.AvgTemp, src.MinTemp, src.MaxTemp,
              src.AvgTurb, src.MinTurb, src.MaxTurb
            );
        `);

      const rulesResult = await new sql.Request(transaction)
        .input('MonitoringPointId', sql.Int, monitoringPointId)
        .query(`
          SELECT Id, MonitoringPointId, MinTempC, MaxTempC, MaxTurbidityNtu
          FROM dbo.ThresholdRules
          WHERE MonitoringPointId = @MonitoringPointId AND IsEnabled = 1
        `);

      let eventsCreated = 0;
      for (const rule of rulesResult.recordset) {
        for (const reading of params.readings) {
          if (rule.MaxTempC !== null && reading.temperatureC > rule.MaxTempC) {
            await new sql.Request(transaction)
              .input('SampleId', sql.Int, params.sampleId)
              .input('ThresholdRuleId', sql.Int, rule.Id)
              .input('MetricName', sql.NVarChar(50), 'Temperature')
              .input('ObservedValue', sql.Decimal(8, 2), reading.temperatureC)
              .input('ThresholdLimit', sql.Decimal(8, 2), rule.MaxTempC)
              .query(`
                INSERT INTO dbo.ThresholdEvents (
                  SampleId, ThresholdRuleId, MetricName, ObservedValue, ThresholdLimit, Severity
                )
                VALUES (@SampleId, @ThresholdRuleId, @MetricName, @ObservedValue, @ThresholdLimit, N'Warning')
              `);
            eventsCreated++;
          }
          if (rule.MaxTurbidityNtu !== null && reading.turbidityNtu > rule.MaxTurbidityNtu) {
            await new sql.Request(transaction)
              .input('SampleId', sql.Int, params.sampleId)
              .input('ThresholdRuleId', sql.Int, rule.Id)
              .input('MetricName', sql.NVarChar(50), 'Turbidity')
              .input('ObservedValue', sql.Decimal(8, 2), reading.turbidityNtu)
              .input('ThresholdLimit', sql.Decimal(8, 2), rule.MaxTurbidityNtu)
              .query(`
                INSERT INTO dbo.ThresholdEvents (
                  SampleId, ThresholdRuleId, MetricName, ObservedValue, ThresholdLimit, Severity
                )
                VALUES (@SampleId, @ThresholdRuleId, @MetricName, @ObservedValue, @ThresholdLimit, N'Warning')
              `);
            eventsCreated++;
          }
        }
      }

      const aggResult = await new sql.Request(transaction)
        .input('SampleId', sql.Int, params.sampleId)
        .query(`
          SELECT * FROM dbo.SampleAggregates WHERE SampleId = @SampleId
        `);

      await transaction.commit();
      return {
        insertedCount: params.readings.length,
        aggregates: (aggResult.recordset[0] as SampleAggregateRecord) ?? null,
        eventsCreated
      };
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  }

  async getAggregatesBySampleId(sampleId: number): Promise<SampleAggregateRecord | null> {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('SampleId', sql.Int, sampleId)
      .query(`
        SELECT * FROM dbo.SampleAggregates WHERE SampleId = @SampleId
      `);
    return (result.recordset[0] as SampleAggregateRecord) ?? null;
  }

  async getRecentMeasurementsBySampleId(sampleId: number, limit = 50) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('SampleId', sql.Int, sampleId)
      .input('Limit', sql.Int, limit)
      .query(`
        SELECT TOP (@Limit)
          Id, SampleId, StationId, CalibrationId, TemperatureC, TurbidityNtu, SensorHealth, MeasuredAtUtc
        FROM dbo.Measurements
        WHERE SampleId = @SampleId
        ORDER BY MeasuredAtUtc DESC, Id DESC
      `);
    return result.recordset;
  }
}