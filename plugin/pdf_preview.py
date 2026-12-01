"""Build a small first-N-page PDF for DSH library previews.

Usage: python pdf_preview.py <source.pdf> <output.pdf> <max-pages>

Prints a JSON line with the total page count and the number of pages copied.
Requires PyMuPDF (`pip install pymupdf`), which ships with this desktop setup.
"""
import json
import sys

import fitz


def main() -> int:
    source, output, limit_text = sys.argv[1], sys.argv[2], sys.argv[3]
    limit = max(1, int(limit_text))
    document = fitz.open(source)
    try:
        total = document.page_count
        copied = min(limit, total)
        preview = fitz.open()
        try:
            if copied > 0:
                preview.insert_pdf(document, from_page=0, to_page=copied - 1)
            preview.save(output, garbage=3, deflate=True)
        finally:
            preview.close()
        print(json.dumps({"pages": total, "previewPages": copied}))
        return 0
    finally:
        document.close()


if __name__ == "__main__":
    raise SystemExit(main())
