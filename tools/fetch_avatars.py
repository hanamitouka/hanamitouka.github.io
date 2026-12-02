#!/usr/bin/env python3
"""从 PRTS Wiki 抓取干员名单与头像。

素材来源：https://prts.wiki/w/干员一览 （CC BY-NC-SA）
头像文件按 MediaWiki 的 md5 分目录规则直接拼接，失败时回退到干员页解析。
"""
from __future__ import annotations

import concurrent.futures
import hashlib
import html
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AVATAR_DIR = ROOT / "assets" / "avatars"
LIST_URL = "https://prts.wiki/w/%E5%B9%B2%E5%91%98%E4%B8%80%E8%A7%88"
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

sys.stdout.reconfigure(encoding="utf-8")


def fetch(url: str, referer: str = "https://prts.wiki/", timeout: int = 30) -> bytes:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": UA,
            "Referer": referer,
            "Accept-Language": "zh-CN,zh;q=0.9",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def avatar_url(name: str, thumb: bool = False) -> str:
    fn = f"头像_{name}.png"
    digest = hashlib.md5(fn.encode("utf-8")).hexdigest()
    prefix = "thumb/" if thumb else ""
    return (
        f"https://media.prts.wiki/{prefix}{digest[0]}/{digest[:2]}/"
        f"{urllib.parse.quote(fn)}"
    )


def attr(tag: str, key: str) -> str:
    m = re.search(rf'{key}="([^"]*)"', tag)
    return html.unescape(m.group(1)) if m else ""


def parse_rows(page: str) -> list[dict]:
    rows: list[dict] = []
    seen: set[str] = set()
    for tag in re.findall(r"<div[^>]*data-char-id=\"[^\"]*\"[^>]*>", page):
        char_id = attr(tag, "data-char-id")
        name = attr(tag, "data-zh")
        if not char_id or not name or char_id in seen:
            continue
        seen.add(char_id)
        try:
            rarity = int(attr(tag, "data-rarity") or 0) + 1
        except ValueError:
            rarity = 0
        rows.append(
            {
                "id": char_id,
                "name": name,
                "rarity": max(0, min(6, rarity)),
                "prof": attr(tag, "data-profession"),
                "pos": attr(tag, "data-position"),
                "nation": attr(tag, "data-nation"),
                "race": attr(tag, "data-race"),
                "en": attr(tag, "data-en"),
                "file": "",
            }
        )
    return rows


def safe_stem(char_id: str) -> str:
    stem = re.sub(r"[^0-9A-Za-z_-]", "_", char_id)
    return stem or hashlib.md5(char_id.encode()).hexdigest()


def sniff_size(data: bytes) -> tuple[int, int] | None:
    if len(data) < 24 or data[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    width = int.from_bytes(data[16:20], "big")
    height = int.from_bytes(data[20:24], "big")
    return width, height


def fallback_avatar(name: str) -> str | None:
    """预测失败时，去干员页找「头像_xxx.png」原图。"""
    try:
        page = fetch(f"https://prts.wiki/w/{urllib.parse.quote(name)}").decode(
            "utf-8", "replace"
        )
    except Exception:
        return None
    candidates = []
    for url in re.findall(r'https://media\.prts\.wiki/[^"\']+?\.png', page):
        if "/thumb/" in url or "px-" in url:
            continue
        path = urllib.parse.unquote(url)
        filename = path.rsplit("/", 1)[-1]
        if filename.startswith("头像_"):
            candidates.append((filename == f"头像_{name}.png", url))
    if not candidates:
        return None
    candidates.sort(key=lambda item: not item[0])
    return candidates[0][1]


def download_one(row: dict, retries: int = 3) -> dict:
    url = avatar_url(row["name"])
    last_error = None
    for attempt in range(retries):
        try:
            data = fetch(url)
            size = sniff_size(data)
            if size:
                dest = AVATAR_DIR / f"{safe_stem(row['id'])}.png"
                dest.write_bytes(data)
                row = dict(row)
                row["file"] = f"assets/avatars/{dest.name}"
                row["px"] = f"{size[0]}x{size[1]}"
                return {"ok": True, "row": row}
            last_error = f"not png ({len(data)} bytes)"
        except urllib.error.HTTPError as exc:
            last_error = f"HTTP {exc.code}"
            if exc.code == 404:
                break
        except Exception as exc:  # noqa: BLE001
            last_error = str(exc)
        time.sleep(0.4 * (attempt + 1))

    alt = fallback_avatar(row["name"])
    if alt:
        try:
            data = fetch(alt)
            size = sniff_size(data)
            if size:
                dest = AVATAR_DIR / f"{safe_stem(row['id'])}.png"
                dest.write_bytes(data)
                row = dict(row)
                row["file"] = f"assets/avatars/{dest.name}"
                row["px"] = f"{size[0]}x{size[1]}"
                return {"ok": True, "row": row, "via": "page"}
        except Exception as exc:  # noqa: BLE001
            last_error = f"fallback: {exc}"
    return {"ok": False, "row": row, "error": last_error}


def main() -> None:
    AVATAR_DIR.mkdir(parents=True, exist_ok=True)
    print("拉取干员一览…")
    page = fetch(LIST_URL).decode("utf-8", "replace")
    rows = parse_rows(page)
    print(f"解析到 {len(rows)} 名干员，开始下载头像…")

    results = []
    done = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(download_one, row) for row in rows]
        for future in concurrent.futures.as_completed(futures):
            result = future.result()
            results.append(result)
            done += 1
            if done % 25 == 0 or done == len(rows):
                print(f"  {done}/{len(rows)}")

    good = sorted(
        (r["row"] for r in results if r["ok"]),
        key=lambda r: (-r["rarity"], r["name"]),
    )
    failed = [r for r in results if not r["ok"]]

    manifest = {
        "source": "https://prts.wiki/w/干员一览",
        "license": "CC BY-NC-SA 4.0",
        "fetched": time.strftime("%Y-%m-%d"),
        "count": len(good),
        "operators": good,
    }
    (ROOT / "js" / "operators.js").write_text(
        "// 由 tools/fetch_avatars.py 生成；素材来源 PRTS Wiki（CC BY-NC-SA）\n"
        "window.OPERATORS = "
        + json.dumps(good, ensure_ascii=False, indent=1)
        + ";\n",
        encoding="utf-8",
    )
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "operators.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8"
    )

    print(f"完成：{len(good)} 张头像成功，{len(failed)} 张失败。")
    for item in failed[:20]:
        print("  失败：", item["row"]["name"], item["row"]["id"], item.get("error"))


if __name__ == "__main__":
    main()
