# Makes the mp3 files for words.json (word + example sentence) and phrases.json (whole phrase).
# Existing files are skipped, so it is safe to run again after adding new entries.
import asyncio, json, pathlib, sys
import edge_tts

VOICE = sys.argv[1] if len(sys.argv) > 1 else "ru-RU-SvetlanaNeural"  # or ru-RU-DmitryNeural
out = pathlib.Path(".")  # mp3 files go next to index.html

jobs = []
for w in json.load(open("words.json", encoding="utf-8")):
    jobs += [(f"{w['id']}-w", w["ru"]), (f"{w['id']}-s", w["s"])]
if pathlib.Path("phrases.json").exists():
    for p in json.load(open("phrases.json", encoding="utf-8")):
        jobs.append((p["id"], p["ru"]))

async def main():
    for name, text in jobs:
        f = out / f"{name}.mp3"
        if f.exists():
            continue
        await edge_tts.Communicate(text, VOICE, rate="-10%").save(str(f))
        print("made", f)

asyncio.run(main())
