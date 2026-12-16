// Shared by the static library and its local index builder. No requests at search time.
'use strict';

const clean = s => s.replace(/\s+/g, ' ').trim();
const normalize = s => clean(s.toLowerCase().normalize('NFKD')
  .replace(/\p{M}/gu, '').replace(/×/g, 'x')
  .replace(/[^\p{L}\p{N}]+/gu, ' '));
const stop = new Set(('a an and are as at be by can did do does for from had has have how i in into is it its ' +
  'me of on or our that the their these this to using vs was we were what when where which why with ' +
  'will would you about find show my report reports html page pages').split(' '));
const words = normalized => normalized.split(' ').filter(w => w.length > 1 && w.length < 48 && !stop.has(w));
const dot = (a,b) => a.reduce((sum,x,i) => sum + x*b[i], 0);
const norm = a => Math.sqrt(dot(a,a)) || 1;

const outcomes = ['positive','negative','inconclusive'];

// PRs are explicit metadata, not mentions in the report or fuzzy search terms.
function prTag(value) {
  const ref = value.trim().replace(/^pr:/i,'')
    .replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/([1-9]\d*)\/?(?:[?#].*)?$/i,'$1#$2');
  return /^[a-z0-9][a-z0-9-]*\/(?!\.{1,2}#)[a-z0-9_.-]+#[1-9]\d*$/i.test(ref)
    ? 'pr:'+ref.toLowerCase() : '';
}
function prQuery(query) {
  const filters = [];
  const text = query.replace(/"[^"]*"|\S+/g, token=>{
    const tag = prTag(token);
    if (/^has:pr$/i.test(token)) filters.push(tags=>tags.length>0);
    else if (/^pr:[1-9]\d*$/i.test(token)) filters.push(tags=>tags.some(t=>t.endsWith('#'+token.slice(3))));
    else if (tag) filters.push(tags=>tags.includes(tag));
    else if (/^pr:/i.test(token)) filters.push(()=>false);
    else return token;
    return '';
  }).trim();
  return {text, matches:tags=>filters.every(f=>f(tags))};
}

function tokenize(doc) {
  const head = normalize([doc.title, doc.path, doc.project, ...doc.tags.filter(t=>!t.startsWith('pr:'))].join(' '));
  const headings = normalize([...doc.sections.map(s => s[1]), ...doc.findings.map(f=>f.claim)].join(' '));
  const body = normalize(doc.sections.map(s => s[2]).join(' '));
  const counts = new Map();
  for (const [field, weight] of [[head,12],[headings,4],[body,1]]) {
    for (const w of words(field)) counts.set(w, (counts.get(w) || 0) + weight);
  }
  return {head, headings, body, counts, titleWords:new Set(head.split(' '))};
}

function searchIndex(docs, vectors, concepts) {
  const data = docs.map(tokenize), df = new Map();
  for (const {counts} of data) for (const w of counts.keys()) df.set(w,(df.get(w)||0)+1);
  const unit = vectors.map(v => { const len = norm(v); return v.map(x => x/len); });
  const related = i => docs.map((_,j) => ({j,score:dot(unit[i],unit[j])}))
    .filter(r => r.j !== i && r.score > .22)
    .sort((a,b) => b.score-a.score).slice(0,5);

  function search(query) {
    const phrases=[];
    const rest=query.replace(/"([^"]+)"/g,(_,phrase)=>{
      phrases.push(normalize(phrase));
      return ' ';
    });
    const q=normalize(query), literal=phrases.length>0 && !normalize(rest);
    const terms = new Map();
    const add = (w,factor) => {
      if (df.has(w)) terms.set(w, Math.max(terms.get(w)||0, factor));
    };
    for (const w of words(q)) {
      add(w,1);
      if (w.length >= 4) add(w.endsWith('s') ? w.slice(0,-1) : w+'s', .8);
      if (!df.has(w) && w.length >= 3)
        for (const key of df.keys()) if (key.startsWith(w)) add(key,.4);
    }
    if (!literal) for (const group of concepts) {
      if (group.some(phrase => ` ${q} `.includes(` ${phrase} `)))
        for (const phrase of group) for (const w of words(phrase)) add(w,.48);
    }
    const weighted = [...terms].map(([w,f]) => [w, f*Math.log(1+docs.length/df.get(w))]);
    const scores = data.map(({counts,head,headings,body,titleWords},i) => {
      if (!q) return 0;
      if (phrases.length) {
        const d=docs[i];
        // A phrase cannot straddle two sections, tags or finding claims.
        const fields=[d.title,d.path,d.project,...d.tags.filter(t=>!t.startsWith('pr:')),
          ...d.findings.map(f=>f.claim),...d.sections.flatMap(s=>s.slice(1))].map(s=>` ${normalize(s)} `);
        if (!phrases.every(p=>p && fields.some(field=>field.includes(` ${p} `)))) return 0;
      }
      const contains = field => ` ${field} `.includes(` ${q} `);
      const phrase = contains(head) ? 18 : contains(headings) ? 7 : contains(body) ? 3 : phrases.length;
      if (literal) return phrase;
      let score = phrase;
      for (const [w,weight] of weighted) {
        const tf = counts.get(w);
        if (tf) score += weight * (tf/(tf+3) + (titleWords.has(w) ? 2 : 0));
      }
      return score;
    });
    const peak = Math.max(...scores);
    if (!(peak > 0)) return [];
    // Fold the strongest lexical matches into the learned space, then retrieve
    // neighbors even when they use different terminology. Keep exact hits first.
    const projection = vectors[0].map((_,k) => scores.reduce((sum,s,i) =>
      sum + (s >= peak*.55 ? unit[i][k]*(s/peak)**3 : 0),0));
    const length = norm(projection);
    const hits = [];
    scores.forEach((s,i) => {
      const affinity = literal ? 0 : Math.max(0,dot(unit[i],projection)/length);
      if (!s && (phrases.length || affinity < .55)) return;
      const score = s/peak + .3*affinity;
      hits.push({i,score,indirect:!s,weighted,q,literal,phrases});
    });
    return hits.sort((a,b) => b.score-a.score);
  }
  return {search,related};
}

