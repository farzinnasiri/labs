// Trims the two typefaces. Uncial Antiqua reserves its font name, so the trimmed copy is renamed inside the file.
// Needs raw/fonts/*.ttf (Google Fonts, OFL) and `npm i --no-save subset-font`.
import f from 'subset-font';import fs from 'fs';
const s=" ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,;:!?'\u2019\u2018\u201c\u201d-\u2013&()";
for(const [a,b] of [['IMFeENrm28P','fell'],['IMFeENit28P','fell-i']])fs.writeFileSync(`public/f/${b}.woff2`,await f(fs.readFileSync(`raw/fonts/${a}.ttf`),s,{targetFormat:'woff2'}));
let u=fs.readFileSync('raw/fonts/UncialAntiqua-Regular.ttf');const wide=t=>Buffer.from([...t].flatMap(c=>[0,c.charCodeAt(0)]));let n=0;
for(const [x,y] of [['Uncial Antiqua','Mirror Letters'],['UncialAntiqua','MirrorLetters']])for(const e of [t=>Buffer.from(t),wide]){const p=e(x),q=e(y);for(let i=u.indexOf(p);i>=0;i=u.indexOf(p,i+1)){if(u[i-1]===34)continue;q.copy(u,i);n++}}
fs.writeFileSync('public/f/uncial.woff2',await f(u,' ABCDEFGHIJKLMNOPQRSTUVWXYZ.',{targetFormat:'woff2'}));console.log('renamed',n);
const t=await f(u,'A',{targetFormat:'sfnt'});console.log('old name left outside the copyright line:',[Buffer.from('UncialAntiqua'),wide('UncialAntiqua')].some(p=>t.includes(p)));
