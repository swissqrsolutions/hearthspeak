"""Generate the MP3s for the 'Answer the question' drill (free, no account needed).

usage:  .venv/Scripts/python questions.py ../../content/kannada/questions/l001.yaml

Outputs -> site/kannada/NNN/audio/q-<sceneId>-<n>.mp3 (question, kn-IN-SapnaNeural, rate -10%)
           site/kannada/NNN/audio/a-<sceneId>-<n>.mp3 (model answer, kn-IN-GaganNeural, rate -10%)   n is 1-based.
Uses the cached `tts` from gen.py.
"""
import sys, asyncio, pathlib, re, yaml
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from gen import tts, ROOT

RATE = "-10%"

async def one(text, voice, path):
    if path.exists() and path.stat().st_size > 0:
        return
    mp3 = await tts(text, voice, "+0Hz", RATE)
    path.write_bytes(mp3)

async def main(path):
    num = int(re.search(r"l(\d+)\.yaml$", str(path)).group(1))
    d = yaml.safe_load(open(path, encoding="utf8"))
    out = ROOT / "site" / "kannada" / f"{num:03d}" / "audio"
    out.mkdir(parents=True, exist_ok=True)
    sem = asyncio.Semaphore(8)
    async def job(text, voice, p):
        async with sem:
            await one(text, voice, p)
    jobs = []
    for sid, qs in d["scenes"].items():
        for i, q in enumerate(qs, 1):
            jobs.append(job(q["q"], "kn-IN-SapnaNeural", out / f"q-{sid}-{i}.mp3"))
            jobs.append(job(q["a"], "kn-IN-GaganNeural", out / f"a-{sid}-{i}.mp3"))
    await asyncio.gather(*jobs)
    print("files:", len(jobs))

if __name__ == "__main__":
    asyncio.run(main(sys.argv[1]))
