"""Regenerate the paper's vector SVG and 350 dpi PNG figures.

Uses Pillow and the Windows Arial fonts. All drawing coordinates are points;
the physical width is 6.3 inches and all figure body text is at least 10 pt.
Mermaid files preserve editable semantics; this script preserves print layout.
"""
from pathlib import Path
import html
import json
import math
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent
W = 453.6
DPI = 350
S = DPI / 72
INK = '#172b42'
BLUE = '#235c91'
PALE = '#edf3f8'
GRAY = '#627385'
LIGHT = '#d5dfe8'
FONT = 'C:/Windows/Fonts/arial.ttf'
BOLD = 'C:/Windows/Fonts/arialbd.ttf'
MANIFEST = []


class Figure:
    def __init__(self, slug, height, title, yscale=1):
        self.yscale = yscale
        self.slug, self.height, self.title = slug, height*yscale, title
        self.image = Image.new('RGB', (round(W*S), round(self.height*S)), 'white')
        self.draw = ImageDraw.Draw(self.image)
        self.svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="6.3in" height="{self.height/72:.5f}in" viewBox="0 0 {W} {self.height}">',
                    '<rect width="100%" height="100%" fill="white"/>']
        self.text(0, 4, title, 12.5, True, width=W, align='center')

    def font(self, size, bold=False):
        return ImageFont.truetype(BOLD if bold else FONT, round(size*S))

    def measure(self, value, size=10, bold=False):
        return self.draw.textlength(str(value), font=self.font(size, bold))/S

    def wrap(self, value, width, size=10, bold=False):
        lines = []
        for paragraph in str(value).split('\n'):
            current = ''
            for word in paragraph.split(' '):
                candidate = (current+' '+word).strip()
                if current and self.measure(candidate, size, bold) > width:
                    lines.append(current)
                    current = word
                else:
                    current = candidate
            lines.append(current)
        return lines

    def text(self, x, y, value, size=10, bold=False, color=INK, width=None, align='left', background=False):
        lines = self.wrap(value, width, size, bold) if width else str(value).split('\n')
        lineheight = size*1.23
        for i, line in enumerate(lines):
            xx = x
            if align == 'center':
                xx = x + (width or 0)/2 - self.measure(line, size, bold)/2
            if align == 'right':
                xx = x + (width or 0) - self.measure(line, size, bold)
            yy = y*self.yscale+i*lineheight
            if background:
                self.rect(xx-2, (yy-1)/self.yscale, self.measure(line, size, bold)+4, (lineheight+1)/self.yscale, fill='white', stroke=None)
            self.draw.text((xx*S, yy*S), line, font=self.font(size,bold), fill=color, anchor='lt')
            self.svg.append(f'<text x="{xx:.2f}" y="{yy+size*.83:.2f}" font-family="Arial,sans-serif" font-size="{size}" font-weight="{700 if bold else 400}" fill="{color}">{html.escape(line)}</text>')
        return len(lines)*lineheight

    def rect(self, x,y,w,h, label=None, fill='white',stroke=INK,radius=0, dashed=False,size=10,bold=False):
        xy=(round(x*S),round(y*self.yscale*S),round((x+w)*S),round((y+h)*self.yscale*S))
        if fill: self.draw.rounded_rectangle(xy,radius=round(radius*S),fill=fill)
        if stroke:
            if dashed:
                self.line([(x,y),(x+w,y),(x+w,y+h),(x,y+h),(x,y)],color=stroke,dashed=True)
            else:
                self.draw.rounded_rectangle(xy,radius=round(radius*S),outline=stroke,width=max(1,round(.8*S)))
        self.svg.append(f'<rect x="{x}" y="{y*self.yscale}" width="{w}" height="{h*self.yscale}" rx="{radius}" fill="{fill or "none"}" stroke="{stroke or "none"}" stroke-width="0.8"'+(' stroke-dasharray="4 3"' if dashed else '')+'/>')
        if label:
            lines=self.wrap(label,w-12,size,bold)
            self.text(x+6,y+(h-len(lines)*size*1.23)/2,'\n'.join(lines),size,bold,width=w-12,align='center')

    def ellipse(self,x,y,w,h,label=None,size=10):
        self.draw.ellipse((x*S,y*self.yscale*S,(x+w)*S,(y+h)*self.yscale*S), fill='white',outline=INK,width=round(.8*S))
        self.svg.append(f'<ellipse cx="{x+w/2}" cy="{(y+h/2)*self.yscale}" rx="{w/2}" ry="{h*self.yscale/2}" fill="white" stroke="{INK}" stroke-width="0.8"/>')
        if label:
            lines=self.wrap(label,w-20,size)
            self.text(x+10,y+(h-len(lines)*size*1.23)/2,'\n'.join(lines),size,width=w-20,align='center')

    def line(self, points, color=INK, width=.8, dashed=False, arrow=False, startarrow=False, hollow=False):
        points=[(x,y*self.yscale) for x,y in points]
        for a,b in zip(points,points[1:]):
            if dashed:
                dx,dy=b[0]-a[0],b[1]-a[1]
                dist=math.hypot(dx,dy)
                if not dist: continue
                n=0
                while n < dist:
                    e=min(n+4,dist)
                    self.draw.line([(a[0]*S+dx/dist*n*S,a[1]*S+dy/dist*n*S),(a[0]*S+dx/dist*e*S,a[1]*S+dy/dist*e*S)],fill=color,width=max(1,round(width*S)))
                    n+=7
            else:
                self.draw.line([(a[0]*S,a[1]*S),(b[0]*S,b[1]*S)],fill=color,width=max(1,round(width*S)))
        self.svg.append('<polyline points="'+' '.join(f'{x},{y}' for x,y in points)+f'" fill="none" stroke="{color}" stroke-width="{width}"'+(' stroke-dasharray="4 3"' if dashed else '')+'/>')
        if arrow: self.head(points[-2],points[-1],color,hollow)
        if startarrow: self.head(points[1],points[0],color,hollow)

    def head(self,a,b,color=INK,hollow=False):
        dx,dy=b[0]-a[0],b[1]-a[1]
        length=math.hypot(dx,dy)
        if not length: return
        dx,dy=dx/length,dy/length
        h=6.5 if hollow else 5
        p=[b,(b[0]-dx*h-dy*h*.45,b[1]-dy*h+dx*h*.45),(b[0]-dx*h+dy*h*.45,b[1]-dy*h-dx*h*.45)]
        self.draw.polygon([(x*S,y*S) for x,y in p],fill='white' if hollow else color,outline=color,width=max(1,round(.8*S)))
        self.svg.append('<polygon points="'+' '.join(f'{x:.2f},{y:.2f}' for x,y in p)+f'" fill="{"white" if hollow else color}" stroke="{color}" stroke-width="0.8"/>')

    def store(self,x,y,w,label, h=20):
        self.line([(x+w,y),(x,y),(x,y+h),(x+w,y+h)],color=BLUE)
        self.text(x+5,y+(h-12.3)/2,label,10,width=w-9)

    def actor(self,x,y,name):
        self.ellipse(x-5,y,10,10)
        self.line([(x,y+10),(x,y+27)])
        self.line([(x-10,y+17),(x+10,y+17)])
        self.line([(x-9,y+39),(x,y+27),(x+9,y+39)])
        self.text(x-37,y+43,name,10,bold=True,width=74,align='center')

    def entity(self,x,y,w,title,fields):
        header=25
        row=15
        h=header+len(fields)*row+8
        self.rect(x,y,w,h,fill='white')
        self.rect(x,y,w,header,fill=PALE)
        self.text(x+5,y+6,title,10.5,True,width=w-10,align='center')
        for i,field in enumerate(fields): self.text(x+7,y+header+5+i*row,field,10)
        return (x,y,w,h)

    def save(self, mermaid):
        self.svg.append('</svg>')
        (OUT/(self.slug+'.svg')).write_text('\n'.join(self.svg),encoding='utf8')
        self.image.save(OUT/(self.slug+'.png'),dpi=(DPI,DPI))
        (OUT/(self.slug+'.mmd')).write_text(mermaid.strip()+'\n',encoding='utf8')
        MANIFEST.append({'stem':self.slug,'title':self.title,'width_in':6.3,'height_in':round(self.height/72,3),'dpi':DPI,'minimum_body_font_pt':10})


