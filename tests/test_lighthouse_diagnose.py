import json
import runpy
import unittest
from unittest.mock import Mock, patch

diag = runpy.run_path("scripts/lighthouse-diagnose.py")


class DiagnoseTests(unittest.TestCase):
    def test_latest_failure(self):
        lines = [json.dumps({"msg": "Config loaded", "config": "private"})]
        lines.append(json.dumps({"level": "fatal", "error": "mount denied token123", "stacktrace": "private"}))
        lines.extend("mount " + str(i) for i in range(15))
        output = diag["clean"]("\n".join(lines), ["token123"])
        self.assertIn("mount denied [redacted]", output)
        self.assertNotIn("private", output)
        self.assertNotIn("token123", output)

    def test_probe_comparison(self):
        probe = diag["probe"]
        docker = Mock(side_effect=["a"*64, "started", "exited", "prefork failed", "removed"])
        with patch.dict(probe.__globals__, docker=docker):
            probe("original", False)
        args = docker.call_args_list[0].args
        self.assertIn("original:ro", args)
        self.assertIn("none", args)
        self.assertIn("-no-fallback", args)
        self.assertNotIn("SETFCAP", args)
        self.assertNotIn("--privileged", args)
        self.assertEqual(docker.call_args.args, ("rm", "-f", "-v", "a"*64))

    def test_probe_cleanup_on_error(self):
        probe = diag["probe"]
        docker = Mock(side_effect=["b"*64, RuntimeError("start"), "removed"])
        with patch.dict(probe.__globals__, docker=docker), self.assertRaises(RuntimeError):
            probe("original", True)
        self.assertIn("SETFCAP", docker.call_args_list[0].args)
        self.assertEqual(docker.call_args.args, ("rm", "-f", "-v", "b"*64))

    def test_profile_probe_cleanup(self):
        run = diag["profile_probe"]
        parser, probe = Mock(), Mock(side_effect=RuntimeError("failed"))
        with patch.dict(run.__globals__, parser=parser, probe=probe), self.assertRaises(RuntimeError):
            run("original")
        self.assertEqual([call.args[0] for call in parser.call_args_list], ["-a", "-R"])
        self.assertEqual(parser.call_args_list[0].args[1], parser.call_args_list[1].args[1])
        self.assertIn(probe.call_args.args[2], parser.call_args_list[0].args[1])
        self.assertIn("flags=(unconfined)", parser.call_args_list[0].args[1])
        self.assertTrue(parser.call_args_list[0].args[1].startswith("# Managed by myoj\n"))

    def test_profile_load_failure(self):
        run = diag["profile_probe"]
        parser, probe = Mock(side_effect=RuntimeError("failed")), Mock()
        with patch.dict(run.__globals__, parser=parser, probe=probe), self.assertRaises(RuntimeError):
            run("original")
        parser.assert_called_once()
        probe.assert_not_called()

    def test_profile_not_applied(self):
        probe = diag["probe"]
        docker = Mock(side_effect=["a"*64, "started", "docker-default", "removed"])
        with patch.dict(probe.__globals__, docker=docker), self.assertRaises(SystemExit):
            probe("original", True, "myoj-prefork-test")
        self.assertIn("apparmor=myoj-prefork-test", docker.call_args_list[0].args)
        self.assertIn("systempaths=unconfined", docker.call_args_list[0].args)
        self.assertEqual([call.args[0] for call in docker.call_args_list], ["create", "start", "inspect", "rm"])

    def test_denials(self):
        log = ('apparmor="DENIED" profile="docker-default" operation="mount" comm="go-judge" name="/private"\n'
               'apparmor="DENIED" profile="myoj-go-judge" operation="mount" comm="exe" info="failed flags match" flags="ro, remount"\n'
               'apparmor="DENIED" profile="other" operation="open" comm="other"')
        self.assertEqual(diag["denials"](log, "docker-default"), ["mount go-judge"])
        self.assertEqual(diag["denials"](log, "myoj-go-judge"),
                         ["mount exe info=failed flags match flags=ro, remount"])


if __name__ == "__main__":
    unittest.main()
