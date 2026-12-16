// Customer-facing forms opened from a share link: balance sheet (ag and
// PFS), budget and inspection. Customers have no login; every read and
// write goes through the customer-share Netlify function with the PIN.
import React, { useState, useEffect, useRef, useCallback } from "react";
import { numVal, shareOf, marketLineValue, breedingLineValue, reLineValue, computeBalanceTotals } from "./balanceTotals.js";
import { INSP_CONDITIONS, INSP_WATER_COND, ISH, ITH, iFmt$, devPct, devStyle, devBadge, ILBL, ITHS, ITDS, ICP, ICard, iInp, iTa } from "./inspectionUi.js";
import { loadExpenseList } from "./expenseList.js";

// ── Customer-Facing Public Inspection Form ────────────────────────────────────
function CustomerInspectForm({ shareId }) {
  const [stage, setStage] = React.useState('pin'); // 'pin'|'form'|'done'|'error'
  const [pin, setPin] = React.useState('');
  const [pinErr, setPinErr] = React.useState('');
  const [inspData, setInspData] = React.useState(null);
  const [lenderEmail, setLenderEmail] = React.useState('');
  const [crops, setCrops] = React.useState([]);
  const [livestock, setLivestock] = React.useState([]);
  const [inventory, setInventory] = React.useState([]);
  const [pastureCond, setPastureCond] = React.useState('');
  const [pastureCmt, setPastureCmt] = React.useState('');
  const [waterCond, setWaterCond] = React.useState('');
  const [waterCmt, setWaterCmt] = React.useState('');
  const [equipCond, setEquipCond] = React.useState('');
  const [equipCmt, setEquipCmt] = React.useState('');
  const [envCmt, setEnvCmt] = React.useState('');
  const [addlCmt, setAddlCmt] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [errMsg, setErrMsg] = React.useState('');
  // isPostHarvest: whether this is a post-harvest inspection (used by some share records)
  const isPostHarvest = !!(inspData?.inspMode === 'post' || inspData?.type === 'post');

  const verifyPin = async () => {
    setPinErr('');
    try {
      const res = await openCustomerShare('inspection', shareId, pin);
      if (res.state === 'done') { setStage('done'); return; }
      if (res.state === 'expired') { setPinErr('This link has expired. Please contact your lender for a new one.'); return; }
      const row = res.row;
      setLenderEmail(row.lender_email || '');
      const d = row.insp_data || {};
      setInspData(d);
      setCrops((d.inspCrops || []).map(r => ({...r, actualAcres: r.actualAcres||'', condition: r.condition||'', actualYield: r.actualYield||r.budgetedYield||'', location: r.location||'', deviationReason: r.deviationReason||''})));
      setLivestock((d.inspLivestock || []).map(r => ({...r, actualHead: r.actualHead||'', condition: r.condition||'', estWeight: r.estWeight||'', deviationReason: r.deviationReason||''})));
      setInventory((d.inspInventory || []).map(r => ({...r, quantity: r.quantity||'', condition: r.condition||'', valuePerUnit: r.valuePerUnit||''})));
      setPastureCond(d.inspPastureCond||'');
      setPastureCmt(d.inspPastureCmt||'');
      setWaterCond(d.inspWaterCond||'');
      setWaterCmt(d.inspWaterCmt||'');
      setEquipCond(d.inspEquipCond||'');
      setEquipCmt(d.inspEquipCmt||'');
      setEnvCmt(d.inspEnvCmt||'');
      setAddlCmt(d.inspAddlCmt||'');
      console.log('INSP: setStage form', {crops: (d.inspCrops||[]).length, insp_data_keys: Object.keys(d)});
      setStage('form');
    } catch(e) { setPinErr(custErrText(e)); }
  };

  const submitResponse = async () => {
    // Check for deviations without explanation
    const missing = crops.filter(r => {
      const budg = parseFloat(r.budgetedAcres||0);
      const actl = parseFloat(r.actualAcres||0);
      return r.actualAcres !== '' && budg > 0 && Math.abs(actl - budg) > 0.5 && !r.deviationReason.trim();
    });
    if (missing.length > 0) {
      setErrMsg(`Please explain the acreage deviation for: ${missing.map(r=>r.budgetedCrop||'crop').join(', ')}`);
      return;
    }
    setSubmitting(true); setErrMsg('');
    try {
      const response = {
        crops: crops.map(r => ({ actualAcres: r.actualAcres, condition: r.condition, actualYield: r.actualYield, location: r.location, deviationReason: r.deviationReason, valuePerUnit: r.valuePerUnit })),
        livestock: livestock.map(r => ({ actualHead: r.actualHead, condition: r.condition, estWeight: r.estWeight, deviationReason: r.deviationReason, valuePerUnit: r.valuePerUnit })),
        inventory: inventory.map(r => ({ id: r.id, quantity: r.quantity, condition: r.condition, valuePerUnit: r.valuePerUnit })),
        pastureCond, pastureCmt, waterCond, waterCmt, equipCond, equipCmt, envCmt, addlCmt,
        submittedAt: new Date().toISOString(),
      };
      await patchCustomerShare('inspection_shares', shareId, { response, responded_at: new Date().toISOString() });
      await notifySubmission('inspection', inspData?.clientName||'', shareId, lenderEmail);
      setStage('done');
    } catch(e) { setErrMsg('Submission failed: ' + e.message); }
    setSubmitting(false);
  };

  const conds = ['Excellent','Good','Fair','Poor'];
  const condBtn = (val, set, opt) => {
    const active = val === opt;
    const cs = {Excellent:{c:'#15803d',bg:'#dcfce7',b:'#86efac'},Good:{c:'#1d4ed8',bg:'#dbeafe',b:'#93c5fd'},Fair:{c:'#92400e',bg:'#fef3c7',b:'#fcd34d'},Poor:{c:'#991b1b',bg:'#fee2e2',b:'#fca5a5'}}[opt]||{c:'#6b7280',bg:'#f3f4f6',b:'#d1d5db'};
    return React.createElement('button',{key:opt,type:'button',onClick:()=>set(active?'':opt),style:{padding:'3px 10px',borderRadius:999,fontSize:12,fontWeight:700,cursor:'pointer',border:`1.5px solid ${active?cs.b:'#e5e7eb'}`,background:active?cs.bg:'white',color:active?cs.c:'#9ca3af'}},opt);
  };

  const baseStyle = {fontFamily:"'Source Sans 3',system-ui,sans-serif",minHeight:'100vh',background:'#f9f5f5'};
  const card = {background:'white',borderRadius:12,padding:32,boxShadow:'0 4px 24px rgba(0,0,0,.1)',maxWidth:640,margin:'0 auto'};

  if (stage === 'done') return React.createElement('div',{style:{...baseStyle,display:'flex',alignItems:'center',justifyContent:'center',padding:24}},
    React.createElement('div',{style:{...card,textAlign:'center'}},
      React.createElement('div',{style:{fontSize:56,marginBottom:12}},'✅'),
      React.createElement('div',{style:{fontWeight:800,fontSize:22,color:'#1B4332',marginBottom:8}},'Form Submitted!'),
      React.createElement('p',{style:{color:'#6b7280',fontSize:14,lineHeight:1.6}},'Your inspection information has been received. Your lender will review your responses.')));

  if (stage === 'error') return React.createElement('div',{style:{...baseStyle,display:'flex',alignItems:'center',justifyContent:'center',padding:24}},
    React.createElement('div',{style:{...card,textAlign:'center'}},
      React.createElement('div',{style:{fontSize:48,marginBottom:12}},'⚠️'),
      React.createElement('div',{style:{fontWeight:700,fontSize:18,color:'#991b1b',marginBottom:8}},'Link Not Found'),
      React.createElement('p',{style:{color:'#6b7280',fontSize:14}},'This inspection link may have expired or is invalid. Please contact your lender.')));

  if (stage === 'pin') return React.createElement('div',{style:{...baseStyle,display:'flex',alignItems:'center',justifyContent:'center',padding:24}},
    React.createElement('div',{style:card},
      React.createElement('div',{style:{textAlign:'center',marginBottom:28}},
        React.createElement('div',{style:{fontSize:32,marginBottom:8}},'🌾'),
        React.createElement('div',{style:{fontFamily:"'Playfair Display',serif",fontWeight:700,fontSize:20,color:'#6B0E1E'}},'First Bank of Montana'),
        React.createElement('div',{style:{fontSize:13,color:'#888',marginTop:4}},'Agricultural Inspection Form')),
      React.createElement('p',{style:{fontSize:14,color:'#555',marginBottom:20,lineHeight:1.6}},'Your lender has sent you a crop inspection form to fill out. Enter your 6-digit PIN to get started.'),
      React.createElement('label',{style:{fontSize:12,fontWeight:600,color:'#374151',display:'block',marginBottom:6,letterSpacing:.3}},'ENTER YOUR 6-DIGIT PIN'),
      React.createElement('input',{type:'tel',inputMode:'numeric',pattern:'[0-9]*',maxLength:6,value:pin,onChange:e=>setPin(e.target.value.replace(/\D/g,'')),onKeyDown:e=>e.key==='Enter'&&verifyPin(),placeholder:'000000',style:{width:'100%',border:`1.5px solid ${pinErr?'#fca5a5':'#d1d5db'}`,borderRadius:8,padding:'12px 16px',fontSize:24,fontFamily:'monospace',textAlign:'center',letterSpacing:8,outline:'none',boxSizing:'border-box',marginBottom:pinErr?8:16}}),
      pinErr&&React.createElement('div',{style:{color:'#991b1b',fontSize:13,marginBottom:14,padding:'8px 12px',background:'#fef2f2',borderRadius:6,border:'1px solid #fca5a5'}},pinErr),
      React.createElement('button',{onClick:verifyPin,style:{width:'100%',background:'#6B0E1E',color:'white',border:'none',borderRadius:8,padding:12,fontWeight:700,fontSize:16,cursor:'pointer',fontFamily:'inherit'}},'Open My Form →')));

  // Form stage
  if (stage !== 'form') return null;
  try {
  return React.createElement('div',{style:baseStyle},
    React.createElement('div',{style:{background:'#6B0E1E',padding:'14px 20px',display:'flex',alignItems:'center',gap:12}},
      React.createElement('span',{style:{fontSize:22}},'🌾'),
      React.createElement('div',null,
        React.createElement('div',{style:{color:'white',fontWeight:700,fontSize:16}},'First Bank of Montana — Crop Inspection'),
        React.createElement('div',{style:{color:'rgba(255,255,255,.65)',fontSize:12}},inspData?.clientName||''))),
    React.createElement('div',{style:{maxWidth:1100,margin:'0 auto',padding:'20px 16px'}},
      errMsg&&React.createElement('div',{style:{background:'#fef2f2',border:'1px solid #fca5a5',borderRadius:6,padding:'10px 14px',marginBottom:16,fontSize:13,color:'#991b1b'}},'⚠️ '+errMsg),
      // Instruction box
      React.createElement('div',{style:{background:'#f0f6ff',border:'1px solid #c0d8f0',borderRadius:10,padding:16,marginBottom:24}},
        React.createElement('div',{style:{fontWeight:700,color:'#2d5a8e',marginBottom:4,fontSize:14}},'📋 Instructions'),
        React.createElement('div',{style:{fontSize:13,color:'#555',lineHeight:1.6}},'Your lender has pre-filled the budgeted (planned) values below. Please fill in the actual amounts for what was planted or harvested this season. Grey fields are pre-filled by your lender — just fill in the white fields.')),
      // Crops — same table as banker's InspectionView
      (()=>{
        const uC=(id,f,v)=>setCrops(cs=>cs.map(r=>r.id===id?{...r,[f]:v}:r));
        const uL=(id,f,v)=>setLivestock(ls=>ls.map(r=>r.id===id?{...r,[f]:v}:r));
        const cRT=r=>(parseFloat(r.actualAcres||0))*(parseFloat(r.actualYield||r.budgetedYield||0))*(parseFloat(r.valuePerUnit||r.budgetedPrice||0));
        const lRT=r=>(parseFloat(r.actualHead||r.budgetedHead||0))*(parseFloat(r.valuePerUnit||r.budgetedPrice||0));
        const cropTot=crops.reduce((s,r)=>s+cRT(r),0);
        const lsTot=livestock.reduce((s,r)=>s+lRT(r),0);
        return React.createElement(React.Fragment,null,
          // Crops table
          crops.length > 0 && React.createElement(ICard,{title:'🌱  CROP CONDITION — Budget vs. Actual'},
            React.createElement('div',{style:{overflowX:'auto'}},
              React.createElement('table',{style:{width:'100%',borderCollapse:'collapse',fontSize:12.5}},
                React.createElement('thead',null,React.createElement('tr',null,['Crop','Budget Ac','Actual Ac','Deviation','Location','Condition','Yield/Ac','Value/Unit','Total'].map((h,i)=>React.createElement('th',{key:i,style:{...ITHS,minWidth:i===5?190:i===0?100:80,textAlign:i===0||i===4?'left':'center',background:i===1?'#374151':ITH}},h)))),
                React.createElement('tbody',null,crops.map((r,i)=>{
                  const pct=devPct(r.actualAcres,r.budgetedAcres),showDev=pct!==null&&Math.abs(pct)>=5,ds=r.actualAcres?devStyle(pct):{};
                  return React.createElement(React.Fragment,{key:r.id||i},
                    React.createElement('tr',{style:{background:ds.background||(i%2===0?'white':'#f9fafb'),...(ds.borderLeft?{borderLeft:ds.borderLeft}:{})}},
                      React.createElement('td',{style:ITDS},
                        React.createElement('div',{style:{fontWeight:600,fontSize:13}},r.budgetedCrop||'Crop '+(i+1)),
                        r.substituted&&React.createElement('div',{style:{fontSize:11,color:'#d97706',fontWeight:700,marginTop:2}},'↺ '+r.substituteCrop)),
                      React.createElement('td',{style:{...ITDS,textAlign:'center',background:'#f8f6f2'}},React.createElement('div',{style:{fontSize:13,fontWeight:600,color:'#6b7280'}},r.budgetedAcres||'—'),React.createElement('div',{style:{fontSize:10,color:'#9ca3af'}},'budgeted')),
                      React.createElement('td',{style:ITDS},iInp(r.actualAcres,v=>uC(r.id||i,'actualAcres',v),r.budgetedAcres||'0','number')),
                      React.createElement('td',{style:{...ITDS,textAlign:'center'}},r.actualAcres&&r.budgetedAcres?React.createElement('div',{style:{display:'flex',flexDirection:'column',alignItems:'center',gap:2}},devBadge(pct),React.createElement('div',{style:{fontSize:10,color:'#6b7280'}},(parseFloat(r.actualAcres||0)-parseFloat(r.budgetedAcres||0)>0?'+':'')+((parseFloat(r.actualAcres||0)-parseFloat(r.budgetedAcres||0)).toFixed(0))+' ac')):React.createElement('span',{style:{color:'#d1d5db',fontSize:11}},'—')),
                      React.createElement('td',{style:ITDS},iInp(r.location,v=>uC(r.id||i,'location',v),'Field/Sec')),
                      React.createElement('td',{style:ITDS},React.createElement(ICP,{value:r.condition,onChange:v=>uC(r.id||i,'condition',v)})),
                      React.createElement('td',{style:ITDS},React.createElement('div',{style:{display:'flex',gap:3}},iInp(r.actualYield||r.budgetedYield,v=>uC(r.id||i,'actualYield',v),r.budgetedYield||'0','number',{flex:1}),React.createElement('div',{style:{fontSize:11,color:'#6b7280',alignSelf:'center',padding:'0 2px'}},r.budgetedUnit||'bu')),r.budgetedYield&&React.createElement('div',{style:{fontSize:10,color:'#9ca3af'}},'budget: '+r.budgetedYield)),
                      React.createElement('td',{style:ITDS},iInp(r.valuePerUnit||r.budgetedPrice,v=>uC(r.id||i,'valuePerUnit',v),r.budgetedPrice||'$0','number')),
                      React.createElement('td',{style:{...ITDS,textAlign:'right',fontWeight:700,color:'#15803d',whiteSpace:'nowrap'}},cRT(r)>0?iFmt$(cRT(r)):'—')),
                    showDev&&React.createElement('tr',{style:{background:Math.abs(pct)>=20?'#fef2f2':'#fffbeb'}},
                      React.createElement('td',{colSpan:9,style:{padding:'6px 10px 8px 32px',borderBottom:'1px solid #f0f0f0'}},
                        React.createElement('div',{style:{display:'flex',alignItems:'center',gap:8}},
                          React.createElement('span',{style:{fontSize:11,fontWeight:700,color:Math.abs(pct)>=20?'#dc2626':'#d97706',whiteSpace:'nowrap'}},Math.abs(pct)>=20?'⛔':'⚠️',' Deviation reason:'),
                          iInp(r.deviationReason,v=>uC(r.id||i,'deviationReason',v),Math.abs(pct)>=20?'Required — explain major deviation…':'Explain deviation…','text',{border:`1px solid ${Math.abs(pct)>=20?'#fca5a5':'#fcd34d'}`,background:'white'})))));
                })),
                React.createElement('tfoot',null,React.createElement('tr',{style:{background:'#ecfdf5'}},React.createElement('td',{colSpan:7,style:{...ITDS,textAlign:'right',fontWeight:700,color:ISH,fontSize:13}},'CROP TOTAL'),React.createElement('td',{style:{...ITDS,textAlign:'right',fontWeight:700,color:'#15803d',fontSize:14}},iFmt$(cropTot)),React.createElement('td',null)))))),
          // Livestock table
          livestock.length > 0 && React.createElement(ICard,{title:'🐄  LIVESTOCK CONDITION — Budget vs. Actual'},
            React.createElement('div',{style:{overflowX:'auto'}},
              React.createElement('table',{style:{width:'100%',borderCollapse:'collapse',fontSize:12.5}},
                React.createElement('thead',null,React.createElement('tr',null,['Type','Budget Hd','Actual Hd','Deviation','Condition','Est. Wt','Value/Hd','Total'].map((h,i)=>React.createElement('th',{key:i,style:{...ITHS,minWidth:i===4?190:80,textAlign:i===0?'left':'center',background:i===1?'#374151':ITH}},h)))),
                React.createElement('tbody',null,livestock.map((r,i)=>{
                  const pct=devPct(r.actualHead,r.budgetedHead),showDev=pct!==null&&Math.abs(pct)>=5,ds=r.actualHead?devStyle(pct):{};
                  return React.createElement(React.Fragment,{key:r.id||i},
                    React.createElement('tr',{style:{background:ds.background||(i%2===0?'white':'#f9fafb'),...(ds.borderLeft?{borderLeft:ds.borderLeft}:{})}},
                      React.createElement('td',{style:ITDS},React.createElement('div',{style:{fontWeight:600,fontSize:13}},r.budgetedType||r.kind||'Livestock '+(i+1))),
                      React.createElement('td',{style:{...ITDS,textAlign:'center',background:'#f8f6f2'}},React.createElement('div',{style:{fontSize:13,fontWeight:600,color:'#6b7280'}},r.budgetedHead||'—'),React.createElement('div',{style:{fontSize:10,color:'#9ca3af'}},'budgeted')),
                      React.createElement('td',{style:ITDS},iInp(r.actualHead,v=>uL(r.id||i,'actualHead',v),r.budgetedHead||'0','number')),
                      React.createElement('td',{style:{...ITDS,textAlign:'center'}},r.actualHead&&r.budgetedHead?React.createElement('div',{style:{display:'flex',flexDirection:'column',alignItems:'center',gap:2}},devBadge(pct),React.createElement('div',{style:{fontSize:10,color:'#6b7280'}},(parseFloat(r.actualHead||0)-parseFloat(r.budgetedHead||0)>0?'+':'')+((parseFloat(r.actualHead||0)-parseFloat(r.budgetedHead||0)).toFixed(0))+' hd')):React.createElement('span',{style:{color:'#d1d5db',fontSize:11}},'—')),
                      React.createElement('td',{style:ITDS},React.createElement(ICP,{value:r.condition,onChange:v=>uL(r.id||i,'condition',v)})),
                      React.createElement('td',{style:ITDS},iInp(r.estWeight,v=>uL(r.id||i,'estWeight',v),'lbs','number')),
                      React.createElement('td',{style:ITDS},iInp(r.valuePerUnit||r.budgetedPrice,v=>uL(r.id||i,'valuePerUnit',v),r.budgetedPrice||'$0','number')),
                      React.createElement('td',{style:{...ITDS,textAlign:'right',fontWeight:700,color:'#15803d',whiteSpace:'nowrap'}},lRT(r)>0?iFmt$(lRT(r)):'—')),
                    showDev&&React.createElement('tr',{style:{background:Math.abs(pct)>=20?'#fef2f2':'#fffbeb'}},
                      React.createElement('td',{colSpan:8,style:{padding:'6px 10px 8px 32px',borderBottom:'1px solid #f0f0f0'}},
                        React.createElement('div',{style:{display:'flex',alignItems:'center',gap:8}},
                          React.createElement('span',{style:{fontSize:11,fontWeight:700,color:Math.abs(pct)>=20?'#dc2626':'#d97706',whiteSpace:'nowrap'}},Math.abs(pct)>=20?'⛔':'⚠️',' Deviation reason:'),
                          iInp(r.deviationReason,v=>uL(r.id||i,'deviationReason',v),Math.abs(pct)>=20?'Required — explain major deviation…':'Explain deviation…','text',{border:`1px solid ${Math.abs(pct)>=20?'#fca5a5':'#fcd34d'}`,background:'white'})))));
                })),
                React.createElement('tfoot',null,React.createElement('tr',{style:{background:'#ecfdf5'}},React.createElement('td',{colSpan:6,style:{...ITDS,textAlign:'right',fontWeight:700,color:ISH,fontSize:13}},'LIVESTOCK TOTAL'),React.createElement('td',{style:{...ITDS,textAlign:'right',fontWeight:700,color:'#15803d',fontSize:14}},iFmt$(lsTot)),React.createElement('td',null)))))),
          // Additional Comments
          // Inventory on hand
          inventory.length > 0 && React.createElement(ICard,{title:'🏚  INVENTORY ON HAND'},
            React.createElement('div',{style:{overflowX:'auto'}},
              React.createElement('table',{style:{width:'100%',borderCollapse:'collapse',fontSize:12.5}},
                React.createElement('thead',null,React.createElement('tr',null,
                  ['Description','Location','Condition','✏️ Quantity','Unit','✏️ Value/Unit','Total'].map((h,i)=>
                    React.createElement('th',{key:i,style:{...ITHS,textAlign:i===0?'left':'center',background:i===3||i===5?ITH:'#374151'}},h)))),
                React.createElement('tbody',null,inventory.map((r,i)=>{
                  const uI=(id,f,v)=>setInventory(inv=>inv.map(x=>x.id===id?{...x,[f]:v}:x));
                  const tot=(parseFloat(r.quantity||0))*(parseFloat(r.valuePerUnit||0));
                  return React.createElement('tr',{key:r.id||i,style:{background:i%2===0?'white':'#f9fafb',borderBottom:'1px solid #f0fdf4'}},
                    React.createElement('td',{style:{...ITDS,fontWeight:600}},r.description||'—'),
                    React.createElement('td',{style:{...ITDS,textAlign:'center'}},r.location||'—'),
                    React.createElement('td',{style:ITDS},React.createElement(ICP,{value:r.condition,onChange:v=>uI(r.id||i,'condition',v)})),
                    React.createElement('td',{style:ITDS},iInp(r.quantity,v=>uI(r.id||i,'quantity',v),'0','number')),
                    React.createElement('td',{style:{...ITDS,textAlign:'center',color:'#6b7280'}},r.unitType||'bu'),
                    React.createElement('td',{style:ITDS},iInp(r.valuePerUnit,v=>uI(r.id||i,'valuePerUnit',v),r.valuePerUnit||'$0','number')),
                    React.createElement('td',{style:{...ITDS,textAlign:'right',fontWeight:700,color:'#15803d'}},tot>0?iFmt$(tot):'—'));
                }))))),
          // Pasture, Water, Equipment conditions
          ...[
            ['🟤  PASTURE CONDITIONS','inspPastureCond',pastureCond,setPastureCond,'inspPastureCmt',pastureCmt,setPastureCmt,'Pasture conditions…',INSP_CONDITIONS],
            ['💧  WATER / IRRIGATION SOURCE','inspWaterCond',waterCond,setWaterCond,'inspWaterCmt',waterCmt,setWaterCmt,'Water / irrigation notes…',INSP_WATER_COND],
            ['🚜  EQUIPMENT','inspEquipCond',equipCond,setEquipCond,'inspEquipCmt',equipCmt,setEquipCmt,'Equipment condition notes…',INSP_CONDITIONS],
          ].map(([title,,cval,cset,,tval,tset,ph,opts])=>
            React.createElement(ICard,{key:title,title},
              React.createElement('div',{style:{display:'grid',gridTemplateColumns:'auto 1fr',gap:'0 24px',alignItems:'start'}},
                React.createElement('div',{style:{minWidth:260}},
                  React.createElement('label',{style:ILBL},'Overall Condition'),
                  React.createElement(ICP,{value:cval,onChange:v=>cset(v),options:opts})),
                React.createElement('div',null,
                  React.createElement('label',{style:ILBL},'Comments'),
                  iTa(tval,v=>tset(v),ph,2))))),
          React.createElement(ICard,{title:'🌿  ENVIRONMENTAL OBSERVATIONS'},
            iTa(envCmt,v=>setEnvCmt(v),'Soil erosion, drainage, weed pressure…',4)),
          React.createElement(ICard,{title:'📋  Additional Comments'},
            React.createElement('textarea',{value:addlCmt,onChange:e=>setAddlCmt(e.target.value),placeholder:'Any other information your lender should know...',rows:4,style:{border:'1px solid #d1d5db',borderRadius:6,padding:'8px 12px',fontSize:13,width:'100%',fontFamily:'inherit',outline:'none',resize:'vertical',boxSizing:'border-box'}})));
      })(),
      React.createElement('button',{onClick:submitResponse,disabled:submitting,style:{width:'100%',background:'#1B4332',color:'white',border:'none',borderRadius:10,padding:16,fontWeight:700,fontSize:17,cursor:submitting?'wait':'pointer',opacity:submitting?.7:1,boxShadow:'0 4px 16px rgba(27,67,50,.3)',fontFamily:'inherit'}},submitting?'⏳ Submitting…':'✅ Submit My Inspection'),
      React.createElement('div',{style:{textAlign:'center',fontSize:11,color:'#9ca3af',marginTop:12}},'Your response is sent securely to First Bank of Montana.')));
  } catch(e) {
    console.error('INSP form render error:', e);
    return React.createElement('div',{style:{fontFamily:'sans-serif',padding:32,maxWidth:500,margin:'60px auto',background:'#fef2f2',border:'2px solid #fca5a5',borderRadius:10}},
      React.createElement('div',{style:{fontWeight:700,color:'#991b1b',fontSize:18,marginBottom:12}},'⚠️ Form Error'),
      React.createElement('div',{style:{fontSize:13,color:'#555',wordBreak:'break-all',whiteSpace:'pre-wrap'}}, String(e)));
  }
}


