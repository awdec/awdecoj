"""Read-only diagnostics and optional isolated go-judge prefork probes, executed through sudo on oj-judge."""
from datetime import datetime
import json
import re
import subprocess
from secrets import token_hex
import sys
import time
from pathlib import Path


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True, errors="replace",
                                   stderr=subprocess.STDOUT, timeout=15)


def clean(log, secrets):
    for value in sorted(secrets, key=len, reverse=True):
        if len(value) >= 6:
            log = log.replace(value, "[redacted]")
    log = re.sub(r'(?i)(?:postgres(?:ql)?|redis)://\S+', '[redacted]', log)
    log = re.sub(r'(?i)(?:auth[-_]?token|password|secret|authorization)["\s:=]+[^,\s]+', '[redacted]', log)
    log = re.sub(r'[a-zA-Z0-9_+=-]{32,}', '[redacted]', log)
    lines = []
    fatal = None
    for line in log.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            event = None
        if isinstance(event, dict):
            if event.get("msg") == "Config loaded":
                continue
            line = " ".join(str(event.get(k, "")) for k in ("level", "msg", "error")).strip()

        line = re.sub(r'[\x00-\x1f\x7f]', '', line)
        if re.search(r"(?i)fatal|panic", line):
            fatal = line
            continue
        if re.search(r'(?i)fatal|error|fail|denied|not permitted|panic|cgroup|read-only|unsupported|not defined|no such|invalid|cannot|unable|permission|unavailable|seccomp|mount|not found|refused|timeout|not reachable', line):
            if line not in lines:
                lines.append(line)
    if fatal:
        lines.append(fatal)
    return '\n'.join(line[:500] for line in lines[-12:]) or "未匹配到启动错误"


def denials(log, profile):
    result = []
    for line in log.splitlines():
        fields = dict(re.findall(r'(\w+)="([^"]*)"', line))
        if fields.get("apparmor") != "DENIED" or fields.get("profile") != profile:
            continue
        summary = fields.get("operation", "?") + " " + fields.get("comm", "?")
        if re.fullmatch(r"[a-zA-Z0-9._?/-]{1,40} [a-zA-Z0-9._?-]{1,16}", summary):
            if profile.startswith(("myoj-prefork-", "myoj-go-judge")):
                for key in ("info", "flags", "fstype", "name", "srcname", "capname"):
                    value = fields.get(key, "")
                    if re.fullmatch(r"[a-zA-Z0-9_.,:/ -]{1,120}", value):
                        summary += f" {key}={value}"
            result.append(summary)
    return list(dict.fromkeys(result))[-6:]


IMAGE = "criyle/go-judge:v1.14.1"
CAPS = ("SYS_ADMIN", "SETUID", "SETGID", "SYS_CHROOT", "KILL")


# Ubuntu 24.04 的 apparmor_parser 4.0.1 在内核 6.8 下会将 MS_NOSUID 与 MS_PRIVATE 拆入互斥 DFA 分支，
# 导致任何 enforce 挂载规则（含裸 mount,）均拒绝 go-judge 只读 bind 重挂载（ro,nosuid,remount,rbind,rprivate）。
# 对齐 Ubuntu 24.04 官方沙箱运行时策略（/etc/apparmor.d/linux-sandbox、crun、runc），使用命名 unconfined 策略显式授权 userns，
# 由非特权容器（cap_drop=ALL + 最小 6 项 capability）、私有 cgroupns、internal 断网及 go-judge 内置 userns/pivot_root/seccomp 承担隔离。
PROFILE = r"""
#include <tunables/global>
profile PROFILE_NAME flags=(unconfined) {
}
"""


def render_profile(name):
    policy = PROFILE.replace("PROFILE_NAME", name)
    if Path("/etc/apparmor.d/abi/4.0").is_file():
        policy = "\nabi <abi/4.0>," + policy.replace("{\n}", "{\n  userns,\n}")
    return "# Managed by myoj" + policy


def parser(action, policy):
    subprocess.run(["apparmor_parser", "-K", action], input=policy, text=True, check=True, timeout=15)


def profile_probe(original):
    name = "myoj-prefork-" + token_hex(6)
    policy = render_profile(name)
    print("临时 AppArmor 策略", name, flush=True)
    parser("-a", policy)
    try:
        probe(original, True, name)
    finally:
        parser("-R", policy)
    print("临时策略已卸载")
    return name


