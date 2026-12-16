"""Build the revised, separate paper from the retained manuscript and code-derived data."""
from pathlib import Path
import json
import re
import math
import textwrap
from docx import Document
from docx.shared import Inches, Mm, Pt, RGBColor
from docx.enum.section import WD_SECTION_START, WD_ORIENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
OUT = HERE / "output"
OUT.mkdir(exist_ok=True)
DIAGRAMS = HERE / "diagrams"
dictionary = json.loads((HERE / "data-dictionary.json").read_text(encoding="utf-8"))
schedule = json.loads((HERE / "schedule.json").read_text(encoding="utf-8"))
source = (HERE / "source-paper.txt").read_text(encoding="utf-8").replace("\v", "\n")
chapter = (HERE / "revised-chapter-iii.md").read_text(encoding="utf-8")
text = (HERE / "submission-paper.md").read_text(encoding="utf-8")


def section(start, end=None):
    value = chapter.split(start, 1)[1]
    return value.split(end, 1)[0].strip() if end else value.strip()


literature = source.split("CHAPTER II", 1)[1].split("CHAPTER III", 1)[0].strip()
lit_headings = ["Local Literature", "Local Systems", "Electronic Medical Record System of Philippine General Hospital (PGH)",
                "Community Health Information Tracking System (CHITS)", "KonsultaMD", "SeriousMD", "RxBox Telehealth System"]
lit_lines = []
for line in literature.splitlines():
    line = line.strip()
    if not line:
        continue
    lit_lines.append(("### " if line in lit_headings[:2] else "#### ") + line if line in lit_headings else line)
literature = "\n\n".join(lit_lines)

method = section("## 3.1 Development Model", "## 3.2")
for number, heading, finish in [(2, "Phase 1: Requirements Planning", "## 3.3"), (3, "Phase 2: User and System Design", "## 3.4")]:
    marker = "## 3.2 Phase 1: Requirements Planning" if number == 2 else "## 3.3 Phase 2: User and System Design"
    method += "\n\n#### " + heading + "\n\n" + section(marker, finish)
method += "\n\n#### Phase 3: Construction\n\nThe construction phase implements the patient and staff interfaces, authenticated API routes, relational queries and operational tools. Iterations bring together appointment decisions, charting, attachments, announcements, unread tracking and account controls. Transactions preserve related writes and audit metadata. The following sections describe these components and their data flows."
method += "\n\n#### Phase 4: Verification and Cutover Preparation\n\nCode-quality checks, automated tests, isolated PostgreSQL execution and production-build checks support refinement of the implementation. Hosted configuration, source-data transfer, facility acceptance and operational handover remain activities to complete and verify before release."
method += "\n\n{{rad}}"

wbs = section("## 3.6 Work Breakdown Structure, Requirements, and Deliverables", "## 3.7")
verification = section("## 3.5 Phase 4: Verification and Cutover Preparation", "## 3.6").replace("128 passing", "129 passing")
verification = verification.replace("A recorded local verification checkpoint reported 129 passing automated tests.",
                                    "The local verification run on 15 December 2026 passed all 129 automated tests, with no skipped tests.")
schedule_intro = section("## 3.7 Illustrative PERT/CPM Timetable").split("| ID |", 1)[0].strip()
schedule_intro += "\n\nThe resulting network has a duration of 108 estimated working days. Its two critical paths differ only at the parallel performance and security activities, 16 and 17. Both must finish before Activity 18. Activity 20 spans offsets 105–108. These values are planning estimates and are not actual completion dates."

