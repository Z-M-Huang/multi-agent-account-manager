export async function resolve(specifier,context,nextResolve) {
  const resolved=await nextResolve(specifier,context)
  if (/\/@actions\/workflow-parser\/dist\/(action|workflow)-v1\.0\.min\.json$/.test(resolved.url)) {
    return {...resolved,importAttributes:{type:'json'}}
  }
  return resolved
}
