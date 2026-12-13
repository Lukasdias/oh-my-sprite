FROM node:24-bookworm-slim AS ui
WORKDIR /ui
COPY apps/studio/package*.json ./
RUN npm ci --no-audit --no-fund
COPY apps/studio/ ./
RUN npm run check && NODE_OPTIONS=--dns-result-order=ipv4first npm run build && test -s dist/client/_shell.html

FROM python:3.13-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY packages/ packages/
COPY apps/*.py apps/
COPY apps/web/ apps/web/
COPY --from=ui /ui/dist/client/ apps/studio/dist/client/
CMD ["python", "-m", "apps.api"]