def probe(original, extra, profile=None):
    print("=== prefork", profile or ("SETFCAP" if extra else "baseline"), "===", flush=True)
    caps = CAPS + (("SETFCAP",) if extra else ())
    # 只继承三个只读挂载，禁止继承生产参数、网络和鉴权令牌。
    cid = docker("create", "--pull=never", "--network", "none", "--cgroupns=private",
                 "--volumes-from", original + ":ro", "--cap-drop", "ALL",
                 *(arg for cap in caps for arg in ("--cap-add", cap)),
                 "--security-opt", "seccomp=unconfined", "--security-opt", "writable-cgroups=true",
                 *(("--security-opt", "systempaths=unconfined", "--security-opt", "apparmor=" + profile)
                   if profile else ()),
                 IMAGE, "-no-fallback", "-pre-fork=1", "-http-addr=127.0.0.1:5050",
                 "-mount-conf=/etc/go-judge/mount.prod.yaml").splitlines()[-1]
    if not re.fullmatch("[a-f0-9]{64}", cid):
        raise SystemExit("探测容器标识异常")
    try:
        docker("start", cid)
        if profile and docker("inspect", "-f", "{{.AppArmorProfile}}", cid).strip() != profile:
            raise SystemExit("探测容器未使用指定 AppArmor 策略，停止")
        for _ in range(10):
            state = docker("inspect", "-f", "{{.State.Status}}", cid).strip()
            if state != "running":
                break
            time.sleep(0.5)
        if profile:
            state = docker("inspect", "-f", "{{.State.Status}}", cid).strip()
        print("state", state)
        print(clean(docker("logs", "--tail", "40", cid), []))
    finally:
        docker("rm", "-f", "-v", cid)


def compare(info, use_profile=False):
    host = info["HostConfig"]
    mounts = info["Mounts"]
    expected = {"/judge-rootfs", "/etc/go-judge/mount.prod.yaml", "/etc/go-judge/containerPasswd.txt"}
    if (info["State"]["Status"] not in ("exited", "restarting")
            or info["Image"] != docker("image", "inspect", "-f", "{{.Id}}", IMAGE).strip()
            or host["Privileged"] or host.get("CgroupnsMode") != "private"
            or info.get("AppArmorProfile") != "docker-default"
            or {c.removeprefix("CAP_") for c in host["CapDrop"] or []} != {"ALL"}
            or {c.removeprefix("CAP_") for c in host["CapAdd"] or []} != set(CAPS)
            or {o.replace(":", "=") for o in host.get("SecurityOpt") or []}
            != {"seccomp=unconfined", "writable-cgroups=true"}
            or len(mounts) != 3 or any(m["RW"] for m in mounts)
            or {m["Destination"] for m in mounts} != expected):
        raise SystemExit("当前状态或配置与预期不符，跳过对照探测")
    if use_profile:
        return profile_probe(info["Id"])
    for extra in (False, True):
        probe(info["Id"], extra)


def main():
    if sys.argv[1:] == ["--print-profile"]:
        sys.stdout.write(render_profile("myoj-go-judge"))
        return
    cid = docker("ps", "-aq", "--filter", "label=com.docker.compose.project=modern-oj-judge",
                 "--filter", "label=com.docker.compose.service=go-judge").split()
    if len(cid) != 1:
        raise SystemExit("无法唯一定位 go-judge 容器")
    info = json.loads(docker("inspect", cid[0]))[0]
    state, host = info["State"], info["HostConfig"]
    print("go-judge", state["Status"], "exit", state["ExitCode"], "OOM", state["OOMKilled"],
          "restarts", info["RestartCount"], "privileged", host["Privileged"],
          "cgroupns", host.get("CgroupnsMode"), "AppArmor", info.get("AppArmorProfile"))
    print("writable-cgroups requested", any(
        option in ("writable-cgroups", "writable-cgroups=true", "writable-cgroups:true")
        for option in host.get("SecurityOpt") or []))
    print("controllers", Path("/sys/fs/cgroup/cgroup.controllers").read_text().strip())
    print("mounts", [(m["Destination"], m["RW"]) for m in info["Mounts"]])
    secrets = [s.partition("=")[2] for s in info["Args"] if "token=" in s]
    for name in ("judge.env", "cos.env"):
        secrets.extend(s.partition("=")[2].strip().strip("\"'") for s in
                       (Path("/etc/myoj") / name).read_text().splitlines() if "=" in s)
    print(clean(state["Error"]+"\n"+docker("logs", "--tail", "100", cid[0]), secrets))

    profile = info.get("AppArmorProfile")
    if sys.argv[1:] == ["--probe-mount"]:
        profile = compare(info, True)
    elif sys.argv[1:] == ["--probe-prefork"]:
        compare(info)

    if profile:
        try:
            since = int(datetime.fromisoformat(info["Created"][:19] + "+00:00").timestamp())
            kernel = subprocess.check_output(
                ["journalctl", "-k", "--since", "@" + str(since), "-n", "500", "--no-pager", "-o", "cat"],
                timeout=5, text=True, errors="replace", stderr=subprocess.DEVNULL)
            print("AppArmor 同配置拒绝记录（可能含其他容器）", denials(kernel, profile))
        except (OSError, subprocess.SubprocessError, ValueError):
            print("内核日志不可用")


if __name__ == "__main__":
    main()
