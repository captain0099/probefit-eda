// JLCEDA CLI invoke body. Read four renamed mounts and run DRC on an isolated PF-Link copy.
// A headless render can answer invoke before it has attached the project.
let proj;
for(let i=0;i<60&&!proj;i++){
  proj=await eda.dmt_Project.getCurrentProjectInfo();
  if(!proj)await new Promise(resolve=>setTimeout(resolve,500));
}
if(!proj||!await eda.dmt_Project.waitForReady(proj.uuid,30000))throw Error('PF-Link unavailable');
const all=await eda.dmt_Pcb.getAllPcbsInfo();
if(all.map(x=>x.name).sort().join(',')!=='A_Base,B_Frame,C_ECO,D_Datum,E_Overlap')throw Error('Only a PF-Link copy');
const doc=all.find(b=>b.name==='B_Frame');
const tab=await eda.dmt_EditorControl.openDocument(doc.uuid);
if(!tab||!await eda.dmt_EditorControl.activateDocument(tab)||!await eda.dmt_EditorControl.waitForDocumentReady(tab,30000))throw Error('PCB inactive');
if(doc.uuid!=='851c7b47e7391891')throw Error('Expected the verified B_Frame');
const required=[
  ['667bf890cc55fad5','H1','MH4',2288,-888],
  ['c7514100ec1809a1','H2','MH2',2288,888],
  ['39412a49e833d6c5','H3','MH3',1092,-888],
  ['4539c70baceda538','H4','MH1',1092,888]
];
async function mounts(column){
  const all=await eda.pcb_PrimitivePad.getAll();
  if(all.length!==36)throw Error('Unexpected pad count');
  return required.map(row=>{
    const p=all.find(p=>p.getState_PrimitiveId()===row[0]);
    if(!p||p.getState_PadNumber()!==row[column]||p.getState_X()!==row[3]||
      p.getState_Y()!==row[4]||p.getState_Layer()!==12||
      p.getState_Hole()?.[0]!=='ROUND'||p.getState_Hole()?.[1]!==110||
      p.getState_Metallization()!==false)throw Error('Unexpected mount '+row[1]);
    return {id:p.getState_PrimitiveId(),num:p.getState_PadNumber(),x:p.getState_X(),y:p.getState_Y(),
      layer:p.getState_Layer(),hole:p.getState_Hole(),plated:p.getState_Metallization()};
  });
}
const readback=await mounts(2);
const drc=await eda.pcb_Drc.checkDetailed({includeGroups:true});
return {version:eda.sys_Environment.getEditorCurrentVersion(),board:doc.name,pcb:doc.uuid,readback,
  drc:{state:drc.state,failed:drc.failedItems,count:drc.totalCount}};
