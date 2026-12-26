// JLCEDA CLI invoke body. Read H2 and run DRC on an isolated PF-Link copy.
const proj=await eda.dmt_Project.getCurrentProjectInfo();
if(!proj||!await eda.dmt_Project.waitForReady(proj.uuid))throw Error('Not ready');
const all=await eda.dmt_Pcb.getAllPcbsInfo();
if(all.map(x=>x.name).sort().join(',')!=='A_Base,B_Frame,C_ECO,D_Datum,E_Overlap')throw Error('Only a PF-Link copy');
const doc=all.find(b=>b.name==='B_Frame');
const tab=await eda.dmt_EditorControl.openDocument(doc.uuid);
if(!tab||!await eda.dmt_EditorControl.activateDocument(tab)||!await eda.dmt_EditorControl.waitForDocumentReady(tab,30000))throw Error('PCB inactive');
const items=(await eda.pcb_PrimitivePad.getAll()).filter(p=>p.getState_PadNumber()==='H2');
if(items.length!==1)throw Error('Expected one H2');
const p=items[0];
const drc=await eda.pcb_Drc.checkDetailed({includeGroups:true});
return {version:eda.sys_Environment.getEditorCurrentVersion(),board:doc.name,pcb:doc.uuid,
  h2:{num:p.getState_PadNumber(),id:p.getState_PrimitiveId(),x:p.getState_X(),y:p.getState_Y(),
    hole:p.getState_Hole(),pad:p.getState_Pad(),layer:p.getState_Layer(),plated:p.getState_Metallization(),
    offsetX:p.getState_HoleOffsetX(),offsetY:p.getState_HoleOffsetY()},
  drc:{state:drc.state,failed:drc.failedItems,count:drc.totalCount}};