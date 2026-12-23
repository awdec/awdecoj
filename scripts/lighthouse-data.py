"""Initial, private data services only. No schema, seed, web, or worker startup."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shlex
import socket
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1] if "__file__" in globals() else None
CONF = Path("/etc/myoj")
IP = "10.77.0.1"
OVERLAY = """services:
  api:
    networks: [cos_access]
  migrate:
    networks: [cos_access]
  postgres:
    networks: [data_bridge]
  redis:
    networks: [data_bridge]
networks:
  cos_access: {}
  data_bridge: {}
"""


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def envtext(values):
    return "".join(f"{key}={value}\n" for key, value in values.items())


def make_app():
    admin, migrator, app, worker, redis = (secrets.token_hex(32) for _ in range(5))

    def url(user, password):
        return f"postgres://{user}:{password}@postgres:5432/modern_oj?sslmode=disable"

    return (
        dict(POSTGRES_USER="postgres", POSTGRES_PASSWORD=admin, POSTGRES_DB="modern_oj",
             INTERNAL_BIND_IP=IP, REDIS_PASSWORD=redis, TLS_CERT_DIR="/etc/myoj/certs",
             MIGRATOR_DATABASE_URL=url("oj_migrator", migrator),
             APP_DATABASE_URL=url("oj_app", app)),
        dict(ADMIN_DATABASE_URL=url("postgres", admin), OJ_MIGRATOR_PASSWORD=migrator,
             OJ_APP_PASSWORD=app, OJ_WORKER_PASSWORD=worker),
        dict(worker=worker, redis=redis),
    )


def make_judge(shared):
    require(set(shared) == {"worker", "redis"} and all(
        re.fullmatch("[0-9a-f]{64}", s) for s in shared.values()), "无效的共享配置")
    return dict(WORKER_ID="judge-shanghai-01", JUDGE_TOKEN=secrets.token_hex(32),
                WORKER_DATABASE_URL=f"postgres://oj_worker:{shared['worker']}@{IP}:5432/modern_oj?sslmode=disable",
                REDIS_URL=f"redis://:{shared['redis']}@{IP}:6379/0")


def once(path, text):
    if not path.exists():
        with tempfile.NamedTemporaryFile(dir=path.parent, mode="w") as f:
            f.write(text)
            f.flush()
            os.fsync(f.fileno())
            os.link(f.name, path)
    require(not path.is_symlink() and path.stat().st_uid == os.geteuid()
            and path.stat().st_mode & 0o777 == 0o600 and path.read_text() == text,
            f"已有不同内容或权限异常，未覆盖 {path}")


def run(*cmd):
    result = subprocess.run(cmd, capture_output=True, text=True, stdin=subprocess.DEVNULL,
                            timeout=150)
    if result.returncode:
        # Never pass rendered Compose, container env or connection strings to logs.
        safe = re.sub(r"(?i)(postgres(?:ql)?|redis)://\S+|[A-Za-z0-9_+=/-]{30,}",
                      "[redacted]", result.stderr[-500:])
        sys.exit(f"{cmd[0]} 失败 ({result.returncode}): {safe}")
    return result.stdout.strip()


def compose(folder, role, images=None):
    cmd = ["docker","compose","--env-file",CONF/"cos.env","--env-file",CONF/(role+".env"),
           "-f",folder/"infra"/f"compose.prod.{role}.yaml","-f",images or folder/(role+".images.yaml")]
    if role == "app":
        cmd.extend(["-f",CONF/"cloud.yaml"])
    return cmd


def check_bindings(config):
    for service, port in (("postgres",5432),("redis",6379)):
        ports = config["services"][service]["ports"]
        require(len(ports) == 1 and ports[0]["host_ip"] == IP and ports[0]["target"] == port
                and int(ports[0]["published"]) == port, f"{service} 端口绑定异常，停止")


def validate_node(folder, role, rev):
    require(("10.77.0.1/30" if role=="app" else "10.77.0.2/30") in
            run("ip","-4","-o","addr","show","dev","wg0").split(), "wg0 角色异常")
    require((folder/"REVISION").read_text().strip()==rev, "发布版本不一致")
    record=json.loads((folder/"verified.json").read_text())
    for name in ("REVISION",role+".images.yaml","infra.tar.gz"):
        require(hashlib.sha256((folder/name).read_bytes()).hexdigest()==record[name],
                "发布文件校验失败 "+name)
    require(run("stat","-c","%u:%a",CONF/"cos.env")=="0:600", "COS 凭据权限异常")
    require(run("docker","info","--format","{{.Architecture}}") in ("x86_64","amd64"),"架构异常")
    if role=="app":
        volume="modern-oj-app_postgres-prod-data"
        owned=CONF/"bootstrap.json"
        if not owned.exists():
            require(volume not in run("docker","volume","ls","-q").split(),
                    "已有数据库卷且无本脚本初始化记录，停止")
            require(not run("docker","ps","-aq","--filter","label=com.docker.compose.project=modern-oj-app"),
                    "已有应用容器，停止")
            require(not any((CONF/n).exists() for n in ("app.env","init.env","cloud.yaml")),
                    "已有应用配置，停止")
    else:
        require(not (CONF/"judge.env").exists() or (CONF/"judge.token").exists(),
                "已有判题配置，停止")


def initialize(folder):
    state=CONF/"bootstrap.json"
    if not state.exists():
        once(state,json.dumps(make_app()))
    once(state,state.read_text())
    app,init,shared=json.loads(state.read_text())
    once(CONF/"app.env",envtext(app))
    once(CONF/"cloud.yaml",OVERLAY)
    cmd=compose(folder,"app")
    cfg=json.loads(run(*cmd,"config","--format","json"))
    check_bindings(cfg)
    print("启动 PostgreSQL 和 Redis",file=sys.stderr,flush=True)
    run(*cmd,"up","-d","--no-recreate","--no-build","--pull","never","--wait",
        "--wait-timeout","100","postgres","redis")
    for service,port in (("postgres",5432),("redis",6379)):
        require(run(*cmd,"port",service,str(port))==f"{IP}:{port}", "运行端口与 wg0 不一致")
    sql=[*cmd,"exec","-T","postgres","psql","-X","-U","postgres","-d","modern_oj","-Atqc"]
    roles="SELECT count(*) FROM pg_roles WHERE rolname IN ('oj_worker','oj_migrator','oj_app')"
    if run(*sql,roles)=="0":
        require(run(*sql,"SELECT count(*) FROM pg_tables WHERE schemaname='public'")=="0",
                "发现非空业务库，未重设角色")
        with tempfile.NamedTemporaryFile(dir="/run",mode="w") as f:
            f.write(envtext(init))
            f.flush()
            run(*cmd,"run","--rm","--no-deps","--pull","never","-T","--env-from-file",f.name,
                "--entrypoint","/usr/local/bin/migrate","migrate","-init-roles")
    require(run(*sql,roles+" AND rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole")=="3",
            "数据库角色未全部就绪")
    print("DB_ROLES_OK",file=sys.stderr,flush=True)
    return shared


def check_judge(folder,shared):
    config=make_judge(shared)
    token=CONF/"judge.token"
    if not token.exists():
        once(token,config["JUDGE_TOKEN"])
    once(token,token.read_text())
    config["JUDGE_TOKEN"]=token.read_text()
    once(CONF/"judge.env",envtext(config))
    run(*compose(folder,"judge"),"config","-q")
    with socket.create_connection((IP,5432),timeout=6) as pg:
        pg.sendall(bytes.fromhex("0000000804d2162f"))
        require(pg.recv(1) in (b"S",b"N"),"PostgreSQL 握手失败")
    with socket.create_connection((IP,6379),timeout=6) as redis:
        redis.sendall(b"AUTH "+shared["redis"].encode()+b"\r\nPING\r\n")
        with redis.makefile("rb") as f:
            require(f.readline()==b"+OK\r\n" and f.readline()==b"+PONG\r\n","Redis 认证失败")


def remote():
    import fcntl
    role,phase,rev,suffix=sys.argv[1:]
    folder=Path("/opt/myoj/releases")/(rev[:12]+"-"+suffix)
    os.umask(0o077)
    lock=(CONF/".data.lock").open("a")
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    validate_node(folder,role,rev)
    if phase=="check":
        return
    if role=="app":
        print(json.dumps(initialize(folder)))
    else:
        check_judge(folder,json.load(sys.stdin))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle",type=Path)
    parser.add_argument("--init",action="store_true")
    args=parser.parse_args()
    rev=(args.bundle/"REVISION").read_text().strip()
    require(re.fullmatch("[0-9a-f]{40}",rev),"版本格式错误")
    sums={n:h for h,n in (s.split("  ",1) for s in (args.bundle/"SHA256SUMS").read_text().splitlines())}
    code=Path(__file__).read_text().split("def main():",1)[0]+"\nremote()"

    def ssh(role,phase,body=b""):
        suffix=sums[role+".tar.gz"][:12]
        require(re.fullmatch("[a-f0-9]{12}",suffix),"摘要格式错误")
        command=shlex.join(["sudo","-n","python3","-c",code,role,phase,rev,suffix])
        result=subprocess.run(["ssh","-T","-o","StrictHostKeyChecking=yes","-o","ConnectTimeout=10",
                               "-o","PreferredAuthentications=publickey","oj-"+role,command],
                              input=body,stdout=subprocess.PIPE)
        require(result.returncode==0,f"oj-{role} {phase} 失败")
        return result.stdout

    for role in ("app","judge"):
        ssh(role,"check")
        print("oj-"+role+" READY",flush=True)
    if args.init:
        shared=ssh("app","init")
        make_judge(json.loads(shared))
        ssh("judge","init",shared)
        print("DATA_PAIR_OK")


if __name__=="__main__":
    main()
