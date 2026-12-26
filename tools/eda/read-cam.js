// Read manufacturing data only from the test coupon in an isolated editor
// session. No canvas writes, exports to arbitrary paths or order operations.
let project;
for(let i=0;i<50&&!project;i++){
  project=await eda.dmt_Project.getCurrentProjectInfo();
  if(!project)await new Promise(resolve=>setTimeout(resolve,400));
}
if(!project||!await eda.dmt_Project.waitForReady(project.uuid,30000))throw Error('PF-Link copy unavailable');
const boards=await eda.dmt_Pcb.getAllPcbsInfo();
if(boards.map(b=>b.name).sort().join(',')!=='A_Base,B_Frame,C_ECO,D_Datum,E_Overlap')
  throw Error('Expected the original five PF-Link board documents');
const wanted=[["A_Base","b413972eeab5a6d4"],["B_Frame","851c7b47e7391891"],["E_Overlap","762631c3ab894b2e"]];
const data=[];
for(const [name,id] of wanted){
  const selected=boards.find(b=>b.name===name&&b.uuid===id);
  if(!selected)throw Error('Unexpected PCB identity');
  const tab=await eda.dmt_EditorControl.openDocument(id);
  if(!tab||!await eda.dmt_EditorControl.activateDocument(tab)||!await eda.dmt_EditorControl.waitForDocumentReady(tab,30000))
    throw Error('No active sample PCB');
  const pads=await eda.pcb_PrimitivePad.getAll();
  if(pads.length!==36||!pads.some(p=>p.getState_PadNumber()==='TP01'&&p.getState_X()===(name==='A_Base'?300:name==='B_Frame'?1220:336)))
    throw Error('Wrong test coupon');
  const pin=pads.find(p=>p.getState_PadNumber()==='TP01');
  const expansion=pin.getState_SolderMaskAndPasteMaskExpansion();
  const drc=await eda.pcb_Drc.checkDetailed({includeGroups:true});
  const points=await eda.pcb_ManufactureData.getTestPointFile(name+'.csv','csv');
  if(!points)throw Error('Missing test point CSV');
  const file=await eda.pcb_ManufactureData.getGerberFile(name);
  if(!file||file.size>2*1024*1024)throw Error('Missing or oversized sample Gerber output');
  const bytes=new Uint8Array(await file.arrayBuffer());
  let raw='';
  for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  data.push({board:name,uuid:id,size:bytes.length,archive:btoa(raw),
    testShapes:pads.filter(p=>/^TP0[1-8]$/.test(p.getState_PadNumber())).map(p=>[p.getState_PadNumber(),p.getState_Pad(),p.getState_X(),p.getState_Y(),p.getState_Rotation()]),
    tp01:{id:pin.getState_PrimitiveId(),x:pin.getState_X(),y:pin.getState_Y(),
      net:pin.getState_Net(),pad:pin.getState_Pad(),expansion},
    drc:{state:drc.state,failed:drc.failedItems,count:drc.totalCount},csv:await points.text()});
}
return {version:eda.sys_Environment.getEditorCurrentVersion(),halfOffline:eda.sys_Environment.isHalfOfflineMode(),data};