def architecture():
    f=Figure('01-system-architecture',460,'System architecture and proposed deployment')
    f.rect(10,38,195,50,'Patient browser\nPatient portal UI',fill=PALE,radius=4)
    f.rect(249,38,195,50,'Staff / manager browser\nStaff console UI',fill=PALE,radius=4)
    f.rect(5,126,444,153,fill=None,stroke=BLUE,dashed=True)
    f.text(151,134,'Vercel target: two projects',10.5,True)
    f.rect(22,164,180,88,'patient-portal\nNext.js server API\nPatient session + ownership checks',fill=PALE,radius=4)
    f.rect(252,164,180,88,'admin-console\nNext.js server API\nStaff session + manager permission',fill=PALE,radius=4)
    f.line([(107,88),(107,164)],arrow=True,startarrow=True)
    f.text(20,103,'HTTPS / same-origin API',10,background=True)
    f.line([(347,88),(347,164)],arrow=True,startarrow=True)
    f.text(260,103,'HTTPS / same-origin API',10,background=True)
    f.line([(111,252),(111,308),(227,308),(227,339)],arrow=True,startarrow=True,color=BLUE)
    f.line([(342,252),(342,308),(227,308)],color=BLUE)
    f.text(120,289,'TLS PostgreSQL / transaction pooler',10,background=True)
    f.rect(54,339,345,64,'Supabase PostgreSQL\nPrivate clinic schema · nine tables\nServer-only database credentials',fill=PALE,radius=6)
    f.text(10,417,'Operational scripts apply schema and provision accounts separately.\nBrowsers receive no database password, Supabase API key or direct table access.\nDiagram describes deployment design; it does not assert a live cloud deployment.',10,width=435)
    f.save('''flowchart TB
  P[Patient browser] <-->|HTTPS same-origin API| PP[Patient portal / Next.js API]
  S[Staff or manager browser] <-->|HTTPS same-origin API| AP[Staff console / Next.js API]
  subgraph V[Planned Vercel deployment: two projects]
    PP
    AP
  end
  PP <-->|TLS PostgreSQL / transaction pooler| DB[(Supabase PostgreSQL / private clinic schema)]
  AP <-->|TLS PostgreSQL / transaction pooler| DB
  OPS[Operational migration and provisioning scripts] -.-> DB
''')


