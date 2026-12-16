const {tokenize} = require('./search');
// Build a small latent semantic index. X is the normalized TF-IDF document × term
// matrix. Diagonalize XXᵀ instead of materializing the much larger vocabulary matrix.
function latent(docs) {
  // A null vector field selects the shared sparse retrieval path. Do not
  // allocate or diagonalize a dense document matrix above the small-set cap.
  if (docs.length>512) return null;
  const {Matrix, EigenvalueDecomposition} = require('ml-matrix');
  const postings = new Map(), n = docs.length;
  if (n < 3) return docs.map(()=>[]);
  docs.forEach((doc,i) => {
    for (const [term,tf] of tokenize(doc).counts) {
      if (/^\d+$/.test(term)) continue;
      if (!postings.has(term)) postings.set(term, []);
      postings.get(term).push([i,1+Math.log(tf)]);
    }
  });
  const gram = Matrix.zeros(n,n);
  for (const list of postings.values()) {
    if (list.length < 2 || list.length > Math.ceil(n*.65)) continue;
    const idf2 = Math.log(n/list.length)**2;
    for (const [i,x] of list) for (const [j,y] of list)
      gram.set(i,j,gram.get(i,j) + x*y*idf2);
  }
  const lengths = gram.diag().map(x => Math.sqrt(x) || 1);
  gram.apply(function(i,j) { this.set(i,j,this.get(i,j)/lengths[i]/lengths[j]); });
  const {eigenvectorMatrix,realEigenvalues} = new EigenvalueDecomposition(gram, {assumeSymmetric:true});
  const start = Math.max(0,n-48);
  return eigenvectorMatrix.to2DArray().map(row => row.slice(start).map((v,k) =>
    Math.round(10000*v*Math.sqrt(Math.max(0,realEigenvalues[start+k])))));
}

module.exports = latent;
