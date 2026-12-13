FROM python:3.12-slim-bookworm
ARG DEV=0
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PYTHONPATH=/app/src
WORKDIR /app
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/*
COPY requirements.txt requirements-dev.txt ./
RUN pip install -r requirements.txt && if [ "$DEV" = 1 ]; then pip install -r requirements-dev.txt; fi
COPY pyproject.toml ./
COPY src ./src
COPY tests ./tests
RUN useradd -u 10001 worker
USER 10001
EXPOSE 9100
CMD ["python", "-m", "worker.main"]
