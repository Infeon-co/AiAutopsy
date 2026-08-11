import './pipeline/register-stages';
import { startServer } from './server';

startServer().catch((err) => {
  console.error('Failed to start AiAutopsy API:', err);
  process.exit(1);
});
