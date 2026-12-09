"""Extract a bounded set of source excerpts for the local development simulator."""
import json
import sys
from contextlib import closing
from pathlib import Path
from zipfile import ZipFile

kind, file, *mode = sys.argv[1:]
results = []

def check_archive():
    with ZipFile(file) as bundle:
        if sum(i.file_size for i in bundle.infolist()) > 128 * 1024 * 1024:
            raise ValueError("Document exceeds the extraction limit")


def preview(section, page):
    if kind == "PDF":
        from pypdfium2 import PdfDocument
        with PdfDocument(file) as document:
            if section == "page":
                if not 1 <= page <= len(document):
                    sys.exit(3)
                with closing(document[page - 1]) as selected:
                    scale = min(2, 1440 / max(selected.get_size()))
                    bitmap = selected.render(scale=scale)
                    try:
                        bitmap.to_pil().convert("RGB").save(sys.stdout.buffer, "JPEG", quality=88)
                    finally:
                        bitmap.close()
                return
            metadata = {"kind": kind, "pages": len(document)}
    else:
        check_archive()
        if kind == "DOCX":
            from docx import Document
            from docx.table import Table
            from docx.text.paragraph import Paragraph
            blocks = []
            for block in Document(file).iter_inner_content():
                if isinstance(block, Paragraph):
                    if block.text:
                        blocks.append({"kind": "paragraph", "text": block.text})
                elif isinstance(block, Table):
                    blocks.append({"kind": "table", "rows": [[cell.text for cell in row.cells] for row in block.rows]})
            metadata = {"kind": kind, "blocks": blocks}
        elif kind == "XLSX":
            from openpyxl import load_workbook
            with Path(file).open("rb") as stream:
                book = load_workbook(stream, read_only=True)
                try:
                    if section == "sheet":
                        if not 1 <= page <= len(book.worksheets):
                            sys.exit(3)
                        sheet = book.worksheets[page - 1]
                        # Some generators omit dimensions in the sheet XML.
                        # Include one extra row and column to detect truncation.
                        max_rows, max_columns = 200, 50
                        rows = []
                        truncated = (sheet.max_row or 0) > max_rows or (sheet.max_column or 0) > max_columns
                        for index, row in enumerate(sheet.iter_rows(max_row=min(sheet.max_row or max_rows + 1, max_rows + 1),
                                                                   max_col=min(sheet.max_column or max_columns + 1, max_columns + 1),
                                                                   values_only=True)):
                            cells = [str(getattr(value, "text", value)) if value is not None else "" for value in row]
                            truncated |= (index >= max_rows and any(cells)) or any(cells[max_columns:])
                            if index < max_rows:
                                rows.append(cells[:max_columns])
                        while rows and not any(rows[-1]):
                            rows.pop()
                        columns = max((i + 1 for row in rows for i, cell in enumerate(row) if cell), default=0)
                        metadata = {"rows": [row[:columns] for row in rows], "truncated": truncated}
                    else:
                        metadata = {"kind": kind, "sheets": book.sheetnames}
                finally:
                    book.close()
        else:
            sys.exit(3)
    print(json.dumps(metadata, ensure_ascii=False))


if mode:
    preview(mode[0], int(mode[1]))
    sys.exit(0)

def add(position, text):
    text = " ".join(str(text or "").split())
    if text and len(results) < 100:
        results.append({"position": position, "text": text[:1600]})

if kind == "PDF":
    from pypdf import PdfReader
    reader = PdfReader(file)
    for index, page in enumerate(reader.pages, 1):
        if index > 40:
            break
        add(f"第 {index} 页", page.extract_text())
else:
    check_archive()
    if kind == "DOCX":
        from docx import Document
        doc = Document(file)
        for index, paragraph in enumerate(doc.paragraphs, 1):
            add(f"第 {index} 段", paragraph.text)
        for tindex, table in enumerate(doc.tables, 1):
            for index, row in enumerate(table.rows, 1):
                add(f"表格 {tindex} · 第 {index} 行", " | ".join(cell.text for cell in row.cells))
    elif kind == "XLSX":
        from openpyxl import load_workbook
        with Path(file).open("rb") as stream:
            book = load_workbook(stream, read_only=True, data_only=True)
            for sheet in book.worksheets[:12]:
                for index, row in enumerate(sheet.iter_rows(max_row=100, max_col=25, values_only=True), 1):
                    add(f"工作表 {sheet.title} · 第 {index} 行", " | ".join(str(v) for v in row if v is not None))
            book.close()
if not results:
    sys.exit(2)
print(json.dumps(results, ensure_ascii=False))
