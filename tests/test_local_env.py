import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import local_env as env


class LocalEnvironment(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.repo = Path(tmp.name) / "myoj"
        self.repo.mkdir()
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.name", "Test")
        self.git("config", "user.email", "test@example.invalid")
        self.commit("v1.0.0", "a")

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.repo, text=True).strip()

    def commit(self, version, schema):
        path = self.repo / "db/migrations"
        path.mkdir(parents=True, exist_ok=True)
        (path / "00001_init.sql").write_text(schema)
        self.git("add", "db")
        self.git("commit", "-q", "--allow-empty", "-m", version)
        self.git("tag", version)

    def snapshot_env(self):
        env.initialize(self.repo)
        local = env.Local(self.repo, "stable")
        deps = patch.object(local, "dependencies")
        deps.start()
        self.addCleanup(deps.stop)

        def database(*args, **kwargs):
            if "pg_dump" in args:
                kwargs["stdout"].write(b"temporary dump")
            else:
                self.assertIn("pg_restore", args)
                self.assertEqual(kwargs["stdin"].read(), b"temporary dump")

        compose = patch.object(local, "compose", side_effect=database)
        compose.start()
        self.addCleanup(compose.stop)
        (local.home / "testsets/sample").write_text("first")
        return local

    def test_rotate_and_restore_snapshots(self):
        local = self.snapshot_env()
        root = local.home / "backups"
        local.backup()
        first = next(root.iterdir())
        local.backup()
        second = max(root.iterdir())
        self.assertTrue((first / "testsets.tar").samefile(second / "testsets.tar"))
        self.assertFalse((first / "db.dump").samefile(second / "db.dump"))
        (local.home / "testsets/sample").write_text("changed")
        local.backup()
        local.backup()
        self.assertFalse(first.exists())
        self.assertEqual(len(list(root.iterdir())), 3)
        a, b, c = sorted(root.iterdir())
        self.assertFalse((a / "testsets.tar").samefile(b / "testsets.tar"))
        self.assertTrue((b / "testsets.tar").samefile(c / "testsets.tar"))
        for snap, expected in zip((a, b, c), ("first", "changed", "changed")):
            subprocess.run(["sha256sum", "-c", "SHA256SUMS"], cwd=snap, check=True)
            data = subprocess.check_output(["tar", "-xOf", snap / "testsets.tar", "testsets/sample"])
            self.assertEqual(data.decode(), expected)

    def test_rotation_skips_unmanaged_and_failed_backups(self):
        local = self.snapshot_env()
        root = local.home / "backups"
        local.backup()
        bad = next(root.iterdir())
        (bad / "db.dump").write_bytes(b"corrupt")
        local.backup()
        extra = max(root.iterdir())
        (extra / "keep").touch()
        link = root / "1000000000000000000"
        link.symlink_to(extra)
        for _ in range(4):
            local.backup()
        self.assertEqual(len(list(root.iterdir())), 6)
        self.assertTrue(link.is_symlink() and (extra / "keep").exists() and bad.exists())
        before = set(root.iterdir())
        with patch.object(local, "run", side_effect=OSError("tar failed")):
            with self.assertRaises(OSError):
                local.backup()
        self.assertEqual(set(root.iterdir()), before)
        with self.assertRaises(ValueError):
            env.Local(self.repo, "dev").backup()

    def test_snapshot_link_fallback_and_invalid_manifest(self):
        local = self.snapshot_env()
        root = local.home / "backups"
        local.backup()
        with patch.object(os, "link", side_effect=OSError("unsupported")):
            local.backup()
        first, second = sorted(root.iterdir())
        self.assertFalse((first / "testsets.tar").samefile(second / "testsets.tar"))
        local.backup()
        before = set(root.iterdir())
        write = local.write_snapshot

        def corrupt(stage):
            write(stage)
            (stage / "testsets.tar").write_bytes(b"damaged")

        with patch.object(local, "write_snapshot", side_effect=corrupt):
            with self.assertRaisesRegex(ValueError, "校验失败"):
                local.backup()
        self.assertEqual(set(root.iterdir()), before)
        for snap in before:
            subprocess.run(["sha256sum", "-c", "SHA256SUMS"], cwd=snap, check=True)

    def test_layout(self):
        env.initialize(self.repo)
        env.initialize(self.repo)
        self.assertEqual(self.git("branch", "--show-current"), "develop")
        stable = self.repo.parent / "myoj-stable"
        self.assertEqual(self.git("-C", str(stable), "rev-parse", "HEAD"), self.git("rev-parse", "v1.0.0"))
        (stable / "unexpected").touch()
        with self.assertRaises(ValueError):
            env.initialize(self.repo)

    def test_isolation(self):
        with patch.dict(os.environ, {"DATABASE_URL": "bad", "REDIS_URL": "bad", "OJ_BASE_URL": "bad"}):
            dev, stable = [env.Local(self.repo, name) for name in ("dev", "stable")]
            self.assertFalse(set(dev.ports.values()) & set(stable.ports.values()))
            for key in ("DATABASE_URL", "REDIS_URL", "OBJSTORE_FILE_ROOT", "WORKER_TESTSET_CACHE_DIR", "JUDGE_URL"):
                self.assertNotEqual(dev.settings[key], stable.settings[key])
                self.assertNotIn("bad", dev.settings[key])
            self.assertEqual(stable.home.stat().st_mode & 0o777, 0o700)
            self.assertEqual(stable.settings, env.Local(self.repo, "stable").settings)
            with self.assertRaises(ValueError):
                stable.reset()
            with self.assertRaises(ValueError):
                env.Local(self.repo, "../stable")

    def test_release(self):
        self.commit("v1.0.1", "a")
        self.commit("v1.1.0", "b")
        env.validate_release(self.repo, "v1.0.1", "v1.0.0", True)
        for invalid in ("main", "--help", "v8.1.0", "v1.1.0"):
            with self.assertRaises(ValueError):
                env.validate_release(self.repo, "v1.0.1", invalid, True)
        with self.assertRaises(ValueError):
            env.validate_release(self.repo, "v1.1.0", "v1.0.0", True)

    def test_symlink(self):
        stable = env.Local(self.repo, "stable")
        (stable.home.parent / "dev").symlink_to(stable.home)
        with self.assertRaises(ValueError):
            env.Local(self.repo, "dev")

    def test_reset_keeps_both_data_sets(self):
        dev, stable = [env.Local(self.repo, name) for name in ("dev", "stable")]
        for local in (dev, stable):
            (local.home / "testsets/marker").write_text(local.name)
        with patch.object(dev, "stop") as stop, patch.object(dev, "compose") as compose:
            with patch.dict(os.environ, {"CONFIRM": "stable"}), self.assertRaises(ValueError):
                dev.reset()
            stop.assert_not_called()
            with patch.dict(os.environ, {"CONFIRM": "dev"}):
                dev.reset()
            compose.assert_called_once_with("down")
        self.assertEqual((stable.home / "testsets/marker").read_text(), "stable")
        archive, = stable.home.parent.glob("dev-before-reset-*")
        self.assertEqual((archive / "testsets/marker").read_text(), "dev")
        self.assertFalse(dev.home.exists())

    def test_release_and_rollback_use_real_worktree(self):
        self.commit("v1.0.1", "a")
        env.initialize(self.repo)
        stable = env.Local(self.repo, "stable")
        with patch.object(stable, "stop"), patch.object(stable, "active", return_value=False), \
             patch.object(stable, "backup") as backup, patch.object(stable, "build"), \
             patch.object(stable, "start"):
            stable.activate("v1.0.0")
            stable.deploy("v1.0.1", False)
            self.assertEqual(stable.version(), "v1.0.1")
            stable.deploy("v1.0.0", True)
            self.assertEqual(stable.version(), "v1.0.0")
            self.assertEqual(backup.call_count, 2)
            backup.side_effect = OSError("backup failed")
            with self.assertRaises(OSError):
                stable.deploy("v1.0.1", False)
            self.assertEqual(stable.version(), "v1.0.0")

    def test_same_version_revision_deploy_preserves_tag(self):
        self.commit("v1.0.1", "a")
        env.initialize(self.repo)
        stable = env.Local(self.repo, "stable")
        with patch.object(stable, "stop"), patch.object(stable, "active", return_value=False), \
             patch.object(stable, "backup"), patch.object(stable, "build") as build, \
             patch.object(stable, "start"):
            stable.activate("v1.0.0")
            stable.deploy("v1.0.1", False)
            tagged = self.git("rev-parse", "v1.0.1")

            def hotfix(name):
                (self.repo / name).write_text(name)
                self.git("add", name)
                self.git("commit", "-q", "-m", name)
                return self.git("rev-parse", "HEAD")

            first = hotfix("first.txt")
            stable.deploy("v1.0.1", False, first)
            self.assertEqual(stable.version(), "v1.0.1")
            self.assertEqual(self.git("-C", str(stable.src), "rev-parse", "HEAD"), first)
            self.assertEqual((stable.home / "release").read_text().strip(), "v1.0.1")
            self.assertEqual((stable.home / "release-revision").read_text().strip(), first)
            self.assertEqual(self.git("rev-parse", "v1.0.1"), tagged)

            second = hotfix("second.txt")
            build.side_effect = OSError("build failed")
            with self.assertRaises(OSError):
                stable.deploy("v1.0.1", False, second)
            self.assertEqual(self.git("-C", str(stable.src), "rev-parse", "HEAD"), first)
            self.assertEqual(stable.version(), "v1.0.1")
            build.side_effect = None
            stable.deploy("v1.0.1", False, second)
            stable.deploy("v1.0.1", True, first)
            self.assertEqual(self.git("-C", str(stable.src), "rev-parse", "HEAD"), first)
            stable.deploy("v1.0.1", True)
            self.assertEqual(self.git("-C", str(stable.src), "rev-parse", "HEAD"), tagged)
            self.assertEqual((stable.home / "release-revision").read_text().strip(), tagged)
            self.assertEqual(self.git("rev-parse", "v1.0.1"), tagged)

            with self.assertRaises(ValueError):
                stable.deploy("v1.0.0", False, first)

    def test_same_version_revision_rejects_schema_and_version_changes(self):
        self.commit("v1.0.1", "a")
        env.initialize(self.repo)
        stable = env.Local(self.repo, "stable")
        with patch.object(stable, "stop"), patch.object(stable, "active", return_value=False), \
             patch.object(stable, "backup"), patch.object(stable, "build"), \
             patch.object(stable, "start"):
            stable.activate("v1.0.0")
            stable.deploy("v1.0.1", False)
            tagged = self.git("rev-parse", "v1.0.1")
            for relative, content in (
                ("db/migrations/00001_init.sql", "changed"),
                ("internal/version/version.go", "package version\n\nvar Version = \"1.0.2\"\n"),
            ):
                with self.subTest(relative=relative):
                    self.git("reset", "--hard", "-q", tagged)
                    path = self.repo / relative
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_text(content)
                    self.git("add", relative)
                    self.git("commit", "-q", "-m", "invalid same-version change")
                    target = self.git("rev-parse", "HEAD")
                    with self.assertRaises(ValueError):
                        stable.deploy("v1.0.1", False, target)
                    self.assertEqual(self.git("-C", str(stable.src), "rev-parse", "HEAD"), tagged)

    @unittest.skipUnless(env.shutil.which("docker"), "Docker Compose 不可用")
    def test_compose(self):
        import json
        (self.repo / "infra").symlink_to(env.ROOT / "infra")
        env.initialize(self.repo)
        for name in env.PORTS:
            local = env.Local(self.repo, name)
            raw = local.run("docker", "compose", "--env-file", "/dev/null", "-p", local.project,
                            "-f", self.repo / "infra/compose.local.yaml", "config", "--format", "json",
                            extra=local.compose_env, stdout=subprocess.PIPE)
            config = json.loads(raw.stdout)
            self.assertEqual(config["name"], local.project)
            for service in ("postgres", "redis"):
                data = config["services"][service]
                self.assertEqual(data["ports"][0]["host_ip"], "127.0.0.1")
                self.assertEqual(int(data["ports"][0]["published"]), local.ports[service])
                self.assertEqual(data["volumes"][0]["source"], str(local.home / service))

    def test_postgres_host_port_and_mount_permissions(self):
        for name in env.PORTS:
            local = env.Local(self.repo, name)
            self.assertNotEqual(local.ports["postgres"], 5432)
            self.assertIn(f":{local.ports['postgres']}/", local.role_settings("app")["DATABASE_URL"])
            mount = local.home / "postgres"
            mount.chmod(0o700)
            with patch.object(local, "compose") as compose:
                local.dependencies()
                compose.assert_called_once_with("up", "-d", "--wait")
            self.assertEqual(mount.stat().st_mode & 0o777, 0o711)
            self.assertEqual(local.home.stat().st_mode & 0o777, 0o700)

    def test_database_commands_use_least_privilege_roles(self):
        for name in env.PORTS:
            local = env.Local(self.repo, name)
            with patch.object(local, "run") as run:
                local.prepare_database()
            calls = run.call_args_list
            self.assertEqual(
                [call.args[0].name for call in calls],
                ["migrate", "migrate", "testset-archive", "admin-bootstrap"],
            )
            self.assertEqual(calls[0].args[1:], ("-init-roles",))
            self.assertEqual(calls[0].kwargs["extra"]["DATABASE_URL"], local.settings["DATABASE_URL"])
            for index, role in ((1, "migrator"), (2, "migrator"), (3, "app")):
                self.assertIn(f"postgres://oj_{role}:", calls[index].kwargs["extra"]["DATABASE_URL"])
            self.assertEqual(calls[3].args[1:], ("-if-pending", "-invites=0"))

    def test_stable_config_prefers_target_checkout(self):
        env.initialize(self.repo)
        stable = env.Local(self.repo, "stable")
        relative = Path("infra/compose.local.yaml")
        dev_config = self.repo / relative
        dev_config.parent.mkdir(parents=True, exist_ok=True)
        dev_config.write_text("dev")
        self.assertEqual(stable.config_file(relative), dev_config)
        target_config = stable.src / relative
        target_config.parent.mkdir(parents=True, exist_ok=True)
        target_config.write_text("stable")
        self.assertEqual(stable.config_file(relative), target_config)
        dev = env.Local(self.repo, "dev")
        self.assertEqual(dev.config_file(relative), dev_config)

    def test_judge_scopes_are_independent(self):
        for name in env.PORTS:
            local = env.Local(self.repo, name)
            with patch.object(local, "launch") as launch, patch.object(local, "wait"):
                local.start_judge()
            args = launch.call_args
            self.assertIn(f"-cgroup-prefix=myoj-{name}-judge", args.args)
            self.assertEqual(args.kwargs["settings"]["JUDGE_ADDR"], local.addr("judge"))

    def test_temporary_quota_only_during_dev_verification(self):
        dev = env.Local(self.repo, "dev")
        path = dev.home / "config/api.env"
        path.write_text("SUBMIT_DAILY_QUOTA=200\n")
        for failure in (None, KeyboardInterrupt, RuntimeError):
            with patch.object(dev, "run") as run, patch.object(dev, "wait"), \
                 patch.object(dev, "active", return_value=True):
                def verify():
                    with dev.verification_api():
                        if failure:
                            raise failure()
                if failure:
                    with self.assertRaises(failure):
                        verify()
                else:
                    verify()
                launches = [c.args for c in run.call_args_list if c.args[0] == "systemd-run"]
                self.assertEqual(len(launches), 2)
                self.assertIn("SUBMIT_DAILY_QUOTA=0", launches[0])
                self.assertNotIn("SUBMIT_DAILY_QUOTA=0", launches[1])
                for args in launches:
                    self.assertIn("myoj-dev-api.service", args)
                    self.assertIn("--property=EnvironmentFile=" + str(path), args)
                self.assertEqual(path.read_text(), "SUBMIT_DAILY_QUOTA=200\n")
        stable = env.Local(self.repo, "stable")
        with patch.object(stable, "run") as run, self.assertRaises(ValueError):
            with stable.verification_api():
                self.fail()
        run.assert_not_called()

    def test_verification_never_sleeps_through_daily_quota(self):
        import runpy
        from unittest.mock import Mock
        from urllib.error import HTTPError
        for name in ("verify-judge", "verify-concurrency"):
            retry = runpy.run_path(str(env.ROOT / ("scripts/" + name + ".py")))["open_with_retry"]
            def limited(seconds):
                return HTTPError("http://localhost", 429, "limited", {"Retry-After": str(seconds)}, None)
            opener = Mock()
            with patch("time.sleep") as sleep:
                opener.open.side_effect = [limited(7200)]
                with self.assertRaisesRegex(RuntimeError, "7200"):
                    retry(opener, "test")
                sleep.assert_not_called()
                opener.open.side_effect = [limited(3), "ok"]
                self.assertEqual(retry(opener, "test"), "ok")
                sleep.assert_called_once_with(3)

    def test_visibility_regression_uses_only_dev_database(self):
        dev = env.Local(self.repo, "dev")
        with patch.object(dev, "run") as run, patch.object(dev, "active", return_value=True), \
             patch.object(dev, "wait"):
            dev.dispatch("verify")
        checks = [call for call in run.call_args_list if call.args[:2] == ("go", "test")]
        self.assertEqual(len(checks), 1)
        self.assertIn("^(TestPostgresProblemHiddenAtWrite|TestPostgresListProblemsTagIntersection|TestBackupObjectSyncRestoreAndCrossMediaReconcile)$", checks[0].args)
        self.assertIn("./apps/api/cmd/backup-tool", checks[0].args)
        self.assertEqual(checks[0].kwargs["extra"]["REQUIRE_DB_TESTS"], "1")
        self.assertTrue(checks[0].kwargs["extra"]["TEST_DATABASE_URL"] == dev.settings["DATABASE_URL"])
        stable = env.Local(self.repo, "stable")
        with patch.object(stable, "run") as run, self.assertRaises(ValueError):
            stable.dispatch("verify")
        run.assert_not_called()

    def test_dev_prune_rejects_stable_and_in_flight_and_cleans_orphans(self):
        stable = env.Local(self.repo, "stable")
        with patch.object(stable, "run") as run, self.assertRaises(ValueError):
            stable.dispatch("prune")
        run.assert_not_called()

        dev = env.Local(self.repo, "dev")
        with patch.object(dev, "dependencies"), patch.object(dev, "psql", return_value="2\n"):
            with self.assertRaisesRegex(ValueError, "2 条在途提交"):
                dev.prune()

        keep_zip = dev.home / "testsets/testsets/tid-keep/archive.zip"
        orphan_zip = dev.home / "testsets/uploads/testsets/tid-old/archive.zip"
        keep_case_in = dev.home / "testsets/testsets/tid-keep/cases/0001.in"
        keep_case_out = dev.home / "testsets/testsets/tid-keep/cases/0001.out"
        orphan_case = dev.home / "testsets/uploads/testsets/tid-old/cases/0001.in"
        keep_img = dev.home / "testsets/statement-images/keep.png"
        orphan_img = dev.home / "testsets/statement-images/old.png"
        for f in (keep_zip, orphan_zip, keep_case_in, keep_case_out, orphan_case, keep_img, orphan_img):
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_bytes(b"data")
        keep_cache = dev.home / "cache/tid-keep-deadbeef"
        orphan_cache = dev.home / "cache/tid-old-deadbeef"
        keep_cache.mkdir(parents=True, exist_ok=True)
        orphan_cache.mkdir(parents=True, exist_ok=True)

        sql_outputs = [
            "0\n",
            "54,757,829,79\n",
            "",
            "",
            # 保留清单：归档 + manifest 测试点对象键（回归：prune 不得删除 cases）
            "testsets/tid-keep/archive.zip\n"
            "testsets/tid-keep/cases/0001.in\n"
            "testsets/tid-keep/cases/0001.out\n",
            "tid-keep\n",
            "![fig](/api/v1/statement-images/keep.png)\n",
            "9,99,114,1\n",
        ]
        with patch.object(dev, "dependencies"), patch.object(
            dev, "psql", side_effect=sql_outputs
        ) as psql_mock:
            dev.prune()

        # 保留清单查询必须读取 test_case_manifests，否则 cases 会被误删
        queries = [call.args[0] for call in psql_mock.call_args_list]
        self.assertTrue(any("test_case_manifests" in q for q in queries))
        self.assertIn("^(u|r0|r1|g4|s1|h4|f0|e2e|setter)_[a-z0-9]+$", env.PRUNE_DEV_SQL)

        self.assertTrue(keep_zip.is_file())
        self.assertFalse(orphan_zip.exists())
        self.assertTrue(keep_case_in.is_file())
        self.assertTrue(keep_case_out.is_file())
        self.assertFalse(orphan_case.exists())
        self.assertTrue(keep_img.is_file())
        self.assertFalse(orphan_img.exists())
        self.assertTrue(keep_cache.is_dir())
        self.assertFalse(orphan_cache.exists())