def context():
    f=Figure('02-context-dfd',450,'Context data-flow diagram')
    f.rect(6,47,106,44,'Patient',fill=PALE)
    f.rect(339,47,108,44,'Clinic staff',fill=PALE)
    f.rect(169,371,116,43,'Clinic manager',fill=PALE)
    f.rect(132,174,190,104,'0.0 MixMed Clinic\nMedical records and\nappointment management',fill=PALE,radius=22,size=11,bold=True)
    f.line([(112,69),(122,69),(122,188),(132,188)],arrow=True)
    f.text(5,103,'Account data /\nlogin credentials\nBooking / cancellation\nRecord / bulletin requests\nRecovery code + password',10,width=122)
    f.line([(132,260),(1,260),(1,69),(6,69)],arrow=True)
    f.text(5,288,'Account / reset results\nBooking status and reasons\nOwn records / files / Rx text\nNotices and unread counts',10,width=151)
    f.line([(339,69),(329,69),(329,188),(322,188)],arrow=True)
    f.text(338,103,'Login / password data\nAppointment decisions\nClinical entries / files\nBulletin changes',10,width=110)
    f.line([(322,260),(452,260),(452,69),(447,69)],arrow=True)
    f.text(301,288,'Session / action results\nQueue and patient registry\nClinical archive and notices',10,width=148)
    f.line([(196,371),(196,278)],arrow=True)
    f.line([(258,278),(258,371)],arrow=True)
    f.text(77,342,'New staff / patient ID\nManager password',10,width=141,align='center',background=True)
    f.text(250,342,'Provisioning result /\none-time recovery code',10,width=190,align='center',background=True)
    f.text(8,429,'Manager is a staff specialization; staff capabilities are inherited.',10,width=438)
    f.save('''flowchart TB
  P[Patient] -->|Account, booking, record, bulletin and recovery input| SYS([0.0 MixMed Clinic system])
  SYS -->|Session, profile, status, own records/files, notices and reset result| P
  S[Clinic staff] -->|Credentials, appointment decisions, charts/files and notices| SYS
  SYS -->|Session, queue, registry, archive and action results| S
  M[Clinic manager: staff specialization] -->|Staff account input, patient ID and manager password| SYS
  SYS -->|Provisioning result and one-time recovery code| M
''')


