"""Verify a private bank locally. --apply uploads it to oj-app and initializes an empty DB."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shlex
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
REV = "c0201f07e6f3fab2b415e20e327bfb877a11eade"

REMOTE = r'''
import fcntl
meta=json.loads(sys.argv[1])
os.umask(0o077)
lock=(CONF/".data.lock").open("a")
fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
folder=Path("/opt/myoj/releases/c0201f07e6f3-c7f56c92941d")
validate_node(folder,"app",meta["rev"])
cmd=compose(folder,"app")
check_bindings(json.loads(run(*cmd,"config","--format","json")))
sql=[*cmd,"exec","-T","postgres","psql","-X","-U","postgres","-d","modern_oj","-Atqc"]
require(run(*sql,"select count(*) from pg_tables where schemaname='public'")=="0",
        "业务库已有表，取消导入，请核对上次结果")
base=Path("/opt/myoj")/(".bank-"+meta["bank.zip"][1])
base.mkdir(mode=0o700,exist_ok=True)
require(not base.is_symlink() and run("stat","-c","%u:%a",base)=="0:700","暂存目录异常")
for name in ("importer","bank.zip"):
    total,digest=meta[name]
    path=base/name
    require(not path.is_symlink(),"暂存文件异常")
    offset=path.stat().st_size if path.exists() else 0
    require(offset<=total,"暂存大小异常")
    print("OFFSET",name,offset)
    with path.open("ab") as out:
        while offset<total:
            block=sys.stdin.buffer.read(min(262144,total-offset))
            require(block,"连接中断，可重跑")
            out.write(block)
            offset+=len(block)
            if offset%(16*1024*1024)==0:
                print(name,offset//1048576,"MiB received")
    h=hashlib.sha256()
    with path.open("rb") as src:
        for chunk in iter(lambda:src.read(1048576),b""):
            h.update(chunk)
    if h.hexdigest()!=digest:
        path.unlink()
        sys.exit("SHA256 不匹配，已丢弃损坏的暂存文件，可重新执行")
    print("SHA256_OK",name)
    os.chown(path,65532,65532)
    path.chmod(0o500 if name=="importer" else 0o400)

result=subprocess.run([*cmd,"run","--rm","--no-deps","--pull","never","-T",
    "-v",str(base/"bank.zip")+":/bank.zip:ro","-v",str(base/"importer")+":/importer:ro",
    "--entrypoint","/importer","migrate","--cloud-import","/bank.zip"],stdin=subprocess.DEVNULL)
require(result.returncode==0,"导入未确认成功，保留暂存文件")
(base/"bank.zip").unlink()
(base/"importer").unlink()
base.rmdir()
print("IMPORT_STAGE_CLEAN")
'''


def metadata(path):
    digest = hashlib.sha256()
    with path.open("rb") as src:
        for chunk in iter(lambda: src.read(1048576), b""):
            digest.update(chunk)
    return path.stat().st_size, digest.hexdigest()


def transfer(command, paths):
    with subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, bufsize=0) as proc:
        pending = iter(paths)
        success = False
        for line in proc.stdout:
            text = line.decode(errors="replace").strip()
            if not text.startswith("OFFSET "):
                print(text, flush=True)
                success = text == "IMPORT_STAGE_CLEAN"
                continue
            _, name, value = text.split()
            if name != next(pending, None) or not value.isdigit() or int(value)>paths[name].stat().st_size:
                proc.kill()
                raise SystemExit("无效的续传响应")
            print(name, "从", value, "字节续传", flush=True)
            with paths[name].open("rb") as src:
                src.seek(int(value))
                for chunk in iter(lambda: src.read(262144), b""):
                    view = memoryview(chunk)
                    while view:
                        view = view[proc.stdin.write(view):]
            if name == "bank.zip":
                proc.stdin.close()
        if proc.wait() or not success:
            raise SystemExit("导入未确认完成，请检查上方输出")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bank", type=Path)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if not args.bank.is_file() or args.bank.stat().st_mode & 0o077:
        raise SystemExit("请指定仅自己可读的 bank.zip")
    with tempfile.TemporaryDirectory() as tmp:
        binary = Path(tmp)/"importer"
        subprocess.run(["git","diff","--quiet",REV,"--","db/migrations","internal/objstore"],
                       cwd=ROOT, check=True)
        subprocess.run(["go","build","-ldflags=-s -w","-o",binary,"./scripts/lighthousebank"],
                       cwd=ROOT, env=dict(os.environ, CGO_ENABLED="0", GOOS="linux", GOARCH="amd64"),check=True)
        subprocess.run([binary,"--verify",args.bank],check=True)
        if not args.apply:
            return
        paths = {"importer":binary,"bank.zip":args.bank}
        meta = {name:metadata(p) for name,p in paths.items()}
        meta["rev"] = REV
        common=(ROOT/"scripts/lighthouse-data.py").read_text().split("def remote():",1)[0]
        cmd=shlex.join(["sudo","-n","python3","-u","-c",common+REMOTE,json.dumps(meta)])
        try:
            transfer(["ssh","-T","-o","StrictHostKeyChecking=yes","-o","BatchMode=yes",
                      "-o","ConnectTimeout=12","-o","ServerAliveInterval=10","-o","ServerAliveCountMax=3",
                      "oj-app",cmd],paths)
        except BrokenPipeError:
            raise SystemExit("上传中断，可用相同命令续传") from None


if __name__=="__main__":
    main()
