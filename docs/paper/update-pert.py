from pathlib import Path
import json, shutil
from docx import Document
from docx.shared import Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH

root=Path(__file__).resolve().parents[2]
s=json.loads((root/'docs/paper/schedule.json').read_text())
# Values transcribed from the supplied node diagram: ES,duration,EF,LS,slack,LF.
values=[(0,7,7,0,0,7),(7,6,13,7,0,13),(7,5,12,8,1,13),(13,5,18,13,0,18),(18,8,26,19,1,27),(18,9,27,24,6,33),(18,9,27,18,0,27),(27,6,33,27,0,33),(33,12,45,33,0,45),(45,11,56,45,0,56),(56,15,71,56,0,71),(56,13,69,61,5,74),(71,11,82,71,0,82),(71,8,79,74,3,82),(82,10,92,82,0,92),(92,6,98,92,0,98),(92,6,98,92,0,98),(98,4,102,98,0,102),(102,3,105,102,0,105),(105,3,108,105,0,108)]
for t,v in zip(s['tasks'],values):
    assert tuple(t[k] for k in ['es','et','ef','ls','slack','lf'])==v,t['id']
    assert t['et']==(t['ot']+4*t['mt']+t['pt'])/6
    assert t['ef']==t['es']+t['et'] and t['lf']==t['ls']+t['et']
edges=[(1,2),(1,3),(2,4),(3,4),(4,5),(4,7),(4,6),(5,8),(7,8),(7,9),(6,9),(8,9),(9,10),(10,11),(10,12),(11,13),(11,14),(12,14),(13,15),(14,15),(15,16),(15,17),(16,18),(17,18),(18,19),(19,20)]
def closure(edges):
    result=set(edges)
    while True:
        more={(a,d) for a,b in result for c,d in result if b==c}
        if more<=result:return result
        result|=more
assert closure(edges)==closure([(p,t['id']) for t in s['tasks'] for p in t['pred']])
assert s['duration']==108 and all(sum(s['tasks'][i-1]['et'] for i in p)==108 for p in s['criticalPaths'])
target=root/'MIXMED_Clinic_Paper_Updated.docx'
shutil.copy2(target,root/'.runtime/Paper_before_PERT.docx')
doc=Document(target)
for i,p in enumerate(doc.paragraphs):
    if p.text.startswith('Figure 10. PERT/CPM'):
        picture=doc.paragraphs[i-1]
        assert picture._p.xpath('.//w:drawing')
        picture.clear();picture.alignment=WD_ALIGN_PARAGRAPH.CENTER
        picture.paragraph_format.keep_with_next=True
        picture.add_run().add_picture(str(root/'docs/paper/schedule/pert-cpm-user.png'),width=Inches(9.55))
        p.text='Figure 10. PERT/CPM activity-on-node network. Top row: ES | Duration | EF. Bottom row: LS | Slack | LF. Thick borders and bold arrows show the two critical paths. Total estimated duration: 108 working days. Redundant precedence arrows are omitted without changing the schedule. Enlarge this high-resolution overview in Word to read individual node labels.'
        break
else:raise RuntimeError('PERT caption was not found; document not saved.')
target=root/'MIXMED_Clinic_Paper_Updated_PERT_Revised.docx'
doc.save(target)
shutil.copy2(target,root/'docs/paper/output/MixMed_Clinic_Revised_Paper.docx')
print('Verified all 20 nodes, equivalent dependency network, two critical paths and 108-day duration. Updated local Word file.')