// ── Shared customer form helpers ─────────────────────────────────────────────

// The server looks up the client name and lender email from the share row
// itself; it only needs the type and share id. (clientName / lenderEmail are
// kept in the signature so existing call sites don't change.)
// Customer share links (balance sheet, budget, inspection) go through the
// customer-share Netlify function: the database no longer lets the public
// key read or write share rows, and the PIN is checked on the server.
// The PIN the customer entered is kept in memory for this page only, so
// later saves can be authorised.
const CUST_SHARE_TYPES = { balance_sheet_shares:'balance_sheet', budget_shares:'budget', inspection_shares:'inspection' };
const CUST_PINS = {};

async function customerShareCall(payload) {
  let resp;
  try {
    resp = await fetch('/.netlify/functions/customer-share', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload),
    });
  } catch (e) { throw new Error('could not reach the server. Check your internet connection.'); }
  const body = await resp.json().catch(()=> ({}));
  if (!resp.ok) throw Object.assign(new Error(body.error || ('the server returned an error ('+resp.status+')')), { status: resp.status });
  return body;
}

// Checks the PIN and loads the share. Resolves to { state, row } where state
// is 'open' | 'expired' | 'reviewed' | 'done'. Throws with a customer-facing
// message for a wrong PIN, a lockout, or a missing link.
async function openCustomerShare(type, shareId, pin) {
  const res = await customerShareCall({ action:'open', type, shareId, pin: String(pin||'').trim() });
  if (res.state === 'open') CUST_PINS[shareId] = String(pin||'').trim();
  return res;
}

// Saves a customer share and throws unless the server confirmed the save.
// `patch` uses the column names: customer_draft / response for the form
// data, and status:'submitted' (or responded_at) to submit. The server sets
// the timestamps and ignores anything else.
async function patchCustomerShare(table, shareId, patch) {
  const type = CUST_SHARE_TYPES[table];
  const draft = patch.customer_draft !== undefined ? patch.customer_draft : patch.response;
  const submit = patch.status === 'submitted' || !!patch.responded_at;
  await customerShareCall({ action:'save', type, shareId, pin: CUST_PINS[shareId] || '', draft, submit });
}

// Error text for a customer PIN screen: the server's message, capitalised.
const custErrText = (e) => { const m = String((e && e.message) || e || 'Something went wrong.'); return m.charAt(0).toUpperCase() + m.slice(1); };

const CUST_SAVE_FAIL_HINT = 'Your changes are still on this screen. Check your internet connection and try again.';

async function notifySubmission(type, clientName, shareId, lenderEmail) {
  try {
    await fetch('/.netlify/functions/notify-submission', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({type, shareId}),
    });
  } catch {}
}

// Context carrying the customer wizard's current step id. When CustSec has a
// `stepId` prop that doesn't match, it hides itself — turning the long
// scroll-through form into the same step-by-step experience the lender sees.
// Pre-step (legacy) callers without a stepId render regardless.
const CustStepContext = React.createContext(null);

function CustSec({title,children,open,onToggle,stepId}) {
  const currentStep = React.useContext(CustStepContext);
  // When the parent provides a step and this section belongs to another step,
  // render nothing. Also auto-open the section when it IS the current step
  // so the user doesn't have to click to see what's inside.
  if (stepId && currentStep && currentStep !== stepId) return null;
  const effectiveOpen = stepId ? true : open;
  return (
    <div style={{marginBottom:12,border:'1px solid #e5e7eb',borderRadius:8,overflow:'hidden'}}>
      <div onClick={stepId ? undefined : onToggle}
        style={{background:'#f5e8ea',padding:'10px 16px',display:'flex',justifyContent:'space-between',alignItems:'center',cursor:stepId?'default':'pointer',userSelect:'none'}}>
        <span style={{fontWeight:700,fontSize:14,color:'#6B0E1E'}}>{title}</span>
        {!stepId && <span style={{color:'#6B0E1E',fontSize:12}}>{open?'▲':'▼'}</span>}
      </div>
      {effectiveOpen && <div style={{padding:14,background:'white'}}>{children}</div>}
    </div>
  );
}