class RejudgePreparation(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import runpy
        cls.script = runpy.run_path(str(env.ROOT / "scripts/verify-rejudge-priority.py"))

    def test_only_dev_prepares(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "myoj"
            repo.mkdir()
            dev = env.Local(repo, "dev")
            with patch.object(dev, "run") as run, patch.object(dev, "active", return_value=True), \
                 patch.object(dev, "wait"):
                dev.dispatch("verify")
            settings = run.call_args.kwargs["extra"]
            self.assertEqual(settings["OJ_PREPARE_REJUDGE"], "1")
            self.assertEqual(settings["OJ_BASE_URL"], "http://127.0.0.1:8080")
            self.assertNotIn("OJ_PREPARE_REJUDGE", env.clean_env())

    def test_counts_finished_once_and_reserves_baseline(self):
        missing = self.script["missing_submissions"]
        pages = [
            {"items": [{"id": i, "status": "FINISHED"} for i in range(26)], "totalPages": 2},
            {"items": [{"id": i, "status": status} for i, status in enumerate(
                ["FINISHED", "CANCELLED", "RUNNING", "PENDING"])], "totalPages": 2},
        ]
        seen = []

        def fetch(page):
            seen.append(page)
            return pages[page - 1]

        self.assertEqual(missing(fetch, 100), 73)
        self.assertEqual(seen, [1, 2])
        self.assertEqual(missing(fetch, 27), 0)
        self.assertEqual(missing(fetch, 10), 0)
        self.assertEqual(missing(lambda _: {"items": [], "totalPages": 0}, 100), 99)

    def test_reject_unexpected_target_before_writes(self):
        prepare = self.script["prepare_dev_batch"]
        with self.assertRaises(ValueError):
            prepare(None, 2, 100, "http://127.0.0.1:8080")
        with self.assertRaises(ValueError):
            prepare(None, 1, 100, "https://example.invalid")
