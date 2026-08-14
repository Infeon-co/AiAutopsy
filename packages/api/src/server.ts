import Fastify from 'fastify';
import cors from '@fastify/cors';
import { auditRoutes } from './routes/audit';
import { fixRoutes } from './routes/fix';
import { githubRoutes } from './routes/github';
import { securityRoutes } from './routes/security';

const PORT = Number(process.env.PORT ?? 3847);
const HOST = process.env.HOST ?? '127.0.0.1';

export async function buildServer() {
  const app = Fastify({ logger: true });

  await app.register(cors, {
    origin: true,
    methods: ['GET', 'POST', 'OPTIONS'],
  });

  await app.register(auditRoutes);
  await app.register(fixRoutes);
  await app.register(githubRoutes);
  await app.register(securityRoutes);

  return app;
}

export async function startServer() {
  const app = await buildServer();
  await app.listen({ port: PORT, host: HOST });
  console.log(`AiAutopsy API running at http://${HOST}:${PORT}`);
  return app;
}
