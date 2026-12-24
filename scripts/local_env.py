"""本机双环境控制器。仅使用 Python 标准库，始终从开发工作区调用。"""
import argparse
from contextlib import contextmanager, nullcontext
import fcntl
import hashlib
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
BASE = "v1.0.0"
SERVICES = ("judge", "worker", "api", "web")
PORTS = {
    "dev": dict(web=5173, api=8080, postgres=15432, redis=6379, judge=5050, metrics=9090, worker=9091),
    "stable": dict(web=3000, api=8081, postgres=5433, redis=6380, judge=5051, metrics=9190, worker=9191),
}

# 同版本提交部署只能修复代码，不能借此改变 schema 或对外版本元数据。
SAME_VERSION_FROZEN_PATHS = (
    "db/migrations",
    "internal/version/version.go",
    "apps/web/package.json",
    "contracts/openapi.yaml",
    "infra/Dockerfile.api",
    "infra/Dockerfile.worker",
    "tests/prod_release_config_test.go",
)

STATEMENT_IMAGE_RE = re.compile(r"/api/v1/statement-images/([A-Za-z0-9._-]+)")
PRUNE_DEV_SQL = """
BEGIN;

CREATE TEMP TABLE _prune_problems ON COMMIT DROP AS
SELECT id FROM problems
WHERE slug ~ '^(e2e-prob|float-e2e)-[0-9]+$';

DELETE FROM submissions
WHERE problem_id IN (SELECT id FROM _prune_problems);

DELETE FROM problems
WHERE id IN (SELECT id FROM _prune_problems);

CREATE TEMP TABLE _prune_users ON COMMIT DROP AS
SELECT id FROM users
WHERE username <> 'admin'
  AND username ~ '^(u|r0|r1|g4|s1|h4|f0|e2e|setter)_[a-z0-9]+$';

DELETE FROM submissions WHERE user_id IN (SELECT id FROM _prune_users);
DELETE FROM sample_runs WHERE user_id IN (SELECT id FROM _prune_users);
DELETE FROM audit_logs WHERE actor_user_id IN (SELECT id FROM _prune_users);
DELETE FROM solution_verifications WHERE requested_by IN (SELECT id FROM _prune_users);
DELETE FROM rejudge_batches WHERE requested_by IN (SELECT id FROM _prune_users);
UPDATE problem_tags SET created_by = NULL WHERE created_by IN (SELECT id FROM _prune_users);
UPDATE invitation_codes SET created_by = NULL WHERE created_by IN (SELECT id FROM _prune_users);
DELETE FROM users WHERE id IN (SELECT id FROM _prune_users);

-- P1001 保留最近 99 条已完成提交（+1 基线恰好满足 verify-rejudge 100 条门槛），避免整题重判耗时滚雪球。
WITH ranked AS (
    SELECT s.id,
           ROW_NUMBER() OVER (
               ORDER BY CASE WHEN u.username = 'admin' THEN 0 ELSE 1 END,
                        s.created_at DESC,
                        s.id DESC
           ) AS rn
    FROM submissions s
    JOIN problems p ON p.id = s.problem_id
    LEFT JOIN users u ON u.id = s.user_id
    WHERE p.slug = 'a-plus-b'
      AND s.status IN ('FINISHED', 'CANCELLED')
)
DELETE FROM submissions
WHERE id IN (SELECT id FROM ranked WHERE rn > 99);

-- VF001 (verify-float-eps) 仅保留最近 5 条已完成提交。
WITH ranked_float AS (
    SELECT s.id,
           ROW_NUMBER() OVER (ORDER BY s.created_at DESC, s.id DESC) AS rn
    FROM submissions s
    JOIN problems p ON p.id = s.problem_id
    WHERE p.slug = 'verify-float-eps'
      AND s.status IN ('FINISHED', 'CANCELLED')
)
DELETE FROM submissions
WHERE id IN (SELECT id FROM ranked_float WHERE rn > 5);

-- 每条保留下来的提交仅保留最新 1 次评测尝试，不回退 submissions.judge_attempt_seq。
WITH ranked_attempts AS (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY submission_id ORDER BY attempt_no DESC) AS rn
    FROM judge_attempts
)
DELETE FROM judge_attempts
WHERE id IN (SELECT id FROM ranked_attempts WHERE rn > 1);

DELETE FROM rejudge_batches WHERE status IN ('FINISHED', 'CANCELLED');
DELETE FROM outbox_events WHERE published_at IS NOT NULL;
DELETE FROM user_sessions
WHERE revoked_at IS NOT NULL
   OR expires_at < now()
   OR user_agent LIKE 'Python-urllib/%';
WITH ranked_sessions AS (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY expires_at DESC, created_at DESC, id DESC) AS rn
    FROM user_sessions
)
DELETE FROM user_sessions
WHERE id IN (SELECT id FROM ranked_sessions WHERE rn > 5);
DELETE FROM invitation_codes ic
WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.invite_code_id = ic.id)
  AND (
      ic.disabled_at IS NOT NULL
      OR (ic.max_uses > 0 AND ic.used_count >= ic.max_uses)
      OR (ic.expires_at IS NOT NULL AND ic.expires_at < now())
  );

WITH ranked_samples AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY created_at DESC, id DESC) AS rn
    FROM sample_runs
    WHERE status = 'FINISHED'
)
DELETE FROM sample_runs
WHERE id IN (SELECT id FROM ranked_samples WHERE rn > 10);

WITH ranked_audit AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY created_at DESC, id DESC) AS rn
    FROM audit_logs
)
DELETE FROM audit_logs
WHERE id IN (SELECT id FROM ranked_audit WHERE rn > 100);

COMMIT;
"""


