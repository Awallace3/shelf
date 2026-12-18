'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {parse}=require('parse5');
const {collectTree,render}=require('./catalog');

// Inventory static content, never execute a report or print embedded data.
function inventory(file,html,included) {
  const embedded={scripts:0,json:0,styles:0,dataURLs:0};
  const warnings=new Set();
  if (/(^|[./_-])(private|internal|draft|confidential|secret)([./_-]|$)/i.test(file))
    warnings.add('Potentially private filename');
  if (/file:\/\/|\/(?:home|Users|scratch)\/|[a-z]:\\Users\\|\b(?:localhost|127\.0\.0\.1)\b|\.ts\.net\b/i.test(html))
    warnings.add('Possible local path or private host');
  if (/(?:api[_-]?key|access[_-]?token|password)["']?\s*[:=]\s*["']?\S{6}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i.test(html))
    warnings.add('Possible credential; inspect before sharing');
  function asset(value) {
    if (/^data:/i.test(value)) embedded.dataURLs++;
    else if (/^(?:https?:)?\/\//i.test(value)) warnings.add('Remote resource may contact another host');
    else if (value && !value.startsWith('#')) {
      if (!included) return warnings.add('Linked asset may be missing; only HTML reports are copied');
      if (!included.has(localTarget(file,value))) warnings.add('Linked asset is not in the selection');
    }
  }
  function css(text) {
    for (const m of text.matchAll(/url\(\s*['"]?([^'")\s]+)/gi)) asset(m[1]);
  }
  function visit(node) {
    const attrs=Object.fromEntries((node.attrs||[]).map(a=>[a.name,a.value.trim()]));
    if (node.tagName==='script' && !attrs.src) {
      if (/json$/i.test(attrs.type)) embedded.json++;
      else embedded.scripts++;
    }
    if (node.tagName==='style') {
      embedded.styles++;
      for (const child of node.childNodes) if (child.value) css(child.value);
    }
    if (attrs.style) css(attrs.style);
    if (attrs.src) asset(attrs.src);
    if (attrs.poster) asset(attrs.poster);
    if (attrs.href && ['link','image','use'].includes(node.tagName)) asset(attrs.href);
    if (included && node.tagName==='a' && attrs.href) {
      const target=localTarget(file,attrs.href);
      if (target && !included.has(target)) warnings.add('Local link points outside the selection');
    }
    if (attrs.srcset) warnings.add('Review responsive image sources');
    for (const child of node.childNodes||[]) visit(child);
    if (node.content) visit(node.content);
  }
  visit(parse(html));
  return {path:file,bytes:Buffer.byteLength(html),embedded,warnings:[...warnings]};
}

function localTarget(file,url) {
  if (/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(url)) return;
  try {
    const dest=decodeURIComponent(url.split(/[?#]/)[0]);
    return dest.startsWith('/')?dest:path.posix.join(path.posix.dirname(file),dest);
  } catch { return url; }
}

function inspect(root) {
  const tree=collectTree(root);
  const files=Array.from(tree,([path,view])=>({path,bytes:Buffer.byteLength(render(view)),generated:true}));
  for (const doc of tree.get('shelf.html').docs)
    files.push(inventory(doc.path,fs.readFileSync(path.join(root,doc.path),'utf8')));
  return {notice:'Includes full reports and searchable excerpts, even for untracked files. Static checks cannot guarantee privacy. Review scripts and data before sharing.',files};
}

function format(plan) {
  const lines=['Dry run — no files written.',plan.notice];
  for (const {path,bytes,embedded,warnings,generated} of plan.files) {
    const detail=embedded?Object.entries(embedded).map(([k,v])=>`${k}: ${v}`).join(', '):generated?'generated':'asset';
    lines.push(`${JSON.stringify(path)} (${bytes} bytes) · ${detail}`);
    for (const warning of warnings||[]) lines.push(`  warning: ${warning}`);
  }
  if (plan.digest) lines.push(`Selection digest: ${plan.digest}`);
  return lines.join('\n');
}
module.exports={inspect,format,inventory,localTarget};
