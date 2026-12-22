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
  // Layout styles: neutral navy, teal accent, subtle banding, no gridlines or clipped notes.
  const layout = {
    'Daily traffic':{widths:[17,23,17,17,20,19,21],sub:'Daily visitor estimates and all recorded events. Blank enhanced metrics are unavailable, not zero.',color:'FF167D8D'},
    Pages:{widths:[38,15,32,22,22],sub:'Page performance | daily per-page estimates cannot be summed into unique people.',color:'FF167D8D'},
    Acquisition:{widths:[24,36,16,35],sub:'How visitors found the site | session sources and campaigns are available from the enhanced collection date.',color:'FF307C60'},
    Audience:{widths:[23,37,29],sub:'First daily visitor breakdown | location is approximate; browsers and languages do not identify people.',color:'FF307C60'},
    Conversions:{widths:[53,20],sub:'Measured click events | a click does not prove a download or installation finished.',color:'FFC48837'},
    'Raw aggregates':{widths:[17,21,42,37,24],sub:'Unmodified daily aggregates for analysis. Value units depend on the dimension; do not sum across dimensions.',color:'FF64748B'}
  };
  const cell=(v,j,i,style)=> {
    const ref=col(j)+i;
    if(v===null||v===undefined)return `<c r="${ref}" s="${style}"/>`;
    return typeof v==='number'&&Number.isFinite(v)
      ? `<c r="${ref}" s="${style}"><v>${v}</v></c>`
      : `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  };
  const row=(i,values,styles,height)=>`<row r="${i}" ht="${height}" customHeight="1">${values.map((v,j)=>cell(v,j,i,typeof styles==='function'?styles(v,j):styles)).join('')}</row>`;
  const widthXml=widths=>widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('');
  const mergesXml=merges=>`<mergeCells count="${merges.length}">${merges.map(m=>`<mergeCell ref="${m}"/>`).join('')}</mergeCells>`;
  const views=(frozen=0,zoom=100)=>`<sheetViews><sheetView showGridLines="0" zoomScale="${zoom}" workbookViewId="0">${frozen?`<pane ySplit="${frozen}" topLeftCell="A${frozen+1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${frozen+1}" sqref="A${frozen+1}"/>`:''}</sheetView></sheetViews>`;
  const printLayout='<pageMargins left="0.35" right="0.35" top="0.45" bottom="0.45" header="0.2" footer="0.2"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>';
  const sheetStart=(color,frozen,widths,zoom=100)=>prefix+`<worksheet xmlns="${n}" xmlns:r="${r}"><sheetPr><tabColor rgb="${color}"/><pageSetUpPr fitToPage="1"/></sheetPr>${views(frozen,zoom)}<sheetFormatPr defaultRowHeight="20"/><cols>${widthXml(widths)}</cols>`;
  function sheet(name,rows,data) {
    const cfg=layout[name], width=rows[0].length, last=col(width-1);
    const padded=(v)=>[v,...Array(width-1).fill(null)];
    const body=[row(1,padded(name.toUpperCase()),2,35),row(2,padded(cfg.sub),3,32),row(3,padded(`${data.start} — ${data.end} UTC`),4,21),row(4,rows[0],1,38)];
    rows.slice(1).forEach((values,i)=> {
      const wrapped=values.some((v,j)=>typeof v==='string'&&v.length>cfg.widths[j]+3);
      body.push(row(i+5,values,(v,j)=>v===null||v===undefined?12:typeof v==='number'?(i%2?7:6):(i%2?9:8),wrapped?33:22));
    });
    if(rows.length===1)body.push(row(5,padded('No records in this range.'),3,26));
    const merges=['A1:'+last+'1','A2:'+last+'2','A3:'+last+'3'];
    return sheetStart(cfg.color,4,cfg.widths)+'<sheetData>'+body.join('')+'</sheetData><autoFilter ref="A4:'+last+Math.max(4,rows.length+3)+'"/>'+mergesXml(merges)+printLayout+'</worksheet>';
  }
  function overviewSheet(data) {
    const enhanced=data.enhancedSince&&data.end>=data.enhancedSince, sessions=sum(data,'session','all'), engaged=sum(data,'engaged','all');
    const events=totals(data,'event'), clicks=prefix=>events.filter(([l])=>l.startsWith(prefix)).reduce((a,[,v])=>a+v,0);
    const cards=[
      ['PAGE VIEWS',sum(data,'total','all')],['DAILY VISITOR ESTIMATES',sum(data,'total','all','visitors')],['SESSIONS',enhanced?sessions:null],['ENGAGED SESSIONS',enhanced?engaged:null],
      ['CV / ASSET DOWNLOAD CLICKS',clicks('download:')],['MOTIONBRIDGE CONVERSION CLICKS',enhanced?clicks('conversion:'):null],['ENGAGEMENT RATE',enhanced&&sessions>0?engaged/sessions:null],['CONSENTING BROWSERS*',enhanced&&data.end>=data.consentStart?data.consentingBrowsers??null:null]
    ];
    const widths=Array(8).fill(17), merge=[], rows=[];
    function full(i,value,style,height){rows.push(row(i,[value,...Array(7).fill(null)],style,height));merge.push('A'+i+':H'+i);}
    function cardRow(i,items,number){const vals=[],styles=[];items.forEach(([label,value],j)=>{vals.push(number?(value??'—'):label,null);styles.push(number?(j===2&&i===9&&typeof value==='number'?13:11):10,number?11:10);merge.push(col(2*j)+i+':'+col(2*j+1)+i);});rows.push(row(i,vals,(_,j)=>styles[j],number?36:32));}
    full(1,'SASHA  /  PORTFOLIO ANALYTICS',2,42);
    full(2,`TRAFFIC REPORT  •  ${data.start} — ${data.end} UTC`,4,25);
    full(3,'Measured traffic only  |  Daily estimates are not distinct people.',3,24);
    cardRow(5,cards.slice(0,4),false);cardRow(6,cards.slice(0,4),true);
    cardRow(8,cards.slice(4),false);cardRow(9,cards.slice(4),true);
    full(11,'TRAFFIC TREND',1,27);
    // Reserve fixed-height rows so the chart cannot overlap the notes.
    for(let i=12;i<=28;i++)rows.push(row(i,Array(8).fill(null),0,20));
    full(30,'READING YOUR DATA',1,27);
    full(31,`Coverage: enhanced sessions, visible time and conversions collected since ${data.enhancedSince||'not available'} UTC. The first day may be partial; earlier enhanced values are blank.`,3,35);
    full(32,'Visitors: daily anonymous estimates reset at midnight UTC. Different days, devices, browser sessions and networks can count one person again. Testing traffic may be included.',3,35);
    full(33,'Engagement: at least 10 visible seconds, two measured page views, or a link click. Visible time is capped at five minutes per page load.',3,35);
    full(34,`* Consenting browsers: optional opt-in subset only (retained window from ${data.consentStart||'not available'}). Not representative of all visitors.`,3,35);
    full(35,`Outbound link clicks: ${clicks('outbound:')}  |  Visible seconds (enhanced): ${enhanced?sum(data,'time'):'unavailable'}. Clicks do not prove a completed download or installation. See the detail tabs for all breakdowns.`,3,35);
    return sheetStart('FF22354B',0,widths,90)+'<sheetData>'+rows.join('')+'</sheetData>'+mergesXml(merge)+printLayout.replace('fitToHeight="0"','fitToHeight="1"')+'<drawing r:id="rId1"/></worksheet>';
  }
  function chartFiles(daily) {
    const cx='http://schemas.openxmlformats.org/drawingml/2006/chart', dx='http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing', ax='http://schemas.openxmlformats.org/drawingml/2006/main';
    const records=daily.slice(1), last=records.length+4, count=records.length, dates=records.map((v,i)=>`<c:pt idx="${i}"><c:v>${xml(v[0])}</c:v></c:pt>`).join('');
    const series=(i,column,label,color)=>`<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${label}</c:v></c:tx><c:spPr><a:ln w="28575"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></a:ln></c:spPr><c:marker><c:symbol val="${count>31?'none':'circle'}"/><c:size val="5"/></c:marker><c:cat><c:strRef><c:f>'Daily traffic'!$A$5:$A$${last}</c:f><c:strCache><c:ptCount val="${count}"/>${dates}</c:strCache></c:strRef></c:cat><c:val><c:numRef><c:f>'Daily traffic'!$${column}$5:$${column}$${last}</c:f><c:numCache><c:formatCode>0</c:formatCode><c:ptCount val="${count}"/>${records.map((v,k)=>`<c:pt idx="${k}"><c:v>${v[i+1]}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></c:val><c:smooth val="0"/></c:ser>`;
    return {
      'xl/worksheets/_rels/sheet1.xml.rels':prefix+'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+r+'/drawing" Target="../drawings/drawing1.xml"/></Relationships>',
      'xl/drawings/drawing1.xml':prefix+`<xdr:wsDr xmlns:xdr="${dx}" xmlns:a="${ax}" xmlns:r="${r}"><xdr:twoCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>50000</xdr:colOff><xdr:row>11</xdr:row><xdr:rowOff>50000</xdr:rowOff></xdr:from><xdr:to><xdr:col>7</xdr:col><xdr:colOff>1050000</xdr:colOff><xdr:row>28</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Traffic chart"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${cx}"><c:chart xmlns:c="${cx}" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`,
      'xl/drawings/_rels/drawing1.xml.rels':prefix+'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+r+'/chart" Target="../charts/chart1.xml"/></Relationships>',
      'xl/charts/chart1.xml':prefix+`<c:chartSpace xmlns:c="${cx}" xmlns:a="${ax}"><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/><c:lineChart><c:grouping val="standard"/>${series(0,'B','Daily visitor estimates','168A87')}${series(1,'C','Page views','3478C3')}<c:marker val="1"/><c:smooth val="0"/><c:axId val="1"/><c:axId val="2"/></c:lineChart><c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:majorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="2"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:tickLblSkip val="${Math.max(1,Math.ceil(count/9))}"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="0" sourceLinked="0"/><c:majorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="1"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx></c:plotArea><c:legend><c:legendPos val="b"/></c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr></c:chartSpace>`
    };
  }
  function styles() {
    const font=(size,color,bold=false)=>`<font>${bold?'<b/>':''}<sz val="${size}"/><color rgb="${color}"/><name val="Calibri"/></font>`;
    const fill=color=>`<fill><patternFill patternType="solid"><fgColor rgb="${color}"/><bgColor indexed="64"/></patternFill></fill>`;
    const xf=(fontId,fillId,fmt=0,align='left',wrap=true)=>`<xf numFmtId="${fmt}" fontId="${fontId}" fillId="${fillId}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1" applyNumberFormat="1"><alignment horizontal="${align}" vertical="center" wrapText="${wrap?1:0}" indent="${align==='left'?1:0}"/></xf>`;
    return prefix+`<styleSheet xmlns="${n}"><fonts count="6">${font(11,'FF24364A')}${font(11,'FFFFFFFF',true)}${font(24,'FFFFFFFF',true)}${font(11,'FF52677C')}${font(12,'FF0E6D72',true)}${font(25,'FF164C61',true)}</fonts><fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill('FF22354B')}${fill('FFF1F6FA')}${fill('FFE4F2F1')}${fill('FFFFFFFF')}${fill('FFF8FAFC')}</fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="14">${xf(0,5)}${xf(1,2)}${xf(2,2)}${xf(3,3)}${xf(4,4)}${xf(0,0)}${xf(0,5,3,'right')}${xf(0,6,3,'right')}${xf(0,5)}${xf(0,6)}${xf(4,4,0,'center')}${xf(5,4,3,'center',false)}${xf(3,6,0,'center')}${xf(5,4,10,'center',false)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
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
      'xl/styles.xml':styles(),
      ...chartFiles(tabs[1][1])
    };
    tabs.forEach(([name,rows],i)=>files['xl/worksheets/sheet'+(i+1)+'.xml']=i===0?overviewSheet(data):sheet(name,rows,data));
    return zip(files);
  }
  globalThis.PortfolioWorkbook = { build, tables };
})();