def git(repo, *args):
    return subprocess.check_output(["git", *args], cwd=repo, text=True).strip()


def revision(repo, tag):
    if not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", tag):
        raise ValueError("必须指定本地版本标签，例如 v1.0.0")
    try:
        return git(repo, "rev-parse", "--verify", "--quiet", f"refs/tags/{tag}^{{commit}}")
    except subprocess.CalledProcessError:
        raise ValueError(f"找不到本地发布标签 {tag}") from None


def commit_revision(repo, value):
    if not re.fullmatch(r"[0-9a-fA-F]{40}", value):
        raise ValueError("提交哈希必须是完整的 40 位十六进制字符")
    try:
        return git(repo, "rev-parse", "--verify", "--quiet", f"{value}^{{commit}}")
    except subprocess.CalledProcessError:
        raise ValueError(f"找不到提交 {value}") from None


def validate_release(repo, current, target, rollback, current_ref=None, target_ref=None):
    old_tag, new_tag = revision(repo, current), revision(repo, target)
    old, new = current_ref or old_tag, target_ref or new_tag
    tag_first, tag_last = (new_tag, old_tag) if rollback else (old_tag, new_tag)
    first, last = (new, old) if rollback else (old, new)
    if tag_first != git(repo, "merge-base", tag_first, tag_last) or \
            first != git(repo, "merge-base", first, last):
        raise ValueError("发布或回退方向不符，目标必须在同一条版本历史上")
    if rollback and git(repo, "diff", "--name-only", old, new, "--", "db/migrations"):
        raise ValueError("数据库迁移有变化，拒绝自动降级，请先在隔离环境演练恢复")
    return new


def check_tree(repo):
    stable = repo.parent / "myoj-stable"
    if stable.is_symlink() or git(stable, "rev-parse", "--show-toplevel") != str(stable):
        raise ValueError("稳定工作区路径不正确")
    args = ("rev-parse", "--path-format=absolute", "--git-common-dir")
    if git(stable, *args) != git(repo, *args):
        raise ValueError("稳定目录不属于当前仓库")
    if git(stable, "branch", "--show-current") or git(stable, "status", "--porcelain"):
        raise ValueError("Stable 必须为干净的分离工作区，拒绝覆盖本地改动")
    return stable


def initialize(repo):
    if git(repo, "branch", "--show-current") not in ("main", "develop"):
        raise ValueError("请从 main 或 develop 初始化")
    ref = revision(repo, BASE)
    stable = repo.parent / "myoj-stable"
    if not stable.exists() and not stable.is_symlink():
        git(repo, "worktree", "add", "--detach", str(stable), ref)
    check_tree(repo)
    branch = git(repo, "branch", "--show-current")
    if branch == "main":
        if git(repo, "branch", "--list", "develop"):
            raise ValueError("develop 已存在，请先检查改动并自行切换到 develop")
        git(repo, "switch", "-c", "develop")

    for name in PORTS:
        Local(repo, name)


def private_dir(path):
    if path.is_symlink():
        raise ValueError(f"拒绝使用符号链接 {path}")
    path.mkdir(mode=0o700, exist_ok=True)
    if path.stat().st_uid != os.getuid() or path.stat().st_mode & 0o077:
        raise ValueError(f"运行目录须归当前用户独占，权限应为 0700，路径 {path}")
    return path


