// Styling and small input helpers for crop/livestock inspections, used by
// the lender inspection tab (App.jsx) and the customer inspection form
// (CustomerForms.jsx).
import React from "react";

const INSP_CONDITIONS=["Excellent","Good","Fair","Poor"],INSP_WATER_COND=["Excess","Adequate","Limited"];
const inspUid=()=>Math.random().toString(36).slice(2,9);
const ISH='#1B4332',ITH='#2D6A4F',IGOLD='#C8860A';
const iCS=c=>({Excellent:{color:'#15803d',bg:'#dcfce7',border:'#86efac'},Good:{color:'#1d4ed8',bg:'#dbeafe',border:'#93c5fd'},Fair:{color:'#92400e',bg:'#fef3c7',border:'#fcd34d'},Poor:{color:'#991b1b',bg:'#fee2e2',border:'#fca5a5'},Excess:{color:'#1d4ed8',bg:'#dbeafe',border:'#93c5fd'},Adequate:{color:'#15803d',bg:'#dcfce7',border:'#86efac'},Limited:{color:'#991b1b',bg:'#fee2e2',border:'#fca5a5'}}[c]||{color:'#6b7280',bg:'#f3f4f6',border:'#d1d5db'});
const iFmt$=v=>{const n=parseFloat(v)||0;return n===0?'—':`$${n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}`;};
const devPct=(a,b)=>{const av=parseFloat(a)||0,bv=parseFloat(b)||0;if(!bv)return null;return((av-bv)/bv)*100;};
const devStyle=p=>{if(p===null)return{};const abs=Math.abs(p);if(abs>=20)return{background:'#fef2f2',borderLeft:'4px solid #dc2626'};if(abs>=5)return{background:'#fffbeb',borderLeft:'4px solid #f59e0b'};return{};};
const devBadge=p=>{if(p===null||Math.abs(p)<0.5)return null;const abs=Math.abs(p),pos=p>0,color=abs>=20?'#dc2626':abs>=5?'#d97706':'#16a34a';return React.createElement('span',{style:{fontSize:10,fontWeight:700,color,background:color+'18',padding:'1px 6px',borderRadius:999,whiteSpace:'nowrap'}},(pos?'+':'')+p.toFixed(1)+'%');};
const ILBL={fontSize:12,fontWeight:600,color:'#374151',marginBottom:4,display:'block',letterSpacing:.3};
const ITHS={background:ITH,color:'white',padding:'6px 8px',fontSize:11,fontWeight:700,textAlign:'center',whiteSpace:'nowrap'};
const ITDS={padding:'4px 6px',borderBottom:'1px solid #f0fdf4',verticalAlign:'middle'};
function ICP({value,onChange,options=INSP_CONDITIONS}){return React.createElement('div',{style:{display:'flex',gap:3,flexWrap:'wrap'}},options.map(o=>{const cs=iCS(o),active=value===o;return React.createElement('button',{key:o,type:'button',onClick:()=>onChange(active?'':o),style:{padding:'2px 9px',borderRadius:999,fontSize:11,fontWeight:700,cursor:'pointer',transition:'all .15s',border:`1.5px solid ${active?cs.border:'#e5e7eb'}`,background:active?cs.bg:'white',color:active?cs.color:'#9ca3af',lineHeight:1.6}},o);}));}
function ICard({title,children}){return React.createElement('div',{style:{marginBottom:20,borderRadius:6,overflow:'hidden',boxShadow:'0 1px 4px rgba(0,0,0,0.1)',border:'1px solid #d1fae5'}},React.createElement('div',{style:{background:ISH,padding:'9px 16px'}},React.createElement('span',{style:{color:'white',fontWeight:700,fontSize:15}},title)),React.createElement('div',{style:{background:'white',padding:16}},children));}
const iInp=(val,onChange,ph='',type='text',extra={})=>React.createElement('input',{type,value:val,placeholder:ph,onChange:e=>onChange(e.target.value),style:{border:'1px solid #d1d5db',borderRadius:4,padding:'4px 7px',fontSize:13,width:'100%',fontFamily:'inherit',outline:'none',boxSizing:'border-box',background:'white',...extra}});
const iTa=(val,onChange,ph,rows=3)=>React.createElement('textarea',{value:val,onChange:e=>onChange(e.target.value),placeholder:ph,rows,style:{border:'1px solid #d1d5db',borderRadius:4,padding:'6px 8px',fontSize:13,width:'100%',fontFamily:'inherit',outline:'none',resize:'vertical',boxSizing:'border-box'}});

export {
  INSP_CONDITIONS,
  INSP_WATER_COND,
  inspUid,
  ISH,
  ITH,
  IGOLD,
  iCS,
  iFmt$,
  devPct,
  devStyle,
  devBadge,
  ILBL,
  ITHS,
  ITDS,
  ICP,
  ICard,
  iInp,
  iTa,
};
