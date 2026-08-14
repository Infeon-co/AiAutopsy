import type { FastifyInstance } from 'fastify';
import type { StartAuditRequest } from '@ai-autopsy/shared';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import fs from 'fs';
import { runSecurityAudit } from '../services/security-audit';
import { securityStore } from '../store/security-store';

export async function securityRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: StartAuditRequest }>('/audit/security', async (request, reply) => {
    const { repoPath, repoName } = request.body;

    if (!repoPath) {
      return reply.status(400).send({ error: 'repoPath is required' });
    }

    const resolvedPath = path.resolve(repoPath);
    if (!fs.existsSync(resolvedPath)) {
      return reply.status(400).send({ error: `Path not found: ${resolvedPath}` });
    }

    const name = repoName ?? path.basename(resolvedPath);
    const runId = uuidv4();

    try {
      const report = await runSecurityAudit(runId, resolvedPath, name);
      securityStore.save(report);
      return { runId, status: 'complete' as const, report };
    } catch (err) {
      return reply.status(500).send({
        error: err instanceof Error ? err.message : 'Security audit failed',
      });
    }
  });

  app.get<{ Params: { id: string } }>('/audit/security/:id', async (request, reply) => {
    const report = securityStore.get(request.params.id);
    if (!report) return reply.status(404).send({ error: 'Security report not found' });
    return { report };
  });
}
