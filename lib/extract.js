const {outcomes} = require('./search');
const clean = s => s.replace(/\s+/g,' ').trim();
const nonempty = s => typeof s==='string' && s.trim().length>0;
const relations = ['builds-on','tests','supports','contradicts','supersedes','related'];

// Local build only. Parse HTML without running any report code or loading resources.
function extract(html,file) {
  const {parse} = require('parse5');
  const tree = parse(html);
  const skip = new Set('script style template pre svg canvas noscript nav aside button select footer iframe'.split(' '));
  const attr = (node,name) => node.attrs?.find(a => a.name === name)?.value || '';
  const text = node => node.value ?? (node.childNodes || []).map(text).join('');
  const sections = [['','','']];
  let title = '', h1 = '', metadata;
  const links = [];
  function walk(node,anchor='') {
    const tag = node.tagName;
    if (tag==='script' && attr(node,'id')==='shelf-metadata') {
      if (metadata!==undefined) throw Error('Duplicate shelf-metadata');
      metadata = JSON.parse(text(node));
      if (!metadata || Array.isArray(metadata) || typeof metadata!=='object') throw Error('Expected a metadata object');
    }
    if (skip.has(tag) || /^(toc|toolbar|tools|controls|menu-btn|codepane)\b/.test(attr(node,'class'))) return;
    if (tag==='a' && attr(node,'href')) links.push(attr(node,'href'));
    if (tag === 'title') { title ||= clean(text(node)); return; }
    if (tag === 'h1') { h1 ||= clean(text(node)); return; }
    if (tag === 'section') anchor = attr(node,'id');
    if (/^h[234]$/.test(tag)) {
      sections.push([attr(node,'id') || anchor,clean(text(node)),attr(node,'data-summary')+' ']);
      return;
    }
    if (node.nodeName === '#text') {
      const part = sections.at(-1);
      if (part[2].length < 6500) part[2] += clean(node.value.slice(0,6500))+' ';
      return;
    }
    for (const child of node.childNodes || []) walk(child,anchor);
    if (/^(p|div|li|figcaption|tr)$/.test(tag)) sections.at(-1)[2] += '\n';
  }
  walk(tree);
  if (h1 && h1 !== title) sections[0][2] = h1+' '+sections[0][2];
  for (const part of sections) part[2] = part[2].split('\n').map(clean).filter(Boolean).join('\n').replace(/ +([.,;:])/g,'$1');
  const {project=file.includes('/') ? file.split('/')[0] : 'General', tags=[], findings=[], related=[], created=''} = metadata||{};
  if (!nonempty(project) || !Array.isArray(tags) || !tags.every(nonempty)) throw Error('Invalid project or tags');
  if (typeof created!=='string' || (created && (!/^\d{4}-\d\d-\d\d$/.test(created) ||
      !Number.isFinite(Date.parse(created)) || new Date(created).toISOString().slice(0,10)!==created))) throw Error('Expected created: YYYY-MM-DD');
  if (!Array.isArray(findings) || !Array.isArray(related)) throw Error('Expected findings and related arrays');
  for (const f of findings) {
    if (!outcomes.includes(f?.outcome) || !nonempty(f.claim) || !nonempty(f.section))
      throw Error('A finding needs outcome (positive, negative or inconclusive), claim and section');
    if (!sections.some(s=>s[0]===f.section && (s[1]||s[2]))) throw Error(`Missing finding section #${f.section}`);
  }
  for (const r of related) {
    if (!nonempty(r?.path) || !relations.includes(r.relation)) throw Error(`Expected a related path and relation: ${relations.join(', ')}`);
  }
  return {path:file,title:title||h1||file,project,created,tags,findings,related,links,sections:sections.filter(s => s[1]||s[2])};
}

module.exports = extract;
