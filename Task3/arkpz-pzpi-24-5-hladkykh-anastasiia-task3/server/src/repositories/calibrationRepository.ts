import sql from 'mssql';
import { getDbPool } from '../db/pool';

export interface CreateCalibrationInput {
  stationId: number;
  performedByUserId: number;
  channel: 'BLE' | 'Web' | 'Admin';
  tempOffsetC: number;
  turbiditySlope: number;
  turbidityIntercept: number;
  referenceNote?: string;
}

export class CalibrationRepository {
  async createSession(input: CreateCalibrationInput) {
    const pool = await getDbPool();
    const validUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const result = await pool
      .request()
      .input('StationId', sql.Int, input.stationId)
      .input('PerformedByUserId', sql.Int, input.performedByUserId)
      .input('Channel', sql.NVarChar(30), input.channel)
      .input('TempOffsetC', sql.Decimal(8, 4), input.tempOffsetC)
      .input('TurbiditySlope', sql.Decimal(10, 6), input.turbiditySlope)
      .input('TurbidityIntercept', sql.Decimal(10, 4), input.turbidityIntercept)
      .input('ReferenceNote', sql.NVarChar(300), input.referenceNote ?? null)
      .input('ValidUntilUtc', sql.DateTime2(3), validUntil)
      .query(`
        INSERT INTO dbo.CalibrationSessions (
          StationId, PerformedByUserId, Channel, TempOffsetC, TurbiditySlope, TurbidityIntercept, ReferenceNote, ValidUntilUtc
        )
        OUTPUT INSERTED.Id
        VALUES (
          @StationId, @PerformedByUserId, @Channel, @TempOffsetC, @TurbiditySlope, @TurbidityIntercept, @ReferenceNote, @ValidUntilUtc
        )
      `);

    return { id: result.recordset[0].Id as number, validUntilUtc: validUntil };
  }

  async getPassportByStationId(stationId: number) {
    const pool = await getDbPool();
    const stationResult = await pool
      .request()
      .input('StationId', sql.Int, stationId)
      .query(`
        SELECT Id, DeviceCode, Name, FirmwareVersion, CertificateThumbprint, Status, LastSeenUtc
        FROM dbo.Stations
        WHERE Id = @StationId
      `);

    const sessionsResult = await pool
      .request()
      .input('StationId', sql.Int, stationId)
      .query(`
        SELECT TOP 10
          Id, StationId, Channel, TempOffsetC, TurbiditySlope, TurbidityIntercept, ReferenceNote, ValidUntilUtc, CalibratedAtUtc
        FROM dbo.CalibrationSessions
        WHERE StationId = @StationId
        ORDER BY CalibratedAtUtc DESC, Id DESC
      `);

    return {
      station: stationResult.recordset[0] ?? null,
      sessions: sessionsResult.recordset
    };
  }
}