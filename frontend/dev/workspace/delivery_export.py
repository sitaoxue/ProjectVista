import io
import json
import sys

data = json.load(sys.stdin)

def word():
    from docx import Document
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Cm, Pt, RGBColor

    document = Document()
    page = document.sections[0]
    page.page_width, page.page_height = Cm(21), Cm(29.7)
    page.top_margin = page.bottom_margin = page.left_margin = page.right_margin = Cm(2.0)
    for name, size in [('Normal', 11), ('Title', 19), ('Heading 1', 14)]:
        style = document.styles[name]
        style.font.name = 'Times New Roman'
        style.font.size = Pt(size)
        style.font.bold = name != 'Normal'
        style.font.color.rgb = RGBColor.from_string('101F38')
        properties = style.element.get_or_add_rPr()
        fonts = properties.rFonts
        for attribute in ('asciiTheme', 'hAnsiTheme', 'eastAsiaTheme'):
            fonts.attrib.pop(qn('w:' + attribute), None)
        fonts.set(qn('w:eastAsia'), 'Arial Unicode MS')
        language = OxmlElement('w:lang')
        language.set(qn('w:eastAsia'), 'zh-CN')
        properties.append(language)
    normal = document.styles['Normal'].paragraph_format
    normal.line_spacing = 1.12
    normal.space_after = Pt(5)
    title = document.add_paragraph(data['name'], style='Title')
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.paragraph_format.keep_with_next = True

    def table(headers, rows, widths=None):
        layout = document.add_table(rows=1, cols=len(headers))
        layout.style = 'Table Grid'
        if widths:
            layout.autofit = False
            for column, width in zip(layout.columns, widths):
                column.width = Cm(width)
        head = layout.rows[0]
        head._tr.get_or_add_trPr().append(OxmlElement('w:tblHeader'))
        for cell, value in zip(head.cells, headers):
            cell.text = value
            properties = cell._tc.get_or_add_tcPr()
            shade = OxmlElement('w:shd')
            shade.set(qn('w:fill'), 'EAF1FB')
            properties.append(shade)
            cell.paragraphs[0].runs[0].bold = True
            cell.paragraphs[0].paragraph_format.keep_with_next = True
        for row in rows:
            cells = layout.add_row().cells
            for cell, value in zip(cells, row):
                cell.text = value or '待补充'
        if widths:
            for row in layout.rows:
                for cell, width in zip(row.cells, widths):
                    cell.width = Cm(width)
        document.add_paragraph().paragraph_format.space_after = Pt(0)

    table(['文档信息','内容'], data['meta'], [3.3,13.7])
    if data['kind'] == '交接文档':
        document.add_heading('交付物清单',1)
        table(['交付物','用途','引用来源'], [[r['name'],r['purpose'],r['source']] for r in data['deliverables']], [5.3,5.4,6.3])
    if data['sections']:
        if data['kind'] == '交接文档':
            document.add_heading('运行维护',1)
        table(['章节','内容'], [[r['title'],r['text']] for r in data['sections']], [3.3,13.7])
    if data['kind'] == '验收单':
        document.add_heading('验收清单',1)
        table(['验收项','验收依据','结果'], [[r['name'],r['basis'],r['result']] for r in data['acceptance']], [4,10,3])
        document.add_heading('验收结论',1)
        document.add_paragraph(data['conclusion'])
        document.add_paragraph(data['opinion'] or '验收意见待补充')
    document.add_heading('来源版本',1)
    if data['references']:
        table(['引用','版本','来源 ID'], [[r['label'],r['version'],r['id']] for r in data['references']], [6,2.7,8.3])
    else:
        document.add_paragraph('待补充')
    return document

def excel():
    from openpyxl import Workbook
    from openpyxl.styles import Alignment,Font,PatternFill
    from openpyxl.utils import get_column_letter

    workbook=Workbook()
    sheet=workbook.active
    sheet.title=data['sheet']
    sheet.append(data['headers'])
    for values in data['rows']:
        sheet.append(values)
    sheet.append(data['total'])
    last=sheet.max_row
    for row in sheet.iter_rows():
        for cell in row:
            if isinstance(cell.value,str):
                cell.data_type='s'
            highlighted=cell.row in (1,last)
            cell.font=Font(name='Calibri',size=11,bold=highlighted,color='101F38')
            if highlighted:
                cell.fill=PatternFill('solid',fgColor='EAF1FB')
            if cell.column in data['amountColumns'] and isinstance(cell.value,(int,float)):
                cell.number_format='#,##0.00'
    for index,header in enumerate(data['headers'],1):
        sheet.column_dimensions[get_column_letter(index)].width=max(19,len(header)*3)
    if 'note' in data:
        sheet.append([])
        sheet.append([data['label'],data['note']])
        note=sheet.cell(sheet.max_row,2)
        note.data_type='s'
        sheet.merge_cells(start_row=note.row,start_column=2,end_row=note.row,end_column=len(data['headers']))
        note.alignment=Alignment(wrap_text=True,vertical='top')
        sheet.row_dimensions[note.row].height=42
    sheet.auto_filter.ref=f'A1:{get_column_letter(sheet.max_column)}{last-1}'
    sheet.freeze_panes='B2'
    return workbook

buffer=io.BytesIO()
(word() if sys.argv[1]=='docx' else excel()).save(buffer)
sys.stdout.buffer.write(buffer.getvalue())
