"""从罗德指数公开目录生成识别图集和全尺寸展示头像。依赖 Pillow。"""

import argparse
import json
from pathlib import Path

from PIL import Image


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="罗德指数的 public 目录")
    source = parser.parse_args().source
    data = Path(__file__).resolve().parents[1] / "src" / "data"
    output = data / "ocr"
    portraits = output / "operator-images"
    season = json.loads((data / "season.json").read_text(encoding="utf-8"))["operators"]
    directory = json.loads((source / "data" / "operators.json").read_text(encoding="utf-8"))
    avatars = {entry["name"]: entry["avatar"] for entry in directory}
    sources = {}
    for key, operator in season.items():
        avatar = avatars.get(operator["name"])
        portrait = source / avatar.lstrip("/") if avatar else None
        if portrait is None or not portrait.is_file():
            portrait = portraits / f"{key}.webp"
        if portrait.is_file():
            sources[key] = portrait
    if not sources:
        raise ValueError("头像目录与当前赛季干员没有交集")

    portraits.mkdir(exist_ok=True)
    size, columns = 120, 16
    rows = (len(sources) + columns - 1) // columns
    atlas = Image.new("RGBA", (columns * size, rows * size))
    for index, (key, path) in enumerate(sources.items()):
        with Image.open(path) as avatar:
            full_size = avatar.convert("RGBA")
            destination = portraits / f"{key}.webp"
            if path != destination:
                full_size.save(destination, lossless=True, method=4)
            tile = full_size.resize((size, size), Image.Resampling.LANCZOS)
            atlas.paste(tile, (index % columns * size, index // columns * size))

    atlas.save(output / "operator-portraits.webp", quality=88, method=6)
    index = {"columns": columns, "rows": rows, "size": size, "ids": list(sources)}
    (output / "operator-portraits.json").write_text(json.dumps(index, indent=2) + "\n", encoding="utf-8")
    print(f"已生成 {len(sources)} 个干员头像")


if __name__ == "__main__":
    main()
