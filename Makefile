SHELL := /bin/bash
COMPOSE := docker compose -f infra/compose.yaml
PNPM := pnpm
GO := go

LOCAL_TARGETS := env-doctor env-init env-status dev dev-up dev-restart dev-down dev-prune dev-reset dev-status dev-logs dev-check dev-verify stable-up stable-restart stable-down stable-status stable-logs stable-backup stable-deploy stable-rollback
ifeq (,$(filter $(LOCAL_TARGETS),$(MAKECMDGOALS))$(OJ_ISOLATED))
ifneq (,$(wildcard .env))
include .env
export
endif
endif

.PHONY: help check-tools setup dev judge worker verify-judge test-e2e verify-concurrency verify-rejudge verify-sandbox db-init-roles backup-drill dev-db dev-api dev-web dev-down db-logs migrate migrate-status contract-gen contract-check test-db check lint typecheck test build format admin-bootstrap

help:
	@printf '%s\n' \
		'make setup      安装前端依赖并下载 Go 模块' \
		'make env-init   初始化双环境工作区与私有数据目录' \
		'make stable-up / make dev / make env-status   启动与查看双环境' \
		'make dev-prune  清理 Dev 历史冗余测试数据与超额旧提交（保留 P1001 重判基数）' \
		'make judge      仅启动本地 go-judge' \
		'make worker     仅启动 Judge Worker' \
		'make verify-judge 提交 AC/WA/CE/TLE/MLE/RE 诊断夹具（含 float_eps 比较器）' \
		'make test-e2e   运行 Playwright 端到端测试（Chromium/Firefox/WebKit）' \
		'make verify-concurrency 10 个并发 AC 提交验收' \
		'make verify-rejudge 整题重判期间实时提交延迟验收（V0.5 准出标志）' \
		'make verify-sandbox 运行 go-judge 沙箱红队与隔离回归（V1.0 R2）' \
		'make db-init-roles 初始化 PostgreSQL 最小权限三角色（oj_migrator/oj_app/oj_worker）' \
		'make backup-drill 执行 PostgreSQL + 对象存储联合备份恢复与篡改演练（V1.0 R3）' \
		'make test-db    运行 PostgreSQL 多 Worker 竞争与故障注入测试' \
		'make contract-gen 从 contracts/openapi.yaml 生成前端契约类型' \
		'make contract-check 校验前端契约类型与 OpenAPI 无漂移' \
		'make dev-db     仅启动 PostgreSQL' \
		'make dev-api    仅启动 API' \
		'make dev-web    仅启动 Web' \
		'make dev-down   停止 Dev 全部服务' \
		'make migrate    应用 goose 迁移、种子数据与 legacy 测试集归档' \
		'make migrate-status 查看迁移状态' \
		'make check      lint + contract-check + typecheck + test + build' \
		'make build      构建 Web 与 Go 二进制到 bin/' \
		'make format     格式化前端与 Go 代码' \
		'make admin-bootstrap 初始化 admin 密码并签发首批邀请码'

check-tools:
	@node -e 'const m = Number(process.versions.node.split(".")[0]); if (m < 24) { console.error("错误：需要 Node.js 24+，当前为 " + process.version); process.exit(1); }'
	@pnpm --version >/dev/null 2>&1 || (echo "错误：未找到 pnpm，请先安装 pnpm 12+。" >&2; exit 1)
	@go version | awk '{ v = $$3; sub(/^go/, "", v); split(v, a, "."); if (a[1] < 1 || (a[1] == 1 && a[2] < 27)) { print "错误：需要 Go 1.27+，当前为 " v; exit 1 } }'
	@test -x /usr/bin/g++ || (echo "错误：未找到 /usr/bin/g++，Ubuntu 请安装 build-essential。" >&2; exit 1)

setup: check-tools
	$(PNPM) --dir apps/web install
	$(GO) mod download
	@printf '\n依赖安装完成。首次请运行 make env-doctor 和 make env-init。\n'

.PHONY: $(LOCAL_TARGETS) legacy-dev legacy-down
$(LOCAL_TARGETS):
	python3 scripts/local_env.py $@

legacy-dev:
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

verify-rejudge:
	python3 scripts/verify-rejudge-priority.py

dev-db:
	$(COMPOSE) up -d postgres

dev-api:
	$(GO) run ./apps/api/cmd/api

dev-web:
	$(PNPM) --dir apps/web dev

legacy-down:
	$(COMPOSE) down

db-logs:
	$(COMPOSE) logs -f postgres

migrate:
	$(GO) run ./apps/api/cmd/migrate
	$(GO) run ./apps/api/cmd/testset-archive

db-init-roles:
	bash scripts/init-db-roles.sh

verify-sandbox:
	python3 scripts/verify-sandbox-redteam.py
	REQUIRE_JUDGE_TESTS=1 $(GO) test -v -count=1 ./services/judge-worker/internal/runner -run TestSandboxRedTeamIsolation

backup-drill:
	bash scripts/backup-drill.sh

migrate-status:
	$(GO) run ./apps/api/cmd/migrate -status

contract-gen:
	node scripts/sync-openapi-types.mjs

contract-check:
	node scripts/sync-openapi-types.mjs --check

lint: contract-check
	$(PNPM) --dir apps/web lint
	$(PNPM) --dir apps/web format:check

typecheck:
	$(PNPM) --dir apps/web typecheck
	$(GO) vet ./...

test:
	python3 -m unittest discover -s tests -p test_local_env.py
	python3 -m unittest discover -s tests -p test_web_dockerfile.py
	$(PNPM) --dir apps/web test
	$(GO) test ./...

test-db:
	CGO_ENABLED=1 REQUIRE_DB_TESTS=1 TEST_DATABASE_URL="$${TEST_DATABASE_URL:-$${DATABASE_URL:-postgres://oj:oj_dev_password@127.0.0.1:5432/modern_oj?sslmode=disable}}" $(GO) test -race ./apps/api/internal/store/... ./services/judge-worker/internal/store/... ./internal/testset/...

build:
	$(PNPM) --dir apps/web build
	$(PNPM) --dir apps/web bundle:budget
	$(GO) build -o bin/api ./apps/api/cmd/api
	$(GO) build -o bin/judge-worker ./services/judge-worker/cmd/worker
	$(GO) build -o bin/migrate ./apps/api/cmd/migrate
	$(GO) build -o bin/admin-bootstrap ./apps/api/cmd/admin-bootstrap
	$(GO) build -o bin/testset-archive ./apps/api/cmd/testset-archive
	$(GO) build -o bin/backup-tool ./apps/api/cmd/backup-tool

check: check-tools lint typecheck test build

format:
	$(PNPM) --dir apps/web format
	$(GO) fmt ./...

admin-bootstrap:
	OJ_ADMIN_PASSWORD="$${OJ_ADMIN_PASSWORD:-admin_dev_password}" $(GO) run ./apps/api/cmd/admin-bootstrap --invites=3 --max-uses=10 --note="dev bootstrap"
