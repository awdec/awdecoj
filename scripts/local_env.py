"""本机双环境控制器。仅使用 Python 标准库，始终从开发工作区调用。"""
import argparse
from contextlib import contextmanager, nullcontext
import fcntl
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import subprocess
import sys
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
BASE = "v1.0.0"
SERVICES = ("judge", "worker", "api", "web")
PORTS = {
    "dev": dict(web=5173, api=8080, postgres=15432, redis=6379, judge=5050, metrics=9090, worker=9091),
    "stable": dict(web=3000, api=8081, postgres=5433, redis=6380, judge=5051, metrics=9190, worker=9191),
}


def git(repo, *args):
    return subprocess.check_output(["git", *args], cwd=repo, text=True).strip()


def revision(repo, tag):
    if not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", tag):
        raise ValueError("必须指定本地版本标签，例如 v1.0.0")
    try:
        return git(repo, "rev-parse", "--verify", "--quiet", f"refs/tags/{tag}^{{commit}}")
    except subprocess.CalledProcessError:
        raise ValueError(f"找不到本地发布标签 {tag}") from None


def validate_release(repo, current, target, rollback):
    old, new = revision(repo, current), revision(repo, target)
    first, last = (new, old) if rollback else (old, new)
    if first != git(repo, "merge-base", first, last):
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
        self.run("docker", "compose", "--env-file", "/dev/null", "-p", self.project,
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
        dest = private_dir(self.home / "backups" / str(time.time_ns()))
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
        subprocess.run(["sha256sum", "-c", "SHA256SUMS"], cwd=dest, check=True)
        print(f"本机快照完成 {dest}")

    def version(self):
        check_tree(self.repo)
        ref = git(self.src, "rev-parse", "HEAD")
        record = self.home / "release"
        tag = record.read_text().strip() if record.exists() else BASE
        if ref != revision(self.repo, tag):
            raise ValueError("Stable HEAD 与部署记录不符，拒绝自动迁移")
        return tag

    def deploy(self, target, rollback):
        current = self.version()
        ref = validate_release(self.repo, current, target, rollback)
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
            git(self.src, "switch", "--detach", revision(self.repo, current))
            if running:
                self.build()
                self.start()
            raise
        # 迁移开始后可能已改变数据库，不允许失败时静默启动旧二进制。
        self.activate(target)

    def activate(self, tag):
        if self.stable:
            record = self.home / "release"
            pending = record.with_suffix(".tmp")
            pending.write_text(tag + "\n")
            pending.replace(record)
        self.start()
        if self.stable:
            with (self.home / "history").open("a") as history:
                history.write(git(self.src, "rev-parse", "HEAD") + "\n")

    def dispatch(self, action):
        if self.stable and action == "verify":
            raise ValueError("验收测试仅允许使用 Dev")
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
        elif action in ("deploy", "rollback"):
            self.deploy(os.getenv("VERSION", ""), action == "rollback")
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
        "dev-logs", "dev-reset", "dev-check", "dev-verify", "stable-up", "stable-down",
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
