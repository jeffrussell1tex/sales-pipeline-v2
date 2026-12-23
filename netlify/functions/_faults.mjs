// What a failure of ours is in the function log (state §0.428, guide §18b241): what the database said — never the statement
// and the values it was to write, which drizzle puts in the error's message ("Failed query: … params: …").
export const faultOf = (e) => e?.cause?.message || (/^Failed query: /.test(e?.message ?? '') ? 'a statement failed' : e?.message);
