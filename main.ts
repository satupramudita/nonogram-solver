// Nonogram solver for make.fun (nonogram-solver-01-run-20261202).
// Own implementation: exact DP line solving to a fixed point, cell probing
// (each unknown cell tried both ways; a contradiction rules a value out, and
// the cells both trials agree on are set), and depth-first search branching
// on the first unknown cell of the most-constrained line.
// Deterministic: fixed work/node budgets only, no clock, no randomness,
// no model calls.
// v3: cell probing replaces placement-intersection probing (which only
// re-derived what line solving already knows).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

type Clue = number[];

interface Puzzle {
  width: number;
  height: number;
  rows: Clue[];
  cols: Clue[];
}

function readPuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0]!.split(' ').map(Number);
  const clue = (l: string): Clue => (l.trim() === '0' ? [] : l.trim().split(' ').map(Number));
  return {
    width: width!,
    height: height!,
    rows: lines.slice(1, 1 + height!).map(clue),
    cols: lines.slice(1 + height!, 1 + height! + width!).map(clue),
  };
}

// ---- scratch buffers (allocated once, reused by every line solve) ----
interface Scratch {
  emptyBefore: Int32Array;
  filledBefore: Int32Array;
  fwd: Uint8Array;
  bwd: Uint8Array;
  canEmpty: Uint8Array;
  fillMark: Int32Array;
}

function makeScratch(maxL: number, maxK: number): Scratch {
  return {
    emptyBefore: new Int32Array(maxL + 1),
    filledBefore: new Int32Array(maxL + 1),
    fwd: new Uint8Array((maxK + 1) * (maxL + 1)),
    bwd: new Uint8Array((maxK + 1) * (maxL + 2)),
    canEmpty: new Uint8Array(maxL),
    fillMark: new Int32Array(maxL + 1),
  };
}

// ---- exact line solving (forward/backward DP over block placements) ----
// Solves one line exactly: writes every cell all consistent placements agree on
// into `out` (FILLED / EMPTY / UNKNOWN, keeping already-known cells).
// Returns false when no placement of the blocks fits the line (contradiction).
function solveLine(sc: Scratch, line: Int8Array, clue: Clue, out: Int8Array): boolean {
  const L = line.length;
  const k = clue.length;
  const { emptyBefore, filledBefore, fwd, bwd, canEmpty, fillMark } = sc;
  // The scratch arrays are shared across calls with different line lengths,
  // and entries like fwd[j][0] (j >= 1) are never written by the loops below:
  // zero them first so no stale value leaks in.
  fwd.fill(0);
  bwd.fill(0);
  for (let i = 0; i < L; i++) {
    emptyBefore[i + 1] = emptyBefore[i]! + (line[i] === EMPTY ? 1 : 0);
    filledBefore[i + 1] = filledBefore[i]! + (line[i] === FILLED ? 1 : 0);
  }
  const noEmpty = (a: number, b: number): boolean => emptyBefore[b]! - emptyBefore[a]! === 0;
  const noFilled = (a: number, b: number): boolean => filledBefore[b]! - filledBefore[a]! === 0;

  const W1 = L + 1;
  for (let i = 0; i <= L; i++) fwd[i] = noFilled(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1]!;
    for (let i = 1; i <= L; i++) {
      let ok = fwd[j * W1 + i - 1] === 1 && line[i - 1] !== FILLED;
      const s = i - len;
      if (!ok && s >= 0 && noEmpty(s, i)) {
        if (j === 1) ok = fwd[s] === 1;
        else ok = s >= 1 && line[s - 1] !== FILLED && fwd[(j - 1) * W1 + s - 1] === 1;
      }
      fwd[j * W1 + i] = ok ? 1 : 0;
    }
  }
  if (fwd[k * W1 + L] !== 1) return false;

  const W2 = L + 2;
  for (let i = 0; i <= L; i++) bwd[k * W2 + i] = noFilled(i, L) ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j]!;
    for (let i = L - 1; i >= 0; i--) {
      let ok = line[i] !== FILLED && bwd[j * W2 + i + 1] === 1;
      const e = i + len;
      if (!ok && e <= L && noEmpty(i, e)) {
        if (j === k - 1) ok = bwd[k * W2 + e] === 1;
        else ok = e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
      }
      bwd[j * W2 + i] = ok ? 1 : 0;
    }
  }

  for (let c = 0; c < L; c++) {
    canEmpty[c] = 0;
    if (line[c] === FILLED) continue;
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W1 + c] === 1 && bwd[j * W2 + c + 1] === 1) {
        canEmpty[c] = 1;
        break;
      }
    }
  }
  for (let i = 0; i <= L; i++) fillMark[i] = 0;
  for (let j = 0; j < k; j++) {
    const len = clue[j]!;
    for (let s = 0; s + len <= L; s++) {
      if (!noEmpty(s, s + len)) continue;
      const left = j === 0 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== FILLED && fwd[j * W1 + s - 1] === 1;
      if (!left) continue;
      const e = s + len;
      const right =
        j === k - 1 ? bwd[k * W2 + e] === 1 : e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
      if (!right) continue;
      fillMark[s]!++;
      fillMark[e]!--;
    }
  }
  let run = 0;
  for (let c = 0; c < L; c++) {
    run += fillMark[c]!;
    const f = run > 0;
    const e = canEmpty[c] === 1;
    if (!f && !e) return false;
    out[c] = line[c] === FILLED ? FILLED : f && e ? UNKNOWN : f ? FILLED : EMPTY;
  }
  return true;
}

