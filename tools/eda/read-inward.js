// JLCEDA CLI invoke body. Read-only, with one E_Overlap replaced in a PF-Link copy.
// A headless render can answer invoke before it has attached the project.
let proj;
for(let i=0;i<60&&!proj;i++){
  proj=await eda.dmt_Project.getCurrentProjectInfo();
  if(!proj)await new Promise(resolve=>setTimeout(resolve,500));
}
if(!proj||!await eda.dmt_Project.waitForReady(proj.uuid,30000))throw Error('PF-Link unavailable');
const boards=await eda.dmt_Pcb.getAllPcbsInfo();
if(boards.map(b=>b.name).sort().join(',')!=='A_Base,B_Frame,C_ECO,D_Datum,E_Overlap')
  throw Error('Expected the five PF-Link documents');
const doc=boards.find(b=>b.name==='E_Overlap');
if(doc.uuid!=='762631c3ab894b2e')throw Error('Expected the sample E_Overlap');
const tab=await eda.dmt_EditorControl.openDocument(doc.uuid);
if(!tab||!await eda.dmt_EditorControl.activateDocument(tab)||!await eda.dmt_EditorControl.waitForDocumentReady(tab,30000))
  throw Error('PCB inactive');
const pads=await eda.pcb_PrimitivePad.getAll();
if(pads.length!==36)throw Error('Unexpected pad count');
const tips=pads.filter(p=>p.getState_PadType()===1);
const readback=tips.map(p=>({id:p.getState_PrimitiveId(),num:p.getState_PadNumber(),
  x:p.getState_X(),y:p.getState_Y(),layer:p.getState_Layer(),angle:p.getState_Rotation(),
  pad:p.getState_Pad(),net:p.getState_Net(),hole:p.getState_Hole()}));
if(readback.length!==16||!readback.some(p=>p.num==='TP02'&&p.id==='3f847f8efa8e2259'&&p.x===464&&p.y===1180))
  throw Error('Expected the E_Inward variant');
const csv=await eda.pcb_ManufactureData.getTestPointFile('E_Inward.csv','csv');
if(!csv)throw Error('Missing native CSV');
const drc=await eda.pcb_Drc.checkDetailed({includeGroups:true});
return {version:eda.sys_Environment.getEditorCurrentVersion(),board:doc.name,pcb:doc.uuid,
  readback,csv:await csv.text(),drc:{state:drc.state,failed:drc.failedItems,count:drc.totalCount}};
