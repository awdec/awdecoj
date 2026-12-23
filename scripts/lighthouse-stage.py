"""Verify and stage a Lighthouse bundle. Never starts containers."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import os
import select
import shlex
import subprocess
import sys
import tarfile
import time

ROLES = ("app", "judge")
ROOT = Path(__file__).resolve().parents[1]
REMOTE = r'''
import fcntl,hashlib,json,os,shutil,subprocess,sys,tempfile
from pathlib import Path
role,rev,phase=sys.argv[1:4]
hashes,images,sizes=json.loads(sys.argv[4])
os.umask(0o077)
def out(*args):
    return subprocess.check_output(args,text=True).strip()
def require(ok,msg):
    if not ok: sys.exit(msg)
ip="10.77.0.1/30" if role=="app" else "10.77.0.2/30"
require(ip in out("ip","-4","-o","addr","show","dev","wg0").split(),"wg0 角色不匹配")
require(out("stat","-c","%u:%a","/etc/myoj/cos.env")=="0:600","COS 配置权限异常")
require(out("docker","info","--format","{{.Architecture}}") in ("x86_64","amd64"),"Docker 架构不符")
base=Path("/opt/myoj/releases")
target=base/(rev[:12]+"-"+hashes[role+".tar.gz"][:12])
marker=target/"verified.json"
record=json.dumps(hashes,sort_keys=True)
def verify_images():
    for ref in images:
        obj=json.loads(out("docker","image","inspect",ref))[0]
        require((obj["Os"],obj["Architecture"])==("linux","amd64"),"镜像平台错误 "+ref)
        if ref.startswith("myoj-"):
            require(obj["Config"]["Labels"].get("org.opencontainers.image.revision")==rev,"镜像版本错误 "+ref)
if phase=="stage":
    base.mkdir(parents=True,exist_ok=True)
    lock=(base/".upload.lock").open("a")
    try:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except BlockingIOError:
        sys.exit("另一个导入任务仍在运行，请稍后重试")
if target.exists():
    require(marker.is_file() and marker.read_text()==record,"已存在不同的发布目录，停止")
    verify_images()
    print("ALREADY_STAGED",target)
    sys.exit(0)
require(shutil.disk_usage("/opt").free>4*1024**3,"可用空间不足 4 GiB")
if phase=="check":
    print("READY")
    sys.exit(0)
require(phase=="stage","未知操作")
cache=base/(".partial-"+hashlib.sha256(record.encode()).hexdigest()[:24])
cache.mkdir(exist_ok=True)
for name,digest in hashes.items():
    path=cache/name
    h=hashlib.sha256()
    if path.exists():
        with path.open("rb") as f:
            for block in iter(lambda:f.read(1024**2),b""):
                h.update(block)
    offset=path.stat().st_size if path.exists() else 0
    total=sizes[name]
    if offset>total or (offset==total and h.hexdigest()!=digest):
        path.unlink()
        offset=0
        h=hashlib.sha256()
    print("OFFSET",name,offset,flush=True)
    with path.open("ab") as f:
        while offset<total:
            chunk=sys.stdin.buffer.read(min(total-offset,256*1024))
            require(chunk,"传输中断 "+name+" "+str(offset))
            h.update(chunk)
            f.write(chunk)
            before=offset
            offset+=len(chunk)
            if offset//(8*1024**2)!=before//(8*1024**2):
                print(name,offset//1024**2,"MiB received",file=sys.stderr,flush=True)
    if h.hexdigest()!=digest:
        path.unlink()
        sys.exit("校验失败 "+name+"，已清除该文件的损坏分片")
    print("SHA256_OK",name,file=sys.stderr,flush=True)
with tempfile.TemporaryDirectory(dir=base) as temp:
    d=Path(temp)
    for name in hashes:
        os.link(cache/name,d/name)
    print("EXTRACT_INFRA",file=sys.stderr,flush=True)
    subprocess.run(["tar","-xzf",str(d/"infra.tar.gz"),"-C",temp,"--no-same-owner"],check=True)
    print("DOCKER_LOAD",role,file=sys.stderr,flush=True)
    subprocess.run(["docker","image","load","-i",str(d/(role+".tar.gz"))],check=True,stdin=subprocess.DEVNULL)
    verify_images()
    (d/(role+".tar.gz")).unlink()
    (d/"verified.json").write_text(record)
    d.rename(target)
    shutil.rmtree(cache)
    print("STAGED",target)
'''


def verify(folder):
    rev = (folder/"REVISION").read_text().strip()
    if not re.fullmatch("[a-f0-9]{40}", rev):
        sys.exit("无效的 REVISION")
    subprocess.run(["git", "merge-base", "--is-ancestor", "v1.0.6", rev], cwd=ROOT, check=True)
    files = {"REVISION", "infra.tar.gz", "app.tar.gz", "judge.tar.gz",
             "app.images.yaml", "judge.images.yaml"}
    hashes = {}
    for line in (folder/"SHA256SUMS").read_text().splitlines():
        digest, name = line.split("  ", 1)
        if name not in files or name in hashes:
            sys.exit("异常校验清单")
        hashes[name] = digest
    if set(hashes) != files:
        sys.exit("缺少校验项")
    subprocess.run(["sha256sum", "-c", "SHA256SUMS"], cwd=folder, check=True)
    wanted = set(subprocess.check_output(["git","ls-tree","-r","--name-only",rev,"infra"],
                                         cwd=ROOT,text=True).splitlines())
    with tarfile.open(folder/"infra.tar.gz") as archive:
        for item in archive:
            path = Path(item.name)
            if path.is_absolute() or ".." in path.parts or path.parts[:1] != ("infra",):
                sys.exit("异常 infra 路径")
            if item.isdir():
                continue
            if not item.isfile() or item.name not in wanted:
                sys.exit("异常 infra 文件")
            original = subprocess.check_output(["git","show",rev+":"+item.name],cwd=ROOT)
            if archive.extractfile(item).read() != original:
                sys.exit("配置与提交不匹配")
            wanted.remove(item.name)
    if wanted:
        sys.exit("infra 不完整")
    return rev, hashes


def send(folder, role, phase, rev, hashes):
    names = ["REVISION","infra.tar.gz",role+".images.yaml",role+".tar.gz"]
    refs = (["myoj-api:"+rev[:12], "myoj-web:"+rev[:12], "postgres:18-alpine","redis:7-alpine"]
            if role=="app" else ["myoj-rootfs:"+rev[:12],"myoj-worker:"+rev[:12],"criyle/go-judge:v1.14.1"])
    sizes = {n: (folder/n).stat().st_size for n in names}
    meta = json.dumps([{n:hashes[n] for n in names}, refs, sizes])
    cmd = shlex.join(["sudo","-n","python3","-u","-c",REMOTE,role,rev,phase,meta])
    for attempt in range(1, 4):
        print(f"=== oj-{role} / {phase} / {attempt} ===", flush=True)
        args = ["ssh","-T","-o","StrictHostKeyChecking=yes","-o","ConnectTimeout=12",
                "-o","PreferredAuthentications=publickey","-o","ServerAliveInterval=10",
                "-o","ServerAliveCountMax=3","-o","ControlPath=none","oj-"+role,cmd]
        with subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, bufsize=0) as proc:
            result = ""
            pending = iter(names if phase == "stage" else [])
            if phase == "check":
                proc.stdin.close()
            while True:
                if not select.select([proc.stdout], [], [], 15)[0]:
                    print(f"oj-{role} 等待远端响应，阶段 {phase}", flush=True)
                    continue
                raw = proc.stdout.readline()
                if not raw:
                    break
                line = raw.decode(errors="replace").strip()
                if not line.startswith("OFFSET "):
                    print(line, flush=True)
                    result = line
                    continue
                _, name, value = line.split()
                if name != next(pending, None) or not value.isdigit() or int(value)>sizes[name]:
                    proc.kill()
                    sys.exit("服务器返回的文件或断点异常")
                offset = int(value)
                print(f"{name} 从 {offset:,} / {sizes[name]:,} 字节开始", flush=True)
                try:
                    os.set_blocking(proc.stdin.fileno(), False)
                    last = time.monotonic()
                    with (folder/name).open("rb") as f:
                        f.seek(offset)
                        for block in iter(lambda:f.read(256*1024), b""):
                            view = memoryview(block)
                            while view:
                                if not select.select([], [proc.stdin], [], 15)[1]:
                                    print(f"{name} 等待 SSH 写入，已交给本机 SSH {offset:,} 字节", flush=True)
                                    continue
                                count = proc.stdin.write(view)
                                if count is None:
                                    continue
                                view = view[count:]
                                offset += count
                                if time.monotonic()-last >= 10:
                                    print(f"{name} 本机发送 {offset:,}/{sizes[name]:,} 字节", flush=True)
                                    last = time.monotonic()
                    if name == names[-1]:
                        proc.stdin.close()
                        print("发送结束，等待云端校验和导入", flush=True)
                except BrokenPipeError:
                    break
            proc.stdin.close()
            rc = proc.wait()
            if rc == 0:
                if result.startswith("ALREADY_STAGED "):
                    return True
                if (phase=="check" and result=="READY") or (phase=="stage" and result.startswith("STAGED ")):
                    return False
                sys.exit("远端缺少成功标记")
            if rc != 255 or attempt == 3:
                sys.exit(f"oj-{role} {phase} 失败，SSH 退出码 {rc}")
            print("SSH 连接中断，稍后重新连接并读取远端断点", flush=True)
            time.sleep(4*attempt)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle",type=Path)
    parser.add_argument("--upload",action="store_true")
    args=parser.parse_args()
    rev,hashes=verify(args.bundle)
    print("BUNDLE_OK",rev,flush=True)
    if args.upload:
        done={r:send(args.bundle,r,"check",rev,hashes) for r in ROLES}
        for role in ROLES:
            if not done[role]:
                send(args.bundle,role,"stage",rev,hashes)
        print("STAGE_PAIR_OK")


if __name__=="__main__":
    main()