def secret(path):
    if path.is_symlink():
        raise ValueError("密钥文件不能是符号链接")
    if not path.exists():
        with path.open("x") as out:
            os.fchmod(out.fileno(), 0o600)
            out.write(secrets.token_hex(24) + "\n")
    value = path.read_text().strip()
    if not re.fullmatch("[0-9a-f]{48}", value):
        raise ValueError(f"本地密钥格式错误 {path}")
    return value


def clean_env():
    # 不继承 .env、测试地址、Compose 项目名或宿主机的数据库凭据。
    return {k: os.environ[k] for k in (
        "HOME", "PATH", "USER", "LANG", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS",
        "GOCACHE", "GOPATH", "PNPM_HOME", "PLAYWRIGHT_CHROMIUM_PATH",
    ) if k in os.environ}


SNAPSHOT_FILES = ("db.dump", "testsets.tar", "revision")
SNAPSHOT_KEEP = 3


def snapshot_digest(path, cache):
    # 已共享的归档在一次轮换中只读一遍。
    st = path.stat()
    key = (st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns)
    if key not in cache:
        digest = hashlib.sha256()
        with path.open("rb") as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(chunk)
        cache[key] = digest.hexdigest()
    return cache[key]


def verified_archive(snapshot, cache):
    # 只识别控制器生成的四件套，绝不按外部清单提供的路径读写。
    if snapshot.is_symlink() or not snapshot.is_dir() or snapshot.is_mount():
        return None
    entries = list(snapshot.iterdir())
    if {p.name for p in entries} != {*SNAPSHOT_FILES, "SHA256SUMS"}:
        return None
    if any(p.is_symlink() or not p.is_file() or not p.stat().st_size for p in entries):
        return None
    if not re.fullmatch(rb"[0-9a-f]{40,64}\n", (snapshot / "revision").read_bytes()):
        return None
    expected = {name: snapshot_digest(snapshot / name, cache) for name in SNAPSHOT_FILES}
    manifest = "".join(f"{digest}  {name}\n" for name, digest in expected.items())
    if (snapshot / "SHA256SUMS").read_bytes() != manifest.encode():
        return None
    return expected["testsets.tar"]


