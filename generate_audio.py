# One-time (and incremental) audio generation. Run from this folder:
#   pip install edge-tts
#   python generate_audio.py                       # female voice
#   python generate_audio.py ru-RU-DmitryNeural    # male voice
import asyncio, json, pathlib, sys
import edge_tts

VOICE = sys.argv[1] if len(sys.argv) > 1 else "ru-RU-SvetlanaNeural"
out = pathlib.Path(".")  # mp3 files go next to index.html

async def main():
    for w in json.load(open("words.json", encoding="utf-8")):
        for k, text in (("w", w["ru"]), ("s", w["s"])):
            f = out / f"{w['id']}-{k}.mp3"
            if f.exists():
                continue
            await edge_tts.Communicate(text, VOICE, rate="-10%").save(str(f))
            print("made", f)

asyncio.run(main())
