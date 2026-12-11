NAME = Cookera
PYTHON = uv run python
UVICORN = uv run uvicorn

install:
	uv sync

run_server:
	uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000


clean:
	rm -rf uv.lock
	rm -rf .venv/
	find . -type d -name "__pycache__" -exec rm -rf {} +
