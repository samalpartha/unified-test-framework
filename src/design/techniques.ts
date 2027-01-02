/** Test-design building blocks. Coverage is verified independently in unit tests. */
export function boundaryValues(min: number, max: number): number[] {
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max || min === Number.MIN_SAFE_INTEGER || max === Number.MAX_SAFE_INTEGER) throw new Error('invalid bounds');
  return [...new Set([min - 1, min, min + 1, max - 1, max, max + 1])].sort((a,b)=>a-b);
}
export type Partition<T> = { name: string; representative: T; valid: boolean };
export function equivalencePartitions<T>(partitions: readonly Partition<T>[]): Partition<T>[] {
  if (!partitions.length || new Set(partitions.map(p=>p.name)).size !== partitions.length) throw new Error('partitions must be nonempty and uniquely named');
  return [...partitions];
}
/** Genuine OA(9,4,3,2): each ordered pair occurs exactly once for any two columns. */
export function orthogonalL9<T>(factors: readonly (readonly T[])[]): T[][] {
  if (factors.length !== 4 || factors.some(f=>f.length!==3 || new Set(f).size!==3)) throw new Error('L9 requires four distinct three-level factors');
  const rows:T[][]=[];
  for(let a=0;a<3;a++) for(let b=0;b<3;b++) rows.push([factors[0][a],factors[1][b],factors[2][(a+b)%3],factors[3][(a+2*b)%3]]);
  return rows;
}
/** Verified Taguchi L18 index matrix: OA(18, 2^1 x 3^7, 2). */
const L18_MATRIX: readonly (readonly number[])[] = [
  [0,0,0,0,0,0,0,0],
  [0,0,1,1,1,1,1,1],
  [0,0,2,2,2,2,2,2],
  [0,1,0,0,1,1,2,2],
  [0,1,1,1,2,2,0,0],
  [0,1,2,2,0,0,1,1],
  [0,2,0,1,0,2,1,2],
  [0,2,1,2,1,0,2,0],
  [0,2,2,0,2,1,0,1],
  [1,0,0,2,2,1,1,0],
  [1,0,1,0,0,2,2,1],
  [1,0,2,1,1,0,0,2],
  [1,1,0,1,2,0,2,1],
  [1,1,1,2,0,1,0,2],
  [1,1,2,0,1,2,1,0],
  [1,2,0,2,1,2,0,1],
  [1,2,1,0,2,0,1,2],
  [1,2,2,1,0,1,2,0],
];
/**
 * Genuine mixed-level orthogonal array OA(18, 2^1 x 3^k, 2) for 1 <= k <= 7.
 * Every (twoLevel, threeLevel) pair occurs exactly 3 times; every (threeLevel_i, threeLevel_j) pair occurs exactly 2 times.
 */
export function orthogonalL18<T>(
  twoLevelFactor: readonly T[],
  threeLevelFactors: readonly (readonly T[])[],
): T[][] {
  if (twoLevelFactor.length !== 2 || new Set(twoLevelFactor).size !== 2) {
    throw new Error('L18 requires one distinct two-level factor');
  }
  if (
    threeLevelFactors.length < 1 ||
    threeLevelFactors.length > 7 ||
    threeLevelFactors.some((f) => f.length !== 3 || new Set(f).size !== 3)
  ) {
    throw new Error('L18 requires 1 to 7 distinct three-level factors');
  }
  return L18_MATRIX.map((row) => [
    twoLevelFactor[row[0]],
    ...threeLevelFactors.map((factor, idx) => factor[row[idx + 1]]),
  ]);
}
/** Deterministic greedy pairwise coverage for finite discrete factors, capped to avoid explosion. */
export function pairwise<T>(factors: readonly (readonly T[])[]): T[][] {
  if(factors.length<2 || factors.some(f=>!f.length || new Set(f).size!==f.length)) throw new Error('invalid factors');
  const count=factors.reduce((n,f)=>n*f.length,1); if(count>10000) throw new Error('candidate space exceeds 10000');
  const candidates:number[][]=factors.reduce<number[][]>((rows,f)=>rows.flatMap(row=>f.map((_,i)=>[...row,i])),[[]]);
  function keys(row:number[]){const k:string[]=[];for(let i=0;i<row.length;i++)for(let j=i+1;j<row.length;j++)k.push(i+':'+row[i]+'|'+j+':'+row[j]);return k;}
  const uncovered=new Set(candidates.flatMap(keys)); const result:T[][]=[];
  while(uncovered.size){let best:number[]|undefined;let score=0;for(const row of candidates){const s=keys(row).filter(k=>uncovered.has(k)).length;if(s>score){score=s;best=row;}} if(!best) throw new Error('uncovered pair');keys(best).forEach(k=>uncovered.delete(k));result.push(best.map((v,i)=>factors[i][v]));}
  return result;
}
export const transitionCases = [
  {from:'active',action:'complete',to:'completed',status:200},
  {from:'completed',action:'reopen',to:'active',status:200},
  {from:'active',action:'reopen',to:'active',status:409},
  {from:'completed',action:'complete',to:'completed',status:409},
] as const;
