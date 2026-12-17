/** A `.wasm` import: wrangler compiles it at build time (a Worker may not compile wasm from bytes at runtime). */
declare module '*.wasm' {
    const module: WebAssembly.Module
    export default module
}

/** A DVC sidecar, imported as text (`wrangler.toml`'s `[[rules]]`): the md5 of the data a deploy ships. */
declare module '*.dvc' {
    const text: string
    export default text
}
