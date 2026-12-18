-- Схема базы данных для серверной части системы AquaSense Node (MS SQL Server)

IF OBJECT_ID('dbo.AuditLogs', 'U') IS NOT NULL DROP TABLE dbo.AuditLogs;
IF OBJECT_ID('dbo.LlmAnalyses', 'U') IS NOT NULL DROP TABLE dbo.LlmAnalyses;
IF OBJECT_ID('dbo.ThresholdEvents', 'U') IS NOT NULL DROP TABLE dbo.ThresholdEvents;
IF OBJECT_ID('dbo.ThresholdRules', 'U') IS NOT NULL DROP TABLE dbo.ThresholdRules;
IF OBJECT_ID('dbo.Observations', 'U') IS NOT NULL DROP TABLE dbo.Observations;
IF OBJECT_ID('dbo.SampleAggregates', 'U') IS NOT NULL DROP TABLE dbo.SampleAggregates;
IF OBJECT_ID('dbo.Measurements', 'U') IS NOT NULL DROP TABLE dbo.Measurements;
IF OBJECT_ID('dbo.CalibrationSessions', 'U') IS NOT NULL DROP TABLE dbo.CalibrationSessions;
IF OBJECT_ID('dbo.Samples', 'U') IS NOT NULL DROP TABLE dbo.Samples;
IF OBJECT_ID('dbo.MonitoringPoints', 'U') IS NOT NULL DROP TABLE dbo.MonitoringPoints;
IF OBJECT_ID('dbo.Stations', 'U') IS NOT NULL DROP TABLE dbo.Stations;
IF OBJECT_ID('dbo.Users', 'U') IS NOT NULL DROP TABLE dbo.Users;
GO