def level1():
    f=Figure('03-level1-dfd',504,'Level 1 data-flow diagram')
    rows=[
      ('Patient /\nstaff / manager','1.0 Access\nand sessions','identity','account', [('D1 users','R/W'),('D2 sessions','R/W'),('D7 audit_logs','W'),('D8 rate_limits','R/W')]),
      ('Patient /\nclinic staff','2.0 Appointment\nmanagement','booking','status', [('D1 users','R'),('D3 appointments','R/W'),('D7 audit_logs','W')]),
      ('Patient /\nclinic staff','3.0 Clinical\nrecords and files','chart/file','records',[('D1 users','R'),('D3 appointments','R/W'),('D4 medical_records','R/W'),('D7 audit_logs','W')]),
      ('Patient /\nclinic staff','4.0 Bulletin\nand unread updates','notices','updates',[('D1 users','R/W'),('D3 appointments','R'),('D4 medical_records','R'),('D5 announcements','R/W'),('D7 audit_logs','W')]),
      ('Patient /\nclinic manager','5.0 Manager accounts\nand recovery','accounts','result',[('D1 users','R/W'),('D2 sessions','D'),('D6 reset tokens','R/W'),('D7 audit_logs','W'),('D8 rate_limits','R/W')]),
    ]
    for idx,(actor,process,inflow,outflow,stores) in enumerate(rows):
        y=35+idx*82
        if idx: f.line([(4,y-6),(449,y-6)],color=LIGHT,width=.6)
        f.rect(5,y+20,78,38,actor,fill='white')
        f.rect(137,y+12,133,52,process,fill=PALE,radius=13,size=10.5,bold=True)
        f.line([(83,y+28),(137,y+28)],arrow=True)
        f.text(84,y+12,inflow,10,width=52,align='center',background=True)
        f.line([(137,y+51),(83,y+51)],arrow=True)
        f.text(84,y+60,outflow,10,width=52,align='center',background=True)
        for j,(store,mode) in enumerate(stores):
            sy=y+j*15.5
            f.store(315,sy,134,store,h=14.5)
            endpoint=sy+7.25
            # Parallel fan-out is local to each process; repeated stores avoid
            # unreadable crossings between the five functional lanes.
            py=y+18+j*9
            f.line([(270,py),(292,py),(292,endpoint),(315,endpoint)],arrow=mode!='R',startarrow=mode in ('R','R/W'),color=BLUE,width=.65)
            f.text(294,endpoint-6,mode,10,background=True)
    f.text(6,452,'R = read; W = write; D = delete. R/W includes permitted deletion.\nRepeated D identifiers are the same store. D6 = password_reset_tokens.\nProtected actions verify session/role; patient reads are owner-scoped.\nAudit contains action metadata, not clinical notes or document contents.',10,width=440)
    f.save('''flowchart LR
  P[Patient] -->|Account and credentials| P1([1.0 Access and sessions])
  S[Clinic staff] -->|Credentials| P1
  P1 -->|Account/session results| P
  P1 -->|Session results| S
  P1 <-->|Account data| D1[(D1 users)]
  P1 <-->|Session digests| D2[(D2 sessions)]
  P1 <-->|Attempt counters| D8[(D8 rate_limits)]
  P1 -->|Action metadata| D7[(D7 audit_logs)]
  P -->|Booking/cancellation| P2([2.0 Appointments])
  S -->|Status and reason| P2
  P2 -->|Appointment results/status| P
  P2 -->|Queue/action results| S
  D1 -->|Patient data| P2
  P2 <-->|Booking and status| D3[(D3 appointments)]
  P2 -->|Action metadata| D7
  P -->|Own record/file request| P3([3.0 Clinical records])
  S -->|Chart/file input and deletion| P3
  P3 -->|Own records/files| P
  P3 -->|Clinical archive/results| S
  D1 -->|Patient data| P3
  P3 <-->|Linked visit/completion| D3
  P3 <-->|Charts/files| D4[(D4 medical_records)]
  P3 -->|Action metadata| D7
  P -->|Bulletin/read-state request| P4([4.0 Bulletin and unread])
  S -->|Notice creation/pinning/deletion| P4
  P4 -->|Notices/unread counts| P
  P4 -->|Notice/action results| S
  P4 <-->|Last-seen timestamps| D1
  D3 -->|Appointment updates| P4
  D4 -->|Chart updates| P4
  P4 <-->|Clinic notices| D5[(D5 announcements)]
  P4 -->|Action metadata| D7
  M[Clinic manager] -->|New staff or patient ID + manager password| P5([5.0 Manager accounts and recovery])
  P -->|Recovery code + new password| P5
  P5 -->|Provisioning/code result| M
  P5 -->|Reset result| P
  P5 <-->|Staff creation / password hash| D1
  P5 -->|Session revocation| D2
  P5 <-->|One-time token digest| D6[(D6 password_reset_tokens)]
  P5 -->|Action metadata| D7
  P5 <-->|Attempt counters| D8
''')


def appointments():
    f=Figure('04-appointment-refinement',555,'Appointment management refinement (process 2.0)',yscale=.895)
    f.rect(5,39,96,42,'Patient',fill='white')
    f.rect(352,39,96,42,'Clinic staff',fill='white')
    f.rect(147,38,163,60,'2.1 Validate request\nSession / ownership\nFuture date, time, department',fill=PALE,radius=10)
    f.line([(101,60),(147,60)],arrow=True)
    f.text(102,40,'booking',10,background=True)
    f.rect(147,149,163,60,'2.2 Submit request\nLock patient; reject duplicate\nCreate Pending appointment',fill=PALE,radius=10)
    f.line([(229,98),(229,149)],arrow=True)
    f.text(234,115,'valid input',10,background=True)
    f.store(4,158,113,'D1 users',h=27)
    f.line([(117,172),(147,172)],arrow=True)
    f.text(5,192,'Patient lock / ID',10,width=120)
    f.rect(348,147,100,88,'2.3 Update status\nAccept / decline\nwith reason /\nmark Done',fill=PALE,radius=10)
    f.line([(399,81),(399,147)],arrow=True)
    f.text(349,101,'status + reason',10,width=100,align='center',background=True)
    f.store(147,278,163,'D3 appointments',h=31)
    f.line([(229,209),(229,278)],arrow=True)
    f.text(235,234,'Pending',10,background=True)
    f.line([(398,235),(398,294),(310,294)],arrow=True)
    f.text(324,271,'decision',10,background=True)
    f.rect(5,273,112,62,'2.4 Cancel request\nOwn appointment\nPending only',fill=PALE,radius=10)
    f.line([(53,81),(53,273)],arrow=True)
    f.text(6,237,'cancel request',10,background=True)
    f.line([(117,294),(147,294)],arrow=True)
    f.text(117,317,'Cancelled',10,background=True)
    f.rect(147,370,163,59,'2.5 Retrieve status\nPatient: own visits only\nStaff: queue and registry',fill=PALE,radius=10)
    f.line([(229,309),(229,370)],arrow=True)
    f.text(235,332,'visit data',10,background=True)
    f.rect(5,379,112,43,'Patient / staff\n(repeated actors)',fill='white')
    f.line([(147,391),(117,391)],arrow=True)
    f.text(89,435,'status + decline reason',10,background=True)
    f.store(330,385,118,'D7 audit_logs',h=30)
    f.text(329,348,'From 2.2–2.4',10,width=119,align='center')
    f.line([(389,366),(389,385)],arrow=True)
    f.text(321,431,'Action metadata\n(same transaction).',10,width=126)
    f.text(6,488,'Mutations and audit entries commit together or roll back together.\nLinked clinical charting (3.0) may also mark an active visit Done.\nNo doctor-availability calendar or clinic-wide capacity solver is implemented.',10,width=438)
    f.save('''flowchart TD
  P[Patient] -->|Booking| V([2.1 Validate session, owner and future schedule])
  V -->|Valid request| B([2.2 Lock patient and check duplicate])
  U[(D1 users)] -->|Patient lock/identity| B
  B -->|Pending booking| A[(D3 appointments)]
  S[Clinic staff] -->|Decision and reason| T([2.3 Update status])
  T -->|Accepted, Declined or Done| A
  P -->|Cancel request| C([2.4 Cancel own Pending request])
  C -->|Cancelled| A
  A -->|Visit data| R([2.5 Retrieve authorized status])
  R -->|Own visit status| P
  R -->|Clinic queue| S
  B -->|Metadata| D[(D7 audit_logs)]
  T -->|Metadata| D
  C -->|Metadata| D
''')


