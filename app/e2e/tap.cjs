/** press a button that may be folded away: opens "more" first when it has to */
module.exports=async(p,sel)=>{if(!await p.$(sel)){const m=await p.$('.nv .up, [data-a=extras], .tool[data-a=more], [data-a=gm]');if(m)await m.click();await p.waitForTimeout(150)}await p.click(sel)};
