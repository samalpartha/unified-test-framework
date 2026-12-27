import { test, expect } from '../../src/fixtures/web-api';

test.describe('Posts API', () => {
  test('lists posts', {tag:['@public','@smoke','@regression']}, async ({ api }) => {
    const posts = await api.expectOk<Array<{ id: number; title: string }>>(api.get('/posts'));
    expect(posts.length).toBeGreaterThan(0);
    expect(posts[0]).toHaveProperty('title');
  });

  test('creates a post', {tag:['@public','@smoke','@regression']}, async ({ api }) => {
    const created = await api.expectOk<{ id: number; title: string }>(
      api.post('/posts', { title: 'unified', body: 'from the framework', userId: 1 }),
      201,
    );
    expect(created.title).toBe('unified');
  });

  test('returns 404 for an unknown post', {tag:['@public','@smoke','@regression']}, async ({ api }) => {
    const { status } = await api.get('/posts/999999');
    expect(status).toBe(404);
  });
});
