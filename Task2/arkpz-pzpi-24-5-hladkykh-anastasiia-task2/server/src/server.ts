import dotenv from 'dotenv';
import { createApp } from './app';
import { getDbPool } from './db/pool';

dotenv.config();

const port = Number(process.env.PORT || 3000);
const app = createApp();

async function start() {
  try {
    await getDbPool();
    console.log('Connected to Microsoft SQL Server (AquaSenseDb)');
    app.listen(port, () => {
      console.log(`AquaSense Node Web API listening on http://localhost:${port}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();