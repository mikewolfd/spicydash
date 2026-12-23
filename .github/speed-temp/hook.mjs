import fs from 'node:fs'; import inspector from 'node:inspector'; import { PerformanceObserver, monitorEventLoopDelay } from 'node:perf_hooks';
const a = process.argv.join(' ');
if (a.includes('server.ts') && !a.includes('drive')) {
  const log = (t) => fs.appendFileSync('/tmp/gc.log', t + '\n');
  const d = monitorEventLoopDelay(); d.enable();
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.duration > 200) log(`  gc kind=${e.detail.kind} flags=${e.detail.flags} ${Math.round(e.duration)}ms`); }).observe({ entryTypes: ['gc'] });
  setInterval(() => { const m = process.memoryUsage(); log(`${new Date().toISOString().slice(11, 19)} heap=${Math.round(m.heapUsed / 1048576)} worstPause=${Math.round(d.max / 1e6)}ms`); d.reset(); }, 10000).unref();
  const s = new inspector.Session(); s.connect(); let n = 0;
  process.on('SIGUSR2', () => {
    if (n++ % 2 === 0) { s.post('Profiler.enable'); s.post('Profiler.setSamplingInterval', { interval: 2000 }); s.post('Profiler.start'); }
    else s.post('Profiler.stop', (err, r) => fs.writeFileSync(`/tmp/p${n / 2}.json`, JSON.stringify(r.profile)));
  });
}
