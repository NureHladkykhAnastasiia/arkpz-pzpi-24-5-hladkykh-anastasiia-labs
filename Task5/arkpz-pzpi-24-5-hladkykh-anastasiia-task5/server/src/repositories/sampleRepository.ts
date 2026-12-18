import sql from 'mssql';
import { getDbPool } from '../db/pool';

export interface SampleRecord {
  Id: number;
  QrCode: string;
  Title: string;
  MonitoringPointId: number;
  PointTitle: string;
  DepthMeters: number | null;
  Status: string;
  StartedAtUtc: Date;
  EndedAtUtc: Date | null;
}

export interface CreateSampleInput {
  qrCode: string;
  title: string;
  monitoringPointId: number;
}

export class SampleRepository {
  async findAll(): Promise<SampleRecord[]> {
    const pool = await getDbPool();
    const result = await pool.request().query(`
      SELECT
        s.Id,
        s.QrCode,
        s.Title,
        s.MonitoringPointId,
        mp.Title AS PointTitle,
        mp.DepthMeters,
        s.Status,
        s.StartedAtUtc,
        s.EndedAtUtc
      FROM dbo.Samples s
      INNER JOIN dbo.MonitoringPoints mp ON mp.Id = s.MonitoringPointId
      ORDER BY s.Id DESC
    `);
    return result.recordset as SampleRecord[];
  }

  async findById(id: number): Promise<SampleRecord | null> {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('Id', sql.Int, id)
      .query(`
        SELECT
          s.Id,
          s.QrCode,
          s.Title,
          s.MonitoringPointId,
          mp.Title AS PointTitle,
          mp.DepthMeters,
          s.Status,
          s.StartedAtUtc,
          s.EndedAtUtc
        FROM dbo.Samples s
        INNER JOIN dbo.MonitoringPoints mp ON mp.Id = s.MonitoringPointId
        WHERE s.Id = @Id
      `);
    return (result.recordset[0] as SampleRecord) ?? null;
  }

  async create(input: CreateSampleInput): Promise<SampleRecord> {
    const pool = await getDbPool();
    const insertResult = await pool
      .request()
      .input('QrCode', sql.NVarChar(120), input.qrCode)
      .input('Title', sql.NVarChar(200), input.title)
      .input('MonitoringPointId', sql.Int, input.monitoringPointId)
      .query(`
        INSERT INTO dbo.Samples (QrCode, Title, MonitoringPointId, Status)
        OUTPUT INSERTED.Id
        VALUES (@QrCode, @Title, @MonitoringPointId, N'Active')
      `);

    const newId = insertResult.recordset[0].Id as number;

    await pool
      .request()
      .input('SampleId', sql.Int, newId)
      .query(`
        INSERT INTO dbo.SampleAggregates (SampleId, MeasurementCount)
        VALUES (@SampleId, 0)
      `);

    const created = await this.findById(newId);
    if (!created) {
      throw new Error('Failed to load created sample');
    }
    return created;
  }
}