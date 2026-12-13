const { launch, open } = require('./lib.cjs');
(async()=>{
  const b = await launch();
  for (const [w,h,touch] of [[1440,900,false],[390,844,true],[844,390,true],[320,568,true],[1366,768,false]]) {
    const { page, log } = await open(b,{w,h,touch});
    await page.waitForTimeout(1500);
    const tag=`${w}x${h}`;
    await page.screenshot({path:`tmp/${tag}-landing.jpg`,type:'jpeg',quality:70});
    await page.click('#btn-tune-in'); await page.waitForTimeout(1500);
    await page.screenshot({path:`tmp/${tag}-playing.jpg`,type:'jpeg',quality:70});
    await page.click('#btn-station-list'); await page.waitForTimeout(700);
    await page.screenshot({path:`tmp/${tag}-stations.jpg`,type:'jpeg',quality:70});
    await page.click('#sheet-tab-tasking'); await page.waitForTimeout(300);
    await page.screenshot({path:`tmp/${tag}-taskings.jpg`,type:'jpeg',quality:70});
    await page.click('#btn-close-stations'); await page.waitForTimeout(400);
    await page.click('#btn-customize'); await page.waitForTimeout(700);
    await page.screenshot({path:`tmp/${tag}-mix.jpg`,type:'jpeg',quality:70});
    console.log(tag, JSON.stringify(log));
    await page.context().close();
  }
  await b.close();
})();
