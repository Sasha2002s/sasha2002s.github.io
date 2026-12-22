import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../public/workbook.js';
test('Excel workbook contains seven sheets and uses unavailable rather than false historical zeros',async()=>{
 const data={start:'2026-12-21',end:'2026-12-22',enhancedSince:'2026-12-22',rows:[{day:'2026-12-21',dimension:'total',label:'all',views:8,visitors:1},{day:'2026-12-22',dimension:'total',label:'all',views:4,visitors:2},{day:'2026-12-22',dimension:'session',label:'all',views:2,visitors:0},{day:'2026-12-22',dimension:'event',label:'=1+1',views:1,visitors:0}]};
 const tabs=PortfolioWorkbook.tables(data);
 assert.equal(tabs.length,7);
 assert.deepEqual(tabs[1][1][1],['2026-12-21',1,8,null,null,null,null]);
 assert.deepEqual(tabs[1][1][2],['2026-12-22',2,4,2,0,0,0]);
 const blob=PortfolioWorkbook.build(data),bytes=new Uint8Array(await blob.arrayBuffer());
 assert.equal(new DataView(bytes.buffer).getUint32(0,true),0x04034b50);
 const uncompressed=new TextDecoder().decode(bytes);
 assert.match(uncompressed,/xl\/charts\/chart1.xml/); assert.match(uncompressed,/showGridLines="0"/); assert.match(uncompressed,/autoFilter ref="A4:/); assert.match(uncompressed,/mergeCell ref="A1:H1"/); assert.match(uncompressed,/c:smooth val="0"/); assert.match(uncompressed,/t="inlineStr"><is><t xml:space="preserve">=1\+1<\/t>/);
});
