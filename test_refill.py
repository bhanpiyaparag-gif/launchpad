import json
import unittest
from unittest.mock import patch
import refresh as r

def day(days):
    return (r.NOW+r.dt.timedelta(days=days)).isoformat()

def item(i,days=7):
    row=['Role '+str(i),'Company',0,'Remote',0,day(days),'Design','Apply','Open','https://example.org/app/'+str(i),'https://example.org/list/'+str(i)]
    return dict(row=row,ref=str(i),checked=r.STAMP)

def posting(i,days=7):
    return dict(id=i,regn_open=True,status='LIVE',regnRequirements=dict(reg_status='STARTED',end_regn_dt=day(days)),
        public_url='internships/test-'+str(i),title='Role '+str(i),organisation=dict(name='Company'),jobDetail=dict(type='wfh'))

def parse(row):
    i=row[10].split('/')[-2].split('-')[-1]
    row[4]=0
    row[5]=day(7)
    row[9]='https://example.org/app/'+i
    return row,'hash',i

class Refill(unittest.TestCase):
    def test_expirations_and_rerun(self):
        entries=[item(i,-1 if i<65 else 7) for i in range(220)]
        entries[65]['error']=True
        entries[66]['row'][5]=day(1)
        before=json.dumps(entries)
        def get(url):
            p=int(url.split('=')[-1])
            rows=[posting(0),posting(889,1)]+[posting(500+50*p+i) for i in range(50)]
            return json.dumps(dict(data=dict(data=rows)))
        with patch.object(r,'get',get),patch.object(r,'parse',parse):
            report=r.refill(entries,[],{})
            self.assertEqual(report['added'],67)
            self.assertEqual(report['buffered'],220)
            self.assertEqual(json.dumps(entries[:220]),before)
            self.assertEqual(len({e['row'][9] for e in entries}),len(entries))
            self.assertEqual(r.refill(entries,[],{})['added'],0)
    def test_unavailable(self):
        entries=[item(1)]
        errors=[]
        with patch.object(r,'get',side_effect=ValueError):
            self.assertEqual(r.refill(entries,errors,{})['buffered'],1)
        self.assertTrue(errors)
        self.assertEqual(len(entries),1)
    def test_milestones_and_country(self):
        self.assertEqual(r.country_area('Tokyo, Japan'),'Asia')
        self.assertEqual(r.country_area('Cape Town, South Africa'),'Africa')
        self.assertEqual(r.country_area('Rio, Brazil'),'South America')
        self.assertEqual(r.milestone('2028-01-05 11:00:00','AoE'),'2028-01-05T11:00:00-12:00')

if __name__=='__main__':unittest.main()
