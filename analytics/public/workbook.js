// Lightweight, dependency-free XLSX export. All untrusted text is written as inline strings, never formulas.
(() => {
  'use strict';
  const enc = new TextEncoder();
  const xml = v => String(v ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const col = i => { let s=''; for(i++;i;i=Math.floor((i-1)/26)) s=String.fromCharCode(65+(i-1)%26)+s; return s; };
  const n = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const r = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const rel = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const prefix = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const totals = (data, dim, metric='views') => {
    const m=new Map(); for(const row of data.rows.filter(row=>row.dimension===dim)) m.set(row.label,(m.get(row.label)||0)+row[metric]);
    return [...m].sort((a,b)=>b[1]-a[1]);
  };
  const sum=(data,dim,label,metric='views')=>data.rows.filter(x=>x.dimension===dim&&(!label||x.label===label)).reduce((a,x)=>a+x[metric],0);
  function tables(data) {
    const d=data.rows, enhanced=data.enhancedSince;
    const daily=[['Date (UTC)','Daily unique estimates','Page views','Sessions','Engaged sessions','Visible seconds','Conversion clicks']];
    for(let t=Date.parse(data.start);t<=Date.parse(data.end);t+=86400000) {
      const day=new Date(t).toISOString().slice(0,10), x={rows:d.filter(x=>x.day===day)}, covered=enhanced&&day>=enhanced;
      daily.push([day,sum(x,'total','all','visitors'),sum(x,'total','all'),covered?sum(x,'session','all'):null,covered?sum(x,'engaged','all'):null,covered?sum(x,'time'):null,covered?x.rows.filter(x=>x.dimension==='event'&&x.label.startsWith('conversion:')).reduce((a,x)=>a+x.views,0):null]);
    }
    const overview=[['Metric','Value'],['From (UTC)',data.start],['To (UTC)',data.end],['Page views',sum(data,'total','all')],['Sum of daily unique estimates',sum(data,'total','all','visitors')],['Sessions (enhanced period)',enhanced&&data.end>=enhanced?sum(data,'session','all'):null],['Engaged sessions (enhanced period)',enhanced&&data.end>=enhanced?sum(data,'engaged','all'):null],['Enhanced collection since',enhanced||'Not available'],['Distinct consenting browsers (retained window)',data.consentingBrowsers??null],['Consent count starts',data.consentStart||'Not available'],['Note','Not distinct people; daily IDs reset. Historical sessions/time unavailable. Cutover day may be partial.'],['Engagement','At least 10 visible seconds, two measured page views, or a link click. Visible time capped at five minutes per page load.'],['Consent','Opt-in subset only; 30-day browser ID expires. Not representative of all visitors.']];
    const pages=[['Page','Views','Sum of per-page daily unique estimates','Session entries (enhanced)','Visible seconds (enhanced)'],...totals(data,'page').map(([label,views])=>[label,views,sum(data,'page',label,'visitors'),enhanced&&data.end>=enhanced?sum(data,'entry',label):null,enhanced&&data.end>=enhanced?sum(data,'time',label):null])];
    const acquisition=[['Breakdown','Label','Count','Meaning'],...totals(data,'referrer','visitors').map(([l,v])=>['Referrer',l,v,'First daily visitor estimate']),...totals(data,'source').map(([l,v])=>['Session referrer',l,v,'Session entries']),...totals(data,'campaign').map(([l,v])=>['Campaign',l,v,'Tagged session entries'])];
    const audience=[['Dimension','Label','Sum of daily unique estimates'],...['country','city','device','os','browser','language'].flatMap(dim=>totals(data,dim,'visitors').map(([l,v])=>[dim,l,v]))];
    const conversions=[['Event','Clicks'],...totals(data,'event')];
    const raw=[['Date (UTC)','Dimension','Label','Value (views/clicks/seconds/sessions)','Daily unique estimates'],...d.map(x=>[x.day,x.dimension,x.label,x.views,x.visitors])];
    return [['Overview',overview],['Daily traffic',daily],['Pages',pages],['Acquisition',acquisition],['Audience',audience],['Conversions',conversions],['Raw aggregates',raw]];
  }
  function sheet(rows,chart=false) {
    const width=Math.max(...rows.map(x=>x.length));
    const cols=Array.from({length:width},(_,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+(i===0?37:i===1?52:24)+'" customWidth="1"/>').join('');
    const body=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>v===null||v===undefined?'':typeof v==='number'&&Number.isFinite(v)?'<c r="'+col(j)+(i+1)+'"><v>'+v+'</v></c>':'<c r="'+col(j)+(i+1)+'" t="inlineStr"'+(i===0?' s="1"':'')+'><is><t xml:space="preserve">'+xml(v)+'</t></is></c>').join('')+'</row>').join('');
    return prefix+'<worksheet xmlns="'+n+'" xmlns:r="'+r+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+cols+'</cols><sheetData>'+body+'</sheetData><autoFilter ref="A1:'+col(width-1)+rows.length+'"/>'+(chart?'<drawing r:id="rId1"/>':'')+'</worksheet>';
  }
  function chartFiles(last) {
    const cx='http://schemas.openxmlformats.org/drawingml/2006/chart', dx='http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing', ax='http://schemas.openxmlformats.org/drawingml/2006/main';
    const series=(i,column,label)=>'<c:ser><c:idx val="'+i+'"/><c:order val="'+i+'"/><c:tx><c:v>'+label+'</c:v></c:tx><c:cat><c:strRef><c:f>\'Daily traffic\'!$A$2:$A$'+last+'</c:f></c:strRef></c:cat><c:val><c:numRef><c:f>\'Daily traffic\'!$'+column+'$2:$'+column+'$'+last+'</c:f></c:numRef></c:val></c:ser>';
    return {
      'xl/worksheets/_rels/sheet1.xml.rels':prefix+'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+r+'/drawing" Target="../drawings/drawing1.xml"/></Relationships>',
      'xl/drawings/drawing1.xml':prefix+'<xdr:wsDr xmlns:xdr="'+dx+'" xmlns:a="'+ax+'" xmlns:r="'+r+'"><xdr:twoCellAnchor><xdr:from><xdr:col>3</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>11</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>21</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Traffic chart"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="'+cx+'"><c:chart xmlns:c="'+cx+'" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>',
      'xl/drawings/_rels/drawing1.xml.rels':prefix+'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+r+'/chart" Target="../charts/chart1.xml"/></Relationships>',
      'xl/charts/chart1.xml':prefix+'<c:chartSpace xmlns:c="'+cx+'" xmlns:a="'+ax+'"><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>Daily traffic</a:t></a:r></a:p></c:rich></c:tx></c:title><c:plotArea><c:layout/><c:lineChart><c:grouping val="standard"/>'+series(0,'B','Daily unique estimates')+series(1,'C','Page views')+'<c:axId val="1"/><c:axId val="2"/></c:lineChart><c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:crossAx val="2"/><c:crosses val="autoZero"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/><c:crossAx val="1"/><c:crosses val="autoZero"/></c:valAx></c:plotArea><c:legend><c:legendPos val="b"/></c:legend><c:plotVisOnly val="1"/></c:chart></c:chartSpace>'
    };
  }
  function zip(files) {
    const chunks=[], central=[]; let offset=0, size=0;
    const crc=b=>{let c=0xffffffff;for(const byte of b){c^=byte;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
    const cat=(sig,bytes,write)=>{const a=new Uint8Array(bytes),v=new DataView(a.buffer);v.setUint32(0,sig,true);write(v);return a;};
    for(const [name,content] of Object.entries(files)) {
      const k=enc.encode(name),b=enc.encode(content),c=crc(b);
      const h=cat(0x04034b50,30,v=>{v.setUint16(4,20,true);v.setUint32(14,c,true);v.setUint32(18,b.length,true);v.setUint32(22,b.length,true);v.setUint16(26,k.length,true);});
      const z=cat(0x02014b50,46,v=>{v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint32(16,c,true);v.setUint32(20,b.length,true);v.setUint32(24,b.length,true);v.setUint16(28,k.length,true);v.setUint32(42,offset,true);});
      chunks.push(h,k,b);central.push(z,k);offset+=h.length+k.length+b.length;size+=z.length+k.length;
    }
    const end=cat(0x06054b50,22,v=>{v.setUint16(8,Object.keys(files).length,true);v.setUint16(10,Object.keys(files).length,true);v.setUint32(12,size,true);v.setUint32(16,offset,true);});
    return new Blob([...chunks,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }
  function build(data) {
    const tabs=tables(data), files={
      '[Content_Types].xml':prefix+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+tabs.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/><Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>',
      '_rels/.rels':prefix+'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+r+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml':prefix+'<workbook xmlns="'+n+'" xmlns:r="'+r+'"><sheets>'+tabs.map(([name],i)=>'<sheet name="'+xml(name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>',
      'xl/_rels/workbook.xml.rels':prefix+'<Relationships xmlns="'+rel+'">'+tabs.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+r+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId8" Type="'+r+'/styles" Target="styles.xml"/></Relationships>',
      'xl/styles.xml':prefix+'<styleSheet xmlns="'+n+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF22354B"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
      ...chartFiles(tabs[1][1].length)
    };
    tabs.forEach(([_,rows],i)=>files['xl/worksheets/sheet'+(i+1)+'.xml']=sheet(rows,i===0));
    return zip(files);
  }
  globalThis.PortfolioWorkbook = { build, tables };
})();
