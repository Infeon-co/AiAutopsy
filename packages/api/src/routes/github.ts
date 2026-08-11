import type { FastifyInstance } from 'fastify';
import type { CreatePrRequest, GitHubWebhookPayload } from '@ai-autopsy/shared';
import {
  createPullRequest,
  getGitHubUser,
  handlePushWebhook,
  listRepos,
} from '../services/github-service';

export async function githubRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: { token: string } }>('/github/user', async (request, reply) => {
    const { token } = request.body;
    if (!token) return reply.status(400).send({ error: 'token required' });
    try {
      const user = await getGitHubUser(token);
      return { user };
    } catch {
      return reply.status(401).send({ error: 'Invalid GitHub token' });
    }
  });

  app.post<{ Body: { token: string } }>('/github/repos', async (request, reply) => {
    const { token } = request.body;
    if (!token) return reply.status(400).send({ error: 'token required' });
    try {
      const repos = await listRepos(token);
      return { repos };
    } catch {
      return reply.status(401).send({ error: 'Invalid GitHub token' });
    }
  });

  app.post<{ Body: CreatePrRequest }>('/github/create-pr', async (request, reply) => {
    const { token, owner, repo, runId, baseBranch } = request.body;
    if (!token || !owner || !repo || !runId) {
      return reply.status(400).send({ error: 'token, owner, repo, runId required' });
    }
    try {
      const result = await createPullRequest(token, owner, repo, runId, baseBranch);
      return { result };
    } catch (err) {
      return reply.status(500).send({
        error: err instanceof Error ? err.message : 'Failed to create PR',
      });
    }
  });

  app.post<{ Body: GitHubWebhookPayload & { token?: string } }>(
    '/webhook/github',
    async (request, reply) => {
      const payload = request.body;
      if (payload.ref && payload.repository) {
        try {
          const runId = await handlePushWebhook(payload, payload.token ?? process.env.GITHUB_TOKEN);
          return { runId, message: runId ? 'Audit started' : 'Webhook received (no token for clone)' };
        } catch (err) {
          return reply.status(500).send({
            error: err instanceof Error ? err.message : 'Webhook processing failed',
          });
        }
      }
      return reply.status(400).send({ error: 'Invalid webhook payload' });
    }
  );
}
