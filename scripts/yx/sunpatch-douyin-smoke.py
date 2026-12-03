"""Official local Douyin IDE smoke test. Requires an open Sunpatch DEBUG window.
No upload/preview/login, no game-method calls. Uses console state + screenshots + input.
Run on WSL with native Windows node.exe and douyinide.js paths; output must be new.
"""
import argparse
import json
import subprocess
import time
from pathlib import Path

PREFIX = "[SUNPATCH_STATE] "


class Simulator:
    def __init__(self, args):
        self.args = args
        self.out = args.out
        self.out.mkdir()
        self.events = []
        self.checkpoints = []
        self.index = 0
        self.touch_map = (1, 0, 1, 0)

    def execute(self, expression):
        result = self.call("miniapp-execute-js", "--js", expression)
        return json.loads(result["result"]["returnValue"])

    def install_touch_observer(self):
        # Observe DOM input only. Never invoke Cocos handlers or puzzle methods.
        self.execute('''JSON.stringify((()=>{
          const w=document.querySelector("iframe").contentWindow;
          if(w.__sunpatchTouchListener) for(const k of ["touchstart","touchmove","touchend"])
            w.document.removeEventListener(k,w.__sunpatchTouchListener,true);
          w.__sunpatchTouchEvidence=[];
          w.__sunpatchTouchListener=e=>{const t=e.changedTouches?.[0];if(t)w.__sunpatchTouchEvidence.push({type:e.type,x:t.clientX,y:t.clientY});};
          for(const k of ["touchstart","touchmove","touchend"])w.document.addEventListener(k,w.__sunpatchTouchListener,true);
          return true;
        })())''')

    def calibrate(self):
        assert self.ready()["book"], "Calibrate only over the non-interactive book backdrop"
        image = self.shot("calibration-before")
        w = image["layoutViewport"]["clientWidth"]
        h = image["layoutViewport"]["clientHeight"]
        start, end = (w*.458,h*.352), (w*.56,h*.376)
        self.install_touch_observer()
        self.call("miniapp-swipe", "--start-x",start[0],"--start-y",start[1],"--end-x",end[0],"--end-y",end[1])
        self.shot("calibration-after")
        events = self.execute('JSON.stringify(document.querySelector("iframe").contentWindow.__sunpatchTouchEvidence)')
        first, last = events[0], events[-1]
        assert first["type"]=="touchstart" and last["type"]=="touchend"
        ax=(last["x"]-first["x"])/(end[0]-start[0]); bx=first["x"]-ax*start[0]
        ay=(last["y"]-first["y"])/(end[1]-start[1]); by=first["y"]-ay*start[1]
        assert .3<ax<3 and .3<ay<3 and self.ready()["book"]
        self.touch_map=(ax,bx,ay,by)
        (self.out/"touch-calibration.json").write_text(json.dumps({"sent":[start,end],"received":events,"affine":self.touch_map},indent=2))

    def call(self, command, *args):
        result = subprocess.run(
            [str(self.args.node), self.args.cli, command, "-c", "ClaudeCode",
             "--window-id", str(self.args.window), *map(str, args)],
            cwd=self.args.cwd, capture_output=True, timeout=100,
        )
        text = result.stdout.decode("utf-8-sig")
        try:
            data = json.loads(text)
        except ValueError:
            (self.out/"cli-failure.json").write_text(json.dumps({"command":command,"exit":result.returncode,"stdout":text,"stderr":result.stderr.decode("utf-8",errors="replace")},ensure_ascii=False,indent=2))
            raise RuntimeError("CLI did not return JSON; window may have closed. See cli-failure.json")
        self.events.append({"command": command, "args": args, "exit": result.returncode, "result": data})
        (self.out / "commands.json").write_text(json.dumps(self.events, ensure_ascii=False, indent=2))
        inner = data.get("result")
        if result.returncode or data.get("ok") is False or (isinstance(inner, dict) and inner.get("success") is False):
            raise RuntimeError(text[:1200])
        return data

    def state(self):
        messages = self.call("miniapp-get-console-messages").get("result", [])
        errors = [m for m in messages if m.get("level") == "error"]
        if errors:
            raise AssertionError(errors)
        for message in reversed(messages):
            text = message.get("messageText", "")
            if PREFIX not in text:
                continue
            # Some IDE versions wrap a console argument as a quoted JSON string.
            if text.startswith('"'):
                try:
                    text = json.loads(text)
                except ValueError:
                    pass
            body = text.split(PREFIX, 1)[1]
            try:
                return json.JSONDecoder().raw_decode(body)[0]
            except ValueError:
                continue
        return None

    def ready(self, predicate=lambda s: s["fontReady"], seconds=45):
        deadline = time.monotonic() + seconds
        while time.monotonic() < deadline:
            state = self.state()
            if state and predicate(state):
                return state
            time.sleep(.5)
        raise AssertionError("No matching fresh Sunpatch state in simulator console")

    def shot(self, name):
        image = self.call("miniapp-image-screenshot")
        native = image["filePath"]
        path = Path(subprocess.check_output(["/usr/bin/wslpath", "-u", native], text=True).strip())
        (self.out / (name + ".png")).write_bytes(path.read_bytes())
        return image

    def step(self, name, action, *points):
        before = self.ready()
        image = self.shot(f"{self.index:02d}-{name}-before")
        frame, screen = before["frame"], before["screen"]
        width, height = screen["width"], screen["height"]
        viewport = image["layoutViewport"]
        assert abs(viewport["clientWidth"]-width) < 2 and abs(viewport["clientHeight"]-height) < 2
        scale = min(width / 390, height / 820)

        def xy(x, y):
            return (width/2 + (frame["x"]+(x-195)*frame["scale"])*scale,
                    height/2 - (frame["y"]+(410-y)*frame["scale"])*scale)

        css = xy(*points[:2])
        args = ["--x", css[0], "--y", css[1]]
        if action == "swipe":
            end = xy(*points[2:])
            # IDE 4.5.7 touch dispatch can apply an extra host-window transform that taps don't.
            # Calibrate input tooling, never game coordinates; verify received DOM points below.
            ax,bx,ay,by=self.touch_map
            start_input=((css[0]-bx)/ax,(css[1]-by)/ay)
            end_input=((end[0]-bx)/ax,(end[1]-by)/ay)
            middle=((start_input[0]+end_input[0])/2,(start_input[1]+end_input[1])/2)
            self.install_touch_observer()
            args = ["--start-x", start_input[0], "--start-y", start_input[1], "--move", f"{middle[0]},{middle[1]}",
                    "--end-x", end_input[0], "--end-y", end_input[1]]
        self.call("miniapp-" + action, *args)
        self.shot(f"{self.index:02d}-{name}-after")
        observed=[]
        if action=="swipe":
            observed=self.execute('JSON.stringify(document.querySelector("iframe").contentWindow.__sunpatchTouchEvidence)')
            for actual,want in [(observed[0],css),(observed[-1],end)]:
                assert abs(actual['x']-want[0])<2 and abs(actual['y']-want[1])<2, (actual,want)
        after = self.ready(lambda s: s["sequence"] > before["sequence"])
        record = {"name": name, "before": before, "after": after, "screenshot": image,
                  "designPoints": points, "dispatchArguments": args, "observedTouchPoints":observed,
                  "imagePoint": [css[0]*image["screenshotScale"]["x"], css[1]*image["screenshotScale"]["y"]]}
        (self.out / f"{self.index:02d}-{name}.json").write_text(json.dumps(record, ensure_ascii=False, indent=2))
        self.index += 1
        self.checkpoints.append(name)
        print(f'{self.index}: {name} stage={after["stage"]} cuts={after["cuts"]} hung={after["hung"]}', flush=True)
        return after

    def tap(self, name, x, y):
        return self.step(name, "tap", x, y)

    def cut(self, index, axis, at):
        state = self.ready()
        q = state["pieces"][index]
        x, y, w, h = [q["rect"][k] for k in ("x", "y", "w", "h")]
        if axis == "x":
            x += at*w/q["w"]
            out = self.step("cut", "swipe", x, y+4, x, y+h-4)
        else:
            y += at*h/q["h"]
            out = self.step("cut", "swipe", x+4, y, x+w-4, y)
        assert out["cuts"] == state["cuts"]+1, (state, out)
        return out

    def hang(self, index, accept=True):
        state = self.ready()
        r = state["pieces"][index]["rect"]
        out = self.tap("hang" if accept else "wrong-motif", r["x"]+r["w"]/2, r["y"]+r["h"]/2)
        assert out["hung"] == state["hung"] + int(accept), (state, out)
        if not accept:
            assert out["pieces"] == state["pieces"] and out["note"] == "尺寸正好，但这户要有完整落日的那一块。"
        return out

    def choose(self, stage):
        if not self.ready()["book"]:
            self.tap("book", 308, 50)
        self.tap("tier", 79+116*(stage//4), 402)
        s = self.tap("select", 195, 471+55*(stage%4))
        assert s["stage"] == stage and not s["book"]
        return s

    def play(self):
        self.ready()
        self.shot("first")
        if not self.ready()["book"]:
            self.tap("book",308,50)
        self.calibrate()
        self.choose(0)
        self.cut(0, "x", 1)
        s = self.hang(0)
        assert s["finished"] and s["persisted"]
        s = self.tap("next", 190, 750)
        assert s["stage"] == 1
        self.cut(0, "y", 2)
        self.cut(1, "x", 3)
        self.hang(1)
        assert self.tap("compare", 195, 193)["measure"] == 1
        self.tap("close-pattern", 190, 750)
        s = self.tap("reset", 190, 750)
        assert s["cuts"] == 0 and s["hung"] == 0
        self.cut(0, "x", 1)
        self.hang(0)
        assert self.hang(0)["finished"]
        self.choose(8)
        self.cut(0, "x", 3)
        self.hang(0, False)
        self.hang(1)
        assert self.hang(0)["finished"]
        self.choose(11)
        self.cut(0, "x", 3)
        self.cut(1, "x", 2)
        self.cut(1, "y", 1)
        self.cut(2, "y", 2)
        self.hang(3, False)
        self.hang(2)
        self.hang(0)
        s = self.hang(2)
        assert s["finished"]
        mask = s["cleared"]
        self.call("simulator-refresh")
        s = self.ready(lambda s: s["fontReady"] and s["book"] and s["cleared"] == mask)
        self.shot("reload")
        logs = self.call("miniapp-get-console-messages")
        errors = [m for m in logs.get("result", []) if m.get("level") == "error"]
        assert not errors, errors
        report = {"passed": True, "levels": [0, 1, 8, 11], "checkpoints": len(self.checkpoints),
                  "wrongCutReset": True, "sunRejection": True, "savedAfterReload": mask,
                  "window": self.args.window, "officialLocalSimulator": True, "debugBuild": True,
                  "device": "not_run", "upload": "not_run"}
        (self.out / "result.json").write_text(json.dumps(report, indent=2)+"\n")
        print("Official simulator checks passed", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--node", required=True, type=Path)
    parser.add_argument("--cli", required=True, help="Windows path to installed douyinide.js")
    parser.add_argument("--cwd", required=True, type=Path, help="trusted Windows-mounted working directory")
    parser.add_argument("--window", required=True, type=int, help="ID freshly resolved from get-project-windows-info")
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--probe-only", action="store_true")
    args = parser.parse_args()
    sim = Simulator(args)
    try:
        if args.probe_only:
            state = sim.ready()
            sim.shot("first")
            print(json.dumps(state, ensure_ascii=False))
        else:
            sim.play()
    except Exception as error:
        (sim.out / "failure.txt").write_text(str(error))
        try:
            sim.shot("failure")
        except Exception:
            pass
        raise


if __name__ == "__main__":
    main()
