import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parent))
from report import aggregate


class Reports(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup); self.tmp = Path(tmp.name)

    def runfile(self, key, status='exported', result='pass'):
        p = self.tmp / key / 'run.json'; p.parent.mkdir(); a = {'number':0,'status':status}
        if status == 'exported':
            a.update(sessionModelVerified=True,tools={'terminal':'agent.completed','completed':1},artifacts={'web':{'sha256':'a'*64},'project':{'sha256':'b'*64}})
            if result: a['browser']={'source':'automated-browser','steps':15,'result':result,'webSha256':'a'*64}
        p.write_text(json.dumps({'schema':1,'mode':'daemon','base':'local','projectId':key,'conversationId':key,'model':{'provider':'test','id':'fake'},'attempts':[a]})); return p

    def receipt(self,p,amount,cur='USD'):
        r=json.loads(p.read_text()); h=hashlib.sha256(p.read_bytes()).hexdigest()
        b={**{k:r[k] for k in ('model','projectId','conversationId')},'inputSha256':{'run':h},'status':'reconciled','billSource':'provider-bill','issues':[],'taskBilledAmount':amount,'currency':cur}
        p.with_name('billing-report.json').write_text(json.dumps(b)); return h

    def test_failed_missing_and_inprogress_stay_in_denominator(self):
        paths=[self.runfile('a'),self.runfile('b',result=None),self.runfile('c','failed'),self.runfile('d','in-progress')]
        v=aggregate(paths); self.assertEqual(v['firstPlayable']['percent'],25);self.assertEqual(v['exportSuccess']['percent'],50);self.assertEqual(v['tasksWithUnknownCost'],4); self.assertIsNone(v['devicePassAmongTested']['percent'])

    def test_costs_separate_currencies_and_zero_vs_unknown(self):
        paths=[self.runfile(x) for x in 'abcd'];self.receipt(paths[0],'0.0');self.receipt(paths[1],'0.2');self.receipt(paths[2],'4','CNY');v=aggregate(paths);self.assertEqual(v['settledCostsByCurrency']['USD']['meanPerSettledTask'],'0.1');self.assertEqual(v['tasksWithUnknownCost'],1)

    def test_duplicate_and_mismatched_billing_rejected(self):
        p=self.runfile('a'); self.receipt(p,'0.5');
        with self.assertRaises(ValueError): aggregate([p,p])
        p.write_text(p.read_text()+'\n');
        with self.assertRaises(ValueError): aggregate([p])

    def test_attestation_bound_to_distinct_native_artifact_and_run(self):
        p=self.runfile('x');v={'source':'operator-device-review','runSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'webSha256':'a'*64,'devicePackageSha256':'c'*64,'result':'fail'}
        att=p.with_name('device-check.json');att.write_text(json.dumps(v));self.assertEqual(aggregate([p])['devicePassAmongTested'],{'numerator':0,'denominator':1,'percent':0.0});v['devicePackageSha256']='a'*64;att.write_text(json.dumps(v));
        with self.assertRaises(ValueError):aggregate([p])

    def test_repair_does_not_turn_first_try_into_a_pass(self):
        p=self.runfile('a');r=json.loads(p.read_text()); r['attempts']=[{'number':0,'status':'failed'},dict(r['attempts'][0],number=1)];p.write_text(json.dumps(r));v=aggregate([p]);self.assertEqual(v['firstPlayable']['numerator'],0);self.assertEqual(v['exportSuccess']['numerator'],1)
        with self.assertRaises(ValueError):aggregate([p],simulation=True)

if __name__=='__main__': unittest.main()
