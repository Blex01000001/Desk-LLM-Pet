const { app, BrowserWindow } = require('electron');
const { execFileSync } = require('child_process');
const path=require('path'),fs=require('fs'),os=require('os');
const ud=fs.mkdtempSync(path.join(os.tmpdir(),'zt')); app.setPath('userData',ud);
const ps=path.join(__dirname,'zt.ps1');
const run=(...a)=>execFileSync('powershell',['-NoProfile','-ExecutionPolicy','Bypass','-File',ps,...a.map(String)],{encoding:'utf8'}).trim();
const h=w=>w.getNativeWindowHandle().readBigUInt64LE();
const wait=ms=>new Promise(r=>setTimeout(r,ms));
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{ try{
 const pw=require('../src/main/pet-window');
 console.log('electron',process.versions.electron,'taskbar initially',run('get','tray'));
 for(const st of ['topmost','notopmost']){
  run(st,'tray'); console.log('--- taskbar',run('get','tray'));
  const pet=await pw.createPetWindow(); await wait(500);
  console.log('pet created: ex',run('get',h(pet)),'api',pet.isAlwaysOnTop());
  const [x,y]=pet.getPosition();
  const other=new BrowserWindow({x:x-100,y:y-100,width:400,height:400}); other.show(); other.focus(); other.moveTop(); await wait(500);
  console.log('normal window over it: ',run('above',h(pet),h(other)));
  pet.focus(); await wait(500); other.focus(); other.moveTop(); await wait(500);
  console.log('after pet focus+blur: ex',run('get',h(pet)),run('above',h(pet),h(other)),'api',pet.isAlwaysOnTop());
  other.destroy(); pet.destroy(); await wait(300);
 }}catch(e){console.log('ERR',e)} app.exit(0);
});
