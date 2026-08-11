import type { FastifyInstance } from 'fastify';
import type { StartAuditRequest } from '@ai-autopsy/shared';
import { auditStore } from '../store/audit-store';
import { getHistory, getTrend } from '../store/history-store';
import { runAudit } from '../pipeline/run-audit';
import path from 'path';

export async function auditRoutes(app: FastifyInstance): Promise<void> {
  app.get('/health', async () => ({
    status: 'ok',
    service: 'ai-autopsy-api',
    version: '0.1.0',
  }));

  app.post<{ Body: StartAuditRequest }>('/audit/start', async (request, reply) => {
    const { repoPath, repoName } = request.body;

    if (!repoPath) {
      return reply.status(400).send({ error: 'repoPath is required' });
    }

    const resolvedPath = path.resolve(repoPath);
    const name = repoName ?? path.basename(resolvedPath);
    const run = auditStore.createRun(resolvedPath, name);

    runAudit(run.id, resolvedPath, name).catch((err) => {
      auditStore.updateRun(run.id, {
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
        progress: { stage: 'failed', percent: 0, message: 'Audit failed' },
      });
    });

    return { runId: run.id, status: 'running' as const };
  });

  app.get<{ Params: { id: string } }>('/audit/:id/status', async (request, reply) => {
    const run = auditStore.getRun(request.params.id);
    if (!run) return reply.status(404).send({ error: 'Audit run not found' });
    return { run };
  });

  app.get<{ Params: { id: string } }>('/audit/:id/report', async (request, reply) => {
    const report = auditStore.getReport(request.params.id);
    if (!report) {
      const run = auditStore.getRun(request.params.id);
      if (run?.status === 'running') {
        return reply.status(202).send({ error: 'Audit still running', run });
      }
      return reply.status(404).send({ error: 'Report not found' });
    }
    return { report };
  });

  app.get('/audit/history', async (request) => {
    const repoName = (request.query as { repo?: string }).repo;
    return { history: getHistory(repoName) };
  });

  app.get('/audit/history/trends', async (request, reply) => {
    const repoName = (request.query as { repo?: string }).repo;
    if (!repoName) return reply.status(400).send({ error: 'repo query param required' });
    return { trend: getTrend(repoName) };
  });
}
