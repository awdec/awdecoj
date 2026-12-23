import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location(
    "data", Path(__file__).resolve().parents[1]/"scripts/lighthouse-data.py")
data = importlib.util.module_from_spec(spec)
spec.loader.exec_module(data)


class DataSetup(unittest.TestCase):
    def test_isolation(self):
        app, init, shared = data.make_app()
        judge = data.make_judge(shared)
        for key in ("OJ_APP_PASSWORD", "OJ_MIGRATOR_PASSWORD", "ADMIN_DATABASE_URL"):
            self.assertNotIn(init[key], str(judge))
        self.assertNotIn(app["POSTGRES_PASSWORD"], str(judge))
        self.assertIn(init["OJ_WORKER_PASSWORD"], judge["WORKER_DATABASE_URL"])
        self.assertNotIn(judge["JUDGE_TOKEN"], str(app))
        self.assertEqual(len(shared), 2)

    def test_no_overwrite(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d)/"config"
            data.once(f, "first")
            data.once(f, "first")
            with self.assertRaises(SystemExit):
                data.once(f, "different")
            self.assertEqual(f.read_text(), "first")
            self.assertEqual(f.stat().st_mode & 0o777, 0o600)

    def test_compose(self):
        app, _, shared = data.make_app()
        with tempfile.TemporaryDirectory() as d:
            folder = Path(d)
            cos = {f"OBJSTORE_S3_{k}":"dummy" for k in (
                "ENDPOINT","REGION","BUCKET","ACCESS_KEY_ID","SECRET_ACCESS_KEY")}
            data.once(folder/"cos.env", data.envtext(cos))
            data.once(folder/"cloud.yaml", data.OVERLAY)
            for role, values in [("app",app),("judge",data.make_judge(shared))]:
                data.once(folder/(role+".env"), data.envtext(values))
                file = folder/(role+".images.yaml")
                data.once(file, "services: {}\n")
                with patch.object(data,"CONF",folder):
                    cfg=json.loads(data.run(*data.compose(data.ROOT,role,images=file),"config","--format","json"))
                if role=="app":
                    data.check_bindings(cfg)
                    self.assertIn("cos_access",cfg["services"]["migrate"]["networks"])
                    cfg["services"]["redis"]["ports"][0]["host_ip"]="0.0.0.0"
                    with self.assertRaises(SystemExit):
                        data.check_bindings(cfg)
                else:
                    self.assertNotIn("ports", cfg["services"]["go-judge"])

    def test_init_retry(self):
        with tempfile.TemporaryDirectory() as d:
            folder = Path(d)
            calls = []
            roles = 0

            def fake(*args):
                nonlocal roles
                calls.append(args)
                if "config" in args:
                    return json.dumps({"services":{
                        name: {"ports":[{"host_ip":data.IP, "target":p, "published":str(p)}]}
                        for name,p in (("postgres",5432),("redis",6379))}})
                if "port" in args:
                    return data.IP+":"+args[-1]
                if "psql" in args:
                    return str(roles) if "pg_roles" in args[-1] else "0"
                if "-init-roles" in args:
                    roles=3
                    return ""
                if "up" in args:
                    self.assertEqual(args[-2:], ("postgres","redis"))
                    self.assertIn("--no-build",args)
                    self.assertIn("--no-recreate",args)
                return ""

            with patch.object(data,"CONF",folder), patch.object(data,"run",fake), \
                    patch.object(data.tempfile,"NamedTemporaryFile",side_effect=self.temp_in(folder)):
                original=data.initialize(folder)
                self.assertEqual(data.initialize(folder), original)
                self.assertEqual(sum("-init-roles" in args for args in calls),1)
                self.assertNotIn(original["worker"],(folder/"app.env").read_text())

    @staticmethod
    def temp_in(folder):
        original=tempfile.NamedTemporaryFile
        def factory(**kwargs):
            kwargs["dir"]=folder
            return original(**kwargs)
        return factory