def recovery():
    f=Figure('05-recovery-sequence',504,'Manager-assisted recovery sequence (process 5.0)')
    for y,label in [(30,'A. Issue a clinic recovery code'),(269,'B. Redeem the code and reset the patient password')]:
        f.text(7,y,label,11,True)
    for yy,labels in [(50,['Clinic manager','Staff API','PostgreSQL']),(290,['Patient','Patient API','PostgreSQL'])]:
        for x,label in zip([55,225,400],labels):
            f.rect(x-49,yy,98,25,label,fill=PALE,bold=True)
            f.line([(x,yy+25),(x,264 if yy==50 else 503)],dashed=True,color=GRAY)
    messages=[(55,225,106,'1. Patient ID + current password'),(225,400,144,'2. Verify manager and patient; lock rows'),(225,400,182,'3. Invalidate old codes; store token digest'),(400,225,220,'4. Commit token + metadata audit'),(225,55,258,'5. Raw code once; expires in 15 minutes'),
              (55,225,346,'6. Code + new password'),(225,400,384,'7. Lock patient; recheck token and expiry'),(225,400,422,'8. Hash password; revoke sessions and codes'),(400,225,460,'9. Commit reset + metadata audit'),(225,55,498,'10. Reset result; patient signs in')]
    for x1,x2,y,label in messages:
        f.line([(x1,y),(x2,y)],arrow=True)
        f.text(min(x1,x2)+4,y-27,label,10,width=abs(x2-x1)-8,align='center',background=True)
    f.save('''sequenceDiagram
  actor Manager
  participant StaffAPI as Staff API
  participant DB as Supabase PostgreSQL
  actor Patient
  participant PatientAPI as Patient API
  Manager->>StaffAPI: Patient ID + manager current password
  StaffAPI->>DB: Verify manager capability and password; lock manager/patient
  StaffAPI->>DB: Invalidate old tokens; insert SHA-256 digest with 15-minute expiry
  StaffAPI->>DB: Insert metadata audit; COMMIT
  StaffAPI-->>Manager: Raw code once (private/no-store)
  Note over Manager,Patient: Clinic identity verification and code handover are outside the application
  Patient->>PatientAPI: Recovery code + new 12–128-character password
  PatientAPI->>DB: Nonlocking token lookup; lock patient first; lock/recheck token
  PatientAPI->>DB: Check unused and unexpired against clock_timestamp()
  PatientAPI->>DB: Update scrypt hash; revoke sessions; invalidate all user tokens
  PatientAPI->>DB: Insert metadata audit; COMMIT
  PatientAPI-->>Patient: Reset result; sign in again
''')


