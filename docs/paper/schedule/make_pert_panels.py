import json, textwrap
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

p=Path(__file__).parent
data=json.loads((p.parent/'schedule.json').read_text(encoding='utf-8'))
tasks=data['tasks']
font=lambda n: ImageFont.truetype('C:/Windows/Fonts/arial.ttf',n)
bold=lambda n: ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf',n)
for panel,(start,end) in enumerate(((1,7),(8,14),(15,20)),1):
    im=Image.new('RGB',(1900,1200),'white'); d=ImageDraw.Draw(im)
    d.text((35,22),f'PERT / CPM  —  Activities {start}–{end}',font=bold(40),fill='#142d50')
    d.text((35,75),'Top: ES | duration | EF     Bottom: LS | slack | LF     Bold border: critical',font=font(27),fill='#222222')
    for j,t in enumerate(tasks[start-1:end]):
        x=35+(j%2)*940; y=130+(j//2)*260; w=900; h=238
        color='#17335a' if t['critical'] else '#82909c'
        d.rectangle((x,y,x+w,y+h),outline=color,width=6 if t['critical'] else 3)
        d.rectangle((x,y,x+w,y+43),fill='#cce4bb',outline=color,width=2)
        for k,v in enumerate((t['es'],t['et'],t['ef'])): d.text((x+150+k*300,y+5),str(v),font=font(29),anchor='ma',fill='black')
        d.multiline_text((x+20,y+55),'\n'.join(textwrap.wrap(f"{t['id']}. {t['name']}",48)),font=bold(29),fill='black',spacing=3)
        successors=[v['id'] for v in tasks if t['id'] in v['pred']]
        pred=', '.join(map(str,t['pred'])) or 'start'; succ=', '.join(map(str,successors)) or 'finish'
        d.text((x+20,y+152),f'Predecessors: {pred}    Successors: {succ}',font=font(23),fill='#333333')
        d.rectangle((x,y+h-42,x+w,y+h),fill='#c5ddee',outline=color,width=2)
        d.rectangle((x+300,y+h-42,x+600,y+h),fill='#f6c7a7',outline=color,width=2)
        for k,v in enumerate((t['ls'],t['slack'],t['lf'])): d.text((x+150+k*300,y+h-38),str(v),font=font(29),anchor='ma',fill='black')
    d.text((35,1170),'Duration: 108 estimated working days. Activity IDs connect the panels.',font=font(25),fill='#222222')
    im.save(p/f'pert-panel-{panel}.png',dpi=(200,200))
