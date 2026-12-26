// Async body for JLCEDA Pro CLI invoke --code-file. Read-only.
// Run on an isolated copy. The full result contains private board data.
const proj=await eda.dmt_Project.getCurrentProjectInfo();
if(!proj || !await eda.dmt_Project.waitForReady(proj.uuid)) throw Error("Not ready");
const pcbs=await eda.dmt_Pcb.getAllPcbsInfo();
if(pcbs.length!==1)throw Error('Expected a single PCB for reference extraction');
const tab=await eda.dmt_EditorControl.openDocument(pcbs[0].uuid);
if(!tab||!await eda.dmt_EditorControl.activateDocument(tab)||!await eda.dmt_EditorControl.waitForDocumentReady(tab,60000)) throw Error('PCB inactive');
const allPads=await eda.pcb_PrimitivePad.getAll();
const pads=allPads.map(p=>({id:p.getState_PrimitiveId(),x:p.getState_X(),y:p.getState_Y(),angle:p.getState_Rotation(),num:p.getState_PadNumber(),net:p.getState_Net(),layer:p.getState_Layer(),pad:p.getState_Pad(),kind:p.getState_PadType(),hole:p.getState_Hole(),mask:p.getState_SolderMaskAndPasteMaskExpansion()}));
const comps=(await eda.pcb_PrimitiveComponent.getAll()).map(c=>({id:c.getState_PrimitiveId(),ref:c.getState_Designator(),x:c.getState_X(),y:c.getState_Y(),angle:c.getState_Rotation(),layer:c.getState_Layer()}));
return {summary:{partCount:comps.length,padCount:pads.length,version:eda.sys_Environment.getEditorCurrentVersion(),name:pcbs[0].name},comps,pads};
