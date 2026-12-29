exports.as=async(p,r)=>{if(await p.isVisible('#role')){await p.click('#role');await p.click(`.pop [data-as=${r}]`)}else{await p.waitForTimeout(300);if(!await p.evaluate(()=>document.querySelector('#menu').open))await p.click('#open-menu');await p.click('#role2');await p.click(`#menu [data-as=${r}]`)}};
exports.day=async(p,i)=>{await p.click('#bk-day');for(let k=0;k<4&&!await p.locator(`[data-bkday="${i}"]`).count();k++)await p.click('#bkday-next');await p.click(`[data-bkday="${i}"]`)};
// choose a treatment in the booking form: find it by its name on the menu, then tap it
exports.pick=async(p,id)=>{const n=await p.evaluate(id=>SERVICES.find(s=>s.id===id).name,id);if(!await p.locator('input#bk-service').count())await p.click('#bk-service');await p.fill('#bk-service',n);await p.click(`#bk-list [data-treat="${id}"]`)};
// somebody walked in: the first free time, and how they came
exports.walkin=async p=>{await p.click('#panel [data-slot]');await p.click('#bk-from label:has(#fr-4)')};
