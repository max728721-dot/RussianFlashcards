# Makes the mp3 files for every word, phrase, conversation line and passage.
# Existing files are skipped, so it is safe to run again after adding new entries.
import asyncio, json, pathlib, sys
import edge_tts

F, M = "ru-RU-SvetlanaNeural", "ru-RU-DmitryNeural"
VOICE = sys.argv[1] if len(sys.argv) > 1 else F      # voice for single words and phrases
import re
strip = lambda s: re.sub(r"\b(\w+)-\1\b", r"\1, \1", s.replace("́", ""))  # "нет-нет" -> "нет, нет" (the voice service chokes on repeated hyphen words)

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

async def make(name, text, voice, rate, sem, failed):
    f = pathlib.Path(f"{name}.mp3")  # mp3 files go next to index.html
    if f.exists():
        return
    async with sem:  # a few at a time: much faster than one by one
        for attempt in range(8):  # the free service sometimes drops a connection: wait and retry
            try:
                await edge_tts.Communicate(strip(text), voice, rate=rate).save(str(f))
                print("made", f, flush=True)
                await asyncio.sleep(0.3)
                return
            except Exception as e:
                f.unlink(missing_ok=True)
                print(f"retry {attempt + 1} for {f}: {type(e).__name__}", flush=True)
                await asyncio.sleep(2 * (attempt + 1))
        failed.append(name)

async def main():
    failed, sem = [], asyncio.Semaphore(6)
    await asyncio.gather(*(make(n, t, v, r, sem, failed) for n, t, v, r in jobs))
    if failed:
        print("could not make:", ", ".join(failed))
        sys.exit(1)

asyncio.run(main())