def usecases():
    f=Figure('06-uml-use-cases',685,'UML use-case view of implemented capabilities',yscale=.73)
    f.rect(115,28,333,610,fill=None,stroke=BLUE)
    f.text(119,35,'MixMed Clinic system',11,True,width=324,align='center')
    for y,name in [(49,'Portal user'),(209,'Patient'),(392,'Clinic staff'),(565,'Manager')]: f.actor(46,y,name)
    # Actor generalization: patient/staff specialize portal user; manager specializes staff.
    f.line([(31,221),(9,221),(9,76),(33,76)],arrow=True,hollow=True)
    f.line([(31,405),(3,405),(3,89),(33,89)],arrow=True,hollow=True)
    f.line([(46,565),(46,450)],arrow=True,hollow=True)
    f.text(51,500,'inherits',10,background=True)
    cases=[(70,'Sign in / out; change own password'),(123,'Register / manage patient profile'),(176,'Book / cancel own Pending visit'),(229,'View own records / files / print summary'),(282,'Read notices / unread updates'),(335,'Redeem clinic recovery code'),(405,'Manage appointment status / reasons'),(458,'Create / search / delete charts and files'),(511,'Publish / pin / remove clinic notices'),(568,'Provision staff accounts'),(611,'Issue patient recovery code')]
    for y,label in cases:
        f.ellipse(133,y-15,296,37,label)
    f.line([(58,69),(133,69)])
    for y in [123,176,229,282,335]: f.line([(59,235),(105,235),(133,y)])
    for y in [405,458,511]: f.line([(59,418),(105,418),(133,y)])
    for y in [568,611]: f.line([(59,591),(105,591),(133,y)])
    f.text(7,650,'Manager = staff (role admin) with can_manage_staff = 1.\nGeneralization arrows point to the broader actor; associations are unarrowed.',10,width=437)
    f.save('''flowchart LR
  U["<<actor>> Portal user"] --- LOGIN([Sign in / change own password])
  P["<<actor>> Patient"] -->|generalizes to| U
  S["<<actor>> Clinic staff"] -->|generalizes to| U
  M["<<actor>> Manager"] -->|generalizes to| S
  P --- PROFILE([Register / manage own profile])
  P --- APPT([Book / cancel own Pending visit])
  P --- RECORD([View own records / download / print])
  P --- NOTICE([Read notices / unread updates])
  P --- RESET([Redeem recovery code])
  S --- TRIAGE([Manage appointment status / reasons])
  S --- CHART([Create / search / delete charts and files])
  S --- BULLETIN([Publish / pin / remove notices])
  M --- STAFF([Provision staff accounts])
  M --- ISSUE([Issue patient recovery code])
''')


def erd_core():
    f=Figure('07-core-erd',504,'Core clinical entity–relationship diagram')
    f.entity(136,30,183,'users',[
      'PK id : BIGINT', 'full_name : VARCHAR(120)', 'password_hash : VARCHAR(255)',
      'role : patient / admin', 'can_manage_staff : SMALLINT', 'demographics / health fields', 'last_seen_* : TIMESTAMPTZ?'])
    f.entity(3,210,145,'appointments',[
      'PK id : BIGINT','FK patient_id','FK? handled_by','appointment_date : DATE',
      'appointment_time','department / reason','status / decline_reason','created_at / updated_at'])
    f.entity(155,210,145,'medical_records',[
      'PK id : BIGINT','FK patient_id','FK? staff_id','FK? appointment_id',
      'diagnosis / clinical_notes','prescription : TEXT?','vitals_* : VARCHAR?',
      'attachment_* (file data)','logged_at / updated_at'])
    f.entity(307,210,144,'announcements',[
      'PK id : BIGINT','FK? author_id','title / category','is_pinned : SMALLINT',
      'body : TEXT','posted_date : DATE','created_at / updated_at'])
    routes=[([(156,168),(156,179),(38,179),(38,210)],'R1',47,164),
            ([(176,168),(176,194),(90,194),(90,210)],'R2',98,180),
            ([(207,168),(207,210)],'R3',184,188),
            ([(240,168),(240,210)],'R4',246,188),
            ([(287,168),(287,187),(379,187),(379,210)],'R6',337,171),
            ([(106,363),(106,390),(227,390),(227,378)],'R5',165,384)]
    for points,label,x,y in routes:
        f.line(points,color=BLUE)
        f.text(x,y,label,10,True,color=BLUE,background=True)
    f.text(5,399,'Relationship cardinalities (parent → child)',10.5,True)
    legend=[
      'R1  users 1 → 0..* appointments via patient_id; DELETE CASCADE.',
      'R2  users 0..1 → 0..* appointments via handled_by; SET NULL.',
      'R3  users 1 → 0..* medical_records via patient_id; CASCADE.',
      'R4  users 0..1 → 0..* medical_records via staff_id; SET NULL.',
      'R5  appointments 0..1 → 0..* records via appointment_id; SET NULL.',
      'R6  users 0..1 → 0..* announcements via author_id; SET NULL.',
    ]
    for i,label in enumerate(legend): f.text(5,416+i*12.3,label,10)
    f.text(5,491,'Solid = FK; ? = nullable. Selected fields; full definitions: data dictionary.',10,width=442)
    f.save('''erDiagram
  users ||--o{ appointments : "R1 patient_id / CASCADE"
  users |o--o{ appointments : "R2 handled_by / SET NULL"
  users ||--o{ medical_records : "R3 patient_id / CASCADE"
  users |o--o{ medical_records : "R4 staff_id / SET NULL"
  appointments |o--o{ medical_records : "R5 appointment_id / SET NULL"
  users |o--o{ announcements : "R6 author_id / SET NULL"
  users { bigint id PK
    varchar full_name
    varchar password_hash
    varchar role
    smallint can_manage_staff
    timestamptz last_seen_announcements_at
    timestamptz last_seen_appointments_at
    timestamptz last_seen_records_at
  }
  appointments { bigint id PK
    bigint patient_id FK
    bigint handled_by FK "nullable"
    date appointment_date
    varchar appointment_time
    varchar status
  }
  medical_records { bigint id PK
    bigint patient_id FK
    bigint staff_id FK "nullable"
    bigint appointment_id FK "nullable"
    varchar diagnosis
    text clinical_notes
    text prescription
    text attachment_data
  }
  announcements { bigint id PK
    bigint author_id FK "nullable"
    varchar title
    varchar category
    smallint is_pinned
    text body
    date posted_date
  }
''')


