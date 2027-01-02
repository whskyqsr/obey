# Temporary (round 3 build): drives the debug app with uiautomator through plan.txt, with the new design switched
# on, and saves each screenshot to shots/ (uploaded as the "android-shots" artifact).
import base64, os, re, subprocess, sys, time, xml.etree.ElementTree as ET

PKG = "me.fealty"
USERS = {"dom": "11111111-1111-4111-8111-111111111111", "sub": "22222222-2222-4222-8222-222222222222"}
os.makedirs("shots", exist_ok=True)


def adb(*a, out=False):
    r = subprocess.run(["adb", *a], capture_output=True)
    return r.stdout if out else r.returncode


def sh(cmd):
    return adb("shell", cmd, out=True).decode(errors="replace")


def dump():
    sh("uiautomator dump /sdcard/ui.xml >/dev/null 2>&1")
    try:
        return ET.fromstring(sh("cat /sdcard/ui.xml"))
    except ET.ParseError:
        return None


def find(text, exact=True, last=False):
    root = dump()
    if root is None:
        return None
    nodes = list(root.iter("node"))
    for n in (reversed(nodes) if last else nodes):
        for key in ("text", "content-desc"):
            v = n.get(key) or ""
            if (v == text) if exact else (text in v):
                x1, y1, x2, y2 = map(int, re.findall(r"\d+", n.get("bounds")))
                return (x1 + x2) // 2, (y1 + y2) // 2
    return None


def dismiss_anr():
    # The launcher's ANR keeps coming back after "Wait"; closing it is what clears it.
    for _ in range(3):
        p = find("Launcher isn't responding", exact=False) and (find("Close app") or find("Wait"))
        if not p:
            p = find("Wait")
        if not p:
            return
        sh(f"input tap {p[0]} {p[1]}")
        time.sleep(2)


def tap(text, exact=True, tries=8, last=False):
    for i in range(tries):
        dismiss_anr()
        p = find(text, exact, last)
        if p:
            sh(f"input tap {p[0]} {p[1]}")
            time.sleep(2)
            return True
        if i >= 2:
            sh("input swipe 540 1700 540 1000 300")
        time.sleep(1)
    root = dump()
    seen = [n.get("text") or n.get("content-desc") for n in root.iter("node") if (n.get("text") or n.get("content-desc"))][:60] if root is not None else []
    print(f"!! not found: {text}\n   on screen: {seen}")
    return False


def shot(name):
    time.sleep(1.5)
    dismiss_anr()
    png = adb("exec-out", "screencap -p", out=True)
    with open(f"shots/{name}.png", "wb") as f:
        f.write(png)
    # Artifacts can't always be downloaded from a thread's container, so the PNG goes in the log too.
    b = base64.b64encode(png).decode()
    print(f"===SHOT {name}")
    for i in range(0, len(b), 8000):
        print("B64 " + b[i : i + 8000])
    print(f"===END {name}")


def launch():
    dismiss_anr()
    sh(f"am force-stop {PKG}")
    sh(f"monkey -p {PKG} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1")
    time.sleep(7)


def sign_in(who):
    sh(f"pm clear {PKG}")
    sh(f"pm grant {PKG} android.permission.POST_NOTIFICATIONS")
    # The preview switch (ui/theme/Design.kt): SharedPreferences "design", boolean "warm".
    with open("/tmp/design.xml", "w") as f:
        f.write("<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n<map>\n    <boolean name=\"warm\" value=\"true\" />\n</map>\n")
    adb("push", "/tmp/design.xml", "/data/local/tmp/design.xml")
    print(sh(f"cat /data/local/tmp/design.xml | run-as {PKG} sh -c 'mkdir -p shared_prefs && cat > shared_prefs/design.xml && ls -l shared_prefs' 2>&1"))
    launch()
    if not find("Dev user id (UUID)", exact=False):
        launch()
    tap("Dev user id (UUID)", exact=False)
    sh(f"input text {USERS[who]}")
    sh("input keyevent KEYCODE_BACK")
    time.sleep(1)
    tap("Use dev user")
    time.sleep(6)


adb("install", "-r", sys.argv[1])
time.sleep(20)
dismiss_anr()
for line in open(os.path.join(os.path.dirname(__file__), "plan.txt")):
    line = line.strip()
    if not line or line.startswith("#"):
        continue
    cmd, _, arg = line.partition(" ")
    print(">", line)
    if cmd == "user":
        sign_in(arg)
    elif cmd == "tap":
        tap(arg)
    elif cmd == "tapl":
        tap(arg, last=True)
    elif cmd == "tapc":
        tap(arg, exact=False)
    elif cmd == "shot":
        shot(arg)
    elif cmd == "back":
        sh("input keyevent KEYCODE_BACK")
        time.sleep(1.5)
    elif cmd == "restart":
        launch()
    elif cmd == "scroll":
        sh("input swipe 540 1700 540 700 400")
        time.sleep(1)
    elif cmd == "scrollup":
        sh("input swipe 540 700 540 1900 400")
        time.sleep(1)
    elif cmd == "type":
        sh("input text " + arg.replace(" ", "%s"))
        time.sleep(1)
    elif cmd == "tapxy":
        x, y = arg.split()
        sh(f"input tap {x} {y}")
        time.sleep(1.5)
    elif cmd == "swipedown":
        # Drags a panel down by its handle area.
        sh("input swipe 540 " + (arg or "1200") + " 540 2300 300")
        time.sleep(1.5)
    elif cmd == "dumpwin":
        out = sh("dumpsys window windows")
        for block in out.split("Window #"):
            if "fealty" in block:
                print("WIN", "\n".join(l for l in block.splitlines() if any(k in l for k in ("mFrame", "Window{", "mAttrs", "fl=", "sim=", "InsetsSource", "mGivenContentInsets", "ty="))))
    elif cmd == "wait":
        time.sleep(float(arg))
print(sh("logcat -d -b crash")[-4000:])
print("done")
