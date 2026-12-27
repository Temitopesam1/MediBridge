// Starts the app on a throwaway database filled with the demo data.
import mongoose from 'mongoose';
import { connect } from '../server/src/db.js';
import { seed } from '../server/src/seed.js';

const uri = new URL(process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017');
uri.pathname = '/medibridge_e2e';
process.env.MONGODB_URI = uri.href;
await connect();
await mongoose.connection.dropDatabase();
await Promise.all(Object.values(mongoose.models).map((m) => m.createIndexes()));
await seed();
await mongoose.disconnect();
await import('../server/src/index.js');
