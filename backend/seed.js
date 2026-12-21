require('dotenv').config();
const mongoose = require('mongoose');
const GuestDemoService = require('./src/services/guestDemoService');

async function runSeed() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/campusconnect_pro';
  await mongoose.connect(uri);
  const demo = await GuestDemoService.seedGuestSession('guest_seed_sample');
  console.log('Seeded isolated sample drive:', demo.guestSessionId);
  console.log('Sample Job ID:', demo.sampleJobId);
  await mongoose.disconnect();
}

runSeed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
