// CLI async function body. Use only on a NEW local project with one empty PCB1.
// lceda-pro invoke --session <lab> --code-file tools/eda/create-link.js --timeout 180000
// Uses native mil coordinates. Never run this on a production board.
const info=await eda.dmt_Project.getCurrentProjectInfo();
if(!eda.sys_Environment.isHalfOfflineMode() || !info?.friendlyName?.startsWith('PF-Link-Lab-'))
  throw Error('Create a dedicated half-offline project named PF-Link-Lab-<suffix>.');
const tree=async()=>{
  if(!await eda.dmt_Project.waitForReady(info.uuid))throw Error('Project not ready');
  return eda.dmt_Pcb.getAllPcbsInfo();
};
const activate=async id=>{
  const tab=await eda.dmt_EditorControl.openDocument(id);
  if(!tab || !await eda.dmt_EditorControl.activateDocument(tab) ||
    !await eda.dmt_EditorControl.waitForDocumentReady(tab,30000))throw Error('Activation failed');
  if((await eda.pcb_PrimitivePad.getAll()).length || (await eda.pcb_PrimitiveComponent.getAll()).length ||
     (await eda.pcb_PrimitiveLine.getAll()).length || (await eda.pcb_PrimitivePolyline.getAll()).length)
    throw Error('Refusing to draw on a nonempty PCB');
};
const existing=await tree();
if(existing.length!==1 || existing[0].name!=='PCB1')throw Error('Expected a single new PCB1');
await activate(existing[0].uuid);
const variants=['A_Base','B_Frame','C_ECO','D_Datum','E_Overlap'];
const check=(v,label)=>{if(!v)throw Error('Native command failed: '+label);return v;};
const results=[];
for (const name of variants){
  const id=name===variants[0]?existing[0].uuid:check(await eda.dmt_Pcb.createPcb(),'create PCB');
  await tree();
  const before=await eda.dmt_Pcb.getPcbInfo(id);
  check(before,'read back PCB');
  check(await eda.dmt_Pcb.modifyPcbName(id,name),'rename');
  if(!(await tree()).some(p=>p.name===name && p.uuid===id))throw Error('Rename not visible');
  await activate(id);
  const frame=name==='B_Frame', eco=name==='C_ECO', bad=name==='D_Datum', partial=name==='E_Overlap';
  const rot=frame?90:0;
  const xy=(x,y)=>frame?[2400-y,x-1000]:eco?[x+200,y-130]:[x,y];
  const pad=async(layer,number,x,y,angle,shape,net,hole,kind,plated=false)=>{
    check(await eda.pcb_PrimitivePad.create(layer,number,...xy(x,y),angle+rot,shape,net,hole,0,0,0,plated,kind,
      undefined,{topSolderMask:2,bottomSolderMask:2,topPasteMask:-100,bottomPasteMask:-100}),'pad '+number);
  };
  const line=async(net,layer,x,y,X,Y)=>{
    if(x===X&&y===Y)return;
    check(await eda.pcb_PrimitiveLine.create(net,layer,...xy(x,y),...xy(X,Y),10,false),'track '+net);
  };
  const label=async(x,y,text,size=32)=>{
    check(await eda.pcb_PrimitiveString.create(3,...xy(x,y),text,'default',size,6,5,rot,false,0,false,false),'label');
  };
  const path=[...xy(0,0),'L',...xy(2000,0),...xy(2000,1420),...xy(0,1420),...xy(0,0)];
  check(await eda.pcb_PrimitivePolyline.create('',11,eda.pcb_MathPolygon.createPolygon(path),5,false),'outline');
  const holes=[[112,112],[1888+(bad?18:0),112],[112,1308],[1888,1308]];
  for(const [i,[x,y]] of holes.entries()){
    await pad(12,'H'+(i+1),x,y,0,['ELLIPSE',110,110],'',['ROUND',110],0);
  }
  await label(325,750,'PF-LINK',54);
  await label(325,664,'REV '+name[0]+'    /    16 CH',31);
  await label(1675,738,'J1   2 x 8',42);
  await label(1675,670,'2.54 mm',32);
  const nets=['UART_TX','UART_RX','3V3','GND','SWCLK','SWDIO','NRST','BOOT0',
              'SCL','SDA','CAN_TX','CAN_RX','VREF','ADC0','GND_S','GND_S'];
  if(eco)[nets[2],nets[3]]=[nets[3],nets[2]];
  for(let i=0;i<16;i++){
    const n=i+1, j=i%8, upper=i<8, sign=upper?1:-1;
    const hx=650+j*100, hy=upper?760:660, net=nets[i];
    await pad(12,'J1-'+n,hx,hy,0,n===1?['RECT',68,68,0]:['ELLIPSE',68,68],net,['ROUND',38],0,true);
    if(n===16)await line(net,2,hx-100,hy,hx,hy);
    if(eco && n===16)continue; // One of the two sense points was removed.
    let x=300+j*200, y=upper?1180:240, angle=0;
    let layer=n>=13?2:1, shape=['ELLIPSE',64,64];
    if(n===5){shape=['RECT',84,60,0];angle=30;}
    if(n===9){shape=['RECT',76,60,0];angle=0;}
    if(n===10){shape=['OVAL',98,62];angle=30;}
    if(n===13){shape=['RECT',92,62,12];angle=-30;}
    if(eco||partial){
      if(n===1)x+=36;
      if(n===9){x+=38;angle=15;}
    }
    if(eco){
      if(n===2)layer=2;
      if(n===5)x+=8;
      if(n===6)x+=68;
      if(n===7)shape=['ELLIPSE',18,18];
      if(n===15)x+=100;
    }
    const number='TP'+String(n).padStart(2,'0');
    await pad(layer,number,x,y,angle,shape,net,null,1);
    const elbow=hy+sign*Math.abs(x-hx);
    await line(net,layer,hx,hy,x,elbow);
    await line(net,layer,x,elbow,x,y);
    await label(x,y+sign*95,number,32);
    await label(x,y-sign*95,net,25);
  }
  check(await eda.pcb_Document.save(),'save');
  const live=await eda.pcb_PrimitivePad.getAll();
  const tips=live.filter(p=>p.getState_PadType()===1);
  if(tips.length!==(eco?15:16) || live.length!==tips.length+20)throw Error('Unexpected pad count for '+name);
  const csv=await eda.pcb_ManufactureData.getTestPointFile(name+'.csv','csv');
  const drc=await eda.pcb_Drc.checkDetailed({includeGroups:true});
  results.push({name,board:before.parentBoardName??null,pads:live.length,tests:tips.length,
    nativeCSV:await check(csv,'test point CSV').text(),drc:{state:drc.state,failed:drc.failedItems,
      count:drc.totalCount,violations:drc.violations.slice(0,8)}});
}
return {summary:results.map(r=>[r.name,r.pads,r.tests,r.drc.state,r.drc.count]),results};
