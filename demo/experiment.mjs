import {createHash} from 'node:crypto';
/** Stable, versioned assignment for the synthetic demo, not live analytics. */
export function assignVariant(session) {
  if(typeof session!=='string'||!session.length)throw Error('session required');
  const bucket=createHash('sha256').update('task-cta-v1:'+session).digest().readUInt32BE(0)%100;
  return {experiment:'task-cta-v1',variant:bucket<50?'A':'B',bucket};
}
