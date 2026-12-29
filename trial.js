const fs=require("fs"),cp=require("child_process");
const V={asis:()=>{},nofilter:()=>css(/filter: drop-shadow[^;]*;|filter: brightness[^;]*;/g,""),nocanvas:()=>js("function judgeLogo(img){try{",'function judgeLogo(img){return "plain";try{'),nowrf:()=>js("willReadFrequently:true","willReadFrequently:false"),notextshadow:()=>css(/text-shadow: 0 1px[^;]*;/g,""),nologo:()=>js("function titleLogo(logos){",'function titleLogo(logos){return"";'),noanim:()=>css(/  animation: tvtFadeIn 0\.35s ease;\n/g,"")};
const C=fs.readFileSync("styles.css","utf8"),J=fs.readFileSync("build/app.js","utf8");let c,j;
const css=(a,b)=>{const n=c.replace(a,b);if(n===c)throw Error("css");c=n},js=(a,b)=>{const n=j.replace(a,b);if(n===j)throw Error("js "+a);j=n};
let s=fs.readFileSync("screens.test.js","utf8");const a=s.indexOf("  // The loading screen, held up");
fs.writeFileSync("_t.js",s.slice(0,a)+`
  for(const scheme of ["light","dark"]){const page=await open(scheme);await shoot(page,"w");await page.getByText("The Lantern Coast").first().click();await page.waitForTimeout(1000);await shoot(page,"s");await page.keyboard.press("Escape");await tab(page,"Explore");await shoot(page,"e");await page.context().close()}
  console.log("OK "+errors.join("/"));process.exit(0)})().catch(e=>{console.log("BAD "+e.message.split("\\n")[0]+e.stack.split("\\n").filter(l=>/_t.js/.test(l)).join("|"));process.exit(1)});`);
const only=process.argv.slice(2);
for(const[n,f]of Object.entries(V)){if(only.length&&!only.includes(n))continue;c=C;j=J;f();fs.writeFileSync("styles.css",c);fs.writeFileSync("build/app.js",j);for(let i=0;i<2;i++){const r=cp.spawnSync("node",["_t.js",".","out"],{encoding:"utf8"});console.log("RESULT",n,i,(r.stdout+r.stderr).trim().slice(-300))}}