function CustInp({value,onChange,placeholder,type='text',prefix,style={}}) {
  // Any input whose prefix carries a "$" is treated as money — the raw digits
  // are still what gets stored (so the lender-side math stays unchanged),
  // but we DISPLAY thousand-separators while the user isn't actively editing
  // the field so the amounts read like real currency ($12,500 not 12500).
  const isMoney = typeof prefix === 'string' && prefix.indexOf('$') !== -1;
  const [focused, setFocused] = React.useState(false);
  const fmtMoney = (v) => {
    if (v === '' || v == null) return '';
    const n = Number(String(v).replace(/[^0-9.-]/g, ''));
    if (!isFinite(n)) return String(v);
    // Keep the user's own decimals if they typed them; otherwise drop cents.
    const str = String(v);
    const hasDot = str.indexOf('.') >= 0;
    return n.toLocaleString('en-US', hasDot ? { minimumFractionDigits: 0, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 });
  };
  // Decide what the <input value> looks like right now:
  //   • money + not focused → formatted with commas
  //   • money + focused     → raw digits/decimals so the user can edit
  //   • plain text          → whatever they typed
  const displayValue = isMoney && !focused ? fmtMoney(value) : (value || '');
  const handleChange = (e) => {
    let raw = e.target.value;
    if (isMoney) {
      // Strip commas + anything non-numeric except . and leading -
      raw = raw.replace(/[^0-9.\-]/g, '');
      // Keep only the first dot
      const firstDot = raw.indexOf('.');
      if (firstDot >= 0) raw = raw.slice(0, firstDot + 1) + raw.slice(firstDot + 1).replace(/\./g, '');
    } else if (type === 'number') {
      raw = raw.replace(/[^0-9.]/g, '');
    }
    onChange(raw);
  };
  return (
    <div style={{display:'flex',alignItems:'center',border:'1px solid #d1d5db',borderRadius:6,overflow:'hidden',background:'white',...style}}>
      {prefix&&<span style={{padding:'8px 10px',background:'#f9f5f5',borderRight:'1px solid #d1d5db',color:'#666',fontSize:13,whiteSpace:'nowrap'}}>{prefix}</span>}
      <input type="text"
        inputMode={isMoney || type === 'number' ? 'decimal' : undefined}
        value={displayValue}
        placeholder={placeholder || ''}
        onChange={handleChange}
        onFocus={()=>setFocused(true)}
        onBlur={()=>setFocused(false)}
        style={{flex:1,border:'none',padding:'8px 10px',fontSize:14,fontFamily:'inherit',outline:'none',background:'transparent'}}/>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Customer Balance Sheet Form
//
// ── PARITY RULE ──────────────────────────────────────────────────────────────
// Every schema change that lands in the LENDER wizard (new field on a row,
// new column, new section, renamed inputs, new row-value helpers) must be
// mirrored HERE too, so the customer sees the same form the lender fills in.
// Shared helpers live in one place: _mktLs / _brLs / _reVal — copy them from
// the lender side so totals match exactly.
//
// The ONLY things that stay lender-only (don't duplicate here):
//   • Collateral worksheet step (lien analysis, net recoveries)
//   • Credit-memo / credit-analysis panels
//   • Depreciation % column on vehicles / machinery
//   • Price-check buttons and comp-source links
//   • Linked-entity ownership % (bank-side consolidation)
//   • CA Share, Save folder picker, admin tools, audit log
//   • Any field named "...Note", "...Analysis", "lender", "underwriting"
//
// When in doubt: if a customer would type the raw number into their own
// records, it belongs on this form. If it's a bank calculation about them,
// it stays lender-side.
//
// Changelog of schema touches we've mirrored here:
//   • Market livestock → head/wt/price/basis/share  (Oct 2026)
//   • Breeding stock   → head/$per-head/share       (Oct 2026)
//   • Real estate      → valueBasis (acre/lot/total) (Oct 2026)
//   • reDebt           → lienHolder, annualPmt, accruedInterest, principal
//                        (Oct 2026 — unified RE Debt rolled into customer form)
// ─────────────────────────────────────────────────────────────────────────────
// Routes the ?bs= share link to either the ag CustomerBalanceSheetForm or
// the PFS CustomerPfsForm based on the share row's sheetType. Keeps a
// single entry URL (?bs=SHAREID) so the lender's UX doesn't change.
function BalanceSheetShareRouter({ shareId }) {
  const [kind, setKind] = React.useState(null); // 'ag' | 'pfs' | 'unknown' | 'err'
  const [err, setErr] = React.useState('');
  React.useEffect(() => {
    (async () => {
      try {
        const res = await customerShareCall({ action:'peek', type:'balance_sheet', shareId });
        setKind(res.sheetType === 'pfs' ? 'pfs' : 'ag');
      } catch (e) { setErr(String(e.message||e)); setKind('err'); }
    })();
  }, [shareId]);
  if (kind === null) return <div style={{padding:40,fontFamily:'system-ui',color:'#555'}}>Loading…</div>;
  if (kind === 'err') return <div style={{padding:40,fontFamily:'system-ui',color:'#991b1b'}}>Could not load the share: {err}</div>;
  if (kind === 'pfs') return <CustomerPfsForm shareId={shareId} />;
  return <CustomerBalanceSheetForm shareId={shareId} />;
}

// ─── CustomerPfsForm ──────────────────────────────────────────────────────
// Minimal single-page PFS form the customer fills out and submits. Mirrors
// the lender wizard structurally — same fields, no step gates — so review
// is quick and every input lands on the right data key for the lender.
function CustomerPfsForm({ shareId }) {
  const [stage, setStage] = React.useState('pin');
  const [pin, setPin] = React.useState('');
  const [pinErr, setPinErr] = React.useState('');
  const [shareRow, setShareRow] = React.useState(null);
  const [data, setData] = React.useState(null);
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const n = v => Number(String(v||'').replace(/[^0-9.-]/g,''))||0;
  const fmt = v => '$' + Math.round(n(v)).toLocaleString();
  const saveTimer = React.useRef(null);

  const verifyPin = async () => {
    setPinErr('');
    try {
      const res = await openCustomerShare('balance_sheet', shareId, pin);
      if (res.state === 'expired') { setStage('expired'); return; }
      if (res.state === 'reviewed') { setStage('reviewed'); return; }
      const row = res.row;
      setShareRow(row);
      setData(row.customer_draft || row.original_data || {});
      setStage('form');
    } catch (e) { setPinErr(custErrText(e)); }
  };

  const saveDraft = async (d) => {
    try {
      setSaving(true);
      await patchCustomerShare('balance_sheet_shares', shareId, { customer_draft: d });
      setSaveError('');
    } catch (e) {
      setSaveError('Not saved: ' + (e.message||e));
    } finally { setSaving(false); }
  };
  const bump = (patch) => {
    const next = { ...data, ...patch };
    setData(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => saveDraft(next), 1500);
  };
  const setArr = (field, i, k, v) => {
    const arr = (data[field] || []).map((r, j) => j === i ? { ...r, [k]: v } : r);
    bump({ [field]: arr });
  };
  const addRow = (field, row) => bump({ [field]: [ ...(data[field] || []), row ] });
  const rmRow  = (field, i)   => bump({ [field]: (data[field] || []).filter((_, j) => j !== i) });
  const setA = (k, v) => bump({ applicantA: { ...(data.applicantA||{}), [k]: v } });
  const setB = (k, v) => bump({ applicantB: { ...(data.applicantB||{}), [k]: v } });

  const submitForm = async () => {
    if (!window.confirm('Submit this Personal Financial Statement to your lender? You can no longer edit after submission.')) return;
    setSubmitting(true);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    try {
      await patchCustomerShare('balance_sheet_shares', shareId, { customer_draft: data, status: 'submitted', submitted_at: new Date().toISOString() });
      setStage('done');
    } catch (e) { alert('Your statement was NOT submitted: ' + (e.message||e) + '\n\n' + CUST_SAVE_FAIL_HINT); }
    finally { setSubmitting(false); }
  };

  if (stage === 'pin') {
    return (
      <div style={{minHeight:'100vh',background:'#f4f5f7',padding:'40px 16px',fontFamily:'system-ui'}}>
        <div style={{maxWidth:420,margin:'0 auto',background:'white',borderRadius:12,padding:28,boxShadow:'0 2px 10px rgba(0,0,0,.06)'}}>
          <div style={{fontSize:'1.2rem',fontWeight:800,color:'#2d5a8e',marginBottom:6}}>Personal Financial Statement</div>
          <div style={{fontSize:'.85rem',color:'#555',marginBottom:16}}>Your lender at First Bank of Montana sent you a link to complete a PFS. Enter the 6-digit PIN they emailed you.</div>
          <input type="text" value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,'').slice(0,6))}
            placeholder="PIN"
            style={{width:'100%',fontSize:'1.4rem',letterSpacing:'.4em',textAlign:'center',padding:'10px',border:'1px solid #d1d5db',borderRadius:6,marginBottom:10}} />
          {pinErr && <div style={{color:'#991b1b',fontSize:'.78rem',marginBottom:10}}>{pinErr}</div>}
          <button onClick={verifyPin}
            style={{width:'100%',background:'#2d5a8e',color:'white',border:'none',borderRadius:6,padding:'10px',fontWeight:700,fontSize:'.95rem',cursor:'pointer'}}>
            Continue
          </button>
        </div>
      </div>
    );
  }
  if (stage === 'expired') return <div style={{padding:40,fontFamily:'system-ui'}}>This link has expired. Please contact your lender for a new one.</div>;
  if (stage === 'reviewed') return <div style={{padding:40,fontFamily:'system-ui'}}>This PFS has already been reviewed by your lender.</div>;
  if (stage === 'done') return (
    <div style={{padding:40,fontFamily:'system-ui',maxWidth:500,margin:'60px auto',textAlign:'center'}}>
      <div style={{fontSize:'3rem',marginBottom:12}}>✅</div>
      <div style={{fontSize:'1.2rem',fontWeight:800,color:'#15803d',marginBottom:6}}>PFS Submitted</div>
      <div style={{color:'#555'}}>Your lender has been notified. You can close this window.</div>
    </div>
  );

  // ── Form view ──────────────────────────────────────────────────────────
  const aA = data?.applicantA || {}, aB = data?.applicantB || {};
  const Sec = ({ title, children }) => (
    <div style={{background:'white',borderRadius:10,padding:'16px 18px',marginBottom:14,boxShadow:'0 1px 3px rgba(0,0,0,.06)'}}>
      <div style={{fontSize:'.9rem',fontWeight:800,color:'#2d5a8e',marginBottom:10}}>{title}</div>
      {children}
    </div>
  );
  const Fld = ({ label, value, onChange, placeholder='', wide=false }) => (
    <label style={{display:'flex',flexDirection:'column',gap:3,flex: wide?'2 1 240px':'1 1 140px',minWidth: wide?220:120}}>
      <span style={{fontSize:'.7rem',color:'#555',fontWeight:600}}>{label}</span>
      <input type="text" value={value||''} onChange={e=>onChange(e.target.value)} placeholder={placeholder}
        style={{border:'1px solid #d1d5db',borderRadius:5,padding:'6px 8px',fontSize:'.85rem',fontFamily:'inherit'}} />
    </label>
  );
  const Money = ({ label, value, onChange }) => (
    <label style={{display:'flex',flexDirection:'column',gap:3,flex:'1 1 130px',minWidth:120}}>
      <span style={{fontSize:'.7rem',color:'#555',fontWeight:600}}>{label}</span>
      <div style={{display:'flex',alignItems:'center',gap:4}}>
        <span style={{color:'#888'}}>$</span>
        <input type="text" value={value||''} onChange={e=>onChange(e.target.value.replace(/[^0-9.]/g,''))} placeholder="0"
          style={{flex:1,textAlign:'right',border:'1px solid #d1d5db',borderRadius:5,padding:'6px 8px',fontSize:'.85rem',fontFamily:'inherit'}} />
      </div>
    </label>
  );
  const applicantBlock = (letter, a, upd) => (
    <div style={{background:'#f7fbfe',border:'1px solid #c8dcef',borderRadius:8,padding:12,marginBottom:10}}>
      <div style={{fontWeight:700,color:'#2d5a8e',marginBottom:8,fontSize:'.82rem'}}>Applicant {letter}</div>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <Fld label="Name" value={a.name} onChange={v=>upd('name',v)} wide />
        <Fld label="Address" value={a.address} onChange={v=>upd('address',v)} wide />
        <Fld label="City" value={a.city} onChange={v=>upd('city',v)} />
        <Fld label="State" value={a.state} onChange={v=>upd('state',v)} />
        <Fld label="Zip" value={a.zip} onChange={v=>upd('zip',v)} />
        <Fld label="Date of Birth" value={a.dob} onChange={v=>upd('dob',v)} placeholder="mm/dd/yyyy" />
        <Fld label="SSN" value={a.ssn} onChange={v=>upd('ssn',v)} placeholder="XXX-XX-XXXX" />
        <Fld label="Phone" value={a.phone} onChange={v=>upd('phone',v)} />
        <Fld label="Cell" value={a.cell} onChange={v=>upd('cell',v)} />
        <Fld label="Employer" value={a.employer} onChange={v=>upd('employer',v)} />
        <Fld label="How Long" value={a.howLong} onChange={v=>upd('howLong',v)} />
        <Fld label="Position / Title" value={a.title} onChange={v=>upd('title',v)} />
        <Fld label="Dependents (incl. self)" value={a.dependents} onChange={v=>upd('dependents',v)} />
      </div>
      <div style={{marginTop:8,fontWeight:700,fontSize:'.78rem',color:'#2d5a8e'}}>Annual Income</div>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <Money label="Salary" value={a.incSalary} onChange={v=>upd('incSalary',v)} />
        <Money label="Bonuses / Commissions" value={a.incBonus} onChange={v=>upd('incBonus',v)} />
        <Money label="Dividends / Interest" value={a.incDividendsInt} onChange={v=>upd('incDividendsInt',v)} />
        <Money label="Net Rental" value={a.incRentalNet} onChange={v=>upd('incRentalNet',v)} />
        <Money label="Alimony (optional)" value={a.incAlimony} onChange={v=>upd('incAlimony',v)} />
        <Money label="Other" value={a.incOther} onChange={v=>upd('incOther',v)} />
      </div>
      <div style={{marginTop:8,fontWeight:700,fontSize:'.78rem',color:'#2d5a8e'}}>Yes/No Disclosures</div>
      {[
        ['discGuarantor',"Co-maker / endorser / guarantor on another's debt?"],
        ['discDefendant','Defendant in any suit or legal action?'],
        ['discBankruptcy','Bankruptcy or judgment against you?'],
        ['discWill','Made a will?'],
        ['discTrustAssets','Assets in a trust?'],
      ].map(([f, lbl]) => (
        <div key={f} style={{display:'flex',alignItems:'center',gap:8,padding:'3px 0',fontSize:'.78rem'}}>
          <span style={{flex:1}}>{lbl}</span>
          <label style={{display:'inline-flex',alignItems:'center',gap:3,cursor:'pointer'}}>
            <input type="radio" name={letter+'-'+f} checked={a[f]==='yes'} onChange={()=>upd(f,'yes')} />Yes
          </label>
          <label style={{display:'inline-flex',alignItems:'center',gap:3,cursor:'pointer'}}>
            <input type="radio" name={letter+'-'+f} checked={a[f]==='no'} onChange={()=>upd(f,'no')} />No
          </label>
        </div>
      ))}
    </div>
  );

  const SimpleList = ({ title, field, rowShape, cols }) => (
    <Sec title={title}>
      {(data[field] || []).map((r, i) => (
        <div key={i} style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:6,alignItems:'flex-end'}}>
          {cols.map(c => c.money
            ? <Money key={c.k} label={c.label} value={r[c.k]} onChange={v=>setArr(field, i, c.k, v)} />
            : <Fld   key={c.k} label={c.label} value={r[c.k]} onChange={v=>setArr(field, i, c.k, v)} placeholder={c.placeholder||''} wide={c.wide} />)}
          <button onClick={()=>rmRow(field, i)}
            style={{background:'transparent',border:'none',color:'#991b1b',cursor:'pointer',fontSize:'1.1rem',padding:'0 6px'}}>×</button>
        </div>
      ))}
      <button onClick={()=>addRow(field, { ...rowShape })}
        style={{background:'transparent',color:'#2d5a8e',border:'1px dashed #2d5a8e',borderRadius:5,padding:'4px 12px',fontSize:'.78rem',fontWeight:600,cursor:'pointer'}}>
        + Add row
      </button>
    </Sec>
  );

  return (
    <div style={{minHeight:'100vh',background:'#f4f5f7',padding:'20px 10px',fontFamily:'system-ui'}}>
      <div style={{maxWidth:980,margin:'0 auto'}}>
        <div style={{background:'white',borderRadius:10,padding:'18px 22px',marginBottom:14,boxShadow:'0 1px 3px rgba(0,0,0,.06)'}}>
          <div style={{fontSize:'1.2rem',fontWeight:800,color:'#2d5a8e'}}>Personal Financial Statement</div>
          <div style={{fontSize:'.82rem',color:'#555',marginTop:4}}>
            Please fill in each section as completely as you can. Save is automatic as you type. When you're done, click <strong>Submit</strong> at the bottom.
            {saving && <span style={{marginLeft:10,color:'#2d5a8e',fontSize:'.72rem'}}>Saving…</span>}
            {!saving && saveError && <span style={{marginLeft:10,color:'#b91c1c',fontSize:'.72rem',fontWeight:700}}>⚠ {saveError}</span>}
          </div>
        </div>

        <Sec title="Applicants">
          {applicantBlock('A', aA, setA)}
          {applicantBlock('B (Co-Applicant, optional)', aB, setB)}
        </Sec>

        <SimpleList title="Schedule 1 — Cash on Hand & in Banks" field="pfsCash"
          rowShape={{institution:'',accountType:'',balance:''}}
          cols={[{k:'institution',label:'Institution',wide:true},{k:'accountType',label:'Type',placeholder:'Checking / Savings / CD'},{k:'balance',label:'Balance',money:true}]} />

        <SimpleList title="Schedule 2 — Securities Owned" field="pfsSecurities"
          rowShape={{shares:'',description:'',registeredTo:'',listed:'',marketValue:''}}
          cols={[{k:'shares',label:'Shares'},{k:'description',label:'Description',wide:true},{k:'registeredTo',label:'Registered To'},{k:'listed',label:'Listed / Unlisted'},{k:'marketValue',label:'Market Value',money:true}]} />

        <SimpleList title="Schedule 3 — Life Insurance" field="pfsLifeInsurance"
          rowShape={{company:'',insured:'',beneficiary:'',faceValue:'',cashValue:'',loans:''}}
          cols={[{k:'company',label:'Company'},{k:'insured',label:'Insured'},{k:'beneficiary',label:'Beneficiary'},{k:'faceValue',label:'Face',money:true},{k:'cashValue',label:'Cash Value',money:true},{k:'loans',label:'Loans',money:true}]} />

        <SimpleList title="Schedule 4 — Receivables (Mortgages / Contracts Held)" field="pfsReceivables"
          rowShape={{debtor:'',description:'',lienPosition:'',maturity:'',repayAmt:'',repayPer:'',marketValue:''}}
          cols={[{k:'debtor',label:'Debtor'},{k:'description',label:'Property',wide:true},{k:'lienPosition',label:'Lien'},{k:'maturity',label:'Maturity'},{k:'repayAmt',label:'Repay Amt',money:true},{k:'repayPer',label:'Per',placeholder:'month/year'},{k:'marketValue',label:'Market Value',money:true}]} />

        <SimpleList title="Schedule 5 — Real Estate Owned" field="pfsRealEstate"
          rowShape={{description:'',isPrimary:false,mortgageCompany:'',yearAcquired:'',purchasePrice:'',insuredValue:'',mortgageBalance:'',maturity:'',repayAmt:'',repayPer:'',marketValue:''}}
          cols={[{k:'description',label:'Property',wide:true},{k:'mortgageCompany',label:'Mortgage Co.'},{k:'yearAcquired',label:'Year'},{k:'purchasePrice',label:'Purchase',money:true},{k:'insuredValue',label:'Insured',money:true},{k:'mortgageBalance',label:'Mortgage Bal.',money:true},{k:'maturity',label:'Maturity'},{k:'repayAmt',label:'Repay',money:true},{k:'repayPer',label:'Per',placeholder:'month/year'},{k:'marketValue',label:'Market Value',money:true}]} />

        <SimpleList title="Schedule 6 — Short Term Notes & Loans Due" field="pfsShortTermNotes"
          rowShape={{creditor:'',collateral:'',maturity:'',repayAmt:'',repayPer:'',balance:''}}
          cols={[{k:'creditor',label:'Creditor'},{k:'collateral',label:'Collateral'},{k:'maturity',label:'Maturity'},{k:'repayAmt',label:'Repay Amt',money:true},{k:'repayPer',label:'Per',placeholder:'month/year'},{k:'balance',label:'Balance',money:true}]} />

        <SimpleList title="Schedule 7 — Credit Accounts & Bills Due" field="pfsCreditAccounts"
          rowShape={{company:'',repayAmt:'',repayPer:'',balance:''}}
          cols={[{k:'company',label:'Company',wide:true},{k:'repayAmt',label:'Repay Amt',money:true},{k:'repayPer',label:'Per',placeholder:'month'},{k:'balance',label:'Balance',money:true}]} />

        <Sec title="Other Assets & Liabilities">
          <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
            <div style={{flex:'1 1 280px',minWidth:260,padding:10,background:'#f0fdf4',border:'1px solid #bbf7d0',borderRadius:8}}>
              <div style={{fontWeight:700,color:'#15803d',marginBottom:6,fontSize:'.78rem'}}>Other Assets</div>
              <Money label="Profit Sharing" value={data.assetProfitSharing} onChange={v=>bump({assetProfitSharing:v})} />
              <Money label="Pension / IRA" value={data.assetPensionIRA} onChange={v=>bump({assetPensionIRA:v})} />
              <Money label="Automobiles" value={data.assetAutos} onChange={v=>bump({assetAutos:v})} />
              <Money label="Personal Property" value={data.assetPersonalProperty} onChange={v=>bump({assetPersonalProperty:v})} />
              <div style={{display:'flex',gap:6,marginTop:6}}>
                <Fld label="Other Asset 1" value={data.assetOther1Desc} onChange={v=>bump({assetOther1Desc:v})} />
                <Money label="Amount" value={data.assetOther1Amt} onChange={v=>bump({assetOther1Amt:v})} />
              </div>
              <div style={{display:'flex',gap:6,marginTop:6}}>
                <Fld label="Other Asset 2" value={data.assetOther2Desc} onChange={v=>bump({assetOther2Desc:v})} />
                <Money label="Amount" value={data.assetOther2Amt} onChange={v=>bump({assetOther2Amt:v})} />
              </div>
            </div>
            <div style={{flex:'1 1 280px',minWidth:260,padding:10,background:'#fef2f2',border:'1px solid #fecaca',borderRadius:8}}>
              <div style={{fontWeight:700,color:'#991b1b',marginBottom:6,fontSize:'.78rem'}}>Other Liabilities</div>
              <Money label="Taxes" value={data.liabTaxes} onChange={v=>bump({liabTaxes:v})} />
              <div style={{display:'flex',gap:6,marginTop:6}}>
                <Fld label="Other Liab 1" value={data.liabOther1Desc} onChange={v=>bump({liabOther1Desc:v})} />
                <Money label="Amount" value={data.liabOther1Amt} onChange={v=>bump({liabOther1Amt:v})} />
              </div>
              <div style={{display:'flex',gap:6,marginTop:6}}>
                <Fld label="Other Liab 2" value={data.liabOther2Desc} onChange={v=>bump({liabOther2Desc:v})} />
                <Money label="Amount" value={data.liabOther2Amt} onChange={v=>bump({liabOther2Amt:v})} />
              </div>
            </div>
          </div>
        </Sec>

        <div style={{display:'flex',justifyContent:'flex-end',gap:10,marginTop:16,marginBottom:40}}>
          {!saving && saveError && <span style={{alignSelf:'center',color:'#b91c1c',fontSize:'.8rem',fontWeight:700}}>⚠ {saveError}</span>}
          <button onClick={() => saveDraft(data)} disabled={saving}
            style={{background:'white',color:'#2d5a8e',border:'1px solid #2d5a8e',borderRadius:6,padding:'10px 18px',fontWeight:700,fontSize:'.9rem',cursor:'pointer'}}>
            Save draft
          </button>
          <button onClick={submitForm} disabled={submitting}
            style={{background:'#2d5a8e',color:'white',border:'none',borderRadius:6,padding:'10px 22px',fontWeight:800,fontSize:'.95rem',cursor:'pointer',opacity:submitting?.6:1}}>
            {submitting ? 'Submitting…' : 'Submit PFS to lender'}
          </button>
        </div>
      </div>
    </div>
  );
}

