"""Generate vocab audio: site/kannada/vocab/audio/w<rank>.mp3 (headword) and e<rank>.mp3 (example).

usage:  tools/audio/.venv/Scripts/python tools/audio/vocab.py [first_rank] [last_rank]
Reads content/kannada/vocab/core.tsv, voice kn-IN-SapnaNeural, rate -10%. Cached via gen.tts (tools/audio/.cache).
Never plays audio. Existing output files are skipped.
"""
import sys, asyncio, pathlib, csv
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from gen import tts, ROOT

VOICE, RATE = "kn-IN-SapnaNeural", "-10%"
SRC = ROOT / "content/kannada/vocab/core.tsv"
OUT = ROOT / "site/kannada/vocab/audio"

async def main(lo, hi):
    OUT.mkdir(parents=True, exist_ok=True)
    rows = list(csv.DictReader(open(SRC, encoding="utf8"), delimiter="\t", quoting=csv.QUOTE_NONE))
    jobs = []
    for r in rows:
        n = int(r["rank"])
        if not lo <= n <= hi: continue
        if r["kn"].strip(): jobs.append((OUT / f"w{n}.mp3", r["kn"].strip()))
        if r["ex_kn"].strip(): jobs.append((OUT / f"e{n}.mp3", r["ex_kn"].strip()))
    sem = asyncio.Semaphore(6)
    done = 0
    async def one(path, text):
        nonlocal done
        if path.exists() and path.stat().st_size > 0: return
        async with sem:
            path.write_bytes(await tts(text, VOICE, rate=RATE))
        done += 1
        if done % 100 == 0: print(done, "generated", flush=True)
    await asyncio.gather(*(one(p, t) for p, t in jobs))
    print("files wanted:", len(jobs), "newly generated:", done)

if __name__ == "__main__":
    lo = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    hi = int(sys.argv[2]) if len(sys.argv) > 2 else 10**9
    asyncio.run(main(lo, hi))
