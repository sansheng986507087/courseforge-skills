"""Minimal deterministic WordprocessingML with native paragraphs and tables."""
from io import BytesIO
from xml.sax.saxutils import escape
from zipfile import ZIP_STORED, ZipFile, ZipInfo

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
P = "http://schemas.openxmlformats.org/package/2006/relationships"
TYPES = "application/vnd.openxmlformats-officedocument.wordprocessingml."
PAGE_WIDTH = 9360


def styles():
    parts = []
    for key, name, half_points, bold, color, before, after in (
        ("Normal", "Normal", 24, False, "172E34", 0, 120),
        ("Title", "Title", 38, True, "000000", 0, 130),
        ("Heading1", "heading 1", 30, True, "000000", 210, 110),
        ("Heading2", "heading 2", 28, True, "000000", 160, 100),
        ("Heading3", "heading 3", 26, True, "000000", 140, 90),
        ("Caption", "caption", 21, False, "465E68", 70, 100),
        ("Subject", "Subject", 22, True, "116A61", 0, 85),
        ("TableText", "Table Text", 22, False, "172E34", 0, 0),
        ("TableHead", "Table Head", 22, True, "FFFFFF", 0, 0),
        ("GridCell", "Grid Cell", 8, False, "172E34", 0, 0),
    ):
        heading = key.startswith("Heading")
        base = '' if key == "Normal" else '<w:basedOn w:val="Normal"/>'
        default = ' w:default="1"' if key == "Normal" else ""
        keep = "<w:keepNext/>" if heading or key in ("Title", "Subject", "TableHead") else ""
        outline = f'<w:outlineLvl w:val="{int(key[-1])-1}"/>' if heading else ""
        typeface = "Microsoft YaHei" if bold else "SimSun"
        parts.append(
            f'<w:style w:type="paragraph"{default} w:styleId="{key}"><w:name w:val="{name}"/>{base}'
            f'<w:next w:val="Normal"/><w:qFormat/><w:pPr>{keep}<w:widowControl/>'
            f'<w:spacing w:before="{before}" w:after="{after}" w:line="264" w:lineRule="auto"/>'
            f'{outline}</w:pPr><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" '
            f'w:eastAsia="{typeface}"/>' + ('<w:b/>' if bold else '') +
            f'<w:color w:val="{color}"/><w:sz w:val="{half_points}"/>'
            f'<w:lang w:val="en-US" w:eastAsia="zh-CN"/></w:rPr></w:style>')
    return f'<w:styles xmlns:w="{W}">' + "".join(parts) + '</w:styles>'


def paragraph(text, style="Normal", props="", field=None):
    words = escape(text).replace("\n", '</w:t><w:br/><w:t xml:space="preserve">')
    if field is not None:
        words = f"<!--FIELD-{field}-->"
    return (f'<w:p><w:pPr><w:pStyle w:val="{style}"/>{props}</w:pPr>'
            f'<w:r><w:t xml:space="preserve">{words}</w:t></w:r></w:p>')


