# AcademiQ: one-command tests and benchmarks.
# Everything here is free to run: no paid API is called (the GenAI tests stub the LLM).
#
#   make venvs        create .venv-{backend,ml,genai} with each service's requirements
#   make test         run all three offline test suites with coverage
#   make bench-ml     ML accuracy + latency benchmarks (downloads LFW once, ~230 MB)
#   make bench-api    E2E scenarios + load test against a running stack (see docs/BENCHMARKS.md)
#   make openapi      export the OpenAPI specs to docs/api/

PY ?= python3.12
API_URL ?= http://localhost:8000
BE := .venv-backend/bin
ML := .venv-ml/bin
GA := .venv-genai/bin

.PHONY: venvs test test-backend test-ml test-genai bench-ml bench-api openapi

venvs:
	$(PY) -m venv .venv-backend && $(BE)/pip install -q -r backend-main/requirements.txt pytest pytest-asyncio pytest-cov
	$(PY) -m venv .venv-ml && $(ML)/pip install -q -r ml-service/requirements.txt scikit-learn pytest-cov
	$(PY) -m venv .venv-genai && $(GA)/pip install -q -r genai-service/requirements.txt pytest pytest-asyncio pytest-cov

test: test-backend test-ml test-genai

test-backend:
	cd backend-main && PYTHONPATH=. ../$(BE)/pytest tests -q --cov=app --cov-report=term

test-ml:
	cd ml-service && PYTHONPATH=. ../$(ML)/pytest test -q --cov=app --cov-report=term

# Only the offline folder: the other genai tests call a running service and the real Gemini API
test-genai:
	cd genai-service && env -u GEMINI_API_KEY -u GOOGLE_API_KEY PYTHONPATH=. ../$(GA)/pytest tests/offline -q --cov=app --cov-report=term

bench-ml:
	$(ML)/python bench/ml/identity_eval.py
	$(ML)/python bench/ml/latency_bench.py
	$(ML)/python bench/ml/pose_sanity.py

bench-api:
	API_URL=$(API_URL) $(ML)/python bench/api/e2e_flow.py
	API_URL=$(API_URL) $(ML)/python bench/api/load_test.py

openapi:
	cd backend-main && PYTHONPATH=. ../$(BE)/python -c "import json;from app.main import app;json.dump(app.openapi(),open('../docs/api/backend-openapi.json','w'),indent=1)"
	cd ml-service && PYTHONPATH=. ../$(ML)/python -c "import json;from app.main import app;json.dump(app.openapi(),open('../docs/api/ml-service-openapi.json','w'),indent=1)"
	cd genai-service && PYTHONPATH=. ../$(GA)/python -c "import json;from app.main import app;json.dump(app.openapi(),open('../docs/api/genai-service-openapi.json','w'),indent=1)"
