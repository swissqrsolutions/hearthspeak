"""Generate example audio for content/kannada/grammar.yaml.

usage:  tools/audio/.venv/Scripts/python tools/audio/grammar.py
Output: site/kannada/grammar/audio/<topic-id>-<pointIndex>-<exampleIndex>.mp3  (Sapna, rate -10%)
"""
import sys, asyncio, pathlib, yaml
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from gen import tts, ROOT

VOICE, RATE = "kn-IN-SapnaNeural", "-10%"
OUT = ROOT / "site" / "kannada" / "grammar" / "audio"

async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    data = yaml.safe_load((ROOT / "content/kannada/grammar.yaml").read_text(encoding="utf8"))
    n = 0
    for t in data["topics"]:
        for pi, p in enumerate(t["points"]):
            for ei, e in enumerate(p.get("examples", [])):
                f = OUT / f"{t['id']}-{pi}-{ei}.mp3"
                if not f.exists():
                    f.write_bytes(await tts(e["kn"], VOICE, rate=RATE))
                n += 1
    print("examples:", n)

asyncio.run(main())
