"""从管理机验证上海 COS 权限，验证通过后才保存各自主机的配置。"""
import argparse
import getpass
import os
from pathlib import Path
import re
import secrets
import shlex
import subprocess
import sys
import tempfile
import warnings

ROOT = Path(__file__).resolve().parents[1]
ROLES = ("app", "judge")
REMOTE = r"""
import os, pathlib, subprocess, sys, tempfile
role, phase, token, length, bucket = sys.argv[1:]
address = "10.77.0.1/30" if role == "app" else "10.77.0.2/30"
if address not in subprocess.check_output(["ip","-4","-o","addr","show","dev","wg0"],text=True).split():
    sys.exit("隧道地址与服务器角色不符")
os.umask(0o077)
folder = pathlib.Path("/etc/myoj")
dest = folder / "cos.env"
if folder.is_symlink() or (folder.exists() and (folder.stat().st_uid or folder.stat().st_mode & 0o022)):
    sys.exit("请检查 /etc/myoj 归属和写权限")
exists = dest.exists()
if dest.is_symlink() or (exists and (not dest.is_file() or dest.stat().st_uid or dest.stat().st_mode & 0o077)):
    sys.exit("请检查 cos.env 归属和权限")
if phase == "preflight":
    print("saved" if exists else "new")
    sys.exit(0)
binary = sys.stdin.buffer.read(int(length))
data = sys.stdin.buffer.read()
if exists:
    if data and dest.read_bytes() != data:
        sys.exit("已有不同的 cos.env，未覆盖")
    data = dest.read_bytes()
if not data:
    sys.exit("找不到 COS 配置")
env = dict(line.split("=",1) for line in data.decode().splitlines() if line.startswith("OBJSTORE_"))
if env.get("OBJSTORE_S3_BUCKET") != bucket:
    sys.exit("已有配置桶名不一致，停止")
if phase == "probe":
    with tempfile.TemporaryDirectory(dir="/opt") as d:
        exe = pathlib.Path(d)/"coscheck"
        exe.write_bytes(binary)
        exe.chmod(0o755)
        os.chmod(d,0o711)
        sys.exit(subprocess.call([str(exe),role,token],env=env,user="ubuntu",group="ubuntu",extra_groups=[]))
if phase == "save" and not exists:
    folder.mkdir(mode=0o700,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=folder) as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
        os.link(f.name,dest)
"""


def remote(bucket, role, phase, token="", binary=b"", data=b""):
    cmd = shlex.join(["sudo", "-n", "python3", "-c", REMOTE, role, phase, token, str(len(binary)), bucket])
    proc = subprocess.run(["ssh", "-T", "-o", "StrictHostKeyChecking=yes",
                           "-o", "PasswordAuthentication=no", "-o", "ConnectTimeout=10",
                           "oj-" + role, cmd], input=binary + data, stdout=subprocess.PIPE)
    if proc.returncode:
        sys.exit(f"{role} {phase} 失败，已停止")
    return proc.stdout.strip()


def credentials(role, bucket):
    values = []
    for name in ("SecretId", "SecretKey"):
        value = getpass.getpass(f"myoj-{role} {name}（隐藏输入）: ").strip()
        if not re.fullmatch(r"[a-zA-Z0-9+=/_-]{12,160}", value):
            sys.exit("密钥格式异常，请检查复制内容")
        values.append(value)
    config = f"""OBJSTORE_DRIVER=s3
OBJSTORE_S3_ENDPOINT=https://cos.ap-shanghai.myqcloud.com
OBJSTORE_S3_REGION=ap-shanghai
OBJSTORE_S3_BUCKET={bucket}
OBJSTORE_S3_PATH_STYLE=false
OBJSTORE_S3_ACCESS_KEY_ID={values[0]}
OBJSTORE_S3_SECRET_ACCESS_KEY={values[1]}
"""
    return config.encode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bucket", required=True)
    args = parser.parse_args()
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,48}-[0-9]{8,12}", args.bucket):
        parser.error("请填写含 APPID 后缀的上海桶名")
    warnings.simplefilter("error", getpass.GetPassWarning)
    status = {r: remote(args.bucket, r, "preflight") for r in ROLES}
    if any(s not in (b"saved", b"new") for s in status.values()):
        sys.exit("无法识别远程配置状态")
    with tempfile.TemporaryDirectory() as d:
        exe = Path(d)/"coscheck"
        subprocess.run(["go", "build", "-trimpath", "-ldflags=-s -w", "-o", str(exe),
                        "./scripts/coscheck"], cwd=ROOT, check=True,
                       env=dict(os.environ, CGO_ENABLED="0", GOOS="linux", GOARCH="amd64"))
        binary = exe.read_bytes()
    keys = {r: credentials(r, args.bucket) if status[r] == b"new" else b"" for r in ROLES}
    if all(keys.values()) and keys["app"].splitlines()[-2] == keys["judge"].splitlines()[-2]:
        sys.exit("两个子用户不能使用相同 SecretId")
    token = secrets.token_hex(12)
    print(f"验证对象名 myoj-check-{token}.txt", flush=True)
    for role in ROLES:
        print(f"正在验证 oj-{role} ...", flush=True)
        remote(args.bucket, role, "probe", token, binary, keys[role])
        print(f"COS_{role.upper()}_OK", flush=True)
    for role in ROLES:
        remote(args.bucket, role, "save", data=keys[role])
    print("COS_PAIR_OK")


if __name__ == "__main__":
    main()