// Filter on authored evidence, never on a guess from sentiment or a graph edge.
// With an outcome selected, search only the eligible findings and their sections.
function library({docs,vectors,concepts,edges=[]}) {
  const full = searchIndex(docs,vectors,concepts);
  const cache = new Map();
  const relations=new Map();
  for (const {from,to,relation} of edges) {
    if (!relations.has(relation)) relations.set(relation,new Set());
    relations.get(relation).add(from).add(to);
  }
  function query({q='',outcome='',tag='',project='',pr='',status='',relation=''}={}) {
    const today=new Date().toISOString().slice(0,10);
    if (!['','due','superseded','current'].includes(status)) throw Error('Expected status: due, superseded or current');
    const {text,matches:matchesPR}=prQuery(q);
    if (/^pr:/i.test(tag)) tag=prTag(tag)||tag;
    if (pr && pr!=='any') {
      pr=prTag(pr);
      if (!pr) throw Error('Expected --pr any, owner/repo#number or a GitHub pull request URL');
    }
    if (outcome && outcome!=='na' && !outcomes.includes(outcome)) throw Error(`Unknown outcome: ${outcome}`);
    const scoped = Boolean(outcome && outcome!=='na');
    if (scoped && !cache.has(outcome)) {
      const rows = docs.flatMap((d,i)=>d.findings.filter(f=>f.outcome===outcome).map(f=>({
        ...d, i, findings:[f], sections:d.sections.filter(s=>s[0]===f.section)
      })));
      // Never bring in a different finding through document-level similarities.
      const evidence = rows.map(r=>({...r,tags:[]}));
      cache.set(outcome,{rows, index:searchIndex(evidence,rows.map(()=>[]),concepts)});
    }
    const {rows,index} = scoped ? cache.get(outcome) : {rows:docs,index:full};
    const ranked = text ? index.search(text) : rows.map((_,i)=>({i,score:0}));
    const matches = new Map();
    for (const hit of ranked) {
      const row = rows[hit.i], i = scoped ? row.i : hit.i;
      if (relation && !relations.get(relation)?.has(i)) continue;
      if (status==='due' && !(row.reviewAfter && row.reviewAfter<=today)) continue;
      if (status==='superseded' && !row.supersededBy?.length) continue;
      if (status==='current' && row.supersededBy?.length) continue;
      if (outcome==='na' && !row.informational) continue;
      if ((project && project!==row.project) || (tag && !row.tags.includes(tag))) continue;
      const prs=row.tags.filter(t=>t.startsWith('pr:'));
      if (!matchesPR(prs) || (pr && (pr==='any' ? !prs.length : !prs.includes(pr)))) continue;
      if (matches.has(i)) { matches.get(i).findings.push(...row.findings); continue; }
      const {path,title,created,tags,project:group,reviewAfter,supersededBy} = row;
      matches.set(i, {i,path,title,created,tags,project:group,reviewAfter:reviewAfter||undefined,supersededBy,findings:[...row.findings],
        score:hit.score, suggested:!!hit.indirect, passage:hit.q ? passage(row,hit) : undefined});
    }
    return [...matches.values()].sort((a,b)=>b.score-a.score || b.created.localeCompare(a.created));
  }
  return {query,related:full.related};
}

function passage(doc,hit) {
  let best = 0, result;
  for (const [id,label,text] of doc.sections) {
    const field = normalize(label+' '+text), tokens = new Set(field.split(' '));
    let score = field.includes(hit.q) ? 8 : 0;
    for (const phrase of hit.phrases) if (` ${field} `.includes(` ${phrase} `)) score+=12;
    if (!hit.literal) for (const [w,weight] of hit.weighted)
      if (tokens.has(w)) score += weight*(normalize(label).includes(w) ? 2 : 1);
    if (/glossary/i.test(label)) score *= .45;
    if (score <= best) continue;
    best = score;
    const sentences = text.split(/(?<=[.!?])\s+|\n+/);
    let snippet = '', max = -1;
    for (const sentence of sentences) {
      if (sentence.length < 20 || sentence.length > 460 || /\\[a-z]+|\$\$/.test(sentence)) continue;
      const prose = sentence.replace(/\\[()[\]]/g,'');
      const line = normalize(prose);
      let rank = line.includes(hit.q) ? 12 : 0;
      for (const phrase of hit.phrases) if (` ${line} `.includes(` ${phrase} `)) rank+=16;
      for (const [w,weight] of hit.weighted) if (line.includes(w)) rank += weight;
      if (rank > max) { max = rank; snippet = prose; }
    }
    result = {id,label,snippet:snippet.length > 250 ? snippet.slice(0,247)+'…' : snippet};
  }
  return result;
}

if (typeof module!=='undefined') module.exports = {library,tokenize,outcomes,normalize,prTag};
