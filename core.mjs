export const uid=()=>crypto.randomUUID();
export const now=()=>new Date().toISOString();
export function today(d=new Date()){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
export function initial(){
 const accounts=['現金','銀行','信用卡'].map((name,i)=>({id:uid(),name,type:['cash','bank','credit'][i],openingBalance:0,archived:false,sortOrder:i,createdAt:now(),updatedAt:now()}));
 const categories=['餐飲 交通 購物 日用 居家 娛樂 醫療 其他','薪資 獎金 利息 其他'].flatMap((names,k)=>names.split(' ').map((name,i)=>({id:uid(),name,icon:(k?['💼','🎁','🌱','▫️']:['🍜','🚌','🛒','🧻','🏠','🎬','💊','▫️'])[i],kind:k?'income':'expense',sortOrder:i,archived:false,useCount:0})));
 return {schemaVersion:1,accounts,categories,transactions:[],budgets:[],settings:{lastAccountByCategory:{},revision:uid()}}
}
export function amount(s){
 if(!/^\d+(?:[+-]\d+)*$/.test(s)||s.length>100)throw Error('請輸入完整的整數算式');
 const v=s.match(/[+-]?\d+/g).reduce((a,b)=>a+BigInt(b),0n);
 if(v<=0n||v>BigInt(Number.MAX_SAFE_INTEGER))throw Error('金額須為安全範圍內的正整數');return Number(v)
}
export function totals(s,month){
 const balances=Object.fromEntries(s.accounts.map(a=>[a.id,BigInt(a.openingBalance)])),cats={};let expense=0n,income=0n;
 for(const t of s.transactions){if(t.deletedAt)continue;const v=BigInt(t.amount);balances[t.accountId]+=t.type==='income'?v:-v;if(t.type==='transfer'){balances[t.toAccountId]+=v;continue}if(!t.date.startsWith(month))continue;if(t.type==='income')income+=v;else{expense+=v;cats[t.categoryId]=(cats[t.categoryId]||0n)+v}}
 return {expense,income,net:income-expense,cats,balances}
}
export function validate(s){
 const check=b=>{if(!b)throw Error('備份版本、欄位或資料關聯有誤')},str=v=>typeof v==='string',int=Number.isSafeInteger,pos=v=>int(v)&&v>0,stamp=v=>str(v)&&Number.isFinite(Date.parse(v)),id=v=>str(v)&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);
 check(s?.schemaVersion===1&&s.settings&&id(s.settings.revision));
 for(const k of ['accounts','categories','transactions','budgets']){check(Array.isArray(s[k]));const ids=new Set();for(const x of s[k]){check(x&&id(x.id)&&!ids.has(x.id));ids.add(x.id)}}
 const acc=new Set(s.accounts.map(x=>x.id)),cat=new Map(s.categories.map(x=>[x.id,x.kind]));
 for(const x of [...s.accounts,...s.categories])check(str(x.name)&&x.name.trim()&&typeof x.archived==='boolean'&&int(x.sortOrder));
 for(const x of s.accounts)check(['cash','credit','bank'].includes(x.type)&&int(x.openingBalance)&&stamp(x.createdAt)&&stamp(x.updatedAt));
 for(const x of s.categories)check(['income','expense'].includes(x.kind)&&str(x.icon)&&int(x.useCount)&&x.useCount>=0);
 const prefs=s.settings.lastAccountByCategory;check(prefs&&typeof prefs==='object'&&!Array.isArray(prefs));for(const [c,a] of Object.entries(prefs))check(cat.has(c)&&acc.has(a));
 for(const t of s.transactions){check(pos(t.amount)&&acc.has(t.accountId)&&str(t.note)&&/^\d{4}-\d\d-\d\d$/.test(t.date)&&stamp(t.date)&&new Date(t.date).toISOString().slice(0,10)===t.date&&stamp(t.createdAt)&&stamp(t.updatedAt)&&(t.deletedAt===null||stamp(t.deletedAt)));check(t.type==='transfer'?t.categoryId===null&&acc.has(t.toAccountId)&&t.toAccountId!==t.accountId:['income','expense'].includes(t.type)&&cat.get(t.categoryId)===t.type&&t.toAccountId===null)}
 const used=new Set();for(const b of s.budgets){check(pos(b.amount)&&(b.categoryId===null||cat.get(b.categoryId)==='expense')&&!used.has(b.categoryId));used.add(b.categoryId)}return s
}
export function csv(s){const names=new Map([...s.accounts,...s.categories].map(x=>[x.id,x.name]));const cell=x=>{let v=String(x??'');if(/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"'};
 return '\uFEFF'+[['日期','類型','金額','分類','帳戶','轉入','備註'],...s.transactions.filter(t=>!t.deletedAt).map(t=>[t.date,{expense:'支出',income:'收入',transfer:'轉帳'}[t.type],t.amount,names.get(t.categoryId),names.get(t.accountId),names.get(t.toAccountId),t.note])].map(r=>r.map(cell).join(',')).join('\r\n')
}
