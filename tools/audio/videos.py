"""Generate the MP3s for the Videos 'yourturn' model answers (free, no account needed).

usage:  .venv/Scripts/python videos.py ../../content/kannada/videos/house-tour-bda.yaml

Outputs -> site/kannada/videos/audio/<id>-yt<index>.mp3  (0-based index into `yourturn`).
Voice kn-IN-GaganNeural, rate -10%. Uses the cached `tts` from gen.py.
"""
import sys, asyncio, pathlib, yaml
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from gen import tts, ROOT

VOICE, RATE = "kn-IN-GaganNeural", "-10%"

async def main(path):
    d = yaml.safe_load(open(path, encoding="utf8"))
    out = ROOT / "site" / "kannada" / "videos" / "audio"
    out.mkdir(parents=True, exist_ok=True)
    for i, item in enumerate(d.get("yourturn", [])):
        mp3 = await tts(item["kn"], VOICE, "+0Hz", RATE)
        (out / f"{d['id']}-yt{i}.mp3").write_bytes(mp3)
        print("  wrote", f"{d['id']}-yt{i}.mp3", len(mp3), "bytes")

if __name__ == "__main__":
    asyncio.run(main(sys.argv[1]))