function CustomerBalanceSheetForm({shareId}) {
  const [stage,setStage]=React.useState('pin');
  const [pin,setPin]=React.useState(''); const [pinErr,setPinErr]=React.useState('');
  const [shareRow,setShareRow]=React.useState(null);
  const [data,setData]=React.useState(null);
  const [saving,setSaving]=React.useState(false);
  const [saveError,setSaveError]=React.useState('');
  const [submitting,setSubmitting]=React.useState(false);
  const [activeTab,setActiveTab]=React.useState('bs'); // 'bs' | 'budget'
  // Budget tab state (only shown when budgetIncluded)
  const [budgetCrops,setBudgetCrops]=React.useState([{id:1,acres:'',crop:'',yieldPerAcre:'',unit:'bu',price:'',share:'100',contracted:false}]);
  const [budgetLivestock,setBudgetLivestock]=React.useState([{id:1,head:'',type:'',lbs:'',price:''}]);
  const [budgetMisc,setBudgetMisc]=React.useState([{id:1,description:'Government Payments',amount:''}]);
  const [budgetExpenses,setBudgetExpenses]=React.useState([]);
  const [expenseList]=React.useState(()=>loadExpenseList());
  const [customExpense,setCustomExpense]=React.useState('');
  const [open,setOpen]=React.useState({cash:true,receivables:false,fedPay:false,farmProducts:true,livestock:true,cropInv:true,supplies:false,otherCur:false,breeding:false,re:true,reContracts:false,vehicles:false,machinery:false,otherA:false,opNotes:true,acctsDue:false,termDebt:true,reCurrent:false,otherCurLiab:false,reMort:false,reDebt:false,otherL:false});

  // ── Wizard mode (matches the lender's step-by-step experience) ────────
  // Each step id maps to a CustSec via its stepId prop. Only the section
  // whose stepId matches `currentStep` renders in the body; the sidebar
  // lists every step and lets the user jump directly or walk through with
  // Next / Back. The final step ("submit") renders the running totals +
  // Submit button instead of a section.
  const BS_STEPS = [
    ['cash',                'Cash & Bank'],
    ['receivables',         'Receivables'],
    ['fed_payments',        'Federal Payments'],
    ['farm_products',       'Farm Products'],
    ['livestock_market',    'Market Livestock'],
    ['crop_investment',     'Growing Crops'],
    ['supplies',            'Supplies & Prepaid'],
    ['other_current',       'Other Current Assets'],
    ['breeding_stock',      'Breeding Stock'],
    ['real_estate',         'Real Estate'],
    ['re_contracts',        'Contracts for Deed'],
    ['vehicles',            'Titled Vehicles'],
    ['machinery',           'Machinery & Equipment'],
    ['other_assets',        'Other Assets'],
    ['operating_notes',     'Operating Notes'],
    ['accounts_due',        'Accounts Due'],
    ['re_current',          'Current-Year RE Pmts'],
    ['other_current_liab',  'Other Current Liab'],
    ['term_debt',           'Term Debt'],
    ['re_debt',             'RE Debt'],
    ['other_liabilities',   'Taxes & Other Liab'],
    ['submit',              'Review & Submit'],
  ];
  const [currentStep, setCurrentStep] = React.useState(BS_STEPS[0][0]);
  const currentIdx = BS_STEPS.findIndex(([id]) => id === currentStep);
  const goNext = () => { const i = currentIdx + 1; if (i < BS_STEPS.length) setCurrentStep(BS_STEPS[i][0]); };
  const goPrev = () => { const i = currentIdx - 1; if (i >= 0) setCurrentStep(BS_STEPS[i][0]); };
  const toggle = k => setOpen(o=>({...o,[k]:!o[k]}));
  const n = v => Number((v||'').toString().replace(/[^0-9.-]/g,''))||0;
  const fmt = v => v===''||v===null||v===undefined?'$0':'$'+Number(v||0).toLocaleString('en-US',{maximumFractionDigits:0});
  const saveTimer = React.useRef(null);

  // Derived from shareRow — must be available throughout render
  const budgetIncluded = !!(shareRow?.original_data?.budgetIncluded);

  // Budget-tab helpers — the input handlers in the budget tab reference these.
  // They were originally only defined inside CustomerBudgetForm; the shared
  // form was crashing on every keystroke with `ReferenceError: budSave is not defined`
  // (silently in the browser console) so nothing typed into the budget stuck.
  const uid = () => Math.random().toString(36).slice(2,8);
  const budSave = (c,l,m,e) => {
    setBudgetCrops(c); setBudgetLivestock(l); setBudgetMisc(m); setBudgetExpenses(e);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => saveDraft(data), 1500);
  };

  const verifyPin = async () => {
    setPinErr('');
    try {
      // Pull only the columns the form actually needs. The default `select=*`
      // dragged in every column including large analysis blobs, which on a
      // populated share row can push the response past the Supabase 60s
      // statement_timeout (error 57014). This stays well under.
      const res = await openCustomerShare('balance_sheet', shareId, pin);
      if(res.state==='expired'){setStage('expired');return;}
      if(res.state==='reviewed'){setStage('reviewed');return;}
      const row = res.row;
      setShareRow(row);
      const d = row.customer_draft || row.original_data || {};
      setData({...d});
      const bd = (row.customer_draft||row.original_data||{}).budgetData || {};
      if(bd.budgetCrops?.length) setBudgetCrops(bd.budgetCrops);
      if(bd.budgetLivestock?.length) setBudgetLivestock(bd.budgetLivestock);
      if(bd.budgetMisc?.length) setBudgetMisc(bd.budgetMisc);
      if(bd.budgetExpenses?.length) setBudgetExpenses(bd.budgetExpenses);
      setStage('form');
    } catch(e){setPinErr(custErrText(e));}
  };

  const saveDraft = React.useCallback(async (d) => {
    if(!shareRow||!d)return;
    setSaving(true);
    try {
      const draft = shareRow.original_data?.budgetIncluded
        ? {...d, budgetData:{budgetCrops,budgetLivestock,budgetMisc,budgetExpenses}}
        : d;
      await patchCustomerShare('balance_sheet_shares', shareId, {customer_draft:draft});
      setSaveError('');
    } catch (e) { setSaveError('Not saved: ' + (e.message||e)); }
    setSaving(false);
  },[shareRow,shareId,budgetCrops,budgetLivestock,budgetMisc,budgetExpenses]);

  const updateData = (updates) => {
    setData(d=>{
      const nd={...d,...updates};
      clearTimeout(saveTimer.current);
      saveTimer.current=setTimeout(()=>saveDraft(nd),1500);
      return nd;
    });
  };
  const setArr = (k,i,f,v) => updateData({[k]:data[k].map((r,j)=>j===i?{...r,[f]:v}:r)});
  const addRow = (k,tpl) => updateData({[k]:[...(data[k]||[]),{...tpl}]});
  const remRow = (k,i) => updateData({[k]:(data[k]||[]).filter((_,j)=>j!==i)});

  // ── Submit-confirm dialog state ──────────────────────────────────────
  // Opening the Submit button no longer immediately posts the sheet to the
  // lender. It pops a confirmation that lets the customer choose between
  // "Save draft" (keep working later) and "Save & submit" (final hand-off).
  // The dialog also surfaces any obviously-empty sections so they can
  // decide whether to skip them intentionally or go back and fill them in.
  const [showSubmitDialog, setShowSubmitDialog] = React.useState(false);

  const findIncompleteSections = () => {
    const issues = [];
    const anyRow = (arr, keys) => Array.isArray(arr) && arr.some(r => keys.some(k => (r?.[k] ?? '') !== ''));
    if (!(n(data.cashGlacier) > 0 || anyRow(data.cashOther, ['institution','amount']))) issues.push('Cash & Bank');
    if (!anyRow(data.livestockMarket, ['number','kind','value','weightPerHd','pricePerUnit'])
        && !anyRow(data.breedingStock, ['number','kind','value','valuePerHd'])) issues.push('Livestock (market and breeding)');
    if (!anyRow(data.realEstate, ['acres','description','reType','valuePerAcre'])) issues.push('Real Estate');
    if (!anyRow(data.machinery, ['year','make','value'])) issues.push('Machinery & Equipment');
    if (!(n(data.taxesDue) > 0 || anyRow(data.otherLiabilities, ['description','balance']))
        && !anyRow(data.operatingNotes, ['creditor','balance'])
        && !anyRow(data.intermediatDebt, ['creditor','principal','annualPmt'])
        && !anyRow(data.reDebt, ['lienHolder','principal','annualPmt'])) issues.push('Liabilities (no debts entered)');
    return issues;
  };

  const saveDraftOnly = async () => {
    setSubmitting(true);
    try {
      const draft = shareRow?.original_data?.budgetIncluded
        ? {...data, budgetData:{budgetCrops,budgetLivestock,budgetMisc,budgetExpenses}}
        : data;
      await patchCustomerShare('balance_sheet_shares', shareId, {customer_draft:draft});
      setSaveError('');
      setShowSubmitDialog(false);
      alert('Draft saved. You can come back anytime using this link + your PIN.');
    } catch(e){alert('Your draft was NOT saved: '+e.message+'\n\n'+CUST_SAVE_FAIL_HINT);}
    setSubmitting(false);
  };

  const finalSubmit = async () => {
    setSubmitting(true);
    try {
      const draft = shareRow?.original_data?.budgetIncluded
        ? {...data, budgetData:{budgetCrops,budgetLivestock,budgetMisc,budgetExpenses}}
        : data;
      clearTimeout(saveTimer.current);
      await patchCustomerShare('balance_sheet_shares', shareId, {customer_draft:draft,status:'submitted',submitted_at:new Date().toISOString()});
      await notifySubmission('balance_sheet',shareRow?.client_name||'',shareId,shareRow?.lender_email||'');
      setShowSubmitDialog(false);
      setStage('done');
    } catch(e){alert('Your balance sheet was NOT submitted: '+e.message+'\n\n'+CUST_SAVE_FAIL_HINT);}
    setSubmitting(false);
  };

  // Legacy submit() still exists for the combined BS+Budget flow's global
  // button; just opens the dialog now.
  const submit = () => { setShowSubmitDialog(true); };

  const pageStyle={fontFamily:"'Source Sans 3',system-ui,sans-serif",minHeight:'100vh',background:'#f9f5f5'};
  const cardStyle={background:'white',borderRadius:12,padding:32,maxWidth:600,margin:'0 auto'};

  if(stage==='expired') return <div style={{...pageStyle,display:'flex',alignItems:'center',justifyContent:'center',padding:24}}><div style={{...cardStyle,textAlign:'center'}}><div style={{fontSize:48,marginBottom:12}}>⏰</div><div style={{fontWeight:700,fontSize:18,color:'#991b1b',marginBottom:8}}>Link Expired</div><p style={{color:'#6b7280',fontSize:14}}>This balance sheet link has expired. Please contact your lender for a new link.</p></div></div>;
  if(stage==='reviewed') return <div style={{...pageStyle,display:'flex',alignItems:'center',justifyContent:'center',padding:24}}><div style={{...cardStyle,textAlign:'center'}}><div style={{fontSize:48,marginBottom:12}}>✅</div><div style={{fontWeight:700,fontSize:18,color:'#15803d',marginBottom:8}}>Already Submitted</div><p style={{color:'#6b7280',fontSize:14}}>Your balance sheet has been received and reviewed by your lender. Thank you!</p></div></div>;
  if(stage==='done') return <div style={{...pageStyle,display:'flex',alignItems:'center',justifyContent:'center',padding:24}}><div style={{...cardStyle,textAlign:'center'}}><div style={{fontSize:56,marginBottom:12}}>✅</div><div style={{fontWeight:800,fontSize:22,color:'#15803d',marginBottom:8}}>Balance Sheet Submitted!</div><p style={{color:'#6b7280',fontSize:14,lineHeight:1.6}}>Your balance sheet has been sent to First Bank of Montana for review. Your lender will be in touch.</p></div></div>;

  if(stage==='pin') return (
    <div style={{...pageStyle,display:'flex',alignItems:'center',justifyContent:'center',padding:24}}>
      <div style={cardStyle}>
        <div style={{textAlign:'center',marginBottom:28}}>
          <div style={{fontSize:32,marginBottom:8}}>🏦</div>
          <div style={{fontFamily:"'Playfair Display',serif",fontWeight:700,fontSize:20,color:'#6B0E1E'}}>First Bank of Montana</div>
          <div style={{fontSize:13,color:'#888',marginTop:4}}>Customer Balance Sheet Portal</div>
        </div>
        <p style={{fontSize:14,color:'#555',marginBottom:20,lineHeight:1.6}}>Your lender has shared a balance sheet with you to review and fill out. Enter your 6-digit PIN to get started. Your progress saves automatically so you can come back anytime before the link expires.</p>
        <label style={{fontSize:12,fontWeight:600,color:'#374151',display:'block',marginBottom:6,letterSpacing:.3}}>ENTER YOUR 6-DIGIT PIN</label>
        <input type="tel" inputMode="numeric" maxLength={6} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,''))} onKeyDown={e=>e.key==='Enter'&&verifyPin()} placeholder="000000"
          style={{width:'100%',border:`1.5px solid ${pinErr?'#fca5a5':'#d1d5db'}`,borderRadius:8,padding:'12px 16px',fontSize:24,fontFamily:'monospace',textAlign:'center',letterSpacing:8,outline:'none',boxSizing:'border-box',marginBottom:pinErr?8:16}}/>
        {pinErr&&<div style={{color:'#991b1b',fontSize:13,marginBottom:14,padding:'8px 12px',background:'#fef2f2',borderRadius:6,border:'1px solid #fca5a5'}}>{pinErr}</div>}
        <button onClick={verifyPin} style={{width:'100%',background:'#6B0E1E',color:'white',border:'none',borderRadius:8,padding:12,fontWeight:700,fontSize:16,cursor:'pointer',fontFamily:'inherit'}}>Open My Balance Sheet →</button>
      </div>
    </div>
  );

  if(!data) return <div style={{...pageStyle,display:'flex',alignItems:'center',justifyContent:'center'}}><div style={{color:'#888'}}>Loading...</div></div>;

  // Totals
  // Same math as the lender's wizard (computeBalanceTotals), except that
  // vehicles and equipment show the customer's stated values: the lender's
  // depreciation haircut isn't applied on the customer's form.
  const _bt = computeBalanceTotals(data, { applyDepreciation: false });
  const _mktLs = r => marketLineValue(r) * shareOf(r);
  const _brLs  = r => breedingLineValue(r) * shareOf(r);
  const _reVal = reLineValue;
  const cashTot = _bt.cash, recTot = _bt.receivables, fedPay = _bt.federalPayments;
  const farmProdTot = _bt.farmProducts, lsMktTot = _bt.marketLivestock, cropInvTot = _bt.cropInvestment;
  const supTot = _bt.supplies, otherCurTot = _bt.otherCurrent;
  const breedTot = _bt.breedingStock, reTot = _bt.realEstate, reContractsTot = _bt.reContracts;
  const vehTot = _bt.vehicles, machTot = _bt.machinery, otherATot = _bt.otherAssets;
  const opNotesTot = _bt.operatingNotes, acctsDueTot = _bt.accountsDue, otherCurLiabTot = _bt.otherCurrentLiab;
  const termTot = _bt.intermedCurrent; // shown as "Annual Payments"
  const reCurTot = (data.reCurrent||[]).reduce((s,r)=>s+n(r.annualPmt),0); // this section's own rows
  const totalAssets = _bt.totalAssets, totalLiab = _bt.totalLiabilities, netWorth = _bt.netWorth;

  const rowStyle={display:'flex',gap:8,alignItems:'center',marginBottom:8,padding:'8px 10px',background:'#f9f5f5',borderRadius:6};
  const remBtn=(k,i)=><button type="button" onClick={()=>remRow(k,i)} style={{background:'#fee2e2',color:'#b91c1c',border:'none',borderRadius:4,padding:'2px 8px',cursor:'pointer',fontSize:14,flexShrink:0}}>×</button>;
  const addBtn=(k,tpl,label)=><button type="button" onClick={()=>addRow(k,tpl)} style={{marginTop:6,background:'#f5e8ea',color:'#6B0E1E',border:'1.5px dashed #6B0E1E',borderRadius:5,padding:'5px 14px',cursor:'pointer',fontSize:13,fontWeight:600}}>+ {label}</button>;
  const lbl=(text)=><div style={{fontSize:11,fontWeight:600,color:'#888',textTransform:'uppercase',letterSpacing:.3,marginBottom:3}}>{text}</div>;

  return (
    <div style={pageStyle}>
      {/* ── Submit-confirm dialog ─────────────────────────────────────
          Opens when the customer clicks Submit on the final step (or the
          combined BS+Budget page). Gives them a clear "save draft now and
          come back" option vs. "send this to the lender as final", and
          lists any sections that still look empty so an unfinished submit
          doesn't get sent back to the bank by accident. */}
      {showSubmitDialog && (() => {
        const issues = findIncompleteSections();
        return (
          <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,.55)',zIndex:200,display:'flex',alignItems:'center',justifyContent:'center',padding:16}}>
            <div style={{background:'white',borderRadius:12,maxWidth:520,width:'100%',padding:24,boxShadow:'0 10px 50px rgba(0,0,0,.25)'}}>
              <div style={{fontSize:20,fontWeight:800,color:'#1a1a1a',marginBottom:6}}>Ready to send this back?</div>
              <div style={{fontSize:13,color:'#6b7280',marginBottom:16,lineHeight:1.5}}>
                You can save your work as a draft and come back later, or submit the final balance sheet to your lender now.
              </div>
              {issues.length > 0 && (
                <div style={{background:'#fef3c7',border:'1px solid #fcd34d',borderRadius:8,padding:'12px 14px',marginBottom:16}}>
                  <div style={{fontSize:13,fontWeight:700,color:'#92400e',marginBottom:6}}>⚠ Some sections look empty:</div>
                  <ul style={{margin:0,paddingLeft:18,fontSize:13,color:'#78350f',lineHeight:1.6}}>
                    {issues.map((s,i)=><li key={i}>{s}</li>)}
                  </ul>
                  <div style={{fontSize:12,color:'#78350f',marginTop:8,fontStyle:'italic'}}>
                    That's fine if you don't have anything for those sections — but if you meant to fill them in, go back first.
                  </div>
                </div>
              )}
              <div style={{display:'flex',flexDirection:'column',gap:10}}>
                <button type="button" onClick={finalSubmit} disabled={submitting}
                  style={{background:'#15803d',color:'white',border:'none',borderRadius:8,padding:'12px 18px',fontWeight:700,fontSize:15,cursor:submitting?'wait':'pointer',opacity:submitting?.7:1,fontFamily:'inherit'}}>
                  {submitting
                    ? '⏳ Submitting…'
                    : (shareRow?.original_data?.budgetIncluded
                        ? '✅ Submit Balance Sheet and Budget'
                        : '✅ Submit Balance Sheet')}
                </button>
                <button type="button" onClick={saveDraftOnly} disabled={submitting}
                  style={{background:'white',color:'#374151',border:'1.5px solid #d1d5db',borderRadius:8,padding:'12px 18px',fontWeight:600,fontSize:14,cursor:submitting?'wait':'pointer',opacity:submitting?.7:1,fontFamily:'inherit'}}>
                  💾 Save and Finish Later
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Top bar */}
      <div style={{background:'#6B0E1E',padding:'12px 20px',display:'flex',justifyContent:'space-between',alignItems:'center',position:'sticky',top:0,zIndex:99,boxShadow:'0 2px 8px rgba(0,0,0,.3)'}}>
        <div style={{display:'flex',alignItems:'center',gap:10}}>
          <span style={{fontSize:20}}>🏦</span>
          <div>
            <div style={{color:'white',fontWeight:700,fontSize:15}}>First Bank of Montana</div>
            <div style={{color:'rgba(255,255,255,.6)',fontSize:11}}>{shareRow?.client_name||''} — Balance Sheet</div>
          </div>
        </div>
        <div style={{display:'flex',alignItems:'center',gap:10}}>
          {saving&&<span style={{color:'rgba(255,255,255,.6)',fontSize:12}}>Saving...</span>}
          {!saving&&saveError&&<span title={saveError} style={{color:'#fff',background:'#b91c1c',borderRadius:4,padding:'2px 8px',fontSize:12,fontWeight:700}}>⚠ Not saved</span>}
          <button onClick={()=>saveDraft(data)} style={{background:'rgba(255,255,255,.15)',color:'white',border:'1px solid rgba(255,255,255,.3)',borderRadius:5,padding:'6px 14px',cursor:'pointer',fontSize:12,fontWeight:600}}>💾 Save Draft</button>
        </div>
      </div>
      {/* Tab bar — only shown when budget is included */}
      {budgetIncluded && (
        <div style={{background:"#4a0810",display:"flex",padding:"0 20px"}}>
          {[['bs','📋 Balance Sheet'],['budget','🌾 Budget']].map(([k,label])=>(
            <button key={k} onClick={()=>setActiveTab(k)}
              style={{background:"none",border:"none",color:activeTab===k?"white":"rgba(255,255,255,.5)",fontWeight:activeTab===k?700:400,fontSize:".88rem",padding:"10px 18px",cursor:"pointer",fontFamily:"inherit",borderBottom:activeTab===k?"2px solid white":"2px solid transparent"}}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div style={{maxWidth:700,margin:'0 auto',padding:'20px 16px 80px'}}>
        <div style={{background:'#f0f6ff',border:'1px solid #c0d8f0',borderRadius:10,padding:14,marginBottom:20}}>
          <div style={{fontWeight:700,color:'#2d5a8e',marginBottom:4,fontSize:14}}>📋 Instructions</div>
          <div style={{fontSize:13,color:'#555',lineHeight:1.6}}>{budgetIncluded?'Your lender has shared both a balance sheet and a budget for you to complete. Use the tabs above to switch between them. Your progress saves automatically.':'Your lender has pre-filled this form with existing information. Please review each section, correct any figures, and add anything that\'s missing. Your progress saves automatically. When you\'re done, scroll to the bottom and click Submit.'}</div>
        </div>

        {/* ASSETS */}
        {/* Balance Sheet tab — step-wizard layout (sidebar + one step at a time) */}
        {(!budgetIncluded || activeTab==='bs') && (
          <div style={{display:'flex',gap:16,alignItems:'flex-start'}}>
            {/* Sidebar — step list, click to jump */}
            <div style={{width:200,flexShrink:0,background:'white',border:'1px solid #e5e7eb',borderRadius:10,padding:8,position:'sticky',top:72,maxHeight:'calc(100vh - 100px)',overflowY:'auto'}}>
              <div style={{fontSize:10,fontWeight:700,color:'#6b7280',textTransform:'uppercase',letterSpacing:.5,padding:'6px 10px 4px'}}>Sections</div>
              {BS_STEPS.map(([id,label], i) => (
                <div key={id} onClick={()=>setCurrentStep(id)}
                  style={{padding:'6px 10px',borderRadius:5,fontSize:12,cursor:'pointer',color: id===currentStep ? '#6B0E1E' : '#374151', fontWeight: id===currentStep ? 700 : 400, background: id===currentStep ? '#f5e8ea' : i<currentIdx ? '#f9fafb' : 'transparent',borderLeft: id===currentStep ? '3px solid #6B0E1E' : '3px solid transparent'}}>
                  {i < currentIdx ? '✓ ' : ''}{label}
                </div>
              ))}
            </div>
            {/* Body — only the current step's CustSec renders (via CustStepContext) */}
            <div style={{flex:1,minWidth:0}}>
              <CustStepContext.Provider value={currentStep}>
                <>
        {currentStep === 'cash' && (
          <div style={{background:'#6B0E1E',color:'white',fontWeight:700,fontSize:14,padding:'8px 14px',borderRadius:'8px 8px 0 0',letterSpacing:.5,textTransform:'uppercase'}}>Assets · Step {currentIdx+1} of {BS_STEPS.length}</div>
        )}
        {(currentStep === 'operating_notes') && (
          <div style={{background:'#7a1a1a',color:'white',fontWeight:700,fontSize:14,padding:'8px 14px',borderRadius:'8px 8px 0 0',letterSpacing:.5,textTransform:'uppercase'}}>Liabilities · Step {currentIdx+1} of {BS_STEPS.length}</div>
        )}

        <CustSec title="Cash & Bank Accounts" stepId="cash" open={open.cash} onToggle={()=>toggle('cash')}>
          {lbl('Glacier Bank / FBMT Balance')}
          <CustInp prefix="$" value={data.cashGlacier} onChange={v=>updateData({cashGlacier:v})} placeholder="0"/>
          <div style={{marginTop:10}}>{lbl('Other Banks / Institutions')}</div>
          {(data.cashOther||[]).map((r,i)=><div key={i} style={rowStyle}><CustInp value={r.institution} onChange={v=>setArr('cashOther',i,'institution',v)} placeholder="Bank name" style={{flex:2}}/><CustInp prefix="$" value={r.amount} onChange={v=>setArr('cashOther',i,'amount',v)} placeholder="0" style={{flex:1}}/>{remBtn('cashOther',i)}</div>)}
          {addBtn('cashOther',{institution:'',amount:''},'Add Bank')}
          <div style={{marginTop:8,fontWeight:600,color:'#6B0E1E',fontSize:13}}>Total Cash: {fmt(cashTot)}</div>
        </CustSec>

        <CustSec title="Receivables" stepId="receivables" open={open.receivables} onToggle={()=>toggle('receivables')}>
          <div style={{fontSize:12,color:'#6b7280',marginBottom:8}}>Money owed to you — custom work, hedging accounts, unpaid contracts, etc.</div>
          {(data.receivables||[]).map((r,i)=><div key={i} style={rowStyle}>
            <CustInp value={r.description} onChange={v=>setArr('receivables',i,'description',v)} placeholder="Description" style={{flex:2}}/>
            <CustInp prefix="$" value={r.amount} onChange={v=>setArr('receivables',i,'amount',v)} placeholder="0" style={{flex:1}}/>
            {remBtn('receivables',i)}
          </div>)}
          {addBtn('receivables',{description:'',amount:''},'Add Receivable')}
          <div style={{marginTop:8,fontWeight:600,color:'#6B0E1E',fontSize:13}}>Total: {fmt(recTot)}</div>
        </CustSec>

        <CustSec title="Federal Payments" stepId="fed_payments" open={open.fedPay} onToggle={()=>toggle('fedPay')}>
          <div style={{fontSize:12,color:'#6b7280',marginBottom:8}}>FSA, ARC/PLC, CRP, disaster payments, LDPs — anything owed by USDA / federal ag programs.</div>
          {(Array.isArray(data.federalPayments)?data.federalPayments:[]).map((r,i)=><div key={i} style={rowStyle}>
            <CustInp value={r.program} onChange={v=>setArr('federalPayments',i,'program',v)} placeholder="Program (e.g., ARC-CO 2024)" style={{flex:2}}/>
            <CustInp prefix="$" value={r.amount} onChange={v=>setArr('federalPayments',i,'amount',v)} placeholder="0" style={{flex:1}}/>
            {remBtn('federalPayments',i)}
          </div>)}
          {addBtn('federalPayments',{program:'',amount:''},'Add Federal Payment')}
          <div style={{marginTop:8,fontWeight:600,color:'#6B0E1E',fontSize:13}}>Total: {fmt(fedPay)}</div>
        </CustSec>

        <CustSec title="Farm Products on Hand" stepId="farm_products" open={open.farmProducts} onToggle={()=>toggle('farmProducts')}>
          {(data.farmProducts||[]).map((r,i)=><div key={i} style={{...rowStyle,flexWrap:'wrap'}}>
            <CustInp value={r.kind} onChange={v=>setArr('farmProducts',i,'kind',v)} placeholder="e.g. Wheat, Barley" style={{flex:'1 1 120px'}}/>
            <CustInp value={r.quantity} onChange={v=>setArr('farmProducts',i,'quantity',v)} placeholder="Qty" type="number" style={{flex:'1 1 60px'}}/>
            <select value={r.unit||'bu'} onChange={e=>setArr('farmProducts',i,'unit',e.target.value)} style={{border:'1px solid #d1d5db',borderRadius:6,padding:'8px 6px',fontSize:13,background:'white',outline:'none'}}>
              {['bu','ton','lbs','cwt','bale'].map(u=><option key={u}>{u}</option>)}
            </select>
            <CustInp prefix="$" value={r.pricePerUnit} onChange={v=>setArr('farmProducts',i,'pricePerUnit',v)} placeholder="Price/unit" type="number" style={{flex:'1 1 80px'}}/>
            {remBtn('farmProducts',i)}
          </div>)}
          {addBtn('farmProducts',{quantity:'',unit:'bu',kind:'',pricePerUnit:'',share:'100',contracted:false},'Add Crop')}
          <div style={{marginTop:8,fontWeight:600,color:'#6B0E1E',fontSize:13}}>Total: {fmt(farmProdTot)}</div>
        </CustSec>

        <CustSec title="Market Livestock" stepId="livestock_market" open={open.livestock} onToggle={()=>toggle('livestock')}>
          <div style={{fontSize:12,color:'#6b7280',marginBottom:8}}>Enter # head × avg weight × price (cwt / lb / head). The row total updates automatically.</div>
          {(data.livestockMarket||[]).map((r,i)=>{
            const rowVal = _mktLs(r);
            return (
              <div key={i} style={{...rowStyle,flexWrap:'wrap'}}>
                <CustInp value={r.number} onChange={v=>setArr('livestockMarket',i,'number',v)} placeholder="# head" style={{flex:'1 1 70px'}}/>
                <CustInp value={r.kind} onChange={v=>setArr('livestockMarket',i,'kind',v)} placeholder="Kind" style={{flex:'2 1 140px'}}/>
                <CustInp value={r.weightPerHd||''} onChange={v=>setArr('livestockMarket',i,'weightPerHd',v)} placeholder="lb/head" style={{flex:'1 1 70px'}}/>
                <CustInp prefix="$" value={r.pricePerUnit||''} onChange={v=>setArr('livestockMarket',i,'pricePerUnit',v)} placeholder="price" style={{flex:'1 1 80px'}}/>
                <select value={r.priceBasis||'cwt'} onChange={e=>setArr('livestockMarket',i,'priceBasis',e.target.value)}
                  style={{flex:'0 1 75px',border:'1px solid #ddd',borderRadius:6,padding:'6px 4px',fontSize:12,fontFamily:'inherit'}}>
                  <option value="head">/head</option>
                  <option value="cwt">/cwt</option>
                  <option value="lb">/lb</option>
                </select>
                <div style={{fontSize:12,color:'#6B0E1E',fontWeight:600,alignSelf:'center',whiteSpace:'nowrap'}}>{fmt(rowVal)}</div>
                {remBtn('livestockMarket',i)}
              </div>
            );
          })}
          {addBtn('livestockMarket',{number:'',kind:'',weightPerHd:'',pricePerUnit:'',priceBasis:'cwt',value:'',share:'100'},'Add Livestock')}
          <div style={{marginTop:8,fontWeight:600,color:'#6B0E1E',fontSize:13}}>Total: {fmt(lsMktTot)}</div>
        </CustSec>

        <CustSec title="Growing Crops (Input Costs)" stepId="crop_investment" open={open.cropInv} onToggle={()=>toggle('cropInv')}>
          {(data.cropInvestment||[]).map((r,i)=><div key={i} style={rowStyle}><CustInp value={r.cropType} onChange={v=>setArr('cropInvestment',i,'cropType',v)} placeholder="Crop type" style={{flex:2}}/><CustInp value={r.acres} onChange={v=>setArr('cropInvestment',i,'acres',v)} placeholder="Acres" type="number" style={{flex:1}}/><CustInp prefix="$" value={r.valuePerAcre} onChange={v=>setArr('cropInvestment',i,'valuePerAcre',v)} placeholder="$/acre" style={{flex:1}}/>{remBtn('cropInvestment',i)}</div>)}
          {addBtn('cropInvestment',{cropType:'',acres:'',valuePerAcre:''},'Add Crop')}
          <div style={{marginTop:8,fontWeight:600,color:'#6B0E1E',fontSize:13}}>Total: {fmt(cropInvTot)}</div>
        </CustSec>

        <CustSec title="Supplies & Prepaid" stepId="supplies" open={open.supplies} onToggle={()=>toggle('supplies')}>
          <div style={{fontSize:12,color:'#6b7280',marginBottom:8}}>Fuel, chemical, fertilizer, seed on hand.</div>
          {(data.supplies||[]).map((r,i)=><div key={i} style={rowStyle}>
            <CustInp value={r.description} onChange={v=>setArr('supplies',i,'description',v)} placeholder="Description" style={{flex:2}}/>
            <CustInp prefix="$" value={r.value} onChange={v=>setArr('supplies',i,'value',v)} placeholder="0" style={{flex:1}}/>
            {remBtn('supplies',i)}
          </div>)}
          {addBtn('supplies',{description:'',value:''},'Add Supply')}
          <div style={{marginTop:8,fontWeight:600,color:'#6B0E1E',fontSize:13}}>Total: {fmt(supTot)}</div>
        </CustSec>

        <CustSec title="Other Current Assets" stepId="other_current" open={open.otherCur} onToggle={()=>toggle('otherCur')}>
          <div style={{fontSize:12,color:'#6b7280',marginBottom:8}}>Anything else convertible to cash within 12 months not covered above.</div>
          {(data.otherCurrent||[]).map((r,i)=><div key={i} style={rowStyle}>
            <CustInp value={r.description} onChange={v=>setArr('otherCurrent',i,'description',v)} placeholder="Description" style={{flex:2}}/>
            <CustInp prefix="$" value={r.amount} onChange={v=>setArr('otherCurrent',i,'amount',v)} placeholder="0" style={{flex:1}}/>
            {remBtn('otherCurrent',i)}
          </div>)}
          {addBtn('otherCurrent',{description:'',amount:''},'Add Item')}
          <div style={{marginTop:8,fontWeight:600,color:'#6B0E1E',fontSize:13}}>Total: {fmt(otherCurTot)}</div>
        </CustSec>

        <CustSec title="Breeding Stock" stepId="breeding_stock" open={open.breeding} onToggle={()=>toggle('breeding')}>
          <div style={{fontSize:12,color:'#6b7280',marginBottom:8}}>Enter # head × $/head. The row total updates automatically.</div>
          {(data.breedingStock||[]).map((r,i)=>{
            const rowVal = _brLs(r);
            return (
              <div key={i} style={{...rowStyle,flexWrap:'wrap'}}>
                <CustInp value={r.number} onChange={v=>setArr('breedingStock',i,'number',v)} placeholder="# head" style={{flex:'1 1 70px'}}/>
                <CustInp value={r.kind} onChange={v=>setArr('breedingStock',i,'kind',v)} placeholder="Kind" style={{flex:'2 1 160px'}}/>
                <CustInp prefix="$" value={r.valuePerHd||''} onChange={v=>setArr('breedingStock',i,'valuePerHd',v)} placeholder="$/head" style={{flex:'1 1 100px'}}/>
                <div style={{fontSize:12,color:'#6B0E1E',fontWeight:600,alignSelf:'center',whiteSpace:'nowrap'}}>{fmt(rowVal)}</div>
                {remBtn('breedingStock',i)}
              </div>
            );
          })}
          {addBtn('breedingStock',{number:'',kind:'',valuePerHd:'',value:'',share:'100'},'Add Breeding Stock')}
          <div style={{marginTop:8,fontWeight:600,color:'#6B0E1E',fontSize:13}}>Total: {fmt(breedTot)}</div>
        </CustSec>

        <CustSec title="Real Estate" stepId="real_estate" open={open.re} onToggle={()=>toggle('re')}>
          <div style={{fontSize:12,color:'#6b7280',marginBottom:8}}>Pick how you want to value each tract — per acre, per lot, or a lump total.</div>
          {(data.realEstate||[]).map((r,i)=>{
            const basis = r.valueBasis || 'acre';
            const rowVal = _reVal(r);
            return (
              <div key={i} style={{...rowStyle,flexWrap:'wrap'}}>
                <CustInp value={r.acres} onChange={v=>setArr('realEstate',i,'acres',v)} placeholder="Acres" type="number" style={{flex:'1 1 70px'}}/>
                <CustInp value={r.description||r.reType} onChange={v=>setArr('realEstate',i,'description',v)} placeholder="Description / section" style={{flex:'2 1 140px'}}/>
                <select value={basis} onChange={e=>setArr('realEstate',i,'valueBasis',e.target.value)}
                  style={{flex:'0 1 80px',border:'1px solid #ddd',borderRadius:6,padding:'6px 4px',fontSize:12,fontFamily:'inherit'}}>
                  <option value="acre">$/acre</option>
                  <option value="lot">$/lot</option>
                  <option value="total">Lump</option>
                </select>
                <CustInp prefix="$" value={r.valuePerAcre} onChange={v=>setArr('realEstate',i,'valuePerAcre',v)}
                  placeholder={basis==='acre'?'$/acre':basis==='lot'?'$/lot':'Total $'}
                  style={{flex:'1 1 80px'}}/>
                <div style={{fontSize:12,color:'#6B0E1E',fontWeight:600,alignSelf:'center',whiteSpace:'nowrap'}}>{fmt(rowVal)}</div>
                {remBtn('realEstate',i)}
              </div>
            );
          })}
          {addBtn('realEstate',{acres:'',reType:'',description:'',valueBasis:'acre',valuePerAcre:''},'Add Tract')}
          <div style={{marginTop:8,fontWeight:600,color:'#6B0E1E',fontSize:13}}>Total: {fmt(reTot)}</div>
        </CustSec>

        <CustSec title="Contracts for Deed (owed to you)" stepId="re_contracts" open={open.reContracts} onToggle={()=>toggle('reContracts')}>
          <div style={{fontSize:12,color:'#6b7280',marginBottom:8}}>Land you're selling on contract — balance still owed to you.</div>
          {(data.reContracts||[]).map((r,i)=><div key={i} style={rowStyle}>
            <CustInp value={r.description} onChange={v=>setArr('reContracts',i,'description',v)} placeholder="Description" style={{flex:2}}/>
            <CustInp prefix="$" value={r.amount} onChange={v=>setArr('reContracts',i,'amount',v)} placeholder="0" style={{flex:1}}/>
            {remBtn('reContracts',i)}
          </div>)}
          {addBtn('reContracts',{description:'',amount:''},'Add Contract')}
          <div style={{marginTop:8,fontWeight:600,color:'#6B0E1E',fontSize:13}}>Total: {fmt(reContractsTot)}</div>
        </CustSec>

        <CustSec title="Titled Vehicles" stepId="vehicles" open={open.vehicles} onToggle={()=>toggle('vehicles')}>
          {(data.vehicles||[]).map((r,i)=><div key={i} style={rowStyle}><CustInp value={r.year} onChange={v=>setArr('vehicles',i,'year',v)} placeholder="Year" style={{width:70,flex:'none'}}/><CustInp value={r.make} onChange={v=>setArr('vehicles',i,'make',v)} placeholder="Make / Model" style={{flex:2}}/><CustInp prefix="$" value={r.value} onChange={v=>setArr('vehicles',i,'value',v)} placeholder="Value" style={{flex:1}}/>{remBtn('vehicles',i)}</div>)}
          {addBtn('vehicles',{year:'',make:'',vin:'',condition:'',value:''},'Add Vehicle')}
          <div style={{marginTop:8,fontWeight:600,color:'#6B0E1E',fontSize:13}}>Total: {fmt(vehTot)}</div>
        </CustSec>

        <CustSec title="Machinery & Equipment" stepId="machinery" open={open.machinery} onToggle={()=>toggle('machinery')}>
          {(data.machinery||[]).map((r,i)=><div key={i} style={{...rowStyle,flexWrap:'wrap'}}>
            <CustInp value={r.year} onChange={v=>setArr('machinery',i,'year',v)} placeholder="Year" style={{width:70,flex:'none'}}/>
            <CustInp value={r.make} onChange={v=>setArr('machinery',i,'make',v)} placeholder="Make / Model" style={{flex:2}}/>
            <CustInp prefix="$" value={r.value} onChange={v=>setArr('machinery',i,'value',v)} placeholder="Value" style={{flex:1}}/>
            {remBtn('machinery',i)}
          </div>)}
          {addBtn('machinery',{year:'',make:'',size:'',serial:'',condition:'',value:''},'Add Equipment')}
          <div style={{marginTop:8,fontWeight:600,color:'#6B0E1E',fontSize:13}}>Total: {fmt(machTot)}</div>
        </CustSec>

        <CustSec title="Other Assets" stepId="other_assets" open={open.otherA} onToggle={()=>toggle('otherA')}>
          {(data.otherAssets||[]).map((r,i)=><div key={i} style={rowStyle}><CustInp value={r.description} onChange={v=>setArr('otherAssets',i,'description',v)} placeholder="Description" style={{flex:2}}/><CustInp prefix="$" value={r.amount} onChange={v=>setArr('otherAssets',i,'amount',v)} placeholder="Value" style={{flex:1}}/>{remBtn('otherAssets',i)}</div>)}
          {addBtn('otherAssets',{description:'',amount:''},'Add Asset')}
          <div style={{marginTop:8,fontWeight:600,color:'#6B0E1E',fontSize:13}}>Total: {fmt(otherATot)}</div>
        </CustSec>

        <div style={{background:'#1a5c25',color:'white',fontWeight:700,padding:'10px 16px',borderRadius:6,marginBottom:16,display:'flex',justifyContent:'space-between'}}>
          <span>TOTAL ASSETS</span><span>{fmt(totalAssets)}</span>
        </div>

        {/* LIABILITIES */}
        <div style={{background:'#4a0810',color:'white',fontWeight:700,fontSize:14,padding:'8px 14px',borderRadius:'8px 8px 0 0',letterSpacing:.5,textTransform:'uppercase',marginTop:8}}>Liabilities</div>

        <CustSec title="Operating Notes & Lines of Credit" stepId="operating_notes" open={open.opNotes} onToggle={()=>toggle('opNotes')}>
          {(data.operatingNotes||[]).map((r,i)=><div key={i} style={{...rowStyle,flexWrap:'wrap'}}>
            <CustInp value={r.creditor} onChange={v=>setArr('operatingNotes',i,'creditor',v)} placeholder="Lender" style={{flex:'2 1 120px'}}/>
            <CustInp prefix="$" value={r.balance} onChange={v=>setArr('operatingNotes',i,'balance',v)} placeholder="Balance" style={{flex:'1 1 80px'}}/>
            {remBtn('operatingNotes',i)}
          </div>)}
          {addBtn('operatingNotes',{creditor:'',dueDate:'',pmt:'',balance:'',security:''},'Add Note')}
          <div style={{marginTop:8,fontWeight:600,color:'#7a1a1a',fontSize:13}}>Total: {fmt(opNotesTot)}</div>
        </CustSec>

        <CustSec title="Accounts Due (Trade Payables)" stepId="accounts_due" open={open.acctsDue} onToggle={()=>toggle('acctsDue')}>
          <div style={{fontSize:12,color:'#6b7280',marginBottom:8}}>Amounts you owe suppliers — fuel dealer, elevator, feed store, vet, etc.</div>
          {(data.accountsDue||[]).map((r,i)=><div key={i} style={rowStyle}>
            <CustInp value={r.creditor} onChange={v=>setArr('accountsDue',i,'creditor',v)} placeholder="Supplier" style={{flex:2}}/>
            <CustInp prefix="$" value={r.amount} onChange={v=>setArr('accountsDue',i,'amount',v)} placeholder="0" style={{flex:1}}/>
            {remBtn('accountsDue',i)}
          </div>)}
          {addBtn('accountsDue',{creditor:'',amount:''},'Add Account')}
          <div style={{marginTop:8,fontWeight:600,color:'#7a1a1a',fontSize:13}}>Total: {fmt(acctsDueTot)}</div>
        </CustSec>

        <CustSec title="Current-Year Real Estate Payments" stepId="re_current" open={open.reCurrent} onToggle={()=>toggle('reCurrent')}>
          <div style={{fontSize:12,color:'#6b7280',marginBottom:8}}>Annual payment on real-estate mortgages (the principal + interest coming due in the next 12 months).</div>
          {(data.reCurrent||[]).map((r,i)=><div key={i} style={rowStyle}>
            <CustInp value={r.creditor} onChange={v=>setArr('reCurrent',i,'creditor',v)} placeholder="Lender" style={{flex:2}}/>
            <CustInp prefix="$" value={r.annualPmt} onChange={v=>setArr('reCurrent',i,'annualPmt',v)} placeholder="Annual pmt" style={{flex:1}}/>
            {remBtn('reCurrent',i)}
          </div>)}
          {addBtn('reCurrent',{creditor:'',annualPmt:'',rate:''},'Add Payment')}
          <div style={{marginTop:8,fontWeight:600,color:'#7a1a1a',fontSize:13}}>Total: {fmt(reCurTot)}</div>
        </CustSec>

        <CustSec title="Other Current Liabilities" stepId="other_current_liab" open={open.otherCurLiab} onToggle={()=>toggle('otherCurLiab')}>
          <div style={{fontSize:12,color:'#6b7280',marginBottom:8}}>Anything else due within 12 months not covered above.</div>
          {(data.otherCurrentLiab||[]).map((r,i)=><div key={i} style={rowStyle}>
            <CustInp value={r.description} onChange={v=>setArr('otherCurrentLiab',i,'description',v)} placeholder="Description" style={{flex:2}}/>
            <CustInp prefix="$" value={r.amount} onChange={v=>setArr('otherCurrentLiab',i,'amount',v)} placeholder="0" style={{flex:1}}/>
            {remBtn('otherCurrentLiab',i)}
          </div>)}
          {addBtn('otherCurrentLiab',{description:'',amount:''},'Add Liability')}
          <div style={{marginTop:8,fontWeight:600,color:'#7a1a1a',fontSize:13}}>Total: {fmt(otherCurLiabTot)}</div>
        </CustSec>

        <CustSec title="Term Debt / Equipment Loans" stepId="term_debt" open={open.termDebt} onToggle={()=>toggle('termDebt')}>
          {(data.intermediatDebt||[]).map((r,i)=><div key={i} style={{...rowStyle,flexWrap:'wrap'}}>
            <CustInp value={r.creditor} onChange={v=>setArr('intermediatDebt',i,'creditor',v)} placeholder="Lender" style={{flex:'2 1 120px'}}/>
            <CustInp value={r.security} onChange={v=>setArr('intermediatDebt',i,'security',v)} placeholder="Collateral" style={{flex:'2 1 100px'}}/>
            <CustInp value={r.dueDate||''} onChange={v=>setArr('intermediatDebt',i,'dueDate',v)} placeholder="Due mm/dd" style={{flex:'1 1 90px'}}/>
            <CustInp value={r.maturityDate||''} onChange={v=>setArr('intermediatDebt',i,'maturityDate',v)} placeholder="Maturity mm/dd/yy" style={{flex:'1 1 110px'}}/>
            <CustInp prefix="Ann Pmt $" value={r.annualPmt} onChange={v=>setArr('intermediatDebt',i,'annualPmt',v)} placeholder="0" style={{flex:'1 1 80px'}}/>
            <CustInp prefix="Bal $" value={r.principal} onChange={v=>setArr('intermediatDebt',i,'principal',v)} placeholder="0" style={{flex:'1 1 80px'}}/>
            {remBtn('intermediatDebt',i)}
          </div>)}
          {addBtn('intermediatDebt',{creditor:'',security:'',dueDate:'',annualPmt:'',principal:'',rate:''},'Add Loan')}
          <div style={{marginTop:8,fontWeight:600,color:'#7a1a1a',fontSize:13}}>Annual Payments: {fmt(termTot)}</div>
        </CustSec>

        {/* Real Estate Mortgages section removed — superseded by the
            unified "Real Estate Debt" section below. Any legacy
            reMortgages data on the sheet is still preserved and carried
            through on save; it just isn't editable on the customer form
            anymore. */}

        {/* Real Estate Debt (unified) — mirror of the lender form. Accrued
            interest + principal + annual payment lets the lender see the real
            principal-reduction split on each loan. */}
        <CustSec title="Real Estate Debt (with payment & accrued interest)" stepId="re_debt" open={open.reDebt} onToggle={()=>toggle('reDebt')}>
          <div style={{fontSize:12,color:'#6b7280',marginBottom:8}}>Each mortgage: who you owe, the full balance, your annual payment, and any interest that's already accrued since the last payment.</div>
          {(data.reDebt||[]).map((r,i)=><div key={i} style={{...rowStyle,flexWrap:'wrap'}}>
            <CustInp value={r.lienHolder} onChange={v=>setArr('reDebt',i,'lienHolder',v)} placeholder="Lender" style={{flex:'2 1 160px'}}/>
            <CustInp value={r.maturityDate||''} onChange={v=>setArr('reDebt',i,'maturityDate',v)} placeholder="Maturity mm/dd/yy" style={{flex:'1 1 120px'}}/>
            <CustInp prefix="Bal $" value={r.principal} onChange={v=>setArr('reDebt',i,'principal',v)} placeholder="0" style={{flex:'1 1 110px'}}/>
            <CustInp prefix="Pmt $" value={r.annualPmt} onChange={v=>setArr('reDebt',i,'annualPmt',v)} placeholder="Annual pmt" style={{flex:'1 1 110px'}}/>
            <CustInp prefix="Int $" value={r.accruedInterest||''} onChange={v=>setArr('reDebt',i,'accruedInterest',v)} placeholder="Accrued int" style={{flex:'1 1 110px'}}/>
            {remBtn('reDebt',i)}
          </div>)}
          {addBtn('reDebt',{lienHolder:'',annualPmt:'',accruedInterest:'',principal:'',rate:'',terms:''},'Add Mortgage')}
        </CustSec>

        <CustSec title="Taxes Due & Other Liabilities" stepId="other_liabilities" open={open.otherL} onToggle={()=>toggle('otherL')}>
          <div style={{marginBottom:10}}>
            {lbl('Income Taxes Due')}
            <CustInp prefix="$" value={data.taxesDue} onChange={v=>updateData({taxesDue:v})} placeholder="0"/>
          </div>
          {(data.otherLiabilities||[]).map((r,i)=><div key={i} style={rowStyle}><CustInp value={r.description} onChange={v=>setArr('otherLiabilities',i,'description',v)} placeholder="Description" style={{flex:2}}/><CustInp prefix="$" value={r.balance} onChange={v=>setArr('otherLiabilities',i,'balance',v)} placeholder="Balance" style={{flex:1}}/>{remBtn('otherLiabilities',i)}</div>)}
          {addBtn('otherLiabilities',{description:'',balance:''},'Add Liability')}
        </CustSec>

        {/* Review & Submit — only shown on the last step */}
        {currentStep === 'submit' && (<>
          <div style={{background:'#1a5c25',color:'white',fontWeight:700,fontSize:14,padding:'10px 14px',borderRadius:'8px 8px 0 0',letterSpacing:.5,textTransform:'uppercase'}}>Review & Submit</div>
          <div style={{background:'white',border:'1px solid #e5e7eb',borderRadius:'0 0 8px 8px',padding:16,marginBottom:16}}>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:14,fontSize:14}}>
              <div style={{background:'#f0fdf4',border:'1px solid #86efac',borderRadius:8,padding:'10px 14px'}}>
                <div style={{fontSize:11,color:'#166534',textTransform:'uppercase',letterSpacing:.3}}>Total Assets</div>
                <div style={{fontSize:20,fontWeight:700,color:'#15803d'}}>{fmt(totalAssets)}</div>
              </div>
              <div style={{background:'#fef2f2',border:'1px solid #fca5a5',borderRadius:8,padding:'10px 14px'}}>
                <div style={{fontSize:11,color:'#991b1b',textTransform:'uppercase',letterSpacing:.3}}>Total Liabilities</div>
                <div style={{fontSize:20,fontWeight:700,color:'#7a1a1a'}}>{fmt(totalLiab)}</div>
              </div>
            </div>
            <div style={{marginTop:14,background:netWorth>=0?'#1a5c25':'#7a1a1a',color:'white',padding:'14px 18px',borderRadius:8,display:'flex',justifyContent:'space-between',fontSize:17,fontWeight:800}}>
              <span>NET WORTH</span><span>{fmt(netWorth)}</span>
            </div>
            <div style={{marginTop:14,background:'#f9f5f5',border:'1px solid #e5e7eb',borderRadius:8,padding:14}}>
              <div style={{fontWeight:700,fontSize:13,color:'#374151',marginBottom:4}}>Certification</div>
              <p style={{fontSize:12,color:'#555',lineHeight:1.6,margin:0}}>I certify that the information provided above is a true and accurate statement of my financial condition as of the date submitted.</p>
            </div>
          </div>
        </>)}

        {/* Running totals summary below each step */}
        <div style={{background:'white',border:'1px solid #e5e7eb',borderRadius:8,padding:'10px 14px',margin:'14px 0',display:'flex',justifyContent:'space-between',fontSize:12,color:'#6b7280'}}>
          <span>Running totals — Assets {fmt(totalAssets)}</span>
          <span>Liabilities {fmt(totalLiab)}</span>
          <span style={{fontWeight:600,color:netWorth>=0?'#15803d':'#7a1a1a'}}>Net Worth {fmt(netWorth)}</span>
        </div>

        {/* Back / Next / Submit navigation */}
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginTop:16,marginBottom:24,gap:10}}>
          <button type="button" onClick={goPrev} disabled={currentIdx === 0}
            style={{background:'white',border:'1px solid #d1d5db',color:'#374151',borderRadius:8,padding:'10px 18px',fontWeight:600,fontSize:14,cursor:currentIdx===0?'not-allowed':'pointer',opacity:currentIdx===0?.5:1,fontFamily:'inherit'}}>
            ← Back
          </button>
          <span style={{fontSize:12,color:'#6b7280'}}>
            Step {currentIdx + 1} of {BS_STEPS.length}
            {' · '}{BS_STEPS[currentIdx] ? BS_STEPS[currentIdx][1] : ''}
          </span>
          {currentStep !== 'submit' ? (
            <button type="button" onClick={goNext}
              style={{background:'#6B0E1E',color:'white',border:'none',borderRadius:8,padding:'10px 22px',fontWeight:700,fontSize:14,cursor:'pointer',fontFamily:'inherit'}}>
              Next →
            </button>
          ) : (
            <button type="button" onClick={submit} disabled={submitting}
              style={{background:'#15803d',color:'white',border:'none',borderRadius:8,padding:'10px 22px',fontWeight:700,fontSize:14,cursor:submitting?'wait':'pointer',opacity:submitting?.7:1,fontFamily:'inherit'}}>
              {submitting ? '⏳ Submitting…' : '✅ Submit / Save'}
            </button>
          )}
        </div>
              </></CustStepContext.Provider>
            </div>
          </div>
        )}

        {/* Budget tab */}
        {budgetIncluded && activeTab==='budget' && (()=>{
          const bCropTot=budgetCrops.reduce((s,r)=>s+n(r.acres)*n(r.yieldPerAcre)*n(r.price)*(n(r.share||100)/100),0);
          const bLsTot=budgetLivestock.reduce((s,r)=>s+n(r.head)*n(r.lbs)*n(r.price),0);
          const bMiscTot=budgetMisc.reduce((s,r)=>s+n(r.amount),0);
          const bTotalInc=bCropTot+bLsTot+bMiscTot;
          const bTotalExp=budgetExpenses.reduce((s,r)=>s+n(r.amount),0);
          // Derive debt service from the balance-sheet side the customer is
          // seeing (intermediate term debt + unified RE debt + legacy RE
          // current payments). This is what wasn't "pulling over" before —
          // the budget tab was ignoring these rows, so the net was off by
          // the annual payments.
          const _dbg = [
            ...((data.intermediatDebt||[]).filter(r => r.creditor && n(r.annualPmt) > 0)
              .map(r => ({ creditor: r.creditor, annualPmt: n(r.annualPmt), type: 'Term debt' }))),
            ...((data.reCurrent||[]).filter(r => r.creditor && n(r.annualPmt) > 0)
              .map(r => ({ creditor: r.creditor, annualPmt: n(r.annualPmt), type: 'RE current' }))),
            ...((data.reDebt||[]).filter(r => (r.lienHolder || r.creditor) && n(r.annualPmt) > 0)
              .map(r => ({ creditor: r.lienHolder || r.creditor, annualPmt: n(r.annualPmt), type: 'RE mortgage' }))),
          ];
          const bDebtTot = _dbg.reduce((s,r) => s + n(r.annualPmt), 0);
          const bNet=bTotalInc-bTotalExp-bDebtTot;
          const fmt2=v=>'$'+(Number(v||0).toLocaleString('en-US',{maximumFractionDigits:0}));
          const inpS={border:'1px solid #d1d5db',borderRadius:6,padding:'7px 10px',fontSize:13,fontFamily:'inherit',outline:'none',boxSizing:'border-box',width:'100%'};
          return(<>
            <div style={{display:'grid',gridTemplateColumns: bDebtTot>0?'repeat(4,1fr)':'repeat(3,1fr)',gap:10,marginBottom:16}}>
              {[
                ['Income',bTotalInc,'#1a5c25'],
                ['Expenses',bTotalExp,'#7a1a1a'],
                ...(bDebtTot>0 ? [['Debt Service',bDebtTot,'#7a1a1a']] : []),
                [bNet>=0?'Net Income':'Net Loss',Math.abs(bNet),bNet>=0?'#1a5c25':'#7a1a1a'],
              ].map(([l,v,c])=>(
                <div key={l} style={{background:'white',border:'1px solid #e5e7eb',borderRadius:8,padding:'10px 12px',textAlign:'center'}}>
                  <div style={{fontSize:11,color:'#888',textTransform:'uppercase',letterSpacing:.3,marginBottom:3}}>{l}</div>
                  <div style={{fontSize:17,fontWeight:700,color:c}}>{fmt2(v)}</div>
                </div>
              ))}
            </div>
            {/* Crops */}
            <div style={{background:'#1a5c25',color:'white',fontWeight:700,fontSize:13,padding:'8px 14px',borderRadius:'8px 8px 0 0',textTransform:'uppercase',letterSpacing:.5}}>🌱 Crop Income</div>
            <div style={{background:'white',border:'1px solid #e5e7eb',borderRadius:'0 0 8px 8px',padding:14,marginBottom:12}}>
              <div style={{display:'grid',gridTemplateColumns:'70px 1fr 70px 55px 75px 55px auto',gap:4,fontSize:11,color:'#888',marginBottom:4}}>
                {['Acres','Crop','Yld/Ac','Unit','Price','Share',''].map(h=><div key={h}>{h}</div>)}
              </div>
              {budgetCrops.map((r,i)=>(
                <div key={r.id||i} style={{display:'grid',gridTemplateColumns:'70px 1fr 70px 55px 75px 55px auto',gap:4,marginBottom:5,alignItems:'center'}}>
                  <input style={inpS} value={r.acres} onChange={e=>{const c=budgetCrops.map((x,j)=>j===i?{...x,acres:e.target.value.replace(/[^0-9.]/g,'')}:x);budSave(c,budgetLivestock,budgetMisc,budgetExpenses);}} placeholder="0"/>
                  <input style={inpS} value={r.crop} onChange={e=>{const c=budgetCrops.map((x,j)=>j===i?{...x,crop:e.target.value}:x);budSave(c,budgetLivestock,budgetMisc,budgetExpenses);}} placeholder="Crop"/>
                  <input style={inpS} value={r.yieldPerAcre} onChange={e=>{const c=budgetCrops.map((x,j)=>j===i?{...x,yieldPerAcre:e.target.value.replace(/[^0-9.]/g,'')}:x);budSave(c,budgetLivestock,budgetMisc,budgetExpenses);}} placeholder="0"/>
                  <select style={{...inpS,padding:'7px 3px'}} value={r.unit||'bu'} onChange={e=>{const c=budgetCrops.map((x,j)=>j===i?{...x,unit:e.target.value}:x);budSave(c,budgetLivestock,budgetMisc,budgetExpenses);}}>{['bu','ton','lbs','cwt','bale'].map(u=><option key={u}>{u}</option>)}</select>
                  <input style={inpS} value={r.price} onChange={e=>{const c=budgetCrops.map((x,j)=>j===i?{...x,price:e.target.value.replace(/[^0-9.]/g,'')}:x);budSave(c,budgetLivestock,budgetMisc,budgetExpenses);}} placeholder="0.00"/>
                  <input style={inpS} value={r.share??'100'} onChange={e=>{const c=budgetCrops.map((x,j)=>j===i?{...x,share:e.target.value.replace(/[^0-9.]/g,'')}:x);budSave(c,budgetLivestock,budgetMisc,budgetExpenses);}} placeholder="100"/>
                  <button onClick={()=>{const c=budgetCrops.filter((_,j)=>j!==i);budSave(c,budgetLivestock,budgetMisc,budgetExpenses);}} style={{background:'#fee2e2',color:'#b91c1c',border:'none',borderRadius:4,padding:'4px 7px',cursor:'pointer',fontSize:13}}>×</button>
                </div>
              ))}
              <button onClick={()=>{const c=[...budgetCrops,{id:uid(),acres:'',crop:'',yieldPerAcre:'',unit:'bu',price:'',share:'100'}];budSave(c,budgetLivestock,budgetMisc,budgetExpenses);}} style={{background:'#e8f5ea',color:'#1a5c25',border:'1.5px dashed #1a5c25',borderRadius:5,padding:'4px 12px',cursor:'pointer',fontSize:12,fontWeight:600,marginTop:4}}>+ Add Crop</button>
            </div>
            {/* Livestock + Misc */}
            <div style={{background:'#1a5c25',color:'white',fontWeight:700,fontSize:13,padding:'8px 14px',borderRadius:'8px 8px 0 0',textTransform:'uppercase',letterSpacing:.5}}>🐄 Livestock & Misc Income</div>
            <div style={{background:'white',border:'1px solid #e5e7eb',borderRadius:'0 0 8px 8px',padding:14,marginBottom:12}}>
              {budgetLivestock.map((r,i)=>(
                <div key={r.id||i} style={{display:'flex',gap:6,marginBottom:5,alignItems:'center'}}>
                  <input style={{...inpS,width:65,flex:'none'}} value={r.head} onChange={e=>{const l=budgetLivestock.map((x,j)=>j===i?{...x,head:e.target.value.replace(/[^0-9.]/g,'')}:x);budSave(budgetCrops,l,budgetMisc,budgetExpenses);}} placeholder="Head"/>
                  <input style={{...inpS,flex:2}} value={r.type} onChange={e=>{const l=budgetLivestock.map((x,j)=>j===i?{...x,type:e.target.value}:x);budSave(budgetCrops,l,budgetMisc,budgetExpenses);}} placeholder="Type"/>
                  <input style={{...inpS,width:70,flex:'none'}} value={r.lbs} onChange={e=>{const l=budgetLivestock.map((x,j)=>j===i?{...x,lbs:e.target.value.replace(/[^0-9.]/g,'')}:x);budSave(budgetCrops,l,budgetMisc,budgetExpenses);}} placeholder="Lbs"/>
                  <input style={{...inpS,width:80,flex:'none'}} value={r.price} onChange={e=>{const l=budgetLivestock.map((x,j)=>j===i?{...x,price:e.target.value.replace(/[^0-9.]/g,'')}:x);budSave(budgetCrops,l,budgetMisc,budgetExpenses);}} placeholder="$/lb"/>
                  <button onClick={()=>{const l=budgetLivestock.filter((_,j)=>j!==i);budSave(budgetCrops,l,budgetMisc,budgetExpenses);}} style={{background:'#fee2e2',color:'#b91c1c',border:'none',borderRadius:4,padding:'4px 7px',cursor:'pointer',fontSize:13}}>×</button>
                </div>
              ))}
              <button onClick={()=>{const l=[...budgetLivestock,{id:uid(),head:'',type:'',lbs:'',price:''}];budSave(budgetCrops,l,budgetMisc,budgetExpenses);}} style={{background:'#e8f5ea',color:'#1a5c25',border:'1.5px dashed #1a5c25',borderRadius:5,padding:'4px 12px',cursor:'pointer',fontSize:12,fontWeight:600,marginBottom:10}}>+ Add Livestock</button>
              {budgetMisc.map((r,i)=>(
                <div key={r.id||i} style={{display:'flex',gap:6,marginBottom:5,alignItems:'center'}}>
                  <input style={{...inpS,flex:2}} value={r.description} onChange={e=>{const m=budgetMisc.map((x,j)=>j===i?{...x,description:e.target.value}:x);budSave(budgetCrops,budgetLivestock,m,budgetExpenses);}} placeholder="Description"/>
                  <input style={{...inpS,flex:1}} value={r.amount} onChange={e=>{const m=budgetMisc.map((x,j)=>j===i?{...x,amount:e.target.value.replace(/[^0-9.]/g,'')}:x);budSave(budgetCrops,budgetLivestock,m,budgetExpenses);}} placeholder="$0"/>
                  <button onClick={()=>{const m=budgetMisc.filter((_,j)=>j!==i);budSave(budgetCrops,budgetLivestock,m,budgetExpenses);}} style={{background:'#fee2e2',color:'#b91c1c',border:'none',borderRadius:4,padding:'4px 7px',cursor:'pointer',fontSize:13}}>×</button>
                </div>
              ))}
              <button onClick={()=>{const m=[...budgetMisc,{id:uid(),description:'',amount:''}];budSave(budgetCrops,budgetLivestock,m,budgetExpenses);}} style={{background:'#e8f5ea',color:'#1a5c25',border:'1.5px dashed #1a5c25',borderRadius:5,padding:'4px 12px',cursor:'pointer',fontSize:12,fontWeight:600}}>+ Add Income</button>
            </div>
            {/* Expenses */}
            <div style={{background:'#7a1a1a',color:'white',fontWeight:700,fontSize:13,padding:'8px 14px',borderRadius:'8px 8px 0 0',textTransform:'uppercase',letterSpacing:.5}}>💰 Expenses</div>
            <div style={{background:'white',border:'1px solid #e5e7eb',borderRadius:'0 0 8px 8px',padding:14,marginBottom:16}}>
              <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:10}}>
                {expenseList.filter(e=>!budgetExpenses.some(x=>x.description===e.name)).map(e=>(
                  <button key={e.id} onClick={()=>{const ne=[...budgetExpenses,{id:uid(),description:e.name,amount:''}];budSave(budgetCrops,budgetLivestock,budgetMisc,ne);}} style={{background:'#f5e8ea',color:'#6B0E1E',border:'1px solid #e0b0b8',borderRadius:20,padding:'4px 12px',cursor:'pointer',fontSize:12}}>{e.name}</button>
                ))}
              </div>
              <div style={{display:'flex',gap:8,marginBottom:10}}>
                <input type="text" value={customExpense} onChange={e=>setCustomExpense(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&customExpense.trim()){const ne=[...budgetExpenses,{id:uid(),description:customExpense.trim(),amount:''}];budSave(budgetCrops,budgetLivestock,budgetMisc,ne);setCustomExpense('');}}} placeholder="Custom expense..." style={{...inpS,flex:1}}/>
                <button onClick={()=>{if(customExpense.trim()){const ne=[...budgetExpenses,{id:uid(),description:customExpense.trim(),amount:''}];budSave(budgetCrops,budgetLivestock,budgetMisc,ne);setCustomExpense('');}}} style={{background:'#6B0E1E',color:'white',border:'none',borderRadius:6,padding:'7px 14px',cursor:'pointer',fontWeight:600,fontSize:13,whiteSpace:'nowrap'}}>+ Add</button>
              </div>
              {budgetExpenses.map((r,i)=>(
                <div key={r.id||i} style={{display:'flex',gap:8,marginBottom:6,alignItems:'center'}}>
                  <div style={{flex:2,fontSize:14,color:'#374151',fontWeight:500}}>{r.description}</div>
                  <input style={{...inpS,flex:1,textAlign:'right'}} value={r.amount} onChange={e=>{const ne=budgetExpenses.map((x,j)=>j===i?{...x,amount:e.target.value.replace(/[^0-9.]/g,'')}:x);budSave(budgetCrops,budgetLivestock,budgetMisc,ne);}} placeholder="$0"/>
                  <button onClick={()=>{const ne=budgetExpenses.filter((_,j)=>j!==i);budSave(budgetCrops,budgetLivestock,budgetMisc,ne);}} style={{background:'#fee2e2',color:'#b91c1c',border:'none',borderRadius:4,padding:'4px 8px',cursor:'pointer',fontSize:14}}>×</button>
                </div>
              ))}
            </div>
            {/* Debt Service — derived from the balance-sheet debt rows.
                Read-only: these are the customer's scheduled loan payments
                already on file at the bank. */}
            {_dbg.length > 0 && (<>
              <div style={{background:'#7a1a1a',color:'white',fontWeight:700,fontSize:13,padding:'8px 14px',borderRadius:'8px 8px 0 0',textTransform:'uppercase',letterSpacing:.5}}>🏦 Debt Service (from your loans)</div>
              <div style={{background:'white',border:'1px solid #e5e7eb',borderRadius:'0 0 8px 8px',padding:14,marginBottom:16}}>
                {_dbg.map((r,i) => (
                  <div key={i} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'6px 0',borderBottom:'1px solid #f3f4f6',fontSize:13}}>
                    <div>
                      <span style={{fontWeight:600}}>{r.creditor}</span>
                      <span style={{color:'#888',marginLeft:6,fontSize:11}}>· {r.type}</span>
                    </div>
                    <div style={{fontWeight:700,color:'#7a1a1a'}}>{fmt2(r.annualPmt)}</div>
                  </div>
                ))}
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',paddingTop:8,marginTop:4,borderTop:'2px solid #e5e7eb',fontWeight:700,color:'#7a1a1a',fontSize:14}}>
                  <span>TOTAL DEBT SERVICE</span>
                  <span>{fmt2(bDebtTot)}</span>
                </div>
                <div style={{fontSize:11,color:'#6b7280',marginTop:8,fontStyle:'italic'}}>
                  These come from your loans on file with the bank. Change the Term Debt or Real Estate Mortgage sections on the Balance Sheet tab to adjust.
                </div>
              </div>
            </>)}
            <div style={{background:bNet>=0?'#1a5c25':'#7a1a1a',color:'white',fontWeight:800,padding:'12px 16px',borderRadius:6,marginBottom:16,display:'flex',justifyContent:'space-between',fontSize:15}}>
              <span>{bNet>=0?'PROJECTED NET INCOME':'PROJECTED NET LOSS'}</span><span>{fmt2(Math.abs(bNet))}</span>
            </div>
          </>);
        })()}

        {/* Only render the legacy global Submit button when NOT in the
            step-wizard view (i.e. budget tab for combined shares). The BS
            step wizard provides its own Submit on the final step. */}
        {budgetIncluded && activeTab === 'budget' && (
          <button onClick={submit} disabled={submitting} style={{width:'100%',background:'#6B0E1E',color:'white',border:'none',borderRadius:10,padding:16,fontWeight:700,fontSize:17,cursor:submitting?'wait':'pointer',opacity:submitting?.7:1,boxShadow:'0 4px 16px rgba(107,14,30,.3)',fontFamily:'inherit'}}>
            {submitting?'⏳ Submitting…':'✅ Submit / Save'}
          </button>
        )}
        <div style={{textAlign:'center',fontSize:11,color:'#9ca3af',marginTop:10}}>Sent securely to First Bank of Montana · Your draft saves automatically</div>
      </div>
    </div>
  );
}