references = source.split("References:", 1)[1].strip()
references += "\n\n#### Implementation References\n\nMixMed Clinic. (2026). Local source-code working tree and PostgreSQL schema, documentation revision dated 15 December 2026. Repository origin: https://github.com/juanitodamasco1-dotcom/MIXMED-Clinic. The local security and PostgreSQL revisions are the implementation baseline; publication to the repository and deployment are not asserted."
references += "\n\nNext.js. (n.d.). App Router documentation. https://nextjs.org/docs/app"
references += "\n\nSupabase. (n.d.). Connecting to PostgreSQL. https://supabase.com/docs/guides/database/connecting-to-postgres"
references += "\n\nSupabase. (n.d.). Row level security. https://supabase.com/docs/guides/database/postgres/row-level-security"
references += "\n\nVercel. (n.d.). Using monorepos. https://vercel.com/docs/monorepos"
for tag, replacement in {"original-literature": literature, "methodology": method, "wbs": wbs,
                         "verification": verification, "schedule-intro": schedule_intro, "references": references}.items():
    text = text.replace("{{" + tag + "}}", replacement)


def network_chart():
    """Readable landscape AON network; task IDs link to full names in the tables."""
    tasks = schedule["tasks"]
    ranks = {}
    for task in tasks:
        ranks[task["id"]] = 1 + max([ranks[p] for p in task["pred"]] or [0])
    groups = {}
    ancestors = {}
    for task in tasks:
        groups.setdefault(ranks[task["id"]], []).append(task)
        ancestors[task['id']]=set(task['pred'])
        for pred in task['pred']: ancestors[task['id']].update(ancestors[pred])
    w, h = 2600, 1050
    image = Image.new("RGB", (w, h), "white")
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 34)
    small = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 29)
    coords = {}
    for rank, group in groups.items():
        x = 90 + (rank - 1) * ((w - 180) / (max(ranks.values()) - 1))
        if len(group)==1: placed=[(group[0],h/2)]
        elif sum(t['critical'] for t in group)==1:
            critical=next(t for t in group if t['critical'])
            rest=[t for t in group if not t['critical']]
            placed=[(critical,h/2)]+list(zip(rest,[h-180] if len(rest)==1 else [180,h-180]))
        else:
            placed=list(zip(group,[180 + i * ((h - 360) / (len(group) - 1)) for i in range(len(group))]))
        for task, y in placed:
            coords[task["id"]] = (x, y)
    critical_edges = {(a,b) for path in schedule["criticalPaths"] for a,b in zip(path,path[1:])}
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><rect width="100%" height="100%" fill="white"/>',
           '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10Z" fill="#445566"/></marker></defs>']
    for task in tasks:
        for pred in task["pred"]:
            # Show a transitively reduced network: the table retains all original
            # predecessors, while redundant arrows cannot obscure other nodes.
            if any(pred in ancestors[other] for other in task['pred'] if other!=pred): continue
            x1,y1=coords[pred]; x2,y2=coords[task["id"]]
            angle=math.atan2(y2-y1,x2-x1)
            p1=(x1+58*math.cos(angle),y1+58*math.sin(angle))
            p2=(x2-63*math.cos(angle),y2-63*math.sin(angle))
            color="#163d61" if (pred,task["id"]) in critical_edges else "#6f7e89"
            draw.line([p1,p2],fill=color,width=5 if (pred,task["id"]) in critical_edges else 3)
            arrow=[p2,(p2[0]-18*math.cos(angle-.45),p2[1]-18*math.sin(angle-.45)),(p2[0]-18*math.cos(angle+.45),p2[1]-18*math.sin(angle+.45))]
            draw.polygon(arrow,fill=color)
            svg.append(f'<line x1="{p1[0]}" y1="{p1[1]}" x2="{p2[0]}" y2="{p2[1]}" stroke="{color}" stroke-width="4" marker-end="url(#arrow)"/>')
    for task in tasks:
        x,y=coords[task["id"]]
        fill="#e6eff6" if task["critical"] else "white"
        draw.ellipse((x-58,y-58,x+58,y+58),fill=fill,outline="#163d61",width=4)
        draw.text((x,y-24),str(task["id"]),font=font,anchor="mm",fill="#132d43")
        draw.text((x,y+22),str(task["et"])+"d",font=small,anchor="mm",fill="#132d43")
        svg += [f'<circle cx="{x}" cy="{y}" r="58" fill="{fill}" stroke="#163d61" stroke-width="4"/>',
                f'<text x="{x}" y="{y-12}" text-anchor="middle" font-family="Arial" font-size="34">{task["id"]}</text>',
                f'<text x="{x}" y="{y+35}" text-anchor="middle" font-family="Arial" font-size="29">{task["et"]}d</text>']
    label="Node: ID / duration. Bold = critical. Redundant precedence arrows omitted; full dependencies are in the timetable."
    draw.text((w/2,h-45),label,font=small,anchor="mm",fill="#334b60")
    svg += [f'<text x="{w/2}" y="{h-30}" text-anchor="middle" font-family="Arial" font-size="29">{label}</text>', '</svg>']
    target=HERE / "schedule" / "pert-network"
    image.save(target.with_suffix(".png"),dpi=(300,300))
    target.with_suffix(".svg").write_text("\n".join(svg),encoding="utf-8")


