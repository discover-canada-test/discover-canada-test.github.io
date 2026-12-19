"""Validate data/*.json. Exit code 1 on any error (used before push and in CI).

Checks
  * EN and RU have the same chapters and the same block ids in the same order
  * every keyFacts[].text is an exact substring of the block's paragraphs; type is known
  * every image file exists in public/
  * questions: unique ids, blockId exists, chapter matches, 2+ unique options,
    answer in range, explanation present; EN and RU banks have the same ids,
    RU has questionRu/optionsRu of the right length
  * data/tts-fixes.*.json are {string: string}
  * data/audio.*.json (narrator clips): every clip id has public/audio/<lang>/<id>.mp3
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
FACT_TYPES = {"date", "person", "number", "definition", "place", "symbol", "right-duty"}
BLOCK_KINDS = {"intro", "section", "aside", "photo", "text", "verse"}

errors: list[str] = []


def err(msg: str) -> None:
    errors.append(msg)


def load(name: str):
    try:
        return json.loads((DATA / name).read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        err(f"{name}: cannot read ({e})")
        return None


def check_blocks(lang: str, doc: dict) -> dict[str, str]:
    """Return {blockId: chapterId}."""
    ids: dict[str, str] = {}
    for ch in doc.get("chapters", []):
        if not ch.get("title"):
            err(f"{lang}/{ch.get('id')}: empty chapter title")
        for b in ch["blocks"]:
            where = f"{lang}/{b['id']}"
            if b["id"] in ids:
                err(f"{where}: duplicate block id")
            ids[b["id"]] = ch["id"]
            if b.get("kind") not in BLOCK_KINDS:
                err(f"{where}: unknown kind {b.get('kind')!r}")
            if not b["paragraphs"]:
                err(f"{where}: no paragraphs")
            if b.get("kind") in ("section", "aside") and not b.get("heading"):
                err(f"{where}: section/aside without heading")
            text = "\n".join(b["paragraphs"])
            for f in b["keyFacts"]:
                if f["type"] not in FACT_TYPES:
                    err(f"{where}: key fact {f['text']!r} has unknown type {f['type']!r}")
                if f["text"] not in text:
                    err(f"{where}: key fact {f['text']!r} not found in text")
            for img in b["images"]:
                if not (ROOT / "public" / img["src"]).is_file():
                    err(f"{where}: image public/{img['src']} missing (run tools/extract_images.py)")
    return ids


def main() -> int:
    langs = [L["code"] for L in (load("languages.json") or [])]
    if "en" not in langs:
        err("languages.json: English must be published")
        langs = ["en"] + langs
    blocks = {lang: load(f"blocks.{lang}.json") for lang in langs}
    ids = {lang: check_blocks(lang, d) if d else {} for lang, d in blocks.items()}

    for lang in langs:
        if lang == "en" or not blocks["en"] or not blocks[lang]:
            continue
        ch_en = [c["id"] for c in blocks["en"]["chapters"]]
        ch_l = [c["id"] for c in blocks[lang]["chapters"]]
        if ch_en != ch_l:
            err(f"chapter ids differ: en={ch_en} {lang}={ch_l}")
        if list(ids["en"]) != list(ids[lang]):
            only_en = sorted(set(ids["en"]) - set(ids[lang]))
            only_l = sorted(set(ids[lang]) - set(ids["en"]))
            err(f"block ids differ (or order): only en={only_en} only {lang}={only_l}")

    banks = {lang: load(f"questions.{lang}.json") or [] for lang in langs}
    for lang, qs in banks.items():
        seen = set()
        for q in qs:
            where = f"questions.{lang}/{q.get('id')}"
            if q["id"] in seen:
                err(f"{where}: duplicate id")
            seen.add(q["id"])
            chapter = ids[lang].get(q["blockId"])
            if chapter is None:
                err(f"{where}: blockId {q['blockId']!r} does not exist")
            elif chapter != q["chapter"]:
                err(f"{where}: chapter {q['chapter']!r} but block is in {chapter!r}")
            opts = q["options"]
            if len(opts) < 2 or len(set(opts)) != len(opts):
                err(f"{where}: need 2+ unique options")
            if not isinstance(q["answer"], int) or not 0 <= q["answer"] < len(opts):
                err(f"{where}: answer {q['answer']!r} out of range")
            if not q.get("question", "").strip() or not q.get("explanation", "").strip():
                err(f"{where}: empty question or explanation")
            if lang != "en":
                if q.get("missingTr"):
                    err(f"{where}: no translation (content/questions/{lang}/{q['chapter']}.txt)")
                elif len(q.get("optionsTr", [])) != len(opts) or not q.get("questionTr"):
                    err(f"{where}: questionTr/optionsTr missing or wrong length")
        if {q["id"] for q in qs} != {q["id"] for q in banks["en"]}:
            err(f"question ids differ between en and {lang}")

    loc = load("local.json")
    if loc:
        if not str(loc.get("checked", "")).startswith("20"):
            err("local.json: 'checked' date missing")
        tri = lambda d: isinstance(d, dict) and all(d.get(l) for l in ("en", "ru", "uk"))
        groups = [("national", loc["national"])] + [(f"province {k}", p) for k, p in loc["provinces"].items()] + \
            [(f"city {c['id']}", c) for c in loc["cities"]]
        qids = set()
        for name, g in groups:
            for f in g["facts"]:
                if not (tri(f.get("label")) and tri(f.get("value")) and str(f.get("source", "")).startswith("https://")):
                    err(f"local.json {name}: fact {f.get('label')!r} needs en/ru/uk label and value and an https source")
            for q in g["questions"]:
                where = f"local.json/{q.get('id')}"
                if q["id"] in qids:
                    err(f"{where}: duplicate id")
                qids.add(q["id"])
                n = len(q["options"])
                if n < 2 or len(set(q["options"])) != n or not 0 <= q["answer"] < n:
                    err(f"{where}: bad options/answer")
                if not tri(q.get("explanation")) or any(len(q.get("optionsTr", {}).get(l, [])) != n or not q.get("questionTr", {}).get(l) for l in ("ru", "uk")):
                    err(f"{where}: ru/uk translation missing")
        for c in loc["cities"]:
            if c["province"] not in loc["provinces"]:
                err(f"local.json: city {c['id']} has unknown province {c['province']}")

    for lang in langs:
        path = DATA / f"tts-fixes.{lang}.json"
        fixes = load(path.name) if path.exists() else None
        if fixes is not None and not (isinstance(fixes, dict) and all(
                isinstance(k, str) and isinstance(v, str) for k, v in fixes.items())):
            err(f"tts-fixes.{lang}.json must be an object of strings")

    # Narrator audio (tools/tts): every clip in data/audio.<lang>.json has its mp3.
    # Missing narration is not an error (those blocks use the device voice): see npm run tts -- --report.
    n_clips = 0
    for path in sorted(DATA.glob("audio.*.json")):
        lang = path.stem.split(".", 1)[1]
        m = load(path.name)
        if not isinstance(m, dict) or not isinstance(m.get("clips"), dict) or not m.get("voice") or not m.get("model"):
            err(f"{path.name}: needs voice, model and clips")
            continue
        for cid, clip in m["clips"].items():
            n_clips += 1
            if not (ROOT / "public" / "audio" / lang / f"{cid}.mp3").is_file():
                err(f"{path.name}: clip {cid} has no file public/audio/{lang}/{cid}.mp3")
            words = clip.get("words") if isinstance(clip, dict) else None
            if not isinstance(words, list) or not isinstance(clip.get("dur"), (int, float)) or any(
                    not (isinstance(w, list) and len(w) == 4 and w[0] < w[1] and w[2] <= w[3]) for w in words):
                err(f"{path.name}: clip {cid} has a bad dur/words")

    n_blocks = len(ids["en"])
    n_facts = sum(len(b["keyFacts"]) for c in (blocks["en"] or {}).get("chapters", []) for b in c["blocks"])
    if errors:
        print(f"FAILED: {len(errors)} error(s)")
        for e in errors:
            print("  -", e)
        return 1
    print(f"OK: {len(langs)} languages ({', '.join(langs)}), {n_blocks} blocks, {n_facts} EN key facts, {len(banks['en'])} questions" + (f", {n_clips} audio clips" if n_clips else ""))
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
