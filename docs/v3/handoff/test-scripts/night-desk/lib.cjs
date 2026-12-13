const { chromium } = require('playwright');
const ARGS = ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'];
const BASE = process.env.BASE || 'http://localhost:5183/';
async function launch() { return chromium.launch({ args: ARGS }); }
async function open(browser, { w=1440, h=900, touch=false, reduced=false, dsf=1, url=BASE, storage=null, init=null, perms=true } = {}) {
  const ctx = await browser.newContext({ viewport:{width:w,height:h}, deviceScaleFactor:dsf, hasTouch:touch, isMobile:touch, reducedMotion: reduced?'reduce':'no-preference', permissions: perms?['clipboard-read','clipboard-write']:[] });
  const page = await ctx.newPage();
  const log = { errors:[], pageErrors:[], foreign:[] };
  page.on('console', m => { if (m.type()==='error') log.errors.push(m.text()); });
  page.on('pageerror', e => log.pageErrors.push(String(e)));
  page.on('request', r => { const u=r.url(); if (!u.startsWith(new URL(BASE).origin) && !u.startsWith('data:') && !u.startsWith('blob:')) log.foreign.push(u); });
  if (storage) await ctx.addInitScript((s)=>{ if(!localStorage.getItem('diplofi:v2')) localStorage.setItem('diplofi:v2', s); }, storage);
  if (init) await ctx.addInitScript(init);
  await page.goto(url);
  await page.waitForSelector('#btn-tune-in');
  return { ctx, page, log };
}
module.exports = { launch, open, BASE };
