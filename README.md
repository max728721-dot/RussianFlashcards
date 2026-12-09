# Русский Flashcards

1. Create a GitHub repo and upload everything in this folder (including the hidden `.github` folder).
2. Repo Settings > Pages > Deploy from branch (main, root).
3. Audio is generated automatically: after your first push, the "Generate audio" action (Actions tab) creates the mp3 files and commits them. It re-runs whenever `words.json` changes. You can also start it manually from the Actions tab.
   If the action ever fails, run it on your computer instead: `pip install edge-tts` then `python generate_audio.py`, and commit the `audio/` folder.
4. On your iPhone open the Pages URL in Safari, tap Share, then Add to Home Screen.

Add words by appending to `words.json` (keep frequency order; the 100/300/500 decks take the first N). Each entry needs a unique `id`.
Until an audio file exists, the app speaks the text with the iPhone's built-in Russian voice.
