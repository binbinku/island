"""Start or stop this checkout's local game services on macOS."""

import http.client
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import time
from typing import NamedTuple


ROOT = Path(__file__).resolve().parents[1]
LOCAL_BIN = rf"(?:{re.escape(str(ROOT))}/|\./)?node_modules/"
NODE = r"^(?:.*?/)?node\s+"
VITE = re.compile(NODE + LOCAL_BIN + r"(?:\.bin/vite|vite/bin/vite\.js)(?=\s|$)")
TSC = re.compile(NODE + LOCAL_BIN + r"(?:\.bin/tsc|typescript/bin/tsc)(?=\s|$)")
NPM = re.compile(r"^npm (?:run(?:-script)? (?:dev|preview|build)|exec (?:-- )?vite|ci)(?=\s|$)")
PYTHON_TASK = re.compile(
    r"^(?:.*?/)?python[\d.]*(?:\s+-[BEsuI])*\s+"
    r"(?:run/project\.py start$|-m http\.server(?=\s|$))", re.IGNORECASE,
)


class Process(NamedTuple):
    parent: int
    started: str
    executable: str
    command: str


def processes():
    output = subprocess.check_output(
        ["/bin/ps", "-ww", "-U", str(os.getuid()), "-o", "pid=,ppid=,stat=,lstart=,ucomm=,args="],
        env={**os.environ, "LC_ALL": "C"}, text=True, errors="replace",
    )
    table = {}
    for line in output.splitlines():
        fields = line.split(None, 9)
        if len(fields) == 10 and "Z" not in fields[2]:
            table[int(fields[0])] = Process(int(fields[1]), " ".join(fields[3:8]), fields[8], fields[9])
    return table


def open_names(pids, *filters):
    if not pids:
        return
    result = subprocess.run(
        ["/usr/sbin/lsof", "-nP", "-a", "-p", ",".join(map(str, pids)), *filters, "-Fpn"],
        stdout=subprocess.PIPE, text=True, errors="replace",
    )
    if result.returncode not in (0, 1):  # lsof returns 1 for an empty selection.
        result.check_returncode()
    for line in result.stdout.splitlines():
        if line.startswith("p"):
            pid = int(line[1:])
        elif line.startswith("n"):
            yield pid, line[1:]


def process_kind(proc):
    if proc.executable == "node":
        match = VITE.match(proc.command)
        if match:
            args = proc.command[match.end():].split()
            return "dev" if not args or args[0] not in ("preview", "build", "optimize") else "task"
        if NPM.match(proc.command) or TSC.match(proc.command):
            return "task"
    if proc.executable.lower().startswith("python") and PYTHON_TASK.match(proc.command):
        return "task"
    return None


def project_tasks(table):
    candidates = {pid: kind for pid, proc in table.items() if (kind := process_kind(proc))}
    return {pid: candidates[pid] for pid, cwd in open_names(candidates, "-d", "cwd")
            if Path(cwd) == ROOT or ROOT in Path(cwd).parents}


def running_url(tasks):
    dev = [pid for pid, kind in tasks.items() if kind == "dev"]
    for _, address in open_names(dev, "-iTCP", "-sTCP:LISTEN"):
        host, _, port = address.rpartition(":")
        if host in ("*", "0.0.0.0"):
            host = "127.0.0.1"
        elif host == "[::]":
            host = "[::1]"
        conn = http.client.HTTPConnection(host.strip("[]"), int(port), timeout=1)
        try:
            conn.request("GET", "/@vite/client")
            response = conn.getresponse()
            if response.status == 200 and "javascript" in response.getheader("Content-Type", ""):
                return f"http://{host}:{port}/"
        except (OSError, http.client.HTTPException):
            continue
        finally:
            conn.close()


def start():
    url = running_url(project_tasks(processes()))
    if url:
        print(f"游戏已在运行，复用 {url}", flush=True)
        if os.environ.get("BROWSER", "").lower() != "none":
            subprocess.run(["/usr/bin/open", url], check=True)
        return
    if not (ROOT / "node_modules/.bin/vite").is_file():
        subprocess.run(["npm", "ci"], check=True)
    os.execvp("npm", ["npm", "run", "dev", "--", "--host", "127.0.0.1", "--open"])


def include_children(table, targets):
    children = {}
    for pid, proc in table.items():
        children.setdefault(proc.parent, []).append(pid)
    pending = list(targets)
    while pending:
        for pid in children.get(pending.pop(), ()):
            if pid not in targets:
                targets[pid] = table[pid].started
                pending.append(pid)


def stop():
    table = processes()
    targets = {pid: table[pid].started for pid in project_tasks(table)}
    if not targets:
        print("没有正在运行的项目进程。")
        return
    include_children(table, targets)
    for sig, grace in ((signal.SIGTERM, 3), (signal.SIGKILL, 1)):
        for pid in targets:
            try:
                os.kill(pid, sig)
            except ProcessLookupError:
                pass
        deadline = time.monotonic() + grace
        while targets and time.monotonic() < deadline:
            time.sleep(0.1)
            table = processes()
            targets = {pid: born for pid, born in targets.items()
                       if pid in table and table[pid].started == born}
            include_children(table, targets)
        if not targets:
            break
    remaining = set(targets) | set(project_tasks(processes()))
    if remaining:
        sys.exit(f"仍有项目进程在运行，PID {sorted(remaining)}")
    print("已关闭此项目的全部本地进程。")


if __name__ == "__main__":
    os.chdir(ROOT)
    if sys.argv[1:] == ["start"]:
        start()
    elif sys.argv[1:] == ["stop"]:
        stop()
    else:
        sys.exit("请选择 start 或 stop。")
