'use strict';
const assert=require('node:assert/strict');
module.exports=async function verifyNewOwnerDevice(page,server){
  const readCode = server.readCode;
  const otpCount=()=>server.readDeliveries().filter(d=>d.kind==='otp').length;
  async function verifyChallenge(root) {
    const before=otpCount();
    await root.getByRole('button',{name:'请求验证码'}).click();
    const until=Date.now()+10000;
    // A shared platform slot can legitimately leave the first status pending.
    // Query the actual UI again without issuing a second OTP or extending the
    // original ten-second check window.
    for(;;){
      await root.getByRole('button',{name:'查询发送状态'}).click({timeout:Math.max(1,until-Date.now())});
      try{
        await root.getByText(/网关已受理/).waitFor({timeout:Math.max(1,Math.min(250,until-Date.now()))});
        break;
      }catch(error){
        if(error.name!=='TimeoutError'||Date.now()>=until)throw error;
        const terminal=/私密飞书 · (未发送|发送失败|网关拒绝|受理状态未知)/.exec(await root.innerText());
        if(terminal)throw Error('Isolated OTP delivery: '+terminal[1]);
      }
    }
    await root.getByText(/网关已受理/).waitFor();
    assert.equal(otpCount(),before+1,'one isolated private OTP');
    await root.getByLabel('六位验证码').fill(readCode());
    await root.getByRole('button',{name:'验证身份'}).click();
    await root.getByText('身份已核验，可继续本次操作。',{exact:true}).waitFor();
  }
  await verifyChallenge(page.locator('[data-auth-purpose="new-device"]'));
  await page.getByRole('button',{name:'进入绯曜',exact:true}).click();
};
