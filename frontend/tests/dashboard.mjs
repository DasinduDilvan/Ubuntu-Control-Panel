import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'

const home = await mkdtemp(join(tmpdir(), 'ucp-smoke-'))
const root = 'http://127.0.0.1:18653'
const server = spawn('venv/bin/python', ['-B', '-m', 'uvicorn', 'app.main:app', '--no-access-log', '--port', '18653'], {
  cwd: '../backend', stdio: 'inherit',
  env: {...process.env, HOME:home, XDG_CONFIG_HOME:join(home,'.config')},
})
let browser
try {
  for (let n=0;n<100;n++) {
    if (server.exitCode !== null) throw Error('Cannot start isolated test server')
    const health = await fetch(root+'/api/health').catch(()=>null)
    if (health?.ok) break
    await wait(100)
  }
  const headers = {'X-Panel-Request':'1'}
  assert.equal((await fetch(root+'/api/session')).status,403)
  assert.equal((await fetch(root+'/api/session',{headers})).status,200)
  assert.equal((await fetch(root+'/api/session',{headers:{...headers,Origin:'https://example.org'}})).status,403)
  browser = await chromium.launch({channel:'chrome', headless:true, chromiumSandbox:true})
  const page = await browser.newPage({viewport:{width:1440,height:900}})
  const errors = []
  page.on('pageerror', err => {console.log(err.message); errors.push(err.message)})
  page.on('response', res => {if(res.status()>=400) errors.push(res.status()+' '+new URL(res.url()).pathname)})
  page.on('dialog', dialog => dialog.accept())
  await page.route('**/api/**', route => {
    const req=route.request()
    const path=new URL(req.url()).pathname
    if(req.method()==='GET' || path==='/api/settings' || path.startsWith('/api/applications/startup')) return route.continue()
    errors.push('Unexpected write '+path)
    return route.abort()
  })
  await page.goto(root)
  await page.locator('.sidebar').waitFor()
  assert.equal(new URL(page.url()).hash,'')
  const buttons=page.locator('.sidebar button')
  assert.equal(await buttons.count(),17)
  for(let i=0;i<17;i++){
    const button=buttons.nth(i)
    const name=(await button.innerText()).trim()
    console.log('Opening',name); await button.click()
    await wait(150)
    await page.waitForFunction(() => !document.querySelector('main [class$=-loading]') && !document.querySelector('main')?.innerText.includes('Loading'))
    await page.waitForFunction(()=>document.querySelector('main')?.innerText.trim().length>25)
    const main=page.locator('main')
    console.log(name, (await main.innerText()).length, 'characters')
    if (name==='Applications') {
      for(const tab of await page.locator('.applications-tab').all()) await tab.click()
    }
    if(name==='Services'){
      const row=page.locator('tbody tr').filter({has:page.getByText('dbus',{exact:true})})
      assert.ok(await row.count())
      await row.getByText('Manage').click()
      await page.getByText('Protected service. Changes are restricted.').waitFor()
      await page.getByLabel('Close service details').click()
    }
    if(name==='Startup & Boot'){
      await page.getByRole('button',{name:'Startup Applications',exact:true}).click()
      await page.getByText('Add startup application',{exact:true}).click()
      await page.getByPlaceholder('Application name',{exact:true}).fill('Panel smoke test')
      await page.getByPlaceholder('Command or executable path').fill('/usr/bin/true')
      await page.getByRole('button',{name:'Add application',exact:true}).click()
      const entry=page.locator('tr').filter({hasText:'Panel smoke test'})
      for(const name of ['Disable','Enable','Remove']) await entry.getByRole('button',{name,exact:true}).click()
      await entry.waitFor({state:'detached'})
      for(const tab of (await page.locator('.sb-tabs button').all()).slice(2)) {
        await tab.click()
        await wait(150)
        await page.waitForFunction(() => !document.querySelector('main [class$=-loading]') && !document.querySelector('main')?.innerText.includes('Loading'))
        await page.locator('.sb-content .sb-loading').waitFor({state:'hidden'})
        assert.equal(await page.locator('.sb-error-message').count(),0)
      }
    }
    if(name==='Settings'){
      await page.locator('main select').selectOption('50')
      await page.getByText('Save preferences').click()
      await page.getByText('Changes saved.').waitFor()
      assert.equal((await (await fetch(root+'/api/settings',{headers})).json()).log_limit,50)
    }
    for(const width of [900,1440]){
      await page.setViewportSize({width,height:width===900?600:900})
      if(await main.evaluate(el=>el.scrollWidth>el.clientWidth+2)) errors.push(name+' overflow at '+width)
    }
  }
  await page.evaluate(() => sessionStorage.clear())
  await page.reload()
  await page.locator('.sidebar').waitFor()
  assert.deepEqual(errors,[])
  console.log('17 pages, session checks, startup lifecycle and saved preferences passed')
} finally {
  await browser?.close()
  if (server.exitCode === null) {
    const stopped = new Promise(resolve => server.once('exit', resolve))
    server.kill()
    await stopped
  }
  await rm(home,{recursive:true,force:true})
}
