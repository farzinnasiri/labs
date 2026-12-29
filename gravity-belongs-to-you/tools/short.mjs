// The short clip, cut from the long take without encoding the picture again: every piece starts on a keyframe and ends where no later frame is needed.
// usage: node tools/short.mjs <long.mp4> <raw-audio.wav> <out.mp4>
import { execFileSync as run } from 'node:child_process'; import fs from 'node:fs';
const [, , src, wav, out] = process.argv, dir = "tmp/short"; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
// [keyframe near, end], seconds in the long take: a second of the unravelling disc as a hook, then the story. From the hole to the new room nothing is cut
const CUTS = [[18, 18.9], [0, 2.6], [7, 8.6], [13.2, 14.6], [16.6, 39.3]]; // encode the long take with KEYS=0,7,13.2,16.6,18
const P = run('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts_time,flags', '-of', 'csv=p=0', src]).toString().trim().split('\n').map(l => { const [t, f] = l.split(','); return { n: Math.round(t * 60), key: f[0] === 'K' }; });
const list = [], af = []; let total = 0;
CUTS.forEach(([a, b], i) => {
  const s = P.reduce((m, p, k) => p.key && Math.abs(p.n / 60 - a) < Math.abs(P[m].n / 60 - a) ? k : m, 0), n0 = P[s].n, want = Math.round(b * 60) - n0; let max = -1, len = 0;
  for (let k = s, c = 1; k < P.length && c <= want + 8; k++, c++) { max = Math.max(max, P[k].n - n0); if (max === c - 1 && Math.abs(c - want) <= Math.abs(len - want)) len = c; }
  const f = `${dir}/${i}.mp4`; run('ffmpeg', ['-v', 'error', '-y', '-ss', String(n0 / 60 + .001), '-i', src, '-map', '0:v', '-c', 'copy', '-frames:v', String(len), '-video_track_timescale', '15360', f]);
  list.push(`file '${i}.mp4'`, `duration ${(len / 60).toFixed(6)}`); const d = len / 60; af.push(`[0:a]atrim=${(n0 / 60).toFixed(6)}:${((n0 + len) / 60).toFixed(6)},asetpts=PTS-STARTPTS,afade=t=in:d=${i ? .015 : .03},afade=t=out:st=${(d - (i === CUTS.length - 1 ? .5 : .03)).toFixed(4)}:d=${i === CUTS.length - 1 ? .5 : .03}[a${i}]`); total += len; console.log(`piece ${i}: ${(n0 / 60).toFixed(2)} to ${((n0 + len) / 60).toFixed(2)} s`);
});
fs.writeFileSync(`${dir}/list.txt`, list.join('\n') + '\n');
run('ffmpeg', ['-v', 'error', '-y', '-i', wav, '-filter_complex', af.join(';') + ';' + CUTS.map((_, i) => `[a${i}]`).join('') + `concat=n=${CUTS.length}:v=0:a=1,volume=1.0dB,alimiter=limit=0.70:attack=2:release=60:level=disabled[s]`, '-map', '[s]', '-c:a', 'aac', '-b:a', '256k', `${dir}/s.m4a`]);
run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-i', `${dir}/list.txt`, '-i', `${dir}/s.m4a`, '-map', '0:v', '-map', '1:a', '-c', 'copy', '-movflags', '+faststart', out]);
console.log('frames', total, 'seconds', (total / 60).toFixed(2));
