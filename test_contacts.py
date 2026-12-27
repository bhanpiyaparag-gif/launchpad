"""Offline checks. Run python3 -B -m unittest test_contacts."""
import unittest
from contacts import enrich
URL='https://example.edu/research/'
PROFILE=URL+'faculty/ada-lane'
STAMP='2026-12-20T15:00:00+00:00'
PAGE='<h1>Research Summer 2027</h1><p>For program questions contact <a href="faculty/ada-lane">Professor Ada Lane</a> (lane@example.edu) with questions about eligibility or projects.</p>'
BIO='Ada Lane, Professor of Computing. Email lane@example.edu. Research interests: computer vision and robotics.'
def scan(page=PAGE,bio=BIO):
    e={'row':['Research Summer 2027','University',0,'Campus',0,'2027-02-01','AI','','',URL,URL]}
    enrich([e],STAMP,{URL:page,PROFILE:bio}.__getitem__)
    return e
class Tests(unittest.TestCase):
    def test_new_opportunity(self):
        c=scan()['contact']
        self.assertEqual(c['email'],'lane@example.edu')
        self.assertEqual(c['profile'],PROFILE)
        self.assertIn('computer vision',[t['topic'] for t in c['topics']])
    def test_reject(self):
        for bad in (BIO.replace('Ada','Alice'),BIO.replace('lane@','other@')):
            self.assertFalse(scan(bio=bad)['contacts'])
        for page in (PAGE.replace('example.edu','other.org'),PAGE.replace('lane@example.edu',''),PAGE+' Do not contact faculty.',PAGE.replace('contact','technical support')):
            self.assertFalse(scan(page)['contacts'])
    def test_committee(self):
        page=PAGE.replace('For program questions contact','Committee chair:').replace('Professor ','')
        self.assertEqual(scan(page)['contact']['name'],'Professor Ada Lane')
    def test_removed_contact_and_expiry(self):
        e=scan()
        enrich([e],'2026-12-28T15:00:00+00:00',{}.__getitem__)
        self.assertNotIn('contact',e)
        e=scan()
        enrich([e],STAMP,{URL:PAGE.replace('lane@example.edu','') }.__getitem__)
        self.assertNotIn('contact',e)
if __name__=='__main__':unittest.main()