CREATE TABLE dbo.Users (
    Id INT IDENTITY(1,1) PRIMARY KEY,
    Email NVARCHAR(255) NOT NULL UNIQUE,
    FullName NVARCHAR(200) NOT NULL,
    PasswordHash NVARCHAR(255) NOT NULL,
    Role NVARCHAR(30) NOT NULL DEFAULT 'Operator', -- Admin, Operator, Viewer
    PreferredLang NVARCHAR(10) NOT NULL DEFAULT 'uk', -- uk, en
    UnitSystem NVARCHAR(20) NOT NULL DEFAULT 'metric', -- metric, imperial
    TimeZoneId NVARCHAR(100) NOT NULL DEFAULT 'Europe/Kyiv',
    IsActive BIT NOT NULL DEFAULT 1,
    CreatedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE dbo.Stations (
    Id INT IDENTITY(1,1) PRIMARY KEY,
    DeviceCode NVARCHAR(100) NOT NULL UNIQUE,
    Name NVARCHAR(150) NOT NULL,
    FirmwareVersion NVARCHAR(50) NULL,
    CertificateThumbprint NVARCHAR(128) NULL,
    Status NVARCHAR(30) NOT NULL DEFAULT 'Online', -- Online, Offline, CalibrationRequired
    OwnerId INT NOT NULL,
    LastSeenUtc DATETIME2(3) NULL,
    CreatedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Stations_Users FOREIGN KEY (OwnerId) REFERENCES dbo.Users(Id)
);

CREATE TABLE dbo.MonitoringPoints (
    Id INT IDENTITY(1,1) PRIMARY KEY,
    Title NVARCHAR(200) NOT NULL,
    Description NVARCHAR(500) NULL,
    Latitude DECIMAL(9,6) NULL,
    Longitude DECIMAL(9,6) NULL,
    DepthMeters DECIMAL(6,2) NULL,
    StationId INT NOT NULL,
    CreatedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_MonitoringPoints_Stations FOREIGN KEY (StationId) REFERENCES dbo.Stations(Id)
);

CREATE TABLE dbo.Samples (
    Id INT IDENTITY(1,1) PRIMARY KEY,
    QrCode NVARCHAR(120) NOT NULL UNIQUE,
    Title NVARCHAR(200) NOT NULL,
    MonitoringPointId INT NOT NULL,
    Status NVARCHAR(30) NOT NULL DEFAULT 'Active', -- Active, Completed, Alert
    StartedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    EndedAtUtc DATETIME2(3) NULL,
    CONSTRAINT FK_Samples_MonitoringPoints FOREIGN KEY (MonitoringPointId) REFERENCES dbo.MonitoringPoints(Id)
);

CREATE TABLE dbo.CalibrationSessions (
    Id INT IDENTITY(1,1) PRIMARY KEY,
    StationId INT NOT NULL,
    PerformedByUserId INT NOT NULL,
    Channel NVARCHAR(30) NOT NULL, -- BLE, Web, Admin
    TempOffsetC DECIMAL(8,4) NOT NULL DEFAULT 0,
    TurbiditySlope DECIMAL(10,6) NOT NULL DEFAULT 1,
    TurbidityIntercept DECIMAL(10,4) NOT NULL DEFAULT 0,
    ReferenceNote NVARCHAR(300) NULL,
    ValidUntilUtc DATETIME2(3) NULL,
    CalibratedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_CalibrationSessions_Stations FOREIGN KEY (StationId) REFERENCES dbo.Stations(Id),
    CONSTRAINT FK_CalibrationSessions_Users FOREIGN KEY (PerformedByUserId) REFERENCES dbo.Users(Id)
);

CREATE TABLE dbo.Measurements (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    SampleId INT NOT NULL,
    StationId INT NOT NULL,
    CalibrationId INT NULL,
    TemperatureC DECIMAL(6,2) NOT NULL,
    TurbidityNtu DECIMAL(8,2) NOT NULL,
    SensorHealth NVARCHAR(50) NOT NULL DEFAULT 'OK',
    MeasuredAtUtc DATETIME2(3) NOT NULL,
    ReceivedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Measurements_Samples FOREIGN KEY (SampleId) REFERENCES dbo.Samples(Id),
    CONSTRAINT FK_Measurements_Stations FOREIGN KEY (StationId) REFERENCES dbo.Stations(Id),
    CONSTRAINT FK_Measurements_Calibration FOREIGN KEY (CalibrationId) REFERENCES dbo.CalibrationSessions(Id)
);

CREATE TABLE dbo.SampleAggregates (
    SampleId INT PRIMARY KEY,
    MeasurementCount INT NOT NULL DEFAULT 0,
    AvgTemperatureC DECIMAL(6,2) NULL,
    MinTemperatureC DECIMAL(6,2) NULL,
    MaxTemperatureC DECIMAL(6,2) NULL,
    AvgTurbidityNtu DECIMAL(8,2) NULL,
    MinTurbidityNtu DECIMAL(8,2) NULL,
    MaxTurbidityNtu DECIMAL(8,2) NULL,
    UpdatedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_SampleAggregates_Samples FOREIGN KEY (SampleId) REFERENCES dbo.Samples(Id)
);

CREATE TABLE dbo.ThresholdRules (
    Id INT IDENTITY(1,1) PRIMARY KEY,
    MonitoringPointId INT NOT NULL,
    MinTempC DECIMAL(6,2) NULL,
    MaxTempC DECIMAL(6,2) NULL,
    MaxTurbidityNtu DECIMAL(8,2) NULL,
    IsEnabled BIT NOT NULL DEFAULT 1,
    CONSTRAINT FK_ThresholdRules_MonitoringPoints FOREIGN KEY (MonitoringPointId) REFERENCES dbo.MonitoringPoints(Id)
);

CREATE TABLE dbo.ThresholdEvents (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    SampleId INT NOT NULL,
    ThresholdRuleId INT NOT NULL,
    MetricName NVARCHAR(50) NOT NULL, -- Temperature, Turbidity
    ObservedValue DECIMAL(8,2) NOT NULL,
    ThresholdLimit DECIMAL(8,2) NOT NULL,
    Severity NVARCHAR(20) NOT NULL DEFAULT 'Warning', -- Warning, Critical
    DetectedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_ThresholdEvents_Samples FOREIGN KEY (SampleId) REFERENCES dbo.Samples(Id),
    CONSTRAINT FK_ThresholdEvents_Rules FOREIGN KEY (ThresholdRuleId) REFERENCES dbo.ThresholdRules(Id)
);

CREATE TABLE dbo.Observations (
    Id INT IDENTITY(1,1) PRIMARY KEY,
    SampleId INT NOT NULL,
    AuthorUserId INT NOT NULL,
    NoteText NVARCHAR(1000) NOT NULL,
    ObservedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Observations_Samples FOREIGN KEY (SampleId) REFERENCES dbo.Samples(Id),
    CONSTRAINT FK_Observations_Users FOREIGN KEY (AuthorUserId) REFERENCES dbo.Users(Id)
);

CREATE TABLE dbo.LlmAnalyses (
    Id INT IDENTITY(1,1) PRIMARY KEY,
    SampleId INT NOT NULL,
    ExplanationText NVARCHAR(MAX) NOT NULL,
    RecalibrationRecommended BIT NOT NULL DEFAULT 0,
    RecalibrationReason NVARCHAR(500) NULL,
    ModelName NVARCHAR(100) NOT NULL DEFAULT 'gemini-2.5-flash',
    CreatedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_LlmAnalyses_Samples FOREIGN KEY (SampleId) REFERENCES dbo.Samples(Id)
);

CREATE TABLE dbo.AuditLogs (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    UserId INT NULL,
    ActionName NVARCHAR(100) NOT NULL,
    EntityName NVARCHAR(100) NOT NULL,
    Details NVARCHAR(1000) NULL,
    CreatedAtUtc DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_AuditLogs_Users FOREIGN KEY (UserId) REFERENCES dbo.Users(Id)
);
GO

CREATE INDEX IX_Measurements_SampleId_MeasuredAt ON dbo.Measurements(SampleId, MeasuredAtUtc);
CREATE INDEX IX_ThresholdEvents_SampleId ON dbo.ThresholdEvents(SampleId);
GO