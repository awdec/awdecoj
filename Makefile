SHELL := /bin/bash
COMPOSE := docker compose -f infra/compose.yaml
PNPM := pnpm
GO := go

ifneq (,$(wildcard .env))
include .env
export
endif

.PHONY: help check-tools setup dev judge worker verify-judge test-e2e verify-concurrency dev-db dev-api dev-web dev-down db-logs migrate migrate-status check lint typecheck test build format

help:
	@printf '%s\n' \
		'make setup      安装前端依赖并下载 Go 模块' \
		'make dev        启动数据库、迁移、go-judge、Worker、API 与 Web' \
		'make judge      仅启动本地 go-judge' \
		'make worker     仅启动 Judge Worker' \
		'make verify-judge 提交 AC/WA/CE/TLE/MLE/RE 诊断夹具' \
		'make test-e2e   运行 Playwright 端到端测试' \
		'make verify-concurrency 10 个并发 AC 提交验收' \
		'make dev-db     仅启动 PostgreSQL' \
		'make dev-api    仅启动 API' \
		'make dev-web    仅启动 Web' \
		'make dev-down   停止本地依赖容器' \
		'make migrate    应用 goose 迁移与种子数据' \
		'make migrate-status 查看迁移状态' \
		'make check      lint + typecheck + test + build' \
		'make build      构建 Web 与 Go 二进制到 bin/' \
		'make format     格式化前端与 Go 代码'

check-tools:
	@node -e 'const m = Number(process.versions.node.split(".")[0]); if (m < 24) { console.error("错误：需要 Node.js 24+，当前为 " + process.version); process.exit(1); }'
	@pnpm --version >/dev/null 2>&1 || (echo "错误：未找到 pnpm，请先安装 pnpm 12+。" >&2; exit 1)
	@go version | awk '{ v = $$3; sub(/^go/, "", v); split(v, a, "."); if (a[1] < 1 || (a[1] == 1 && a[2] < 27)) { print "错误：需要 Go 1.27+，当前为 " v; exit 1 } }'

setup: check-tools
	$(PNPM) --dir apps/web install
	$(GO) mod download
	@printf '\n依赖安装完成。运行 make dev 启动开发环境。\n'

dev:
	./scripts/dev.sh

judge:
	./scripts/run-go-judge.sh

worker:
	$(GO) run ./services/judge-worker/cmd/worker

verify-judge:
	python3 scripts/verify-judge.py

test-e2e:
	$(PNPM) --dir apps/web test:e2e

verify-concurrency:
	python3 scripts/verify-concurrency.py

dev-db:
	$(COMPOSE) up -d postgres

dev-api:
	$(GO) run ./apps/api/cmd/api

dev-web:
	$(PNPM) --dir apps/web dev

dev-down:
	$(COMPOSE) down

db-logs:
	$(COMPOSE) logs -f postgres

migrate:
	$(GO) run ./apps/api/cmd/migrate

migrate-status:
	$(GO) run ./apps/api/cmd/migrate -status

lint:
	$(PNPM) --dir apps/web lint
	$(PNPM) --dir apps/web format:check

typecheck:
	$(PNPM) --dir apps/web typecheck
	$(GO) vet ./...

test:
	$(PNPM) --dir apps/web test
	$(GO) test ./...

build:
	$(PNPM) --dir apps/web build
	$(GO) build -o bin/api ./apps/api/cmd/api
	$(GO) build -o bin/judge-worker ./services/judge-worker/cmd/worker

check: check-tools lint typecheck test build

format:
	$(PNPM) --dir apps/web format
	$(GO) fmt ./...