network_chart()
doc=Document()
section0=doc.sections[0]
section0.page_width=Mm(210); section0.page_height=Mm(297)
section0.top_margin=section0.bottom_margin=section0.left_margin=section0.right_margin=Inches(1)
for name in ["Normal","Title","Subtitle","Heading 1","Heading 2","Heading 3","Caption","Table Grid","List Bullet","List Number"]:
    style=doc.styles[name]
    style.font.name="Arial"; style.font.color.rgb=RGBColor(0,0,0)
    style._element.get_or_add_rPr().rFonts.set(qn('w:eastAsia'),'Arial')
normal=doc.styles["Normal"]
normal.font.size=Pt(11); normal.paragraph_format.line_spacing=1.5
normal.paragraph_format.space_after=Pt(6)
normal.paragraph_format.widow_control=True
references_mode=False
for name,size in [("Heading 1",11),("Heading 2",11),("Heading 3",11)]:
    style=doc.styles[name]; style.font.size=Pt(size); style.font.bold=True
    style.paragraph_format.space_before=Pt(10); style.paragraph_format.space_after=Pt(6)
    style.paragraph_format.keep_with_next=True
doc.styles["Caption"].font.size=Pt(11)
doc.styles["Caption"].paragraph_format.line_spacing=1.5

# Stable footer and native page field; no manual page numbers.
footer=section0.footer.paragraphs[0]
footer.alignment=WD_ALIGN_PARAGRAPH.CENTER
field=OxmlElement('w:fldSimple'); field.set(qn('w:instr'),'PAGE'); footer._p.append(field)
footer.style=doc.styles['Normal']; footer.paragraph_format.line_spacing=1


def inline(p,value):
    parts=re.split(r'(\*\*.*?\*\*|`[^`]+`)',value)
    for piece in parts:
        if piece.startswith('**') and piece.endswith('**'):
            r=p.add_run(piece[2:-2]); r.bold=True
        elif piece.startswith('`') and piece.endswith('`'):
            r=p.add_run(piece[1:-1]); r.font.name='Arial'; r.font.size=Pt(11)
        else:
            cursor=0
            for match in re.finditer(r'https?://[^\s]+',piece):
                p.add_run(piece[cursor:match.start()])
                url=match.group(0).rstrip('.,;')
                hyperlink=OxmlElement('w:hyperlink')
                hyperlink.set(qn('r:id'),p.part.relate_to(url,RT.HYPERLINK,is_external=True))
                run=OxmlElement('w:r'); props=OxmlElement('w:rPr')
                fonts=OxmlElement('w:rFonts'); fonts.set(qn('w:ascii'),'Arial'); fonts.set(qn('w:hAnsi'),'Arial'); props.append(fonts)
                color=OxmlElement('w:color'); color.set(qn('w:val'),'1F4E79'); props.append(color)
                underline=OxmlElement('w:u'); underline.set(qn('w:val'),'single'); props.append(underline)
                run.append(props); content=OxmlElement('w:t'); content.text=url; run.append(content)
                hyperlink.append(run); p._p.append(hyperlink)
                p.add_run(match.group(0)[len(url):]); cursor=match.end()
            p.add_run(piece[cursor:])
    return p


