# -*- coding: utf-8 -*-
"""Проверка целостности графа сцен story.data.js и достижимости концовок."""
import json
import re
import sys

path = r"C:\Users\4CFA~1\AppData\Local\Temp\koda-desktop-6sCHJQ\Site\assets\story.data.js"
src = open(path, encoding="utf-8").read()

# window.NOVORISH_STORY = {...};
body = src.split("window.NOVORISH_STORY =", 1)[1].strip()
body = body.rstrip().rstrip(";")
data = json.loads(body)

scenes = data["scenes"]
start = data["start"]
items = {i["id"] for i in data["items"]}
stats = {s["id"] for s in data["stats"]}

errors = []
targets = set()
for sid, sc in scenes.items():
    t = []
    for c in sc.get("choices", []):
        if "to" in c:
            t.append(c["to"])
        for cond_key in ("if",):
            cond = c.get(cond_key) or {}
            for k in cond.get("stats", {}):
                if k not in stats:
                    errors.append(f"{sid}: условие по неизвестному навыку {k}")
            for it in cond.get("items", []) + cond.get("notItems", []):
                if it not in items:
                    errors.append(f"{sid}: условие по неизвестной записи {it}")
            for sub in cond.get("any", []):
                for k in sub.get("stats", {}):
                    if k not in stats:
                        errors.append(f"{sid}: any -> неизвестный навык {k}")
                for it in sub.get("items", []):
                    if it not in items:
                        errors.append(f"{sid}: any -> неизвестная запись {it}")
        for key in ("flags", "items"):
            eff = c.get("effect", {}).get(key)
            if key == "items" and eff:
                for it in eff.get("add", []):
                    if it not in items:
                        errors.append(f"{sid}: effect добавляет неизвестную запись {it}")
    oe = sc.get("onEnter", {})
    for it in (oe.get("items", {}) or {}).get("add", []):
        if it not in items:
            errors.append(f"{sid}: onEnter добавляет неизвестную запись {it}")
    for k in (oe.get("stats", {}) or {}):
        if k not in stats:
            errors.append(f"{sid}: onEnter меняет неизвестную шкалу {k}")
    targets.update(t)
    if t:
        for x in t:
            if x not in scenes:
                errors.append(f"{sid} -> отсутствует сцена {x}")

ends = [s for s, sc in scenes.items() if sc.get("end")]
unreached = sorted(set(scenes) - targets - {start})
if unreached:
    errors.append("недостижимые сцены: " + ", ".join(unreached))

print(f"сцен: {len(scenes)}   концовок: {len(ends)}   записей: {len(items)}")
print("концовки:", ", ".join(sorted(ends)))
if errors:
    print("ПРОБЛЕМЫ:")
    for e in errors:
        print("  -", e)
    sys.exit(1)
print("ГРАФ ЦЕЛОСТЕН")
