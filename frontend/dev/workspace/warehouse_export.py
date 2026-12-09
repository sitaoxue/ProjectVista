import io
import json
import sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

book = Workbook()
book.remove(book.active)
for title, headers, rows in json.load(sys.stdin):
    sheet = book.create_sheet(title)
    sheet.append(headers)
    for cell in sheet[1]:
        cell.fill = PatternFill("solid", fgColor="EAF1FB")
        cell.font = Font(bold=True, color="101F38")
        sheet.column_dimensions[cell.column_letter].width = 26
    for row in rows:
        sheet.append([str(value)[:32767] for value in row])
        for cell in sheet[sheet.max_row]:
            cell.data_type = "s"
    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = sheet.dimensions
buffer = io.BytesIO()
book.save(buffer)
sys.stdout.buffer.write(buffer.getvalue())
