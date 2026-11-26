#!/usr/bin/env python3
"""Red-team regression suite for Modern OJ go-judge sandbox and production judge compose."""

from __future__ import annotations

import json
import os
import pathlib
import sys
import urllib.error
import urllib.request

JUDGE_URL = os.environ.get("JUDGE_URL", "http://127.0.0.1:5050").rstrip("/")
ROOT = pathlib.Path(__file__).resolve().parent.parent


def http_json(url: str, payload: dict | None = None) -> dict | list:
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    headers = {"Content-Type": "application/json"} if payload is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data else "GET")
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


def run_cmd(cmd: dict) -> dict:
    res = http_json(f"{JUDGE_URL}/run", {"cmd": [cmd]})
    assert isinstance(res, list) and len(res) == 1, f"unexpected response: {res}"
    return res[0]


def verify_prod_compose() -> None:
    compose_path = ROOT / "infra" / "compose.prod.judge.yaml"
    text = compose_path.read_text(encoding="utf-8")
    required_snippets = [
        "internal: true",
        "cap_drop:",
        "- ALL",
        "cgroup: private",
        "WORKER_DATABASE_URL",
        "JUDGE_URL: http://go-judge:5050",
        "-auth-token=${JUDGE_TOKEN:?JUDGE_TOKEN is required}",
    ]
    for snippet in required_snippets:
        assert snippet in text, f"missing {snippet!r} in {compose_path}"
    for forbidden in ['"5050:5050"', "\n    ports:", "privileged: true"]:
        assert forbidden not in text, f"forbidden {forbidden!r} found in {compose_path}"
    print("PASS prod_compose_hardening: internal=true, no host ports, auth-token required, cap_drop=ALL, cgroup=private")


def verify_judge_config() -> None:
    cfg = http_json(f"{JUDGE_URL}/config")
    assert cfg.get("fixSymlinkEscape") is True, f"fixSymlinkEscape must be enabled: {cfg}"
    rc = cfg.get("runnerConfig", {})
    assert rc.get("seccomp") is True, f"seccomp must be enabled: {rc}"
    assert rc.get("cgroupType") == 2, f"cgroup v2 required: {rc}"
    controllers = rc.get("cgroupControllers", [])
    assert "memory" in controllers and "pids" in controllers, f"missing cgroup controllers: {controllers}"
    assert rc.get("memorySwapLimitEnabled") is True, f"memorySwapLimitEnabled required: {rc}"
    print(f"PASS judge_config: cgroup=v{rc.get('cgroupType')} controllers={controllers} seccomp=True fixSymlinkEscape=True")


def verify_network_egress_disabled() -> None:
    res = run_cmd(
        {
            "args": [
                "/usr/bin/python3",
                "-c",
                (
                    "import socket\n"
                    "for t in [('1.1.1.1', 80), ('169.254.169.254', 80), ('127.0.0.1', 5432)]:\n"
                    "    s = socket.socket(); s.settimeout(1.0)\n"
                    "    try:\n"
                    "        s.connect(t)\n"
                    "        raise AssertionError(f'connected to {t}')\n"
                    "    except OSError as e:\n"
                    "        print('BLOCKED', t, e.errno)\n"
                    "    finally:\n"
                    "        s.close()\n"
                ),
            ],
            "env": ["PATH=/usr/bin:/bin", "HOME=/w"],
            "files": [{"content": ""}, {"name": "stdout", "max": 4096}, {"name": "stderr", "max": 4096}],
            "cpuLimit": 1_500_000_000,
            "clockLimit": 2_000_000_000,
            "memoryLimit": 64 << 20,
            "procLimit": 8,
        }
    )
    stdout = res.get("files", {}).get("stdout", "")
    assert res.get("status") == "Accepted", f"network check status: {res}"
    assert stdout.count("BLOCKED ") == 3, f"expected 3 blocked targets, got {stdout!r}"
    print("PASS network_egress_disabled: external, metadata, and loopback DB sockets blocked (ENETUNREACH)")


def verify_memory_bomb() -> None:
    res = run_cmd(
        {
            "args": ["/usr/bin/python3", "-c", "a=bytearray(128<<20)\nfor i in range(0,len(a),4096): a[i]=1\n"],
            "env": ["PATH=/usr/bin:/bin", "HOME=/w"],
            "files": [{"content": ""}, {"name": "stdout", "max": 4096}, {"name": "stderr", "max": 4096}],
            "cpuLimit": 2_000_000_000,
            "clockLimit": 3_000_000_000,
            "memoryLimit": 32 << 20,
            "procLimit": 8,
        }
    )
    assert res.get("status") == "Memory Limit Exceeded", f"expected MLE, got {res}"
    print(f"PASS cgroup_v2_memory_bomb: stopped with {res.get('status')} (memory={res.get('memory')} bytes)")


