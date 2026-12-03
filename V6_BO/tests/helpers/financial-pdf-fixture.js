'use strict';
// A generated, explicitly synthetic one-page text-layer PDF for actual
// sandbox/Poppler acceptance; no downloaded fonts, public report or parser.
module.exports=function pdfFixture(body){
 if(typeof body!=='string'||body.length>8000||body.replace(/\f$/,'').includes('\f')||/[\ud800-\udfff]/.test(body))throw Error('invalid synthetic PDF fixture');
 const lines=body.replace(/\f$/,'').split('\n');if(lines.length>50)throw Error('synthetic PDF line budget');
 lines.push('明确合成PDF，仅隔离测试，无真实公司事实。');
 const unique=[...new Set(lines.join(''))],codes=new Map(unique.map((c,i)=>[c,i+1]));
 const hex=n=>n.toString(16).padStart(4,'0');
 const cmap='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Fixture-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n'+Array.from({length:Math.ceil(unique.length/100)},(_,i)=>{const batch=unique.slice(i*100,(i+1)*100);return batch.length+' beginbfchar\n'+batch.map(c=>'<'+hex(codes.get(c))+'> <'+hex(c.charCodeAt(0))+'>').join('\n')+'\nendbfchar';}).join('\n')+'\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend';
 const content='BT\n/F1 10 Tf\n1 0 0 1 20 800 Tm\n'+lines.map((line,i)=>(i?'0 -14 Td\n':'')+'<'+[...line].map(c=>hex(codes.get(c))).join('')+'> Tj').join('\n')+'\nET';
 const stream=s=>'<< /Length '+Buffer.byteLength(s)+' >>\nstream\n'+s+'\nendstream';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 900] /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>','<< /Type /Font /Subtype /Type0 /BaseFont /Fixture /Encoding /Identity-H /DescendantFonts [5 0 R] /ToUnicode 7 0 R >>','<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Fixture /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 8 0 R /DW 600 /CIDToGIDMap /Identity >>',stream(content),stream(cmap),'<< /Type /FontDescriptor /FontName /Fixture /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 900 /Descent -200 /CapHeight 700 /StemV 80 >>'];
 let result='%PDF-1.4\n',offsets=[0];objects.forEach((object,i)=>{offsets.push(Buffer.byteLength(result));result+=(i+1)+' 0 obj\n'+object+'\nendobj\n';});
 const xref=Buffer.byteLength(result);result+='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';return Buffer.from(result);
};