// ── Customer Budget Form ──────────────────────────────────────────────────────
function CustomerBudgetForm({shareId}) {
  const [stage,setStage]=React.useState('pin');
  const [pin,setPin]=React.useState(''); const [pinErr,setPinErr]=React.useState('');
  const [shareRow,setShareRow]=React.useState(null);
  const [clientName,setClientName]=React.useState('');
  const [crops,setCrops]=React.useState([{id:1,acres:'',crop:'',yieldPerAcre:'',unit:'bu',price:'',share:'100',contracted:false}]);
  const [livestock,setLivestock]=React.useState([{id:1,head:'',type:'',lbs:'',price:''}]);
  const [misc,setMisc]=React.useState([{id:1,description:'Government Payments',amount:''}]);
  const [expenses,setExpenses]=React.useState([]);
  const [expenseList,setExpenseList]=React.useState(()=>loadExpenseList());
  const [customExpense,setCustomExpense]=React.useState('');
  const [saving,setSaving]=React.useState(false);
  const [saveError,setSaveError]=React.useState('');
  const [submitting,setSubmitting]=React.useState(false);
  const saveTimer=React.useRef(null);

  const budgetIncluded = !!(shareRow?.original_data?.budgetIncluded);
  const n=v=>Number((v||'').toString().replace(/[^0-9.-]/g,''))||0;
  const uid=()=>Math.random().toString(36).slice(2,8);
  const fmt=v=>'$'+(Number(v||0).toLocaleString('en-US',{maximumFractionDigits:0}));

  const verifyPin=async()=>{
    setPinErr('');
    try{
      // Narrow select + limit=1 to avoid 57014 statement_timeout on big rows.
      const res=await openCustomerShare('budget',shareId,pin);
      if(res.state==='expired'){setStage('expired');return;}
      if(res.state==='reviewed'){setStage('reviewed');return;}
      const row=res.row;
      setShareRow(row);setClientName(row.client_name||'');
      if(row.customer_draft){
        const d=row.customer_draft;
        if(d.budgetCrops)setCrops(d.budgetCrops);
        if(d.budgetLivestock)setLivestock(d.budgetLivestock);
        if(d.budgetMisc)setMisc(d.budgetMisc);
        if(d.budgetExpenses)setExpenses(d.budgetExpenses);
      }
      setStage('form');
    }catch(e){setPinErr(custErrText(e));}
  };

  const saveDraft=React.useCallback(async(c,l,m,e)=>{
    if(!shareRow)return;
    setSaving(true);
    try{await patchCustomerShare('budget_shares',shareId,{customer_draft:{budgetCrops:c,budgetLivestock:l,budgetMisc:m,budgetExpenses:e}});setSaveError('');}catch(err){setSaveError('Not saved: '+(err.message||err));}
    setSaving(false);
  },[shareRow,shareId]);

  const schedSave=(c,l,m,e)=>{clearTimeout(saveTimer.current);saveTimer.current=setTimeout(()=>saveDraft(c,l,m,e),1500);};

  const updCrop=(i,f,v)=>{const nc=crops.map((r,j)=>j===i?{...r,[f]:v}:r);setCrops(nc);schedSave(nc,livestock,misc,expenses);};
  const updLS=(i,f,v)=>{const nl=livestock.map((r,j)=>j===i?{...r,[f]:v}:r);setLivestock(nl);schedSave(crops,nl,misc,expenses);};
  const updMisc=(i,f,v)=>{const nm=misc.map((r,j)=>j===i?{...r,[f]:v}:r);setMisc(nm);schedSave(crops,livestock,nm,expenses);};
  const updExp=(i,f,v)=>{const ne=expenses.map((r,j)=>j===i?{...r,[f]:v}:r);setExpenses(ne);schedSave(crops,livestock,misc,ne);};

  const addExpenseFromList=(name)=>{
    if(!name||expenses.some(e=>e.description===name))return;
    const ne=[...expenses,{id:uid(),description:name,amount:''}];
    setExpenses(ne);schedSave(crops,livestock,misc,ne);
  };
  const addCustomExpense=()=>{
    if(!customExpense.trim())return;
    const ne=[...expenses,{id:uid(),description:customExpense.trim(),amount:''}];
    setExpenses(ne);setCustomExpense('');schedSave(crops,livestock,misc,ne);
  };
  const remExp=(i)=>{const ne=expenses.filter((_,j)=>j!==i);setExpenses(ne);schedSave(crops,livestock,misc,ne);};

  const cropTot=crops.reduce((s,r)=>s+n(r.acres)*n(r.yieldPerAcre)*n(r.price)*(n(r.share||100)/100),0);
  const lsTot=livestock.reduce((s,r)=>s+n(r.head)*n(r.lbs)*n(r.price),0);
  const miscTot=misc.reduce((s,r)=>s+n(r.amount),0);
  const totalIncome=cropTot+lsTot+miscTot;
  const totalExpenses=expenses.reduce((s,r)=>s+n(r.amount),0);
  // Scheduled debt service snapshot from the lender (budget-only shares now
  // carry this so the customer sees the same cashflow the banker does).
  const debtService = Array.isArray(shareRow?.original_data?.debtService)
    ? shareRow.original_data.debtService
    : [];
  const debtTot = debtService.reduce((s,r)=>s+n(r.annualPmt),0);
  const net=totalIncome-totalExpenses-debtTot;

  // Confirm-before-send dialog, mirroring the balance-sheet form so
  // customers can't hit Submit accidentally on an unfinished budget.
  const [showSubmitDialog,setShowSubmitDialog]=React.useState(false);
  const budgetIssues=()=>{
    const issues=[];
    const anyRow=(arr,keys)=>Array.isArray(arr)&&arr.some(r=>keys.some(k=>(r?.[k]??'')!==''));
    if(!anyRow(crops,['crop','acres','price'])) issues.push('Crop Income');
    if(!anyRow(livestock,['type','head','price'])&&!anyRow(misc,['description','amount'])) issues.push('Livestock / Misc Income');
    if(!anyRow(expenses,['description','amount'])) issues.push('Operating Expenses');
    return issues;
  };
  const saveDraftOnly=async()=>{
    setSubmitting(true);
    try{
      await patchCustomerShare('budget_shares',shareId,{customer_draft:{budgetCrops:crops,budgetLivestock:livestock,budgetMisc:misc,budgetExpenses:expenses}});
      setSaveError('');
      setShowSubmitDialog(false);
      alert('Draft saved. You can come back anytime using this link + your PIN.');
    }catch(e){alert('Your draft was NOT saved: '+e.message+'\n\n'+CUST_SAVE_FAIL_HINT);}
    setSubmitting(false);
  };
  const finalSubmit=async()=>{
    setSubmitting(true);
    try{
      clearTimeout(saveTimer.current);
      await patchCustomerShare('budget_shares',shareId,{customer_draft:{budgetCrops:crops,budgetLivestock:livestock,budgetMisc:misc,budgetExpenses:expenses},status:'submitted',submitted_at:new Date().toISOString()});
      await notifySubmission('budget',shareRow?.client_name||'',shareId,shareRow?.lender_email||'');
      setShowSubmitDialog(false);
      setStage('done');
    }catch(e){alert('Your budget was NOT submitted: '+e.message+'\n\n'+CUST_SAVE_FAIL_HINT);}
    setSubmitting(false);
  };
  const submit=()=>setShowSubmitDialog(true);

  const pageStyle={fontFamily:"'Source Sans 3',system-ui,sans-serif",minHeight:'100vh',background:'#f9f5f5'};
  const cardStyle={background:'white',borderRadius:12,padding:32,maxWidth:600,margin:'0 auto'};

  if(stage==='expired')return <div style={{...pageStyle,display:'flex',alignItems:'center',justifyContent:'center',padding:24}}><div style={{...cardStyle,textAlign:'center'}}><div style={{fontSize:48,marginBottom:12}}>⏰</div><div style={{fontWeight:700,fontSize:18,color:'#991b1b',marginBottom:8}}>Link Expired</div><p style={{color:'#6b7280',fontSize:14}}>This budget link has expired. Please contact your lender.</p></div></div>;
  if(stage==='reviewed')return <div style={{...pageStyle,display:'flex',alignItems:'center',justifyContent:'center',padding:24}}><div style={{...cardStyle,textAlign:'center'}}><div style={{fontSize:48,marginBottom:12}}>✅</div><div style={{fontWeight:700,fontSize:18,color:'#15803d',marginBottom:8}}>Already Submitted</div><p style={{color:'#6b7280',fontSize:14}}>Your budget has been received. Thank you!</p></div></div>;
  if(stage==='done')return <div style={{...pageStyle,display:'flex',alignItems:'center',justifyContent:'center',padding:24}}><div style={{...cardStyle,textAlign:'center'}}><div style={{fontSize:56,marginBottom:12}}>✅</div><div style={{fontWeight:800,fontSize:22,color:'#15803d',marginBottom:8}}>Budget Submitted!</div><p style={{color:'#6b7280',fontSize:14,lineHeight:1.6}}>Your budget has been sent to First Bank of Montana.</p></div></div>;

  if(stage==='pin')return(
    <div style={{...pageStyle,display:'flex',alignItems:'center',justifyContent:'center',padding:24}}>
      <div style={cardStyle}>
        <div style={{textAlign:'center',marginBottom:28}}>
          <div style={{fontSize:32,marginBottom:8}}>🌾</div>
          <div style={{fontFamily:"'Playfair Display',serif",fontWeight:700,fontSize:20,color:'#6B0E1E'}}>First Bank of Montana</div>
          <div style={{fontSize:13,color:'#888',marginTop:4}}>Agricultural Budget Form</div>
        </div>
        <p style={{fontSize:14,color:'#555',marginBottom:20,lineHeight:1.6}}>Your lender has sent you a budget form to fill out. Enter your 6-digit PIN to get started.</p>
        <label style={{fontSize:12,fontWeight:600,color:'#374151',display:'block',marginBottom:6}}>ENTER YOUR 6-DIGIT PIN</label>
        <input type="tel" inputMode="numeric" maxLength={6} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,''))} onKeyDown={e=>e.key==='Enter'&&verifyPin()} placeholder="000000" style={{width:'100%',border:`1.5px solid ${pinErr?'#fca5a5':'#d1d5db'}`,borderRadius:8,padding:'12px 16px',fontSize:24,fontFamily:'monospace',textAlign:'center',letterSpacing:8,outline:'none',boxSizing:'border-box',marginBottom:pinErr?8:16}}/>
        {pinErr&&<div style={{color:'#991b1b',fontSize:13,marginBottom:14,padding:'8px 12px',background:'#fef2f2',borderRadius:6,border:'1px solid #fca5a5'}}>{pinErr}</div>}
        <button onClick={verifyPin} style={{width:'100%',background:'#6B0E1E',color:'white',border:'none',borderRadius:8,padding:12,fontWeight:700,fontSize:16,cursor:'pointer',fontFamily:'inherit'}}>Open My Budget →</button>
      </div>
    </div>
  );

  const inpStyle={border:'1px solid #d1d5db',borderRadius:6,padding:'7px 10px',fontSize:13,width:'100%',fontFamily:'inherit',outline:'none',boxSizing:'border-box'};
  const secHead=(color,title)=><div style={{background:color,color:'white',fontWeight:700,fontSize:14,padding:'8px 14px',borderRadius:'8px 8px 0 0',letterSpacing:.5,textTransform:'uppercase',marginBottom:0}}>{title}</div>;
  const secBody=(children)=><div style={{background:'white',border:'1px solid #e5e7eb',borderRadius:'0 0 8px 8px',padding:16,marginBottom:16}}>{children}</div>;

  return(
    <div style={pageStyle}>
      {/* Submit-confirm dialog — same pattern as the balance-sheet form so
          customers can't fire off an unfinished budget by accident. */}
      {showSubmitDialog && (() => {
        const issues = budgetIssues();
        return (
          <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,.55)',zIndex:200,display:'flex',alignItems:'center',justifyContent:'center',padding:16}}>
            <div style={{background:'white',borderRadius:12,maxWidth:520,width:'100%',padding:24,boxShadow:'0 10px 50px rgba(0,0,0,.25)'}}>
              <div style={{fontSize:20,fontWeight:800,color:'#1a1a1a',marginBottom:6}}>Ready to send this back?</div>
              <div style={{fontSize:13,color:'#6b7280',marginBottom:16,lineHeight:1.5}}>
                You can save your work as a draft and come back later, or submit the final budget to your lender now.
              </div>
              {issues.length > 0 && (
                <div style={{background:'#fef3c7',border:'1px solid #fcd34d',borderRadius:8,padding:'12px 14px',marginBottom:16}}>
                  <div style={{fontSize:13,fontWeight:700,color:'#92400e',marginBottom:6}}>⚠ Some sections look empty:</div>
                  <ul style={{margin:0,paddingLeft:18,fontSize:13,color:'#78350f',lineHeight:1.6}}>
                    {issues.map((s,i)=><li key={i}>{s}</li>)}
                  </ul>
                  <div style={{fontSize:12,color:'#78350f',marginTop:8,fontStyle:'italic'}}>
                    That's fine if you don't have anything for those — but if you meant to fill them in, go back first.
                  </div>
                </div>
              )}
              <div style={{display:'flex',flexDirection:'column',gap:10}}>
                <button type="button" onClick={finalSubmit} disabled={submitting}
                  style={{background:'#15803d',color:'white',border:'none',borderRadius:8,padding:'12px 18px',fontWeight:700,fontSize:15,cursor:submitting?'wait':'pointer',opacity:submitting?.7:1,fontFamily:'inherit'}}>
                  {submitting ? '⏳ Submitting…' : '✅ Submit Budget'}
                </button>
                <button type="button" onClick={saveDraftOnly} disabled={submitting}
                  style={{background:'white',color:'#374151',border:'1.5px solid #d1d5db',borderRadius:8,padding:'12px 18px',fontWeight:600,fontSize:14,cursor:submitting?'wait':'pointer',opacity:submitting?.7:1,fontFamily:'inherit'}}>
                  💾 Save and Finish Later
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      <div style={{background:'#6B0E1E',padding:'12px 20px',display:'flex',justifyContent:'space-between',alignItems:'center',position:'sticky',top:0,zIndex:99,boxShadow:'0 2px 8px rgba(0,0,0,.3)'}}>
        <div style={{display:'flex',alignItems:'center',gap:10}}>
          <span style={{fontSize:20}}>🌾</span>
          <div><div style={{color:'white',fontWeight:700,fontSize:15}}>First Bank of Montana</div><div style={{color:'rgba(255,255,255,.6)',fontSize:11}}>{clientName} — Budget</div></div>
        </div>
        <div style={{display:'flex',alignItems:'center',gap:8}}>
          {saving&&<span style={{color:'rgba(255,255,255,.6)',fontSize:12}}>Saving...</span>}
          {!saving&&saveError&&<span title={saveError} style={{color:'#fff',background:'#b91c1c',borderRadius:4,padding:'2px 8px',fontSize:12,fontWeight:700}}>⚠ Not saved</span>}
          <button onClick={()=>saveDraft(crops,livestock,misc,expenses)} style={{background:'rgba(255,255,255,.15)',color:'white',border:'1px solid rgba(255,255,255,.3)',borderRadius:5,padding:'6px 14px',cursor:'pointer',fontSize:12,fontWeight:600}}>💾 Save Draft</button>
        </div>
      </div>
      <div style={{maxWidth:700,margin:'0 auto',padding:'20px 16px 80px'}}>
        {/* Running totals */}
        <div style={{display:'grid',gridTemplateColumns: debtTot>0?'repeat(4,1fr)':'repeat(3,1fr)',gap:10,marginBottom:20}}>
          {[
            ['Total Income',totalIncome,'#1a5c25'],
            ['Total Expenses',totalExpenses,'#7a1a1a'],
            ...(debtTot>0 ? [['Debt Service',debtTot,'#7a1a1a']] : []),
            [net>=0?'Net Income':'Net Loss',Math.abs(net),net>=0?'#1a5c25':'#7a1a1a'],
          ].map(([l,v,c])=>(
            <div key={l} style={{background:'white',border:'1px solid #e5e7eb',borderRadius:8,padding:'12px 14px',textAlign:'center'}}>
              <div style={{fontSize:11,color:'#888',textTransform:'uppercase',letterSpacing:.3,marginBottom:4}}>{l}</div>
              <div style={{fontSize:18,fontWeight:700,color:c}}>{fmt(v)}</div>
            </div>
          ))}
        </div>

        {/* INCOME */}
        {secHead('#1a5c25','🌱 Income')}
        {secBody(<>
          <div style={{fontWeight:600,fontSize:13,color:'#374151',marginBottom:8}}>Crop Income</div>
          <div style={{display:'grid',gridTemplateColumns:'80px 1fr 80px 60px 80px 60px auto',gap:4,fontSize:11,color:'#888',marginBottom:4,padding:'0 4px'}}>
            {['Acres','Crop','Yield/Ac','Unit','Price','Share%',''].map(h=><div key={h}>{h}</div>)}
          </div>
          {crops.map((r,i)=>(
            <div key={r.id||i} style={{display:'grid',gridTemplateColumns:'80px 1fr 80px 60px 80px 60px auto',gap:4,marginBottom:6,alignItems:'center'}}>
              <input style={inpStyle} type="text" value={r.acres} onChange={e=>updCrop(i,'acres',e.target.value.replace(/[^0-9.]/g,''))} placeholder="0"/>
              <input style={inpStyle} type="text" value={r.crop} onChange={e=>updCrop(i,'crop',e.target.value)} placeholder="Crop"/>
              <input style={inpStyle} type="text" value={r.yieldPerAcre} onChange={e=>updCrop(i,'yieldPerAcre',e.target.value.replace(/[^0-9.]/g,''))} placeholder="0"/>
              <select style={{...inpStyle,padding:'7px 4px'}} value={r.unit||'bu'} onChange={e=>updCrop(i,'unit',e.target.value)}>{['bu','ton','lbs','cwt','bale'].map(u=><option key={u}>{u}</option>)}</select>
              <input style={inpStyle} type="text" value={r.price} onChange={e=>updCrop(i,'price',e.target.value.replace(/[^0-9.]/g,''))} placeholder="0.00"/>
              <input style={inpStyle} type="text" value={r.share??'100'} onChange={e=>updCrop(i,'share',e.target.value.replace(/[^0-9.]/g,''))} placeholder="100"/>
              <button onClick={()=>{const nc=crops.filter((_,j)=>j!==i);setCrops(nc);schedSave(nc,livestock,misc,expenses);}} style={{background:'#fee2e2',color:'#b91c1c',border:'none',borderRadius:4,padding:'4px 8px',cursor:'pointer',fontSize:14}}>×</button>
            </div>
          ))}
          <button onClick={()=>{const nc=[...crops,{id:uid(),acres:'',crop:'',yieldPerAcre:'',unit:'bu',price:'',share:'100',contracted:false}];setCrops(nc);schedSave(nc,livestock,misc,expenses);}} style={{marginTop:4,background:'#e8f5ea',color:'#1a5c25',border:'1.5px dashed #1a5c25',borderRadius:5,padding:'4px 12px',cursor:'pointer',fontSize:12,fontWeight:600}}>+ Add Crop</button>
          <div style={{fontWeight:600,color:'#1a5c25',fontSize:13,marginTop:8}}>Crop Subtotal: {fmt(cropTot)}</div>

          <div style={{fontWeight:600,fontSize:13,color:'#374151',margin:'16px 0 8px'}}>Livestock Income</div>
          {livestock.map((r,i)=>(
            <div key={r.id||i} style={{display:'flex',gap:6,marginBottom:6,alignItems:'center'}}>
              <input style={{...inpStyle,width:70,flex:'none'}} type="text" value={r.head} onChange={e=>updLS(i,'head',e.target.value.replace(/[^0-9.]/g,''))} placeholder="Head"/>
              <input style={{...inpStyle,flex:2}} type="text" value={r.type} onChange={e=>updLS(i,'type',e.target.value)} placeholder="Type / description"/>
              <input style={{...inpStyle,width:80,flex:'none'}} type="text" value={r.lbs} onChange={e=>updLS(i,'lbs',e.target.value.replace(/[^0-9.]/g,''))} placeholder="Lbs/hd"/>
              <input style={{...inpStyle,width:90,flex:'none'}} type="text" value={r.price} onChange={e=>updLS(i,'price',e.target.value.replace(/[^0-9.]/g,''))} placeholder="$/lb"/>
              <button onClick={()=>{const nl=livestock.filter((_,j)=>j!==i);setLivestock(nl);schedSave(crops,nl,misc,expenses);}} style={{background:'#fee2e2',color:'#b91c1c',border:'none',borderRadius:4,padding:'4px 8px',cursor:'pointer',fontSize:14}}>×</button>
            </div>
          ))}
          <button onClick={()=>{const nl=[...livestock,{id:uid(),head:'',type:'',lbs:'',price:''}];setLivestock(nl);schedSave(crops,nl,misc,expenses);}} style={{background:'#e8f5ea',color:'#1a5c25',border:'1.5px dashed #1a5c25',borderRadius:5,padding:'4px 12px',cursor:'pointer',fontSize:12,fontWeight:600}}>+ Add Livestock</button>
          <div style={{fontWeight:600,color:'#1a5c25',fontSize:13,marginTop:8}}>Livestock Subtotal: {fmt(lsTot)}</div>

          <div style={{fontWeight:600,fontSize:13,color:'#374151',margin:'16px 0 8px'}}>Miscellaneous Income (Government Payments, etc.)</div>
          {misc.map((r,i)=>(
            <div key={r.id||i} style={{display:'flex',gap:6,marginBottom:6,alignItems:'center'}}>
              <input style={{...inpStyle,flex:2}} type="text" value={r.description} onChange={e=>updMisc(i,'description',e.target.value)} placeholder="Description"/>
              <input style={{...inpStyle,flex:1}} type="text" value={r.amount} onChange={e=>updMisc(i,'amount',e.target.value.replace(/[^0-9.]/g,''))} placeholder="Amount"/>
              <button onClick={()=>{const nm=misc.filter((_,j)=>j!==i);setMisc(nm);schedSave(crops,livestock,nm,expenses);}} style={{background:'#fee2e2',color:'#b91c1c',border:'none',borderRadius:4,padding:'4px 8px',cursor:'pointer',fontSize:14}}>×</button>
            </div>
          ))}
          <button onClick={()=>{const nm=[...misc,{id:uid(),description:'',amount:''}];setMisc(nm);schedSave(crops,livestock,nm,expenses);}} style={{background:'#e8f5ea',color:'#1a5c25',border:'1.5px dashed #1a5c25',borderRadius:5,padding:'4px 12px',cursor:'pointer',fontSize:12,fontWeight:600}}>+ Add Income</button>
          <div style={{fontWeight:700,color:'#1a5c25',fontSize:14,marginTop:12,padding:'8px 0',borderTop:'2px solid #e5e7eb'}}>TOTAL INCOME: {fmt(totalIncome)}</div>
        </>)}

        {/* EXPENSES */}
        {secHead('#7a1a1a','💰 Expenses')}
        {secBody(<>
          <div style={{marginBottom:14}}>
            <div style={{fontWeight:600,fontSize:13,color:'#374151',marginBottom:8}}>Add from expense list:</div>
            <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:10}}>
              {expenseList.filter(e=>!expenses.some(x=>x.description===e.name)).map(e=>(
                <button key={e.id} onClick={()=>addExpenseFromList(e.name)} style={{background:'#f5e8ea',color:'#6B0E1E',border:'1px solid #e0b0b8',borderRadius:20,padding:'4px 12px',cursor:'pointer',fontSize:12,fontWeight:500,transition:'all .1s'}}>{e.name}</button>
              ))}
            </div>
            <div style={{display:'flex',gap:8}}>
              <input type="text" value={customExpense} onChange={e=>setCustomExpense(e.target.value)} onKeyDown={e=>e.key==='Enter'&&addCustomExpense()} placeholder="Type a custom expense and press Enter..." style={{...inpStyle,flex:1}}/>
              <button onClick={addCustomExpense} style={{background:'#6B0E1E',color:'white',border:'none',borderRadius:6,padding:'7px 14px',cursor:'pointer',fontWeight:600,fontSize:13,whiteSpace:'nowrap'}}>+ Add</button>
            </div>
          </div>
          {expenses.length===0&&<div style={{textAlign:'center',color:'#9ca3af',padding:'16px 0',fontSize:13}}>No expenses yet — click items above to add them.</div>}
          {expenses.map((r,i)=>(
            <div key={r.id||i} style={{display:'flex',gap:8,marginBottom:6,alignItems:'center'}}>
              <div style={{flex:2,fontSize:14,color:'#374151',fontWeight:500,padding:'4px 0'}}>{r.description}</div>
              <input style={{...inpStyle,flex:1,textAlign:'right'}} type="text" value={r.amount} onChange={e=>updExp(i,'amount',e.target.value.replace(/[^0-9.]/g,''))} placeholder="$0"/>
              <button onClick={()=>remExp(i)} style={{background:'#fee2e2',color:'#b91c1c',border:'none',borderRadius:4,padding:'4px 8px',cursor:'pointer',fontSize:14,flexShrink:0}}>×</button>
            </div>
          ))}
          {expenses.length>0&&<div style={{fontWeight:700,color:'#7a1a1a',fontSize:14,marginTop:12,padding:'8px 0',borderTop:'2px solid #e5e7eb'}}>TOTAL EXPENSES: {fmt(totalExpenses)}</div>}
        </>)}

        {/* Scheduled Debt Service — read-only snapshot the lender attached
            at share time. Customer can't change these amounts here; they're
            already on their own loans and feed straight into Net. */}
        {debtService.length > 0 && (
          <div style={{background:'white',border:'1px solid #e5e7eb',borderRadius:10,padding:'16px 18px',marginBottom:20}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10}}>
              <div style={{fontWeight:700,fontSize:14,color:'#1a1a1a'}}>Scheduled Debt Service</div>
              <div style={{fontSize:11,color:'#888',fontStyle:'italic'}}>From your loans on file at FBMT</div>
            </div>
            {debtService.map((r, i) => (
              <div key={i} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'6px 0',borderBottom:'1px solid #f3f4f6',fontSize:13}}>
                <div>
                  <span style={{fontWeight:600}}>{r.creditor}</span>
                  {r.type && <span style={{color:'#888',marginLeft:6,fontSize:11}}>· {r.type}</span>}
                </div>
                <div style={{fontWeight:700,color:'#7a1a1a'}}>{fmt(r.annualPmt)}</div>
              </div>
            ))}
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',paddingTop:8,marginTop:4,borderTop:'2px solid #e5e7eb',fontWeight:700,color:'#7a1a1a',fontSize:14}}>
              <span>TOTAL DEBT SERVICE</span>
              <span>{fmt(debtTot)}</span>
            </div>
            <div style={{fontSize:11,color:'#6b7280',marginTop:8,fontStyle:'italic'}}>
              These are your annual payments the bank has on file. Contact your lender if any look wrong.
            </div>
          </div>
        )}

        {/* Net */}
        <div style={{background:net>=0?'#1a5c25':'#7a1a1a',color:'white',fontWeight:800,padding:'14px 18px',borderRadius:8,marginBottom:24,display:'flex',justifyContent:'space-between',fontSize:16}}>
          <span>{net>=0?'PROJECTED NET INCOME':'PROJECTED NET LOSS'}</span><span>{fmt(Math.abs(net))}</span>
        </div>

        <button onClick={submit} disabled={submitting} style={{width:'100%',background:'#6B0E1E',color:'white',border:'none',borderRadius:10,padding:16,fontWeight:700,fontSize:17,cursor:submitting?'wait':'pointer',opacity:submitting?.7:1,boxShadow:'0 4px 16px rgba(107,14,30,.3)',fontFamily:'inherit'}}>
          {submitting?'⏳ Submitting…':'✅ Submit / Save'}
        </button>
        <div style={{textAlign:'center',fontSize:11,color:'#9ca3af',marginTop:10}}>Sent securely to First Bank of Montana · Your draft saves automatically</div>
      </div>
    </div>
  );
}

// Which customer form a share link opens. Same order as before the split:
// ?id= inspection, ?bs= balance sheet (ag or PFS), ?budget= budget.
export function customerLinkFrom(search) {
  const params = new URLSearchParams(search);
  if (params.get('id'))     return { kind: 'inspection', shareId: params.get('id') };
  if (params.get('bs'))     return { kind: 'balance_sheet', shareId: params.get('bs') };
  if (params.get('budget')) return { kind: 'budget', shareId: params.get('budget') };
  return null;
}

export default function CustomerLinkApp() {
  const link = customerLinkFrom(window.location.search);
  if (!link) return null;
  if (link.kind === 'inspection')    return <CustomerInspectForm shareId={link.shareId} />;
  if (link.kind === 'balance_sheet') return <BalanceSheetShareRouter shareId={link.shareId} />;
  return <CustomerBudgetForm shareId={link.shareId} />;
}

export { CustomerInspectForm, BalanceSheetShareRouter, CustomerBudgetForm };