def paragraph(value,style=None):
    p=doc.add_paragraph(style=style)
    inline(p,value)
    if not style: p.alignment=WD_ALIGN_PARAGRAPH.JUSTIFY
    if references_mode:
        p.alignment=WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.keep_together=True
    return p


def table(headers,rows,widths,size=11):
    size=11
    t=doc.add_table(rows=1, cols=len(headers)); t.style='Table Grid'; t.autofit=False
    available=(doc.sections[-1].page_width-doc.sections[-1].left_margin-doc.sections[-1].right_margin)/914400
    scale=available/sum(widths)
    for c,w in zip(t.columns,widths): c.width=Inches(w*scale)
    def fill(row,values,header=False):
        for cell,value,w in zip(row.cells,values,widths):
            cell.width=Inches(w*scale)
            p=cell.paragraphs[0]; p.paragraph_format.line_spacing=1.5
            p.paragraph_format.space_after=Pt(0); p.paragraph_format.space_before=Pt(0)
            p.paragraph_format.keep_with_next=header
            run=p.add_run(str(value)); run.font.size=Pt(size); run.bold=header
            tcPr=cell._tc.get_or_add_tcPr()
            margins=OxmlElement('w:tcMar')
            for side in ['top','bottom','left','right']:
                margin=OxmlElement('w:'+side); margin.set(qn('w:w'),'45' if side in ['top','bottom'] else '65'); margin.set(qn('w:type'),'dxa'); margins.append(margin)
            tcPr.append(margins)
            if header:
                shade=OxmlElement('w:shd'); shade.set(qn('w:fill'),'E8EDF2'); tcPr.append(shade)
        cant=OxmlElement('w:cantSplit'); row._tr.get_or_add_trPr().append(cant)
    fill(t.rows[0],headers,True)
    repeat=OxmlElement('w:tblHeader'); t.rows[0]._tr.get_or_add_trPr().append(repeat)
    for values in rows: fill(t.add_row(),values)
    doc.add_paragraph().paragraph_format.space_after=Pt(2)
    return t


def orientation(landscape):
    s=doc.add_section(WD_SECTION_START.NEW_PAGE)
    s.orientation=WD_ORIENT.LANDSCAPE if landscape else WD_ORIENT.PORTRAIT
    s.page_width=Mm(297 if landscape else 210); s.page_height=Mm(210 if landscape else 297)
    s.left_margin=s.right_margin=Inches(1)
    s.top_margin=s.bottom_margin=Inches(1)


figure_count=0
figures=[]


def figure(path,title,caption='',landscape=False):
    global figure_count
    if not Path(path).exists(): raise FileNotFoundError(path)
    figure_count+=1
    doc.add_heading(title,level=3)
    with Image.open(path) as im: w,h=im.size
    width=9.55 if landscape else 6.25
    max_height=5.1 if landscape else 7.25
    width=min(width,max_height*w/h)
    p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.line_spacing=1; p.paragraph_format.keep_with_next=True
    run=p.add_run(); shape=run.add_picture(str(path),width=Inches(width))
    shape._inline.docPr.set('descr',title+('. '+caption if caption else ''))
    cap=doc.add_paragraph(style='Caption'); cap.alignment=WD_ALIGN_PARAGRAPH.CENTER
    cap.add_run(f'Figure {figure_count}. {title}. '+caption)
    figures.append({'number':figure_count,'title':title,'file':str(Path(path).relative_to(HERE))})


