from pathlib import Path
import json
from generate_diagrams import Figure, PALE

f=Figure('11-level3-dfd',500,'Level 3 DFD: submit appointment request (2.2)')
f.rect(8,40,130,54,'2.1 Validate request',fill='white')
f.rect(170,40,160,54,'2.2.1 Lock patient\nand confirm identity',fill=PALE,radius=10)
f.line([(138,58),(170,58)],arrow=True)
f.text(137,75,'valid input',10)
f.store(340,40,110,'D1 users',h=30)
f.line([(340,55),(330,55)],arrow=True)
f.text(330,77,'patient identity',10)
f.rect(170,152,160,58,'2.2.2 Check existing\nactive requests',fill=PALE,radius=10)
f.line([(250,94),(250,152)],arrow=True)
f.text(255,116,'locked patient / input',10)
f.store(340,155,110,'D3 appointments',h=30)
f.line([(340,170),(330,170)],arrow=True)
f.text(340,190,'matching requests',10)
f.rect(170,269,160,58,'2.2.3 Create pending\nappointment',fill=PALE,radius=10)
f.line([(250,210),(250,269)],arrow=True)
f.text(255,231,'no active duplicate',10)
f.line([(330,298),(380,298),(380,185)],arrow=True)
f.text(335,248,'pending booking',10)
f.rect(170,385,160,55,'2.2.4 Record audit\nand commit',fill=PALE,radius=10)
f.line([(250,327),(250,385)],arrow=True)
f.text(255,348,'booking metadata',10)
f.store(340,392,110,'D7 audit_logs',h=30)
f.line([(330,407),(340,407)],arrow=True)
f.text(339,427,'action metadata',10)
f.text(7,466,'Duplicate requests are rejected. The booking and audit write commit together;',10)
f.text(7,481,'a failure rolls back both. D1, D3 and D7 are the same stores as in Level 2.',10)
f.save('''flowchart TD
 V[2.1 Validated request] -->|Valid input| L([2.2.1 Lock patient])
 U[(D1 users)] -->|Patient identity| L
 L -->|Locked patient and input| C([2.2.2 Check duplicate])
 A[(D3 appointments)] -->|Matching requests| C
 C -->|No active duplicate| N([2.2.3 Create pending booking])
 N -->|Pending booking| A
 N -->|Booking metadata| T([2.2.4 Record audit and commit])
 T -->|Action metadata| D[(D7 audit_logs)]
''')
p=Path(__file__).parent/'figure-map.json'
m=json.loads(p.read_text(encoding='utf8'))
m['dfd-level3']={'file':'11-level3-dfd.png','title':'Level 3 data-flow diagram: submit appointment request','caption':'Process 2.2 is decomposed into patient locking, duplicate checking, pending booking creation and audit recording. Booking and audit metadata are committed together.'}
p.write_text(json.dumps(m,indent=2),encoding='utf8')
