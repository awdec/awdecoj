import hashlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location(
    "stage", Path(__file__).resolve().parents[1]/"scripts/lighthouse-stage.py")
stage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stage)


class Stage(unittest.TestCase):
    def test_resume(self):
        with tempfile.TemporaryDirectory() as tmp:
            code = stage.REMOTE.replace('Path("/opt/myoj/releases")', 'Path('+repr(tmp)+')')
            rev = "a"*40
            data = {"REVISION":rev.encode(),"infra.tar.gz":b"infra","app.tar.gz":b"image"}
            hashes = {n:hashlib.sha256(v).hexdigest() for n,v in data.items()}
            sizes = {n:len(v) for n,v in data.items()}
            args = ["-", "app",rev,"stage",json.dumps([hashes,["myoj-api:test"],sizes])]
            def execute():
                env = {}
                try:
                    exec(code,env)
                finally:
                    if "lock" in env:
                        env["lock"].close()

            def output(cmd, **kw):
                if cmd[0]=="ip":
                    return "10.77.0.1/30"
                if cmd[0]=="stat":
                    return "0:600"
                if cmd[1]=="info":
                    return "amd64"
                return json.dumps([{"Architecture":"amd64","Os":"linux","Config":{
                    "Labels":{"org.opencontainers.image.revision":rev}}}])
            with patch.object(stage.sys,"argv",args), patch.object(stage.sys,"stdin") as stdin, \
                    patch.object(subprocess,"check_output",output), patch.object(subprocess,"run") as run:
                stdin.buffer=io.BytesIO(rev.encode()+b"infraima")
                with self.assertRaisesRegex(SystemExit,"传输中断"):
                    execute()
                run.assert_not_called()
                stdin.buffer=io.BytesIO(b"g!")
                with self.assertRaisesRegex(SystemExit,"校验失败"):
                    execute()
                run.assert_not_called()
                stdin.buffer=io.BytesIO(b"image")
                execute()
                self.assertEqual(run.call_count,2)
                with self.assertRaises(SystemExit) as ex:
                    execute()
                self.assertEqual(ex.exception.code,0)
                self.assertEqual(run.call_count,2)

    def test_client_retries_ssh_and_seeks(self):
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            for name in ("REVISION","infra.tar.gz","app.images.yaml","app.tar.gz"):
                (d/name).write_bytes(b"abcdef")
            hashes = {f.name: "a"*64 for f in d.iterdir()}
            # A local child emulates SSH transport and checks exact byte counts.
            shim = """
import sys
if sys.argv[1]=="1":
    print("OFFSET REVISION 0",flush=True)
    assert sys.stdin.buffer.read(3)==b"abc"
    sys.exit(255)
for name in ("REVISION","infra.tar.gz","app.images.yaml","app.tar.gz"):
    n=3 if name=="REVISION" else 0
    print("OFFSET",name,n,flush=True)
    assert sys.stdin.buffer.read(6-n)==b"abcdef"[n:]
import select
assert select.select([sys.stdin],[],[],1)[0] and sys.stdin.buffer.read()==b""
print("STAGED /tmp/test")
"""
            launch = subprocess.Popen
            tries = iter(("1","2"))
            def local(args, **kwargs):
                return launch([stage.sys.executable,"-c",shim,next(tries)], **kwargs)
            with patch.object(subprocess,"Popen",local),patch.object(stage.time,"sleep"):
                self.assertFalse(stage.send(d,"app","stage","a"*40,hashes))
