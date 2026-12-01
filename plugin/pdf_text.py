"""Extract text for a small page window from one PDF.

Usage: python pdf_text.py <source.pdf> <start-page-1-based> <count>

Prints one JSON line:
  {"pages": <total>, "start": <start>, "texts": [{"page": n, "text": "..."}]}
Requires PyMuPDF (`pip install pymupdf`), which ships with this desktop setup.
"""
import json
import sys

import fitz


def main() -> int:
    source, start_text, count_text = sys.argv[1], sys.argv[2], sys.argv[3]
    start = max(1, int(start_text))
    count = max(1, min(4, int(count_text)))
    document = fitz.open(source)
    try:
        total = document.page_count
        first = min(start, total)
        last = min(total, first + count - 1)
        texts = []
        for page_number in range(first, last + 1):
            page = document.load_page(page_number - 1)
            texts.append({"page": page_number, "text": page.get_text("text")})
        print(json.dumps({"pages": total, "start": first, "texts": texts}, ensure_ascii=False))
        return 0
    finally:
        document.close()


if __name__ == "__main__":
    raise SystemExit(main())
