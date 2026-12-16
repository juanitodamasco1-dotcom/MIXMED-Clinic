from generate_diagrams import Figure, PALE, BLUE, LIGHT, W

def level1():
    f = Figure('03-level1-clear', 505, 'Level 1 DFD · Main system processes')
    for x,w,label in [(4,88,'Who uses it'),(95,103,'Data exchanged'),(200,111,'Process'),(333,116,'Data stores')]:
        f.text(x,28,label,11,True,width=w,align='center')
    rows = [
        ('Patient, staff\nor manager','1.0 Accounts\nand sessions','Credentials /\nprofile details','Sign-in /\nprofile result',['D1 Users (R/W)','D2 Sessions (R/W)','D7 Audit log (W)','D8 Rate limits (R/W)']),
        ('Patient or\nclinic staff','2.0 Manage\nappointments','Booking /\nstatus change','Booking status /\nclinic queue',['D1 Users (R)','D3 Appointments (R/W)','D7 Audit log (W)']),
        ('Patient or\nclinic staff','3.0 Manage\nclinical records','Record request /\nchart and file','Records /\nattachments',['D1 Users (R)','D3 Appointments (R/W)','D4 Records (R/W)','D7 Audit log (W)']),
        ('Patient or\nclinic staff','4.0 Bulletin and\nunread updates','Read request /\nnotice edits','Notices /\nunread counts',['D1 Users (R/W)','D3 Appointments (R)','D4 Records (R)','D5 Bulletin (R/W)','D7 Audit log (W)']),
        ('Patient or\naccount manager','5.0 Staff access\nand recovery','Staff setup /\nreset details','Setup / recovery\nresult',['D1 Users (R/W)','D2 Sessions (D)','D6 Reset codes (R/W)','D7 Audit log (W)','D8 Rate limits (R/W)']),
    ]
    for i,(actor,process,inflow,outflow,stores) in enumerate(rows):
        y=48+86*i
        f.line([(4,y),(449,y)],color=LIGHT)
        f.rect(4,y+17,89,50,actor,size=11)
        f.rect(199,y+3,111,77,process,fill=PALE,radius=9,size=11,bold=True)
        f.text(94,y+3,inflow,11,width=104,align='center')
        f.line([(93,y+31),(199,y+31)],arrow=True)
        f.line([(199,y+53),(93,y+53)],arrow=True)
        f.text(94,y+56,outflow,11,width=104,align='center')
        for j,store in enumerate(stores):
            sy=y+4+j*15.6
            f.store(333,sy,116,store,h=15)
            mode=store.rsplit('(',1)[1].strip(')')
            f.line([(309,sy+7.5),(333,sy+7.5)],color=BLUE,arrow=mode!='R',startarrow=mode in ('R','R/W'))
    f.text(4,483,'R = Read   W = Write   D = Delete. Repeated IDs refer to the same store.',11)
    f.save((__import__('pathlib').Path(__file__).parent/'03-level1-dfd.mmd').read_text(encoding='utf8'))

def level2():
    f=Figure('04-appointment-clear', 507, 'Level 2 DFD · How appointments are managed')
    def note(y,label):
        f.line([(4,y),(449,y)],color=LIGHT)
        f.text(4,y+5,label,11,True,color=BLUE)
    def box(x,y,w,h,txt):
        f.rect(x,y,w,h,txt,fill=PALE,radius=8,size=11,bold=True)
    note(25,'A. Request an appointment')
    f.rect(4,54,76,34,'Patient',size=11)
    box(174,49,143,42,'2.1 Validate request')
    f.text(83,49,'Booking details',11,width=88,align='center')
    f.line([(80,78),(174,78)],arrow=True)
    box(174,122,143,44,'2.2 Submit request')
    f.line([(246,91),(246,122)],arrow=True)
    f.text(254,101,'Valid request',11)
    f.store(4,134,123,'D1 Users',h=20)
    f.line([(127,144),(174,144)],arrow=True,color=BLUE)
    f.text(4,157,'Patient ID',11)
    f.store(344,124,105,'D3 Appointments',h=20)
    f.store(344,159,105,'D7 Audit log',h=20)
    f.line([(317,134),(344,134)],arrow=True,startarrow=True,color=BLUE)
    f.line([(317,157),(329,157),(329,169),(344,169)],arrow=True,color=BLUE)
    f.text(4,180,'Check for duplicates in D3, save a Pending visit, and log the action.',11)
    for y,title,actor,inp,proc,result in [
        (202,'B. Update an appointment','Clinic staff','Decision /\ndecline reason','2.3 Update status','Save Accepted, Declined or Done and log the action.'),
        (293,'C. Cancel an appointment','Patient','Appointment\nID','2.4 Cancel request','Only the patient’s own Pending visit can be cancelled. Log the action.')]:
        note(y,title)
        f.rect(4,y+28,76,34,actor,size=11)
        box(174,y+25,143,41,proc)
        f.text(83,y+25,inp,11,width=88,align='center')
        f.line([(80,y+54),(174,y+54)],arrow=True)
        f.store(344,y+25,105,'D3 Appointments',h=20)
        f.store(344,y+53,105,'D7 Audit log',h=20)
        f.line([(317,y+35),(344,y+35)],arrow=True,startarrow=True,color=BLUE)
        f.line([(315,y+63),(344,y+63)],arrow=True,color=BLUE)
        f.text(4,y+74,result,11)
    note(384,'D. Check status or view the clinic queue')
    f.rect(4,416,76,46,'Patient or\nclinic staff',size=11)
    box(174,416,143,46,'2.5 Retrieve status')
    f.text(83,404,'Status request',11,width=88,align='center')
    f.line([(80,425),(174,425)],arrow=True)
    f.line([(174,452),(80,452)],arrow=True)
    f.text(83,456,'Status / queue',11,width=88,align='center')
    f.store(344,428,105,'D3 Appointments',h=22)
    f.line([(344,439),(317,439)],arrow=True,color=BLUE)
    f.text(4,484,'Patients see their own visits. Clinic staff see the clinic queue.',11)
    f.save((__import__('pathlib').Path(__file__).parent/'04-appointment-refinement.mmd').read_text(encoding='utf8'))

if __name__ == '__main__':
    level1()
    level2()
