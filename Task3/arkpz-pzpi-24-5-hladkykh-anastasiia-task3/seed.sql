INSERT INTO dbo.Users (Email, FullName, PasswordHash, Role, PreferredLang, UnitSystem, TimeZoneId)
VALUES
(N'admin@aquasense.local', N'Гладких Анастасія', N'demo-hash-admin', N'Admin', N'uk', N'metric', N'Europe/Kyiv'),
(N'operator@aquasense.local', N'Оператор Проб', N'demo-hash-op', N'Operator', N'en', N'imperial', N'America/New_York');

INSERT INTO dbo.Stations (DeviceCode, Name, FirmwareVersion, CertificateThumbprint, Status, OwnerId, LastSeenUtc)
VALUES
(N'ESP32-NODE-01', N'Навчальна станція №1', N'1.0.0-mvp', N'SHA256:9F86D081884C7D659A2FEAA0C55AD015', N'Online', 1, SYSUTCDATETIME());

INSERT INTO dbo.MonitoringPoints (Title, Description, Latitude, Longitude, DepthMeters, StationId)
VALUES
(N'Навчальна ємність №1', N'Тестовий резервуар для перевірки температури та каламутності', 50.010200, 36.231400, 0.45, 1);

INSERT INTO dbo.Samples (QrCode, Title, MonitoringPointId, Status)
VALUES
(N'QR-SAMPLE-001', N'Проба ранкова №1', 1, N'Active');

INSERT INTO dbo.CalibrationSessions (StationId, PerformedByUserId, Channel, TempOffsetC, TurbiditySlope, TurbidityIntercept, ReferenceNote)
VALUES
(1, 1, N'BLE', 0.0000, 1.000000, 0.0000, N'Початкове калібрування на поверхні (0 NTU / водопровідна вода)');

INSERT INTO dbo.ThresholdRules (MonitoringPointId, MinTempC, MaxTempC, MaxTurbidityNtu, IsEnabled)
VALUES
(1, 5.00, 30.00, 25.00, 1);
GO