function lineClue(cells: Int8Array): Clue {
  const out: Clue = [];
  let run = 0;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === FILLED) run++;
    else if (run > 0) {
      out.push(run);
      run = 0;
    }
  }
  if (run > 0) out.push(run);
  return out;
}

function sameClue(a: Clue, b: Clue): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function verify(p: Puzzle, grid: Int8Array): boolean {
  const { width: W, height: H } = p;
  const buf = new Int8Array(Math.max(W, H));
  for (let y = 0; y < H; y++) {
    buf.set(grid.subarray(y * W, (y + 1) * W));
    if (!sameClue(lineClue(buf.subarray(0, W)), p.rows[y]!)) return false;
  }
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) buf[y] = grid[y * W + x]!;
    if (!sameClue(lineClue(buf.subarray(0, H)), p.cols[x]!)) return false;
  }
  return true;
}

function countUnknown(grid: Int8Array): number {
  let n = 0;
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) n++;
  return n;
}

// ---- propagation ----

interface Solver {
  p: Puzzle;
  sc: Scratch;
  work: number;
  workBudget: number;
  nodes: number;
  nodeBudget: number;
  bestGrid: Int8Array;
  bestUnknown: number;
  rowBuf: Int8Array;
  rowOut: Int8Array;
  colBuf: Int8Array;
  colOut: Int8Array;
  trialA: Int8Array;
  trialB: Int8Array;
  trd: Uint8Array;
  tcd: Uint8Array;
}

function makeSolver(p: Puzzle, nodeBudget: number, workBudget: number): Solver {
  const maxL = Math.max(p.width, p.height);
  let maxK = 0;
  for (const c of [...p.rows, ...p.cols]) maxK = Math.max(maxK, c.length);
  return {
    p,
    sc: makeScratch(maxL, maxK),
    work: 0,
    workBudget,
    nodes: 0,
    nodeBudget,
    bestGrid: new Int8Array(p.width * p.height),
    bestUnknown: Infinity,
    rowBuf: new Int8Array(p.width),
    rowOut: new Int8Array(p.width),
    colBuf: new Int8Array(p.height),
    colOut: new Int8Array(p.height),
    trialA: new Int8Array(p.width * p.height),
    trialB: new Int8Array(p.width * p.height),
    trd: new Uint8Array(p.height),
    tcd: new Uint8Array(p.width),
  };
}

function trackBest(s: Solver, grid: Int8Array): void {
  const n = countUnknown(grid);
  if (n < s.bestUnknown) {
    s.bestUnknown = n;
    s.bestGrid.set(grid);
  }
}

