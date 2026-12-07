import { getMongoConfig } from './config/env.js';
import { connectToDatabase } from './db/mongo.js';
import { createApp } from './app.js';

async function startServer() {
  const { port } = getMongoConfig();

  try {
    await connectToDatabase();
    console.log('Connected to MongoDB Atlas database: mcq');
  } catch (err) {
    console.error('Initial MongoDB Atlas connection failed:', err?.name || 'ConnectionError');
  }

  const app = createApp();
  app.listen(port, () => {
    console.log(`MCQ Preparation API server listening on http://localhost:${port}`);
  });
}

startServer();