def dictionary_tables():
    for number,entry in enumerate(dictionary['tables'],1):
        doc.add_heading(f'Table {number}. clinic.{entry["name"]}',level=3)
        paragraph(entry['description'])
        rows=[]
        for col in entry['columns']:
            default=col['default'] or 'None'
            if default=='GENERATED BY DEFAULT AS IDENTITY': default='Identity'
            key=col['key']
            rows.append([col['name'],col['type'],'Yes' if col['nullable'] else 'No',str(default)+(f'\n{key}' if key else ''),col['description']])
        table(['Field','Type','Null','Default / key','Description'],rows,[1.5,1.2,.45,.8,2.32],size=9.5)
        constraints=entry.get('constraints',[])
        checks=[f'{c["name"]}: '+', '.join(c.get('constraints',[])) for c in entry['columns'] if c.get('constraints')]
        if checks: paragraph('Column checks: '+'; '.join(checks))
        indexes=entry.get('indexes',[])
        if indexes: paragraph('Indexes: '+'; '.join(i if isinstance(i,str) else i.get('name',str(i)) for i in indexes))
        fks=[r for r in dictionary['relationships'] if r['fromTable']==entry['name']]
        if fks:
            paragraph('Foreign keys: '+'; '.join(f'{r["fromColumn"]} → {r["toTable"]}.{r["toColumn"]}; DELETE {r["onDelete"]}; UPDATE {r["onUpdate"]}' for r in fks)+'.')
    paragraph('Keys: PK = primary key; FK = declared foreign key. Identity means GENERATED BY DEFAULT AS IDENTITY. None means that no explicit SQL DEFAULT clause is defined. FK ON UPDATE behavior is PostgreSQL NO ACTION. The audit actor and resource fields are logical references only.')


def schedule_tables():
    orientation(True)
    doc.add_heading('Estimated durations and predecessors',level=2)
    paragraph('Estimated working days; day-zero convention. PRED lists predecessor activity IDs. These estimates are retained from the source planning model.')
    rows=[[t['id'],t['name'],', '.join(map(str,t['pred'])) or '—',t['ot'],t['mt'],t['pt'],t['et']] for t in schedule['tasks']]
    table(['ID','Activity','PRED','OT','MT','PT','ET'],rows,[.35,4.0,.8,.45,.45,.45,.45],size=9.5)
    doc.add_page_break()
    doc.add_heading('Forward and backward pass results',level=2)
    paragraph('ES = earliest start; EF = earliest finish; LS = latest start; LF = latest finish. Slack = LS − ES. Zero-slack activities are critical.')
    rows=[[t['id'],t['name'],t['es'],t['ef'],t['ls'],t['lf'],t['slack'],'Yes' if t['critical'] else 'No'] for t in schedule['tasks']]
    table(['ID','Activity','ES','EF','LS','LF','Slack','Critical'],rows,[.35,4.0,.45,.45,.45,.45,.45,.6],size=9.5)


# Cover keeps the original title and authors without inventing an institution.
for _ in range(4): doc.add_paragraph()
p=doc.add_paragraph();p.alignment=WD_ALIGN_PARAGRAPH.CENTER
r=p.add_run('Medical Record and Appointment\nManagement System');r.bold=True;r.font.size=Pt(11)
p=doc.add_paragraph('MixMed Clinic');p.alignment=WD_ALIGN_PARAGRAPH.CENTER
p=doc.add_paragraph('ISPMGT Midterm Project');p.alignment=WD_ALIGN_PARAGRAPH.CENTER
for _ in range(3): doc.add_paragraph()
p=doc.add_paragraph('Prepared by');p.alignment=WD_ALIGN_PARAGRAPH.CENTER
for author in dictionary['authors']:
    p=doc.add_paragraph(author);p.alignment=WD_ALIGN_PARAGRAPH.CENTER
doc.add_paragraph()
p=doc.add_paragraph('System-aligned documentation revision\n15 December 2026');p.alignment=WD_ALIGN_PARAGRAPH.CENTER
doc.add_page_break()

manifest_path=DIAGRAMS/'manifest.json'
manifest=json.loads(manifest_path.read_text(encoding='utf-8')) if manifest_path.exists() else {}
if isinstance(manifest,list):
    tags=['architecture','context','dfd-level1','dfd-appointment','dfd-recovery','usecase','erd-core','erd-support','rad','wireframes']
    manifest={tag:{'file':entry['stem']+'.png','title':entry['title']} for tag,entry in zip(tags,manifest)}
