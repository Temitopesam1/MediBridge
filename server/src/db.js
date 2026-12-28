import mongoose from 'mongoose';

export async function connect(uri = process.env.MONGODB_URI) {
  if (!uri) throw new Error('MONGODB_URI is not set. Copy .env.example to .env and fill it in.');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  // The unique indexes prevent double bookings, so finish building them before serving.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}

export const disconnect = () => mongoose.disconnect();
