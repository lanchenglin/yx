"""Drive the published Chinese academy on desktop/mobile. Creates only a temporary browser profile."""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',type=Path,required=True);p.add_argument('--port',type=int,default=43123);a=p.parse_args()
    if not 1024 <= a.port <= 65535:p.error('Use a local unprivileged port')
    a.out.mkdir(mode=0o700);origin=f'http://127.0.0.1:{a.port}';errors=[];external=[];checks=[]
    with sync_playwright() as driver:
        browser=driver.chromium.launch(executable_path=os.getenv('CHROME_BIN') or shutil.which('google-chrome'),headless=True,chromium_sandbox=True,args=['--disable-dev-shm-usage','--disable-background-networking'])
        ctx=browser.new_context(locale='zh-CN',viewport={'width':1280,'height':900},service_workers='block')
        def guard(route):
            u=urlsplit(route.request.url)
            if (u.scheme=='http' and u.netloc==urlsplit(origin).netloc) or u.scheme=='data':return route.continue_()
            external.append(u.hostname);return route.abort()
        ctx.route('**/*',guard)
        page=ctx.new_page(); page.on('pageerror',lambda _:errors.append('JavaScript exception'))
        page.on('console',lambda m:errors.append(m.text[:160]) if m.type=='error' else None)
        page.goto(origin+'/?course=components',wait_until='networkidle');chapter=page.locator('.oa-chapter');assert chapter.locator('li:has(h4)').count()>=13;checks.append('components deep link')
        etcd=chapter.locator('li:has(h4)').filter(has=page.locator('h4',has_text='etcd')).first
        etcd.locator('.oa-reading-notes > summary').click();assert 'revision' in etcd.inner_text();checks.append('read component notes before practising')
        etcd.get_by_role('button',name=re.compile('练习小关')).click();assert page.locator('.oa-output').is_visible();assert page.locator('.oa-explanation').count()==0
        wrong=page.locator('.oa-choices button').filter(has_text='4ms 就是');wrong.click();assert '答错了' in page.locator('.oa-verdict').inner_text();assert page.locator('.oa-explanation p').count()==4;assert page.locator('.oa-choices button:disabled').count()==4; checks.append('wrong answer explains all four options and locks the question')
        page.screenshot(path=str(a.out/'etcd-answer.png'),full_page=True);page.reload(wait_until='networkidle');page.get_by_role('button',name='继续上次').click();assert 'Raft' in page.locator('#oa-question').inner_text();checks.append('resume after reload')
        page.get_by_role('button',name='错题复习',exact=True).click();page.get_by_role('button',name=re.compile('开始复习')).click();page.locator('.oa-choices button').filter(has_text='第一份列出角色和进度').click();assert '答对了' in page.locator('.oa-verdict').inner_text();page.get_by_role('button',name='查看结算').click();page.get_by_role('button',name='错题复习',exact=True).click();assert page.get_by_text('暂无待复习的错题',exact=True).is_visible();checks.append('successful review clears mistake')
        page.get_by_role('button',name='搜索与速查',exact=True).click();page.get_by_label('命令速查',exact=True).check();page.locator('#oa-search').fill('docker logs --tail 50');assert page.locator('article dl').first.is_visible();checks.append('command lookup includes option meaning')
        page.set_viewport_size({'width':390,'height':844});page.get_by_role('button',name='课程目录',exact=True).click();page.locator('#oa-course-picker').select_option('components');page.get_by_role('button',name='练三题',exact=True).click();
        for i in range(3):
            page.locator('.oa-choices button').first.click();page.get_by_role('button',name='下一题' if i<2 else '查看结算',exact=True).click()
        assert page.get_by_role('heading',name='练三题结算').is_visible();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');checks.append('mobile course picker and three-question round')
        page.goto(origin+'/?view=kubectl&q=rollout',wait_until='networkidle');page.get_by_role('heading',name='kubectl 命令手册',exact=True).wait_for();assert page.locator('#oa-kubectl-query').input_value()=='rollout'
        page.locator('#oa-kubectl-query').fill('--to-revision=12');page.get_by_label('操作性质').select_option('preview');assert page.locator('.oa-command-card').count()==1 and '--dry-run=server' in page.locator('.oa-command-card code').inner_text()
        page.get_by_label('操作性质').select_option('change');assert page.locator('.oa-command-card').count()==1 and '--dry-run' not in page.locator('.oa-command-card code').inner_text();assert page.locator('.oa-command-card strong').inner_text()=='写入变更'; checks.append('rollout deep link and preview/write distinction')
        page.get_by_label('操作性质').select_option('read');page.get_by_role('button',name='清除筛选',exact=True).click();assert page.locator('.oa-command-card').count()>=43
        page.get_by_role('button',name='课程目录',exact=True).click();page.locator('#oa-course-picker').select_option('kubernetes');page.get_by_role('button',name='练习小关：最多等五分钟：提前成功、超时、进度失败怎么分',exact=True).click()
        page.locator('.oa-choices button').filter(has_text='仍要等满 300 秒').click();assert '答错了' in page.locator('.oa-verdict').inner_text() and page.locator('.oa-explanation').count()==4;page.get_by_role('button',name='下一题').click()
        assert 'timed out' in page.locator('.oa-output').inner_text();page.locator('.oa-choices button').filter(has_text='记录客户端等待超时').click();assert '答对了' in page.locator('.oa-verdict').inner_text();checks.append('mobile rollback lesson: early completion and timeout do not mutate the cluster')
        # Deep links for every newly supported product. Use the real site; never connect to a service.
        for tool,title in [('docker','Docker'),('mysql','MySQL'),('nginx','Nginx'),('redis','Redis'),('kafka','Kafka'),('zookeeper','ZooKeeper')]:
            page.goto(f'{origin}/?view=commands&tool={tool}',wait_until='domcontentloaded'); page.get_by_role('heading',name=title+' 命令手册',exact=True).wait_for(); assert page.locator('.oa-command-card').count()>=12
        page.locator('#oa-product').select_option('mysql');page.locator('#oa-kubectl-query').fill('SHOW REPLICA STATUS');assert page.locator('.oa-command-card code').first.is_visible();checks.append('all seven product handbooks and MySQL replication lookup')
        page.goto(origin+'/?course=troubleshooting',wait_until='domcontentloaded');page.get_by_role('button',name='练习小关：看到退出码 137，能否断言是 OOM？').click();page.locator('.oa-choices button').filter(has_text='两例均已证明 Java 堆耗尽').click();assert '答错了' in page.locator('.oa-verdict').inner_text() and page.locator('.oa-explanation').count()==4;checks.append('adapted incident case with four contextual explanations')
        # The daily sampler has just three questions; a real replication lesson carries on beyond it.
        page.goto(origin+'/?course=mysql#lesson-mysql-replication-path',wait_until='domcontentloaded');entry=page.locator('#lesson-mysql-replication-path');entry.get_by_role('button').click()
        for i in range(3):
            page.locator('.oa-choices button').first.click();assert page.locator('.oa-explanation').count()==4;page.get_by_role('button',name='下一题',exact=True).click()
        assert '第 4 / 8 题' in page.locator('.oa-reading > .oa-eyebrow').inner_text();fourth=page.locator('#oa-question').inner_text()
        page.reload(wait_until='domcontentloaded');assert '第 4 题续练' in entry.get_by_role('button').inner_text();entry.get_by_role('button').click();assert page.locator('#oa-question').inner_text()==fourth
        for i in range(4,9):
            page.locator('.oa-choices button').first.click();page.get_by_role('button',name='下一题' if i<8 else '查看结算',exact=True).click()
        assert page.get_by_role('heading',name='小关结算',exact=True).is_visible();checks.append('full eight-question MySQL lesson resumes at question four after reload and reaches final summary')
        # Protection against treating a Deployment, a Pod's printable STATUS, and the OS process as one thing.
        page.goto(origin+'/?course=kubernetes#lesson-kubernetes-deployment-terminating',wait_until='domcontentloaded')
        row=page.locator('#lesson-kubernetes-deployment-terminating');row.locator('.oa-reading-notes > summary').click();assert '现场三问' in row.inner_text()
        row.get_by_role('button').click();page.locator('.oa-choices button').filter(has_text='P1 的删除已被记录').click();assert '答对了' in page.locator('.oa-verdict').inner_text();assert page.locator('.oa-explanation').count()==4
        checks.append('Terminating triage: distinguish parent object from the deleting Pod')
        page.goto(origin+'/?course=components#lesson-components-proxy-iptables-ipvs',wait_until='domcontentloaded');row=page.locator('#lesson-components-proxy-iptables-ipvs');row.locator('.oa-reading-notes > summary').click()
        table=row.get_by_role('table');assert table.get_by_role('columnheader',name='IPVS 模式').is_visible() and table.get_by_role('columnheader',name='iptables 模式').is_visible();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        row.get_by_role('button').click();page.locator('.oa-choices button').first.click();assert page.locator('.oa-explanation').count()==4
        checks.append('mobile proxy comparison table and four feedback explanations')
        page.goto(origin+'/?course=components#lesson-components-service-node-skew',wait_until='domcontentloaded');row=page.locator('#lesson-components-service-node-skew');row.get_by_role('button').click()
        page.locator('.oa-choices button').filter(has_text='源节点 B 的访问路径值得优先核对').click();assert '答对了' in page.locator('.oa-verdict').inner_text() and page.locator('.oa-explanation').count()==4
        page.get_by_role('button',name='下一题').click();assert 'PodIP:8080' in page.locator('.oa-output').inner_text();page.locator('.oa-choices button').filter(has_text='先归因于整个 B 到 C').click();assert '答错了' in page.locator('.oa-verdict').inner_text() and page.locator('.oa-explanation').count()==4;checks.append('single-node Service incident: compare source nodes and distinguish VIP from direct backend evidence')
        assert not errors and not external,(errors,external);print(json.dumps({'browser':browser.version,'checks':checks,'pageErrors':errors,'offOriginRequests':external},ensure_ascii=False));browser.close()

if __name__=='__main__':main()