// Line solving to a fixed point over the dirty lines (changed in place).
// Returns 'solved' | 'stuck' | 'contradiction'.
function propagate(
  s: Solver,
  grid: Int8Array,
  rowDirty: Uint8Array,
  colDirty: Uint8Array,
): 'solved' | 'stuck' | 'contradiction' {
  const { p } = s;
  const { width: W, height: H } = p;
  for (let more = true; more; ) {
    more = false;
    for (let y = 0; y < H; y++) {
      if (!rowDirty[y]) continue;
      rowDirty[y] = 0;
      let unknown = 0;
      for (let x = 0; x < W; x++) {
        s.rowBuf[x] = grid[y * W + x]!;
        if (s.rowBuf[x] === UNKNOWN) unknown++;
      }
      if (unknown === 0) continue;
      s.work++;
      if (!solveLine(s.sc, s.rowBuf, p.rows[y]!, s.rowOut)) return 'contradiction';
      for (let x = 0; x < W; x++) {
        if (s.rowOut[x] !== s.rowBuf[x]) {
          grid[y * W + x] = s.rowOut[x]!;
          colDirty[x] = 1;
          more = true;
        }
      }
    }
    for (let x = 0; x < W; x++) {
      if (!colDirty[x]) continue;
      colDirty[x] = 0;
      let unknown = 0;
      for (let y = 0; y < H; y++) {
        s.colBuf[y] = grid[y * W + x]!;
        if (s.colBuf[y] === UNKNOWN) unknown++;
      }
      if (unknown === 0) continue;
      s.work++;
      if (!solveLine(s.sc, s.colBuf, p.cols[x]!, s.colOut)) return 'contradiction';
      for (let y = 0; y < H; y++) {
        if (s.colOut[y] !== s.colBuf[y]) {
          grid[y * W + x] = s.colOut[y]!;
          rowDirty[y] = 1;
          more = true;
        }
      }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
  return verify(p, grid) ? 'solved' : 'contradiction';
}

// Cell probing: every unknown cell tried filled and empty (each trial is a
// propagate from that cell's row/column). A value that contradicts is ruled
// out; the cells both trials agree on are set; a trial that solves ends it.
// One pass scans every unknown cell, applying deductions as it goes (like
// the reference prober); it repeats while a pass moves anything.
// Returns 'solved' | 'changed' | 'stuck' | 'contradiction'. `rd`/`cd` end
// holding the lines the probe changed, for the caller's next propagate.
function cellProbe(
  s: Solver,
  grid: Int8Array,
  rd: Uint8Array,
  cd: Uint8Array,
): 'solved' | 'changed' | 'stuck' | 'contradiction' {
  const { width: W, height: H } = s.p;
  for (let pass = 0; ; pass++) {
    let moved = false;
    for (let cell = 0; cell < grid.length; cell++) {
      if (grid[cell] !== UNKNOWN) continue;
      if (s.work >= s.workBudget) return moved ? 'changed' : 'stuck';
      const y = (cell / W) | 0;
      const x = cell % W;
      // Trial A: cell filled.
      s.trialA.set(grid);
      s.trialA[cell] = FILLED;
      s.trd.fill(0);
      s.tcd.fill(0);
      s.trd[y] = 1;
      s.tcd[x] = 1;
      const a = propagate(s, s.trialA, s.trd, s.tcd);
      if (a === 'solved') {
        grid.set(s.trialA);
        return 'solved';
      }
      if (s.work >= s.workBudget) return moved ? 'changed' : 'stuck';
      // Trial B: cell empty.
      s.trialB.set(grid);
      s.trialB[cell] = EMPTY;
      s.trd.fill(0);
      s.tcd.fill(0);
      s.trd[y] = 1;
      s.tcd[x] = 1;
      const b = propagate(s, s.trialB, s.trd, s.tcd);
      if (b === 'solved' && a === 'contradiction') {
        grid.set(s.trialB);
        return 'solved';
      }
      if (a === 'contradiction' && b === 'contradiction') return 'contradiction';
      if (a === 'contradiction') {
        grid.set(s.trialB);
        rd.fill(1);
        cd.fill(1);
        moved = true;
        continue;
      }
      if (b === 'contradiction') {
        grid.set(s.trialA);
        rd.fill(1);
        cd.fill(1);
        moved = true;
        continue;
      }
      // Both trials agree on some cells: set them.
      let changed = false;
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] === UNKNOWN && s.trialA[i] !== UNKNOWN && s.trialA[i] === s.trialB[i]) {
          grid[i] = s.trialA[i]!;
          rd[(i / W) | 0] = 1;
          cd[i % W] = 1;
          changed = true;
        }
      }
      if (changed) {
        moved = true;
        const r = propagate(s, grid, rd, cd);
        if (r === 'solved') return 'solved';
        if (r === 'contradiction') return 'contradiction';
      }
    }
    if (!moved) return 'stuck';
    if (s.work >= s.workBudget) return 'changed';
  }
}

// Settle a grid: propagate + cell probing until nothing moves.
function settle(
  s: Solver,
  grid: Int8Array,
  rd: Uint8Array,
  cd: Uint8Array,
): 'solved' | 'stuck' | 'contradiction' {
  for (;;) {
    const r = propagate(s, grid, rd, cd);
    if (r !== 'stuck') return r;
    if (s.work >= s.workBudget) return 'stuck';
    const pr = cellProbe(s, grid, rd, cd);
    if (pr === 'solved') return 'solved';
    if (pr === 'contradiction') return 'contradiction';
    if (pr === 'stuck') return 'stuck';
  }
}

function allDirty(p: Puzzle): [Uint8Array, Uint8Array] {
  return [new Uint8Array(p.height).fill(1), new Uint8Array(p.width).fill(1)];
}

