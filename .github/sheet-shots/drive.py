# Temporary: drives the debug app with uiautomator and prints each screenshot as base64 in the log. Removed before merge.
# Run 4: dismiss the launcher ANR first.
import base64, re, subprocess, sys, time, xml.etree.ElementTree as ET

PKG = "me.fealty"
DOM = "11111111-1111-4111-8111-111111111111"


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


def find(text, exact=True):
    root = dump()
    if root is None:
        return None
    for n in root.iter("node"):
        for key in ("text", "content-desc"):
            v = n.get(key) or ""
            if (v == text) if exact else (text in v):
                x1, y1, x2, y2 = map(int, re.findall(r"\d+", n.get("bounds")))
                return (x1 + x2) // 2, (y1 + y2) // 2
    return None


def tap(text, exact=True, tries=8, scroll=True):
    for i in range(tries):
        p = find(text, exact)
        if p:
            sh(f"input tap {p[0]} {p[1]}")
            time.sleep(1.5)
            return True
        if scroll and i >= 2:
            sh("input swipe 540 1700 540 900 300")
        time.sleep(1)
    print(f"!! not found: {text}")
    root = dump()
    if root is not None:
        print("   on screen:", [n.get("text") or n.get("content-desc") for n in root.iter("node") if (n.get("text") or n.get("content-desc"))][:60])
    return False


def shot(name):
    time.sleep(1.5)
    png = adb("exec-out", "screencap -p", out=True)
    print(f"===SHOT {name} {len(png)}")
    b = base64.b64encode(png).decode()
    for i in range(0, len(b), 8000):
        print("B64 " + b[i : i + 8000])
    print(f"===END {name}")


def back(n=1):
    for _ in range(n):
        sh("input keyevent KEYCODE_BACK")
        time.sleep(1)


def restart():
    p = find("Wait")
    if p:
        sh(f"input tap {p[0]} {p[1]}")
    sh(f"am force-stop {PKG}")
    sh(f"monkey -p {PKG} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1")
    time.sleep(6)


def us(item):
    restart()
    tap("Us") and tap(item)


adb("install", "-r", sys.argv[1])
time.sleep(20)
p = find("Wait")
if p:
    sh(f"input tap {p[0]} {p[1]}")
sh(f"pm grant {PKG} android.permission.POST_NOTIFICATIONS")
restart()
shot("00-start")
tap("Dev user id (UUID)", exact=False)
sh(f"input text {DOM}")
back()  # hide keyboard
tap("Use dev user")
time.sleep(5)
shot("01-after-sign-in")

us("Rewards")
shot("10-rewards")
if tap("Adjust"):
    shot("11-adjust-points")
    back()
if tap("Sleep in on Saturday"):
    shot("12-reward-editor")
    back()

us("Consequences")
if tap("Assign"):
    shot("20-assign")
    if tap("Pick a day"):
        shot("21-date-picker")
        back()
    if tap("Any time that day") and tap("Due at", exact=False):
        shot("22-time-picker")

restart()
shot("40-today")

us("Rules")
if tap("Bedtime by 11"):
    shot("30-rule-editor")

sh("logcat -d -b crash")
print(sh("logcat -d -b crash")[-4000:])
print("done")
