// Async body for the official EDA invoke command. The caller supplies DATA
// only via __CLI__.args. Do not save, modify or generate design primitives.
const {pcb,pad,role,mark}=__CLI__.args;
const project=await eda.dmt_Project.getCurrentProjectInfo();
if(!project||!await eda.dmt_Project.waitForReady(project.uuid))throw Error('PROJECT_NOT_READY');
const boards=(await eda.dmt_Pcb.getAllPcbsInfo()).filter(b=>b.uuid===pcb);
if(boards.length!==1)throw Error('PCB_MISMATCH');
const doc=eda.dmt_EditorControl,select=eda.pcb_SelectControl;
const tab=await doc.openDocument(pcb);
if(!tab||!await doc.activateDocument(tab)||!await doc.waitForDocumentReady(tab,30000))
  throw Error('PCB_NOT_READY');
async function checkFocus(){
  const active=await eda.dmt_Pcb.getCurrentPcbInfo();
  if(active?.uuid!==pcb||active.parentProjectUuid!==project.uuid)throw Error('FOCUS_CHANGED');
}
await checkFocus();
const pads=(await eda.pcb_PrimitivePad.getAll()).filter(p=>p.getState_PrimitiveId()===pad.uid);
if(pads.length!==1)throw Error('PAD_MISSING');
const p=pads[0],mil=.0254;
const x=p.getState_X(),y=p.getState_Y(),shape=p.getState_Pad();
const net=p.getState_Net()??'',num=String(p.getState_PadNumber()??'');
const side=({1:'top',2:'bottom'})[p.getState_Layer()];
const type=['NORMAL','TEST','MARKER'][p.getState_PadType()];
const angle=p.getState_Rotation(),hole=p.getState_Hole();
const near=(v,w)=>Number.isFinite(v)&&Math.abs(v*mil-w)<=.002;
if(net!==pad.net||num!==pad.num||side!==pad.side||type!==pad.type)
  throw Error('PAD_IDENTITY_CHANGED');
if(!(Math.hypot(x*mil-pad.x,y*mil-pad.y)<=.002)||
    !shape||shape[0]!==pad.shape||!near(shape[1],pad.w)||!near(shape[2],pad.h)||
    !(Math.abs(Math.sin((angle-pad.angle)*Math.PI/180))<=.00001)||
    (shape[0]==='RECT'&&(!Number.isFinite(shape[3])||shape[3]<0||shape[3]>100||
      !near(Math.min(shape[1],shape[2])*shape[3]/200,pad.r)))||hole||pad.drill)
  throw Error('PAD_GEOMETRY_CHANGED');
await checkFocus();
// doSelectPrimitives is additive on an already open PCB (4.1.140).
// Clear only after the selected pad has passed all identity checks.
if((await select.getAllSelectedPrimitives_PrimitiveId()).length){
  await checkFocus();
  if(!await select.clearSelected()||(await select.getAllSelectedPrimitives_PrimitiveId()).length)
    throw Error('SELECT_FAILED');
}
await checkFocus();
if(!await select.doSelectPrimitives([pad.uid]))throw Error('SELECT_FAILED');
async function checkSelection(){
  await checkFocus();
  const ids=await select.getAllSelectedPrimitives_PrimitiveId();
  if(ids.length!==1||ids[0]!==pad.uid)throw Error('SELECT_UNCONFIRMED');
  return ids;
}
await checkSelection();
const bounds=await doc.zoomToSelectedPrimitives(tab);
const visible=bounds&&bounds.left<=x&&x<=bounds.right&&bounds.bottom<=y&&y<=bounds.top;
if(!visible)throw Error('ZOOM_UNCONFIRMED');
let marked=false;
if(mark){
  await checkSelection();
  const mx=mark.x/mil,my=mark.y/mil;
  if(!(bounds.left<=mx&&mx<=bounds.right&&bounds.bottom<=my&&my<=bounds.top))
    throw Error('ZOOM_UNCONFIRMED');
  const markers=[{type:'point',x:mx,y:my},{type:'circle',x:mx,y:my,r:mark.tip/mil}];
  if(mark.outer>mark.tip)markers.push({type:'circle',x:mx,y:my,r:mark.outer/mil});
  // Opt in via --mark on an isolated copy. This API clears ALL temporary
  // indicators on this tab. A second generation would otherwise add to them.
  if(!await doc.removeIndicatorMarkers(tab))throw Error('MARK_FAILED');
  marked=await doc.generateIndicatorMarkers(markers,{r:12,g:255,b:214,alpha:255},1,false,tab);
  if(!marked)throw Error('MARK_FAILED');
}
const selected=await checkSelection();
return {pcb,marked,markMm:mark??null,board:boards[0].name,role,selected,net,num,side,
  centerMm:{x:x*mil,y:y*mil},viewportMil:bounds,editor:eda.sys_Environment.getEditorCurrentVersion()};
