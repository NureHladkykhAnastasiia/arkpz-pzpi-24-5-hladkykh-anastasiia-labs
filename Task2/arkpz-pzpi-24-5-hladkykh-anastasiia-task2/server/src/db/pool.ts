import sql from 'mssql';

export interface DbConfig {
  server: string;
  port: number;
  database: string;
  user?: string;
  password?: string;
  trustServerCertificate: boolean;
}

let poolPromise: any = null;

export function getDbConfigFromEnv(): DbConfig {
  const rawServer = process.env.DB_SERVER || 'localhost';
  const cleanServer = rawServer.includes('\\') ? rawServer.split('\\')[0] : rawServer;

  return {
    server: cleanServer,
    port: Number(process.env.DB_PORT || 1433),
    database: process.env.DB_DATABASE || 'AquaSenseDb',
    user: process.env.DB_USER || undefined,
    password: process.env.DB_PASSWORD || undefined,
    trustServerCertificate: (process.env.DB_TRUST_SERVER_CERT || 'true').toLowerCase() === 'true'
  };
}

export async function getDbPool(): Promise<any> {
  if (poolPromise) {
    return poolPromise;
  }

  const cfg = getDbConfigFromEnv();
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(cfg.server);

  const sqlConfig: any = {
    server: cfg.server,
    port: cfg.port,
    database: cfg.database,
    ...(cfg.user ? { user: cfg.user } : {}),
    ...(cfg.password ? { password: cfg.password } : {}),
    options: {
      encrypt: !isIp,
      trustServerCertificate: cfg.trustServerCertificate
    },
    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 30000
    }
  };

  const pool = new sql.ConnectionPool(sqlConfig);
  poolPromise = await pool.connect();
  return poolPromise;
}