def table(block):
    grid = block["type"] == "grid"
    rows = block["cells"] if grid else [block["headers"]] + block["rows"]
    cols = len(rows[0])
    weights = [1] * cols if grid else block["widths"]
    width = 310 * cols if grid else PAGE_WIDTH
    widths = [int(width * w / sum(weights)) for w in weights]
    widths[-1] += width - sum(widths)
    pad = 0 if grid else 86
    lines = "".join(f'<w:{edge} w:val="single" w:sz="6" w:color="C4D3D5"/>'
                    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"))
    margins = "".join(f'<w:{edge} w:w="{pad}" w:type="dxa"/>' for edge in ("top", "left", "bottom", "right"))
    xml = [f'<w:tbl><w:tblPr><w:tblW w:w="{width}" w:type="dxa"/><w:jc w:val="center"/>'
           f'<w:tblBorders>{lines}</w:tblBorders><w:tblLayout w:type="fixed"/>'
           f'<w:tblCellMar>{margins}</w:tblCellMar></w:tblPr><w:tblGrid>']
    xml.extend(f'<w:gridCol w:w="{size}"/>' for size in widths)
    xml.append('</w:tblGrid>')
    for i, row in enumerate(rows):
        head = i == 0 and not grid
        editable = any(isinstance(c, dict) for c in row)
        height = '<w:trHeight w:val="310" w:hRule="exact"/>' if grid else (
            '<w:trHeight w:val="760" w:hRule="atLeast"/>' if editable else '')
        repeat = '<w:tblHeader/>' if head else ''
        xml.append(f'<w:tr><w:trPr><w:cantSplit/>{height}{repeat}</w:trPr>')
        for j, value in enumerate(row):
            fill = ("217A98" if value == "1" else "FFFFFF") if grid else (
                "155B58" if head else ("F3F9F7" if i % 2 == 0 else "FFFFFF"))
            border = ""
            if grid and j in (cols // 2 - 1, cols // 2):
                side = "right" if j < cols // 2 else "left"
                border = f'<w:tcBorders><w:{side} w:val="dashed" w:sz="18" w:color="C53F22"/></w:tcBorders>'
            xml.append(f'<w:tc><w:tcPr><w:tcW w:w="{widths[j]}" w:type="dxa"/>{border}'
                       f'<w:shd w:val="clear" w:fill="{fill}"/><w:vAlign w:val="center"/></w:tcPr>')
            if grid:
                xml.append(paragraph("", "GridCell"))
            elif isinstance(value, dict):
                xml.append(paragraph("", "TableText", field=value["field"]))
            else:
                xml.append(paragraph(value, "TableHead" if head else "TableText"))
            xml.append("</w:tc>")
        xml.append("</w:tr>")
    xml.append("</w:tbl>")
    if grid:
        xml.append(paragraph(block["label"], "Caption", '<w:jc w:val="center"/>'))
    return "".join(xml)


def contents(blocks, lists):
    body = []
    for block in blocks:
        kind = block["type"]
        if kind == "heading":
            body.append(paragraph(block["text"], "Heading" + str(block["level"])))
        elif kind == "paragraph":
            body.append(paragraph(block["text"]))
        elif kind == "equation":
            body.append(paragraph(block["text"], props='<w:jc w:val="center"/>'))
        elif kind == "list":
            number = len(lists) + 1
            lists.append(f'<w:num w:numId="{number}"><w:abstractNumId w:val="0"/>'
                         '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>')
            props = f'<w:numPr><w:ilvl w:val="0"/><w:numId w:val="{number}"/></w:numPr>'
            body.extend(paragraph(t, props=props) for t in block["items"])
        elif kind == "callout":
            body.append(paragraph(block["title"], "Subject", '<w:spacing w:before="160"/>'))
            body.append(paragraph(block["text"]))
        else:
            body.append(table(block))
    return "".join(body)


def package(model):
    lists = []
    body = paragraph(model["audience"], "Subject") + paragraph(model["title"], "Title")
    body += paragraph(model["goal"]) + contents(model["blocks"], lists)
    if model["answers"]:
        body += "<!--ANSWERS-->" + paragraph("参考答案", "Title", "<w:pageBreakBefore/>")
        body += contents(model["answers"], lists) + "<!--END-ANSWERS-->"
    body += ('<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" '
             'w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>')
    members = {
        "[Content_Types].xml":
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            f'<Override PartName="/word/document.xml" ContentType="{TYPES}document.main+xml"/>'
            f'<Override PartName="/word/styles.xml" ContentType="{TYPES}styles+xml"/>'
            f'<Override PartName="/word/numbering.xml" ContentType="{TYPES}numbering+xml"/></Types>',
        "_rels/.rels":
            f'<Relationships xmlns="{P}"><Relationship Id="rId1" Type="{R}/officeDocument" '
            'Target="word/document.xml"/></Relationships>',
        "word/_rels/document.xml.rels":
            f'<Relationships xmlns="{P}"><Relationship Id="rId1" Type="{R}/styles" Target="styles.xml"/>'
            f'<Relationship Id="rId2" Type="{R}/numbering" Target="numbering.xml"/></Relationships>',
        "word/styles.xml": styles(),
        "word/numbering.xml":
            f'<w:numbering xmlns:w="{W}"><w:abstractNum w:abstractNumId="0">'
            '<w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/>'
            '<w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/>'
            '<w:pPr><w:tabs><w:tab w:val="num" w:pos="480"/></w:tabs>'
            '<w:ind w:left="480" w:hanging="480"/></w:pPr></w:lvl></w:abstractNum>'
            + "".join(lists) + '</w:numbering>',
        "word/document.xml": f'<w:document xmlns:w="{W}"><w:body>{body}</w:body></w:document>',
    }
    dst = BytesIO()
    with ZipFile(dst, "w") as archive:
        for name, xml in members.items():
            entry = ZipInfo(name, (2024, 1, 1, 0, 0, 0))
            entry.create_system = 0
            entry.compress_type = ZIP_STORED
            archive.writestr(entry, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + xml)
    return dst.getvalue()