def erd_security():
    f=Figure('08-security-operations-erd',504,'Supporting security and operational entities')
    f.entity(8,41,190,'users (reference)',[
      'PK id : BIGINT','role : patient / admin','can_manage_staff : 0 / 1'])
    f.entity(255,41,190,'sessions',[
      'PK id : VARCHAR(64) [digest]','FK user_id : BIGINT NOT NULL','portal : patient / admin',
      'expires_at / created_at'])
    f.entity(8,205,190,'password_reset_tokens',[
      'PK token_hash : CHAR(64)','FK user_id : BIGINT NOT NULL',
      'expires_at : TIMESTAMPTZ','used_at : TIMESTAMPTZ?', 'created_at : TIMESTAMPTZ'])
    f.entity(255,205,190,'audit_logs',[
      'PK id : BIGINT','actor_id : BIGINT (logical only)',
      'action / resource_type','resource_id : VARCHAR(80)?','created_at : TIMESTAMPTZ'])
    f.entity(8,350,190,'rate_limits',[
      'PK bucket_key : CHAR(64)','attempts : INTEGER > 0','expires_at : TIMESTAMPTZ'])
    f.entity(255,350,190,'schema_migrations',[
      'PK version : VARCHAR(80)','applied_at : TIMESTAMPTZ'])
    f.line([(198,86),(255,86)],color=BLUE)
    f.text(205,61,'S1',10,True,color=BLUE,background=True)
    f.line([(99,119),(99,205)],color=BLUE)
    f.text(104,158,'S2',10,True,color=BLUE,background=True)
    f.line([(198,104),(222,104),(222,230),(255,230)],color=GRAY,dashed=True)
    f.text(225,162,'L1',10,True,color=GRAY,background=True)
    f.text(7,442,'S1, S2: users 1 → 0..* child rows; user_id FK; DELETE CASCADE.\nL1: actor_id identifies the acting user logically; no FK is declared.\nRate buckets and migration versions have no user FK. schema_migrations is\noperational metadata and is excluded from the business DFD.',10,width=439)
    f.save('''erDiagram
  users ||--o{ sessions : "S1 user_id / CASCADE"
  users ||--o{ password_reset_tokens : "S2 user_id / CASCADE"
  users ||..o{ audit_logs : "L1 logical actor_id only / no FK"
  users { bigint id PK
    varchar role
    smallint can_manage_staff
  }
  sessions { varchar id PK "SHA-256 session-token digest"
    bigint user_id FK
    varchar portal
    timestamptz expires_at
    timestamptz created_at
  }
  password_reset_tokens { char token_hash PK "SHA-256 recovery-token digest"
    bigint user_id FK
    timestamptz expires_at
    timestamptz used_at "nullable"
    timestamptz created_at
  }
  audit_logs { bigint id PK
    bigint actor_id "logical only, not FK"
    varchar action
    varchar resource_type
    varchar resource_id "nullable"
    timestamptz created_at
  }
  rate_limits { char bucket_key PK
    integer attempts
    timestamptz expires_at
  }
  schema_migrations { varchar version PK
    timestamptz applied_at
  }
''')


def rad():
    f=Figure('09-rad-model',470,'RAD development model and verification boundary')
    steps=[('1. Requirements planning','Patient records, appointment requests,\nclinic notices, role boundaries and data protection.'),
           ('2. User design','Prototype the patient and staff portals;\nreview navigation, forms, badges and clinical workflow.'),
           ('3. Construction','Implement Next.js APIs and PostgreSQL storage;\niterate on validation, sessions, audit and recovery.'),
           ('4. Cutover and verification','Run local automated checks and production builds;\ncomplete cloud setup, clinic UAT and handover before use.')]
    for i,(title,body) in enumerate(steps):
        y=39+i*98
        f.rect(103,y,335,72,fill=PALE,radius=6)
        f.text(114,y+10,title,11,True)
        f.text(114,y+31,body,10,width=314)
        if i<3: f.line([(270,y+72),(270,y+98)],arrow=True,color=BLUE)
    f.line([(103,262),(40,262),(40,171),(103,171)],arrow=True,color=BLUE,dashed=True)
    f.text(5,189,'Review /\nrefine',10,width=85,align='center',background=True)
    f.text(8,441,'The figure organizes iterative work; it is not evidence of completed clinic UAT\nor a live deployment. The WBS and schedule may use the same RAD phases.',10,width=437)
    f.save('''flowchart TB
  A[1. Requirements planning: scope, roles and security]
  B[2. User design: prototype and review both portals]
  C[3. Construction: Next.js APIs, PostgreSQL and security]
  D[4. Cutover: local checks; cloud setup, clinic UAT and handover]
  A --> B --> C --> D
  C -. review and refine .-> B
''')