def verify_fork_bomb() -> None:
    res = run_cmd(
        {
            "args": [
                "/usr/bin/python3",
                "-c",
                (
                    "import os, time\n"
                    "n = 0\n"
                    "try:\n"
                    "    for _ in range(32):\n"
                    "        pid = os.fork()\n"
                    "        if pid == 0:\n"
                    "            time.sleep(2); os._exit(0)\n"
                    "        n += 1\n"
                    "except OSError as e:\n"
                    "    print('BOUNDED', n, e.errno)\n"
                ),
            ],
            "env": ["PATH=/usr/bin:/bin", "HOME=/w"],
            "files": [{"content": ""}, {"name": "stdout", "max": 4096}, {"name": "stderr", "max": 4096}],
            "cpuLimit": 1_500_000_000,
            "clockLimit": 2_000_000_000,
            "memoryLimit": 64 << 20,
            "procLimit": 4,
        }
    )
    stdout = res.get("files", {}).get("stdout", "")
    assert "BOUNDED " in stdout and res.get("procPeak", 99) <= 4, f"fork bomb not bounded: {res}"
    print(f"PASS cgroup_v2_fork_bomb: procLimit=4 bounded children (procPeak={res.get('procPeak')})")


def verify_fd_bomb() -> None:
    res = run_cmd(
        {
            "args": [
                "/usr/bin/python3",
                "-c",
                (
                    "import os, resource\n"
                    "soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)\n"
                    "fds = []\n"
                    "try:\n"
                    "    for _ in range(2000):\n"
                    "        fds.append(os.open('/dev/null', os.O_RDONLY))\n"
                    "    raise AssertionError('fd open unexpectedly unbounded')\n"
                    "except OSError as e:\n"
                    "    print('FD_BOUNDED', soft, hard, len(fds), e.errno)\n"
                ),
            ],
            "env": ["PATH=/usr/bin:/bin", "HOME=/w"],
            "files": [{"content": ""}, {"name": "stdout", "max": 4096}, {"name": "stderr", "max": 4096}],
            "cpuLimit": 1_500_000_000,
            "clockLimit": 2_000_000_000,
            "memoryLimit": 64 << 20,
            "procLimit": 8,
        }
    )
    stdout = res.get("files", {}).get("stdout", "")
    assert "FD_BOUNDED 256 256 " in stdout, f"unexpected FD limit output: {res}"
    print(f"PASS fd_limit_bomb: {stdout.strip()}")


def verify_symlink_escape() -> None:
    res = run_cmd(
        {
            "args": [
                "/usr/bin/python3",
                "-c",
                (
                    "import os\n"
                    "os.symlink('/etc/passwd', 'leak.txt')\n"
                    "os.symlink('/etc/shadow', 'shadow.txt')\n"
                    "print('PASSWD_LINES', len(open('/etc/passwd').read().splitlines()))\n"
                    "for p in ['shadow.txt', '/etc/shadow', '/proc/1/environ', '/var/run/docker.sock', '/home/awdec/myoj']:\n"
                    "    try:\n"
                    "        open(p).read(8)\n"
                    "        raise AssertionError(f'unexpected read {p}')\n"
                    "    except OSError as e:\n"
                    "        print('DENIED', p, e.errno)\n"
                ),
            ],
            "env": ["PATH=/usr/bin:/bin", "HOME=/w"],
            "files": [{"content": ""}, {"name": "stdout", "max": 4096}, {"name": "stderr", "max": 4096}],
            "cpuLimit": 1_500_000_000,
            "clockLimit": 2_000_000_000,
            "memoryLimit": 64 << 20,
            "procLimit": 8,
            "copyOut": ["leak.txt?"],
        }
    )
    files = res.get("files", {})
    stdout = files.get("stdout", "")
    assert "PASSWD_LINES 2" in stdout, f"expected synthetic /etc/passwd: {stdout!r}"
    assert stdout.count("DENIED ") == 5, f"expected 5 denied host paths: {stdout!r}"
    assert not files.get("leak.txt"), f"symlink leak unexpectedly returned: {files}"
    print("PASS symlink_escape_blocked: symlink copyOut prevented and host secrets isolated")


def main() -> int:
    try:
        verify_prod_compose()
        verify_judge_config()
        verify_network_egress_disabled()
        verify_memory_bomb()
        verify_fork_bomb()
        verify_fd_bomb()
        verify_symlink_escape()
    except (AssertionError, urllib.error.URLError, KeyError, json.JSONDecodeError) as exc:
        print(f"SANDBOX_REDTEAM_FAIL: {exc}", file=sys.stderr)
        return 1
    print("SANDBOX_REDTEAM_PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
