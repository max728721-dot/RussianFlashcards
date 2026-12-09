# Makes the mp3 files for every word, phrase, conversation line and passage.
# Existing files are skipped, so it is safe to run again after adding new entries.
import asyncio, json, pathlib, sys
import edge_tts

F, M = "ru-RU-SvetlanaNeural", "ru-RU-DmitryNeural"
VOICE = sys.argv[1] if len(sys.argv) > 1 else F      # voice for single words and phrases
strip = lambda s: s.replace("́", "")

def load(name):
    p = pathlib.Path(name)
    return json.load(open(p, encoding="utf-8")) if p.exists() else []

jobs = []  # (file name, text, voice, speed)
for w in load("words.json"):
    jobs += [(f"{w['id']}-w", w["ru"], VOICE, "-10%"), (f"{w['id']}-s", w["s"], VOICE, "-10%")]
for p in load("phrases.json"):
    jobs.append((p["id"], p["ru"], VOICE, "-10%"))
# Conversations and passages use normal speed and alternate male and female speakers,
# so you hear different voices. The app has a "Play slowly" button for practice.
for n, d in enumerate(load("dialogues.json")):
    a, b = (M, F) if n % 2 == 0 else (F, M)
    jobs.append((f"{d['id']}-q", d["ru"], a, "+0%"))
    for k, r in enumerate(d["replies"]):
        jobs.append((f"{d['id']}-r{k}", r["ru"], b, "+0%"))
for n, p in enumerate(load("passages.json")):
    jobs.append((p["id"], p["ru"], F if n % 2 else M, "+0%"))

async def main():
    failed = []
    for name, text, voice, rate in jobs:
        f = pathlib.Path(f"{name}.mp3")  # mp3 files go next to index.html
        if f.exists():
            continue
        for attempt in range(5):  # the free service sometimes drops a connection: wait and retry
            try:
                await edge_tts.Communicate(strip(text), voice, rate=rate).save(str(f))
                print("made", f)
                break
            except Exception as e:
                f.unlink(missing_ok=True)
                print(f"retry {attempt + 1} for {f}: {type(e).__name__}")
                await asyncio.sleep(3 * (attempt + 1))
        else:
            failed.append(name)
        await asyncio.sleep(0.4)  # stay under the service's rate limit
    if failed:
        print("could not make:", ", ".join(failed))
        sys.exit(1)

asyncio.run(main())
