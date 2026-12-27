// Domain policy shared by the local practice app and its mutation-tested unit suite.
export const TITLE_MIN = 1;
export const TITLE_MAX = 80;
export function normalizeTitle(value) {
  if (typeof value !== 'string') return null;
  const title = value.trim();
  if (title.length < TITLE_MIN || title.length > TITLE_MAX) return null;
  return title;
}
export function transition(status, action) {
  if (status === 'active' && action === 'complete') return 'completed';
  if (status === 'completed' && action === 'reopen') return 'active';
  if ((status === 'active' || status === 'completed') && action === 'delete') return 'deleted';
  return null;
}