class Local:
    def __init__(self, repo, name):
        if name not in PORTS:
            raise ValueError("未知环境")
        self.repo, self.name, self.ports = repo, name, PORTS[name]
        self.stable = name == "stable"
        self.src = repo.parent / "myoj-stable" if self.stable else repo
        root = private_dir(repo.parent / "myoj-runtime")
        self.home = h = private_dir(root / name)
        for folder in ("config", "testsets", "cache", "logs", "backups", "tmp", "bin"):
            private_dir(h / folder)
        for folder in ("postgres", "redis"):
            if (h / folder).is_symlink():
                raise ValueError("拒绝重定向数据目录")
            (h / folder).mkdir(mode=0o700, exist_ok=True)
        self.project = "myoj-" + name
        self.db = "oj_" + name
        pg = secret(h / "config/postgres.key")
        redis = secret(h / "config/redis.key")
        self.roles = {f"OJ_{role.upper()}_PASSWORD": secret(h / "config" / f"{role}.key")
                      for role in ("app", "worker", "migrator")}
        self.admin = secret(h / "config/admin.password") if self.stable else "admin_dev_password"
        p = self.ports
        self.compose_env = dict(LOCAL_DB=self.db, LOCAL_SECRET=pg, LOCAL_REDIS_SECRET=redis,
                                LOCAL_PG_PORT=str(p["postgres"]), LOCAL_REDIS_PORT=str(p["redis"]),
                                LOCAL_ROOT=str(h))
        self.settings = dict(
            APP_ENV="development", OJ_LOCAL_ENV=name, COOKIE_SECURE="false",
            DATABASE_URL=f"postgres://{self.db}:{pg}@127.0.0.1:{p['postgres']}/{self.db}?sslmode=disable",
            REDIS_URL=f"redis://:{redis}@127.0.0.1:{p['redis']}/0",
            API_ADDR=self.addr("api"), API_METRICS_ADDR=self.addr("metrics"),
            WORKER_METRICS_ADDR=self.addr("worker"), WORKER_ID=self.project,
            JUDGE_URL="http://" + self.addr("judge"), OBJSTORE_DRIVER="file",
            OBJSTORE_FILE_ROOT=str(h / "testsets"), WORKER_TESTSET_CACHE_DIR=str(h / "cache"),
        )

    def role_settings(self, role):
        password = self.roles[f"OJ_{role.upper()}_PASSWORD"]
        return self.settings | {"DATABASE_URL": (
            f"postgres://oj_{role}:{password}@{self.addr('postgres')}/{self.db}?sslmode=disable"
        )}

    def config_file(self, relative):
        # v1.0.0 引导时配置只存在于 Dev；目标版本包含配置后必须使用目标检出。
        relative = Path(relative)
        target = self.src / relative
        if self.stable and target.is_file():
            return target
        return self.repo / relative

    def addr(self, service):
        return f"127.0.0.1:{self.ports[service]}"

    def run(self, *cmd, extra=None, **kwargs):
        return subprocess.run(cmd, cwd=self.src, env=clean_env() | (extra or {}), check=True, **kwargs)

    def compose(self, *args, **kwargs):
        return self.run("docker", "compose", "--env-file", "/dev/null", "-p", self.project,
                        "-f", self.config_file("infra/compose.local.yaml"), *args, extra=self.compose_env, **kwargs)

    def dependencies(self):
        # PG18 在挂载点下用 18/docker 存数据。容器切换到 postgres 用户后
        # 需要穿过挂载根；宿主机外层仍为 0700，不改变实际 PGDATA 权限。
        mount = self.home / "postgres"
        if mount.stat().st_uid == os.getuid():
            mount.chmod(0o711)
        try:
            self.compose("up", "-d", "--wait")
        except subprocess.CalledProcessError:
            try:
                self.compose("logs", "--no-color", "--tail", "25", "postgres", "redis")
            except subprocess.CalledProcessError:
                print("无法读取依赖容器日志", file=sys.stderr)
            raise

    def unit(self, service):
        return f"{self.project}-{service}.service"

    def active(self, service):
        return subprocess.run(["systemctl", "--user", "is-active", "--quiet", self.unit(service)],
                              env=clean_env()).returncode == 0

    def stop(self):
        for service in reversed(SERVICES):
            if self.active(service):
                self.run("systemctl", "--user", "stop", self.unit(service))

    def launch(self, service, *cmd, settings=None, existing_env=None, max_runtime=None):
        log = self.home / "logs" / (service + ".log")
        extra = {}
        if settings:
            path = self.home / "config" / (service + ".env")
            path.write_text("".join(f"{k}={v}\n" for k, v in settings.items()))
            path.chmod(0o600)
            extra = {"EnvironmentFile": path}
        if existing_env is not None:
            extra["EnvironmentFile"] = existing_env
        if max_runtime:
            extra["RuntimeMaxSec"] = max_runtime
        if service == "judge":
            extra["Delegate"] = "yes"
        self.run("systemd-run", "--user", "--collect", "--service-type=exec",
                 "--unit", self.unit(service), "--working-directory", self.src,
                 "-p", "UMask=0077", "-p", f"StandardOutput=append:{log}",
                 "-p", "StandardError=inherit", "--setenv=PATH=" + os.environ["PATH"],
                 *[f"--property={k}={v}" for k, v in extra.items()], "--", *cmd)

    @contextmanager
    def verification_api(self):
        # 用进程参数覆盖每日配额，不修改原配置。异常退出时临时单元也有时限。
        config = self.home / "config/api.env"
        if self.stable or config.is_symlink() or not config.is_file() or not self.active("api"):
            raise ValueError("临时配额只允许用于已启动的 Dev API")
        binary = self.home / "bin/api"
        ready = self.addr("api") + "/api/v1/readyz"
        stop = ("systemctl", "--user", "stop", self.unit("api"))
        try:
            self.run(*stop)
            self.launch("api", "/usr/bin/env", "SUBMIT_DAILY_QUOTA=0", binary,
                        existing_env=config, max_runtime="1h")
            self.wait("api", ready)
            print("Dev 验收期间暂时解除每日提交配额，保留速率和并发限制。", flush=True)
            yield
        finally:
            if self.active("api"):
                self.run(*stop)
            self.launch("api", binary, existing_env=config)
            self.wait("api", ready)
            print("Dev API 已按原配置恢复并就绪。", flush=True)

    def build(self):
        self.run("pnpm", "--dir", "apps/web", "install", "--frozen-lockfile")
        if self.stable:
            shutil.copyfile(self.config_file("infra/nginx/local.conf"), self.home / "config/nginx.conf")
            for task in ("build", "bundle:budget"):
                self.run("pnpm", "--dir", "apps/web", task)
        for binary in ("api", "migrate", "admin-bootstrap", "testset-archive", "judge-worker"):
            package = "./services/judge-worker/cmd/worker" if binary == "judge-worker" else "./apps/api/cmd/" + binary
            self.run("go", "build", "-o", self.home / "bin" / binary, package)

    def wait(self, service, url):
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        for _ in range(90):
            if not self.active(service):
                break
            try:
                with opener.open("http://" + url, timeout=2) as response:
                    if response.status == 200:
                        return
            except OSError:
                pass
            time.sleep(0.5)
        raise ValueError(f"{service} 未就绪，请检查 {self.home}/logs/{service}.log")

    def start_judge(self):
        # 两个实例共用用户级 systemd，独立 HTTP 端口不能隔离默认的 gojudge.scope。
        self.launch("judge", self.src / "scripts/run-go-judge.sh", "-parallelism=1",
                    f"-cgroup-prefix={self.project}-judge",
                    settings={"JUDGE_ADDR": self.addr("judge"),
                              "GO_JUDGE_BIN": str(Path.home() / ".local/opt/go-judge/go-judge")})
        self.wait("judge", self.addr("judge") + "/version")

    def prepare_database(self):
        binary = self.home / "bin"
        self.run(binary / "migrate", "-init-roles", extra=self.settings | self.roles)
        self.run(binary / "migrate", extra=self.role_settings("migrator"))
        self.run(binary / "testset-archive", extra=self.role_settings("migrator"))
        self.run(binary / "admin-bootstrap", "-if-pending", "-invites=0",
                 extra=self.role_settings("app") | {"OJ_ADMIN_PASSWORD": self.admin})

    def start(self):
        h = self.home
        binary = h / "bin"
        for key in SERVICES + ("metrics",):
            with socket.socket() as probe:
                probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                try:
                    probe.bind(("127.0.0.1", self.ports[key]))
                except OSError as error:
                    raise ValueError(f"{key} 端口 {self.ports[key]} 不可用，拒绝复用其他服务") from error
        self.dependencies()
        self.prepare_database()
        try:
            self.start_judge()
            self.launch("worker", binary / "judge-worker", settings=self.role_settings("worker"))
            self.wait("worker", self.addr("worker") + "/metrics")
            self.launch("api", binary / "api", settings=self.role_settings("app"))
            self.wait("api", self.addr("api") + "/api/v1/readyz")
            if self.stable:
                web = h / "web"
                if not web.is_symlink():
                    web.symlink_to(self.src / "apps/web/dist")
                self.launch("web", "/usr/sbin/nginx", "-p", str(h) + "/", "-c",
                            h / "config/nginx.conf", "-g", "daemon off;")
            else:
                self.launch("web", shutil.which("pnpm"), "--dir", "apps/web", "dev",
                            settings={"OJ_WEB_PORT": str(self.ports["web"]),
                                      "OJ_API_TARGET": "http://" + self.addr("api")})
            self.wait("web", self.addr("web") + "/api/v1/readyz")
            self.wait("web", self.addr("web") + "/")
        except BaseException:
            self.stop()
            raise
        print(f"{self.name} 已就绪 http://{self.addr('web')}")

    def psql(self, sql):
        return self.compose("exec", "-T", "postgres", "psql", "-v", "ON_ERROR_STOP=1",
                            "-At", "-U", self.db, "-d", self.db,
                            input=sql, capture_output=True, text=True).stdout

    def prune_files(self, keep_keys, keep_testset_ids):
        removed_objects = 0
        root = (self.home / "testsets").resolve()
        if root.is_dir():
            for path in sorted(root.rglob("*"), reverse=True):
                resolved = path.resolve()
                resolved.relative_to(root)
                if path.is_file():
                    rel = path.relative_to(root).as_posix()
                    if rel not in keep_keys:
                        path.unlink()
                        removed_objects += 1
                elif path.is_dir():
                    try:
                        path.rmdir()
                    except OSError:
                        pass
        removed_cache = 0
        cache_root = (self.home / "cache").resolve()
        if cache_root.is_dir():
            for entry in cache_root.iterdir():
                if not entry.is_dir() or entry.is_symlink():
                    continue
                entry.resolve().relative_to(cache_root)
                if not any(entry.name == tid or entry.name.startswith(tid + "-") for tid in keep_testset_ids):
                    shutil.rmtree(entry)
                    removed_cache += 1
        return removed_objects, removed_cache

    def prune(self):
        if self.stable:
            raise ValueError("dev-prune 仅允许用于 Dev 环境")
        self.dependencies()
        in_flight = int(self.psql(
            "SELECT COUNT(*) FROM submissions WHERE status IN ('PENDING', 'COMPILING', 'RUNNING', 'JUDGING');"
        ).strip() or "0")
        if in_flight > 0:
            raise ValueError(f"Dev 当前有 {in_flight} 条在途提交，请等待判题完成后再执行 dev-prune")
        summary_sql = (
            "SELECT "
            "(SELECT COUNT(*) FROM problems) || ',' || "
            "(SELECT COUNT(*) FROM submissions s JOIN problems p ON p.id = s.problem_id WHERE p.slug = 'a-plus-b') || ',' || "
            "(SELECT COUNT(*) FROM submissions) || ',' || "
            "(SELECT COUNT(*) FROM users);"
        )
        before = self.psql(summary_sql).strip().split(",")
        self.psql(PRUNE_DEV_SQL)
        self.psql("VACUUM ANALYZE;")
        # 保留清单与 backup-tool 备份清单一致：test_sets 归档、test_case_manifests
        # 测试点对象、题面图片。漏掉 manifest 对象键会删除 cases 文件，导致做题页
        # 样例读取失败（object not found）。
        keep_keys = {
            line.strip()
            for line in self.psql(
                "SELECT storage_key FROM test_sets "
                "UNION SELECT input_object_key FROM test_case_manifests "
                "UNION SELECT output_object_key FROM test_case_manifests;"
            ).splitlines()
            if line.strip()
        }
        keep_testset_ids = {line.strip() for line in self.psql("SELECT id::text FROM test_sets;").splitlines() if line.strip()}
        statements = self.psql("SELECT statement_md FROM problems UNION ALL SELECT statement_md FROM problem_versions;")
        for name in STATEMENT_IMAGE_RE.findall(statements):
            keep_keys.add("statement-images/" + name)
        removed_objects, removed_cache = self.prune_files(keep_keys, keep_testset_ids)
        after = self.psql(summary_sql).strip().split(",")
        print(
            f"Dev 冗余数据清理完成：题目 {before[0]}→{after[0]}，P1001 提交 {before[1]}→{after[1]}，"
            f"总提交 {before[2]}→{after[2]}，用户 {before[3]}→{after[3]}，"
            f"孤立对象文件 -{removed_objects}，旧缓存目录 -{removed_cache}。",
            flush=True,
        )

    def reset(self):
        if self.stable or os.getenv("CONFIRM") != "dev":
            raise ValueError("仅允许 make dev-reset CONFIRM=dev")
        self.stop()
        self.compose("down")
        # 留下整套旧数据，避免递归删除 Docker 管理的目录。
        archive = self.home.with_name("dev-before-reset-" + str(time.time_ns()))
        self.home.rename(archive)
        print(f"旧 Dev 数据已移至 {archive}，下次 make dev 会创建空环境")

    def backup(self):
        if not self.stable:
            raise ValueError("快照轮换仅适用于本机 Stable")
        root = private_dir(self.home / "backups")
        # 调用方已持有环境锁。临时目录与正式快照同盘，校验后原子发布。
        with tempfile.TemporaryDirectory(prefix=".pending-", dir=root) as tmp:
            stage = private_dir(Path(tmp) / "snapshot")
            self.write_snapshot(stage)
            cache = {}
            digest = verified_archive(stage, cache)
            if not digest:
                raise ValueError("新快照校验失败，保留所有历史快照")
            history = []
            for old in sorted(root.iterdir(), reverse=True):
                if not re.fullmatch(r"[0-9]{19}", old.name):
                    continue
                old_digest = verified_archive(old, cache)
                if old_digest:
                    history.append((old, old_digest))
                else:
                    print(f"跳过异常快照 {old.name}", file=sys.stderr)

            for old, old_digest in history[:SNAPSHOT_KEEP - 1]:
                if old_digest == digest:
                    shared = Path(tmp) / "shared.tar"
                    try:
                        os.link(old / "testsets.tar", shared)
                        shared.replace(stage / "testsets.tar")
                    except OSError as exc:
                        print(f"无法共享归档，保留独立副本：{exc}", file=sys.stderr)
                    break
            dest = root / str(time.time_ns())
            if any(old.name >= dest.name for old, _ in history) or os.path.lexists(dest):
                raise ValueError("快照时间戳冲突或系统时钟回退，保留历史快照")
            stage.rename(dest)
        print(f"本机快照完成 {dest}")

        # 只清理已验证的历史快照，不递归删除目录中新出现的文件。
        for old, _ in history[SNAPSHOT_KEEP - 1:]:
            try:
                for name in ("SHA256SUMS", *SNAPSHOT_FILES):
                    (old / name).unlink()
                old.rmdir()
                print(f"已轮换旧快照 {old.name}")
            except OSError as exc:
                print(f"旧快照清理未完成：{exc}", file=sys.stderr)

    def write_snapshot(self, dest):
        self.dependencies()
        with (dest / "db.dump").open("xb") as dump:
            self.compose("exec", "-T", "postgres", "pg_dump", "-U", self.db,
                         "-Fc", "--no-owner", self.db, stdout=dump)
        with (dest / "db.dump").open("rb") as dump:
            self.compose("exec", "-T", "postgres", "pg_restore", "--list",
                         stdin=dump, stdout=subprocess.DEVNULL)
        self.run("tar", "-C", self.home, "-cf", dest / "testsets.tar", "testsets")
        (dest / "revision").write_text(git(self.src, "rev-parse", "HEAD") + "\n")
        with (dest / "SHA256SUMS").open("xb") as manifest:
            subprocess.run(["sha256sum", "db.dump", "testsets.tar", "revision"],
                           cwd=dest, stdout=manifest, check=True)

    def version(self):
        check_tree(self.repo)
        ref = git(self.src, "rev-parse", "HEAD")
        record = self.home / "release"
        tag = record.read_text().strip() if record.exists() else BASE
        tag_ref = revision(self.repo, tag)
        expected = tag_ref
        revision_record = self.home / "release-revision"
        if revision_record.exists():
            expected = commit_revision(self.repo, revision_record.read_text().strip())
            if git(self.repo, "merge-base", tag_ref, expected) != tag_ref:
                raise ValueError("Stable 提交记录不属于当前版本标签历史")
        if ref != expected:
            raise ValueError("Stable HEAD 与部署记录不符，拒绝自动迁移")
        return tag

    def deploy(self, target, rollback, target_revision=""):
        current = self.version()
        current_ref = git(self.src, "rev-parse", "HEAD")
        target_ref = revision(self.repo, target)
        if target_revision:
            if target != current:
                raise ValueError("REVISION 仅用于当前同版本的提交部署或回退")
            target_ref = commit_revision(self.repo, target_revision)
            tag_ref = revision(self.repo, target)
            if git(self.repo, "merge-base", tag_ref, target_ref) != tag_ref:
                raise ValueError("同版本部署提交必须包含对应版本标签")
            changed = git(self.repo, "diff", "--name-only", current_ref, target_ref,
                          "--", *SAME_VERSION_FROZEN_PATHS)
            if changed:
                raise ValueError("同版本提交部署不得变更数据库迁移或版本元数据")
        ref = validate_release(self.repo, current, target, rollback, current_ref, target_ref)
        if rollback:
            history = self.home / "history"
            if not history.exists() or ref not in history.read_text().splitlines():
                raise ValueError("回退目标必须是本机已成功启动的版本")
        running = all(self.active(s) for s in SERVICES)
        self.stop()
        try:
            self.backup()
            git(self.src, "switch", "--detach", ref)
            self.build()
        except BaseException:
            git(self.src, "switch", "--detach", current_ref)
            if running:
                self.build()
                self.start()
            raise
        # 迁移开始后可能已改变数据库，不允许失败时静默启动旧二进制。
        self.activate(target)

    def activate(self, tag):
        ref = git(self.src, "rev-parse", "HEAD")
        if self.stable:
            for name, value in (("release", tag), ("release-revision", ref)):
                record = self.home / name
                pending = record.with_suffix(".tmp")
                pending.write_text(value + "\n")
                pending.replace(record)
        self.start()
        if self.stable:
            with (self.home / "history").open("a") as history:
                history.write(ref + "\n")

    def dispatch(self, action):
        if self.stable and action == "verify":
            raise ValueError("验收测试仅允许使用 Dev")
        if self.stable and action == "prune":
            raise ValueError("dev-prune 仅允许用于 Dev 环境")
        if action == "logs":
            for log in sorted((self.home / "logs").glob("*.log")):
                print(f"--- {log} ---", flush=True)
                self.run("tail", "-n", "30", log)
            return
        if action == "check":
            self.run("make", "check", "OJ_ISOLATED=1")
            return
        self.run("systemctl", "--user", "show-environment", stdout=subprocess.DEVNULL)
        self.run("docker", "info", "--format", "{{.ServerVersion}}", stdout=subprocess.DEVNULL)
        if action == "status":
            version = self.version() if self.stable else git(self.repo, "rev-parse", "--short", "HEAD")
            print(self.name, version, "http://" + self.addr("web"), flush=True)
            for svc in SERVICES:
                print(svc, "running" if self.active(svc) else "stopped", flush=True)
            self.compose("ps")
        elif action == "down":
            self.stop()
            self.compose("down")
        elif action == "prune":
            self.prune()
        elif action == "reset":
            self.reset()
        elif action == "verify":
            if not all(self.active(s) for s in SERVICES):
                raise ValueError("请先 make dev")
            self.wait("web", self.addr("web") + "/api/v1/readyz")
            self.run("go", "test", "-count=1", "-run", "^(TestPostgresProblemHiddenAtWrite|TestPostgresListProblemsTagIntersection|TestBackupObjectSyncRestoreAndCrossMediaReconcile)$",
                     "./apps/api/internal/store", "./apps/api/cmd/backup-tool", extra={"REQUIRE_DB_TESTS": "1",
                                                        "TEST_DATABASE_URL": self.settings["DATABASE_URL"]})
            temporary = os.getenv("OJ_DEV_VERIFY_TEMP_QUOTA") == "1"
            with self.verification_api() if temporary else nullcontext():
                self.run("make", "verify-judge", "verify-concurrency", "verify-rejudge", "test-e2e",
                         "OJ_ISOLATED=1", extra={"OJ_PREPARE_REJUDGE": "1",
                                                 "OJ_BASE_URL": "http://" + self.addr("api"),
                                                 "E2E_BASE_URL": "http://" + self.addr("web")})
            print("提示：多轮验收后可执行 make dev-prune 裁剪 Dev 历史冗余提交与临时测试数据。", flush=True)
        elif action in ("deploy", "rollback"):
            self.deploy(os.getenv("VERSION", ""), action == "rollback", os.getenv("REVISION", ""))
        elif action == "backup":
            self.version()
            running = all(self.active(s) for s in SERVICES)
            self.stop()
            try:
                self.backup()
            finally:
                if running:
                    self.start()
        else:
            tag = self.version() if self.stable else None
            if action == "up" and all(self.active(s) for s in SERVICES):
                self.wait("web", self.addr("web") + "/api/v1/readyz")
                return
            self.stop()
            self.build()
            self.activate(tag)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("task", choices=(
        "env-init", "env-status", "env-doctor", "dev", "dev-up", "dev-down", "dev-restart", "dev-status",
        "dev-logs", "dev-prune", "dev-reset", "dev-check", "dev-verify", "stable-up", "stable-down",
        "stable-restart", "stable-status", "stable-logs", "stable-backup", "stable-deploy",
        "stable-rollback"))
    task = parser.parse_args().task
    if ROOT.name == "myoj-stable":
        raise ValueError("请从开发目录运行")
    if task == "env-doctor":
        checks = {
            "上级目录可写": os.access(ROOT.parent, os.W_OK),
            "Git 元数据可写": os.access(git(ROOT, "rev-parse", "--absolute-git-dir"), os.W_OK),
            "v1.0.0": bool(git(ROOT, "tag", "-l", BASE)),
            "go-judge": os.access(Path.home() / ".local/opt/go-judge/go-judge", os.X_OK),
            **{tool: bool(shutil.which(tool)) for tool in ("go", "pnpm", "node", "g++", "nginx")},
        }
        for label, cmd in [("Docker", ["docker", "info"]), ("Compose", ["docker", "compose", "version"]),
                           ("用户 systemd", ["systemctl", "--user", "show-environment"])]:
            checks[label] = bool(shutil.which(cmd[0])) and subprocess.run(
                cmd, env=clean_env(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
            ).returncode == 0
        for label, ok in checks.items():
            print("OK" if ok else "缺失或不可用", label)
        if not all(checks.values()):
            raise ValueError("请在本机普通用户终端检查以上项目")
        return
    if task == "env-init":
        initialize(ROOT)
        print("初始化完成。运行 make stable-up 和 make dev")
        return
    if not (ROOT.parent / "myoj-runtime").is_dir() or not (ROOT.parent / "myoj-stable/.git").is_file():
        raise ValueError("请先在本机运行 make env-init")
    private_dir(ROOT.parent / "myoj-runtime")
    name, _, action = task.partition("-")
    for profile in PORTS if name == "env" else [name]:
        with (ROOT.parent / "myoj-runtime" / (profile + ".lock")).open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            Local(ROOT, profile).dispatch(action or "up")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        sys.exit(f"本地环境操作失败：{error}")
