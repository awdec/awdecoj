import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch

module = importlib.util.spec_from_file_location(
    "cos", Path(__file__).resolve().parents[1]/"scripts/lighthouse-cos.py")
cos = importlib.util.module_from_spec(module)
module.loader.exec_module(cos)


class COSCheck(unittest.TestCase):
    def simulate(self, fail=False, saved=False):
        self.events = []
        def remote(bucket, role, phase, token="", binary=b"", data=b""):
            self.events.append((role, phase))
            if phase == "preflight":
                return b"saved" if saved else b"new"
            if not saved:
                self.assertIn((role * 5).encode(), data)
                self.assertNotIn((("app" if role == "judge" else "judge") * 5).encode(), data)
            if fail and role == "judge" and phase == "probe":
                raise SystemExit(1)

        def build(cmd, **kw):
            Path(cmd[cmd.index("-o")+1]).write_bytes(b"probe")

        with patch.object(cos, "remote", remote), patch.object(cos.subprocess, "run", build), \
                patch.object(cos.sys, "argv", ["cos", "--bucket", "demo-1234567890"]), \
                patch.object(cos.getpass, "getpass", side_effect=[] if saved else
                             ["app"*5, "a"*16, "judge"*5, "b"*16]):
            cos.main()

    def test_save(self):
        self.simulate()
        self.assertEqual(self.events[-2:], [("app","save"),("judge","save")])

    def test_failure(self):
        with self.assertRaises(SystemExit):
            self.simulate(fail=True)
        self.assertNotIn("save", [phase for _,phase in self.events])

    def test_reuse(self):
        self.simulate(saved=True)

    def test_ssh(self):
        compile(cos.REMOTE, "remote", "exec")
        with patch.object(cos.subprocess, "run") as run:
            run.return_value.returncode = 0
            cos.remote("demo-1234567890", "app", "probe", "test", b"example", b"private-value")
            self.assertNotIn("private-value", str(run.call_args.args))
            self.assertEqual(run.call_args.kwargs["input"], b"exampleprivate-value")