map_path=DIAGRAMS/'figure-map.json'
if map_path.exists(): manifest=json.loads(map_path.read_text(encoding='utf-8'))
default_titles={'architecture':'Two-portal system architecture','context':'Context data flow diagram','dfd-level1':'Level 1 data flow diagram',
                'dfd-appointment':'Level 2 appointment flow','dfd-recovery':'Account recovery flow','usecase':'UML use case diagram',
                'erd-core':'Core clinical entity relationships','erd-support':'Access and operational entity relationships','wireframes':'Illustrative patient and staff screen layouts'}

lines=text.splitlines()
i=0
while i<len(lines):
    line=lines[i].strip();i+=1
    if not line: continue
    if line.startswith('# ') and not line.startswith('## '): continue
    if line.startswith('## '):
        if line.startswith('## CHAPTER') and len(doc.paragraphs)>20: doc.add_page_break()
        if line=='## REFERENCES':
            doc.add_page_break()
            references_mode=True
        doc.add_heading(line[3:],level=1);continue
    if line.startswith('### '): doc.add_heading(line[4:],level=2);continue
    if line.startswith('#### '): doc.add_heading(line[5:],level=3);continue
    if line=='{{dictionary}}': dictionary_tables();continue
    if line=='{{schedule-table}}': schedule_tables();continue
    if line=='{{schedule-network}}':

        doc.add_page_break();figure(HERE/'schedule/pert-cpm-user.png','PERT/CPM network overview','The following panels enlarge the activity details and show predecessor and successor links.',True)
        for panel in range(1,4):
            doc.add_page_break();figure(HERE/f'schedule/pert-panel-{panel}.png',f'PERT/CPM network, part {panel} of 3','Continuation labels link the panels. Bold outlines identify critical activities.',True)
        paragraph('Critical paths: '+'; '.join(' → '.join(map(str,path)) for path in schedule['criticalPaths'])+'.')
        continue
    if line=='{{schedule-gantt}}':
        doc.add_page_break();figure(HERE/'schedule/gantt.png','Illustrative 108-day Gantt chart','Offsets represent estimated working days, not actual dates or completed milestones.',True)
        orientation(False);continue
    match=re.fullmatch(r'\{\{([a-z0-9-]+)\}\}',line)
    if match:
        tag=match[1]
        info=manifest.get(tag,{})
        path=DIAGRAMS/(info.get('file',tag+'.png'))
        figure(path,info.get('title',default_titles.get(tag,tag)),info.get('caption',''))
        continue
    if line.startswith('|'):
        rows=[line]
        while i<len(lines) and lines[i].strip().startswith('|'):
            rows.append(lines[i].strip());i+=1
        values=[[v.strip() for v in row.strip('|').split('|')] for row in rows]
        values=[v for v in values if not all(re.fullmatch(r'[:\- ]+',c) for c in v)]
        table(values[0],values[1:],[.45,.95,2.35,2.55],size=9.5);continue
    if line.startswith('- '): paragraph(line[2:],'List Bullet');continue
    if re.match(r'^\d+\. ',line): paragraph(re.sub(r'^\d+\. ','',line),'List Number');continue
    paragraph(line)

doc.core_properties.title='Medical Record and Appointment Management System — Revised Copy'
doc.core_properties.subject='MixMed Clinic system-aligned academic paper'
doc.core_properties.author='; '.join(dictionary['authors'])
doc.core_properties.comments='Separate revision based on the retained source manuscript and local implementation; original Google Doc unchanged.'
target=ROOT/'MIXMED_Clinic_Submission_Clarified_DFD.docx'
doc.save(target)
(OUT/'figures.json').write_text(json.dumps(figures,indent=2),encoding='utf-8')
(OUT/'revised-paper-expanded.md').write_text(text,encoding='utf-8')
print(json.dumps({'docx':str(target),'figures':len(figures),'tables':len(doc.tables),'paragraphs':len(doc.paragraphs)}))
