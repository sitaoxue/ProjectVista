"""Create the downloadable example originals for the local simulator."""
import sys
from io import BytesIO
from pathlib import Path
from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm
from PIL import Image, ImageDraw
from openpyxl import Workbook
from reportlab.pdfgen import canvas

folder = Path(sys.argv[1])
folder.mkdir(parents=True, exist_ok=True)
doc = Document()
for text in ["生产工单日报", "需求来源：生产业务访谈。", "使用工厂和产线作为筛选项。", "按日期、工厂、生产线汇总工单产量。"]:
    doc.add_paragraph(text)
if not (folder / "daily-doc").exists():
    doc.save(folder / "daily-doc")
book = Workbook()
sheet = book.active
sheet.title = "指标口径"
sheet.append(["指标", "口径"])
sheet.append(["计划产量", "工单下达的计划数量。"])
sheet.append(["实际产量", "工单实际完成数量。"])
if not (folder / "daily-sheet").exists():
    book.save(folder / "daily-sheet")
pdf = canvas.Canvas(str(folder / "daily-pdf"))
pdf.drawString(52, 760, 'Daily report interview')
pdf.drawString(52, 738, 'Confirm which business date applies to work orders spanning shifts.')
pdf.showPage()
if not (folder / "daily-pdf").exists():
    pdf.save()

layout_path = folder / "demo-word-layout"
if not layout_path.exists():
    layout = Document()
    for name in ("Normal", "Title", "Heading 1", "Header", "Footer"):
        style = layout.styles[name]
        style.font.name = "Arial Unicode MS"
        fonts = style.element.get_or_add_rPr().rFonts
        for attribute in list(fonts.attrib):
            if attribute.lower().endswith("theme"):
                del fonts.attrib[attribute]
        fonts.set(qn("w:eastAsia"), "Arial Unicode MS")
    section = layout.sections[0]
    section.header.paragraphs[0].text = "项目全流程　Word 格式验收"
    footer = section.footer.paragraphs[0]
    footer.add_run("页码 ")
    field = OxmlElement("w:fldSimple")
    field.set(qn("w:instr"), "PAGE")
    footer._p.append(field)
    layout.add_heading("生产工单日报版式样例", 0)
    layout.add_paragraph("第一页　中文正文、标题、表格与图片")
    table = layout.add_table(rows=3, cols=2)
    table.style = "Table Grid"
    for row, values in zip(table.rows, [("指标", "口径"), ("计划产量", "按工厂汇总"), ("实际产量", "按产线汇总")]):
        for cell, value in zip(row.cells, values):
            cell.text = value
    picture = Image.new("RGB", (550, 160), "#eff5ff")
    draw = ImageDraw.Draw(picture)
    for x, bar_height in ((45, 70), (140, 90), (235, 110), (330, 78), (425, 121)):
        draw.rectangle((x, 138 - bar_height, x + 45, 138), fill="#2563eb")
    png = BytesIO()
    picture.save(png, format="PNG")
    png.seek(0)
    layout.add_picture(png, width=Cm(13))
    layout.add_page_break()
    layout.add_heading("第二页：页眉页脚检查", level=1)
    layout.add_paragraph("分页后的中文段落。页眉和页码应继续显示。")
    layout.save(layout_path)
