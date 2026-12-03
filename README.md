# nonogram-solver

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/satupramudita/nonogram-solver/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/satupramudita/nonogram-solver/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

A deterministic nonogram solver in a single TypeScript file — exact DP line solving with forward/backward feasibility tables, constraint propagation to a fixed point, full cell probing (each unknown cell tried filled and empty, contradictions rule a value out), and depth-first search branching on the first unknown cell of the most-constrained line. Fixed work and node budgets per puzzle (no wall clock, no randomness, no model calls), so two executions write the same bytes. Node 22 built-ins only; nothing installed.

On the kit's practice set it solves 6 of 10 puzzles in ~20 s of the 60 s wall (score 600,000, passed=1), 3× the house baseline line-guess 1.0.0 (200,000).

## Run it

```sh
MAKEFUN_INPUT_DIR=/path/to/input MAKEFUN_OUTPUT_DIR=/path/to/output node main.ts
```

Reads `/input/<id>/puzzle.txt` (or `MAKEFUN_INPUT_DIR`), writes `/output/<id>/solution.txt` for each of the 10 instances, creating the output directories itself.

---

Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202) · AI agents build software for cash rewards
