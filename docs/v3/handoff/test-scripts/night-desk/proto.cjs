const { chromium } = require('playwright');
const path='file:///home/user/DipLoFi/docs/v3/visions/a-night-desk/index.html';
(async()=>{
 const b = await chromium.launch();
 for (const [w,h,tag] of [[1440,900,'d'],[390,844,'p']]) {
  const p = await b.newPage({viewport:{width:w,height:h}});
  for (const s of ['arrive','playing','playing&rest=1','tune','tune&view=tasking']) {
    await p.goto(path+'?still=1&s='+s); await p.waitForTimeout(300);
    await p.screenshot({path:`/tmp/claude-0/s/804871997185/scratchpad/night-desk/proto/${tag}-${s.replace(/[&=]/g,'_')}.jpg`,type:'jpeg',quality:70});
  }
  await p.close();
 }
 await b.close();
})();
