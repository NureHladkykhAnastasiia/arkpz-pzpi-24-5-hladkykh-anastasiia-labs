import sql from 'mssql';
import { getDbPool } from '../db/pool';

export class AdminRepository {
  async writeAuditLog(params: {
    userId?: number | null;
    actionName: string;
    entityName: string;
    details?: string;
  }): Promise<void> {
    const pool = await getDbPool();
    await pool
      .request()
      .input('UserId', sql.Int, params.userId ?? null)
      .input('ActionName', sql.NVarChar(100), params.actionName)
      .input('EntityName', sql.NVarChar(100), params.entityName)
      .input('Details', sql.NVarChar(1000), params.details ?? null)
      .query(`
        INSERT INTO dbo.AuditLogs (UserId, ActionName, EntityName, Details)
        VALUES (@UserId, @ActionName, @EntityName, @Details)
      `);
  }

  async listUsers() {
    const pool = await getDbPool();
    const result = await pool.request().query(`
      SELECT Id, Email, FullName, Role, PreferredLang, UnitSystem, TimeZoneId, IsActive, CreatedAtUtc
      FROM dbo.Users
      ORDER BY Id ASC
    `);
    return result.recordset;
  }

  async exportSnapshot() {
    const pool = await getDbPool();
    const [samples, aggregates, calibrations, events] = await Promise.all([
      pool.request().query('SELECT * FROM dbo.Samples'),
      pool.request().query('SELECT * FROM dbo.SampleAggregates'),
      pool.request().query('SELECT * FROM dbo.CalibrationSessions'),
      pool.request().query('SELECT * FROM dbo.ThresholdEvents')
    ]);

    return {
      exportedAtUtc: new Date().toISOString(),
      database: 'AquaSenseDb',
      samples: samples.recordset,
      sampleAggregates: aggregates.recordset,
      calibrationSessions: calibrations.recordset,
      thresholdEvents: events.recordset
    };
  }

  async saveLlmAnalysis(params: {
    sampleId: number;
    explanationText: string;
    recalibrationRecommended: boolean;
    recalibrationReason: string | null;
    modelName: string;
  }) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('SampleId', sql.Int, params.sampleId)
      .input('ExplanationText', sql.NVarChar(sql.MAX), params.explanationText)
      .input('RecalibrationRecommended', sql.Bit, params.recalibrationRecommended ? 1 : 0)
      .input('RecalibrationReason', sql.NVarChar(500), params.recalibrationReason)
      .input('ModelName', sql.NVarChar(100), params.modelName)
      .query(`
        INSERT INTO dbo.LlmAnalyses (
          SampleId, ExplanationText, RecalibrationRecommended, RecalibrationReason, ModelName
        )
        OUTPUT INSERTED.Id
        VALUES (
          @SampleId, @ExplanationText, @RecalibrationRecommended, @RecalibrationReason, @ModelName
        )
      `);

    return result.recordset[0].Id as number;
  }

  async listAuditLogs(limit = 50) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('Limit', sql.Int, limit)
      .query(`
        SELECT TOP (@Limit) Id, UserId, ActionName, EntityName, Details, CreatedAtUtc
        FROM dbo.AuditLogs
        ORDER BY Id DESC
      `);
    return result.recordset;
  }

  async listThresholdRules() {
    const pool = await getDbPool();
    const result = await pool.request().query(`
      SELECT Id, MonitoringPointId, MinTempC, MaxTempC, MaxTurbidityNtu, IsEnabled
      FROM dbo.ThresholdRules
      ORDER BY Id ASC
    `);
    return result.recordset;
  }

  async createThresholdRule(params: {
    monitoringPointId: number;
    minTempC?: number | null;
    maxTempC?: number | null;
    maxTurbidityNtu?: number | null;
    isEnabled?: boolean;
  }) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('MonitoringPointId', sql.Int, params.monitoringPointId)
      .input('MinTempC', sql.Decimal(6, 2), params.minTempC ?? null)
      .input('MaxTempC', sql.Decimal(6, 2), params.maxTempC ?? null)
      .input('MaxTurbidityNtu', sql.Decimal(8, 2), params.maxTurbidityNtu ?? null)
      .input('IsEnabled', sql.Bit, params.isEnabled === false ? 0 : 1)
      .query(`
        INSERT INTO dbo.ThresholdRules (MonitoringPointId, MinTempC, MaxTempC, MaxTurbidityNtu, IsEnabled)
        OUTPUT INSERTED.*
        VALUES (@MonitoringPointId, @MinTempC, @MaxTempC, @MaxTurbidityNtu, @IsEnabled)
      `);
    return result.recordset[0];
  }

  async listThresholdEvents(limit = 50) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('Limit', sql.Int, limit)
      .query(`
        SELECT TOP (@Limit) *
        FROM dbo.ThresholdEvents
        ORDER BY Id DESC
      `);
    return result.recordset;
  }

  async updateUser(userId: number, params: { role?: string; isActive?: boolean }) {
    const pool = await getDbPool();
    const currentRes = await pool
      .request()
      .input('Id', sql.Int, userId)
      .query(`SELECT Id, Role, IsActive FROM dbo.Users WHERE Id = @Id`);

    if (currentRes.recordset.length === 0) {
      return null;
    }

    const current = currentRes.recordset[0];
    const nextRole = params.role ?? current.Role;
    const nextActive = params.isActive !== undefined ? (params.isActive ? 1 : 0) : current.IsActive;

    const updatedRes = await pool
      .request()
      .input('Id', sql.Int, userId)
      .input('Role', sql.NVarChar(50), nextRole)
      .input('IsActive', sql.Bit, nextActive)
      .query(`
        UPDATE dbo.Users
        SET Role = @Role, IsActive = @IsActive
        OUTPUT INSERTED.Id, INSERTED.Email, INSERTED.FullName, INSERTED.Role, INSERTED.IsActive
        WHERE Id = @Id
      `);

    return updatedRes.recordset[0];
  }
}