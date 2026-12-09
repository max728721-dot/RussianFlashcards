# Русский Flashcards

A Russian practice app for the iPhone, hosted on GitHub Pages.

**Conversation and comprehension** (for understanding spoken Russian and answering back)
- Train me: adapts to your level and weak spots. Start with the placement test.
- Hear a line, pick the reply / build the reply from word chunks
- Long-sentence listening with questions
- My progress: accuracy by skill and topic

**Words and phrases**: spaced repetition, flip cards, speaking phrases, word listening quiz, verb conjugation drill.

## Adding content
- `words.json`, `phrases.json`: words and phrases
- `dialogues.json`: a line you hear, three replies (the first is the correct one), and the reply split into chunks
- `passages.json`: a passage with comprehension questions

Push a change to any of these and the "Generate audio" action creates the missing mp3 files and commits them. Run it by hand from the Actions tab if needed.
If the action ever fails, run `pip install edge-tts` then `python generate_audio.py` on your computer and commit the new mp3 files.


## Translate button
In the conversation and comprehension modes, tap **Translate** to show the English under the Russian (and under each reply option). Answers given while translation is on are not scored, so your progress stays honest. The button is hidden during the placement test.

## Sound effects
Use the "Sound" menu at the top to pick Chime, Arcade, Bubbles, Piano or Off. It plays a preview when you change it and remembers your choice.