def wireframes():
    f=Figure('10-interface-wireframes',600,'Illustrative interface layouts based on implemented components',yscale=.833)
    for y,title,tabs in [(39,'Patient portal',['Overview','Bulletin','Appointments','Records','Profile']),
                         (316,'Staff / manager console',['Appointments','Records','Announcements','Patients','Staff'])]:
        f.rect(7,y,440,247,fill='white',stroke=BLUE)
        f.rect(7,y,440,29,fill=PALE,stroke=BLUE)
        f.text(18,y+8,title,11,True)
        f.text(330,y+8,'Account / sign out',10)
        for i,tab in enumerate(tabs):
            x=14+i*85
            f.rect(x,y+37,82,25,tab,fill=PALE if i==0 else 'white',size=10)
    y=39
    for i,(title,body) in enumerate([('Appointments','Status / unread badge'),('Medical charts','New record badge'),('Clinic notices','Unread notice badge')]):
        x=17+i*141
        f.rect(x,y+75,133,47,fill=PALE,radius=3)
        f.text(x+6,y+82,title,10.5,True)
        f.text(x+6,y+102,body,10,width=121)
    f.rect(17,y+135,204,69,fill='white')
    f.text(24,y+143,'Latest / upcoming visit',10.5,True)
    f.text(24,y+165,'Date · time · department\nStatus and any decline reason',10,width=190)
    f.rect(231,y+135,204,69,fill='white')
    f.text(238,y+143,'Most recent medical chart',10.5,True)
    f.text(238,y+165,'Diagnosis / clinical note preview\nView records and attachments',10,width=190)
    f.rect(17,y+216,130,23,'Book appointment',fill=PALE)
    f.rect(157,y+216,130,23,'Open medical records',fill=PALE)
    y=316
    f.text(18,y+76,'Clinic KPIs: pending visits · today’s visits · patients · charts · notices',10,width=416)
    f.rect(17,y+105,418,28,fill=PALE)
    for x,label in [(23,'Patient'),(115,'Department'),(235,'Status'),(310,'Actions')]: f.text(x,y+113,label,10,True)
    f.rect(17,y+133,418,42,fill='white')
    for x,label in [(23,'[Selected patient]'),(115,'[Department]'),(235,'[Visit status]')]: f.text(x,y+146,label,10)
    f.text(310,y+140,'Accept / decline\nOpen chart',10)
    f.text(20,y+186,'Clinical chart form: patient · findings · prescription text · vitals · file',10,width=410)
    f.rect(17,y+215,418,24,'Manager-only: provision staff / issue patient recovery code',fill=PALE,size=10)
    f.text(8,569,'These are explanatory wireframes, not screenshots. Bracketed labels are\nplaceholders; no patient records or live counts are represented.',10,width=438)
    f.save('''flowchart TB
  subgraph PatientPortal[Illustrative patient portal]
    PN[Overview / Bulletin / Appointments / Records / Profile]
    PK[Appointment, medical-chart and notice badges]
    PV[Upcoming visit and most recent chart previews]
    PA[Book appointment / open records]
    PN --> PK --> PV --> PA
  end
  subgraph StaffConsole[Illustrative staff or manager console]
    SN[Appointments / Records / Announcements / Patients / Staff]
    SK[Pending visits, today visits, patient, chart and notice KPIs]
    SQ[Queue: patient, department, status and actions]
    SC[Clinical form with notes, prescription text, vitals and file]
    SM[Manager-only staff provisioning and recovery code]
    SN --> SK --> SQ --> SC --> SM
  end
''')


if __name__ == '__main__':
    for fn in [architecture,context,level1,appointments,recovery,usecases,erd_core,erd_security,rad,wireframes]:
        fn()
    (OUT/'manifest.json').write_text(json.dumps(MANIFEST,indent=2),encoding='utf8')
    thumbs=[]
    for item in MANIFEST:
        im=Image.open(OUT/(item['stem']+'.png'))
        im.thumbnail((420,600))
        panel=Image.new('RGB',(460,650),'#e4e8ed')
        panel.paste(im,((460-im.width)//2,20))
        ImageDraw.Draw(panel).text((12,624),item['stem'],fill=INK,font=ImageFont.truetype(FONT,17))
        thumbs.append(panel)
    sheet=Image.new('RGB',(5*460,2*650),'white')
    for i,im in enumerate(thumbs): sheet.paste(im,((i%5)*460,(i//5)*650))
    sheet.save(OUT/'contact-sheet.png')
    print(f'Generated {len(MANIFEST)} figures: SVG, 350 dpi PNG and editable Mermaid sources.')
