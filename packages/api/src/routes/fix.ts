import type { FastifyInstance } from 'fastify';
import { auditStore } from '../store/audit-store';
import { fixAllSafe, generateFix, previewFix } from '../services/fix-engine';

export async function fixRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Params: { id: string; issueId: string } }>(
    '/audit/:id/fix/:issueId/preview',
    async (request, reply) => {
      const run = auditStore.getRun(request.params.id);
      const report = auditStore.getReport(request.params.id);
      if (!run || !report) return reply.status(404).send({ error: 'Audit not found' });

      const issue = report.issues.find((i) => i.id === request.params.issueId);
      if (!issue) return reply.status(404).send({ error: 'Issue not found' });

      const patch = previewFix(run.repoPath, issue);
      if (!patch) return reply.status(400).send({ error: 'No fix available' });
      return { patch };
    }
  );

  app.post<{ Params: { id: string; issueId: string } }>(
    '/audit/:id/fix/:issueId',
    async (request, reply) => {
      const run = auditStore.getRun(request.params.id);
      const report = auditStore.getReport(request.params.id);
      if (!run || !report) return reply.status(404).send({ error: 'Audit not found' });

      const issue = report.issues.find((i) => i.id === request.params.issueId);
      if (!issue) return reply.status(404).send({ error: 'Issue not found' });

      const result = generateFix(run.repoPath, issue);
      if (result.success && result.patch) {
        const { applyFix } = await import('../services/fix-engine');
        applyFix(run.repoPath, result.patch);
      }
      return { result };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/audit/:id/fix-all-safe',
    async (request, reply) => {
      const run = auditStore.getRun(request.params.id);
      const report = auditStore.getReport(request.params.id);
      if (!run || !report) return reply.status(404).send({ error: 'Audit not found' });

      const result = await fixAllSafe(run.repoPath, report.issues);
      return { result };
    }
  );
}