// ---- search ----

// The unknown cell to branch on: the first unknown cell of the line
// (row or column) with the fewest unknown cells.
function branchCell(s: Solver, grid: Int8Array): number {
  const { width: W, height: H } = s.p;
  let best = -1;
  let bestCount = Infinity;
  for (let y = 0; y < H; y++) {
    let n = 0;
    let first = -1;
    for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) {
      n++;
      if (first < 0) first = y * W + x;
    }
    if (n > 0 && n < bestCount) {
      bestCount = n;
      best = first;
    }
  }
  for (let x = 0; x < W; x++) {
    let n = 0;
    let first = -1;
    for (let y = 0; y < H; y++) if (grid[y * W + x] === UNKNOWN) {
      n++;
      if (first < 0) first = y * W + x;
    }
    if (n > 0 && n < bestCount) {
      bestCount = n;
      best = first;
    }
  }
  return best;
}

function dfs(
  s: Solver,
  grid: Int8Array,
  rd: Uint8Array,
  cd: Uint8Array,
): Int8Array | null {
  if (s.nodes >= s.nodeBudget || s.work >= s.workBudget) return null;
  s.nodes++;
  const st = settle(s, grid, rd, cd);
  if (st === 'contradiction') return null;
  if (st === 'solved') return grid;
  if (s.nodes >= s.nodeBudget || s.work >= s.workBudget) return null;
  trackBest(s, grid);
  const { width: W, height: H } = s.p;
  const cell = branchCell(s, grid);
  if (cell < 0) return null;
  const y = (cell / W) | 0;
  const x = cell % W;
  for (const v of [FILLED, EMPTY]) {
    const g = grid.slice();
    g[cell] = v;
    const rd2 = new Uint8Array(H);
    const cd2 = new Uint8Array(W);
    rd2[y] = 1;
    cd2[x] = 1;
    const r = dfs(s, g, rd2, cd2);
    if (r) return r;
    if (s.nodes >= s.nodeBudget || s.work >= s.workBudget) return null;
  }
  return null;
}

function solvePuzzle(
  p: Puzzle,
  nodeBudget: number,
  workBudget: number,
): { grid: Int8Array; solved: boolean; work: number; nodes: number } {
  const s = makeSolver(p, nodeBudget, workBudget);
  const [rd, cd] = allDirty(p);
  const r = dfs(s, new Int8Array(p.width * p.height), rd, cd);
  if (r) return { grid: r, solved: true, work: s.work, nodes: s.nodes };
  return { grid: s.bestGrid, solved: false, work: s.work, nodes: s.nodes };
}

// ---- driver ----

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const ids = readdirSync(I).sort();
const TOTAL_NODES = 200000;
// Work budgets (line solves, deterministic): medium puzzles get a generous
// cap — practice i005 needs ~76k — while the 60-70 big puzzles, which the
// reference solver itself could not finish in 2M work, get a bounded
// lottery ticket each. A global soft cap keeps the whole set near ~20 s
// locally (the wall is 60 s; the server can be slower and the scored set
// harder). Budgets are by work, never by the clock.
const WORK_CAP_MEDIUM = 120000;
const WORK_CAP_BIG = 50000;
const WORK_GLOBAL_SOFT = 300000;
const perPuzzle: { nodes: number; work: number }[] = [];
let totalCells = 0;
const puzzles: { id: string; p: Puzzle }[] = [];
for (const id of ids) {
  const p = readPuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  puzzles.push({ id, p });
  totalCells += p.width * p.height;
}
for (const { p } of puzzles) {
  const frac = (p.width * p.height) / totalCells;
  perPuzzle.push({
    nodes: Math.max(10000, Math.floor(TOTAL_NODES * frac)),
    work: p.width * p.height < 2500 ? WORK_CAP_MEDIUM : WORK_CAP_BIG,
  });
}
let workUsed = 0;
for (let k = 0; k < puzzles.length; k++) {
  const { id, p } = puzzles[k]!;
  const budget = workUsed >= WORK_GLOBAL_SOFT ? 10000 : perPuzzle[k]!.work;
  const { grid, solved, work, nodes } = solvePuzzle(p, perPuzzle[k]!.nodes, budget);
  workUsed += work;
  const lines: string[] = [];
  for (let y = 0; y < p.height; y++) {
    let row = '';
    for (let x = 0; x < p.width; x++) row += grid[y * p.width + x] === FILLED ? '#' : '.';
    lines.push(row);
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), lines.join('\n') + '\n');
  process.stderr.write(`${id} ${solved ? 'SOLVED' : 'unsolved'} work=${work} nodes=${nodes}\n`);
}
