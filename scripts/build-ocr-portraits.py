"""从罗德指数公开目录生成截图导入使用的头像图集。依赖 Pillow。"""

import argparse
import json
from pathlib import Path

from PIL import Image


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="罗德指数的 public 目录")
    source = parser.parse_args().source
    data = Path(__file__).resolve().parents[1] / "src" / "data"
    season = json.loads((data / "season.json").read_text(encoding="utf-8"))["operators"]
    directory = json.loads((source / "data" / "operators.json").read_text(encoding="utf-8"))
    avatars = {entry["name"]: entry["avatar"] for entry in directory}
    keys = [key for key, operator in season.items() if operator["name"] in avatars]
    if not keys:
        raise ValueError("头像目录与当前赛季干员没有交集")

    size, columns = 120, 16
    rows = (len(keys) + columns - 1) // columns
    atlas = Image.new("RGBA", (columns * size, rows * size))
    for index, key in enumerate(keys):
        path = source / avatars[season[key]["name"]].lstrip("/")
        with Image.open(path) as avatar:
            tile = avatar.convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
            atlas.paste(tile, (index % columns * size, index // columns * size))

    output = data / "ocr"
    atlas.save(output / "operator-portraits.webp", quality=88, method=6)
    index = {"columns": columns, "rows": rows, "size": size, "ids": keys}
    (output / "operator-portraits.json").write_text(json.dumps(index, indent=2) + "\n", encoding="utf-8")
    print(f"已生成 {len(keys)} 个干员头像")


if __name__ == "__main__":
    main()
