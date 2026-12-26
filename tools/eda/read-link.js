// Native EasyEDA Pro / JLCEDA Pro CLI async body, expects an isolated session
// for a copy of examples/PF-Link. Opens each tab. Does not edit the design.
const project=await eda.dmt_Project.getCurrentProjectInfo();
if (!project || !await eda.dmt_Project.waitForReady(project.uuid))throw Error('No active lab');
const boards=await eda.dmt_Pcb.getAllPcbsInfo();
if(boards.map(b=>b.name).sort().join(',')!=='A_Base,B_Frame,C_ECO,D_Datum,E_Overlap')
  throw Error('Expected the five sample PCB documents');
const results=[];
for(const pcb of boards) {
  const tab=await eda.dmt_EditorControl.openDocument(pcb.uuid);
  if(!tab || !await eda.dmt_EditorControl.activateDocument(tab) ||
     !await eda.dmt_EditorControl.waitForDocumentReady(tab,30000))throw Error('PCB inactive');
  const pads=(await eda.pcb_PrimitivePad.getAll()).map(p=>({
    id:p.getState_PrimitiveId(),n:p.getState_PadNumber(),x:p.getState_X(),y:p.getState_Y(),
    angle:p.getState_Rotation(),net:p.getState_Net(),layer:p.getState_Layer(),
    type:p.getState_PadType(),shape:p.getState_Pad(),hole:p.getState_Hole()
  }));
  const report=await eda.pcb_ManufactureData.getTestPointFile('points.csv','csv');
  if(!report)throw Error('Missing test point export');
  const drc=await eda.pcb_Drc.checkDetailed({includeGroups:true});
  results.push({name:pcb.name,pads,csv:await report.text(),
    drc:{state:drc.state,failed:drc.failedItems,count:drc.totalCount,errors:drc.violations.slice(0,3)}});
}
return {version:eda.sys_Environment.getEditorCurrentVersion(),
  summary:results.map(x=>[x.name,x.pads.length,x.drc.state,x.drc.count]),results};
