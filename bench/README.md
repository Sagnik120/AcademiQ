# bench/

Scripts behind every number in the README. Results are written as JSON to [results/](results). The write-up with all the tables is [docs/BENCHMARKS.md](../docs/BENCHMARKS.md).

| Script | Needs | Measures |
|---|---|---|
| [ml/identity_eval.py](ml/identity_eval.py) | ML venv + LFW (auto-download) | Face-verification accuracy / TAR / FAR / AUC / EER on 1,000 LFW pairs; face-presence detection rates |
| [ml/latency_bench.py](ml/latency_bench.py) | ML venv + LFW | Per-stage and whole-request latency of the frame pipeline; raw ONNX batch 1 vs 8; capacity estimate |
| [ml/pose_sanity.py](ml/pose_sanity.py) | ML venv + LFW | Label-free head-pose checks (false-alert rate on frontal faces, mirror consistency), as deployed and in radians |
| [api/e2e_flow.py](api/e2e_flow.py) | running stack + seed data | 8 end-to-end scenarios, 30 checks, per-step API latency |
| [api/load_test.py](api/load_test.py) | running stack + seed data | Closed-loop RPS / p50 / p95 / p99 / errors for reads and proctoring frames across concurrency levels |

The scripts import the real service code (`ml-service/app`) and call the real HTTP API; nothing is reimplemented. No script calls the Gemini API.

```bash
make bench-ml
make bench-api API_URL=http://localhost:8000
```
