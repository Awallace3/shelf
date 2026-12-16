// Hand-authored synthetic dataset. The report, searchable findings and figures
// all use the same comparisons. Keep report paths and evidence IDs stable.
const latency = (rows, reference=100, label='Target') => ({
  title:'95th percentile latency', unit:'ms', rows, reference, label
});
const memory = rows => ({title:'Peak memory', unit:'MB', rows, reference:96, label:'Budget'});

module.exports = [
  {
    file:'baseline.html', title:'Latency budget', project:'Retrieval', created:'2026-01-02',
    tags:['latency','baseline','replay'],
    sections:[
      {
        id:'budget', heading:'Latency misses the target',
        claim:'At 120 ms, the baseline needs a reduction of more than 20 ms to get under 100 ms.',
        chart:latency([['No cache',120]]),
        caption:'The dashed line marks the 100 ms target. Shorter bars mean faster responses.',
        text:'Can we answer the same queries faster without exceeding the memory budget? Replay the same requests for each variant and compare the slow end of the response time distribution.'
      },
      {
        id:'capacity', heading:'Memory has headroom',
        claim:'The starting footprint leaves 32 MB for cached results.',
        chart:memory([['No cache',64]]),
        caption:'The 64 MB footprint consumes two thirds of the 96 MB budget.',
        text:'A cache can trade the remaining 32 MB for fewer repeated searches. A candidate must satisfy both constraints on the same request stream.'
      }
    ]
  },
  {
    file:'cache.html', title:'Unbounded cache', project:'Retrieval', created:'2026-01-04',
    tags:['cache','latency','memory'], related:[{path:'baseline.html',relation:'tests'}],
    sections:[
      {
        id:'speed', heading:'Repeated requests get faster', outcome:'positive',
        claim:'Caching cut 95th percentile latency from 120 to 72 ms.',
        chart:latency([['No cache',120],['Unbounded',72]]),
        caption:'For the same request stream, 95th percentile latency drops by 40%.',
        text:'When a query repeats, the lookup can return its previous result instead of running the search again. The 72 ms response time clears the <a href="baseline.html#budget">latency target</a> by 28 ms.'
      },
      {
        id:'memory', heading:'Memory exceeds the budget', outcome:'negative',
        claim:'Peak memory reached 144 MB, exceeding the 96 MB budget.',
        chart:memory([['No cache',64],['Unbounded',144]]),
        caption:'The additional 80 MB of cached results exceeds the available headroom by 48 MB.',
        text:'At <a href="#memo" data-pane="memo" data-line="12">line 12</a> the cache stores each new result without an eviction rule. Limiting the number of entries is the next test.',
        diff:true
      }
    ]
  },
  {
    file:'bounded.html', title:'Bounded cache', project:'Retrieval', created:'2026-01-07',
    tags:['cache','memory','latency'], related:[{path:'cache.html',relation:'builds-on'}],
    sections:[
      {
        id:'cap', heading:'Eviction meets both targets', outcome:'positive',
        claim:'Evicting old entries kept latency at 84 ms and memory at 88 MB, meeting both targets.',
        chart:memory([['Unbounded',144],['Bounded',88]]),
        caption:'Eviction saves 56 MB at peak and leaves 8 MB in reserve.',
        text:'Instead of keeping every result, remove the least recently used entries. This addresses the <a href="cache.html#memory">memory regression</a> without abandoning caching.'
      },
      {
        id:'cost', heading:'Eviction costs 12 ms',
        claim:'At 84 ms, the bounded variant still clears the latency target by 16 ms.',
        chart:latency([['No cache',120],['Unbounded',72],['Bounded',84]]),
        caption:'The bounded cache gives up a quarter of the 48 ms gain from keeping every entry.',
        text:'Some evicted results must be computed again. The bounded variant is slower than the unbounded one, but it is the only variant here to meet <a href="baseline.html#budget">both constraints</a>.'
      }
    ]
  },
  {
    file:'prefetch.html', title:'Predictive prefetch', project:'Scheduling', created:'2026-01-10',
    tags:['prefetch','latency'], related:[{path:'bounded.html',relation:'builds-on'}],
    sections:[{
      id:'tail', heading:'Slower under contention', outcome:'negative',
      claim:'Prefetch increased tail latency from 84 to 116 ms under contention.',
      chart:latency([['Bounded',84],['Prefetch',116]]),
      caption:'With the same request stream, prefetch adds 32 ms at the 95th percentile.',
      text:'Speculative requests compete with the foreground queue. Keep the <a href="bounded.html#cap">bounded cache</a> and try prefetching only when the queue is idle.'
    }]
  },
  {
    file:'idle.html', title:'Idle-only prefetch', project:'Scheduling', created:'2026-01-14',
    tags:['prefetch','latency'], related:[{path:'prefetch.html',relation:'builds-on'},{path:'bounded.html',relation:'tests'}],
    sections:[{
      id:'repeats', heading:'Runs disagree', outcome:'inconclusive',
      claim:'Three idle-only runs straddled the 84 ms baseline; the speedup remains uncertain.',
      chart:latency([['Run 1',79],['Run 2',90],['Run 3',85]],84,'Without prefetch'),
      caption:'Relative to the bounded cache, the three differences are −5, +6 and +1 ms.',
      text:'Unlike <a href="prefetch.html#tail">always-on prefetch</a>, idle-only scheduling stays under 100 ms in all three runs. Only one run beats the <a href="bounded.html#cost">84 ms reference</a>. Repeat the comparison with paired replays before claiming a gain.'
    }]
  },
  {
    file:'replay.html', title:'Cold cache replay', project:'Replication', created:'2026-01-15',
    tags:['cache','latency','replay'], related:[{path:'cache.html',relation:'tests'}],
    sections:[{
      id:'cold', heading:'No repeated requests', outcome:'negative',
      claim:'With all unique requests, caching missed the 100 ms target and added 6 ms.',
      chart:latency([['No cache',120],['Unbounded',126]]),
      caption:'The uncached and cached variants replay the same stream of unique requests.',
      text:'Every request missed the cache. The gain from <a href="cache.html#speed">repeated requests</a> did not transfer to a cold workload. This comparison changes the workload, so it does not contradict the earlier result.'
    }]
  }
];
