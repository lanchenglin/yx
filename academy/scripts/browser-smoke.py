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
        assert not errors and not external,(errors,external);print(json.dumps({'browser':browser.version,'checks':checks,'pageErrors':errors,'offOriginRequests':external},ensure_ascii=False));browser.close()

if __name__=='__main__':main()
